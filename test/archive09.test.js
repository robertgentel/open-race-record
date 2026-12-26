"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const orr = require("open-race-record");
const tools = require("open-race-record/tools");

const source = {url:"https://example.org/results",file:"example.html"};
const race = {
  orr:"0.9", event:{id:"archive09"}, participants:[{id:"p1",callsign:"Pilot 1"}],
  classifications:[{id:"finish",kind:"finish",published:true,entries:[{participant:"p1",position:1}]}]
};
const codes = (report, key) => report[key].map(message => message.split(" ",1)[0]);

test("field size evidence accepts sourced starter and entrant statements with or without participant evidence", () => {
  for (const evidence of [
    {basis:"starters",source,value:"24 started"},
    {basis:"entrants",source,value:24}
  ]) {
    const doc = {...race,field_size:24,field_size_evidence:evidence};
    assert.equal(orr.validate(doc).valid,true);
    assert.deepEqual(orr.read(orr.write(doc)),doc);
  }
  const withAssessment = {...race,field_size:24,field_size_evidence:{basis:"entrants",source,value:24},
    evidence:{participants:{coverage:"partial",source:"entry list"}}};
  assert.equal(orr.validate(withAssessment).valid,true);
});

test("ORR-097 checks placed distinct participants, starter DNS handling and field size agreement", () => {
  const doc = {...race,field_size:2,field_size_evidence:{basis:"starters",source,value:2},
    participants:[...race.participants,{id:"p2",callsign:"Pilot 2"},{id:"u2",unnamed:true}],
    classifications:[{id:"finish",kind:"finish",published:true,entries:[
      {participant:"p1",position:1},{participant:"p1",position:1},
      {participant:"p2",status:"dns"},{participant:"u2",position:2}
    ]}]};
  assert.ok(codes(orr.inspect(doc),"errors").includes("ORR-097") === false);
  assert.ok(codes(orr.inspect({...doc,field_size:1}),"errors").includes("ORR-097"));
  assert.ok(codes(orr.inspect({...doc,field_size_evidence:{...doc.field_size_evidence,value:3}}),"errors").includes("ORR-097"));
  const noSize = {...doc};
  delete noSize.field_size;
  assert.ok(codes(orr.inspect(noSize),"errors").includes("ORR-097"));
});

test("unnamed participants have one positioned occurrence and no identifying details", () => {
  const unnamed = {id:"u2",unnamed:true};
  const doc = {...race,participants:[...race.participants,unnamed],
    classifications:[{id:"finish",kind:"finish",published:true,entries:[{participant:"p1",position:1},{participant:"u2",position:2}]}]};
  assert.equal(orr.validate(doc).valid,true);
  const duplicate = {...doc,classifications:[...doc.classifications,
    {id:"other",kind:"official",published:true,entries:[{participant:"u2",position:1}]}]};
  assert.ok(codes(orr.inspect(duplicate),"errors").includes("ORR-098"));
  const repeatedRow = {...doc,classifications:[{...doc.classifications[0],entries:[
    ...doc.classifications[0].entries,{participant:"u2",position:3}
  ]}]};
  assert.ok(codes(orr.inspect(repeatedRow),"errors").includes("ORR-098"));
  for (const invalid of [
    {...unnamed,callsign:"Hidden name"}, {...unnamed,name:"Hidden name"}, {...unnamed,ref:"directory:123"}
  ]) {
    assert.ok(codes(orr.inspect({...doc,participants:[race.participants[0],invalid]}),"errors").includes("ORR-098"));
  }
  const unplaced = {...doc,classifications:[{...doc.classifications[0],entries:[
    {participant:"p1",position:1},{participant:"u2"}
  ]}]};
  assert.ok(codes(orr.inspect(unplaced),"errors").includes("ORR-098"));
});

test("unnamed rows may recur through superseding tables in one revision chain", () => {
  const original = race.classifications[0];
  const doc = {...race,participants:[...race.participants,{id:"u2",unnamed:true}],classifications:[
    {...original,entries:[...original.entries,{participant:"u2",position:2}]},
    {id:"finish-corrected",kind:"finish",published:true,supersedes:"finish",
      entries:[...original.entries,{participant:"u2",position:2}]}
  ]};
  assert.equal(orr.validate(doc).valid,true);
});

