"use strict";

// Locations are data. Validation never opens a file or follows a URL.
function catalogueChecks(doc, report) {
  const ids = new Set(), locations = new Set();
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
  }
}

module.exports = {catalogueChecks};
