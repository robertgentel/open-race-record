"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {catalogueSnapshot, inspect, inspectRaces, refreshCatalogue} = require("open-race-record/data");

const race = (id, classes) => ({
  orr:"0.8",
  event:{id, ids:{timing:"123"}},
  participants:[{id:"p"}],
  ...(classes && {classes}),
});

const entry = id => ({id, record:{path:`${id}.orr.json`}});

async function catalogueOf(records, orr = "0.9") {
  const races = records.map(([id]) => entry(id));
  return refreshCatalogue({orr, kind:"catalogue", races}, records.map(([id, record]) => [id, {record}]));
}

async function checkBoth(records, expected) {
  const direct = await inspectRaces(records);
  const catalogue = inspect(await catalogueOf(records));
  assert.equal(catalogue.valid, true);
  assert.deepEqual(direct.warnings, expected.map(message => `ORR-088 ${message}`));
  assert.deepEqual(catalogue.warnings.map(warning => warning.replaceAll("Catalogue entry ", "")), direct.warnings);
}

test("shared provider IDs warn on intersecting declared class names", async () => {
  const first = race("a", [{id:"c1", name:"Open"}, {id:"junior", name:"Junior"}]);
  const second = race("b", [{id:"c1", name:"Stock"}, {id:"rookie", name:"Rookie"}]);
  const third = race("c", [{id:"sport", name:"Stock"}, {id:"pro", name:"Pro"}]);
  third.event.ids.timing = 123;
  await checkBoth([["a", first], ["b", second], ["c", third]], [
    "c and b share timing event ID 123",
  ]);
});

test("missing classes keep provider-ID warnings and fingerprints still warn", async () => {
  const unknown = race("a");
  const known = race("b", [{id:"stock", name:"Stock"}]);
  for (const [first, second] of [[unknown, known], [known, unknown]]) {
    await checkBoth([["a", first], ["b", second], ["c", second]], [
      "b and a share timing event ID 123",
      "c repeats the race fingerprint of b",
      "c and a share timing event ID 123",
    ]);
  }
});

test("only 0.9 catalogues store snapshot classes", async () => {
  const record = race("a", [{id:"c1", name:"Open"}, {id:"other", name:"Open"}, {id:"spec"}]);
  const snapshot = await catalogueSnapshot(record);
  assert.deepEqual(snapshot.classes, ["Open", "spec"]);
  assert.deepEqual((await catalogueOf([["a", record]])).races[0].snapshot.classes, snapshot.classes);
  const legacy = await catalogueOf([["a", record]], "0.8");
  assert.equal(legacy.races[0].snapshot.classes, undefined);
  legacy.races[0].snapshot.classes = snapshot.classes;
  assert.equal(inspect(legacy).valid, false);
});
