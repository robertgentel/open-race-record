"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const {readFileSync, readdirSync} = require("node:fs");

// Judge every case twice, once in a process that forbids generated code.
const script = entry => `
  const orr = require(${JSON.stringify(entry)}), fs = require("node:fs");
  const vectors = Object.entries(JSON.parse(fs.readFileSync("conformance/inputs/checks.json")).cases).map(([name, row]) => [name, row.record]);
  const files = [...fs.readdirSync("examples").map(f => "examples/" + f), ...fs.readdirSync("examples/rules").map(f => "examples/rules/" + f)];
  for (const file of files.filter(f => f.endsWith(".json"))) {
    const doc = JSON.parse(fs.readFileSync(file));
    vectors.push([file, doc], [file + " broken", {...doc, orr:"0.11", participants:7, rounds:"x", surprise:1}]);
  }
  const out = vectors.map(([name, doc]) => [name, orr.diagnose(doc)]);
  for (const file of files.filter(f => f.includes(".rules."))) {
    const {profile, tests} = JSON.parse(fs.readFileSync(file));
    out.push([file, orr.validateRuleInput(profile, tests[0].input), orr.validateRuleInput(profile, {})]);
  }
  process.stdout.write(JSON.stringify(out));`;
const run = (entry, ...flags) => JSON.parse(execFileSync(process.execPath, [...flags, "-e", script(entry)], {maxBuffer:1 << 28}));

test("prebuilt validators give the same answers without generated code", () => {
  const expected = run("open-race-record/data");
  const actual = run("open-race-record/data/precompiled", "--disallow-code-generation-from-strings");
  assert.ok(expected.length > 200);
  const inline = ([, result]) => result.issues?.some(row => ["ORR-071","ORR-121"].includes(row.code));
  let blocked = 0;
  for (const [i, row] of expected.entries()) {
    if (inline(row) || inline(actual[i])) { blocked++; continue; }
    assert.deepEqual(actual[i], row, row[0]);
  }
  assert.ok(blocked > 0 && blocked < 5, String(blocked));
});

test("both entry points export the same functions, by name as well", () => {
  const code = `import * as ready from "open-race-record/data/precompiled"; import * as data from "open-race-record/data";
    const names = api => Object.keys(api).filter(name => name !== "default" && name !== "module.exports").sort();
    console.log(JSON.stringify([names(ready), names(data), names(ready).every(name => ready[name] === data[name])]));`;
  const [ready, data, same] = JSON.parse(execFileSync(process.execPath,
    ["--disallow-code-generation-from-strings", "--input-type=module", "-e", code], {encoding:"utf8"}));
  assert.deepEqual(ready, data);
  assert.ok(same && ready.includes("diagnose"));
});

test("a record with an inline schema stays valid where the schema can't run", () => {
  const code = `
    const {inspect} = require("open-race-record/data/precompiled");
    const doc = {orr:"0.11", event:{id:"r"}, participants:[{id:"a",callsign:"Kite"}], classifications:[{id:"f",kind:"finish",published:true,entries:[{participant:"a",position:1}]}],
      extensions:{"x-club":{about:"Club", schema:{type:"string"}}}, "x-club":"Harbor"};
    console.log(JSON.stringify(inspect(doc)));`;
  const result = JSON.parse(execFileSync(process.execPath, ["--disallow-code-generation-from-strings", "-e", code], {encoding:"utf8"}));
  assert.equal(result.valid, true);
  assert.match(result.warnings.join(), /^ORR-121 x-club/);
});

test("the precompiled entry point leaves the compiler out and wins when both are loaded", () => {
  const code = order => `
    for (const name of ${JSON.stringify(order)}) require("open-race-record/" + name);
    const {validate} = require("open-race-record/data");
    const valid = validate({orr:"0.11", event:{id:"r"}, participants:[]}).valid;
    const loaded = Object.keys(require.cache).filter(file => /node_modules.(ajv.dist.(2020|core|compile)|fast-uri)/.test(file)).length;
    console.log(JSON.stringify([valid, loaded]));`;
  const run = (order, script = code(order)) => JSON.parse(execFileSync(process.execPath,
    ["--disallow-code-generation-from-strings", "-e", script], {encoding:"utf8"}));
  for (const order of [["data/precompiled","data"], ["data","data/precompiled"]]) assert.equal(run(order)[0], true, order.join());
  const alone = code(["data/precompiled"]).replace('"open-race-record/data"', '"open-race-record/data/precompiled"');
  assert.deepEqual(run([], alone), [true, 0]);
});

test("the prebuilt file stays out of the repository", () => {
  assert.match(readFileSync(".gitignore", "utf8"), /^lib\/precompiled\.js$/m);
  assert.ok(readdirSync("lib").includes("precompiled.js"));
});
