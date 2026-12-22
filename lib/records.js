"use strict";

const Ajv = require("ajv/dist/2020").default;
const formats = require("ajv-formats");
// Compile a schema on first use. Importing the library then costs little and
// needs no code generation. test/validation.test.js checks the schemas themselves.
const ajv = formats(new Ajv({strict: false, strictNumbers: true, ownProperties: true, validateSchema: false}));
const {reporter, references, entriesChecks, registryRatings} = require("./checks.js");
const {raceChecks} = require("./race-checks.js");
const {archiveChecks} = require("./archive-checks.js");
const {divisionChecks} = require("./divisions.js");
const {seasonChecks, leaderboardChecks} = require("./season-checks.js");
const {extensionChecks} = require("./extensions.js");
const {measure} = require("./measures.js");
const {expandFinish} = require("./compact.js");
const {current, earlyRecord, upgradeRaceTerms, latest, minor, supports} = require("./versions.js");
const {sportingContextChecks} = require("./sporting-context.js");
const {ruleChecks} = require("./rule-checks.js");
const competition = require("../schema/competition.schema.json");
ajv.addSchema(competition);
ajv.addSchema(require("../schema/evidence.schema.json"));
const {consistencyChecks, contradiction} = require("./consistency.js");
const {collectionChecks} = require("./collection.js");
const {eventChecks, eventGraph} = require("./events.js");
const {catalogueChecks} = require("./catalogue.js");
const {racerChecks} = require("./racers.js");
const {profileChecks} = require("./profile-checks.js");
const schema = require("../schema/rules.schema.json");
ajv.addSchema([schema, require("../schema/race.schema.json")]);
const kinds = ["changes", "history", "event", "catalogue", "interpretation", "racers", "season", "entries",
  "leaderboard", "profile", "collection", "finish"];
const schemaIds = new Map([["race", require("../schema/race.schema.json").$id], ["rules", schema.$id]]);
for (const kind of kinds) {
  const source = require("../schema/" + kind + ".schema.json");
  ajv.addSchema(source);
  if (kind !== "finish") schemaIds.set(kind, source.$id);
}
const finishId = require("../schema/finish.schema.json").$id;
// Readers have always accepted other keys in an interpretation, so an unknown
// one is a warning. The schema stays the only list of defined keys.
const reading = require("../schema/interpretation.schema.json").properties;
const order = reading.orders.items.properties;
function interpretationKeys(doc, report) {
  const check = (row, defined, label) => {
    for (const key of Object.keys(row)) if (!Object.hasOwn(defined, key) && !key.startsWith("x-")) report(118, label + ": unknown key " + key);
  };
  check(doc, reading, "interpretation");
  check(doc.about, reading.about.properties, "about");
  for (const [i, row] of doc.orders.entries()) {
    check(row, order, "order " + i);
    for (const [j, entry] of row.entries.entries()) check(entry, order.entries.items.properties, "order " + i + " entry " + j);
  }
}

const compiled = id => ajv.getSchema(id);

// Reuse the exact input shapes used in the worked examples.
const inputs=new Map();
for(const source of [schema,competition]) {
  for(const [i,branch] of source.allOf.entries()) {
    const name=branch.if.properties.profile.const;
    if(name) inputs.set(name,source.$id+"#/allOf/"+i+"/then/properties/tests/items/properties/input");
  }
}

function validateRuleInput(profile,input) {
  const pointer=inputs.get(profile);
  if (!pointer) return {valid:false,errors:["Unsupported competition profile"]};
  const check=ajv.getSchema(pointer);
  const valid=check(input);
  return {valid,errors:valid?[]:check.errors.map(e=>(e.instancePath||"/")+" "+e.message)};
}

// A ruling is evidence of an issued decision. It never edits times or points.
function rulingChecks(doc, report) {
  if (!doc.rulings) return;
  const season = doc.kind === "season";
  const records = {participant:doc.participants, class:doc.classes,
    ...(season ? {round:doc.rounds, series:doc.series} :
      {session:doc.sessions, classification:doc.classifications})};
  const prior = new Set(), replaced = new Set();
  for (const {id,scope,supersedes} of doc.rulings) {
    const fail = message => report(78, "Ruling " + id + ": " + message);
    if (prior.has(id)) fail("duplicate id");
    if (supersedes) {
      if (!prior.has(supersedes) || replaced.has(supersedes)) fail("expected an earlier current ruling");
      replaced.add(supersedes);
    }
    prior.add(id);
    for (const [field,value] of Object.entries(scope)) {
      if (field === "whole" || field === "heat" || field === "division") continue;
      if (season && field === "participant" && value.includes(":")) continue;
      const row = records[field]?.find(item => item.id === value);
      if (!row) fail("unknown " + field + " " + value);
      if (scope.class && ["classification","session"].includes(field) && row?.class && row.class !== scope.class)
        fail("class outside " + field);
      if (scope.division && ["classification","session"].includes(field) && row?.division && row.division !== scope.division)
        fail("division outside " + field);
      if (scope.class && field === "round" && row?.classes?.length && !row.classes.includes(scope.class))
        fail("class outside round");
    }
    if (scope.heat) {
      const session = doc.sessions?.find(s=>s.id===scope.session);
      const heat = session?.heats?.find(h=>h.id===scope.heat);
      if (!heat) fail("unknown heat in session");
      else if (scope.participant && !heat.entries.some(e=>e.participant===scope.participant))
        fail("participant outside heat");
    }
    const series = season && scope.series && doc.series?.find(s=>s.id===scope.series);
    if (series && scope.round && !series.rounds.some(r=>r.round===scope.round)) fail("round outside series");
    if (series && scope.class && series.classes && !series.classes.includes(scope.class)) fail("class outside series");
  }
}

