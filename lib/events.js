"use strict";

const {dateRange} = require("./dates.js");

// A race's event.id still identifies that race. Event documents have their
// own namespace. File names and provider IDs never participate in lookups.
function eventChecks(doc, report) {
  // A partial date is a period. Only report an end that is before every possible start.
  const start = dateRange(doc.date), end = dateRange(doc.date_end);
  if (start && end && end.last < start.first) report(100, "Event " + doc.id + " ends before its start");
  const seen = new Set();
  for (const {kind, id} of doc.members ?? []) {
    const key = kind + ":" + id;
    if (kind === "event" && id === doc.id) report(101, "Event " + doc.id + " contains itself");
    if (seen.has(key)) report(102, "Event " + doc.id + " repeats " + key);
    seen.add(key);
  }
}

// Standalone readers may have only a partial set. A verified collection
// must resolve every member. Avoid recursion even for deeply nested input.
function eventGraph(documents, {partial = false} = {}) {
  function fail(id, message) {
    const error = Error(message);
    error.eventId = id;
    throw error;
  }
  const events = new Map(), races = new Map(), children = new Set();
  for (const doc of documents) {
    if (doc.kind === "event") {
      if (events.has(doc.id)) fail(doc.id, "ORR-103 Multiple events with ID " + doc.id);
      events.set(doc.id, doc);
      for (const ref of doc.members ?? []) if (ref.kind === "event") children.add(ref.id);
    } else if ((doc.kind ?? "race") === "race") {
      const id = doc.event.id;
      races.set(id, races.has(id) ? null : doc);
    }
  }
  const roots = [...events.keys()].filter(id => !children.has(id));
  const visited = new Set();
  function flatten(root) {
    const seen = new Set(), active = new Set(), order = [];
    const stack = [{kind:"event", id:root}];
    while (stack.length) {
      const ref = stack.pop();
      if (typeof ref === "string") { active.delete(ref); continue; }
      const {kind, id} = ref;
      const key = kind + ":" + id;
      if (kind === "event" && active.has(id)) fail(id, "ORR-101 Event cycle at " + id);
      if (seen.has(key)) fail(root, "ORR-102 Event " + root + " reaches " + key + " twice");
      seen.add(key);
      const doc = (kind === "event" ? events : races).get(id);
      if (partial && doc === undefined) continue;
      if (!doc) fail(root, "ORR-103 Event " + root + " has " + (doc === null ? "ambiguous " : "missing ") + key);
      if (kind === "race") { order.push(doc); continue; }
      visited.add(id);
      active.add(id);
      stack.push(id); // A string marks the end of this event.
      for (let i = (doc.members?.length ?? 0) - 1; i >= 0; i--) stack.push(doc.members[i]);
    }
    return order;
  }
  for (const id of roots) flatten(id);
  // A component with no root contains a cycle, even next to valid trees.
  for (const id of events.keys()) if (!visited.has(id)) fail(id, "ORR-101 Event cycle in component containing " + id);
  return {roots, flatten};
}

module.exports = {eventChecks, eventGraph};
