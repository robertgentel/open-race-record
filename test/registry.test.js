"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const orr = require("open-race-record/data");
const sdk = require("open-race-record");
const valley = require("../examples/valley.racers.orr.json");
const manifestPath = "collection.orr.json";
// The JSON strings for club:1 and club:341 hash to bucket 00, separated here by club:2.
const registry = {
  ...valley, orr:"0.6", "x-club":{edition:3},
  racers:[...valley.racers, {id:"club:341", callsigns:[{callsign:"Finch"}]}],
  ratings:[{system:"Club", entries:[{participant:"club:341", values:{score:1500}}]}]
};

function racerPaths(files) {
  const read = path => JSON.parse(new TextDecoder().decode(files.get(path)));
  const paths = new Map();
  for (const {path,section} of read(manifestPath).files) {
    if (section !== "racers") continue;
    const part = read(path);
    for (const {id} of Array.isArray(part) ? part : [part]) paths.set(id,path);
  }
  return paths;
}

for (const partition of ["racer","bucket"]) {
  const options = {partition};
  test(`${partition} lookup reads one part and returns independent copies`, async () => {
    const files = await orr.splitRegistry(registry,options);
    const seen = [];
    const reader = await orr.openRegistry(async path => { seen.push(path); return files.get(path); });
    assert.deepEqual(seen,[manifestPath]);
    const {manifest} = reader;
    assert.equal(manifest.layout,"registry");
    assert.equal(manifest.partition,partition);
    assert.equal(manifest.id,registry.id);
    assert.deepEqual(new Set(manifest.files.map(f => f.section)),
      new Set(["registry","racers","merges","splits","ratings"]));
    const [first,,last] = registry.racers;
    const path = racerPaths(files).get(last.id);
    manifest.files.length = 0;
    const racer = await reader.racer(last.id);
    assert.deepEqual(racer,last);
    racer.callsigns[0].callsign = "Changed";
    const part = await reader.part(path);
    if (partition === "bucket") {
      assert.deepEqual(part,[first,last]);
      assert.deepEqual(await reader.racer(first.id),first);
    } else assert.deepEqual(part,last);
    (Array.isArray(part) ? part.at(-1) : part).callsigns.length = 0;
    assert.deepEqual(await reader.racer(last.id),last);
    assert.deepEqual(seen,[manifestPath,path]);
    await assert.rejects(reader.racer(registry.merges[0].from));
    assert.deepEqual(await reader.assemble(),registry);
    assert.equal(seen.length,files.size);
  });

  test(`${partition} paths survive insertion and reordering while assembly preserves order`, async () => {
    const before = racerPaths(await orr.splitRegistry(registry,options));
    const edited = {...registry, racers:[{id:"club:Δ/7"}, ...registry.racers.toReversed()]};
    const files = await sdk.splitRegistry(edited,options);
    const after = racerPaths(files);
    assert.equal(before.size,registry.racers.length);
    for (const [id,path] of before) assert.equal(after.get(id),path);
    assert.deepEqual(await (await sdk.openRegistry(files)).assemble(),edited);
  });

  test(`${partition} ZIP is repeatable and agrees with the offline viewer`, async () => {
    const bytes = await orr.writeRegistry(registry,options);
    assert.deepEqual(await sdk.writeRegistry(registry,options),bytes);
    const reader = await orr.openRegistry(bytes);
    assert.equal(reader.manifest.partition,partition);
    assert.deepEqual(await reader.assemble(),registry);
    const viewer = vm.runInNewContext(fs.readFileSync("viewer/orr-history.js","utf8")+"\nORRHistory",
      {TextEncoder,TextDecoder,crypto,structuredClone,Uint8Array,ArrayBuffer});
    assert.deepEqual(JSON.parse(JSON.stringify((await viewer.openArchive(bytes)).registry)),registry);
  });
}

test("automatic partitioning switches to buckets above 256 racers", async () => {
  for (const count of [256,257]) {
    const racers = Array.from({length:count},(_,i) => ({id:"club:"+i}));
    const doc = {orr:"0.6",kind:"racers",id:"boundary",racers,merges:[]};
    const reader = await orr.openRegistry(await orr.splitRegistry(doc));
    assert.equal(reader.manifest.partition,count === 256 ? "racer" : "bucket");
    assert.ok(reader.manifest.files.filter(f => f.section === "racers").length <= 256);
    assert.deepEqual(await reader.assemble(),doc);
  }
});

test("a single correction replaces only one racer and the default manifest", async () => {
  const files = await orr.splitRegistry(registry);
  assert.deepEqual(files,await orr.splitRegistry(registry,{partition:"racer"}));
  const edited = structuredClone(registry);
  edited.racers[0].entries[0].basis = "Corrected registration";
  const next = await orr.splitRegistry(edited);
  assert.deepEqual(new Set(next.keys()),new Set(files.keys()));
  const changed = [...files.keys()].filter(path => Buffer.compare(files.get(path),next.get(path)));
  assert.deepEqual(new Set(changed),new Set([manifestPath,racerPaths(files).get(edited.racers[0].id)]));
  for (const path of changed) files.set(path,next.get(path));
  assert.deepEqual(await (await orr.openRegistry(files)).assemble(),edited);
});

test("registry assembly preserves the history head and reversible identity decisions", async () => {
  const base = await orr.startHistory({...registry,merges:[],splits:[]});
  const next = await orr.appendRevision(base,registry,{expectedHead:base.head,by:"Registrar",
    action:"correct",reason:"Reviewed shared accounts",at:"2026-01-02T00:00:00Z"});
  const reader = await orr.openRegistry(await orr.writeRegistry(next.record,{partition:"bucket"}));
  const restored = {...next,record:await reader.assemble()};
  assert.deepEqual(await orr.atRevision(restored,base.head),base.record);
  assert.deepEqual(await orr.atRevision(restored),registry);
});
