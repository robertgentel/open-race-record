"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const orr = require("open-race-record/data");
const simple = require("../examples/club-sprint.orr.json");
const meet = {...require("../examples/drone-qualifying-double-elim.orr.json"), orr:"0.6"};
const encode = x => new TextEncoder().encode(JSON.stringify(x));
const manifest = files => JSON.parse(new TextDecoder().decode(files.get("collection.orr.json")));

test("compact finish preserves source order, ties, status and duplicate display names", async () => {
  const doc = {...simple, results:[{position:1, name:"A"},{position:1,name:"A"},{status:"dns",ref:"club:3"}]};
  assert.deepEqual(JSON.parse(orr.write(doc)),doc);
  const full = orr.read(orr.write(doc));
  assert.deepEqual(full.classifications[0].entries.map(e=>e.position),[1,1,undefined]);
  assert.equal(new Set(full.participants.map(p=>p.id)).size,3);
  assert.deepEqual(orr.normalize(full), full);
  assert.equal(require("open-race-record/viewer").renderHTML(doc), require("open-race-record/viewer").renderHTML(full));
  for (const extra of [{sessions:[]},{results:[]},{results:[{name:"A"}]}, {date:"2026-02-30"},
    {results:[{name:"A",position:0}]},{results:[{ref:"s:a",position:1},{ref:"s:a",position:2}]}])
    assert.throws(()=>orr.write({...doc,...extra}));
});

test("a directory can read one part, reuse verified bytes and assemble exactly",async()=>{
  const files=await orr.splitMeet(meet,{chunkSize:2});
  const seen=[];
  const reader=await orr.openMeet(path=>{seen.push(path);return files.get(path);});
  const [first] = await reader.part("sessions/1.orr.json");
  assert.deepEqual(first,meet.sessions[0]);
  first.id="changed";
  reader.manifest.files.length=0;
  assert.deepEqual(seen,["collection.orr.json","sessions/1.orr.json"]);
  assert.deepEqual(await reader.assemble(),meet);
  assert.equal(seen.length,files.size);
  await assert.rejects(reader.part("../unknown"),/Unknown/);
});

test("invalid paths, tampering, broken links and unlisted files stop assembly",async()=>{
  const files=await orr.splitMeet(meet);
  const meta=manifest(files);
  meta.files[1].path="../members";
  await assert.rejects(orr.openMeet(new Map(files).set("collection.orr.json",encode(meta))),/path/);
  await assert.rejects(orr.openMeet(new Map(files).set("extra",encode({}))),/Unlisted/);
  const reader=await orr.openMeet(new Map(files).set("participants/1.orr.json",encode([])));
  await assert.rejects(reader.assemble(),/Changed/);
  const broken=structuredClone(meet);
  broken.participants.length=0;
  await assert.rejects(orr.writeMeet(broken));
});

test("meet ZIP is repeatable, with identical SDK and offline viewer assembly",async()=>{
  const bytes=await orr.writeMeet(meet);
  assert.deepEqual(bytes,await orr.writeMeet(meet));
  assert.deepEqual(await (await orr.openMeet(bytes)).assemble(),meet);
  const viewer=vm.runInNewContext(fs.readFileSync("viewer/orr-history.js","utf8")+"\nORRHistory",
    {TextEncoder,TextDecoder,crypto,structuredClone,Uint8Array,ArrayBuffer});
  assert.deepEqual(JSON.parse(JSON.stringify((await viewer.openArchive(bytes)).meet)),meet);
});

test("contest IDs and partial evidence survive reversible revisions",async()=>{
  const race=orr.normalize({...simple,id:"dock",orr:"0.7"});
  const table=race.classifications[0];
  table.field="morning";
  table.evidence={results:{coverage:"partial"}};
  const base=await orr.startHistory(race);
  const changed=structuredClone(race);
  changed.classifications[0].field="afternoon";
  const next=await orr.appendRevision(base,changed,{expectedHead:base.head,by:"director",
    at:"2026-12-14T13:00:00Z",action:"correct",reason:"Matched the printed round"});
  const restored=await orr.readHistory(await orr.writeHistory(next));
  assert.deepEqual(await orr.atRevision(restored,base.head),race);
  assert.deepEqual(await orr.atRevision(restored),changed);
  assert.equal(orr.validate({...race,orr:"0.5"}).valid,false);
});

test("a verified part cannot change an overflowing extension value to null",async()=>{
  const files=await orr.splitMeet({...meet,"x-quantity":123});
  const meta=manifest(files);
  const path="event.orr.json";
  const text=new TextDecoder().decode(files.get(path));
  const changed=new TextEncoder().encode(text.replace('"x-quantity": 123','"x-quantity": 1e400'));
  meta.files.find(f=>f.path===path).sha256=require("node:crypto").createHash("sha256").update(changed).digest("hex");
  files.set(path,changed);
  files.set("collection.orr.json",encode(meta));
  const reader=await orr.openMeet(files);
  await assert.rejects(reader.part(path),/finite numbers/);
  await assert.rejects(reader.assemble(),/finite numbers/);
});
