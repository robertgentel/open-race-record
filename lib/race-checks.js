"use strict";

const {minor} = require("./version-numbers.js");

const {index, checkOrder, checkTotal, checkRatings, leaderboardEntries} = require("./checks.js");

// Lap numbers are coordinates in the original run. A missing interval
// breaks a consecutive window and may leave a stint impossible to verify.
function recordedLaps(row) {
  const numbers=[], times=[];
  let gap=false, repeated=false, last=0;
  for (const lap of row.laps ?? []) {
    const number=lap.lap ?? last+1;
    if (number!==last+1 && (numbers.length || number!==0)) gap=true;
    if (numbers.length && number<=last) repeated=true;
    numbers.push(number);
    times.push(lap.valid===false ? null : lap.time ?? lap);
    last=number;
  }
  const coverage=row.evidence?.laps?.coverage;
  const absent=["missing","lost","not-applicable"].includes(coverage);
  const partial=gap || absent || coverage==="partial" || coverage==="unknown";
  return {numbers,times,coverage,gap,repeated,absent,partial};
}

// A warning describes a discrepancy. Keep the supplied times and decisions intact.
function lapWarnings(row, samples, label, report) {
  const {numbers,times,coverage,gap,repeated,absent,partial}=samples;
  if ((absent && times.length) || repeated || (coverage==="complete" && (gap || (!times.length && row.lap_count>0)))) {
    report(38, label + "lap numbers or times contradict recorded coverage");
  }
  if (!times.length || absent) return;
  if (row.lap_count != null && (partial ? row.lap_count < times.length : row.lap_count !== times.length) && !times.includes(null)) {
    report(30, label + "lap count differs from recorded laps");
  }
  for (const [key, mark] of Object.entries(row.marks ?? {})) {
    const n = Number(/^best_(\d+)_consecutive$/.exec(key)?.[1]);
    if (!n || n > times.length || typeof mark !== "number") continue;
    let sum = 0, count = 0, best = Infinity;
    for (let i = 0; i < times.length; i++) {
      if (i && numbers[i] !== numbers[i-1] + 1) sum = count = 0;
      if (times[i] == null) { sum = count = 0; continue; }
      sum += times[i];
      if (++count > n) sum -= times[i - n];
      if (count >= n) best = Math.min(best, sum);
    }
    if (best !== Infinity && (partial ? best < mark - 0.0015 : Math.abs(best - mark) > 0.0015))
      report(31, label + key + " " + mark + " differs from recorded runs");
  }
}

function checkEntry(row, where, refs, heats, sessions, place = false) {
  const {report, warnings, classes, entrant, participant, people, equipment} = refs;
  const label = where + " / " + (row.participant ?? row.org) + ": ";
  entrant(row, label, place);
  if (row.class && (refs.strictClasses || classes.size) && !classes.has(row.class)) report(4, label + "unknown class " + row.class);
  equipment(row.equipment, label);
  const samples = (warnings || row.stints || row.pit_stops) ? recordedLaps(row) : null;
  if (warnings) lapWarnings(row, samples, label, report);
  for (const id of Object.keys(row.by_session ?? {})) if (!sessions.has(id)) report(6, label + "unknown session " + id);
  if (row.by_heat) {
    if (heats) for (const id of Object.keys(row.by_heat)) if (!heats.has(id)) report(7, label + "unknown heat " + id);
    for (const id of row.dropped ?? []) if (!Object.hasOwn(row.by_heat, id)) report(7, label + "drop outside by_heat: " + id);
    if (warnings) checkTotal(row, row.by_heat, label, 32, report);
  }
  if (!row.stints && !row.pit_stops) return;
  const laps = row.lap_count ?? (samples.partial ? undefined : samples.numbers.at(-1));
  const times = new Map();
  if (warnings && row.stints && !samples.repeated) {
    samples.numbers.forEach((number,i) => times.set(number,samples.times[i]));
  }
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
    if (warnings && stint.time != null && a <= b && b-a < times.size) {
      let total = 0;
      for (let i = 0; i <= b-a; i++) {
        const time = times.get(a+i);
        if (time == null) { total = null; break; }
        total += time;
      }
      if (total != null && Math.abs(total - stint.time) > 0.0015) report(26, label + "stint time differs from laps " + a + "–" + b);
    }
  }
  // An open-ended stint covers the rest. Otherwise the last one ends the entry.
  if (last && last < laps && row.stints.every(stint => stint.lap_from != null && stint.lap_to != null)) {
    report(24, label + "no stint after lap " + last);
  }
  for (const stop of row.pit_stops ?? []) if (stop.lap > laps) report(27, label + "pit stop past last lap");
}

