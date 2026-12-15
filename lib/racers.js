"use strict";

function racerChecks(doc, report) {
  const fail = reason => report(84, reason);
  const ids = new Set(), links = new Map(), redirects = new Map(), splits = new Set();
  const key = e => JSON.stringify([e.race,e.participant]);
  for (const racer of doc.racers) {
    if (ids.has(racer.id)) fail("Duplicate racer " + racer.id);
    ids.add(racer.id);
    for (const field of ["names","callsigns","countries","transponders"]) {
      for (const item of racer[field] ?? []) {
        if (item.from && item.to && item.from > item.to) fail("Reversed " + field + " interval");
      }
    }
    for (const entry of racer.entries ?? []) {
      if (links.has(key(entry))) fail("Repeated participant link " + key(entry));
      links.set(key(entry),racer.id);
    }
  }
  for (const {from,into} of doc.merges ?? []) {
    if (redirects.has(from)) fail("Repeated redirect " + from);
    redirects.set(from,into);
  }
  // Iterative path compression keeps a long chain linear and avoids stack limits.
  const targets = new Map();
  for (const start of redirects.keys()) {
    const path = new Set();
    let id = start;
    while (redirects.has(id) && !targets.has(id) && !path.has(id)) {
      path.add(id);
      id = redirects.get(id);
    }
    if (path.has(id)) fail("Circular merge at " + id);
    const target = targets.get(id) ?? id;
    if (!ids.has(target)) fail("Unknown merge target " + target);
    for (const item of path) targets.set(item,target);
  }
  const resolve = id => targets.get(id) ?? id;
  for (const {from,into,entries} of doc.splits ?? []) {
    if (!ids.has(resolve(from)) || !ids.has(resolve(into)) || resolve(from) === resolve(into))
      fail("Expected two distinct known racers for a split");
    for (const entry of entries) {
      const k = key(entry);
      if (splits.has(k)) fail("Repeated split entry " + k);
      if (links.has(k) && resolve(links.get(k)) !== resolve(from)) fail("Split source differs from link " + k);
      splits.add(k);
    }
  }
  for (const rating of doc.ratings ?? []) for (const e of rating.entries)
    if (!ids.has(e.participant)) fail("Unknown rated racer " + e.participant);
}

module.exports = {racerChecks};
