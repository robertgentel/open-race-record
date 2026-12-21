"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {applyChanges, createChanges, replayHistory, validate, read, write} = require("open-race-record/data");
const original = require("../examples/ridge-original.orr.json");
const corrected = require("../examples/ridge-result.orr.json");
const trail = require("../examples/ridge-trail.orr.json");
const edit = require("../examples/ridge.changes.orr.json");
const patch = (...operations) => ({...edit,operations});
const apply = (...operations) => applyChanges([original],patch(...operations));

test("an exchanged trail replays the original race, corrections, identity decisions and a new race", () => {
  const result = replayHistory(read(write(trail)));
  assert.deepEqual(result[0],corrected);
  assert.equal(result[1].merges[0].from,"club:alias");
  assert.equal(result[1].splits[0].into,"club:c");
  assert.equal(result[2].id,"relay");
  assert.deepEqual(trail.originals[0],original);
  for (const mutate of [
    h => delete h.changes[0].at,
    h => delete h.changes[1].by,
    h => h.changes.forEach(c => c.id = "repeated"),
    h => h.originals.push(h.originals[0]),
    h => h.changes[0].operations[0].before = "Elsewhere",
    h => h.originals.push(edit),
    h => h.head = "old",
    h => h.changes[0].operations = [{race:"ridge",op:"test",before:original}]
  ]) {
    const history = structuredClone(trail);
    mutate(history);
    assert.equal(validate(history).valid,false);
    assert.throws(() => replayHistory(history));
  }
});

test("a generated result edit checks the affected identity even after a clean ID-preserving rename", () => {
  const after = structuredClone(original);
  after.classifications[0] = corrected.classifications[0];
  const change = createChanges([original],[after],{reason:"Finish sheet"});
  const changed = structuredClone(original);
  changed.participants[0].callsign = "Merlin";
  assert.equal(applyChanges([changed],change).conflicts[0].code,"stale");
  changed.participants = [];
  assert.equal(applyChanges([changed],change).ok,false);
  assert.deepEqual(applyChanges([original],change).records,[after]);
});

test("split needs an affirmative link to its source", () => {
  const [race,registry] = structuredClone(trail.originals);
  delete race.participants[0].ref;
  const result = applyChanges([race,registry],patch(trail.changes[1].operations[1]));
  assert.equal(result.conflicts[0].code,"identity");
});

test("numbered lap reassignment retains raw evidence, and a missing anchor aborts both edits", () => {
  const prefix = ["sessions",{id:"final"},"heats",{id:"main"},"entries"];
  const path = participant => [...prefix,{participant},"laps"];
  const lap = original.sessions[0].heats[0].entries[0].laps[0];
  const take = {race:"ridge",op:"remove",path:[...path("a"),{lap:1}],before:lap};
  const give = {race:"ridge",op:"add",path:[...path("b"),{lap:3}],value:{...lap,lap:3}};
  const moved = apply(take,give);
  assert.equal(moved.ok,true);
  assert.deepEqual(moved.records[0].sessions[0].heats[0].entries[1].laps[2],give.value);
  assert.deepEqual(applyChanges(moved.records,moved.inverse).records,[original]);
  assert.equal(apply(take,{...give,insert_before:{lap:9}}).conflicts[0].code,"missing");
  assert.equal(apply(take,{...give,value:{lap:5,time:4}}).ok,false);
});

test("guard unnumbered lap sequences as a whole, including repeated values", () => {
  const race = structuredClone(original);
  const entry = doc => doc.sessions[0].heats[0].entries[0];
  entry(race).laps = [12,12,13];
  const after = structuredClone(race);
  entry(after).laps.splice(1,1,11.32);
  const change = createChanges([race],[after],{reason:"Timer"});
  assert.deepEqual(applyChanges([race],change).records,[after]);
  entry(race).laps.unshift(12);
  assert.equal(applyChanges([race],change).conflicts[0].code,"stale");
});

test("edits cannot walk prototypes and distinguish missing from null", () => {
  const race = {...original,"x-device":{tick:null}};
  const set = {race:"ridge",op:"replace",path:["x-device","tick"],before:null,value:0};
  assert.equal(applyChanges([race],patch(set)).ok,true);
  assert.equal(applyChanges([original],patch(set)).ok,false);
  assert.equal(applyChanges([race],patch({...set,path:["x-device","__proto__","value"]})).ok,false);
  const result = applyChanges([race],patch({race:"ridge",op:"add",path:["x-device","__proto__"],value:{safe:true}}));
  assert.equal(result.ok,true);
  assert.equal(({}).safe,undefined);
  assert.equal(Object.hasOwn(result.records[0]["x-device"],"__proto__"),true);
  assert.deepEqual(applyChanges(result.records,result.inverse).records,[race]);
});

test("adding a missing event member can be reversed on a partial set", () => {
  const event = {orr:"0.11",kind:"event",id:"program",name:"Program",members:[{kind:"race",id:"ridge"}]};
  const added = applyChanges([event],patch({race:"ridge",op:"add",value:original}));
  assert.deepEqual(applyChanges(added.records,added.inverse).records,[event]);
});

test("inverse refuses a later change to the same field while preserving independent edits", () => {
  const {records,inverse} = apply(edit.operations[0]);
  records[0].event.name = "Club Open";
  const result = applyChanges(records,inverse);
  assert.equal(result.records[0].event.name,"Club Open");
  records[0].participants[0].callsign = "Newer";
  assert.equal(applyChanges(records,inverse).conflicts[0].code,"stale");
});

test("a representation change is atomic even when the identity field moves", () => {
  const compact = {orr:"0.11",id:"r",results:[{name:"Bird",position:1}]};
  const expanded = read(write(compact));
  for (const [a,b] of [[compact,expanded],[expanded,compact]]) {
    const patch = createChanges([a],[b],{reason:"Switch representation"});
    const changed = applyChanges([a],patch);
    assert.deepEqual(changed.records,[b]);
    assert.deepEqual(applyChanges(changed.records,changed.inverse).records,[a]);
  }
});

test("reassigning the same document twice or introducing a cycle stops the group", () => {
  const member = id => ({kind:"event",id});
  const event = id => ({orr:"0.11",...member(id),name:id});
  const insert = (id,child) => ({record:member(id),op:"add",path:["members"],value:[member(child)]});
  const result = applyChanges([event("a"),event("b")],patch(insert("a","b"),insert("b","a")));
  assert.equal(result.ok,false);
  assert.match(result.conflicts[0].message,/cycle/i);
  assert.equal(applyChanges([original,original],edit).conflicts[0].code,"ambiguous");
});
