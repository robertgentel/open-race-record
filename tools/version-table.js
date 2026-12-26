"use strict";

// Ask the reader for the first marker that accepts each field. Use current()
// before schema validation so unrelated required fields cannot mask a gate.
const {current, drafts, versions, minor, versionFields, earlyRecord, upgradeRaceTerms} = require("../lib/versions.js");
const {recordKinds} = require("../lib/validators.js");
const {validate} = require("../lib/data.js");
const {sportingContextChecks, eventFields, locationRefs} = require("../lib/sporting-context.js");
const {collectionChecks} = require("../lib/collection.js");
const {layoutSince} = require("../lib/parts.js");

const code = text => "`" + text + "`";
const location = (kind, path) => kind + (path ? "." + path.replaceAll("/*", "[]").replaceAll("/", ".") : "");

function first(accepts) {
  const version = versions.find(accepts);
  if (!version) throw Error("No ORR version accepts this field");
  return version;
}

function accepts(doc, check, markers = versions) {
  return first(orr => {
    let allowed = true;
    try {
      const view = current({...doc, orr});
      if (!markers.includes(view.orr)) return false;
      if (check) check(view, () => { allowed = false; });
    } catch (err) {
      if (!/requires? ORR/.test(err.message)) throw err;
      return false;
    }
    return allowed;
  });
}

