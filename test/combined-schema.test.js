"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const Ajv = require("ajv/dist/2020").default;
const formats = require("ajv-formats");
const {createAjv, targets} = require("../lib/compiler.js");
const {recordKinds} = require("../lib/validators.js");
const combined = require("../schema/orr.schema.json");

const separate = createAjv();
const any = formats(new Ajv({strict:false, strictNumbers:true, ownProperties:true})).compile(combined);
const nameOf = doc => doc.kind && doc.kind !== "race" ? doc.kind : Object.hasOwn(doc, "results") ? "finish" : "race";
const alone = doc => separate.getSchema(targets.get(nameOf(doc)))(doc);

function files(folder) {
  return fs.readdirSync(folder, {withFileTypes:true}).flatMap(entry => {
    const file = path.join(folder, entry.name);
    return entry.isDirectory() ? files(file) : file.endsWith(".orr.json") ? [file] : [];
  });
}
const root = path.join(__dirname, "..");
const records = [...files(path.join(root, "examples")), ...files(path.join(root, "conformance/inputs"))]
  .map(file => [path.relative(root, file), JSON.parse(fs.readFileSync(file, "utf8"))]);

test("the combined schema covers every kind and needs no other file", () => {
  assert.deepEqual(new Set(combined.properties.kind.enum), recordKinds);
  assert.equal(combined.properties.kind.enumDescriptions.length, recordKinds.size);
  const refs = [...JSON.stringify(combined).matchAll(/"\$ref":"([^"]*)"/g)].map(match => match[1]);
  assert(refs.length);
  assert.deepEqual(refs.filter(ref => !ref.startsWith("#/$defs/")), []);
});

test("the combined schema agrees with the schema for each file's kind", () => {
  const seen = new Set();
  for (const [file, doc] of records) {
    seen.add(nameOf(doc));
    assert.equal(any(doc), alone(doc), file);
    // Damage each record in ways that only its own schema can notice.
    const {orr, ...unversioned} = doc;
    for (const bad of [{...doc, nmae:"x"}, unversioned, ...Object.keys(doc).map(key => ({...doc, [key]:7}))]) {
      if (bad.kind === 7) assert.equal(any(bad), false, file);
      else assert.equal(any(bad), alone(bad), file);
    }
  }
  // No example is a collection file, so the next test checks one.
  assert.deepEqual([...recordKinds, "finish"].filter(name => !seen.has(name)), ["collection"]);
});

test("the combined schema reads a race without a kind, a finish board and a collection file", () => {
  assert(any({orr:"0.13", event:{id:"r", name:"Sprint"}, participants:[{id:"p1", name:"Kite"}]}));
  assert(any({orr:"0.13", results:[{name:"Kite", position:1}]}));
  assert(!any({orr:"0.13", results:[{name:"Kite"}]}));
  assert(!any({orr:"0.13", kind:"seson"}));
  const collection = {orr:"0.13", kind:"collection", id:"set", files:[{path:"a.orr.json", kind:"race", sha256:"0".repeat(64)}]};
  assert(alone(collection));
  assert(any(collection));
  assert.equal(any({...collection, files:7}), false);
  assert.equal(alone({...collection, files:7}), false);
});
