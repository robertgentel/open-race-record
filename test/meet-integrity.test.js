"use strict";
const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const test = require("node:test");
const {splitMeet, openMeet, writeMeet, fingerprint} = require("open-race-record");
const example = require("../examples/drone-qualifying-double-elim.orr.json");

const options = {partition:"heat"};
const first = "sessions/1/heats/1.orr.json";
const header = "sessions/1.orr.json";
const index = "collection.orr.json";
const decode = bytes => JSON.parse(new TextDecoder().decode(bytes));
const encode = value => new TextEncoder().encode(JSON.stringify(value));

// Recompute the checksum to exercise structural checks independently of digest checks.
function rewrite(files, path, change) {
  const data = decode(files.get(path));
  change(data);
  const bytes = encode(data);
  files.set(path,bytes);
  if (path !== index) rewrite(files,index,manifest => {
    manifest.files.find(part => part.path === path).sha256 = createHash("sha256").update(bytes).digest("hex");
  });
  return files;
}

test("both layouts expose the same heat and race fingerprint", async () => {
  for (const partition of ["session","heat"]) {
    const reader = await openMeet(await writeMeet(example,{partition, chunkSize:3}));
    assert.deepEqual(await reader.heat("q","q-r1h1"),example.sessions[0].heats[0]);
    await assert.rejects(reader.heat("f","q-r1h1"),/Unknown meet heat/);
    assert.equal(await fingerprint(await reader.assemble()),await fingerprint(example));
  }
  await assert.rejects(splitMeet(example,{partition:"lap"}),/partition/);
});

test("reject invalid partitions, paths and duplicate heat IDs before loading any part", async () => {
  const original = await splitMeet(example,options);
  for (const change of [
    m => { delete m.partition; },
    m => { m.partition = "lap"; },
    (m,a) => { a.path = "sessions/1/heats/../1.orr.json"; },
    (m,a) => { a.session = ["q"]; },
    (m,a) => { a.heat = ""; },
    (m,a,b) => { b.heat = a.heat; },
    (m,a,b) => { b.path = a.path; },
    (m,a,b) => { b.path = "sessions/1/heats/5.orr.json"; },
    (m,a,b) => { b.session = "other"; }
  ]) {
    const files = rewrite(new Map(original),index,m => change(m,...m.files.filter(p=>p.section==="heats")));
    await assert.rejects(openMeet(path => {
      assert.equal(path,index);
      return files.get(path);
    }),/meet (partition|heat|path)/);
  }
});

test("missing or altered heat data fails on access, without touching unrelated heats", async () => {
  const original = await splitMeet(example,options);
  const missing = new Map(original);
  missing.delete(first);
  await assert.rejects(openMeet(missing.set("unlisted",encode([]))),/Missing meet part/);
  for (const files of [
    new Map(original).set(first,encode({})),
    rewrite(new Map(original),first,h => { h.id = "another"; }),
    rewrite(new Map(original),first,h => { delete h.entries; })
  ]) {
    const reader = await openMeet(files);
    assert.equal((await reader.heat("q","q-r1h2")).id,"q-r1h2");
    await assert.rejects(reader.heat("q","q-r1h1"),/Changed meet part|Invalid meet heat/);
    await assert.rejects(reader.assemble(),/Changed meet part|Invalid meet heat/);
  }
});

test("assembly rejects mixed forms, mismatched heat membership and orphaned heats", async () => {
  const original = await splitMeet(example,options);
  for (const change of [
    s => { s.heats = []; },
    s => { s.heat_ids = null; },
    s => { s.heat_ids.reverse(); },
    s => { s.heat_ids.pop(); },
    s => { delete s.heat_ids; },
    s => { delete s.heat_ids; s.id = "no-longer-q"; }
  ]) {
    const files = rewrite(new Map(original),header,rows => change(rows[0]));
    await assert.rejects((await openMeet(files)).assemble(),/meet heat/);
  }
  const moved = rewrite(new Map(original),header,rows => rows.unshift({id:"before",kind:"practice"}));
  await assert.rejects((await openMeet(moved)).assemble(),/Wrong session/);
  const broken = rewrite(new Map(original),first,h => { h.entries[0].participant = "absent"; });
  await assert.rejects((await openMeet(broken)).assemble(),/absent/);
});