function versionTable() {
  const rows = [];
  function add(field, version, old = "—", target = "Unchanged") {
    rows.push({field, version, old, target});
  }
  const schema = kind => require("../schema/" + kind + ".schema.json");
  for (const kind of [...recordKinds, "finish"]) {
    const markers = schema(kind).properties.orr.enum;
    const since = accepts({kind}, undefined, markers);
    if (kind === "finish") add("Compact race " + code("results"), since, "—", "Participants and finish entries");
    else add("Document " + code(kind), since, "—",
      kind === "rules" ? "Keep the issued edition" : kind === "collection" ? "Rebuild the manifest" : "Same kind");
  }

  for (const [kind, paths] of Object.entries(versionFields.fields)) {
    for (const [path, names] of Object.entries(paths)) {
      for (const [old, key] of Object.entries(names)) {
        add(code(location(kind, path) + "." + key), current({kind, orr:"0.4"}).orr, code(old), code(key));
      }
    }
  }
  const early = earlyRecord({orr:drafts[0], event:{}, participants:[{callsign:""}]});
  add("Draft participant callsign (upgrade only)", drafts[0], code('callsign: ""'), code(Object.keys(early.participants[0])[0] + ".callsign"));
  for (const kind of ["race", "season"]) add(code(kind + ".rulings"), accepts({kind, rulings:[]}));

  const race = {event:{id:"r"}, participants:[], classifications:[{id:"f",kind:"finish",published:true,field:"a",entries:[]}]};
  const reading = {kind:"interpretation", by:"Club", date:"2026-01-01", about:{race:"r"},
    orders:[{kind:"finish",method:"by time",complete:false,field:"a",entries:[]}]};
  add(code("race.classifications[].field"), first(orr => validate({...race, orr}).valid));
  add(code("interpretation.orders[].field"), first(orr => validate({...reading, orr}).valid));
  add(code("collection.layout") + " for " + schema("collection").properties.layout.enum.map(code).join(" or "),
    "0." + layoutSince);
  add(code("collection.missing_races"), accepts({kind:"collection", files:[], missing_races:[]}, collectionChecks));
  add(code("collection.files[].kind") + " = " + code("evidence"),
    accepts({kind:"collection", files:[{kind:"evidence"}]}, collectionChecks));

  const terms = {classes:[{tiers:["A"]}], sessions:[{tier:"A", heats:[{side:"losers"}]}],
    courses:[{sim:{}, environment:"virtual"}], progressions:[{reason:"drop-to-losers"}, {reason:"fastest-loser"}]};
  const modern = first(orr => upgradeRaceTerms({...terms, orr}).classes[0].tiers !== undefined);
  const converted = upgradeRaceTerms({...terms, orr:versions[0]});
  add("Race or season class", modern, code("tiers"), Object.keys(converted.classes[0]).map(code).join(" and "));
  add("Race session", modern, code("tier"), code(Object.keys(converted.sessions[0]).find(k => k !== "heats")));
  add("Heat " + code("side"), modern, code("losers"), code(converted.sessions[0].heats[0].side));
  terms.progressions.forEach(({reason}, i) => add("Advancement " + code("reason"), modern, code(reason),
    code(converted.progressions[i].reason)));
  add("Event, course or session", modern, code("sim"), code(Object.keys(converted.courses[0])[0] + ".sim"));
  add("Course", modern, code('environment: "virtual"'), code(Object.keys(converted.courses[0])[0] + ".environment"));

  function fields(kind, path, keys, value = true, label = "", check) {
    const group = {};
    for (const key of keys) {
      const parts = path ? path.split("/") : [];
      const input = parts.reduceRight((row, k) => k === "*" ? [row] : {[k]:row}, {[key]:value});
      const since = accepts({kind, ...input}, check);
      (group[since] ??= []).push(code(location(kind, path) + "." + key));
    }
    for (const [since, names] of Object.entries(group)) add(names.join(", ") + label, since);
  }
  for (const [kind, paths] of Object.entries(versionFields.fieldsSince08)) {
    for (const [path, keys] of Object.entries(paths)) fields(kind, path, keys);
  }
  for (const value of versionFields.sessionStatuses) fields("race", "sessions/*", ["status"], value, " = " + code(value));
  fields("race", "", ["field_size_evidence"]);
  fields("race", "participants/*", ["unnamed"]);
  add(code("catalogue.races[].snapshot.classes"), schema("catalogue").if.properties.orr.enum[0]);
  fields("race", "event", eventFields, [], "", sportingContextChecks);
  fields("race", "courses/*", locationRefs, true, "", sportingContextChecks);
  for (const kind of ["race","season","leaderboard"]) {
    fields(kind, "participants/*", ["representing_country"], true, "", sportingContextChecks);
  }
  add(code("leaderboard.calculation") + " with " + code("id"), schema("leaderboard").dependentSchemas.calculation.properties.orr.enum[0]);
  fields("race", "event", versionFields.eventFields12);
  fields("race", "event", ["start_time"]);
  for (const path of versionFields.endTimePaths) fields("race", path.join("/"), ["end_time"]);
  for (const [kind, paths] of Object.entries(versionFields.partialDates)) {
    for (const [path, ...keys] of paths) fields(kind, path, keys, "2026", " (year or month)");
  }
  for (const [kind, paths] of Object.entries(versionFields.statusRows)) {
    for (const path of paths) fields(kind, path, ["status"], "dnq", " = " + code("dnq"));
  }
  for (const kind of ["race", "leaderboard"]) {
    for (const path of kind === "race" ? versionFields.entryRows : ["classifications/*/entries/*"]) {
      fields(kind, path, versionFields.entryFields14);
      fields(kind, path + "/penalties/*", ["included"]);
    }
  }
  for (const path of versionFields.pointsPaths) {
    fields("season", path, ["dnq"]);
    fields("season", path, ["use_position"], ["dnq"], " includes " + code("dnq"));
  }
  fields("race", "event", ["inferred"]);
  fields("event", "", ["inferred"]);

  for (const [kind, path] of [["season", "standings/*"], ["season", "series/*/standings/*"], ["leaderboard", "standings/*"]]) {
    fields(kind, path, ["columns"], []);
    fields(kind, path + "/entries/*", ["cells"], []);
  }

  // A compact board goes through expansion before the full-race gates.
  const board = (row, header = {}) => first(orr => validate({orr, ...header, results:[{name:"A", position:2, ...row}]}).valid);
  add("Compact race " + code("date") + " (year or month)", board({}, {date:"2026"}));
  add(code("results[].status") + " = " + code("dnq") + " on a board", board({status:"dnq"}));
  for (const key of ["gap", "interval"]) add(code("results[]." + key) + " on a board", board({[key]:{time:1}}));
  return ["| Field | First version | Older spelling | Converts to |", "|---|---|---|---|",
    ...rows.sort((a,b) => minor(a.version) - minor(b.version)).map(({field,version,old,target}) =>
      "| " + field + " | " + version + " | " + old + " | " + target + " |")].join("\n");
}

module.exports = {versionTable};
