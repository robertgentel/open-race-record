"use strict";

// Node-only entry point. Reading records and embedding the viewer need no filesystem.
const fs = require("node:fs/promises");
require("./compiler.js");
const {inspect, parse, serialize} = require("./records.js");
const {reporter, entriesChecks} = require("./checks.js");
const {raceIdentityChecks, raceClassNames} = require("./race-identity.js");
const {contradiction} = require("./consistency.js");
const {eventGraph} = require("./events.js");
const {fingerprint} = require("./fingerprint.js");

async function writeFile(path, doc) {
  // Finish validation and encoding before opening an existing destination.
  const warnings = [];
  const text = serialize(doc, warnings);
  await fs.writeFile(path, text, "utf8");
  return warnings;
}

async function checkFiles(paths, {level = "valid"} = {}) {
  if (!["valid", "consistent"].includes(level)) throw new RangeError("Expected the level valid or consistent");
  const results = [], races = new Map(), registrations = [], events = [], identities = [];
  const track = raceIdentityChecks();
  // Keep only the participant IDs needed for cross-file checks, not all lap data.
  for (const path of paths) {
    const result = {path, kind:"unknown", valid:false, errors:[], warnings:[]};
    results.push(result);
    try {
      let doc = parse(await fs.readFile(path), result.warnings);
      if (doc && typeof doc === "object" && !Array.isArray(doc)) {
        if (doc.kind === undefined) result.kind = "race";
        else if (typeof doc.kind === "string") result.kind = doc.kind;
      }
      const {errors, warnings} = inspect(doc);
      result.errors.push(...errors);
      result.warnings.push(...warnings);
      const suffix = /\.(entries|event|season|rules|catalogue|racers|leaderboard|profile|changes|history)\.orr\.json$/.exec(String(path));
      if (suffix && suffix[1] !== result.kind) result.errors.push("Expected a " + suffix[1] + " file");
      if (result.errors.length) continue;
      if (result.kind === "race") {
        const explicit = !doc.results || doc.id?.trim();
        const content = await fingerprint(doc);
        doc = require("./compact.js").expandFinish(doc);
        if (explicit) identities.push({event:{id:doc.event.id}});
        track(path, doc.event.ids, content, reporter(result.errors, result.warnings), raceClassNames(doc.classes));
        const people = new Set(doc.participants.filter(p => !p.unnamed).map(p => p.id));
        // More than one matching race is ambiguous. Never pick by input order.
        races.set(doc.event.id, races.has(doc.event.id) ? null : people);
      } else if (result.kind === "event") events.push({doc, result});
      else if (result.kind === "entries") registrations.push({doc, result});
      result.valid = true;
    } catch (error) {
      result.errors.push(error.message);
    }
  }
  if (events.length) {
    try { eventGraph([...events.map(row => row.doc), ...identities], {partial:true}); }
    catch (error) {
      const result = events.find(row => row.doc.id === error.eventId)?.result ?? events[0].result;
      result.valid = false;
      result.errors.push(error.message);
    }
  }
  for (const {doc, result} of registrations) {
    if (!races.has(doc.event)) continue;
    const people = races.get(doc.event);
    const report = reporter(result.errors);
    if (!people) report(61, "Multiple race files for event " + doc.event);
    else entriesChecks(doc, report, people);
    result.valid = result.errors.length === 0;
  }
  if (level === "consistent") for (const result of results) {
    const found = result.warnings.filter(contradiction);
    result.warnings = result.warnings.filter(message => !contradiction(message));
    result.errors.push(...found);
    result.valid &&= !found.length;
  }
  return results;
}

module.exports = {checkFiles, writeFile};
