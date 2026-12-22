"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {zipSync,unzipSync}=require("fflate");
const orr=require("open-race-record");

const race={orr:"0.4",event:{id:"club"},participants:[{id:"a"},{id:"b"}],
  sessions:[{id:"q",kind:"qualifying",heats:[{id:"one",entries:[
    {participant:"a",laps:[18.42,36.84,18.75]},{participant:"b",laps:[20,20,20]}]}]}]};
const split=structuredClone(race);
split.sessions[0].heats[0].entries[0].laps.splice(1,1,18.31,18.53);
const meta=b=>({expectedHead:b.head,by:"Director",action:"split",reason:"Video review",at:"2026-12-14T12:00:00Z"});

test("a split stores one old lap, current record remains standalone, both versions round trip",async()=>{
  const original=await orr.startHistory(race);
  const edited=await orr.appendRevision(original,split,meta(original));
  assert.deepEqual(edited.history.revisions[0].changes,[{
    path:["sessions",0,"heats",0,"entries",0,"laps"],at:1,remove:2,restore:[36.84]
  }]);
  const bytes=await orr.writeHistory(edited);
  const files=unzipSync(bytes);
  assert.deepEqual(Object.keys(files).sort(),["collection.orr.json","history.orr.json","race.orr.json"]);
  for (const bytes of Object.values(files)) {
    const text = new TextDecoder().decode(bytes);
    assert.equal(text, JSON.stringify(JSON.parse(text), null, 2) + "\n");
  }
  assert.deepEqual(orr.read(files["race.orr.json"]),split);
  const restored=await orr.readHistory(bytes,{expectedHead:edited.head});
  assert.deepEqual(restored,edited);
  assert.deepEqual(await orr.atRevision(restored,original.head),race);
  assert.deepEqual(await orr.atRevision(restored),split);
  assert.deepEqual(original.record,race);
  assert.equal(original.history.revisions.length,0);
  await assert.rejects(orr.readHistory(bytes,{expectedHead:original.head}),/Unexpected/);
  files["race.orr.json"][0]^=1;
  await assert.rejects(orr.readHistory(zipSync(files)),/Changed file/);
});

test("undo is appended, preserves unrelated changes and blocks dependent edits",async()=>{
  const base=await orr.startHistory(race);
  const first=await orr.appendRevision(base,split,meta(base));
  const second=await orr.appendRevision(first,{...split,note:"Review"},meta(first));
  const undo=await orr.undoRevision(second,first.head,meta(second));
  assert.deepEqual(undo.record,{...race,note:"Review"});
  assert.deepEqual(await orr.atRevision(undo,first.head),split);
  assert.equal(undo.history.revisions.at(-1).undo,first.head);
  const changed=structuredClone(split);
  changed.sessions[0].heats[0].entries[0].laps[2]=19;
  const third=await orr.appendRevision(second,changed,meta(second));
  await assert.rejects(orr.undoRevision(third,first.head,meta(third)),/depend/);
  await assert.rejects(orr.appendRevision(third,race,meta(first)),/Stale/);
  third.history.revisions[0].reason="Edited later";
  await assert.rejects(orr.writeHistory(third),/mismatch/);
});

test("record IDs, content, attribution and ordering are checked",async()=>{
  const base=await orr.startHistory(race);
  const reordered=Object.fromEntries(Object.entries(race).reverse());
  assert.equal((await orr.startHistory(reordered)).head,base.head);
  await assert.rejects(orr.appendRevision(base,reordered,meta(base)),/Unchanged/);
  await assert.rejects(orr.appendRevision(base,{...race,event:{id:"other"}},meta(base)),/identity/);
  await assert.rejects(orr.appendRevision(base,split,{...meta(base),by:""}),/author/);
  await assert.rejects(orr.atRevision(base,"unknown"),/Unknown/);
  base.record.note="external mutation";
  await assert.rejects(orr.writeHistory(base),/changed/);
});

test("seasons can be versioned independently and null differs from absence",async()=>{
  const season={...require("../examples/example-league-2026.season.orr.json"),orr:"0.5"};
  const base=await orr.startHistory({...season,"x-original":null});
  const edit=await orr.appendRevision(base,{...season,"x-added":null},meta(base));
  const loaded=await orr.readHistory(await orr.writeHistory(edit));
  assert.deepEqual(await orr.atRevision(loaded,base.head),base.record);
  assert.deepEqual(loaded.record,edit.record);
});

test("viewer shows current classification before superseded result",()=>{
  const doc={...race,participants:[{id:"a",name:"Old winner"},{id:"b",name:"New winner"}],
    classifications:[{id:"first",kind:"finish",entries:[{participant:"a",position:1}]},
      {id:"second",kind:"finish",supersedes:"first",entries:[{participant:"b",position:1}]}]};
  const html=orr.renderHTML(doc);
  assert.ok(html.indexOf("New winner")<html.indexOf("Old winner"));
  assert.match(html,/Superseded result/);
});

