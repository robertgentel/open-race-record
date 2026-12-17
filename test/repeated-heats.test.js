"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const orr = require("open-race-record");
const edition = require("../examples/rules/repeated-heats.rules.orr.json");
const {profile,parameters} = edition;
const fixed = {count:3,best:2,rank:["position-sum","wins","last"]};
const target = {until:{wins:2},max_heats:3,rank:["wins","last"]};
const race = session => ({
  orr:"0.6",event:{id:"marsh"},participants:[{id:"a"},{id:"b"}],
  sessions:[{id:"f",kind:"final",...session}]
});
const inline = (settings,extra) => race({rules:{repeat:{profile,...settings}},...extra});
const rules = settings => ({
  ...edition,parameters:settings,tests:[{
    name:"One leg so far",input:{legs:[{id:"one",order:["a","b"]}]},
    expected:{status:"pending",counted:["one"],uncounted:[],standings:[]}
  }]
});
const valid = doc => assert.deepEqual(orr.validate(doc),{valid:true,errors:[]});
const invalid = doc => assert.equal(orr.validate(doc).valid,false,JSON.stringify(doc));

test("the same repeated heat settings work inline and in a rules edition", () => {
  assert.deepEqual(orr.read(orr.write(edition)),edition);
  for (const settings of [fixed,target,{count:2,rank:["wins"]},{until:{wins:3},rank:["last"]},
    {...target,opening_win:false}]) {
    valid(rules(settings));
    valid(inline(settings));
  }
  for (const settings of [
    {},{rank:["wins"]},{count:2},{count:1,until:{wins:1},rank:["last"]},
    {...fixed,count:0},{...fixed,count:2.5},{...fixed,count:2**53},{...fixed,best:4},
    {...fixed,best:0},{...fixed,rank:["wins"]},{...fixed,max_heats:3},
    {...fixed,opening_win:false},{...fixed,opening_win:true},{count:1,rank:["wins"],opening_win:true},
    {...target,best:1},{...target,max_heats:1},{...target,max_heats:2.5},{...target,until:{wins:0}},
    {...target,until:{wins:2,other:true}},{...target,opening_win:"yes"},{...target,same_racers:true},
    {...target,rank:[]},{...target,rank:["wins","wins"]},{...target,rank:["last","fastest"]}
  ]) {
    invalid(rules(settings));
    invalid(inline(settings));
  }
  invalid(rules({profile,...fixed}));
  invalid(inline({...parameters,until:{wins:1}}));
  invalid({...edition,parameters:{...parameters,until:{wins:1}}});
});

test("only an explicit profile selects the standardized session settings", () => {
  const informal = {count:3,score:{points:[5,3,1]},rank:["best result"]};
  for (const repeat of [informal,{...informal,profile:"x-local-v1"}]) {
    valid(race({kind:"qualifying",rules:{repeat}}));
    valid({...race({}),rules:{repeat}});
  }
  for (const kind of ["final","main","bracket-round"]) valid(inline(fixed,{kind}));
  invalid(inline(fixed,{kind:"qualifying"}));
  const rules = {repeat:{profile,...fixed}};
  invalid({...race({}),rules});
  invalid({...race({}),classes:[{id:"open",rules}]});
  invalid({...race({}),brackets:[{id:"b",sessions:["f"],rules}]});
});

test("opening eligibility may be unknown, explicitly absent or attributed to a participant", () => {
  const eligible = {participant:"a",reason:"Won every qualifying heat"};
  valid(inline(parameters));
  for (const opening_eligibility of [null,eligible]) {
    valid(inline(parameters,{opening_eligibility}));
    invalid(inline(target,{opening_eligibility}));
    invalid(inline({...target,opening_win:false},{opening_eligibility}));
    invalid(race({opening_eligibility}));
  }
  for (const opening_eligibility of [
    "a",{participant:"a"},{...eligible,reason:" "},{...eligible,participant:"absent"},{...eligible,extra:1}
  ]) invalid(inline(parameters,{opening_eligibility}));
});

test("repeated heat pins govern finals and finish orders without a second inline definition", async () => {
  const rule_ref = await orr.ruleReference(edition);
  const records = ["main","bracket-round","final"].map(kind => race({kind,rule_ref}));
  records.push({orr:"0.6",kind:"interpretation",by:"Steward",date:"2026-01-01",about:{race:"marsh"},
    orders:[{kind:"finish",complete:false,entries:[],method:"Marsh final",rule_ref}]});
  assert.equal((await orr.resolveRules(records,[edition])).length,4);
  await assert.rejects(orr.resolveRules([race({kind:"qualifying",rule_ref})],[edition]),/Wrong rule profile/);
  invalid(inline(parameters,{rule_ref}));
});

test("worked examples preserve the field and identify every heat in order", () => {
  for (const change of [
    t => { delete t.input.eligible; },
    t => { t.input.eligible.participant = "other"; },
    t => { t.input.legs[1].id = "h1"; },
    t => { t.input.legs[1].order[0] = "other"; },
    t => { t.input.legs[1].order.pop(); },
    t => { t.expected.uncounted = []; },
    t => { t.expected.counted = ["h2"]; t.expected.uncounted = ["h1"]; },
    t => { t.expected.standings.pop(); },
    t => { t.expected.standings[1].participant = "a"; },
    t => { t.expected.standings[1].position = 3; },
    t => { t.expected.standings[1].points = 2; },
    t => { t.expected.status = "pending"; }
  ]) {
    const doc = structuredClone(edition);
    change(doc.tests[0]);
    invalid(doc);
  }
  const doc = rules(target);
  doc.tests[0].input.eligible = null;
  invalid(doc);
  for (const input of [
    {legs:[]},{legs:[{id:"one",order:["a"]}]},{legs:[{id:"one",order:["a","a"]}]},
    {legs:[{id:"one",order:["a","b"],void:true}]},{legs:[{id:"two",order:["a","b b"]}]}
  ]) assert.equal(orr.validateRuleInput(profile,input).valid,false);
});

test("a session uses local participant IDs even when the profile requires compact tokens", () => {
  const decision = {participant:"entry A",reason:"Top qualifier"};
  const doc = inline(parameters,{opening_eligibility:decision});
  doc.participants[0].id = decision.participant;
  valid(doc);
  const input = {legs:[{id:"h",order:["entry A","b"]}],eligible:decision};
  assert.equal(orr.validateRuleInput(profile,input).valid,false);
});
