"use strict";

const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const test = require("node:test");
const {splitRegistry, openRegistry, writeRegistry} = require("open-race-record/data");
const registry = {...require("../examples/valley.racers.orr.json"), orr:"0.6"};
const index = "collection.orr.json";
const header = "registry.orr.json";
const encode = value => new TextEncoder().encode(JSON.stringify(value));
const decode = bytes => JSON.parse(new TextDecoder().decode(bytes));

// A valid digest must never excuse a malformed record or misdirected lookup.
function rewrite(source, path, edit) {
  const files = new Map(source);
  const doc = decode(files.get(path));
  edit(doc);
  const bytes = encode(doc);
  files.set(path, bytes);
  if (path === index) return files;
  return rewrite(files, index, m => {
    m.files.find(p => p.path === path).sha256 = createHash("sha256").update(bytes).digest("hex");
  });
}

test("a large registry can exchange just the corrected bucket and manifest", async () => {
  const racers = Array.from({length:9608},(_,i) => ({id:"team:"+i, callsigns:[{callsign:"Test"}]}));
  const record = {orr:"0.6", kind:"racers", racers};
  const original = await splitRegistry(record);
  const reads = [];
  const reader = await openRegistry(path => { reads.push(path); return original.get(path); });
  const row = racers[8200];
  assert.equal(reader.manifest.partition,"bucket");
  assert.ok(original.size <= 258);
  await Promise.all([reader.racer(row.id), reader.racer(row.id)]);
  assert.equal(reads.length,2);
  row.callsigns[0].callsign = "Edited";
  const next = await splitRegistry(record);
  assert.deepEqual([...original.keys()],[...next.keys()]);
  const changed = [...next.keys()].filter(key => Buffer.compare(original.get(key), next.get(key)));
  assert.deepEqual(changed.sort(),reads.sort());
  for (const path of changed) original.set(path, next.get(path));
  assert.deepEqual(await (await openRegistry(original)).assemble(),record);
  await assert.rejects(writeRegistry(record,{partition:"racer"}),/limits/);
});

test("the empty registry preserves absent fields and explicit empty sections", async () => {
  for (const extra of [{}, {merges:[], splits:[], ratings:[]}]) {
    const record = {orr:"0.6",kind:"racers",racers:[],...extra};
    const reader = await openRegistry(await writeRegistry(record));
    assert.deepEqual(await reader.assemble(),record);
    await assert.rejects(reader.racer("club:1"), /Unknown/);
  }
  await assert.rejects(splitRegistry({...registry,orr:"0.5"}),/0.6/);
  await assert.rejects(splitRegistry(registry,{partition:"country"}),/partition/);
});

test("reject invalid registry paths and partitions before calling the loader again", async () => {
  const original = await splitRegistry(registry);
  for (const change of [
    m => { m.partition = "other"; },
    m => { m.partition = "bucket"; },
    m => { m.files[1].path = "../other"; },
    m => { m.files[1].path = "racers/club:1.orr.json"; },
    m => { m.files[1].section = "registry"; },
    m => { m.files[1].sha256 = "123"; },
    m => { m.files.push(m.files[1]); },
    m => { m.files.shift(); }
  ]) {
    const files = rewrite(original,index,change);
    const reads = [];
    await assert.rejects(openRegistry(path => { reads.push(path); return files.get(path); }), /registry/);
    assert.deepEqual(reads,[index]);
  }
  const missing = new Map(original);
  missing.delete(header);
  await assert.rejects(openRegistry(missing), /Unlisted|Missing/);
  await assert.rejects(openRegistry(new Map(original).set("extra",encode({}))),/Unlisted/);
});

test("racer lookup checks the digest, ID, schema and bucket membership", async () => {
  for (const partition of ["racer","bucket"]) {
    const files = await splitRegistry(registry,{partition});
    const path = [...files.keys()].find(p => p.startsWith("racers/"));
    const first = value => partition === "bucket" ? value[0] : value;
    const id = first(decode(files.get(path))).id;
    for (const bad of [
      new Map(files).set(path,encode({id})),
      rewrite(files,path,v => {first(v).id = "wrong:1";}),
      rewrite(files,path,v => {first(v).callsigns = [false];})
    ]) {
      const reader = await openRegistry(bad);
      await assert.rejects(reader.racer(id));
      await assert.rejects(reader.assemble());
    }
    const reader = await openRegistry(files);
    await assert.rejects(reader.part("../other"),/Unknown/);
    await assert.rejects(reader.racer("club:341"),/Unknown/);
  }
});

test("assembly verifies header membership, optional sections and cross-part references", async () => {
  const files = await splitRegistry(registry);
  const second = [...files.keys()].find(path => path.startsWith("racers/") && decode(files.get(path)).id === "club:2");
  const omitted = rewrite(files,index,m => {m.files = m.files.filter(f => f.section !== "splits");});
  omitted.delete("splits.orr.json");
  for (const bad of [
    omitted,
    rewrite(files,header,h => {h.id = "unrelated";}),
    rewrite(files,header,h => {h.racer_ids.push(h.racer_ids[0]);}),
    rewrite(files,header,h => {h.racer_ids.pop();}),
    rewrite(files,header,h => {h.racer_ids[0] = "club:4";}),
    rewrite(files,header,h => {h.racers = [];}),
    rewrite(files,second,row => {row.entries = registry.racers[0].entries;}),
    rewrite(files,"merges.orr.json",rows => {rows[0].into = rows[0].from;}),
    rewrite(files,"splits.orr.json",rows => {rows[0].into = "club:absent";})
  ]) {
    const reader = await openRegistry(bad);
    await assert.rejects(reader.assemble(),/registry header|Repeated participant link|Circular merge|distinct known racers/);
  }
});

test("a failed load can retry and assembly limits simultaneous requests", async () => {
  const record = {orr:"0.6",kind:"racers",racers:Array.from({length:20},(_,i) => ({id:"club:"+i}))};
  const files = await splitRegistry(record);
  let attempt = 0, pending = 0, maximum = 0;
  const reader = await openRegistry(async path => {
    if (path.startsWith("racers/")) {
      if (++attempt === 1) throw Error("Unavailable");
      if (attempt === 2) return encode({id:"wrong:record"});
      maximum = Math.max(maximum,++pending);
      await new Promise(resolve => setImmediate(resolve));
      pending--;
    }
    return files.get(path);
  });
  await assert.rejects(reader.racer("club:0"),/Unavailable/);
  await assert.rejects(reader.racer("club:0"),/Changed registry part/);
  assert.deepEqual(await reader.racer("club:0"),record.racers[0]);
  assert.deepEqual(await reader.assemble(),record);
  assert.equal(attempt,22);
  assert.ok(maximum > 1 && maximum <= 8);
});
