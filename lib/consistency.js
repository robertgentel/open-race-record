"use strict";

// Facts in one race that cannot all be true. Published results do contradict
// themselves, so these stay warnings unless a caller asks for consistency.
const catalogue = require("../schema/checks.json");
const {dateRange} = require("./dates.js");

const consistent = new Set(Object.keys(catalogue).filter(code => catalogue[code].level === "consistent"));
const contradiction = message => consistent.has(/^ORR-\d{3}/.exec(message)?.[0]);

const day = 86400000, tolerance = 0.0015;

const stamp = date => Date.parse(date + "T00:00:00Z");

// A full day only. A year or a month alone is not one.
function realDate(text) {
  return text.length === 10 && dateRange(text) ? stamp(text) : null;
}

function timestamp(text, label, report) {
  if (text === undefined) return;
  const [, date, hour, minute, second = "0", offset] =
    /^(.{10})T(\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/.exec(text);
  const [, hours = 0, minutes = 0] = /^[+-](\d\d):(\d\d)$/.exec(offset ?? "") ?? [];
  if (realDate(date) === null || hour > 23 || minute > 59 || second > 60 || hours > 23 || minutes > 59)
    report(107, label + ": no such time " + text);
  if (!offset) report(108, label + ": add Z or a UTC offset to " + text);
}

function people(doc, report) {
  const refs = new Map();
  const held = realDate(doc.event.date ?? "");
  for (const person of doc.participants) {
    const label = "participant " + person.id + ": ";
    if (person.ref !== undefined) {
      if (refs.has(person.ref)) report(109, label + "the same ref as " + refs.get(person.ref));
      else refs.set(person.ref, person.id);
    }
    const members = person.members ?? [];
    if (members.includes(person.id)) report(110, label + "a team lists itself");
    if (new Set(members).size !== members.length) report(110, label + "a member is listed twice");
    const born = person.birth_date;
    if (born === undefined) continue;
    if (born.length > 4 && realDate(born) === null) { report(107, label + "no such date " + born); continue; }
    const at = person.age_date ?? (held === null ? undefined : doc.event.date);
    if (person.age === undefined || at === undefined) continue;
    const years = Number(at.slice(0, 4)) - Number(born.slice(0, 4));
    // A birthday later in the year, or a year alone, leaves two possible ages.
    const possible = born.length === 4 ? [years - 1, years] : [at.slice(5) >= born.slice(5) ? years : years - 1];
    if (!possible.includes(person.age)) report(111, label + "age " + person.age + " does not fit birth date " + born);
  }
}

function lapTimes(row, label, report) {
  const coverage = row.evidence?.laps?.coverage;
  if (!row.laps?.length || ["missing", "lost", "not-applicable"].includes(coverage)) return;
  const laps = row.laps.map((lap, i) => typeof lap === "number" ? {lap:i + 1, time:lap} : lap);
  const whole = !["partial", "unknown"].includes(coverage) &&
    laps.every((lap, i) => (lap.lap ?? i + 1) === i + 1 && lap.valid !== false) &&
    (row.lap_count === undefined || row.lap_count === laps.length);
  const timed = laps.filter(lap => lap.valid !== false && lap.lap !== 0).map(lap => lap.time);
  const best = row.marks?.best_lap;
  if (typeof best === "number" && timed.length) {
    const fastest = timed.reduce((a, b) => Math.min(a, b));
    if (best > fastest + tolerance || (whole && best < fastest - tolerance))
      report(113, label + "best lap " + best + " differs from the fastest recorded lap " + fastest);
  }
  if (row.total_time === undefined || !whole) return;
  // A total can hold more than the laps, such as a start or a penalty.
  const sum = laps.reduce((total, lap) => total + lap.time, 0);
  const slack = tolerance + laps.length * 0.0005;
  const adjusted = row.penalties?.length || row.handicap || row.start_offset_s !== undefined || row.stints || row.pit_stops;
  if (adjusted) return;
  if (row.total_time < sum - slack || (row.holeshot !== undefined && Math.abs(row.total_time - sum - row.holeshot) > slack))
    report(114, label + "total time " + row.total_time + " differs from its recorded laps");
}

const finished = row => row.status === undefined || row.status === "finished";
const settled = row => !row.penalties?.length && !row.handicap && row.start_offset_s === undefined && row.note === undefined && finished(row);

function order(rows, label, timed, report) {
  const placed = rows.filter(row => row.position !== undefined).sort((a, b) => a.position - b.position);
  for (const row of rows) {
    const name = label + (row.participant ?? row.org) + ": ";
    if (row.status === "dns" && (row.laps?.length || row.lap_count > 0 || row.total_time > 0))
      report(112, name + "did not start but has laps or a time");
    // Lower places are fine. A non-starter in the A main ranks ahead of the B main.
    else if (["dns", "dq"].includes(row.status) && row.position === 1) report(112, name + row.status + " is placed first");
  }
  if (!timed) return;
  // Only a hint. Without lap counts a short time can be an early stop, and
  // timing systems place staggered starts by rules the file may not state.
  for (const [i, row] of placed.entries()) {
    const ahead = placed[i - 1];
    if (ahead && row.position > ahead.position && settled(row) && settled(ahead) &&
        row.lap_count !== undefined && row.lap_count === ahead.lap_count &&
        row.total_time < ahead.total_time - tolerance) {
      report(115, label + (row.participant ?? row.org) + " has a shorter time than the entry ahead, with no recorded reason");
    }
  }
}

function consistencyChecks(doc, report) {
  people(doc, report);
  // Partial dates are periods. Warn only when no day of one is near any day of the other.
  const starts = dateRange(doc.event.date), ends = dateRange(doc.event.date_end ?? doc.event.date);
  timestamp(doc.event.start_time, "event", report);
  for (const session of doc.sessions ?? []) {
    const label = "session " + session.id;
    timestamp(session.start_time, label, report);
    timestamp(session.end_time, label, report);
    const at = dateRange(session.date);
    if (at && starts && ends && (stamp(at.last) < stamp(starts.first) - 31 * day || stamp(at.first) > stamp(ends.last) + 31 * day))
      report(116, label + ": " + session.date + " is more than a month outside the event");
    for (const heat of session.heats ?? []) {
      const where = label + " / heat " + heat.id;
      timestamp(heat.start_time, where, report);
      timestamp(heat.end_time, where, report);
      for (const control of heat.race_control ?? []) timestamp(control.time, where + " race control", report);
      for (const row of heat.entries) lapTimes(row, where + " / " + (row.participant ?? row.org) + ": ", report);
      order(heat.entries, where + " / ", heat.note === undefined, report);
    }
    for (const row of session.standings ?? []) lapTimes(row, label + " / " + (row.participant ?? row.org) + ": ", report);
  }
  // Times from different heats or mains don't decide places between them.
  const heats = (doc.sessions ?? []).reduce((count, session) => count + (session.heats?.length ?? 0), 0);
  const orders = new Map((doc.classifications ?? []).map(table => [table.id, table]));
  for (const table of orders.values()) {
    const label = "classification " + table.id + " / ";
    if (table.published === false && orders.get(table.supersedes)?.published)
      report(123, "classification " + table.id + ": a calculated order replaces the published " + table.supersedes);
    const byTime = heats < 2 && ["finish", "official"].includes(table.kind) && !table.method && table.note === undefined &&
      [undefined, "total_time", "published_time", "laps_then_time", "first_to_laps"].includes(table.measure);
    order(table.entries, label, byTime, report);
  }
  for (const {participant, from, to} of doc.progressions ?? []) {
    if (from?.session !== undefined && from.session === to?.session && from.heat === to.heat)
      report(117, "progression for " + participant + " leads back to " + from.session + (from.heat ? "/" + from.heat : ""));
  }
}

module.exports = {consistencyChecks, contradiction};
