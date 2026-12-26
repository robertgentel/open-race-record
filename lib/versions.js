"use strict";

// Visit only format-owned locations. User extensions and arbitrary JSON may use
// identical names. Never rewrite the original document under a hash or signature.
const fields = require("../schema/legacy-fields.json");
const {versions, latest, minor, supports} = require("./version-numbers.js");
const {dateRange} = require("./dates.js");

const drafts = ["0.2", "0.3"];
const sourceFields = ["archive", "archived_at", "visibility", "licence"];
const fieldsSince08 = {
  race: {
    "": ["field_size"],
    event: ["ids", "timezone", "status", "postponed_to"],
    "event/sources/*": sourceFields,
    "sessions/*": ["postponed_to"],
    "classifications/*": ["comparable", "reason", "by", "date"],
    "ratings/*/source": sourceFields,
  },
  season: {"sources/*": sourceFields, "ratings/*/source": sourceFields, "series/*/ratings/*/source": sourceFields},
  interpretation: {"sources/*": sourceFields, "orders/*/sources/*": sourceFields},
  leaderboard: {"classifications/*": ["comparable", "reason", "by", "date"], "ratings/*/source": sourceFields},
  racers: {"racers/*": ["name", "callsign", "private", "title_form", "title_form_source"], "ratings/*/source": sourceFields},
  catalogue: {"races/*/snapshot": ["ids"]},
};

function visit(value, path, rename) {
  if (path.length === 0) {
    if (value && typeof value === "object" && !Array.isArray(value)) rename(value);
    return;
  }
  const [key, ...rest] = path;
  if (key === "*") {
    if (Array.isArray(value)) for (const child of value) visit(child, rest, rename);
  } else if (value && Object.hasOwn(value,key)) visit(value[key], rest, rename);
}

// Keep retired fields as opaque data on their original records. Only the
// validation view and explicit upgrades use this copy.
function archiveSetup(row, declarations, course = false) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return row;
  const settings = Object.hasOwn(row, "sim");
  const location = course && row.environment === "virtual";
  if (!settings && !location) return row;
  if (settings && (!row.sim || typeof row.sim !== "object" || Array.isArray(row.sim)))
    throw Error("Expected an object for legacy sim settings");
  const copy = {...row};
  let key = "x-orr-legacy-setup";
  for (let i = 2; Object.hasOwn(row, key) || Object.hasOwn(declarations.original, key); i++) key = "x-orr-legacy-setup-" + i;
  if (declarations.next) declarations.next[key] = {about:"Original race setup"};
  const setup = copy[key] = {};
  if (settings) {
    setup.sim = row.sim;
    delete copy.sim;
  }
  if (location) {
    setup.environment = row.environment;
    delete copy.environment;
  }
  return copy;
}

// Only these enum slots carry the old terms. Preserve organizer wording,
// extensions and the original revision when making the validation view.
function advancement(row) {
  if (row?.reason === "drop-to-losers") return {...row,reason:"to-elimination-bracket"};
  if (row?.reason === "fastest-loser") return {...row,reason:"time-qualifier"};
  return row;
}

function withAdvances(owner) {
  const rows = owner?.rules?.advance;
  if (!Array.isArray(rows)) return owner;
  return {...owner,rules:{...owner.rules,advance:rows.map(advancement)}};
}

// The former skill list was explicitly ordered. The age and category
// labels alongside it were not. Preserve both facts in the normalized copy.
function archiveClass(row) {
  const group = withAdvances(row);
  if (!group || !Object.hasOwn(group,"tiers")) return group;
  if (!Array.isArray(group.tiers) || (group.divisions !== undefined && !Array.isArray(group.divisions)))
    throw Error("Expected a list of class divisions");
  if (Object.hasOwn(group,"division_order")) throw Error("Both tiers and division_order supplied");
  const {tiers,...copy} = group;
  copy.divisions = [...new Set([...tiers,...(copy.divisions ?? [])])];
  if (tiers.length) copy.division_order = tiers;
  return copy;
}

function archiveSession(row, declarations) {
  let session = withAdvances(archiveSetup(row, declarations));
  if (session && Object.hasOwn(session,"tier")) {
    if (Object.hasOwn(session,"division")) throw Error("Both tier and division supplied");
    const {tier,...copy} = session;
    session = {...copy, division:tier};
  }
  if (!Array.isArray(session?.heats)) return session;
  const heats = session.heats.map(heat => heat?.side === "losers" ? {...heat,side:"elimination"} : heat);
  return {...session,heats};
}

