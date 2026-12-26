"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync, mkdtempSync, rmSync, writeFileSync} = require("node:fs");
const {join} = require("node:path");
const {tmpdir} = require("node:os");
const {execFileSync} = require("node:child_process");
const {runInNewContext} = require("node:vm");
const {unzipSync, zipSync} = require("fflate");
const orr = require("open-race-record");
const tools = require("open-race-record/tools");
const {eventRaces, validate} = orr;
const path = join(__dirname, "../examples/harbor-festival");
const records = require("../conformance/inputs/event-program.json");
const [event, cup, sprint, relay, final, unrelated] = records;
const ref = (id, kind="race") => ({kind, id});
const bytes = doc => Buffer.from(JSON.stringify(doc));
const collect = docs => tools.packCollection(new Map(docs.map((doc,i) => [i+".orr.json", bytes(doc)])), {id:"demo"});
const ids = docs => eventRaces("festival", docs).map(r => r.event.id);
const viewer = runInNewContext(readFileSync("viewer/orr-history.js","utf8")+"\nORRHistory",
  {TextEncoder,TextDecoder,crypto,structuredClone,Uint8Array,ArrayBuffer});

test("an announcement needs no races, date or guessed results", () => {
  const doc = {kind:"event",orr:"0.10",id:"festival",name:"Summer Cup"};
  assert.deepEqual(ids([doc]), []);
  assert.deepEqual(ids([{...doc, members:[]}]), []);
  assert.deepEqual(orr.read(orr.write(doc)),doc);
  for (const patch of [{orr:"0.9"}, {name:" "}, {id:""}, {members:[ref("s","season")]},
    {members:[{id:"missing-kind"}]}, {date_end:"2026-03-22"}, {date:"2026-02-30"},
    {timezone:"Nowhere/Ocean"}, {classifications:[]}, {registration:[]}, {members:[ref("festival","event")]}]) {
    assert.equal(validate({...doc,...patch}).valid,false,JSON.stringify(patch));
  }
  const ruling = {id:"delay",scope:{whole:true},by:"Director",decision:"Delay",reason:"Weather"};
  const issued = {...doc, timezone:"America/Costa_Rica",rulings:[ruling],sources:[{file:"notes",visibility:"private"}]};
  assert.deepEqual(tools.redactedCopy(issued).sources,[]);
  assert.equal(validate({...doc,rulings:[{...ruling,scope:{session:"qualifying"}}]}).valid,false);
});

test("membership is explicit, typed, stable across file moves and independent of scoring", async () => {
  const original = structuredClone(records);
  const order = ["sprint","final","relay"];
  assert.deepEqual(ids([...records].reverse()),order);
  assert.deepEqual(ids([{...event, members:[ref("festival")]},{...final,event:{id:"festival"}}]),["festival"]);
  assert.deepEqual(eventRaces("cup",records),[sprint,final]);
  assert.deepEqual(records,original);
  const archived = unzipSync(await tools.packCollection(path,{id:"archive"}));
  const {manifest,records:checked} = await tools.verifyCollection(zipSync(archived));
  assert.equal(manifest.orr,"0.10");
  assert.deepEqual(ids(checked.values()),order);
  assert.deepEqual(checked.get("sprint.orr.json"),sprint);
  assert.deepEqual(checked.get("final.orr.json"),final);
  assert.deepEqual(checked.get("relay.orr.json"),relay);
  assert.deepEqual(checked.get("cup.event.orr.json"),cup);
  assert.deepEqual(checked.get("festival.event.orr.json"),event);
  const files = new Map(Object.entries(archived));
  files.delete("collection.orr.json");
  files.set("new/sprint.orr.json",files.get("sprint.orr.json"));
  files.delete("sprint.orr.json");
  files.set("festival.event.orr.json",bytes({...event,name:"Harbor Weekend"}));
  files.set("final.orr.json",bytes({...final,event:{...final.event,name:"Corrected final"}}));
  files.set("other.orr.json",bytes(unrelated));
  const moved = await tools.packCollection(files,{id:"archive"});
  assert.deepEqual(ids((await tools.verifyCollection(moved)).records.values()),order);
  assert.deepEqual(unzipSync(moved)["new/sprint.orr.json"],archived["sprint.orr.json"]);
  assert.deepEqual(unzipSync(moved)["relay.orr.json"],archived["relay.orr.json"]);
});

test("collections detect cycles, missing targets and two routes to one race", async () => {
  const under = (id,...members) => ({...event,id,members});
  const a = under("a",ref("b","event")), b = under("b",ref("a","event"));
  for (const [docs,code] of [
    [[a,b],101], [[...records,a,b],101], [[under("root",ref("a","event")),a,b],101],
    [[under("root",ref("final"),{...ref("final"),name:"Another label"}),final],102],
    [[under("root",ref("x","event"),ref("y","event")),under("x",ref("final")),under("y",ref("final")),final],102],
    [[event,...records],103], [[...records,final],103], [[event,relay],103],
    [[under("x",ref("final","event")),final],103]
  ]) await assert.rejects(collect(docs),new RegExp("ORR-"+code));
  assert.throws(()=>eventRaces("absent",records),/ORR-103/);
  assert.doesNotThrow(()=>eventRaces("cup",[...records,under("extra",ref("final"))]));
});

