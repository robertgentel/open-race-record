"use strict";

const {minor} = require("./version-numbers.js");

const {equal} = require("./equal.js");
const {dateRange} = require("./dates.js");

const inactive = new Set(["planned", "cancelled", "postponed"]);
const activities = new Set(["practice", "exhibition"]);
const cancelled = new Set(["cancelled", "postponed"]);

function resultRow(row) {
  return row.position !== undefined || row.status !== undefined || row.points !== undefined ||
    row.lap_count > 0 || row.total_time !== undefined || row.gap !== undefined || row.interval !== undefined || row.holeshot !== undefined ||
    row.laps?.length > 0 || row.best_laps?.length > 0 || Object.keys(row.marks ?? {}).length > 0 ||
    Object.keys(row.by_heat ?? {}).length > 0 || Object.keys(row.by_session ?? {}).length > 0;
}

function statusChecks(row, label, hasResults, report) {
  // postponed_to is a full day. It precedes a partial date only when it is before the whole period.
  if (row.postponed_to !== undefined && (row.status !== "postponed" || row.postponed_to < dateRange(row.date)?.first)) {
    report(92, label + ": replacement date requires postponement and cannot precede the original date");
  }
  if (cancelled.has(row.status) && hasResults) report(92, label + ": " + row.status + " activity has results");
}

// Revisions can be in any order. A local unnamed ID follows one chain,
// never another contest. Stop at cycles (reported by classificationChecks).
function classificationRoots(tables) {
  const byId = new Map(tables.map(t => [t.id,t])), roots = new Map();
  for (const table of tables) {
    const path = new Set();
    let id = table.id;
    while (byId.has(id) && !roots.has(id) && !path.has(id)) {
      path.add(id);
      const next = byId.get(id).supersedes;
      if (next === undefined) break;
      id = next;
    }
    for (const key of path) roots.set(key, roots.get(id) ?? id);
  }
  return roots;
}

// Count each result holder once across the current tables and timing rows.
// A DNS alone proves entry, but does not prove a start when the basis is unknown.
function resultHolders(doc) {
  const holders = new Set();
  const tables = doc.classifications ?? [];
  const replaced = new Set(tables.map(table => table.supersedes));
  function count(row) {
    if (row.status === "dns" && doc.field_size_evidence?.basis !== "entrants") return;
    if (row.participant && (row.mark !== undefined || resultRow(row))) holders.add(row.participant);
  }
  for (const table of tables) if (table.kind !== "grid" && !replaced.has(table.id)) {
    for (const row of table.entries) count(row);
  }
  for (const session of doc.sessions ?? []) {
    for (const row of session.standings ?? []) count(row);
    for (const heat of session.heats ?? []) for (const row of heat.entries) count(row);
  }
  return holders;
}

function fieldChecks(doc, report) {
  const citation = doc.field_size_evidence;
  const label = "Race " + doc.event.id + ": ";
  if (citation) {
    if (doc.field_size === undefined) report(97, label + "field_size_evidence requires field_size");
    else if (typeof citation.value === "number" && citation.value !== doc.field_size)
      report(97, label + "field_size differs from the cited number");
    if (citation.source.url) {
      try {
        const url = new URL(citation.source.url);
        if (url.username || url.password || !["https:", "http:"].includes(url.protocol)) throw Error();
      } catch {
        report(97, label + "field size source must be an HTTP(S) URL without credentials");
      }
    }
  }
  const unnamed = new Set();
  for (const row of doc.participants) if (row.unnamed) {
    unnamed.add(row.id);
    if (Object.keys(row).some(key => !["id","unnamed"].includes(key) && !key.startsWith("x-")))
      report(98, label + "unnamed place " + row.id + " carries participant details");
  }
  if (!unnamed.size && doc.field_size === undefined) return;
  const tables = doc.classifications ?? [];
  const roots = unnamed.size ? classificationRoots(tables) : null;
  const seen = new Map();
  for (const table of tables) {
    const local = new Set();
    for (const row of table.entries) {
      const id = row.participant;
      if (!unnamed.has(id)) continue;
      if (row.position == null || table.kind === "grid" || local.has(id) ||
          (seen.has(id) && seen.get(id) !== roots.get(table.id))) {
        report(98, "Classification " + table.id + ": expected a distinct, positioned unnamed place for " + id);
      }
      local.add(id);
      seen.set(id, roots.get(table.id));
    }
  }
  for (const id of unnamed) if (!seen.has(id)) report(98, label + "unnamed place " + id + " has no classification");
  if (doc.field_size === undefined) return;
  const holders = resultHolders(doc);
  if (doc.field_size < holders.size)
    report(97, label + "field_size " + doc.field_size + " is smaller than " + holders.size + " known result holders");
}

