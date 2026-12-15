"use strict";

const {index, checkOrder, checkTotal, checkRatings} = require("./checks.js");

// A warning describes a discrepancy. Keep the supplied times and decisions intact.
function lapWarnings(row, label, report) {
  if (!row.laps) return;
  const coverage = row.evidence?.laps?.coverage;
  const partial = coverage === "partial";
  if (["missing","lost","not-applicable"].includes(coverage)) return;
  const times = row.laps.map(lap => lap.valid === false ? null : lap.time ?? lap);
  if (row.lap_count != null && (partial ? row.lap_count < times.length : row.lap_count !== times.length) && !times.includes(null)) {
    report(30, label + "lap count differs from recorded laps");
  }
  for (const [key, mark] of Object.entries(row.marks ?? {})) {
    const n = Number(/^best_(\d+)_consecutive$/.exec(key)?.[1]);
    if (!n || n > times.length || typeof mark !== "number") continue;
    let sum = 0, count = 0, found = false, best = Infinity, previous;
    for (let i = 0; i < times.length; i++) {
      const number = row.laps[i].lap ?? (previous == null ? 1 : previous + 1);
      if (previous != null && number !== previous + 1) sum = count = 0;
      previous = number;
      if (times[i] == null) { sum = count = 0; continue; }
      sum += times[i];
      if (++count > n) sum -= times[i - n];
      if (count >= n) {
        best = Math.min(best, sum);
        if (Math.abs(sum - mark) <= 0.0015) { found = true; break; }
      }
    }
    if (!found && best !== Infinity && (!partial || best < mark - 0.0015))
      report(31, label + key + " " + mark + " differs from recorded runs");
  }
}

function checkEntry(row, where, refs, heats, sessions) {
  const {report, warnings, classes, entrant, participant, people, equipment} = refs;
  const label = where + " / " + (row.participant ?? row.org) + ": ";
  entrant(row, label);
  if (row.class && classes.size && !classes.has(row.class)) report(4, label + "unknown class " + row.class);
  equipment(row.equipment, label);
  if (warnings) lapWarnings(row, label, report);
  for (const id of Object.keys(row.by_session ?? {})) if (!sessions.has(id)) report(6, label + "unknown session " + id);
  if (row.by_heat) {
    if (heats) for (const id of Object.keys(row.by_heat)) if (!heats.has(id)) report(7, label + "unknown heat " + id);
    for (const id of row.dropped ?? []) if (!Object.hasOwn(row.by_heat, id)) report(7, label + "drop outside by_heat: " + id);
    if (warnings) checkTotal(row, row.by_heat, label, 32, report);
  }
  const laps = row.lap_count ?? row.laps?.length;
  const team = people.get(row.participant)?.members;
  let last = 0;
  for (const stint of row.stints ?? []) {
    participant(stint.member, label);
    if (stint.member && team?.length && !team.includes(stint.member)) report(21, label + "non-member " + stint.member);
    equipment(stint.equipment, label);
    const a = stint.lap_from, b = stint.lap_to;
    if (b > laps) report(25, label + "stint past last lap");
    if (a == null || b == null) continue;
    if (b < a) report(22, label + "stint ends before it starts");
    if (a <= last) report(23, label + "overlapping or out-of-order stints");
    else if (a !== last + 1) report(24, label + "gap before lap " + a);
    last = b;
    if (warnings && stint.time != null && b <= row.laps?.length && a <= b) {
      let total = 0;
      for (let i = a - 1; i < b; i++) total += row.laps[i].time ?? row.laps[i];
      if (Math.abs(total - stint.time) > 0.0015) report(26, label + "stint time differs from laps " + a + "–" + b);
    }
  }
  for (const stop of row.pit_stops ?? []) if (stop.lap > laps) report(27, label + "pit stop past last lap");
}

function raceChecks(doc, refs) {
  const {report, warnings, classes, participant} = refs;
  const courses = index(doc.courses, "course", report);
  const brackets = index(doc.brackets, "bracket", report);
  const sessions = index(doc.sessions, "session", report);
  const heats = new Map();
  for (const s of sessions.values()) heats.set(s.id, index(s.heats, "heat in " + s.id, report));

  function point(value, where) {
    if (!value) return;
    const id = typeof value === "string" ? value : value.session;
    if (!sessions.has(id)) report(6, where + ": unknown session " + id);
    else if (value.heat && !heats.get(id).has(value.heat)) report(7, where + ": unknown heat " + id + "/" + value.heat);
  }
  function group(row, label, required = true) {
    if (row.class && classes.size && !classes.has(row.class)) report(4, label + ": unknown class " + row.class);
    if (required && !row.class && classes.size > 1) report(5, label + ": missing class");
    if (row.course && !courses.has(row.course)) report(8, label + ": unknown course " + row.course);
  }
  function videos(row) {
    for (const video of row.videos ?? []) participant(video.participant, "video: ");
  }
  videos(doc.event);
  for (const c of courses.values()) participant(c.record?.participant, "course " + c.id + ": ");
  for (const b of brackets.values()) {
    const label = "bracket " + b.id;
    group(b, label, false);
    for (const id of b.sessions) point(id, label);
    point(b.seeding?.from, label);
  }
  for (const s of sessions.values()) {
    const label = "session " + s.id;
    group(s, label);
    videos(s);
    if (s.bracket && !brackets.has(s.bracket)) report(9, label + ": unknown bracket " + s.bracket);
    point(s.rules?.seeding?.from, label);
    point(s.format?.cut?.to, label);
    for (const rule of s.rules?.advance ?? []) point(rule.to, label);
    for (const h of s.heats ?? []) {
      const where = label + " / heat " + h.id;
      videos(h);
      if (h.bracket && !brackets.has(h.bracket)) report(9, where + ": unknown bracket " + h.bracket);
      if (warnings) checkOrder(h.entries, where, 33, report);
      for (const row of h.entries) checkEntry(row, where, refs, null, sessions);
    }
    if (warnings && s.standings) checkOrder(s.standings, label, 34, report);
    for (const row of s.standings ?? []) checkEntry(row, label, refs, heats.get(s.id), sessions);
  }
  for (const p of doc.progressions ?? []) {
    participant(p.participant, "progression: ");
    point(p.from, "progression from");
    point(p.to, "progression to");
  }
  for (const c of doc.classifications ?? []) {
    const label = "classification " + c.id;
    group(c, label);
    point(c.session, label);
    for (const id of c.sessions ?? []) point(id, label);
    if (warnings) checkOrder(c.entries, label, 35, report);
    for (const row of c.entries) checkEntry(row, label, refs, null, sessions);
  }
  for (const p of doc.protests ?? []) {
    participant(p.by, "protest: ");
    participant(p.against, "protest: ");
    if (p.session) point(p, "protest");
    else if (p.heat) report(12, "Protest names a heat without its session");
  }
  checkRatings(doc, refs, classes, null, "");
}

module.exports = {raceChecks};
