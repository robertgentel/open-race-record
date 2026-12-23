"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const hashes = require("../lib/fingerprint.js");
const vectors = require("../conformance/inputs/fingerprints.json");

const sha256 = text => createHash("sha256").update(text, "utf8").digest("hex");

test("plain values give the listed canonical text and fingerprint", async () => {
  for (const {name, value, canonical, fingerprint} of vectors.values) {
    assert.equal(hashes.canonical(value), canonical, name);
    assert.equal(await hashes.fingerprint(value), fingerprint, name);
    assert.equal(sha256(canonical), fingerprint, name);
  }
});

test("example files keep the fingerprints they had before the rule was written down", async () => {
  for (const {file, fingerprint} of vectors.files) {
    const record = JSON.parse(fs.readFileSync(path.join(__dirname, "..", file), "utf8"));
    assert.equal(await hashes.fingerprint(record), fingerprint, file);
  }
});

test("every entry point offers the same functions", () => {
  for (const entry of ["../index.js", "../lib/data.js"]) {
    const api = require(entry);
    for (const name of ["canonical", "fingerprint", "withoutNames", "fingerprintWithoutNames"]) {
      assert.equal(api[name], hashes[name], entry + " " + name);
    }
  }
  const source = fs.readFileSync(path.join(__dirname, "../lib/fingerprint.js"), "utf8");
  assert.doesNotMatch(source, /require\(/, "the fingerprint file loads nothing else");
});

test("values JSON cannot hold are refused", () => {
  for (const value of [NaN, Infinity, undefined, () => {}, 1n, {a:undefined}, [Symbol.iterator]]) {
    assert.throws(() => hashes.canonical(value));
  }
});

test("the fingerprint without names follows its vectors", async () => {
  const {rule, base, same, different} = vectors.without_names;
  assert.equal(rule, hashes.WITHOUT_NAMES_RULE);
  assert.deepEqual(hashes.withoutNames(base.record), base.covered);
  assert.equal(hashes.canonical(hashes.withoutNames(base.record)), base.canonical);
  assert.equal(await hashes.fingerprintWithoutNames(base.record), base.fingerprint);
  assert.equal(sha256(base.canonical), base.fingerprint);
  assert.equal(await hashes.fingerprint(base.record), base.whole_fingerprint);
  assert.notEqual(base.fingerprint, base.whole_fingerprint);
  for (const {name, record, fingerprint} of same) {
    assert.equal(fingerprint, base.fingerprint, name);
    assert.equal(await hashes.fingerprintWithoutNames(record), fingerprint, name);
  }
  const seen = new Set([base.fingerprint]);
  for (const {name, record, fingerprint} of different) {
    assert.equal(await hashes.fingerprintWithoutNames(record), fingerprint, name);
    assert(!seen.has(fingerprint), name);
    seen.add(fingerprint);
  }
});

test("a participant keeps only the listed members, whatever else it carries", () => {
  const schema = require("../schema/race.schema.json").$defs.participant.properties;
  for (const key of hashes.PARTICIPANT_KEEPS) assert(Object.hasOwn(schema, key), key);
  const participant = Object.fromEntries(Object.keys(schema).map(key => [key, key === "id" ? "p1" : "Fictional " + key]));
  participant["x-example"] = "Fictional";
  participant.later_member = "Fictional";
  const [kept] = hashes.withoutNames({kind:"race", participants:[participant]}).participants;
  assert.deepEqual(Object.keys(kept).sort(), [...hashes.PARTICIPANT_KEEPS].sort());
});

test("the fingerprint without names leaves its input alone and refuses other records", async () => {
  const record = structuredClone(vectors.without_names.base.record);
  const copy = structuredClone(record);
  hashes.withoutNames(record);
  assert.deepEqual(record, copy);
  for (const other of [null, [], "race", {kind:"season"}, {kind:"racers", racers:[]}, {kind:"race", participants:{}},
    {kind:"race", participants:["p1"]}]) {
    assert.throws(() => hashes.withoutNames(other));
    await assert.rejects(async () => hashes.fingerprintWithoutNames(other));
  }
  assert.throws(() => hashes.withoutNames({kind:"race", event:{"\u00e9":1, "e\u0301":2}}), /same text/);
});

test("new IDs are random, plain and usable as an identity reference", () => {
  const {newId} = require("../lib/ids.js");
  const made = new Set(Array.from({length:500}, newId));
  assert.equal(made.size, 500);
  for (const id of made) assert.match(id, /^[0-9a-hjkmnp-tv-z]{20}$/);
  assert.match("example:" + newId(), new RegExp(require("../schema/race.schema.json").$defs.identity_ref.pattern));
});

test("IDs that spell a name are listed, and only those", () => {
  const {idsFromNames} = require("../lib/ids.js");
  const record = {kind:"race", participants:[
    {id:"p1", ref:"example:r-2041", name:"Tomas Lindqvist", callsign:"Gravel"},
    {id:"tomas-lindqvist", ref:"example:Gravel_T", name:"Tom\u00e1s Lindqvist", callsign:"Gravel T"},
    {id:"wren", callsign:"Wren", aliases:[{name:"Ren\u00e9e Okafor"}], ref:"example:renee.okafor"},
    {id:"ana", name:"Ana"}, {id:"p5"}, null]};
  assert.deepEqual(idsFromNames(record), [
    {list:"participants", id:"tomas-lindqvist", member:"id", from:"name"},
    {list:"participants", id:"tomas-lindqvist", member:"ref", from:"callsign"},
    {list:"participants", id:"wren", member:"id", from:"callsign"},
    {list:"participants", id:"wren", member:"ref", from:"name"}]);
  assert.deepEqual(idsFromNames({kind:"racers", racers:[{id:"example:tomas-lindqvist", name:"Tomas Lindqvist"}]}),
    [{list:"racers", id:"example:tomas-lindqvist", member:"id", from:"name"}]);
  for (const other of [null, "race", {}, {participants:"p1"}]) assert.deepEqual(idsFromNames(other), []);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "../lib/ids.js"), "utf8"), /require\(/);
});

test("the examples follow the advice about identity references", () => {
  const {idsFromNames} = require("../lib/ids.js");
  for (const file of ["example-league-2026.season.orr.json", "drone-qualifying-double-elim.orr.json"]) {
    const found = idsFromNames(require("../examples/" + file)).filter(({member}) => member === "ref");
    assert.deepEqual(found, [], file);
  }
});
