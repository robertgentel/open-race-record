"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const orr = require("open-race-record/data");
const race06 = {...require("../examples/drone-qualifying-double-elim.orr.json"), orr:"0.6"};
const race07 = {...race06, orr:"0.7"};
const registry06 = {...require("../examples/valley.racers.orr.json"), orr:"0.6"};
const registry07 = {...registry06, orr:"0.7"};
const decode = bytes => JSON.parse(new TextDecoder().decode(bytes));

test("split meet and registry manifests retain the record version", async () => {
  for (const version of ["0.6","0.7","0.8","0.9","0.10","0.11"]) {
    for (const [sample, split, open] of [[race06, orr.splitMeet, orr.openMeet],
      [registry06, orr.splitRegistry, orr.openRegistry]]) {
      const files = await split({...sample, orr:version});
      assert.equal(decode(files.get("collection.orr.json")).orr, version);
      assert.equal((await (await open(files)).assemble()).orr, version);
    }
  }
});

test("split readers reject manifests swapped across 0.6 and 0.7 parts", async () => {
  for (const [doc, split, open] of [[race06, orr.splitMeet, orr.openMeet],
    [race07, orr.splitMeet, orr.openMeet], [registry06, orr.splitRegistry, orr.openRegistry],
    [registry07, orr.splitRegistry, orr.openRegistry]]) {
    const original = await split(doc);
    const path = "collection.orr.json";
    const manifest = decode(original.get(path));
    manifest.orr = doc.orr === "0.6" ? "0.7" : "0.6";
    original.set(path, new TextEncoder().encode(JSON.stringify(manifest)));
    // Opening the index is lazy. Reading the header verifies its version.
    const reader = await open(original);
    await assert.rejects(reader.assemble(), /Invalid (meet|registry) header/);
  }
});

test("compact finish round trips retain each supported version", () => {
  const compact = {orr:"0.7", id:"compact", results:[{name:"Pilot",position:1}]};
  for (const version of ["0.6","0.7","0.8","0.9","0.10","0.11"]) {
    const doc = {...compact, orr:version};
    const serialized = orr.write(doc);
    const expanded = orr.read(serialized);
    assert.deepEqual(JSON.parse(serialized), doc);
    assert.equal(expanded.orr, version);
    assert.equal(expanded.classifications[0].entries[0].position, 1);
  }
});

test("a declaration of missing races never downgrades a 0.7 season", async () => {
  const season = {orr:"0.7",kind:"season",calendar:{id:"club",name:"Club"},season:{id:"cup"},
    rounds:[{id:"one",event:"sprint",status:"run"}]};
  const missingRaces = [{event:"sprint",reason:"Only season totals survived."}];
  const bytes = await orr.writeSeason({season,races:[],missingRaces});
  const parts = require("fflate").unzipSync(bytes);
  assert.equal(decode(parts["collection.orr.json"]).orr,"0.7");
  assert.deepEqual((await orr.readSeason(bytes)).missingRaces,missingRaces);
});
