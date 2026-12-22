"use strict";

// The schema validators, compiled on first use. Code that can't generate
// functions at run time loads data-precompiled.js, which supplies them ready made.
const Ajv = require("ajv/dist/2020").default;
const formats = require("ajv-formats");

const schemas = new Map([
  ["competition", require("../schema/competition.schema.json")],
  ["evidence", require("../schema/evidence.schema.json")],
  ["rules", require("../schema/rules.schema.json")],
  ["race", require("../schema/race.schema.json")],
  ["changes", require("../schema/changes.schema.json")],
  ["history", require("../schema/history.schema.json")],
  ["event", require("../schema/event.schema.json")],
  ["catalogue", require("../schema/catalogue.schema.json")],
  ["interpretation", require("../schema/interpretation.schema.json")],
  ["racers", require("../schema/racers.schema.json")],
  ["season", require("../schema/season.schema.json")],
  ["entries", require("../schema/entries.schema.json")],
  ["leaderboard", require("../schema/leaderboard.schema.json")],
  ["profile", require("../schema/profile.schema.json")],
  ["collection", require("../schema/collection.schema.json")],
  ["finish", require("../schema/finish.schema.json")]
]);
const shared = ["competition", "evidence", "finish"];
const recordKinds = new Set([...schemas.keys()].filter(name => !shared.includes(name)));

// Every validator by name, with the input shapes used in the worked examples.
const targets = new Map([...recordKinds, "finish"].map(name => [name, schemas.get(name).$id]));
for (const source of [schemas.get("rules"), schemas.get("competition")]) {
  for (const [i, branch] of source.allOf.entries()) {
    const profile = branch.if.properties.profile.const;
    if (profile) targets.set("input:" + profile, source.$id + "#/allOf/" + i + "/then/properties/tests/items/properties/input");
  }
}

function createAjv(options) {
  const ajv = formats(new Ajv({strict:false, strictNumbers:true, ownProperties:true, validateSchema:false, ...options}));
  for (const schema of schemas.values()) ajv.addSchema(schema);
  return ajv;
}

let ready, ajv;
function validator(name) {
  if (ready) return ready[name];
  if (!targets.has(name)) return;
  ajv ??= createAjv();
  return ajv.getSchema(targets.get(name));
}
function usePrecompiled(validators) { ready = validators; }

module.exports = {validator, usePrecompiled, recordKinds, targets, createAjv};
