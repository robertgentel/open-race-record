"use strict";

const {isDeepStrictEqual} = require("node:util");
const tools = require("../lib/reference-tools.js");
const {validateRuleInput, validate, createChanges, applyChanges, replayHistory} = require("../lib/data.js");
const {calculateStandings} = require("./standings.js");
const {changeCases} = require("./changes.js");
const hashes = require("../lib/fingerprint.js");
const fingerprintVectors = require("./inputs/fingerprints.json");
const checkVectors = require("./inputs/checks.json").cases;
const expected = require("./expected.json");
const earlyRace = require("./inputs/early-race.orr.json");
const earlySeason = require("./inputs/early-season.orr.json");
const compactRace = require("./inputs/compact-race.orr.json");
const archive = require("./inputs/archive.orr.json");
const partialField = require("./inputs/partial-field-09.orr.json");
const registry = require("./inputs/registry.orr.json");
const points = require("./inputs/season-points.json");
const podiums = [require("./inputs/world-games-2022-podium.orr.json"), require("./inputs/world-games-2025-podium.orr.json")];

const codes = messages => messages.map(message => /^ORR-\d{3}/.exec(message)?.[0] ?? "schema").sort();

async function inspect(api, fixture, edit = () => {}) {
  const copy = structuredClone(fixture);
  edit(copy);
  const {valid, errors, warnings} = await api.inspect(copy);
  return {valid, errors:codes(errors), warnings:codes(warnings)};
}

async function providerClassWarnings(api, secondClass) {
  const race = (id, name) => ({
    orr:"0.9", event:{id, ids:{timing:"ridge-042"}}, participants:[],
    ...(name && {classes:[{id, name}]})
  });
  const records = [["first", race("first", "Open")], ["second", race("second", secondClass)]];
  const direct = codes((await api.inspectRaces(records)).warnings);
  const catalogue = {
    orr:"0.9", kind:"catalogue",
    races:records.map(([id]) => ({id, record:{path:id + ".orr.json"}}))
  };
  const refreshed = await api.refreshCatalogue(catalogue, records.map(([id, record]) => [id, {record}]));
  const {valid, warnings} = await api.inspect(refreshed);
  return {direct, catalogue:codes(warnings), catalogueValid:valid};
}

async function standings(api, key) {
  const {profile, parameters, [key]:input} = structuredClone(points);
  const validation = await api.validateRuleInput(profile, input);
  if (!validation.valid) throw Error(validation.errors.join("\n"));
  const result = await api.calculateStandings(profile, parameters, input);
  if (result.standings.some((row, i) => i > 0 && row.position < result.standings[i - 1].position)) {
    throw Error("Expected standings in position order");
  }
  return {...result, standings:[...result.standings].sort((a, b) => a.position - b.position ||
    (a.participant < b.participant ? -1 : a.participant > b.participant ? 1 : 0))};
}

const program = require("./inputs/event-program.json");
async function programOrder(api, change = () => {}) {
  const records = structuredClone(program);
  change(records);
  try {
    return (await api.eventRaces("festival", records)).map(race => race.event.id);
  } catch (err) {
    return codes([err.message]);
  }
}

const recorded = require("../examples/harbor-archive/open.orr.json");
const calculated = require("../examples/harbor-archive/ratings.leaderboard.orr.json");
const printed = require("../examples/published-points.season.orr.json");
async function printedRow(api, edit) {
  const result = await inspect(api, printed, doc => edit(doc.standings[0], doc));
  return {...result, errors:[...new Set(result.errors)]};
}

