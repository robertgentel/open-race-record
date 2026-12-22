"use strict";

// Builds the validators from the schemas on first use. The precompiled entry
// point never loads this file, so a bundle made from it holds no compiler.
const Ajv = require("ajv/dist/2020").default;
const formats = require("ajv-formats");
const {recordKinds, useCompiler} = require("./validators.js");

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

let ajv;
useCompiler({
  get(name) {
    if (!targets.has(name)) return;
    ajv ??= createAjv();
    return ajv.getSchema(targets.get(name));
  },
  // Schemas written inside a record are scoped to that record.
  inline: () => new Ajv({strict:false, ownProperties:true, addUsedSchema:false, logger:false})
});

module.exports = {targets, createAjv};
