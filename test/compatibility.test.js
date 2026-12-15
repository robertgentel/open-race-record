"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const orr=require("open-race-record");

const oldSeason={
  orr:"0.4",kind:"season",series:{id:"club",name:"Nights"},season:{id:"winter"},
  rounds:[{id:"r1",event:"one","x-ore-results":[{class:"open",session:"final"}]}],
  "x-orr-league":{id:"l",name:"League"},
  "x-orr-series":[{id:"cup",name:"Cup",rounds:[{round:"r1"}]}],
  scoring:{points:{"x-ore-field-points":{per_beaten:1,participation:1,podium:[5,3,1]},"x-ore-use-position":["dns"]},
    counting:{"x-ore-drop-fraction":{numerator:1,denominator:3,rounding:"floor"}}},
  "x-club":{"x-orr-series":"preserve",series:"club"}
};

test("a 0.4 round trip preserves identity and source, and upgrades only owned fields", async()=>{
  const before=await orr.fingerprint(oldSeason);
  const read=orr.read(orr.write(oldSeason));
  const doc=orr.upgrade(read);
  assert.equal(doc.orr,"0.5");
  assert.deepEqual(doc.calendar,oldSeason.series);
  assert.deepEqual(doc.series,oldSeason["x-orr-series"]);
  assert.equal(doc.league.name,"League");
  assert.equal(doc.rounds[0].results[0].session,"final");
  assert.equal(doc.scoring.points.field_points.per_beaten,1);
  assert.deepEqual(doc.scoring.points.use_position,["dns"]);
  assert.equal(doc.scoring.counting.drop_fraction.denominator,3);
  assert.deepEqual(doc["x-club"],oldSeason["x-club"]);
  assert.deepEqual(orr.upgrade(doc),doc);
  assert.equal(await orr.fingerprint(read),before);
  assert.equal(orr.renderHTML(doc),orr.renderHTML(oldSeason));
  for(const bad of [{...oldSeason,calendar:doc.calendar},{...doc,"x-orr-league":doc.league},
    {...doc,orr:"9.9"},{...doc,orr:"0.4"},{...oldSeason,orr:"0.5"}])
    assert.equal(orr.validate(bad).valid,false);
});

test("old archives, mixed editions and reversible 0.5 upgrades keep original hashes",async()=>{
  const rule={...require("../examples/hillside.rules.orr.json"),orr:"0.4"};
  assert.throws(()=>orr.upgrade(rule),/edition/);
  const season={...oldSeason,"x-orr-rule":await orr.ruleReference(rule)};
  delete season.scoring;
  const races=[{orr:"0.4",event:{id:"one"},participants:[],sessions:[{id:"final",kind:"final"}]}];
  const original=await orr.readSeason(await orr.writeSeason({season,races,rules:[rule]}));
  assert.equal(original.manifest.orr,"0.4");
  const base=await orr.startHistory(season);
  const next=await orr.appendRevision(base,orr.upgrade(season),{
    by:"Club",at:"2026-12-14T00:00:00Z",reason:"Updated record format",action:"amend",expectedHead:base.head});
  const verified=await orr.readHistory(await orr.writeHistory(next),{expectedHead:next.head});
  assert.deepEqual(await orr.atRevision(verified,base.head),season);
  const id="club/winter";
  const result=await orr.readSeason(await orr.writeSeason({season:next.record,races,rules:[rule],
    histories:[{kind:"season",id,head:next.head,history:next.history}]}));
  assert.equal(result.manifest.orr,"0.5");
  const selected=await orr.selectRevisions(result,[{kind:"season",id,revision:base.head}]);
  assert.deepEqual(selected.season,season);
  assert.deepEqual(selected.rules,[rule]);
});

test("legacy attempt and stage references work without rewriting editions",async()=>{
  const rule={...require("../examples/valley.rules.orr.json"),orr:"0.4"};
  const pin=await orr.ruleReference(rule);
  const race={orr:"0.4",event:{id:"r"},participants:[{id:"a"}],
    "x-orr-stages":[{id:"board","x-orr-rule":pin}],
    sessions:[{id:"q",kind:"qualifying","x-orr-rule":pin,heats:[{id:"h",entries:[
      {participant:"a","x-orr-attempt":{sequence:1,status:"refunded",reason:"Fault"}}]}]}]};
  const next=orr.upgrade(race);
  assert.equal(next.sessions[0].heats[0].entries[0].attempt.status,"refunded");
  assert.deepEqual(next.stages[0].rule_ref,pin);
  assert.deepEqual(await orr.resolveRules([race],[rule]),await orr.resolveRules([next],[rule]));
  assert.equal(orr.renderHTML(next),orr.renderHTML(race));
});

test("rulings document a decision without changing the evidence",()=>{
  const race=structuredClone(require("../examples/valley-open.orr.json"));
  const original=race.rulings[0];
  race.rulings.push({...original,id:"appeal",supersedes:original.id,decision:"Refund upheld <final>"});
  const html=orr.renderHTML(orr.read(orr.write(race)));
  assert.match(html,/Superseded/);
  assert.match(html,/Refund upheld &lt;final&gt;/);
  assert.deepEqual(race.sessions[0].heats[0].entries[0].laps,[9,9,9]);
  for(const invalid of [{by:" "},{reason:""},{id:"refund-1"},{supersedes:"missing"},
    {scope:{}},{scope:{heat:"h1"}},{scope:{session:"q",heat:"bad"}},
    {scope:{whole:true,participant:"a"}},{scope:{round:"r1"}},{scope:{participant:"x"}}]){
    const last={...race.rulings[1],...invalid};
    assert.equal(orr.validate({...race,rulings:[original,last]}).valid,false,JSON.stringify(invalid));
  }
  const season=structuredClone(require("../examples/harbor.season.orr.json"));
  season.rulings=[{...original,scope:{series:"cup",round:"r2",participant:"b"}}];
  assert.equal(orr.validate(season).valid,true);
  season.classes.push({id:"junior",name:"Junior"});
  season.rounds[1].classes=["junior"];
  season.rulings[0].scope.class="open";
  assert.equal(orr.validate(season).valid,false);
  delete season.rulings[0].scope.class;
  season.rulings[0].scope.round="r3";
  assert.equal(orr.validate(season).valid,false);
});