const cases = {
  "printed-standings": api => printedRow(api, () => {}),
  "printed-cells-without-columns": api => printedRow(api, table => { delete table.columns; }),
  "printed-row-missing-cells": api => printedRow(api, table => { delete table.entries[0].cells; }),
  "printed-width-mismatch": api => printedRow(api, table => { table.entries[0].cells.pop(); }),
  "printed-duplicate-role": api => printedRow(api, table => { table.columns[1].role = "participant"; }),
  "printed-unknown-role": api => printedRow(api, table => { table.columns[1].role = "round"; }),
  "printed-column-label-type": api => printedRow(api, table => { table.columns[1].label = 1; }),
  "printed-cell-type": api => printedRow(api, table => { table.entries[0].cells[1] = 9; }),
  "printed-total-mismatch": api => printedRow(api, table => { table.entries[0].points = 26; }),
  "printed-ambiguous-total": api => printedRow(api, table => { table.entries[0].cells[4] = "1,234"; }),
  "printed-fields-require-015": api => printedRow(api, (table, doc) => { doc.orr = "0.14"; }),

  "organizer-and-editor": api => inspect(api, recorded),
  "incorrect-issuer": api => inspect(api, recorded, doc => { doc.event.designations[1].authority = "organizer"; }),
  "saved-calculation": api => inspect(api, calculated),
  "repeated-input": api => inspect(api, calculated, doc => { doc.calculation.inputs.push(doc.calculation.inputs[0]); }),
  "event-weekends": api => programOrder(api),
  "event-cycle": api => programOrder(api, rows => rows[1].members.push({kind:"event", id:"festival"})),
  "event-repeat": api => programOrder(api, rows => rows[0].members.push({kind:"race", id:"sprint"})),
  "event-missing": api => programOrder(api, rows => rows.splice(2,1)),
  "event-empty": api => inspect(api, {orr:"0.10", kind:"event", id:"new", name:"New Cup"}),
  "event-backward": api => inspect(api, program[0], event => { event.date_end="2026-06-01"; }),
  "upgrade-02-season": api => api.upgrade(structuredClone(earlySeason)),
  "upgrade-03-race": api => api.upgrade(structuredClone(earlyRace)),
  "upgrade-07-compact": api => api.upgrade(structuredClone(compactRace)),
  "archive-08": api => inspect(api, archive),
  "public-podiums-07-to-011": api => Promise.all(podiums.map(async input => {
    const race = await api.upgrade(structuredClone(input));
    const people = new Map(race.participants.map(({id, name}) => [id, name]));
    const table = race.classifications[0];
    return {id:race.event.id, orr:race.orr, coverage:table.evidence.results.coverage,
      results:table.entries.map(({position, participant}) => [position, people.get(participant)])};
  })),
  "system-id-key": api => inspect(api, archive, race => { race.event.ids = { LiveFPV:"fictional-31" }; }),
  "system-id-repeat": async api => {
    const race = structuredClone(archive), duplicate = structuredClone(archive);
    duplicate.event.id = "fictional-alternate-id";
    duplicate.event.ids = {livefpv:"fictional-31"};
    return codes((await api.inspectRaces([["original", race], ["alternate", duplicate]])).warnings);
  },
  "race-fingerprint-repeat": async api => {
    const race = structuredClone(archive);
    delete race.event.ids;
    return codes((await api.inspectRaces([["first", race], ["second", structuredClone(race)]])).warnings);
  },
  "catalogue-system-id-repeat": async api => {
    const first = structuredClone(archive), second = structuredClone(archive);
    second.event.id = "fictional-alternate-id";
    second.event.ids = {livefpv:"fictional-31"};
    const catalogue = {orr:"0.8", kind:"catalogue", races:[
      {id:"first", record:{path:"first.orr.json"}}, {id:"second", record:{path:"second.orr.json"}}
    ]};
    const refreshed = await api.refreshCatalogue(catalogue, [["first", {record:first}], ["second", {record:second}]]);
    return codes((await api.inspect(refreshed)).warnings);
  },
  "field-size-without-evidence": api => inspect(api, archive, race => { delete race.evidence; }),
  "held-speed-without-reason": api => inspect(api, archive, race => { delete race.classifications[1].reason; }),
  "held-speed-keeps-entries": async api => {
    const race = await api.upgrade(structuredClone(archive));
    const speed = race.classifications.find(row => row.id === "speed");
    return {published:speed.published, comparable:speed.comparable, participants:race.participants.length,
      fieldSize:race.field_size, marks:speed.entries.map(row => row.mark)};
  },
  "partial-field-09": api => inspect(api, partialField),
  "provider-id-overlapping-classes-09": api => providerClassWarnings(api, "Open"),
  "provider-id-disjoint-classes-09": api => providerClassWarnings(api, "Spec"),
  "provider-id-absent-class-09": api => providerClassWarnings(api),
  "empty-unassigned-session-09": api => inspect(api, {
    orr:"0.9", event:{id:"fictional-unassigned-session"}, participants:[],
    classes:[{id:"open", name:"Open"}, {id:"spec", name:"Spec"}],
    sessions:[{id:"unassigned", kind:"practice"}]
  }),
  "field-size-smaller-than-placed-09": api => inspect(api, partialField, race => {
    race.field_size = 2;
    race.field_size_evidence.value = "2 started";
  }),
  "unnamed-participant-with-name-09": api => inspect(api, partialField, race => {
    race.participants[1].name = "Fictional name";
  }),
  "supersedes-different-course-09": api => inspect(api, archive, race => {
    race.orr = "0.9";
    delete race.field_size;
    race.courses = [{id:"ridge"}, {id:"valley"}];
    race.classifications[0].course = "ridge";
    race.classifications.push({
      ...race.classifications[0], id:"finish-correction", course:"valley", supersedes:"finish"
    });
  }),
  "registry-08": api => inspect(api, registry),
  "registry-reversed-country": api => inspect(api, registry, doc => { doc.racers[0].countries[0].to = "2023-12-31"; }),
  "registry-unknown-title-form": api => inspect(api, registry, doc => { doc.racers[0].title_form = "unknown"; }),
  "invalid-archive-url": api => inspect(api, archive, race => { race.event.sources[0].archive = "https://reader@example.org/invalid"; }),
  "archived-at-needs-url": api => inspect(api, archive, race => { delete race.event.sources[0].archive; }),
  "unknown-source-visibility": api => inspect(api, archive, race => { race.event.sources[0].visibility = "internal"; }),
  "cancelled-with-results": api => inspect(api, archive, race => { race.event.status = "cancelled"; }),
  "postponed-with-date": api => inspect(api, archive, race => {
    race.event.status = "postponed";
    race.event.postponed_to = "2026-03-10";
    race.classifications = [];
  }),
  "postponed-session-with-results": api => inspect(api, archive, race => { race.classifications[0].session = "postponed"; }),
  "exhibition-with-evidence": api => inspect(api, archive, race => { race.event.status = "exhibition"; }),
  "copied-classification": api => inspect(api, archive, race => {
    race.classes = [{id:"open", name:"Open"}, {id:"spec", name:"Spec"}];
    for (const session of race.sessions) session.class = "open";
    for (const order of race.classifications) order.class = "open";
    race.classifications.push({...race.classifications[0], id:"spec-finish", class:"spec"});
  }),
  "empty-race-and-session": api => inspect(api, archive, race => {
    race.classifications = [];
    race.sessions = [{id:"empty", kind:"final", standings:[{participant:"p1"}]}];
  }),
  "timezone-iana-name": api => inspect(api, archive, race => { race.event.timezone = "Mars/Base"; }),
  "timezone-preserves-local-date": async api => {
    const {event:{date, timezone}} = await api.upgrade(structuredClone(archive));
    return {date, timezone};
  },
  "redacted-copy-race": async api => {
    const race = await api.redactedCopy(structuredClone(archive), {registry:structuredClone(registry)});
    return {people:race.participants.map(racer => racer.id),
      positions:race.classifications[0].entries.map(row => row.position),
      sources:race.event.sources.map(source => source.url), publicLicence:race.event.sources[0].licence,
      archive:race.event.sources[0].archive, archivedAt:race.event.sources[0].archived_at,
      hasWithheldCitation:JSON.stringify(race).includes("fictional-withheld-source.html")};
  },
  "redacted-copy-racers": async api => (await api.redactedCopy(structuredClone(registry))).racers.map(
    ({id, name, callsign, countries, title_form}) => ({id, name, callsign, countries, title_form})),
  "racers-merge-and-split": async api => {
    const merged = await api.mergeRacers(structuredClone(registry), {
      from:"fictional:old", into:"fictional:one", reason:"Same fictional account"
    });
    const split = await api.splitRacers(merged, {
      from:"fictional:one", into:"fictional:two", reason:"Corrected fictional identity",
      entries:[{race:"fictional-hill-sprint", participant:"p1"}]
    });
    return {redirects:split.merges, reassigned:split.splits[0].entries};
  },
  "collection-pack-verify": async api => {
    const files = new Map([["race.orr.json", Buffer.from(JSON.stringify(archive))],
      ["registry.orr.json", Buffer.from(JSON.stringify(registry))]]);
    const archiveBytes = await api.packCollection(files, {id:"fictional-collection"});
    const {manifest, records, warnings} = await api.verifyCollection(archiveBytes);
    return {id:manifest.id, recordPaths:[...records.keys()], warnings:codes(warnings)};
  },
  "standings-weighted": api => standings(api, "weighted"),
  "standings-shared-with-zero-weight": api => standings(api, "shared"),
};

