"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const o=require("open-race-record");
const viewer=require("../viewer/orr-view.js");
const dir=__dirname+"/../examples/rules/";
const load=name=>o.read(fs.readFileSync(dir+name+".rules.orr.json"));
const plan=()=>o.read(fs.readFileSync(dir+"valley.season.orr.json"));
const invalid=doc=>assert.equal(o.validate(doc).valid,false);

test("one typed fixture per competition profile, including normalized inputs",()=>{
  const profiles=new Set();
  for(const name of fs.readdirSync(dir).filter(n=>n.endsWith(".rules.orr.json"))){
    const doc=o.read(fs.readFileSync(dir+name));
    assert.match(viewer.renderHTML(doc),/Worked examples/);
    profiles.add(doc.profile);
    for(const {input} of doc.tests) {
      assert.equal(o.validateRuleInput(doc.profile,input).valid,true);
      assert.equal(o.validateRuleInput(doc.profile,{...input,privateOverride:true}).valid,false);
    }
    doc.parameters.unknown=true;
    invalid(doc);
  }
  assert.deepEqual(profiles,new Set(require("../schema/competition.schema.json").properties.profile.enum));
  assert.equal(o.validateRuleInput("x-other-v1",{}).valid,false);
});
test("stage pins survive a bundle and resolve on races and seasons",async()=>{
  const season=plan(), rules=[load("attendance-points"),load("invitation")];
  const stages=season["stages"];
  const race={orr:"0.5",event:{id:"cup"},participants:[],"stages":stages};
  const bytes=await o.writeSeason({season,races:[],rules});
  const read=await o.readSeason(bytes);
  const links=await o.resolveRules([read.season,race],read.rules);
  assert.deepEqual(links.map(e=>[e.record,e.path]),[[0,"stages/0"],[0,"stages/1"],[1,"stages/0"],[1,"stages/1"]]);
  await assert.rejects(o.writeSeason({season,races:[],rules:rules.slice(1)}),/Missing rules/);
  await assert.rejects(o.resolveRules([season],[rules[0],{...rules[1],name:"Changed"}]),/Changed rules/);
  await assert.rejects(o.resolveRules([{...season,"rule_ref":stages[1]["rule_ref"]}],rules),/Wrong rule/);
  stages[0].note="<script>bad()</script>";
  for(const d of [season,race]) {
    const html=viewer.renderHTML(d);
    assert.match(html,/Uses points/);
    assert.doesNotMatch(html,/<script>/);
  }
  invalid({...season,"stages":[...stages].reverse()});
  invalid({...race,"stages":[stages[0],stages[0]]});
  stages[1].uses=["invitations"];
  invalid(season);
  delete stages[0]["rule_ref"];
  invalid(race);
});
test("invalid evidence stays distinct from missing data and valid timing",()=>{
  const valid=lap=>o.validateRuleInput("lap-window-v1",{runs:[{id:"r",laps:[lap]}]}).valid;
  for(const v of [0,-1,{time:0},{time:0,valid:true},null]) assert.equal(valid(v),false);
  assert.equal(valid({time:0,valid:false}),true);
  const merge=load("rank-merge");
  const {entries}=merge.tests[0].input.boards[0];
  entries[1].position=entries[0].position;
  invalid(merge);
  const points=load("field-points");
  points.parameters.counting={mode:"drop-fraction",numerator:2,denominator:2,rounding:"floor",keep_at_least_half:true};
  invalid(points);
});

test("a draw references each feeder place once, and round counts stay feasible",()=>{
  const draw=load("draw");
  const slots=draw.parameters.heats[2].slots;
  slots[0]={heat:"final",position:1};
  invalid(draw);
  slots[0]=slots[1];
  invalid(draw);
  const rounds=load("round-points");
  rounds.parameters.count_by_rounds[1]=3;
  invalid(rounds);
});
test("worked cut and team clock tables display decisions and escape untrusted labels",()=>{
  const cut=load("qualifying-cut");
  cut.tests[0].input.pilots[0].id="<script>";
  const html=viewer.renderHTML(cut);
  assert.match(html,/Outside cut/);
  assert.match(html,/Pending/);
  assert.doesNotMatch(html,/<script>/);
  assert.match(viewer.renderHTML(load("race-clock")),/Crossings \(s\)/);
});
