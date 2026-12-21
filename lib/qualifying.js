"use strict";

const {normalize} = require("./records.js");

// A TQ belongs to a published qualifying order. Resolve corrections first,
// even when the replacement no longer contains a published first place.
function officialQualifying(doc) {
  const race = normalize(doc);
  if ((race.kind ?? "race") !== "race") throw new TypeError("Expected an ORR race");
  return qualifyingOrders(race);
}

// Shared by the data API and the offline race demo. Accept an expanded race
// so the demo can reuse the same eligibility checks without bundling the parser.
function qualifyingOrders(race) {
  const tables = race.classifications ?? [];
  const unnamed = new Set(race.participants.filter(row => row.unnamed).map(row => row.id));
  const replaced = new Set(tables.map(row => row.supersedes));
  const soleClass = race.classes?.length === 1 ? race.classes[0].id : null;
  const candidates = tables.filter(row => row.kind === "qualifying" && row.published === true &&
    (row.scope ?? "participant") === "participant" && !replaced.has(row.id));
  const key = row => JSON.stringify([row.class ?? soleClass, row.division ?? null, row.field ?? null]);
  const counts = new Map();
  for (const row of candidates) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);

  return candidates.map(table => {
    const result = {classification:table.id, class:table.class ?? soleClass, field:table.field ?? null,
      ...(table.division && {division:table.division}),
      status:"recorded", positions:[], topQualifiers:[]};
    if (counts.get(key(table)) > 1) return {...result, status:"ambiguous"};
    const evidence = table.evidence?.results;
    if (["missing","lost","not-applicable"].includes(evidence?.coverage) ||
        evidence?.origin === "reconstructed") return {...result, status:"unavailable"};

    const seen = new Set();
    const positions = [];
    for (const entry of table.entries) {
      const {participant,position,status,withheld} = entry;
      if (!participant || entry.org !== undefined || seen.has(participant) ||
          (entry.class && result.class && entry.class !== result.class)) {
        return {...result, status:"invalid"};
      }
      seen.add(participant);
      if (unnamed.has(participant)) continue;
      if (!Number.isSafeInteger(position) || position < 1 || (status && status !== "finished") ||
          withheld?.some(field => ["position","participant","status"].includes(field))) continue;
      positions.push({participant,position});
    }
    if (!positions.length) return {...result, status:"unavailable"};
    const topQualifiers = positions.filter(row => row.position === 1).map(row => row.participant);
    return {...result, positions, topQualifiers};
  });
}

module.exports = {officialQualifying, qualifyingOrders};