// One record per validation code, with the exact diagnostics to expect.
const checkCases = Object.entries(checkVectors).map(([name, {record, errors, warnings}]) =>
  ["check-" + name, api => inspect(api, record), {valid:!errors.length, errors, warnings}]);

// The exact text and fingerprint of plain values, then the fingerprint without names of whole records.
const fingerprintCases = [
  ...fingerprintVectors.values.map(({name, value, canonical, fingerprint}) =>
    ["fingerprint-" + name, async api => ({canonical:await api.canonical(value), fingerprint:await api.fingerprint(value)}),
      {canonical, fingerprint}]),
  ...fingerprintVectors.texts.map(({name, text, strict, canonical, fingerprint}) =>
    ["fingerprint-text-" + name, async api => {
      const value = strict ? await api.parseStrict(text) : JSON.parse(text);
      return {canonical:await api.canonical(value), fingerprint:await api.fingerprint(value)};
    }, {canonical, fingerprint}]),
  ...fingerprintVectors.refused.map(({name, text}) =>
    ["fingerprint-refused-" + name, async api => { try { await api.parseStrict(text); return "read"; } catch { return "refused"; } },
      "refused"]),
  ...fingerprintVectors.without_names.refused.map(({name, text}) =>
    ["fingerprint-without-names-refused-" + name, async api => {
      try { await api.fingerprintWithoutNames(JSON.parse(text)); return "fingerprinted"; } catch { return "refused"; }
    }, "refused"]),
  ...[fingerprintVectors.without_names.base, ...fingerprintVectors.without_names.same,
    ...fingerprintVectors.without_names.different].map(({name = "base", record, fingerprint}) =>
    ["fingerprint-without-names-" + name, api => api.fingerprintWithoutNames(structuredClone(record)), fingerprint]),
];

