"use strict";

const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const {mkdtemp, rm, writeFile} = require("node:fs/promises");
const {tmpdir} = require("node:os");
const {join} = require("node:path");
const test = require("node:test");
const {resultRows} = require("open-race-record/data");

const race = {
  orr:"0.9", event:{id:"spring"},
  participants:[{id:"known", callsign:"Finch"}, {id:"place-a", unnamed:true}, {id:"place-b", unnamed:true}],
  classifications:[{
    id:"finish", kind:"finish", published:true,
    entries:[
      {participant:"place-a", position:2},
      {participant:"place-b", position:2, status:"finished"},
      {participant:"known", status:"dnf"},
    ],
  }],
};
const expected = [
  {participant:null, unnamed:true, placeKey:'["spring","finish","place-a"]', position:2},
  {participant:null, unnamed:true, placeKey:'["spring","finish","place-b"]', position:2, status:"finished"},
  {participant:"known", status:"dnf"},
];

test("result rows preserve the classification and key each unnamed place separately", () => {
  assert.equal(require("open-race-record").resultRows, resultRows);
  assert.deepEqual(resultRows(race, "finish"), expected);
  const anotherTable = {...race.classifications[0], id:"another"};
  assert.equal(resultRows({...race, classifications:[anotherTable]}, "another")[0].placeKey,
    '["spring","another","place-a"]');
});

test("result rows expand compact finish boards and require a participant classification", () => {
  const compact = {orr:"0.8", results:[{callsign:"Finch", position:1}]};
  assert.deepEqual(resultRows(compact, "finish"), [{participant:"p1", position:1}]);
  assert.throws(() => resultRows(compact, "missing"), /Unknown classification/u);
  const aggregate = {id:"team", kind:"finish", published:true, scope:"team", entries:[]};
  assert.throws(() => resultRows({...race, classifications:[...race.classifications, aggregate]}, "team"),
    /Expected participant entries/u);
});

test("orr results prints the projected rows", async t => {
  const dir = await mkdtemp(join(tmpdir(), "orr-results-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const path = join(dir, "race.json");
  await writeFile(path, JSON.stringify(race));
  const run = spawnSync(process.execPath, [join(__dirname, "../tools/orr.js"), "results", path, "finish"], {encoding:"utf8"});
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout), expected);
});
