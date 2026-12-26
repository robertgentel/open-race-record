"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {join, dirname} = require("node:path");
const orr = require("open-race-record/data");
const vectors = require("../conformance/inputs/checks.json").cases;

const race = {orr:"0.7", event:{id:"dock"}, participants:[{id:"a",callsign:"Kite"}]};

test("diagnose reports exactly what inspect does, as data", () => {
  for (const [name, {record}] of Object.entries(vectors)) {
    const {valid, errors, warnings} = orr.inspect(record), result = orr.diagnose(record);
    assert.equal(result.valid, valid, name);
    const text = severity => [...new Set(result.issues.filter(row => row.severity === severity)
      .map(row => (/^ORR/.test(row.code) ? row.code + " " : "") + row.message))].sort();
    assert.deepEqual(text("error"), [...new Set(errors)].sort(), name);
    assert.deepEqual(text("warning"), [...new Set(warnings)].sort(), name);
    const strict = result.issues.every(row => row.severity === "warning" && !row.level);
    assert.equal(strict, orr.validate(record, {level:"consistent"}).valid, name);
  }
});

test("schema issues say where and which rule", () => {
  const {issues} = orr.diagnose({...race, participants:[{id:"a",age:"ten"}]});
  assert.deepEqual(issues.map(({code, path, keyword, params}) => [code, path, keyword, params]),
    [["schema", "/participants/0/age", "type", {type:"integer"}]]);
  assert.deepEqual(orr.diagnose(null), {valid:false, issues:[{code:"record", severity:"error", message:"Expected an ORR object at the file root"}]});
  assert.equal(orr.diagnose({orr:"0.11", results:[]}).issues[0].path, "/results");
  assert.doesNotThrow(() => JSON.stringify(issues));
});

test("upgrade stops at the version asked for", () => {
  assert.equal(orr.upgrade(race).orr, "0.15");
  for (const to of ["0.7","0.8","0.9","0.10","0.11","0.12","0.13","0.14","0.15"]) {
    const next = orr.upgrade(race, {to});
    assert.deepEqual(next, {...race, orr:to});
    assert.equal(orr.validate(next).valid, true);
  }
  const old = orr.upgrade(JSON.parse(fs.readFileSync("test/fixtures/early/skill-tiers-0.3.orr.json", "utf8")), {to:"0.7"});
  assert.equal(old.orr, "0.7");
  for (const to of ["0.6","0.16","1.0",null]) assert.throws(() => orr.upgrade(race, {to}), RangeError);
  assert.throws(() => orr.upgrade({...race, orr:"0.10"}, {to:"0.9"}), /back to 0\.9/);
  assert.deepEqual([race].map(orr.upgrade)[0].orr, "0.15");
});

test("the data entry point needs no Node modules", () => {
  const seen = new Set(), builtins = new Set();
  (function walk(file) {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, name] of fs.readFileSync(file, "utf8").matchAll(/require\("([^"]+)"\)/g)) {
      if (name.startsWith("node:")) builtins.add(name);
      else if (name.startsWith(".") && name.endsWith(".js")) walk(join(dirname(file), name));
    }
  })(require.resolve("open-race-record/data"));
  assert.deepEqual([...builtins], []);
});
