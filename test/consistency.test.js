"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {spawnSync} = require("node:child_process");
const {tmpdir} = require("node:os");
const {join} = require("node:path");
const {validate, inspect, upgrade} = require("open-race-record/data");
const {checkFiles} = require("open-race-record/files");
const checks = require("../schema/checks.json");
const vectors = require("../conformance/inputs/checks.json").cases;

const strict = doc => validate(doc, {level:"consistent"});
const files = dir => fs.readdirSync(dir, {withFileTypes:true})
  .flatMap(entry => entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]);

test("every valid example and fixture is also consistent", () => {
  let count = 0;
  for (const file of [...files("examples"), ...files("test/fixtures")].filter(name => name.endsWith(".json"))) {
    let doc = JSON.parse(fs.readFileSync(file, "utf8"));
    if (["0.2","0.3"].includes(doc.orr)) doc = upgrade(doc);
    assert.deepEqual(strict(doc), {valid:true, errors:[]}, file);
    count++;
  }
  assert.ok(count > 60);
});

test("rows listed in another order than the places are not a contradiction", () => {
  const record = {orr:"0.11", event:{id:"r1"}, participants:[{id:"p1",callsign:"Kite"},{id:"p2",callsign:"Wren"}],
    classifications:[{id:"finish",kind:"finish",published:false,entries:[{participant:"p1",position:2},{participant:"p2",position:1}]}]};
  assert.ok(inspect(record).warnings.some(warning => warning.startsWith("ORR-036")));
  assert.equal(strict(record).valid, true);
});

test("contradictions stay valid, are reported and fail only the consistent level", () => {
  const seen = new Set();
  for (const [name, {record, errors, warnings}] of Object.entries(vectors)) {
    const found = warnings.filter(code => checks[code].level === "consistent");
    for (const code of found) seen.add(code);
    assert.equal(validate(record).valid, !errors.length, name);
    assert.equal(strict(record).valid, !errors.length && !found.length, name);
  }
  // These two depend on the text of a file.
  assert.deepEqual(Object.keys(checks).filter(code => checks[code].level === "consistent" && !seen.has(code)), ["ORR-037","ORR-120"]);
  assert.throws(() => validate({}, {level:"strict"}), RangeError);
  assert.equal([vectors["valid-race"].record].map(validate)[0].valid, true);
});

test("ages allow for an unknown birthday and laps for a missing one", () => {
  const race = (person, sessions = []) => ({orr:"0.11", event:{id:"r",date:"2026-06-01"}, participants:[{id:"a",callsign:"Kite",...person}], sessions});
  const codes = doc => inspect(doc).warnings.map(text => text.slice(0, 7)).filter(code => code !== "ORR-090");
  for (const age of [16, 17]) assert.deepEqual(codes(race({birth_date:"2009", age})), []);
  assert.deepEqual(codes(race({birth_date:"2009-06-01", age:17})), []);
  assert.deepEqual(codes(race({birth_date:"2009-06-02", age:17})), ["ORR-111"]);
  assert.deepEqual(codes(race({birth_date:"2009-13-01"})), ["ORR-107"]);
  const run = row => race({}, [{id:"s",kind:"race",heats:[{id:"h",entries:[{participant:"a",...row}]}]}]);
  assert.deepEqual(codes(run({laps:[{lap:1,time:20},{lap:3,time:21}], total_time:30})), []);
  assert.deepEqual(codes(run({laps:[20,{lap:2,time:15,valid:false}], marks:{best_lap:20}})), []);
  assert.deepEqual(codes(run({laps:[20,20], total_time:55})), []);
  assert.deepEqual(codes(run({laps:[20,20], total_time:55, holeshot:1})), ["ORR-114"]);
});

test("patterns common in real timing exports stay plain warnings", () => {
  for (const name of ["racer-twice-in-heat", "second-place-has-shorter-time"]) {
    const {record} = vectors[name];
    assert.equal(inspect(record).warnings.length > 0, true, name);
    assert.deepEqual(strict(record), {valid:true, errors:[]}, name);
  }
});

test("files can be checked at either level", async t => {
  const dir = fs.mkdtempSync(join(tmpdir(), "orr-level-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const file = join(dir, "race.orr.json");
  fs.writeFileSync(file, JSON.stringify(vectors["total-time-shorter-than-laps"].record));
  assert.equal((await checkFiles([file]))[0].valid, true);
  const [result] = await checkFiles([file], {level:"consistent"});
  assert.equal(result.valid, false);
  assert.match(result.errors[0], /ORR-114/);
  assert.deepEqual(result.warnings, []);
  const run = (...args) => spawnSync(process.execPath, ["tools/orr.js", "validate", ...args, file]).status;
  assert.deepEqual([run(), run("--consistent")], [0, 1]);
});
