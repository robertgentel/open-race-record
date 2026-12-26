"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {join} = require("node:path");
const {readFileSync} = require("node:fs");
const {zipSync,unzipSync} = require("fflate");
const orr = require("open-race-record/data");
const {packCollection,verifyCollection,auditCollection,redactedCopy} = require("open-race-record/tools");
const folder = join(__dirname,"../examples/harbor-archive");
const race = require("../examples/harbor-archive/open.orr.json");
const board = require("../examples/harbor-archive/ratings.leaderboard.orr.json");
const evidence = ["evidence/finish.txt"];
const bytes = doc => Buffer.from(JSON.stringify(doc));
const copy = () => structuredClone(board);
const pack = docs => packCollection(new Map(docs.map((doc,i) => [i+".orr.json",bytes(doc)])),{id:"test"});

test("saved calculations require identified outputs, one input per identity and exact content", () => {
  for (const change of [
    doc => { doc.orr = "0.9"; },
    doc => { delete doc.id; },
    doc => { doc.calculation.engine = " "; },
    doc => { doc.calculation.calculated_at = "yesterday"; },
    doc => { doc.calculation.inputs[0].fingerprint = "abc"; },
    doc => { doc.calculation.inputs[0].revision = "123"; },
    doc => { doc.calculation.inputs = []; },
    doc => { Object.assign(doc.calculation.inputs[0],{kind:"leaderboard",id:doc.id}); },
    doc => { doc.calculation.inputs.push({...doc.calculation.inputs[0],fingerprint:"0".repeat(64)}); }
  ]) {
    const doc = copy();
    change(doc);
    assert.equal(orr.validate(doc).valid,false,String(change));
  }
  assert.deepEqual(orr.read(orr.write(board)),board);
});

test("evidence is explicit, inert, private by default, and bound to exact bytes", async () => {
  const zip = await packCollection(folder,{id:"harbor",evidence});
  const report = await auditCollection(zip);
  assert.deepEqual(report.issues,[]);
  assert.deepEqual(report.evidence,[{path:evidence[0],visibility:"private"}]);
  assert.equal(report.inputs[0].status,"current");
  const archive = unzipSync(zip);
  assert.deepEqual(Buffer.from(archive[evidence[0]]),readFileSync(join(folder,evidence[0])));
  assert.equal((await verifyCollection(zip)).records.size,2);
  archive[evidence[0]] = Buffer.from("changed");
  await assert.rejects(verifyCollection(zipSync(archive)),/Missing or changed/);
  await assert.rejects(packCollection(folder,{id:"harbor"}));
  await assert.rejects(packCollection(new Map([["random.bin",Buffer.from("unknown")]]),
    {id:"test",evidence:["random.bin"]}),/Invalid evidence/);
  assert.ok(!JSON.stringify(redactedCopy(race)).includes(evidence[0]));
  assert.equal(race.event.sources[0].file,evidence[0]);
  assert.match((await auditCollection(await pack([race]))).issues.join(),/missing local evidence/);
});

test("an earlier result resolves through verified history, including nested packages", async () => {
  const original = {orr:"0.9",event:{id:"harbor-open",name:"Open"},participants:[]};
  const start = await orr.startHistory(original);
  const edit = (prior,name) => orr.appendRevision(prior,{...original,event:{...original.event,name}},
    {expectedHead:prior.head,by:"Clerk",reason:"Correct the title",action:"edit",at:"2026-06-06T16:00:00Z"});
  const first = await edit(start,"Open Cup"), latest = await edit(first,"Harbor Cup");
  const files = new Map(Object.entries(unzipSync(await orr.writeHistory(latest))).map(([p,b])=>["race/"+p,b]));
  const pin = async (source,id) => {
    const doc = copy();
    doc.id = id;
    Object.assign(doc.calculation.inputs[0],{revision:source.head,fingerprint:await orr.fingerprint(source.record)});
    files.set(id+".orr.json",bytes(doc));
  };
  await pin(start,"base");
  await pin(first,"first");
  await pin(latest,"latest");
  const interpretation = {orr:"0.10",kind:"interpretation",by:"Clerk",date:"2026-06-06",
    about:{race:"harbor-open",revision:first.head,content:await orr.fingerprint(first.record)},
    orders:[{kind:"finish",method:"Posted podium",complete:false,entries:[]}]};
  files.set("reading.orr.json",bytes(interpretation));
  const inspect = async () => auditCollection(await packCollection(files,{id:"test"}));
  const report = await inspect();
  assert.deepEqual(report.issues,[]);
  assert.deepEqual(report.inputs.map(i=>i.status),["historical","historical","current","historical"]);
  await pin({...first,head:latest.head},"wrong-revision");
  assert.match((await inspect()).issues.join(),/unresolved input race:harbor-open/);
  const orphan = await auditCollection(await pack([board]));
  assert.equal(orphan.inputs[0].status,"missing");
  const changed = await auditCollection(await pack([board,latest.record]));
  assert.equal(changed.inputs[0].status,"unresolved");
});

test("compact input fingerprints cover the supplied record, even after moving files", async () => {
  const compact = {orr:"0.9",id:"one",results:[{name:"Wren",position:1}]};
  const doc = copy();
  doc.calculation.inputs = [{kind:"race",id:"one",fingerprint:await orr.fingerprint(compact)}];
  for (const path of ["first.json","moved/second.json"]) {
    const files = new Map([[path,bytes(compact)],["board.json",bytes(doc)]]);
    const report = await auditCollection(await packCollection(files,{id:"test"}));
    assert.deepEqual(report.issues,[]);
    assert.equal(report.inputs[0].status,"current");
  }
});

test("two independent championships can use the same published result and an archive can identify remote gaps", async () => {
  const season = id => ({orr:"0.10",kind:"season",calendar:{id,name:id},season:{id:"spring"},
    rounds:[{id:"r1",event:"one",status:"run",results:[{class:"open",classification:"finish"}]}]});
  const finish = {orr:"0.9",id:"one",published:true,results:[{name:"Wren",position:1}]};
  const catalogue = {orr:"0.10",kind:"catalogue",races:[{id:"other-id",record:{url:"https://example.org/race"},
    snapshot:await orr.catalogueSnapshot(finish)}]};
  const docs = [season("local"),season("national"),catalogue];
  const complete = await auditCollection(await pack([...docs,finish]));
  assert.deepEqual(complete.issues,[]);
  assert.equal(complete.inputs[0].status,"current");
  const incomplete = await auditCollection(await pack(docs));
  assert.equal(incomplete.inputs[0].status,"missing");
  assert.match(incomplete.issues.join(),/missing local race/);
});

test("audit checks a source digest independently from its intact manifest entry", async () => {
  const record = structuredClone(race);
  record.event.sources[0].sha256 = "0".repeat(64);
  const files = new Map([["stored.json",bytes(record)],[evidence[0],Buffer.from("different bytes")]]);
  const report = await auditCollection(await packCollection(files,{id:"source",evidence}));
  assert.match(report.issues.join(),/changed evidence/);
});