test("season bundles attach history only to edited races and reuse the current race file",async()=>{
  const season={orr:"0.6",kind:"season",calendar:{id:"series",name:"Series"},season:{id:"cup"},rounds:[{id:"r1",event:"club",status:"run"}]};
  const base=await orr.startHistory(race);
  const {history,head}=await orr.appendRevision(base,split,meta(base));
  const histories=[{kind:"race",id:"club",history,head}];
  const races=[split,{...race,event:{id:"second"}}];
  const zip=await orr.writeSeason({season,races,histories});
  const files=unzipSync(zip);
  assert.deepEqual(Object.keys(files).sort(),["collection.orr.json","races/1.history.orr.json","races/1.orr.json","races/2.orr.json","season.orr.json"]);
  for (const bytes of Object.values(files)) {
    const text = new TextDecoder().decode(bytes);
    assert.equal(text, JSON.stringify(JSON.parse(text), null, 2) + "\n");
  }
  const loaded=await orr.readSeason(zip);
  assert.deepEqual(loaded.histories,histories);
  assert.deepEqual(await orr.atRevision({...loaded.histories[0],record:loaded.races[0]},base.head),race);
  await assert.rejects(orr.writeSeason({season,races:[race],histories}),/mismatch/);
  await assert.rejects(orr.writeSeason({season,races:[],histories}),/target/);
  const manifest=JSON.parse(new TextDecoder().decode(files["collection.orr.json"]));
  manifest.files.find(f=>f.kind==="history").for="races/2.orr.json";
  files["collection.orr.json"]=new TextEncoder().encode(JSON.stringify(manifest));
  await assert.rejects(orr.readSeason(zipSync(files)),/target/);
});

test("a calculation selects exact revisions and omits the private change log",async()=>{
  const season={...require("../examples/example-league-2026.season.orr.json"),orr:"0.5"};
  const base=await orr.startHistory(race);
  const {history,head}=await orr.appendRevision(base,split,meta(base));
  const source={season,races:[split],histories:[{kind:"race",id:"club",history,head}]};
  const pins=[{kind:"race",id:"club",revision:base.head}];
  const prior=await orr.selectRevisions(source,pins);
  assert.deepEqual(prior.revisions,pins);
  assert.deepEqual(prior.races,[race]);
  assert.equal(prior.content,await orr.fingerprint({season,races:[race]}));
  assert.ok(!JSON.stringify(prior).includes("Video review"));
  assert.notEqual((await orr.selectRevisions(source)).content,prior.content);
  await assert.rejects(orr.selectRevisions(source,[...pins,...pins]),/Repeated/);
  await assert.rejects(orr.selectRevisions(source,[{...pins[0],revision:"bad"}]),/Unknown/);
});

test("an undo without lap metadata still checks the owner at the original array index", async () => {
  const base = await orr.startHistory(race);
  const corrected = await orr.appendRevision(base, split, meta(base));
  const reassigned = structuredClone(split);
  const [a, b] = reassigned.sessions[0].heats[0].entries;
  [a.participant, b.participant] = [b.participant, a.participant];
  const current = await orr.appendRevision(corrected, reassigned, {
    ...meta(corrected), action: "correct", reason: "Transponders assigned to the wrong racers"
  });
  await assert.rejects(orr.undoRevision(current, corrected.head, meta(current)), /owner changed/);
  assert.deepEqual(current.record, reassigned);
});

test("history checks the original format and the individual parts of a season identity", async () => {
  const doc = {orr:"0.5", kind:"season", calendar:{id:"a/b",name:"Club"}, season:{id:"c"}, rounds:[]};
  const base = await orr.startHistory(doc);
  const other = {...doc, calendar:{...doc.calendar,id:"a"}, season:{id:"b/c"}};
  await assert.rejects(orr.appendRevision(base, other, meta(base)), /identity/);
  base.history.orr = "0.4";
  await assert.rejects(orr.writeHistory(base), /original record/);
});

test("a season archive has one current race file per event ID", async () => {
  const season = {orr:"0.6",kind:"season",calendar:{id:"series",name:"Series"},season:{id:"cup"},rounds:[{id:"r1",event:"club",status:"run"}]};
  await assert.rejects(orr.writeSeason({season, races:[race, split]}), /Repeated race ID/);
  const files = unzipSync(await orr.writeSeason({season, races:[race]}));
  const file = "collection.orr.json";
  const manifest = JSON.parse(new TextDecoder().decode(files[file]));
  const item = manifest.files.find(row => row.kind === "race");
  const path = "races/another.orr.json";
  files[path] = files[item.path];
  manifest.files.push({...item, path});
  files[file] = new TextEncoder().encode(JSON.stringify(manifest));
  await assert.rejects(orr.readSeason(zipSync(files)), /Repeated race ID/);
});

test("classification replacements follow IDs in any order and cannot form a cycle", () => {
  const row = {kind:"official", published:true, entries:[{participant:"a", position:1}]};
  const doc = {...race, classifications:[
    {...row, id:"new", supersedes:"old"}, {...row, id:"old"}
  ]};
  assert.equal(orr.validate(doc).valid, true);
  const old = doc.classifications[1];
  old.supersedes = "missing";
  assert.throws(() => orr.write(doc), /Missing superseded classification/);
  for (const id of ["old", "new"]) {
    old.supersedes = id;
    assert.throws(() => orr.write(doc), /Cyclic classification/);
  }
  const html = orr.renderHTML(doc);
  assert.match(html, /No current result/);
  assert.equal(html.match(/Superseded result/g).length, 2);
  delete old.supersedes;
  old.id = "new";
  assert.throws(() => orr.write(doc), /Duplicate classification/);
});