function emptySessions(doc) {
  // An unclassified empty placeholder has no competitive meaning. Keep requiring
  // a class as soon as another record refers to the session or it contains data.
  const implicatedSessions = new Set();
  const addPoint = value => {
    if (value) implicatedSessions.add(typeof value === "string" ? value : value.session);
  };
  for (const c of doc.classifications ?? []) {
    addPoint(c.session);
    for (const id of c.sessions ?? []) addPoint(id);
  }
  for (const p of doc.progressions ?? []) { addPoint(p.from); addPoint(p.to); }
  for (const b of doc.brackets ?? []) {
    for (const id of b.sessions ?? []) addPoint(id);
    addPoint(b.seeding?.from);
  }
  for (const s of doc.sessions ?? []) {
    addPoint(s.rules?.seeding?.from);
    addPoint(s.format?.cut?.to);
    for (const rule of s.rules?.advance ?? []) addPoint(rule.to);
  }
  const empty = new Set();
  for (const s of doc.sessions ?? []) {
    const hasEntries = (s.standings?.length ?? 0) > 0 || (s.heats ?? []).some(h => h.entries?.length);
    const hasImplications = implicatedSessions.has(s.id) || s.bracket || (s.seeds?.length ?? 0) > 0 ||
      s.rules?.seeding?.from || s.rules?.seeds?.from || s.format?.cut?.to ||
      (s.rules?.advance?.length ?? 0) > 0;
    if (!s.class && !hasEntries && !hasImplications) empty.add(s.id);
  }
  return empty;
}

function raceChecks(doc, refs) {
  const {report, warnings, classes, participant} = refs;
  const leaderboard = doc.kind === "leaderboard";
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
    if (row.class && (leaderboard || classes.size) && !classes.has(row.class)) report(4, label + ": unknown class " + row.class);
    if (required && !row.class && classes.size > 1) report(5, label + ": missing class");
    if (row.course && !courses.has(row.course)) report(8, label + ": unknown course " + row.course);
  }
  function videos(row) {
    for (const video of row?.videos ?? []) participant(video.participant, "video: ");
  }
  const unassigned = emptySessions(doc);
  videos(doc.event);
  for (const c of courses.values()) participant(c.record?.participant, "course " + c.id + ": ");
  for (const b of brackets.values()) {
    const label = "bracket " + b.id;
    group(b, label, false);
    for (const id of b.sessions) {
      point(id, label);
      const session = sessions.get(id);
      if (b.division && session?.division && (b.division !== session.division ||
          (b.class && session.class && b.class !== session.class)))
        report(85, label + ": session " + id + " has a different class or division");
    }
    point(b.seeding?.from, label);
  }
  for (const s of sessions.values()) {
    const label = "session " + s.id;
    const emptyUnassigned = unassigned.has(s.id);
    group(s, label, !emptyUnassigned);
    if (emptyUnassigned && classes.size > 1) report(96, label + ": empty session has no class");
    videos(s);
    if (s.bracket && !brackets.has(s.bracket)) report(9, label + ": unknown bracket " + s.bracket);
    const bracket = brackets.get(s.bracket);
    if (bracket?.division && s.division && (bracket.division !== s.division ||
        (bracket.class && s.class && bracket.class !== s.class)))
      report(85, label + ": bracket has a different class or division");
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
    group(c, label, !leaderboard);
    point(c.session, label);
    const session = sessions.get(c.session);
    if (minor(doc.orr) >= 7 && session?.division && (session.division !== c.division ||
        (session.class && c.class && session.class !== c.class)))
      report(85, label + ": use the division of session " + session.id);
    for (const id of c.sessions ?? []) point(id, label);
    if (leaderboard) leaderboardEntries(c.entries, c.scope ?? "participant", label, report);
    if (warnings) checkOrder(c.entries, label, leaderboard ? null : 35, report);
    for (const row of c.entries) {
      if (leaderboard && row.class && c.class && row.class !== c.class)
        report(4, label + ": entry class outside the table: " + row.class);
      checkEntry(row, label, refs, null, sessions, (c.scope ?? "participant") === "participant");
    }
  }
  for (const p of doc.protests ?? []) {
    participant(p.by, "protest: ");
    participant(p.against, "protest: ");
    if (p.session) point(p, "protest");
    else if (p.heat) report(12, "Protest names a heat without its session");
  }
  if (!leaderboard) checkRatings(doc, refs, classes, null, "");
}

module.exports = {raceChecks, emptySessions};