async function runConformance(overrides = {}) {
  const api = {...tools, validateRuleInput, calculateStandings, validate, createChanges, applyChanges, replayHistory,
    canonical:hashes.canonical, fingerprint:hashes.fingerprint, fingerprintWithoutNames:hashes.fingerprintWithoutNames,
    parseStrict:hashes.parseStrict,
    ...overrides};
  if (Object.keys(expected).length !== Object.keys(cases).length ||
      Object.keys(cases).some(name => !Object.hasOwn(expected, name))) throw Error("Conformance cases and expected outputs differ");
  const checks = Object.entries(cases).map(([name, check]) => [name, check, expected[name]]);
  const results = [];
  for (const [name, check, want] of [...checks, ...checkCases, ...changeCases, ...fingerprintCases]) {
    try {
      const actual = await check(api);
      const ok = isDeepStrictEqual(actual, want);
      results.push(ok ? {name, ok} : {name, ok, actual, expected:structuredClone(want)});
    } catch (error) { results.push({name, ok:false, error:error.message}); }
  }
  return results;
}

exports.runConformance = runConformance;

if (require.main === module) runConformance().then(results => {
  const failures = results.filter(result => !result.ok);
  for (const failure of failures) console.error(JSON.stringify(failure));
  console.log(`${results.length - failures.length} of ${results.length} ORR conformance cases passed`);
  if (failures.length) process.exitCode = 1;
}).catch(error => { console.error(error.message); process.exitCode = 1; });
