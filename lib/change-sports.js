"use strict";

const {expandFinish} = require("./compact.js");

const sameOrder = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);
const entryKey = ({race, participant}) => JSON.stringify([race, participant]);

function reorder(doc, {classification, before, value}, fail) {
  const tables = (doc.classifications ?? []).filter(table => table.id === classification);
  if (!tables.length) fail("missing", `Missing classification ${classification}`);
  if (tables.length > 1) fail("ambiguous", `Multiple classifications named ${classification}`);
  const [table] = tables;
  if ((table.scope ?? "participant") !== "participant") {
    fail("identity", `Classification ${classification} does not list individual participants`);
  }
  const participants = new Map();
  for (const person of doc.participants ?? []) {
    participants.set(person.id, participants.has(person.id) ? null : person);
  }
  const rows = new Map();
  for (const row of table.entries) {
    const person = participants.get(row.participant);
    if (person === undefined) fail("missing", `Missing participant ${row.participant} in ${classification}`);
    if (!person || rows.has(row.participant)) fail("ambiguous", `Repeated participant ${row.participant} in ${classification}`);
    if (person.unnamed) fail("identity", `Cannot reorder unnamed participant ${row.participant}`);
    rows.set(row.participant, row);
  }
  const expected = new Set(before);
  if (expected.size !== before.length || new Set(value).size !== value.length ||
      value.length !== before.length || value.some(id => !expected.has(id))) {
    fail("identity", "Reorder requires a permutation of the prior participant IDs");
  }
  const current = [...rows.keys()];
  if (sameOrder(current, value)) fail("already-applied", `Classification ${classification} already has the requested order`);
  if (!sameOrder(current, before)) fail("stale", `Classification ${classification} has a different prior order`);
  if (table.entries.some(({participant, position}, i) => position === undefined && value[i] !== participant)) {
    fail("identity", `Cannot move a row without a published position in ${classification}`);
  }

  table.entries = value.map((id, index) => {
    const row = {...rows.get(id)};
    const {position} = table.entries[index];
    if (position !== undefined) row.position = position;
    return row;
  });
}

function identityResolver(merges, fail) {
  const redirects = new Map(merges.map(({from, into}) => [from, into]));
  const resolved = new Map();
  return id => {
    const path = [];
    while (redirects.has(id) && !resolved.has(id)) {
      if (path.length === redirects.size) fail("identity", `Circular racer merge at ${id}`);
      path.push(id);
      id = redirects.get(id);
    }
    const target = resolved.get(id) ?? id;
    for (const alias of path) resolved.set(alias, target);
    return target;
  };
}

function identityOperation(doc, op, patch, fail) {
  const {from, into} = op;
  const merges = doc.merges ?? [];
  if (from === into) fail("identity", "Expected two distinct racer IDs");
  for (const id of [from, into]) {
    const count = doc.racers.filter(racer => racer.id === id).length;
    if (!count) fail("missing", `Missing racer ${id}`);
    if (count > 1) fail("ambiguous", `Multiple racers named ${id}`);
  }
  if (op.op === "merge" && merges.some(merge => merge.from === from && merge.into === into)) {
    fail("already-applied", `Racer ${from} already redirects to ${into}`);
  }
  if (merges.some(merge => merge.from === from || merge.from === into)) {
    fail("identity", "Both racers must be active identities");
  }

  const resolve = identityResolver(merges, fail);
  const decision = {from, into, reason:patch.reason};
  if (patch.by !== undefined) decision.by = patch.by;
  if (patch.at !== undefined) decision.date = patch.at.slice(0, 10);
  if (op.op === "merge") {
    for (const split of doc.splits ?? []) {
      const source = resolve(split.from);
      const target = resolve(split.into);
      if ((source === from && target === into) || (source === into && target === from)) {
        fail("identity", `Merge conflicts with a recorded split between ${from} and ${into}`);
      }
    }
    (doc.merges ??= []).push(decision);
    return;
  }

  const keys = new Set(op.entries.map(entryKey));
  if (keys.size !== op.entries.length) fail("identity", "Split repeats a participant entry");
  for (const split of doc.splits ?? []) {
    const overlap = split.entries.filter(entry => keys.has(entryKey(entry)));
    if (!overlap.length) continue;
    if (resolve(split.from) === from && resolve(split.into) === into &&
        overlap.length === keys.size && overlap.length === split.entries.length) {
      fail("already-applied", "The requested split is already recorded");
    }
    fail("identity", `Participant entry ${entryKey(overlap[0])} belongs to an existing split`);
  }
  decision.entries = structuredClone(op.entries);
  (doc.splits ??= []).push(decision);
}

function sportOperation(doc, op, patch, fail) {
  if (op.op === "reorder") reorder(doc, op, fail);
  else identityOperation(doc, op, patch, fail);
}

