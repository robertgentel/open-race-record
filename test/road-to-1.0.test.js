"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {join} = require("node:path");
const {tmpdir} = require("node:os");
const {execFileSync} = require("node:child_process");
const {unzipSync, zipSync} = require("fflate");
const Ajv = require("ajv/dist/2020").default;
const orr = require("open-race-record");
const {checkFiles} = require("open-race-record/files");
const tools = require("open-race-record/tools");

const example = name => JSON.parse(fs.readFileSync("examples/" + name, "utf8"));
const manifestOf = bytes => JSON.parse(Buffer.from(unzipSync(bytes)["collection.orr.json"]).toString());
const codes = doc => orr.inspect(doc).errors.map(error => /^ORR-\d{3}/.exec(error)?.[0] ?? "schema");

test("every schema is valid and every record kind compiles", () => {
  const ajv = new Ajv({strict:false});
  for (const file of fs.readdirSync("schema").filter(name => name.endsWith(".schema.json")))
    assert.equal(ajv.validateSchema(require("../schema/" + file)), true, file);
  for (const kind of ["race","event","season","leaderboard","profile","rules","interpretation","catalogue",
    "racers","entries","changes","history","collection"]) assert.equal(orr.validate({orr:"0.11", kind}).valid, false, kind);
});

test("importing the data API needs no code generation", () => {
  const script = "const o=require('./lib/data.js');console.log(typeof o.validate)";
  const output = execFileSync(process.execPath, ["--disallow-code-generation-from-strings","-e",script], {encoding:"utf8"});
  assert.equal(output.trim(), "function");
});

test("manifests written by every tool validate", async () => {
  const race = orr.upgrade(example("pacific-cup.orr.json")), {event} = race;
  const season = {orr:"0.11", kind:"season", calendar:{id:"cup",name:"Cup"}, season:{id:"one"},
    rounds:[{id:"r1",event:event.id},{id:"r2",event:"lost"}]};
  const old = await orr.startHistory({...race, orr:"0.9"});
  const manifests = [
    await orr.writeMeet(race), await orr.writeMeet(race, {partition:"heat"}),
    await orr.writeRegistry(orr.upgrade(example("valley.racers.orr.json")), {partition:"bucket"}),
    await orr.writeSeason({season, races:[race], missingRaces:[{event:"lost",reason:"Timer failed"}]}),
    await orr.writeHistory(old),
    await tools.packCollection("examples/harbor-archive", {id:"harbor", evidence:["evidence/finish.txt"]}),
    await tools.packCollection("examples/harbor-festival", {id:"festival"})
  ].map(manifestOf);
  for (const manifest of manifests) assert.deepEqual(orr.inspect(manifest), {valid:true,errors:[],warnings:[]});
  assert.throws(() => orr.upgrade(manifests[0]), /Rebuild/);
  assert.throws(() => tools.redactedCopy(manifests[0]), /redacted copies/);
});

test("collection manifests report unsafe, repeated and inconsistent members", () => {
  const sha256 = "0".repeat(64);
  const make = (files, more) => ({orr:"0.11", kind:"collection", id:"set", files, ...more});
  const race = {path:"a.orr.json", kind:"race", id:"a", sha256};
  assert.deepEqual(codes(make([race])), []);
  assert.deepEqual(codes(make([{path:"https.txt", url:"https://example.org/a", kind:"race", sha256}])), ["schema"]);
  for (const path of ["../a", "/a", "a//b", "a\\b", "c:a"]) assert.deepEqual(codes(make([{...race, path}])), ["ORR-106"], path);
  for (const doc of [
    make([race, race]), make([{...race, path:"collection.orr.json"}]), make([{path:"a.orr.json", kind:"race", sha256}]),
    make([race, {path:"h.orr.json", kind:"history", id:"b", for:"a.orr.json", head:sha256, sha256}]),
    make([{path:"evidence/a.txt", kind:"evidence", visibility:"private", sha256}], {orr:"0.9"}),
    make([race], {missing_races:[{event:"a",reason:"Lost"}]})
  ]) assert.deepEqual(codes(doc), ["ORR-106"], JSON.stringify(doc));
  for (const more of [{name:5}, {date:"soon"}, {surprise:1}, {layout:"other"}, {partition:"heat"}])
    assert.equal(orr.validate(make([race], more)).valid, false, JSON.stringify(more));
});

test("verification reports manifest problems without refusing an existing package", async () => {
  const files = unzipSync(await tools.packCollection("examples/harbor-festival", {id:"festival"}));
  const manifest = JSON.parse(Buffer.from(files["collection.orr.json"]).toString());
  files["collection.orr.json"] = Buffer.from(JSON.stringify({...manifest, curator:"Kite"}));
  const {warnings} = await tools.verifyCollection(zipSync(files));
  assert.equal(warnings.filter(text => /Manifest collection\.orr\.json: .*curator/.test(text)).length, 1);
});

