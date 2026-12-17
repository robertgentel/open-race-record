"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const orr = require("open-race-record");
const data = require("open-race-record/data");

const place = (participant,position) => ({participant,position});
const race = (...classifications) => ({
  orr:"0.6", event:{id:"race"}, participants:[{id:"a"},{id:"b"},{id:"c"}], classifications
});
const qualifying = (id,overrides={}) => ({
  id, kind:"qualifying", published:true, entries:[place("a",1),place("b",2)], ...overrides
});
const result = (classification,overrides={}) => ({
  classification, class:null, field:null, status:"recorded",
  positions:[place("a",1),place("b",2)], topQualifiers:["a"], ...overrides
});
const empty = (id,status,extra={}) => result(id,{status,positions:[],topQualifiers:[],...extra});

test("both public APIs read the organizer's qualifying order from archived races", () => {
  for (const [file,order] of [
    ["f1-grand-prix",["p3","p1","p2","p5","p4","p6","p7","p8","p9","p10"]],
    ["fpv-team-relay",["t1","t2","t3","t4"]]
  ]) {
    const doc = structuredClone(require("../examples/"+file+".orr.json"));
    const before = structuredClone(doc);
    const expected = [result("qualifying",{
      positions:order.map((id,index)=>place(id,index+1)),topQualifiers:[order[0]]
    })];
    assert.deepEqual(orr.officialQualifying(doc),expected);
    assert.deepEqual(data.officialQualifying(doc),expected);
    assert.deepEqual(doc,before);
  }
});

test("never infer qualifying from sessions, start grids, speed, overall results or a computed order", () => {
  assert.deepEqual(orr.officialQualifying(require("../examples/rc-mains-bump-ups.orr.json")),[]);
  const doc = race(qualifying("derived",{published:false}),
    ...["speed","grid","finish","official","points"].map(kind=>qualifying(kind,{kind})));
  assert.deepEqual(orr.officialQualifying(doc),[]);
  const other = qualifying("published",{entries:[place("b",1),place("a",2)]});
  doc.classifications.push(other);
  assert.deepEqual(orr.officialQualifying(doc),[result("published",{positions:other.entries,topQualifiers:["b"]})]);
});

test("organization classifications do not award participant titles or create ambiguity", () => {
  const doc = race(qualifying("team",{scope:"team",entries:[{org:"team",position:1}]}),
    qualifying("solo",{scope:"participant"}));
  doc.organizations = [{id:"team",name:"Team"}];
  assert.deepEqual(orr.officialQualifying(doc),[result("solo")]);
});

test("only current tables count even when their superseding order is unpublished", () => {
  const doc = race(qualifying("corrected",{supersedes:"original",entries:[place("c",1)]}),qualifying("original"));
  assert.deepEqual(orr.officialQualifying(doc),[result("corrected",{positions:[place("c",1)],topQualifiers:["c"]})]);
  doc.classifications.push(qualifying("derived",{supersedes:"corrected",published:false}));
  assert.deepEqual(orr.officialQualifying(doc),[]);
});

test("an omitted sole class and an explicit class refer to the same contest", () => {
  const doc = race(qualifying("one"),qualifying("two",{class:"open"}),
    qualifying("three",{field:"evening"}));
  doc.classes = [{id:"open"}];
  assert.deepEqual(orr.officialQualifying(doc),[
    empty("one","ambiguous",{class:"open"}),empty("two","ambiguous",{class:"open"}),
    result("three",{class:"open",field:"evening"})
  ]);
});

test("separate classes and separate fields keep their own qualifiers", () => {
  const scopes = [{class:"open",field:"am"},{class:"open",field:"pm"},{class:"junior",field:"am"}];
  const doc = race(...scopes.map((scope,i)=>qualifying("q"+i,scope)));
  doc.classes = [{id:"open"},{id:"junior"}];
  assert.deepEqual(orr.officialQualifying(doc),scopes.map((scope,i)=>result("q"+i,scope)));
});

test("partial archives retain the printed places and shared first places in source order", () => {
  const doc = race(qualifying("q",{
    evidence:{results:{coverage:"partial",origin:"transcribed"}},
    entries:[{...place("c",1),status:"finished"},place("a",1),place("b",9)]
  }));
  assert.deepEqual(orr.officialQualifying(doc),[
    result("q",{positions:[place("c",1),place("a",1),place("b",9)],topQualifiers:["c","a"]})
  ]);
  doc.classifications[0].entries = [place("b",9)];
  assert.deepEqual(orr.officialQualifying(doc),[result("q",{positions:[place("b",9)],topQualifiers:[]})]);
});

test("no roll-down when the printed leader is ineligible or lacks a usable place", () => {
  for (const leader of [
    ...["dnf","dns","dq","nc"].map(status=>({...place("a",1),status})),
    ...["position","participant","status"].map(field=>({...place("a",1),withheld:[field]})),
    {participant:"a",mark:9.2,seed:1,as_published:{place:"1"}}
  ]) {
    const doc = race(qualifying("q",{entries:[leader,{...place("b",2),status:"finished"}]}));
    assert.deepEqual(orr.officialQualifying(doc),[result("q",{positions:[place("b",2)],topQualifiers:[]})]);
  }
});

test("a missing qualifying mark does not erase a position, but a mark alone confers no place", () => {
  const doc = race(qualifying("q",{entries:[{...place("a",1),withheld:["mark"]},place("b",2)]}));
  assert.deepEqual(orr.officialQualifying(doc),[result("q")]);
  doc.classifications[0].entries = [{participant:"a",mark:4.5},{participant:"b",mark:5}];
  assert.deepEqual(orr.officialQualifying(doc),[empty("q","unavailable")]);
});

test("missing or reconstructed tables cannot establish TQ, but missing timing is independent", () => {
  for (const claim of [
    {coverage:"lost"},{coverage:"missing"},{coverage:"not-applicable"},
    {coverage:"complete",origin:"reconstructed"}
  ]) {
    const doc = race(qualifying("q",{evidence:{results:claim}}));
    assert.deepEqual(orr.officialQualifying(doc),[empty("q","unavailable")]);
  }
  const doc = race(qualifying("q",{evidence:{results:{coverage:"unknown"},laps:{coverage:"lost"}}}));
  doc.evidence = {qualifying:{coverage:"partial"}};
  assert.deepEqual(orr.officialQualifying(doc),[result("q")]);
});

test("a repeated participant invalidates that table only", () => {
  const doc = race(qualifying("bad",{entries:[place("a",1),place("a",2)]}),
    qualifying("ok",{field:"evening"}));
  assert.deepEqual(orr.officialQualifying(doc),[
    empty("bad","invalid"),result("ok",{field:"evening"})
  ]);
});

test("organization rows and conflicting classes cannot supply a participant place", () => {
  const doc = race(qualifying("org",{class:"junior",entries:[{org:"club",position:1}]}),
    qualifying("crossed",{class:"open",entries:[{...place("a",1),class:"junior"}]}));
  doc.organizations = [{id:"club",name:"Club"}];
  doc.classes = [{id:"open"},{id:"junior"}];
  assert.deepEqual(orr.officialQualifying(doc),[
    empty("org","invalid",{class:"junior"}),empty("crossed","invalid",{class:"open"})
  ]);
});

test("invalid races and unrelated documents fail validation", () => {
  for (const doc of [
    race(qualifying("q",{entries:[place("unknown",1)]})),
    race(qualifying("q",{entries:[place("a","1")]})),
    race(qualifying("q",{supersedes:"absent"})),
    require("../examples/harbor.season.orr.json")
  ]) assert.throws(()=>orr.officialQualifying(doc));
});