// An amended table can precede the original in an export. Follow IDs, never
// array order, and visit each link only once even for long chains.
function classificationChecks(tables, report) {
  const prior = new Map(), replaced = new Set();
  for (const table of tables) {
    const {id} = table;
    if (prior.has(id)) report(1, "Duplicate classification ID: " + id);
    prior.set(id, table);
  }
  for (const t of tables) {
    const prev = prior.get(t.supersedes);
    if (!prev) continue;
    if (t.course !== prev.course) report(99, "Classification " + t.id + " and predecessor " + prev.id + " specify different courses");
    if (replaced.has(prev.id)) report(15, "Multiple replacements for " + prev.id);
    replaced.add(prev.id);
    if (t.kind !== prev.kind || t.class !== prev.class || t.division !== prev.division || t.field !== prev.field ||
        (t.scope ?? "participant") !== (prev.scope ?? "participant")) {
      report(15, "Classification " + t.id + " cannot supersede a different contest or order");
    }
  }
  const done = new Set();
  for (const start of prior.keys()) {
    if (done.has(start)) continue;
    const path = new Set();
    let id = start;
    while (id !== undefined && !done.has(id)) {
      if (!prior.has(id)) {
        report(11, "Missing superseded classification: " + id);
        break;
      }
      if (path.has(id)) {
        report(14, "Cyclic classification revisions: " + id);
        break;
      }
      path.add(id);
      id = prior.get(id).supersedes;
    }
    for (const key of path) done.add(key);
  }
}

function schemaMessage(error, doc) {
  const path = error.instancePath || "/";
  if (error.keyword === "additionalProperties") {
    const key = error.params.additionalProperty;
    if (key === "registration") return path + " registration belongs in a private entries file";
    return path + " unknown field " + key;
  }
  const key = error.propertyName ?? (path.endsWith("/measure") ? path.slice(1).split("/")
    .reduce((obj, part) => obj?.[part], doc) : undefined);
  if (typeof key === "string" && /\/(marks|measure)$/.test(path)) {
    try { return path + " use " + measure(key) + " instead of " + key; }
    catch (err) { return path + " " + err.message; }
  }
  return path + " " + error.message;
}

// Schemas and checks walk nested values recursively. JSON can nest further
// than the call stack allows, and such a file is refused like any other error.
function checkRecord(doc, warnings, trace) {
  try { return checkDocument(doc, warnings, trace); }
  catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return {valid:false, errors:["Values are nested too deeply to check"]};
  }
}

