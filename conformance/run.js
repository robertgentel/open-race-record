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
const cases = require("./inputs/cases.json");

const codes = messages => messages.map(message => /^ORR-\d{3}/.exec(message)?.[0] ?? "schema").sort();

async function inspect(api, input) {
  const {valid, errors, warnings} = await api.inspect(input);
  return {valid, errors:codes(errors), warnings:codes(warnings)};
}

function verdict({valid, errors, warnings}) {
  const checks = list => new Set(list.filter(code => code !== "schema"));
  return {valid, errors:checks(errors), warnings:checks(warnings)};
}

async function standings(api, input, {profile, parameters}) {
  const validation = await api.validateRuleInput(profile, input);
  if (!validation.valid) throw Error(validation.errors.join("\n"));
  const result = await api.calculateStandings(profile, parameters, input);
  if (result.standings.some((row, i) => i > 0 && row.position < result.standings[i - 1].position)) {
    throw Error("Expected standings in position order");
  }
  return {...result, standings:[...result.standings].sort((a, b) => a.position - b.position ||
    (a.participant < b.participant ? -1 : a.participant > b.participant ? 1 : 0))};
}

async function runCase(api, {operation, input, parameters}) {
  switch (operation) {
    case "inspect": return inspect(api, input);
    case "inspectRaces": return codes((await api.inspectRaces(input)).warnings);
    case "refreshCatalogue": {
      const {direct, records} = parameters;
      const warnings = direct && codes((await api.inspectRaces(records)).warnings);
      const refreshed = await api.refreshCatalogue(input, records.map(([id, record]) => [id, {record}]));
      const catalogue = await inspect(api, refreshed);
      return direct ? {direct:warnings, catalogue:catalogue.warnings, catalogueValid:catalogue.valid} : catalogue.warnings;
    }
    case "eventRaces":
      try {
        return (await api.eventRaces(parameters.event, input)).map(race => race.event.id);
      } catch (err) {
        return codes([err.message]);
      }
    case "upgrade": return api.upgrade(input);
    case "upgradeDate": {
      const {event:{date, timezone}} = await api.upgrade(input);
      return {date, timezone};
    }
    case "upgradeMarks": {
      const race = await api.upgrade(input);
      const table = race.classifications.find(row => row.id === parameters.classification);
      return {published:table.published, comparable:table.comparable, participants:race.participants.length,
        fieldSize:race.field_size, marks:table.entries.map(row => row.mark)};
    }
    case "upgradePodiums": return Promise.all(input.map(async record => {
      const race = await api.upgrade(record);
      const people = new Map(race.participants.map(({id, name}) => [id, name]));
      const table = race.classifications[0];
      return {id:race.event.id, orr:race.orr, coverage:table.evidence.results.coverage,
        results:table.entries.map(({position, participant}) => [position, people.get(participant)])};
    }));
    case "redactedCopy": {
      if (input.kind === "racers") return (await api.redactedCopy(input)).racers.map(
        ({id, name, callsign, countries, title_form}) => ({id, name, callsign, countries, title_form}));
      const race = await api.redactedCopy(input, {registry:parameters.registry});
      const [source] = race.event.sources;
      return {people:race.participants.map(racer => racer.id),
        positions:race.classifications[0].entries.map(row => row.position),
        sources:race.event.sources.map(source => source.url), publicLicence:source.licence,
        archive:source.archive, archivedAt:source.archived_at,
        hasWithheldCitation:JSON.stringify(race).includes(parameters.withheld)};
    }
    case "mergeAndSplit": {
      const merged = await api.mergeRacers(input, parameters.merge);
      const split = await api.splitRacers(merged, parameters.split);
      return {redirects:split.merges, reassigned:split.splits[0].entries};
    }
    case "packAndVerify": {
      const files = new Map(input.map(([path, text]) => [path, Buffer.from(text)]));
      const bytes = await api.packCollection(files, parameters);
      const {manifest, records, warnings} = await api.verifyCollection(bytes);
      return {id:manifest.id, recordPaths:[...records.keys()], warnings:codes(warnings)};
    }
    case "calculateStandings": return standings(api, input, parameters);
    default: throw Error("Unknown conformance operation " + operation);
  }
}

// One record per validation code, with the checks to expect.
const checkCases = Object.entries(checkVectors).map(([name, {record, errors, warnings}]) =>
  ["check-" + name, api => inspect(api, structuredClone(record)), {valid:!errors.length, errors, warnings}, verdict]);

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
  const checks = Object.entries(cases).map(([name, vector]) =>
    [name, api => runCase(api, structuredClone(vector)), expected[name], vector.operation === "inspect" ? verdict : undefined]);
  const results = [];
  for (const [name, check, want, compare = value => value] of [...checks, ...checkCases, ...changeCases, ...fingerprintCases]) {
    try {
      const actual = await check(api);
      const ok = isDeepStrictEqual(compare(actual), compare(want));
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