function identityLinks(records, registry, splits, entries = []) {
  const races = new Set();
  const links = new Map();

  function link(entry) {
    const key = entryKey(entry);
    if (!links.has(key)) links.set(key, {race:entry.race, participant:entry.participant, owners:new Set()});
    return links.get(key);
  }
  for (const original of records) {
    if ((original.kind ?? "race") !== "race") continue;
    const doc = original.event ? original : original.id ? expandFinish(original) : undefined;
    if (!doc?.event) continue;
    races.add(doc.event.id);
    for (const person of doc.participants ?? []) {
      const item = link({race:doc.event.id, participant:person.id});
      item.person = person;
      if (person.ref !== undefined) item.owners.add(person.ref);
    }
  }
  for (const racer of registry.racers) {
    for (const entry of racer.entries ?? []) link(entry).owners.add(racer.id);
  }
  for (const split of splits) {
    for (const entry of split.entries) link(entry).split = split;
  }
  for (const entry of entries) link(entry);
  return {links, races};
}

// Check the operation just appended to its registry. Historical aliases and
// splits determine effective ownership without rewriting the source records.
function checkIdentities(records, fail, op) {
  if (op?.op !== "merge" && op?.op !== "split") return;
  const docs = Array.from(records);
  const registry = docs.find(doc => doc.kind === "racers" && doc.id === op.racers);
  const moved = new Set((op.entries ?? []).map(entryKey));
  const {from, into} = op;
  const merging = op.op === "merge";
  const resolve = identityResolver(merging ? registry.merges.slice(0, -1) : registry.merges ?? [], fail);
  const previousSplits = merging ? registry.splits ?? [] : registry.splits.slice(0, -1);
  const {links, races} = identityLinks(docs, registry, previousSplits, op.entries);

  const changedRaces = new Map();
  const destinationRaces = new Map();
  function remember(map, race, participant) {
    if (!map.has(race)) map.set(race, new Set());
    map.get(race).add(participant);
  }
  for (const [key, {owners, race, participant, person, split}] of links) {
    const original = new Set(Array.from(owners, resolve));
    const before = split ? new Set([resolve(split.into)]) : original;
    const changed = merging ? before.has(from) : moved.has(key);
    if (before.has(into)) remember(destinationRaces, race, participant);
    if (changed) {
      if (races.has(race) && !person) fail("missing", `Missing participant ${participant} in race ${race}`);
      if (person?.unnamed) fail("identity", `Cannot assign unnamed participant ${participant} in race ${race}`);
      const source = split ? resolve(split.from) : from;
      if (!merging && !original.has(from)) fail("identity", "No source identity for split entry " + key);
      if ([...original].some(owner => owner !== source && !(merging && owner === into))) {
        fail("identity", `Conflicting owner for participant ${participant} in race ${race}`);
      }
      if (!merging && changedRaces.has(race)) {
        fail("identity", `Split would assign two participants in race ${race} to ${into}`);
      }
      remember(changedRaces, race, participant);
    }
  }
  for (const [race, changed] of changedRaces) {
    const destinations = destinationRaces.get(race);
    if (destinations && (changed.size > 1 || destinations.size > 1 || !changed.has(destinations.values().next().value))) {
      fail("identity", `${merging ? "Merge" : "Split"} would assign two participants in race ${race} to ${into}`);
    }
  }
}

function identityGroups(records, fail, baseline) {
  const groups = [];
  for (const registry of records) {
    if (registry.kind !== "racers") continue;
    if (!baseline && !registry.merges?.length && !registry.splits?.length) continue;
    const resolve = identityResolver(registry.merges ?? [], fail);
    const {links} = identityLinks(records, registry, registry.splits ?? []);
    const byRaceAndOwner = new Map();
    for (const {race, participant, owners, split} of links.values()) {
      const effective = split ? new Set([resolve(split.into)]) : new Set(Array.from(owners, resolve));
      if (effective.size !== 1) continue;
      const [owner] = effective;
      const key = JSON.stringify([race, owner]);
      if (!byRaceAndOwner.has(key)) byRaceAndOwner.set(key, {race, owner, participants:[], redirected:false});
      const group = byRaceAndOwner.get(key);
      group.participants.push(entryKey({race, participant}));
      group.redirected ||= Boolean(split) || !owners.has(owner) || owners.size > 1;
    }
    for (const group of byRaceAndOwner.values()) {
      if (group.participants.length > 1 && (baseline || group.redirected)) {
        groups.push({...group, registry:registry.id});
      }
    }
  }
  return groups;
}

// A later edit in the same batch can introduce a collision after its merge or
// split was checked. Compare final and original groups to leave existing
// registry disagreements outside the scope of the batch.
function checkFinalIdentities(records, fail, originals = []) {
  const groups = identityGroups(Array.from(records), fail, false);
  if (!groups.length) return;
  const relevant = new Set(groups.map(group => group.registry));
  const before = new Map();
  const beforeRecords = Array.from(originals).filter(doc => doc.kind !== "racers" || relevant.has(doc.id));
  const priorGroups = identityGroups(beforeRecords, fail, true);
  for (const group of priorGroups) {
    if (!before.has(group.registry)) before.set(group.registry, new Map());
    const entries = before.get(group.registry);
    for (const entry of group.participants) entries.set(entry, group);
  }
  for (const group of groups) {
    const entries = before.get(group.registry);
    const previous = entries?.get(group.participants[0]);
    if (!previous || !group.participants.every(entry => entries.get(entry) === previous)) {
      fail("identity", `Identity decisions assign multiple participants in race ${group.race} to ${group.owner}`);
    }
  }
}

module.exports = {sportOperation, checkIdentities, checkFinalIdentities};