function checkDocument(doc, warnings, trace) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return {valid:false, errors:["Expected an ORR object at the file root"]};
  }
  const kind = doc?.kind === undefined ? "race" : doc.kind;
  const errors = [];
  const report = reporter(errors, warnings);
  if (!schemaIds.has(kind)) return {valid:false, errors:["Unsupported ORR document kind"]};
  const check = compiled(schemaIds.get(kind));
  const original = doc;
  if (supports(doc.orr, 6) && kind === "race" && Object.hasOwn(doc,"results") && !compiled(finishId)(doc)) {
    if (trace) trace.schema = compiled(finishId).errors;
    return {valid:false,errors:compiled(finishId).errors.map(error=>schemaMessage(error,doc))};
  }
  try { doc = current(expandFinish(doc)); }
  catch (error) { return {valid:false, errors:["ORR-079 " + error.message]}; }
  if (!check(doc)) {
    if (trace) trace.schema = check.errors;
    const errors = new Set(check.errors.map(error => schemaMessage(error, doc)));
    return {valid:false, errors:[...errors]};
  }
  if (kind === "changes" || kind === "history") {
    try {
      const companion = require("./changes.js");
      if (kind === "changes") companion.checkOperations(doc);
      else {
        const result = companion.replayChecked(doc);
        if (trace) trace.records = result;
      }
    } catch (error) { errors.push(error.message); }
    return {valid:!errors.length, errors};
  }
  if (kind === "race" || kind === "season" || kind === "leaderboard") {
    const refs = references(doc, report, warnings);
    if (minor(doc.orr) >= 7) divisionChecks(doc, refs);
    if (kind === "season") seasonChecks(doc, refs);
    else {
      if (doc.classifications) {
        classificationChecks(doc.classifications, report);
        for (const t of doc.classifications) if (t.field !== undefined && doc.orr === "0.5") {
          errors.push("Classification field requires ORR 0.6");
        }
      }
      raceChecks(doc, refs);
      if (kind === "leaderboard") leaderboardChecks(doc, refs);
    }
    rulingChecks(doc, report);
    if (kind === "race" && warnings) consistencyChecks(doc, report);
  } else if (kind === "entries") entriesChecks(doc, report);
  if (kind === "interpretation") {
    interpretationKeys(doc, report);
    for (const [i,order] of doc.orders.entries()) {
      if (order.field !== undefined && doc.orr === "0.5") errors.push("Order field requires ORR 0.6");
      const seen = new Set();
      let position = 0;
      for (const entry of order.entries) {
        for (const key of ["participant", "racer"]) {
          if (!entry[key]) continue;
          const id = key + ":" + entry[key];
          if (seen.has(id)) report(16, "Order " + i + " repeats " + id);
          seen.add(id);
        }
        if (entry.position < position) report(36, "Order " + i + ": positions go backwards");
        position = entry.position;
      }
    }
  }
  if (kind === "event") {
    eventChecks(doc, report);
    rulingChecks(doc, report);
  }
  if (kind === "collection") collectionChecks(doc, report);
  if (kind === "catalogue") catalogueChecks(doc, report, warnings);
  if (kind === "racers") {
    racerChecks(doc, report);
    // Never checked before, so problems found here don't refuse the registry.
    registryRatings(doc, (code, detail) => report(119, detail));
  }
  if (kind === "profile") profileChecks(doc, report);
  if (["event","race","season","leaderboard"].includes(kind)) {
    sportingContextChecks(doc, report);
  }
  if (kind === "leaderboard" && doc.calculation) {
    const seen = new Set(["leaderboard:" + doc.id]);
    for (const input of doc.calculation.inputs) {
      const key = input.kind + ":" + input.id;
      if (seen.has(key)) report(105, "Repeated or self-referencing input " + key);
      seen.add(key);
    }
  }
  ruleChecks(doc, report);
  extensionChecks(original, report);
  archiveChecks(doc, report, warnings);
  return {valid: !errors.length, errors};
}

function checkedHistory(doc) {
  const replay = {};
  const checked = checkRecord(doc, undefined, replay);
  if (!checked.valid) throw TypeError(checked.errors.join("\n"));
  return replay.records;
}

// "valid" is the base level. "consistent" also refuses a record whose own
// facts contradict each other, which inspect() reports as warnings.
function validate(doc, options) {
  const level = options?.level ?? "valid";
  if (level === "valid") return checkRecord(doc);
  if (level !== "consistent") throw new RangeError("Expected the level valid or consistent");
  const {errors, warnings} = inspect(doc);
  const all = [...errors, ...warnings.filter(contradiction)];
  return {valid:!all.length, errors:all};
}

function inspect(doc) {
  const warnings = [];
  return {...checkRecord(doc, warnings), warnings};
}

// JSON.parse keeps the last of two equal keys and silently drops the other.
function repeatedKey(text) {
  const open = [];
  for (const [token, colon] of text.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"(\s*:)?|[{}]/g)) {
    if (token === "{") open.push(new Set());
    else if (token === "}") open.pop();
    else if (colon) {
      const key = JSON.parse(token.slice(0, -colon.length)), keys = open.at(-1);
      if (keys.has(key)) return key;
      keys.add(key);
    }
  }
}

// The same findings as inspect() for software rather than people. A schema
// issue has the place and rule that failed. Other codes are in checks.json.
function diagnose(input) {
  const warnings = [], trace = {};
  const {valid, errors} = checkRecord(input, warnings, trace);
  const describe = severity => text => {
    const [, code, message] = /^(ORR-\d{3}) (.*)$/s.exec(text) ?? [, "record", text];
    return {code, severity, ...(severity === "warning" && contradiction(text) && {level:"consistent"}), message};
  };
  if (!trace.schema) return {valid, issues:[...errors.map(describe("error")), ...warnings.map(describe("warning"))]};
  const issues = new Map();
  for (const error of trace.schema) {
    const message = schemaMessage(error, input);
    const issue = {code:"schema", severity:"error", message, path:error.instancePath, keyword:error.keyword, params:error.params};
    issues.set(JSON.stringify([message, issue.path, issue.keyword]), issue);
  }
  return {valid, issues:[...issues.values(), ...warnings.map(describe("warning"))]};
}