const sessionStatuses = ["practice","exhibition","postponed"];
const eventFields12 = ["activity", "level", "championship"];
const endTimePaths = [["sessions","*"], ["sessions","*","heats","*"]];
const entryFields14 = ["gap", "interval", "inferred"];
const pointsPaths = ["scoring/points", "series/*/scoring/points"];

function current(input) {
  const legacy = input.orr === "0.4";
  if (!supports(input.orr)) throw Error("Unsupported ORR record version");
  if (legacy && input.kind === "catalogue") throw Error("Catalogues require ORR 0.5");
  if (legacy && input.kind === "racers") throw Error("Racer registries require ORR 0.5");
  const doc = legacy ? structuredClone(input) : input;
  const kind = doc.kind ?? "race";
  if (kind === "race" && minor(doc.orr) < 9 && (Object.hasOwn(doc,"field_size_evidence") ||
      (Array.isArray(doc.participants) && doc.participants.some(p => p && Object.hasOwn(p,"unnamed"))))) {
    throw Error("Field size citations and unnamed places require ORR 0.9");
  }
  if (minor(doc.orr) < 8) {
    for (const [path, keys] of Object.entries(fieldsSince08[kind] ?? {})) {
      visit(doc, path ? path.split("/") : [], row => {
        for (const key of keys) if (Object.hasOwn(row,key)) throw Error(key + " requires ORR 0.8");
      });
    }
    if (kind === "race" && Array.isArray(doc.sessions) &&
        doc.sessions.some(s => sessionStatuses.includes(s?.status))) {
      throw Error("Session status requires ORR 0.8");
    }
  }
  if (kind === "race" && minor(doc.orr) < 12 && doc.event !== null && typeof doc.event === "object") {
    for (const key of eventFields12) {
      if (Object.hasOwn(doc.event, key)) throw Error(key + " requires ORR 0.12");
    }
  }
  if (kind === "race" && minor(doc.orr) < 13) {
    if (doc.event !== null && typeof doc.event === "object" && Object.hasOwn(doc.event, "start_time"))
      throw Error("An event's start_time requires ORR 0.13");
    for (const path of endTimePaths) visit(doc, path, row => {
      if (Object.hasOwn(row,"end_time")) throw Error("end_time requires ORR 0.13");
    });
  }
  if (minor(doc.orr) < 14) since14(doc, kind);
  if (minor(doc.orr) < 15 && (kind === "season" || kind === "leaderboard")) {
    for (const path of ["standings/*", "series/*/standings/*"]) visit(doc, path.split("/"), table => {
      if (Object.hasOwn(table, "columns") || (Array.isArray(table.entries) &&
          table.entries.some(row => row && Object.hasOwn(row, "cells")))) {
        throw Error("Printed standings columns and cells require ORR 0.15");
      }
    });
  }
  if (legacy && Object.hasOwn(doc,"rulings") && ["race","season"].includes(kind)) {
    throw Error("Rulings require ORR 0.5");
  }
  if (legacy) doc.orr = "0.5";
  for (const [path,aliases] of Object.entries(fields[kind] ?? {})) {
    visit(doc,path ? path.split("/") : [], obj => {
      // 'series' is the old calendar key and the new list key. Move old
      // keys as a group, independent of the order of properties in JSON.
      const moves = [];
      for (const [old,key] of Object.entries(aliases)) {
        if (legacy && !Object.hasOwn(aliases,key) && Object.hasOwn(obj,key))
          throw Error(key+" requires ORR 0.5");
        if (!Object.hasOwn(obj,old)) continue;
        if (legacy) moves.push([old,key,obj[old]]);
        else if (old.startsWith("x-")) throw Error("Use "+key+" instead of "+old+" in ORR 0.5");
      }
      for (const [old] of moves) delete obj[old];
      for (const [,key,value] of moves) obj[key] = value;
    });
  }
  return upgradeRaceTerms(doc);
}

// Where each kind may hold what ORR 0.14 added. A path ends at an object.
const raceDates = [["event", "date", "date_end"], ["sessions/*", "date"]];
const entryRows = ["sessions/*/heats/*/entries/*", "sessions/*/standings/*", "classifications/*/entries/*"];
const partialDates = {
  race: raceDates,
  event: [["", "date", "date_end"]],
  catalogue: [["races/*", "date"], ["races/*/snapshot", "date"]],
  season: [["season", "start", "end"], ["rounds/*", "date"]],
  leaderboard: [["rounds/*", "date"]]
};
const statusRows = {
  race: entryRows,
  leaderboard: ["classifications/*/entries/*", "standings/*/entries/*"],
  season: ["standings/*/entries/*", "series/*/standings/*/entries/*"],
  profile: ["results/*", "contexts/*/results/*"]
};

