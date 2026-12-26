"use strict";

const catalogue = require("../schema/checks.json");

function checksMarkdown() {
  const resultChecks = new Set(["ORR-089", "ORR-090", "ORR-092", "ORR-097"]);
  return ["| Code | Kind | Level | Check |", "|---|---|---|---|",
    ...Object.entries(catalogue).map(([code, row]) =>
      "| " + code + " | " + row.kind + " | " + (row.kind === "error" ? "valid" : row.level ?? "") + " | " + row.description +
      (resultChecks.has(code) ? " ([results](#what-counts-as-a-result))" : "") + " |")].join("\n");
}

function reporter(errors, warnings) {
  return (number, detail) => {
    const code = "ORR-" + String(number).padStart(3, "0");
    const target = catalogue[code].kind === "warning" ? warnings : errors;
    if (target) target.push(code + " " + detail);
  };
}

function index(rows, label, report) {
  const ids = new Map();
  for (const row of rows ?? []) {
    if (row.id == null) continue;
    if (ids.has(row.id)) report(1, "Duplicate " + label + " ID: " + row.id);
    if (/\s/.test(row.id)) report(2, label + " ID contains whitespace: " + row.id);
    ids.set(row.id, row);
  }
  return ids;
}

function checkOrder(entries, label, duplicateCode, report) {
  const seen = new Set();
  let last = 0;
  for (const e of entries) {
    const id = e.participant ?? e.org;
    if (duplicateCode && seen.has(id)) report(duplicateCode, label + ": repeated entrant " + id);
    seen.add(id);
    if (e.position != null) {
      if (e.position < last) report(36, label + ": positions go backwards at " + id);
      last = e.position;
    }
  }
}

function leaderboardEntries(entries, scope, label, report) {
  const expected = scope === "participant" ? "participant" : "org";
  const other = expected === "participant" ? "org" : "participant";
  const seen = new Set();
  for (const row of entries) {
    const id = row[expected];
    if (id == null || row[other] != null) report(86, label + ": expected " + expected + " for " + scope + " scope");
    else if (seen.has(id)) report(86, label + ": repeated entrant " + id);
    seen.add(id);
  }
}

function checkTotal(row, values, label, code, report) {
  if (row.points == null || !values || !Object.keys(values).length) return;
  const dropped = new Set(row.dropped);
  let total = 0;
  for (const [id, value] of Object.entries(values)) if (!dropped.has(id)) total += value;
  for (const adjustment of row.adjustments ?? []) total += adjustment.points;
  if (Math.abs(total - row.points) > 1e-6) report(code, label + ": recorded " + row.points + " points, counted " + total);
}

function ratingDimensions(rating, label, report) {
  const dims = new Set(rating.dimensions?.map(d => d.key));
  for (const d of rating.dimensions ?? []) {
    if (d.parent && !dims.has(d.parent)) report(42, label + "unknown parent " + d.parent);
  }
  if (dims.size && rating.primary && !dims.has(rating.primary)) report(43, label + "unknown primary " + rating.primary);
  return dims;
}

function checkRatingValues(values, dims, label, report) {
  for (const [key, value] of Object.entries(values)) {
    if (dims.size && !dims.has(key)) report(45, label + "undeclared dimension " + key);
    if (value.rank > value.of) report(46, label + key + " rank " + value.rank + " exceeds pool " + value.of);
  }
}

function checkRatings(scope, refs, classes, rounds, prefix) {
  const {report, participant} = refs;
  const leaderboard = scope.kind === "leaderboard";
  index(scope.ratings, "rating", report);
  for (const rt of scope.ratings ?? []) {
    const label = prefix + "rating " + (rt.id ?? rt.system) + ": ";
    if (rounds && rt.after_round && !rounds.has(rt.after_round)) report(40, label + "unknown round " + rt.after_round);
    if (rt.class && !classes.has(rt.class)) report(41, label + "unknown class " + rt.class);
    const dims = ratingDimensions(rt, label, report);
    for (const field of rt.field ?? []) {
      if (dims.size && field.dimension && !dims.has(field.dimension)) report(44, label + "unknown dimension " + field.dimension);
    }
    const seen = leaderboard ? null : new Set();
    if (leaderboard) leaderboardEntries(rt.entries, "participant", label.slice(0, -2), report);
    for (const row of rt.entries) {
      participant(row.participant, label);
      if (seen?.has(row.participant)) report(47, label + "repeated entrant " + row.participant);
      seen?.add(row.participant);
      checkRatingValues(row.values, dims, label, report);
    }
  }
}

function registryRatings(doc, report) {
  for (const rating of doc.ratings ?? []) {
    const label = "rating " + (rating.id ?? rating.system) + ": ", seen = new Set();
    const dims = ratingDimensions(rating, label, report);
    for (const field of rating.field ?? []) {
      if (dims.size && field.dimension && !dims.has(field.dimension)) report(44, label + "unknown dimension " + field.dimension);
    }
    for (const {participant, values} of rating.entries) {
      if (seen.has(participant)) report(47, label + "repeated entrant " + participant);
      seen.add(participant);
      checkRatingValues(values, dims, label, report);
    }
  }
}

function references(doc, report, warnings) {
  const people = index(doc.participants, "participant", report);
  const classes = index(doc.classes, "class", report);
  const orgs = index(doc.organizations, "organization", report);
  function participant(id, label, place = false) {
    if (!place && people.get(id)?.unnamed) report(98, label + "an unnamed place cannot act as a racer");
    if (id != null && !people.has(id) && !(doc.kind === "season" && id.includes(":"))) {
      report(3, label + "unknown participant " + id);
    }
  }
  function organization(id, label) {
    if (id != null && !orgs.has(id)) report(10, label + "unknown organization " + id);
  }
  function equipment(parts, label) {
    if (parts) for (const part of Object.values(parts)) organization(part?.org, label);
  }
  function entrant(row, label, place) {
    participant(row.participant, label, place);
    organization(row.org, label);
    for (const id of row.members ?? []) participant(id, label);
  }
  for (const org of orgs.values()) organization(org.parent, "organization " + org.id + ": ");
  for (const p of people.values()) {
    const label = "participant " + p.id + ": ";
    if (p.unnamed && (doc.kind ?? "race") !== "race") report(98, label + "unnamed places are race results only");
    if (!p.unnamed && !p.name && !p.callsign && !p.ref) report(13, label + "no name, callsign or reference");
    if (p.type === "team" && !p.members?.length) report(20, label + "no members listed");
    for (const id of p.members ?? []) participant(id, label);
    for (const ids of Object.values(p.orgs ?? {})) {
      for (const id of [].concat(ids)) organization(id, label);
    }
    equipment(p.equipment, label);
  }
  const strictClasses = doc.kind === "leaderboard";
  return {people, classes, orgs, participant, organization, equipment, entrant, report, warnings, strictClasses};
}

function entriesChecks(doc, report, people) {
  const seen = new Set();
  for (const entry of doc.entries) {
    const id = entry.participant;
    const key = doc.orr !== "0.5" ? JSON.stringify([id,entry.class]) : id;
    if (seen.has(key)) report(60, "Repeated registration for " + id);
    seen.add(key);
    if (people && !people.has(id)) report(61, "Registration for unknown participant " + id);
    if (entry.paid === false && entry.paid_at) report(62, id + " has a payment date but is marked unpaid");
  }
}

module.exports = {checksMarkdown, reporter, index, checkOrder, checkTotal, checkRatings, registryRatings, ratingDimensions,
  checkRatingValues, leaderboardEntries, references, entriesChecks};