function parse(input, warnings) {
  const text = typeof input === "string" ? input : new TextDecoder("utf-8", {fatal:true}).decode(input);
  // The numeric spelling of a position is only available at parse time.
  const doc = JSON.parse(text, function (key, value, context) {
    if (typeof value === "number" && !Number.isFinite(value)) throw new TypeError("Expected finite numbers");
    if (warnings && key === "position" && context.source?.includes(".")) {
      warnings.push("ORR-037 Position written as a decimal: " + context.source);
    }
    return value;
  });
  const repeated = warnings && repeatedKey(text);
  if (repeated !== undefined) warnings.push("ORR-120 Repeated JSON key " + JSON.stringify(repeated));
  return doc;
}

function checked(doc, warnings) {
  const {valid, errors} = checkRecord(doc, warnings);
  if (!valid) throw new TypeError(errors.join("\n"));
  return doc;
}

function normalize(doc) {
  return expandFinish(checked(doc));
}

// A local ID is convenient for one board, but it cannot identify a race
// across a season. Check the wire form before expansion supplies the default.
function normalizeMember(doc) {
  if (doc?.results && (typeof doc.id !== "string" || !doc.id.trim()))
    throw Error("Supply a compact race ID for season membership");
  return normalize(doc);
}

function read(input) {
  return normalize(parse(input));
}

function serialize(doc, warnings) {
  const text = JSON.stringify(doc, (key, value) => {
    if (typeof value === "number" && !Number.isFinite(value)) throw new TypeError("Expected finite numbers");
    return value;
  }, 2);
  checked(JSON.parse(text), warnings);
  return text + "\n";
}

function write(doc) {
  return serialize(doc);
}

function extensionKey(key) {
  if (typeof key !== "string" || !/^x-.+/.test(key)) throw new TypeError("Expected an x- extension key");
}

function declareExtension(doc, key, declaration) {
  extensionKey(key);
  if (typeof declaration?.about !== "string" || !declaration.about.trim()) {
    throw new TypeError("Extension declaration requires about");
  }
  return {...doc, extensions: {...doc.extensions, [key]: declaration}};
}

function getExtension(object, key) {
  extensionKey(key);
  return Object.hasOwn(object, key) ? object[key] : undefined;
}

// Explicit migration only. An issued rules edition is immutable and its
// fingerprint includes the original wire version.
function upgrade(input, {to = latest} = {}) {
  if (!supports(to, 7)) throw new RangeError("Upgrade to a version from 0.7 through " + latest);
  if (supports(input?.orr) && minor(input.orr) > minor(to)) throw new RangeError("Cannot take an ORR " + input.orr + " record back to " + to);
  const early = input?.orr === "0.2" || input?.orr === "0.3";
  const doc = early ? earlyRecord(input) : read(write(input));
  if (doc.kind === "collection") throw Error("Rebuild the collection from upgraded files instead");
  if (doc.kind === "rules") {
    if (doc.orr === "0.4") throw Error("Keep the original rules edition or issue a new version");
    return doc;
  }
  const next = early ? upgradeRaceTerms(doc) : current(doc);
  // Older files could declare an age group on the class and list a skill
  // group only on its session. Keep both without inventing a priority.
  if (minor(doc.orr) < 7 && (doc.kind ?? "race") === "race" && doc.sessions?.some(s => s.tier)) {
    const scoped = new Map(doc.sessions.filter(s => s.tier).map(s => [s.id,s]));
    const only = next.classes?.length === 1 ? next.classes[0].id : undefined;
    for (const group of next.classes ?? []) {
      if (!group.divisions) continue;
      const names = new Set(group.divisions);
      for (const session of scoped.values()) {
        if ((session.class ?? only) === group.id) names.add(session.tier);
      }
      group.divisions = [...names];
    }
    if (next.classifications) next.classifications = next.classifications.map(row => {
      const source = scoped.get(row.session);
      if (!source || row.division != null) return row;
      return {...row, division:source.tier, ...(row.class == null && source.class != null && {class:source.class})};
    });
  }
  return checked({...next, orr:to});
}

// Match by typed record ID in a complete set, including the parent itself.
function eventRaces(id, documents) {
  const records = Array.from(documents, normalizeMember);
  return eventGraph(records).flatten(id);
}

module.exports = {checkedHistory, eventRaces, normalize, normalizeMember, parse, serialize, read, write, upgrade, validate, inspect, diagnose, validateRuleInput, declareExtension, getExtension};
