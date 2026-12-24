"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const folder = path.join(__dirname, "../schema");
// competition.schema.json holds generated algorithm inputs, so it is left out, as is orr.schema.json, built from the others.
const skipped = ["competition.schema.json", "orr.schema.json"];
// Properties under if, not, anyOf and the like restate a member to constrain it, so they are not checked.
const members = ["properties", "$defs"];
const schemas = ["patternProperties", "items", "additionalProperties", "propertyNames", "oneOf"];

function missing(schema, at) {
  if (Array.isArray(schema)) return schema.flatMap((item, index) => missing(item, `${at}/${index}`));
  if (!schema || typeof schema !== "object") return [];
  const found = [];
  for (const key of members) for (const [name, member] of Object.entries(schema[key] || {})) {
    const here = `${at}/${key}/${name}`;
    if (typeof member === "object" && !member.description?.trim?.()) found.push(here);
    found.push(...missing(member, here));
  }
  for (const key of schemas) {
    const child = schema[key];
    if (key === "patternProperties") {
      for (const [name, member] of Object.entries(child || {})) found.push(...missing(member, `${at}/${key}/${name}`));
    } else found.push(...missing(child, `${at}/${key}`));
  }
  return found;
}

test("every member of the hand-written schemas has its own description", () => {
  const found = fs.readdirSync(folder)
    .filter(name => name.endsWith(".schema.json") && !skipped.includes(name))
    .flatMap(name => missing(JSON.parse(fs.readFileSync(path.join(folder, name), "utf8")), name));
  assert.deepEqual(found, []);
});
