"use strict";

const {raceIdentityChecks} = require("./race-identity.js");

// Locations are data. Validation never opens a file or follows a URL.
function catalogueChecks(doc, report, warnings) {
  const ids = new Set(), locations = new Set();
  const track = warnings && raceIdentityChecks();
  for (const {id, record, snapshot} of doc.races) {
    const fail = reason => report(83, "Catalogue entry " + id + ": " + reason);
    if (ids.has(id)) fail("duplicate key");
    ids.add(id);
    if (!record) continue;
    const key = JSON.stringify([record.path, record.url, record.member]);
    if (locations.has(key)) fail("duplicate location");
    locations.add(key);
    if (record.url) {
      try {
        const url = new URL(record.url);
        if (url.username || url.password || url.hash) fail("unexpected URL credentials or fragment");
      } catch { fail("invalid URL"); }
    }
    const audit = snapshot?.audit;
    if (audit && (audit.fingerprint !== snapshot.fingerprint || audit.revision !== snapshot.revision))
      fail("audit refers to different content or revision");
    if (snapshot && track) track("Catalogue entry " + id, snapshot.ids, snapshot.fingerprint, report, snapshot.classes);
  }
}

module.exports = {catalogueChecks};
