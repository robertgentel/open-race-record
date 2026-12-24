"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const folder = path.join(__dirname, "../schema");
// competition.schema.json holds generated algorithm inputs, so it is left out, as is orr.schema.json, built from the others.
const skipped = ["competition.schema.json", "orr.schema.json"];
// Properties under if, not, anyOf and the like restate a member to constrain it, so they are not checked.
const schemas = ["patternProperties", "items", "additionalProperties", "propertyNames", "oneOf"];

function missing(schema, at) {
  if (Array.isArray(schema)) return schema.flatMap((item, index) => missing(item, `${at}/${index}`));
  if (!schema || typeof schema !== "object") return [];
  const found = [];
  for (const [name, member] of Object.entries(schema.properties || {})) {
    const here = `${at}/properties/${name}`;
    if (typeof member === "object" && !member.description?.trim?.()) found.push(here);
    found.push(...missing(member, here));
  }
  for (const [name, member] of Object.entries(schema.$defs || {})) found.push(...missing(member, `${at}/$defs/${name}`));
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

// VS Code shows the description of a definition instead of the one beside the $ref to it, which says more.
test("a definition's own description never hides the description of a member", () => {
  const schemas = Object.fromEntries(fs.readdirSync(folder).filter(name => name.endsWith(".schema.json") && !skipped.includes(name))
    .map(name => [name, JSON.parse(fs.readFileSync(path.join(folder, name), "utf8"))]));
  const hidden = new Set();
  const visit = (value, file) => {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (key === "properties") for (const member of Object.values(child)) {
        const [, target, name] = /^([^#]*)#\/\$defs\/([^/]+)$/.exec(member?.description && member.$ref) || [];
        if (name && schemas[target || file]?.$defs[name].description) hidden.add((target || file) + " " + name);
      }
      visit(child, file);
    }
  };
  for (const [name, schema] of Object.entries(schemas)) visit(schema, name);
  assert.deepEqual([...hidden], []);
});
