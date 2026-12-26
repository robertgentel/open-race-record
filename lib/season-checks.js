"use strict";

const {dateRange} = require("./dates.js");

// Interpret plain decimal totals only. The original cell is never changed.
function printedPoints(cell) {
  const text = cell.trim();
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(text)) return undefined;
  const points = Number(text);
  return Number.isFinite(points) && Math.abs(points) <= Number.MAX_SAFE_INTEGER ? points : undefined;
}
const {index, checkOrder, checkTotal, checkRatings, leaderboardEntries} = require("./checks.js");

// Only the selected rounds and classes are in scope for a series. A season
// may supply a class label without publishing a separate class directory.
function checkTables(scope, refs, classes, rounds, prefix) {
  const {report, entrant, warnings} = refs;
  const leaderboard = scope.kind === "leaderboard";
  const fraction = scope.scoring?.counting?.drop_fraction;
  if (fraction && fraction.numerator >= fraction.denominator) report(52, prefix + "drop fraction must be less than one");
  function checkClass(id) {
    if (id && (leaderboard || prefix || classes.size) && !classes.has(id)) report(4, prefix + "unknown class " + id);
  }
  function checkRound(id) {
    if (!rounds.has(id)) report(50, prefix + "unknown round " + id);
  }
  for (const table of scope.standings ?? []) {
    const label = prefix + "standings";
    checkClass(table.class);
    if (table.after_round) checkRound(table.after_round);
    const {columns} = table;
    if (leaderboard) {
      const linked = columns ? table.entries.filter(row => row.participant != null || row.org != null) : table.entries;
      leaderboardEntries(linked, table.scope ?? "participant", label, report);
    }
    if (warnings && !columns) checkOrder(table.entries, label, leaderboard ? null : 34, report);
    const total = columns?.findIndex(column => column.role === "points") ?? -1;
    for (const [i, row] of table.entries.entries()) {
      if (columns && row.cells.length !== columns.length) {
        report(124, label + " row " + (i + 1) + ": expected " + columns.length + " cells");
      }
      if (warnings && total >= 0 && row.points != null && row.cells[total] !== undefined) {
        const printed = printedPoints(row.cells[total]);
        if (printed !== undefined && printed !== row.points) {
          report(125, label + " row " + (i + 1) + ": printed " + printed + ", recorded " + row.points);
        }
      }
      entrant(row, prefix + "standings: ");
      for (const id of Object.keys(row.by_round ?? {})) checkRound(id);
      for (const id of row.dropped ?? []) checkRound(id);
      for (const {round} of row.adjustments ?? []) if (round != null) checkRound(round);
      if (warnings) checkTotal(row, row.by_round, prefix + (row.participant ?? row.org), 51, report);
    }
  }
  for (const row of scope.champions ?? []) {
    checkClass(row.class);
    entrant(row, prefix + "champions: ");
  }
  checkRatings(scope, refs, classes, rounds, prefix);
}

function leaderboardChecks(doc, refs) {
  const rounds = index(doc.rounds, "round", refs.report);
  checkTables(doc, refs, refs.classes, rounds, "");
}

function seasonChecks(doc, refs) {
  const {report, classes, orgs} = refs;
  const calendar = index(doc.rounds, "round", report);
  const start = dateRange(doc.season.start), end = dateRange(doc.season.end);
  if (start && end && end.last < start.first) report(54, "Season end precedes start");
  for (const op of doc.league?.operators ?? []) {
    if (!orgs.has(op.org)) report(54, "Unknown league operator " + op.org);
    if (op.from > op.until) report(54, "Operator " + op.org + ": end precedes start");
  }
  const sources = new Set();
  for (const round of doc.rounds) {
    const label = "round " + round.id + ": ";
    for (const id of round.classes ?? []) {
      if (classes.size && !classes.has(id)) report(4, label + "unknown class " + id);
    }
    if (!round.results) continue;
    const targets = new Set(), covered = new Set();
    for (const selection of round.results) {
      const key = selection.class;
      const contest = JSON.stringify([key,selection.division ?? null]);
      if (targets.has(contest) || (classes.size && !classes.has(key)) ||
          (round.classes?.length && !round.classes.includes(key))) {
        report(53, label + "invalid or repeated result class " + key + (selection.division ? " / "+selection.division : ""));
      }
      targets.add(contest);
      covered.add(key);
      if (!round.event || ["planned","cancelled","moved"].includes(round.status)) continue;
      const source = JSON.stringify([round.event, selection.session, selection.classification]);
      if (sources.has(source)) report(53, label + "repeated scoring source");
      sources.add(source);
    }
    if (round.classes?.some(key => !covered.has(key))) report(53, label + "missing result class");
  }
  checkTables(doc, refs, classes, calendar, "");
  const earlier = new Set();
  for (const series of doc.series ?? []) {
    const prefix = "Series " + series.id + ": ";
    if (earlier.has(series.id)) report(54, prefix + "repeated ID");
    for (const id of series.uses ?? []) if (!earlier.has(id)) report(54, prefix + "expected an earlier series " + id);
    earlier.add(series.id);
    const rounds = new Set();
    for (const {round} of series.rounds) {
      if (!calendar.has(round) || rounds.has(round)) report(54, prefix + "unknown or repeated round " + round);
      rounds.add(round);
    }
    for (const id of series.classes ?? []) if (!classes.has(id)) report(54, prefix + "unknown class " + id);
    checkTables(series, refs, series.classes ? new Set(series.classes) : classes, rounds, prefix);
  }
}

function activeEvents(season, events = new Set()) {
  for (const round of season.rounds ?? []) {
    if (["planned","cancelled","moved"].includes(round.status)) continue;
    if (round.event) events.add(round.event);
    else if (round.status==="run") throw Error("Missing event ID for run round: "+round.id);
  }
  return events;
}

// Multiple rounds can refer to one event. A gap is declared once for the
// entire event, never alongside a race file for that event.
function checkMissing(missing, events, ids, requireAll) {
  if (!Array.isArray(missing)) throw Error("Expected missingRaces array");
  const declared=new Set();
  for (const item of missing) {
    if (!item || typeof item.reason!=="string" || !item.reason.trim() ||
        typeof item.event!=="string" || !item.event.trim() ||
        Object.keys(item).some(k=>k!=="event" && k!=="reason") ||
        ids.has(item.event) || !events.has(item.event) || declared.has(item.event)) {
      throw Error("Invalid or repeated missing race declaration");
    }
    declared.add(item.event);
  }
  if (requireAll) for (const id of events) {
    if (!ids.has(id) && !declared.has(id)) throw Error("Missing race for season event: "+id);
  }
}

module.exports = {seasonChecks,leaderboardChecks,activeEvents,checkMissing};
