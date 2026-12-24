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

test("file texts give the listed canonical text, and the strict reader refuses the listed ones", async () => {
  assert.deepEqual(vectors.rules, {whole:hashes.WHOLE_RULE, without_names:hashes.WITHOUT_NAMES_RULE});
  for (const {name, text, strict, canonical, fingerprint} of vectors.texts) {
    assert.equal(hashes.canonical(JSON.parse(text)), canonical, name);
    assert.equal(await hashes.fingerprint(JSON.parse(text)), fingerprint, name);
    assert.match(fingerprint, /^[0-9a-f]{64}$/);
    if (strict) assert.equal(hashes.canonical(hashes.parseStrict(new TextEncoder().encode(text))), canonical, name);
    else assert.throws(() => hashes.parseStrict(text), name);
  }
  for (const {name, text} of vectors.refused) assert.throws(() => hashes.parseStrict(text), name);
  for (const {name, text} of vectors.without_names.refused) assert.throws(() => hashes.withoutNames(JSON.parse(text)), name);
  assert.throws(() => hashes.parseStrict(new Uint8Array([0x22, 0xff, 0x22])));
  assert.deepEqual(hashes.parseStrict('{"note":"{\\"a\\":1,\\"a\\":2}","a":{"b":1},"c":{"b":1}}'),
    {note:'{"a":1,"a":2}', a:{b:1}, c:{b:1}});
});

test("every example and conformance file is read by the strict reader, apart from the two that test large integers", () => {
  const root = path.join(__dirname, "..");
  const large = [];
  for (const folder of ["examples", "examples/rules", "examples/harbor-festival", "examples/harbor-archive", "conformance/inputs"]) {
    for (const file of fs.readdirSync(path.join(root, folder)).filter(name => name.endsWith(".json"))) {
      const text = fs.readFileSync(path.join(root, folder, file), "utf8");
      try { assert.deepEqual(hashes.parseStrict(text), JSON.parse(text)); } catch (error) {
        assert.match(error.message, /outside the range/, file);
        large.push(file);
      }
    }
  }
  assert.deepEqual(large.sort(), ["changes.json", "fingerprints.json"]);
});

test("an event's activity, level and championship need ORR 0.12 and are covered by both fingerprints", async () => {
  const orr = require("../index.js");
  const race = require("../examples/quarry-nationals.orr.json");
  assert.deepEqual(await orr.inspect(structuredClone(race)), {valid:true, errors:[], warnings:[]});
  assert.equal(orr.validate({...race, orr:"0.11"}).valid, false);
  for (const member of ["activity", "level", "championship"]) {
    const without = structuredClone(race);
    delete without.event[member];
    assert.notEqual(await hashes.fingerprint(without), await hashes.fingerprint(race), member);
    assert.notEqual(await hashes.fingerprintWithoutNames(without), await hashes.fingerprintWithoutNames(race), member);
    assert.equal(orr.validate({...race, event:{...race.event, [member]:"other"}}).valid, false, member);
  }
  const older = {orr:"0.11", event:{id:"a", status:"practice"}, participants:[]};
  assert.deepEqual(orr.upgrade(older), {...older, orr:"0.13"});
  assert.equal(await hashes.fingerprintWithoutNames(orr.upgrade(older)), await hashes.fingerprintWithoutNames(older));
});
