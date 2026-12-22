"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {packCollection, auditCollection, auditRecords, fingerprint} = {...require("open-race-record/data"), ...require("open-race-record/tools")};

const race = (id, more) => ({orr:"0.11", event:{id}, participants:[{id:"a",callsign:"Kite"}],
  classifications:[{id:"f",kind:"finish",published:true,entries:[{participant:"a",position:1}]}], ...more});
const season = rounds => ({orr:"0.11", kind:"season", calendar:{id:"cup",name:"Cup"}, season:{id:"one"},
  rounds:rounds.map((event, i) => ({id:"r" + i, event}))});

test("records in a store get the same answers as a package", async () => {
  const read = dir => new Map(fs.readdirSync(dir).filter(name => name.endsWith(".json"))
    .map(name => [name, JSON.parse(fs.readFileSync(dir + "/" + name, "utf8"))]));
  for (const [dir, evidence] of [["examples/harbor-archive", ["evidence/finish.txt"]], ["examples/harbor-festival", []]]) {
    const records = read(dir);
    const bytes = new Map([...records.keys()].map(name => [name, fs.readFileSync(dir + "/" + name)]));
    for (const name of evidence) bytes.set(name, fs.readFileSync(dir + "/" + name));
    const expected = await auditCollection(await packCollection(bytes, {id:"set", evidence}));
    const actual = await auditRecords(records, {evidence:evidence.map(name => [name])});
    assert.deepEqual({issues:actual.issues, inputs:actual.inputs, warnings:actual.warnings},
      {issues:expected.issues, inputs:expected.inputs, warnings:expected.warnings}, dir);
    assert.equal(actual.checked, records.size);
  }
});

test("every bad record and broken link is listed", async () => {
  const {checked, issues} = await auditRecords([
    ["a.json", race("a")], ["b.json", race("b", {participants:7})], ["c.json", race("c", {classifications:[{id:"f",kind:"finish",published:true,entries:[{participant:"z",position:1}]}]})],
    ["cup.json", season(["a","b","lost"])], ["cup.json", season([])], ["private.json", {orr:"0.11",kind:"entries",event:"a",entries:[]}], ["none.json", null],
    ["board.json", {orr:"0.11", results:[{name:"Kite",position:1}]}]]);
  assert.equal(checked, 2);
  for (const pattern of [/^b\.json: \/participants must be array/, /^c\.json: ORR-003/, /^cup\.json: repeated path/, /^private\.json: .*entries/, /^none\.json: Expected an ORR object/,
    /^board\.json: Supply a compact race ID/, /^cup\.json: Missing race for season event b/, /^cup\.json: Missing race for season event lost/])
    assert.ok(issues.some(text => pattern.test(text)), pattern + "\n" + issues.join("\n"));
});

test("fingerprints cover the supplied record, and citations are checked on request", async () => {
  const compact = {orr:"0.11", id:"dock", results:[{name:"Kite",position:1}]};
  const board = {orr:"0.11", kind:"leaderboard", id:"table", name:"Table", participants:[], standings:[{published:false,entries:[]}], calculation:{engine:"Club sums",
    inputs:[{kind:"race",id:"dock",fingerprint:await fingerprint(compact)}]}};
  const {issues, inputs} = await auditRecords([["dock.json", compact], ["table.json", board]]);
  assert.deepEqual([issues, inputs[0].status], [[], "current"]);
  const cited = race("a", {event:{id:"a",sources:[{file:"evidence/sheet.txt"}]}});
  assert.deepEqual((await auditRecords([["a.json", cited]])).issues, []);
  assert.match((await auditRecords([["a.json", cited]], {evidence:[]})).issues[0], /missing local evidence/);
});

test("an archive beyond the package limits is checked, once validated or not", async () => {
  const count = 5000, ids = Array.from({length:count}, (_, i) => "race-" + i);
  async function* stream() {
    for (const id of ids) yield [id + ".json", race(id, {event:{id, ids:{timer:id}}, note:id})];
    yield ["cup.json", season([...ids, "lost"])];
  }
  for (const validated of [false, true]) {
    const {checked, issues} = await auditRecords(stream(), {validated});
    assert.equal(checked, count + 1);
    assert.deepEqual(issues, ["cup.json: Missing race for season event lost"]);
  }
});