test("interpretations report unknown keys and stay valid", () => {
  const doc = example("valley-recount.interpretation.orr.json");
  assert.deepEqual(orr.inspect(doc), {valid:true,errors:[],warnings:[]});
  const edits = [d => d.titel = "x", d => d.about.titel = "x", d => d.orders[0].titel = "x", d => d.orders[0].entries[0].titel = "x"];
  for (const edit of edits) for (const version of ["0.5","0.11"]) {
    const next = {...structuredClone(doc), orr:version};
    edit(next);
    const {valid, warnings} = orr.inspect(next);
    assert.equal(valid, true);
    assert.match(warnings.join("\n"), /^ORR-118 .*unknown key titel$/);
  }
  assert.deepEqual(orr.inspect({...doc, "x-club":1}).warnings, []);
});

test("values nested past the call stack are refused as an ordinary error", () => {
  let deep = 1;
  for (let i = 0; i < 20000; i++) deep = [deep];
  for (const doc of [example("valley-open.orr.json"), example("valley.racers.orr.json")]) {
    const record = {...doc, extensions:{...doc.extensions, "x-deep":{about:"Nested"}}, "x-deep":deep};
    const result = orr.validate(record);
    assert.equal(result.valid, false);
    assert.match(result.errors[0], /nested too deeply/);
    assert.throws(() => orr.normalize(record), TypeError);
  }
});

test("file checks find repeated keys, decimal places and unknown registrations", async t => {
  const dir = fs.mkdtempSync(join(tmpdir(), "orr-road-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const file = (name, text) => { fs.writeFileSync(join(dir, name), text); return join(dir, name); };
  const race = '{"orr":"0.11","event":{"id":"r1"},"participants":[{"id":"a","callsign":"Kite"}],' +
    '"classifications":[{"id":"f","kind":"finish","published":true,"entries":[{"participant":"a","position":1.0}]}]}';
  const paths = [file("race.orr.json", race),
    file("twice.orr.json", race.replace('"event"', '"participants":[],"event"')),
    file("escaped.orr.json", race.replace('"callsign"', '"id":"b","callsign"').replace('"id":"b"', '"\\u0069d":"a"')),
    file("text.orr.json", race.replace("Kite", '{\\"id\\":1,\\"id\\":2}')),
    file("r.entries.orr.json", '{"orr":"0.11","kind":"entries","event":"r1","entries":[{"participant":"p9"}]}')];
  const [ok, twice, escaped, text, entries] = await checkFiles(paths);
  assert.equal(ok.valid, true);
  assert.match(ok.warnings.join(), /ORR-037/);
  assert.match(twice.warnings.join(), /ORR-120 Repeated JSON key "participants"/);
  assert.match(escaped.warnings.join(), /ORR-120 Repeated JSON key "id"/);
  assert.deepEqual([twice.valid, escaped.valid], [true, true]);
  assert.equal(text.warnings.some(warning => /Repeated/.test(warning)), false);
  assert.equal(entries.valid, false);
});

test("registry ratings report what other rating tables refuse", () => {
  const registry = {orr:"0.11", kind:"racers", racers:[{id:"club:a"}], ratings:[{system:"Pace", primary:"speed",
    dimensions:[{key:"pace",parent:"skill"}], entries:[
      {participant:"club:a",values:{pace:{rank:3,of:2}, flow:{value:1}}}, {participant:"club:a",values:{}}]}]};
  const {valid, warnings} = orr.inspect(registry);
  assert.equal(valid, true);
  assert.equal(warnings.length, 5);
  assert.ok(warnings.every(text => text.startsWith("ORR-119")));
});

test("stints warn about uncovered laps at the end", () => {
  const race = stints => ({orr:"0.11", event:{id:"r"}, participants:[{id:"t",name:"Team",type:"team",members:["a"]},{id:"a",callsign:"Kite"}],
    sessions:[{id:"s",kind:"race",heats:[{id:"h",entries:[{participant:"t",laps:[10,11,12],stints}]}]}]});
  const warned = stints => orr.inspect(race(stints)).warnings.filter(text => text.startsWith("ORR-024")).length;
  assert.equal(warned([{member:"a",lap_from:1,lap_to:1}]), 1);
  assert.equal(warned([{member:"a",lap_from:1,lap_to:3}]), 0);
  assert.equal(warned([{member:"a",lap_from:1,lap_to:1},{member:"a",lap_from:2}]), 0);
});

test("every check code has a portable case or a named test", () => {
  const covered = new Set(["ORR-037","ORR-061","ORR-120","ORR-121"]);
  for (const text of [fs.readFileSync("conformance/expected.json","utf8"), fs.readFileSync("conformance/inputs/checks.json","utf8")])
    for (const [code] of text.matchAll(/ORR-\d{3}/g)) covered.add(code);
  assert.deepEqual(Object.keys(require("../schema/checks.json")).filter(code => !covered.has(code)), []);
});
