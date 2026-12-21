"use strict";

const {posix} = require("node:path");
const {resolveRules} = require("./rules.js");
const {hasRules} = require("./rule-checks.js");
const {checkDivisionSources} = require("./divisions.js");
const {activeEvents} = require("./season-checks.js");

const kindOf = doc => doc.kind ?? "race";
const calendarOf = season => (season.calendar ?? season.series).id;
const seasonId = season => [calendarOf(season), season.season.id].join("/");
const recordKey = (kind, id, version) => JSON.stringify([kind, id, version]);

function recordId(doc, kind = kindOf(doc)) {
  if (kind === "race") return doc.event.id;
  if (kind === "season") return seasonId(doc);
  return doc.id;
}

function checkSeason(season, race, report) {
  const events = new Set();
  try {
    activeEvents(season, events);
    checkDivisionSources(season, Array.from(events, race).filter(Boolean));
  } catch (error) {
    report(error.message);
  }
  for (const id of events) {
    if (!race(id)) report("Missing race for season event " + id);
  }
  for (const round of season.rounds) {
    if (["planned", "cancelled", "moved"].includes(round.status)) continue;
    const doc = race(round.event);
    if (!doc) continue;
    for (const result of round.results ?? []) {
      const field = result.session === undefined ? "classification" : "session";
      const id = result[field];
      if (!doc[field + "s"]?.some(source => source.id === id)) {
        report(`Round ${round.id} references missing ${field} ${id} in race ${round.event}`);
      }
    }
  }
}

function checkRegistry(registry, race, report) {
  function check(entries) {
    for (const entry of entries ?? []) {
      const participants = race(entry.race);
      if (!participants) report("Missing race " + entry.race + " for racer registry link");
      else if (!participants.has(entry.participant)) {
        report(`Missing participant ${entry.participant} in race ${entry.race} for racer registry link`);
      }
    }
  }
  for (const racer of registry.racers) check(racer.entries);
  for (const split of registry.splits ?? []) check(split.entries);
}

function checkInterpretation({about}, race, season, report) {
  if (about.race !== undefined && !race(about.race)) {
    report("Interpretation references missing race " + about.race);
  }
  if (typeof about.season === "string") {
    if (!season(about.season)) report("Interpretation references missing season " + about.season);
  } else if (about.season) {
    const {calendar, season: id} = about.season;
    const target = season(calendar + "/" + id);
    if (!target || calendarOf(target) !== calendar || target.season.id !== id) {
      report(`Interpretation references missing season ${calendar}/${id}`);
    }
  }
}

function checkCatalogue(doc, path, records, race, report) {
  for (const {id, record, snapshot} of doc.races) {
    if (!record) continue;
    const fail = reason => report(`Catalogue entry ${id}: ${reason}`);
    if (record.path === undefined) {
      if (!snapshot || !race(snapshot.event)) {
        fail(snapshot ? "missing local race " + snapshot.event : "missing local race identity for URL");
      }
      continue;
    }
    const location = posix.join(posix.dirname(path), record.path, record.member ?? "");
    const target = records.get(location);
    if (!target || kindOf(target) !== "race") fail("missing race at " + location);
    else if (snapshot && target.event.id !== snapshot.event) {
      fail(`snapshot event ${snapshot.event} differs from race ${target.event.id} at ${location}`);
    }
  }
}

async function offlineLinks(records) {
  const issues = [];
  const ids = new Map(), racerIds = new Map(), participants = new Map();
  const rules = [], ruleUsers = [];
  function remember(index, key, label, path) {
    const previous = index.get(key);
    if (previous !== undefined) issues.push(`${path}: Duplicate ${label} also found at ${previous}`);
    else index.set(key, path);
  }

  for (const [path, doc] of records) {
    const kind = kindOf(doc), id = recordId(doc, kind);
    const version = kind === "rules" ? doc.version : undefined;
    if (id !== undefined) {
      remember(ids, recordKey(kind, id, version), `${kind} ID ${id}${version ? " version " + version : ""}`, path);
    }
    if (kind === "rules") rules.push(doc);
    if (hasRules(doc)) ruleUsers.push(doc);
    if (kind === "racers") {
      for (const racer of doc.racers) remember(racerIds, racer.id, "racer ID " + racer.id, path);
    }
  }

  const target = (kind, id) => records.get(ids.get(recordKey(kind, id)));
  function raceParticipants(id) {
    const race = target("race", id);
    if (!race) return undefined;
    if (!participants.has(id)) participants.set(id, new Set(race.participants.map(row => row.id)));
    return participants.get(id);
  }

  for (const [path, doc] of records) {
    const report = issue => issues.push(path + ": " + issue);
    switch (kindOf(doc)) {
      case "season": checkSeason(doc, id => target("race", id), report); break;
      case "racers": checkRegistry(doc, raceParticipants, report); break;
      case "interpretation":
        checkInterpretation(doc, id => target("race", id), id => target("season", id), report);
        break;
      case "catalogue": checkCatalogue(doc, path, records, id => target("race", id), report); break;
    }
  }

  try {
    await resolveRules(ruleUsers, rules);
  } catch (error) {
    issues.push(error.message);
  }
  return issues;
}

module.exports = {offlineLinks, recordId};