test("entrant counts include DNS while starter counts omit DNS", () => {
  const doc = {...race,participants:[...race.participants,{id:"p2",callsign:"Pilot 2"}],field_size:1,
    classifications:[{id:"finish",kind:"finish",published:true,entries:[
      {participant:"p1",position:1},{participant:"p2",status:"dns"}
    ]}]};
  assert.equal(orr.validate({...doc,field_size_evidence:{basis:"starters",source,value:1}}).valid,true);
  assert.ok(codes(orr.inspect({...doc,field_size_evidence:{basis:"entrants",source,value:1}}),"errors").includes("ORR-097"));
});

test("invalid field size evidence and ratings for unnamed participants are rejected", () => {
  for (const evidence of [
    {basis:"finishers",source,value:1},
    {basis:"entrants",source:{url:"javascript:alert(1)"},value:1},
    {basis:"entrants",source:{url:"https://user:pass@example.org/results"},value:1}
  ]) {
    assert.equal(orr.validate({...race,field_size:1,field_size_evidence:evidence}).valid,false);
  }
  const doc = {...race,participants:[...race.participants,{id:"u2",unnamed:true}],
    classifications:[{id:"finish",kind:"finish",published:true,entries:[
      {participant:"p1",position:1},{participant:"u2",position:2}
    ]}],ratings:[{id:"rating",system:"example",entries:[{participant:"u2",values:{overall:{rank:1,of:1}}}]}]};
  assert.ok(codes(orr.inspect(doc),"errors").includes("ORR-098"));
});

test("0.8 rejects the 0.9 fields, and redacted copies drop private field size evidence", () => {
  const old = {...race,orr:"0.8",field_size:24,
    field_size_evidence:{basis:"entrants",source,value:24},
    participants:[...race.participants,{id:"u2",unnamed:true}],
    classifications:[{id:"finish",kind:"finish",published:true,entries:[{participant:"p1",position:1},{participant:"u2",position:2}]}]};
  assert.equal(orr.validate(old).valid,false);

  const privateEvidence = {...race,field_size:24,
    field_size_evidence:{basis:"entrants",source:{...source,visibility:"private"},value:24}};
  const copy = tools.redactedCopy(privateEvidence);
  assert.equal(copy.field_size_evidence,undefined);
  assert.equal(copy.field_size,undefined);

  const assessed = {...privateEvidence,evidence:{participants:{coverage:"partial",source:"entry list"}}};
  const assessedCopy = tools.redactedCopy(assessed);
  assert.equal(assessedCopy.field_size_evidence,undefined);
  assert.equal(assessedCopy.field_size,24);
  assert.deepEqual(assessedCopy.evidence,assessed.evidence);
});

test("an unnamed first place cannot receive a qualifying honour or promote second place", () => {
  const doc = {...race,participants:[...race.participants,{id:"slot",unnamed:true}],
    classifications:[{id:"qual",kind:"qualifying",published:true,
      entries:[{participant:"slot",position:1},{participant:"p1",position:2}]}]};
  const [qual] = orr.officialQualifying(doc);
  assert.deepEqual(qual.topQualifiers,[]);
  assert.deepEqual(qual.positions,[{participant:"p1",position:2}]);
});

test("marks alone count as results, but old contradictory counts stay readable", () => {
  const old = {...race,orr:"0.8",field_size:0,evidence:{participants:{coverage:"partial"}},
    classifications:[{id:"speed",kind:"speed",published:true,entries:[{participant:"p1",mark:3}]}]};
  assert.deepEqual(orr.read(orr.write(old)),old);
  assert.throws(() => orr.upgrade(old),/ORR-097/);
});

test("withholding a private starter citation cannot turn DNS into a starter", () => {
  const doc = {...race,participants:[...race.participants,{id:"b",name:"Finch"}],
    classifications:[{...race.classifications[0],entries:[{participant:"p1",position:1},{participant:"b",status:"dns"}]}],
    evidence:{participants:{coverage:"partial"}},field_size:1,
    field_size_evidence:{basis:"starters",source:{file:"start.txt",visibility:"private"},value:1}};
  const copy = tools.redactedCopy(doc);
  assert.equal(copy.field_size,1);
  assert.equal(copy.field_size_evidence,undefined);
});