function since14(doc, kind) {
  const need = what => { throw Error(what + " requires ORR 0.14"); };
  const each = (path, check) => visit(doc, path ? path.split("/") : [], check);
  for (const [path, ...keys] of partialDates[kind] ?? []) each(path, row => {
    for (const key of keys) {
      if (dateRange(row[key]) && row[key].length < 10) need("A partial date");
    }
  });
  for (const path of statusRows[kind] ?? []) each(path, row => {
    if (row.status === "dnq") need("Status dnq");
  });
  if (kind === "race" || kind === "leaderboard") {
    for (const path of kind === "race" ? entryRows : ["classifications/*/entries/*"]) each(path, row => {
      for (const key of entryFields14) if (Object.hasOwn(row, key)) need(key);
      if (Array.isArray(row.penalties) && row.penalties.some(p => p && Object.hasOwn(p, "included")))
        need("included on a penalty");
    });
  }
  if (kind === "season") for (const path of pointsPaths) each(path, row => {
    if (Object.hasOwn(row, "dnq") || (Array.isArray(row.use_position) && row.use_position.includes("dnq")))
      need("Scoring dnq");
  });
  if (kind === "race" || kind === "event") each(kind === "race" ? "event" : "", row => {
    if (Object.hasOwn(row, "inferred")) need("inferred");
  });
}

function upgradeRaceTerms(doc) {
  const kind = doc.kind ?? "race";
  if (kind === "season" && minor(doc.orr) < 7 && Array.isArray(doc.classes))
    return {...doc,classes:doc.classes.map(archiveClass)};
  if (kind === "race" && minor(doc.orr) < 7) {
    const copy = {...withAdvances(doc)};
    const declarations = {original:doc.extensions ?? {}};
    if (Object.keys(declarations.original).length) {
      copy.extensions = {...declarations.original};
      declarations.next = copy.extensions;
    }
    if (doc.event) copy.event = archiveSetup(doc.event, declarations);
    if (Array.isArray(doc.courses)) copy.courses = doc.courses.map(row => archiveSetup(row, declarations, true));
    if (Array.isArray(doc.classes)) copy.classes = doc.classes.map(archiveClass);
    if (Array.isArray(doc.brackets)) copy.brackets = doc.brackets.map(withAdvances);
    if (Array.isArray(doc.sessions)) copy.sessions = doc.sessions.map(row => archiveSession(row, declarations));
    if (Array.isArray(doc.progressions)) copy.progressions = doc.progressions.map(advancement);
    return copy;
  }
  return doc;
}

// Only upgrade() accepts these drafts. They predate the 0.4 extension aliases.
// A season called its calendar "series". Race event.series is unrelated.
function earlyRecord(input) {
  const doc = structuredClone(input);
  const kind = doc.kind ?? "race";
  if (kind === "season") {
    if (Object.hasOwn(doc,"calendar")) throw Error("Expected series in an early season");
    doc.calendar = doc.series;
    delete doc.series;
  } else if (kind !== "race" || !doc.event || !Array.isArray(doc.participants)) {
    throw Error("Expected an early full race or season");
  }
  // Some timing exports use an empty cell for an unknown callsign. Preserve
  // that distinction without inventing a name or replacing a printed value.
  const empty = doc.participants?.filter(row => row.callsign === "");
  if (empty?.length) {
    const taken = new Set([...Object.keys(doc.extensions ?? {}), ...empty.flatMap(Object.keys)]);
    let key = "x-orr-legacy";
    for (let i = 2; taken.has(key); i++) key = "x-orr-legacy-" + i;
    for (const row of empty) {
      row[key] = {callsign:row.callsign};
      delete row.callsign;
    }
    if (doc.extensions && Object.keys(doc.extensions).length)
      doc.extensions[key] = {about:"Empty callsign in the original record"};
  }
  return doc;
}

// The migration table uses the same paths as the reader.
const versionFields = {fields, fieldsSince08, sessionStatuses, eventFields12, endTimePaths,
  partialDates, statusRows, entryRows, entryFields14, pointsPaths};
module.exports = {drafts, versionFields, current, earlyRecord, upgradeRaceTerms, versions, latest, minor, supports};
