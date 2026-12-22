"use strict";

const {minor} = require("./version-numbers.js");

function unsafePath(path) {
  return typeof path !== "string" || /[\\:\0]/.test(path) ||
    path.split("/").some(part => !part || part === "." || part === "..");
}

// Check what the manifest says about itself. Only the collection tools can
// compare it with the bytes and identities of the files it lists.
function collectionChecks(doc, report) {
  const records = new Map(), typed = new Set();
  for (const entry of doc.files) {
    const {path, kind, id, version} = entry;
    if (path !== undefined) {
      if (unsafePath(path)) report(106, "unsafe path " + path);
      if (path === "collection.orr.json") report(106, "a manifest cannot list itself");
      if (records.has(path)) report(106, "repeated path " + path);
      records.set(path, entry);
      if (kind === "collection" && !path.endsWith("/collection.orr.json")) report(106, "expected a nested manifest at " + path);
      if (kind === "evidence" && path.endsWith(".orr.json")) report(106, "evidence cannot use a record name: " + path);
    }
    if (["race", "season", "event"].includes(kind)) {
      if (id === undefined) report(106, kind + " " + (path ?? entry.url) + " has no id");
      else if (typed.has(kind + ":" + id) && kind === "event") report(106, "repeated event " + id);
      typed.add(kind + ":" + id);
    }
    if (kind === "rules" && id === undefined) report(106, "rules file " + version + " has no id");
    if (kind === "evidence" && minor(doc.orr) < 10) report(106, "evidence files require ORR 0.10");
  }
  const targets = new Set();
  for (const {path, kind, for:target, id} of doc.files) {
    if (kind !== "history") continue;
    const record = records.get(target);
    if (!record || record.kind === "history" || record.id !== id || targets.has(target))
      report(106, "history " + path + " does not match one listed record");
    targets.add(target);
  }
  const missing = new Set();
  if (doc.missing_races && minor(doc.orr) < 6) report(106, "missing races require ORR 0.6");
  for (const {event} of doc.missing_races ?? []) {
    if (missing.has(event) || typed.has("race:" + event)) report(106, "missing race " + event + " is repeated or included");
    missing.add(event);
  }
}

module.exports = {collectionChecks};
