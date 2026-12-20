"use strict";

const {isDeepStrictEqual} = require("node:util");

const inactive = new Set(["planned", "cancelled", "postponed"]);
const cancelled = new Set(["cancelled", "postponed"]);

function resultRow(row) {
  return row.position !== undefined || row.status !== undefined || row.points !== undefined ||
    row.lap_count > 0 || row.total_time !== undefined || row.holeshot !== undefined ||
    row.laps?.length > 0 || row.best_laps?.length > 0 || Object.keys(row.marks ?? {}).length > 0 ||
    Object.keys(row.by_heat ?? {}).length > 0 || Object.keys(row.by_session ?? {}).length > 0;
}

function statusChecks(row, label, hasResults, report) {
  if (row.postponed_to !== undefined && (row.status !== "postponed" || row.postponed_to < row.date)) {
    report(92, label + ": replacement date requires postponement and cannot precede the original date");
  }
  if (cancelled.has(row.status) && hasResults) report(92, label + ": " + row.status + " activity has results");
}

function archiveChecks(doc, report, warnings) {
  if (!warnings && doc.orr < "0.8") return;
  const sources = [...(doc.event?.sources ?? []), ...(doc.sources ?? []),
    ...(doc.kind === "interpretation" ? doc.orders.flatMap(order => order.sources ?? []) : []),
    ...[doc, ...(Array.isArray(doc.series) ? doc.series : [])].flatMap(group =>
      (group.ratings ?? []).map(row => row.source).filter(Boolean))];
  for (const row of sources) {
    if (!row.archive) continue;
    try {
      const url = new URL(row.archive);
      if (url.username || url.password || !["https:", "http:"].includes(url.protocol)) throw Error();
    } catch {
      report(94, "Archive must be an HTTP(S) URL without credentials");
    }
  }
  if ((doc.kind ?? "race") !== "race") return;
  const event = doc.event;
  if (doc.field_size !== undefined && !doc.evidence?.participants) {
    report(91, "Race " + event.id + ": field_size requires evidence.participants");
  }
  if (event.timezone !== undefined) {
    try {
      if (!/^[A-Za-z]/.test(event.timezone)) throw Error();
      new Intl.DateTimeFormat("en", {timeZone:event.timezone});
    } catch {
      report(95, "Race " + event.id + ": unknown IANA timezone " + event.timezone);
    }
  }

  const linkedResults = new Set();
  let raceResults = false;
  const tables = new Map();
  for (const table of doc.classifications ?? []) {
    if (table.kind === "grid" || !table.entries.some(resultRow)) continue;
    raceResults = true;
    if (table.session) linkedResults.add(table.session);
    for (const id of table.sessions ?? []) linkedResults.add(id);
    if (!warnings || !table.class) continue;
    const key = JSON.stringify([table.kind, table.measure, table.scope ?? "participant", table.entries.length]);
    const matching = tables.get(key) ?? [];
    const copied = matching.find(prior => prior.class !== table.class && isDeepStrictEqual(prior.entries,table.entries));
    if (copied) report(89, `Classifications ${copied.id} (${copied.class}) and ${table.id} (${table.class}) have identical rows`);
    matching.push(table);
    tables.set(key, matching);
  }

  for (const session of doc.sessions ?? []) {
    const rows = [...(session.standings ?? []), ...(session.heats ?? []).flatMap(heat => heat.entries)];
    const hasResults = linkedResults.has(session.id) || rows.some(resultRow);
    raceResults ||= hasResults;
    if (doc.orr >= "0.8") statusChecks(session, "Session " + session.id, hasResults, report);
    if (warnings && !inactive.has(session.status) && !hasResults && (session.seeds?.length || rows.length)) {
      report(90, "Session " + session.id + " lists participants but has no results");
    }
  }
  if (doc.orr >= "0.8") statusChecks(event, "Race " + event.id, raceResults, report);
  if (warnings && !inactive.has(event.status) && !raceResults && doc.participants.length) {
    report(90, "Race " + event.id + " lists participants but has no results");
  }
}

module.exports = {archiveChecks};
