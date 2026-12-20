"use strict";

const {reporter} = require("./checks.js");

function raceIdentityChecks() {
  const fingerprints = new Map(), systems = new Map();
  return (label, ids, fingerprint, warn) => {
    const matched = new Set();
    if (fingerprint !== undefined) {
      if (fingerprints.has(fingerprint)) {
        const first = fingerprints.get(fingerprint);
        warn(88, `${label} repeats the race fingerprint of ${first}`);
        matched.add(first);
      } else fingerprints.set(fingerprint, label);
    }
    for (const [system, id] of Object.entries(ids ?? {})) {
      const key = JSON.stringify([system,String(id)]);
      if (systems.has(key)) {
        const first = systems.get(key);
        if (!matched.has(first)) warn(88, `${label} and ${first} share ${system} event ID ${id}`);
        matched.add(first);
      } else systems.set(key, label);
    }
  };
}

async function inspectRaces(records) {
  const {fingerprint} = require("./history.js");
  const warnings = [], report = reporter([], warnings);
  const track = raceIdentityChecks();
  for await (const [label, record] of records) {
    if ((record?.kind ?? "race") !== "race" || (!record?.event && !record?.results)) {
      throw Error(`Expected a race record at ${label}`);
    }
    track(label, record.event?.ids, await fingerprint(record), report);
  }
  return {warnings};
}

module.exports = {inspectRaces, raceIdentityChecks};