test("iterative traversal handles a deep program without a recursion limit", () => {
  const docs = Array.from({length:5000},(_,i)=>({...event,id:String(i),members:i ? [ref(String(i-1),"event")] : [ref("final")]}));
  assert.deepEqual(eventRaces("4999",[...docs,final]),[final]);
});

test("offline ZIP preview checks hashes, identities and links before rendering", async () => {
  const zip = await collect(records);
  const result = await viewer.openArchive(zip);
  assert.deepEqual([...result.roots],["festival"]);
  assert.equal(result.records.size,records.length);
  const files = unzipSync(zip);
  const manifest = JSON.parse(new TextDecoder().decode(files["collection.orr.json"]));
  manifest.files[0].id="incorrect";
  await assert.rejects(viewer.openArchive(zipSync({...files,"collection.orr.json":bytes(manifest)})),/Invalid event collection/);
  files["0.orr.json"] = bytes({...event,name:"Rewritten"});
  await assert.rejects(viewer.openArchive(zipSync(files)),/changed file/);
  await assert.rejects(tools.verifyCollection(zipSync(files)),/changed file/);
});

test("offline event preview verifies evidence bytes and never parses them as racing records", async () => {
  const path = "evidence/board.txt";
  const files = new Map([["program.json",bytes({...event, orr:"0.11"})], [path,Buffer.from("finish sheet")]]);
  for (const [i,doc] of records.slice(1).entries()) files.set(i+".json",bytes(doc));
  const zip = await tools.packCollection(files,{id:"cup",evidence:[path]});
  assert.equal((await tools.verifyCollection(zip)).manifest.orr,"0.11");
  const preview = await viewer.openArchive(zip);
  assert.equal(preview.records.size,records.length);
  assert.equal(preview.records.has(path),false);
  const altered = {...unzipSync(zip),[path]:Buffer.from("edited")};
  await assert.rejects(viewer.openArchive(zipSync(altered)),/changed file/);
});

test("CLI lists race IDs in program order, loose file checks catch cycles without fetching children", async t => {
  const dir = mkdtempSync(join(tmpdir(),"orr-event-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const zip = join(dir,"event.zip");
  writeFileSync(zip, await collect(records));
  assert.deepEqual(JSON.parse(execFileSync(process.execPath,["tools/orr.js","event","races","festival",zip])),ids(records));
  const file = join(dir,"one.event.orr.json");
  writeFileSync(file,bytes(event));
  assert.equal((await tools.checkFiles([file]))[0].valid,true);
  const other = join(dir,"two.event.orr.json");
  writeFileSync(other,bytes({...cup,members:[ref("festival","event")]}));
  assert.match((await tools.checkFiles([file,other])).flatMap(row=>row.errors).join(),/ORR-101/);
  writeFileSync(file,bytes(final));
  assert.equal((await tools.checkFiles([file]))[0].valid,false);
});

test("a new parent wraps an unchanged collection and looks up compact IDs", async () => {
  const compact = {orr:"0.9", id:"one", results:[{position:1,name:"Oak"}]};
  const original = unzipSync(await collect([compact]));
  const oldManifest = JSON.parse(new TextDecoder().decode(original["collection.orr.json"]));
  assert.equal(oldManifest.orr,"0.9");
  const members = new Map(Object.entries(original).map(([path,data])=>["original/"+path,data]));
  members.set("root.event.orr.json", bytes({...event,members:[ref("one")]}));
  const zip = await tools.packCollection(members,{id:"combined"});
  const checked = await tools.verifyCollection(zip);
  assert.equal(checked.manifest.orr,"0.10");
  assert.deepEqual(ids(checked.records.values()),["one"]);
  const unpacked = unzipSync(zip);
  for (const [path,data] of Object.entries(original)) assert.deepEqual(unpacked["original/"+path],data);
  unpacked["collection.orr.json"] = bytes({...checked.manifest,orr:"0.9"});
  await assert.rejects(tools.verifyCollection(zipSync(unpacked)),/predates/);
  await assert.rejects(collect([event,{...compact,id:undefined}]),/compact race ID/);
});

test("event history travels independently of the program's race files", async () => {
  const archive = await orr.writeHistory(await orr.startHistory(event));
  assert.deepEqual((await tools.verifyCollection(archive)).records.get("event.orr.json"),event);
  assert.deepEqual((await orr.readHistory(archive)).record,event);
});
