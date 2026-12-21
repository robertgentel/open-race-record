"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {changeCases} = require("../conformance/changes.js");
const vectors = require("../conformance/inputs/changes.json");
const api = require("../lib/data.js");
const {applyChanges, validate} = api;

for (const [name, check, expected] of changeCases) {
  test(name, async () => assert.deepEqual(await check(api), expected));
}

for (const [name, vector] of Object.entries(vectors.cases)) {
  if (!vector.input || !vector.patch || !vector.records || vector.reverse) continue;
  test("Changes inverse of " + name + " restores the exact starting records", async () => {
    const input = vector.input.map(key => structuredClone(vectors.records[key]));
    const patch = structuredClone(vectors.patches[vector.patch]);
    const {ok, records, inverse} = await applyChanges(input, patch);
    assert.equal(ok, true);
    assert.deepEqual(await validate(inverse), {valid:true, errors:[]});
    const reverted = await applyChanges(records, inverse);
    assert.equal(reverted.ok, true);
    assert.deepEqual(reverted.records, input);
  });
}
