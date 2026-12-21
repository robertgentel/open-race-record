"use strict";

const {isDeepStrictEqual} = require("node:util");
const vectors = require("./inputs/changes.json");

function records(keys) {
  return keys.map(key => structuredClone(vectors.records[key]));
}

async function apply(api, input, patch) {
  const originalRecords = structuredClone(input);
  const originalPatch = structuredClone(patch);
  const result = await api.applyChanges(input, patch);
  if (!isDeepStrictEqual(input, originalRecords) || !isDeepStrictEqual(patch, originalPatch)) {
    throw Error("Applying changes mutated an input document");
  }
  if (!result.ok && (Object.hasOwn(result, "records") || Object.hasOwn(result, "inverse"))) {
    throw Error("A failed batch returned a partial result or inverse");
  }
  return result;
}

const changeCases = Object.entries(vectors.cases).map(([name, vector]) => {
  async function check(api) {
    if (vector.validate) {
      return {valid:(await api.validate(structuredClone(vectors.patches[vector.validate]))).valid};
    }
    if (vector.history) {
      const history = {
        orr:"0.11", kind:"history", originals:records(vector.input),
        changes:vector.history.map(key => structuredClone(vectors.patches[key]))
      };
      return {records:await api.replayHistory(history)};
    }
    let patch = structuredClone(vectors.patches[vector.patch]);
    const input = records(vector.generate ?? vector.input);
    if (vector.generate) {
      patch = await api.createChanges(input, records(vector.records), {reason:patch.reason});
      if (!isDeepStrictEqual(input, records(vector.generate))) throw Error("Generating changes mutated the original");
    }
    let result = await apply(api, input, patch);
    if (vector.reverse && result.ok) result = await apply(api, result.records, result.inverse);
    if (!result.ok) return {conflicts:result.conflicts.map(conflict => conflict.code)};
    return vector.generate ? {patch, records:result.records} : {records:result.records};
  }

  let expected;
  if (vector.validate) expected = {valid:vector.valid};
  else if (vector.conflicts) expected = {conflicts:vector.conflicts};
  else if (vector.generate) expected = {patch:vectors.patches[vector.patch], records:records(vector.records)};
  else expected = {records:records(vector.records)};
  return ["changes-" + name, check, expected];
});

exports.changeCases = changeCases;
