"use strict";

const {reporter} = require("./checks.js");

function raceClassNames(classes = []) {
  return [...new Set(classes.map(({id, name}) => name ?? id))];
}

function raceIdentityChecks(onPair) {
  const fingerprints = new Map(), systems = new Map();
  return (label, ids, fingerprint, warn, classes = []) => {
    const matched = new Set();
    if (fingerprint !== undefined) {
      if (fingerprints.has(fingerprint)) {
        const first = fingerprints.get(fingerprint);
        onPair?.(label, first);
        warn(88, `${label} repeats the race fingerprint of ${first}`);
        matched.add(first);
      } else fingerprints.set(fingerprint, label);
    }
    for (const [system, id] of Object.entries(ids ?? {})) {
      const key = JSON.stringify([system,String(id)]);
      let candidates = systems.get(key);
      if (!candidates) {
        candidates = [];
        systems.set(key, candidates);
      }
      const first = candidates.find(previous => !classes.length || !previous.classes.length
        || classes.some(name => previous.classes.includes(name)));
      if (first && !matched.has(first.label)) {
        onPair?.(label, first.label);
        warn(88, `${label} and ${first.label} share ${system} event ID ${id}`);
        matched.add(first.label);
      }
      candidates.push({label, classes});
    }
  };
}

async function inspectRaces(records) {
  const {fingerprint} = require("./fingerprint.js");
  const warnings = [], report = reporter([], warnings);
  const track = raceIdentityChecks();
  for await (const [label, record] of records) {
    if ((record?.kind ?? "race") !== "race" || (!record?.event && !record?.results)) {
      throw Error(`Expected a race record at ${label}`);
    }
    track(label, record.event?.ids, await fingerprint(record), report, raceClassNames(record.classes));
  }
  return {warnings};
}

module.exports = {inspectRaces, raceIdentityChecks, raceClassNames};
