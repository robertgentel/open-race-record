"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {inspect, upgrade} = require("open-race-record/data");

test("one contest retains speed tables for separate courses", async () => {
  const race = {
    orr: "0.9",
    event: {id: "fictional-two-course-sprint"},
    classes: [{id: "open"}],
    courses: [{id: "ridge"}, {id: "valley"}],
    participants: [{id: "p1", callsign: "Kite"}],
    classifications: [
      {id: "finish", class: "open", field: "sprint", kind: "finish", published: true,
        entries: [{participant: "p1", position: 1}]},
      {id: "ridge-speed", class: "open", field: "sprint", kind: "speed", course: "ridge",
        measure: "best_lap", published: true, entries: [{participant: "p1", position: 1, mark: 17}]},
      {id: "valley-speed", class: "open", field: "sprint", kind: "speed", course: "valley",
        measure: "best_lap", published: true, entries: [{participant: "p1", position: 1, mark: 22}]}
    ]
  };

  const restored = await upgrade(race);
  assert.deepEqual(restored.classifications, race.classifications);
  assert.deepEqual(inspect(restored), {valid: true, errors: [], warnings: []});

  const correction = {...race.classifications[1], id: "ridge-speed-correction",
    entries: [{participant: "p1", position: 1, mark: 16}], supersedes: "ridge-speed"};
  race.classifications.push(correction);
  assert.deepEqual(inspect(race), {valid: true, errors: [], warnings: []});

  correction.supersedes = "valley-speed";
  const {valid, errors, warnings} = inspect(race);
  assert.equal(valid, true);
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^ORR-099\b/);
});