function recordSources(doc) {
  return [...(doc.event?.sources ?? []), ...(doc.sources ?? []),
    ...(doc.field_size_evidence ? [doc.field_size_evidence.source] : []),
    ...(doc.kind === "interpretation" ? doc.orders.flatMap(order => order.sources ?? []) : []),
    ...[doc, ...(Array.isArray(doc.series) ? doc.series : [])].flatMap(group =>
      (group.ratings ?? []).map(row => row.source).filter(Boolean))];
}

function archiveChecks(doc, report, warnings) {
  if (!warnings && minor(doc.orr) < 8) return;
  for (const row of recordSources(doc)) {
    if (!row.archive) continue;
    try {
      const url = new URL(row.archive);
      if (url.username || url.password || !["https:", "http:"].includes(url.protocol)) throw Error();
    } catch {
      report(94, "Archive must be an HTTP(S) URL without credentials");
    }
  }
  const site = doc.kind === "event" ? doc : doc.event;
  if (site?.timezone !== undefined) {
    try {
      if (!/^[A-Za-z]/.test(site.timezone)) throw Error();
      new Intl.DateTimeFormat("en", {timeZone:site.timezone});
    } catch {
      report(95, (doc.kind === "event" ? "Event " : "Race ") + site.id + ": unknown IANA timezone " + site.timezone);
    }
  }

  if ((doc.kind ?? "race") !== "race") return;
  const event = doc.event;
  if (minor(doc.orr) >= 9) fieldChecks(doc, report);
  if (doc.field_size !== undefined && !doc.evidence?.participants && !doc.field_size_evidence) {
    report(91, "Race " + event.id + ": field_size requires evidence.participants or a field size citation");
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
    const copied = matching.find(prior => prior.class !== table.class && equal(prior.entries,table.entries));
    if (copied) report(89, `Classifications ${copied.id} (${copied.class}) and ${table.id} (${table.class}) have identical rows`);
    matching.push(table);
    tables.set(key, matching);
  }

  for (const session of doc.sessions ?? []) {
    const rows = [...(session.standings ?? []), ...(session.heats ?? []).flatMap(heat => heat.entries)];
    const hasResults = linkedResults.has(session.id) || rows.some(resultRow);
    raceResults ||= hasResults;
    if (minor(doc.orr) >= 8) statusChecks(session, "Session " + session.id, hasResults, report);
    if (warnings && !inactive.has(session.status) && !hasResults && (session.seeds?.length || rows.length)) {
      report(90, "Session " + session.id + " lists participants but has no results");
    }
  }
  if (minor(doc.orr) >= 8) statusChecks(event, "Race " + event.id, raceResults, report);
  if (warnings && event.activity !== undefined && activities.has(event.status) && event.status !== event.activity) {
    report(122, "Race " + event.id + ": activity " + event.activity + " and status " + event.status + " disagree");
  }
  if (warnings && !inactive.has(event.status) && !raceResults && doc.participants.length) {
    report(90, "Race " + event.id + " lists participants but has no results");
  }
}

module.exports = {archiveChecks, recordSources, resultHolders, resultRow};
