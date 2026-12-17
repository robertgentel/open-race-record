"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const orr = require("open-race-record/data");

const race = {
  orr:"0.6", event:{id:"dock"}, participants:[{id:"a"}],
  sessions:[
    {id:"practice", kind:"practice", note:"Timing unavailable"},
    {id:"warmup", kind:"practice", heats:[]},
    {id:"q", kind:"qualifying", heats:[{id:"../run", entries:[]}]},
    {id:"f/1", kind:"final", seeds:["a"], heats:[
      {id:"z", entries:[]},
      {id:"../run", run:2, entries:[{participant:"a", laps:[15.2]}], "x-reader":{station:2}}
    ]}
  ]
};
const options = {partition:"heat", chunkSize:2};

test("session partitions keep the original default layout", async () => {
  const files = await orr.splitMeet(race);
  assert.deepEqual(await orr.splitMeet(race,{partition:"session"}),files);
  const reader = await orr.openMeet(files);
  assert.equal(reader.manifest.partition,undefined);
  assert.deepEqual(await reader.part("sessions/4.orr.json"),[race.sessions[3]]);
});

test("chunked session headers preserve absent, empty and ordered heat lists", async () => {
  const reader = await orr.openMeet(await orr.splitMeet(race,options));
  assert.equal(reader.manifest.partition,"heat");
  assert.deepEqual(await reader.part("sessions/1.orr.json"),[
    race.sessions[0], {id:"warmup", kind:"practice", heat_ids:[]}
  ]);
  assert.deepEqual(await reader.part("sessions/2.orr.json"),[
    {id:"q", kind:"qualifying", heat_ids:["../run"]},
    {id:"f/1", kind:"final", seeds:["a"], heat_ids:["z","../run"]}
  ]);
  const heats = reader.manifest.files.filter(f => f.section === "heats");
  assert.deepEqual(heats.map(f => [f.session,f.heat,f.path]),[
    ["q","../run","sessions/3/heats/1.orr.json"],
    ["f/1","z","sessions/4/heats/1.orr.json"],
    ["f/1","../run","sessions/4/heats/2.orr.json"]
  ]);
  assert.deepEqual(await reader.assemble(),race);
});

test("heat and part share a lazy read but return independent copies", async () => {
  const files = await orr.splitMeet(race,{partition:"heat"});
  const seen = [];
  const reader = await orr.openMeet(path => { seen.push(path); return files.get(path); });
  assert.deepEqual(seen,["collection.orr.json"]);
  const path = "sessions/4/heats/2.orr.json";
  const expected = race.sessions[3].heats[1];
  reader.manifest.files.length = 0;
  const [heat,part] = await Promise.all([reader.heat("f/1","../run"),reader.part(path)]);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(files.get(path))),expected);
  assert.deepEqual(heat,expected);
  heat.entries[0].laps[0] = 0;
  assert.deepEqual(part,expected);
  part["x-reader"].station = 0;
  assert.deepEqual(await reader.heat("f/1","../run"),expected);
  assert.deepEqual(seen,["collection.orr.json",path]);
  assert.deepEqual(await reader.heat("q","../run"),race.sessions[2].heats[0]);
  assert.deepEqual(await reader.assemble(),race);
  assert.equal(seen.length,files.size);
});

test("a single correction among 10,000 laps needs just two replacement files", async () => {
  const participants = Array.from({length:10},(_,i) => ({id:"p"+i}));
  const heats = Array.from({length:100},(_,h) => ({
    id:"h"+h,
    entries:participants.map(({id},p) => ({
      participant:id, laps:Array.from({length:10},(_,l) => 16 + ((h*41+p*7+l*13)%1000)/1000)
    }))
  }));
  const record = {orr:"0.6", event:{id:"test"}, participants, sessions:[{id:"quali",kind:"qualifying",heats}]};
  const before = await orr.splitMeet(record,options);
  heats[54].entries[4].laps[3] = 18.452;
  const after = await orr.splitMeet(record,options);
  assert.deepEqual([...after.keys()],[...before.keys()]);
  const changed = [...before.keys()].filter(path => Buffer.compare(before.get(path),after.get(path)));
  assert.deepEqual(changed,["sessions/1/heats/55.orr.json","collection.orr.json"]);
  for (const path of changed) before.set(path,after.get(path));
  assert.deepEqual(await (await orr.openMeet(before)).assemble(),record);
});

test("heat ZIP is repeatable and restores cross-session references in the SDK and viewer", async () => {
  const meet = require("../examples/drone-qualifying-double-elim.orr.json");
  const bytes = await orr.writeMeet(meet,options);
  assert.deepEqual(await orr.writeMeet(meet,options),bytes);
  const reader = await orr.openMeet(bytes);
  assert.equal(reader.manifest.partition,"heat");
  assert.deepEqual(await reader.assemble(),meet);
  const viewer = vm.runInNewContext(fs.readFileSync("viewer/orr-history.js","utf8")+"\nORRHistory",
    {TextEncoder,TextDecoder,crypto,structuredClone,Uint8Array,ArrayBuffer});
  assert.deepEqual(JSON.parse(JSON.stringify((await viewer.openArchive(bytes)).meet)),meet);
});
