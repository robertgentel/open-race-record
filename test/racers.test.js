"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const orr = require("..");
const registry = require("../examples/valley.racers.orr.json");

test("identity decisions have explicit targets, unambiguous links and terminating redirects", () => {
  const [one,two] = registry.racers;
  const merge = registry.merges[0], split = registry.splits[0];
  for (const patch of [
    {racers:[one,one]}, {racers:[one,{...two,entries:one.entries}]},
    {merges:[merge,merge]}, {merges:[{...merge,into:"unknown:1"}]},
    {merges:[merge,{...merge,from:merge.into,into:merge.from}]},
    {splits:[split,split]}, {splits:[{...split,entries:[]}]},
    {splits:[{...split,entries:two.entries}]}, {merges:[{...merge,reason:""}]},
    {racers:[{...one,names:[{name:"A",from:"2026-01-01",to:"2025-01-01"}]},two]}
  ]) assert.throws(()=>orr.write({...registry,...patch}));
  const chain = Array.from({length:2000},(_,i)=>({...merge,from:"x:"+i,into:i?"x:"+(i-1):one.id}));
  orr.write({...registry,merges:chain});
});

test("registry history replays and undoes a merge without changing race files", async () => {
  const old = {...registry,orr:"0.10"};
  const start = await orr.startHistory({...old,merges:[]});
  const meta = {by:"Registrar",reason:"Account confirmed",action:"merge",at:"2026-01-02T00:00:00Z",expectedHead:start.head};
  const next = await orr.appendRevision(start,old,meta);
  const restored = await orr.readHistory(await orr.writeHistory(next));
  assert.deepEqual(await orr.atRevision(restored,start.head),start.record);
  assert.deepEqual((await orr.undoRevision(restored,next.head,{...meta,expectedHead:next.head})).record,start.record);
  await assert.rejects(orr.appendRevision(start,{...old,id:"other"},meta),/identity/);
  await assert.rejects(orr.startHistory({...old,id:undefined}),/identity/);
  assert.doesNotMatch(orr.renderHTML(old),/club:1|timing:7/);
});
