"use strict";

const {minor} = require("./version-numbers.js");

// Division names are local to a class. They can overlap (for example, Pro
// and Junior). A directory is optional for partial or results-only records.
function divisionChecks(doc, {classes, report}) {
  const only = classes.size === 1 ? classes.keys().next().value : undefined;
  const directories = new Map();
  function check(id, name, where) {
    if (name === undefined) return;
    if (!id && classes.size > 1) {
      report(85, where + ": select a class for division " + name);
      return;
    }
    const key = id ?? only;
    const names = directories.get(key);
    if (names && !names.has(name)) report(85, where + ": unknown division " + name + " in " + key);
  }
  for (const [id, group] of classes) {
    if (group.divisions) directories.set(id, new Set(group.divisions));
    for (const name of group.division_order ?? []) check(id, name, "class " + id + " division_order");
  }
  for (const p of doc.participants ?? []) {
    for (const [id, names] of Object.entries(p.class_divisions ?? {})) {
      if (!classes.has(id)) report(4, "participant " + p.id + ": unknown class " + id);
      else for (const name of names) check(id, name, "participant " + p.id);
    }
  }
  function rows(items, label) {
    for (const row of items ?? []) check(row.class, row.division, label + (row.id ? " " + row.id : ""));
  }
  rows(doc.rulings?.map(row => row.scope), "ruling");
  rows(doc.ratings, "rating");
  if (doc.kind === "season") {
    for (const round of doc.rounds) rows(round.results, "round " + round.id);
    for (const group of [doc,...(doc.series ?? [])]) {
      rows(group.standings, "standings");
      rows(group.champions, "champion");
      if (group !== doc) rows(group.ratings, "rating");
    }
  } else {
    rows(doc.standings, "standings");
    rows(doc.sessions, "session");
    rows(doc.brackets, "bracket");
    rows(doc.classifications, "classification");
  }
}

// One source cannot change division by being attached to a different round.
// Only compare records actually present together, never unrelated revisions.
function checkDivisionSources(season, races) {
  if (minor(season.orr) < 7) return;
  const byId = new Map(races.map(race => [race.event.id,race]));
  for (const round of season.rounds ?? []) {
    const race = byId.get(round.event);
    if (!race || ["planned","cancelled","moved"].includes(round.status)) continue;
    for (const result of round.results ?? []) {
      const row = result.session
        ? race.sessions?.find(s => s.id === result.session)
        : race.classifications?.find(c => c.id === result.classification);
      const division = row?.division ?? (result.session && row?.tier);
      if (!result.division && !division) continue;
      const sourceClass = result.source_class ?? result.class;
      const actualClass = row?.class ?? (race.classes?.length === 1 ? race.classes[0].id : undefined);
      if (!row || division !== result.division || (actualClass && sourceClass !== actualClass))
        throw Error("ORR-085 Round " + round.id + ": source does not match class and division");
    }
  }
}

module.exports = {divisionChecks,checkDivisionSources};
