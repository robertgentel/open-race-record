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
  assert.equal(doc.orr,"0.11");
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

test("old archives, mixed editions and reversible upgrades keep original hashes",async()=>{
  const rule={...require("../examples/hillside.rules.orr.json"),orr:"0.4"};
  assert.throws(()=>orr.upgrade(rule),/edition/);
  const season={...oldSeason,"x-orr-rule":await orr.ruleReference(rule)};
  delete season.scoring;
  const races=[{orr:"0.4",event:{id:"one"},participants:[],sessions:[{id:"final",kind:"final"}]}];
  const original=await orr.readSeason(await orr.writeSeason({season,races,rules:[rule]}));
  assert.equal(original.manifest.orr,"0.4");
  const base=await orr.startHistory(season);
  const upgraded=orr.upgrade(season);
  const details={
    by:"Club",at:"2026-12-14T00:00:00Z",reason:"Updated record format",action:"amend",expectedHead:base.head};
  await assert.rejects(orr.startHistory(upgraded), /legacy ORR version/i);
  await assert.rejects(orr.appendRevision(base,upgraded,details), /legacy ORR version/i);
  const next=await orr.appendRevision(base,{...upgraded,orr:"0.10"},details);
  const verified=await orr.readHistory(await orr.writeHistory(next),{expectedHead:next.head});
  assert.deepEqual(await orr.atRevision(verified,base.head),season);
  const id="club/winter";
  const result=await orr.readSeason(await orr.writeSeason({season:next.record,races,rules:[rule],
    histories:[{kind:"season",id,head:next.head,history:next.history}]}));
  assert.equal(result.manifest.orr,"0.10");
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

test("a class name is just a label and does not enable extra race fields",()=>{
  const race=structuredClone(require("../examples/sim-endurance.orr.json"));
  const html=orr.renderHTML(orr.read(orr.write(race)));
  assert.equal(html.match(/<header class="orr-head">.*?<\/header>/)[0].match(/Sim GT3/g)?.length,1);
  race.classes[0].name="Club & Open";
  assert.equal(orr.renderHTML(race),html.replaceAll("Sim GT3","Club &amp; Open"));
  for(const row of [race.event,race.courses[0],race.sessions[0]]) {
    row.sim={title:"Old setup"};
    assert.equal(orr.validate(race).valid,false);
    delete row.sim;
  }
  for(const environment of ["indoor","outdoor","virtual"]) {
    race.courses[0].environment=environment;
    assert.equal(orr.validate(race).valid,environment!=="virtual");
  }
});

test("older race settings round trip and migrate as opaque extensions without inventing a class",()=>{
  for(const version of ["0.4","0.5","0.6"]) {
    const race={
      orr:version,kind:"race",event:{id:"a",sim:{title:"Old setup"},"x-orr-legacy-setup":true},
      participants:[],courses:[{id:"c",environment:"virtual",sim:{track:"Ring"}}],
      sessions:[{id:"q",kind:"qualifying",course:"c",sim:{version:"3"}}],
      "x-club":{sim:{settings:{a:true}},environment:"virtual"}
    };
    const before=structuredClone(race);
    assert.deepEqual(orr.read(orr.write(race)),before);
    const next=orr.upgrade(race);
    assert.deepEqual(race,before);
    assert.equal(next.classes,undefined);
    assert.deepEqual(next.event,{id:"a","x-orr-legacy-setup":true,"x-orr-legacy-setup-2":{sim:race.event.sim}});
    assert.deepEqual(next.courses[0],{id:"c","x-orr-legacy-setup":{environment:"virtual",sim:race.courses[0].sim}});
    assert.deepEqual(next.sessions[0]["x-orr-legacy-setup"],{sim:race.sessions[0].sim});
    assert.deepEqual(next["x-club"],race["x-club"]);
    assert.deepEqual(orr.upgrade(next),next);
    assert.equal(orr.validate({...next,orr:"0.7"}).valid,true);
    assert.doesNotMatch(orr.renderHTML(race),/Old setup/);
  }
});

test("historical elimination terms remain part of the original race and its revision hash",async()=>{
  for(const version of ["0.4","0.5","0.6"]) {
    const source={side:"losers",reason:"fastest-loser",rules:{advance:[{reason:"drop-to-losers"}]}};
    const rules=()=>({advance:[
      {positions:[1],to:"next",reason:"drop-to-losers","x-source":source},
      {positions:[2],to:"next",reason:"fastest-loser"},
      {positions:[3],to:"next",reason:"bye"}
    ]});
    const race={orr:version,kind:"race",event:{id:"cup",name:"losers"},rules:rules(),
      classes:[{id:"open",name:"fastest-loser",rules:rules()}],
      brackets:[{id:"b",name:"drop-to-losers",sessions:["first","next"],rules:rules()}],
      participants:[{id:"a",callsign:"A"},{id:"b",callsign:"B"}],
      sessions:[
        {id:"first",name:"losers",kind:"bracket-round",rules:rules(),heats:[
          {id:"h",name:"losers",side:"losers","x-source":source,entries:[{participant:"a"},{participant:"b"}]}
        ]},
        {id:"next",kind:"final",heats:[{id:"f",side:"final",entries:[{participant:"a"},{participant:"b"}]}]}
      ],
      progressions:[
        {participant:"a",from:{session:"first",heat:"h"},to:{session:"next"},reason:"drop-to-losers",note:"fastest-loser"},
        {participant:"b",from:{session:"first",heat:"h"},to:{session:"next"},reason:"fastest-loser"}
      ],
      "x-original":source
    };
    const before=structuredClone(race);
    const digest=await orr.fingerprint(race);
    const initial=await orr.startHistory(race);
    assert.equal(orr.validate(race).valid,true);
    assert.deepEqual(orr.read(orr.write(race)),before);
    const upgraded=orr.upgrade(race);
    assert.equal(upgraded.orr,"0.11");
    const expected=structuredClone(before);
    expected.orr=upgraded.orr;
    expected.sessions[0].heats[0].side="elimination";
    for(const row of [expected,expected.classes[0],expected.brackets[0],expected.sessions[0]]) {
      row.rules.advance[0].reason="to-elimination-bracket";
      row.rules.advance[1].reason="time-qualifier";
    }
    expected.progressions[0].reason="to-elimination-bracket";
    expected.progressions[1].reason="time-qualifier";
    assert.deepEqual(upgraded,expected);
    assert.deepEqual(orr.upgrade(upgraded),expected);
    assert.deepEqual(race,before);
    assert.equal(await orr.fingerprint(race),digest);

    const next={...upgraded,orr:"0.7"};
    assert.deepEqual(orr.read(orr.write(next)),next);
    const updated=await orr.appendRevision(initial,next,{
      by:"Organizer",at:"2026-12-15T00:00:00Z",reason:"Use current bracket terms",action:"amend",expectedHead:initial.head
    });
    const verified=await orr.readHistory(await orr.writeHistory(updated),{expectedHead:updated.head});
    const prior=await orr.atRevision(verified,initial.head);
    assert.deepEqual(prior,before);
    assert.equal(await orr.fingerprint(prior),digest);
    assert.deepEqual(verified.record,next);
  }
});

test("a 0.6 upgrade keeps existing extension contracts separate from archived settings", () => {
  const old = {orr:"0.6",event:{id:"a",sim:{title:"Practice"}},participants:[],
    extensions:{"x-orr-legacy-setup":{about:"Club code",schema:{type:"string"}}},
    "x-orr-legacy-setup":"ABC"};
  const copy = structuredClone(old);
  const next = orr.upgrade(old);
  assert.deepEqual(old,copy);
  assert.equal(next.orr,"0.11");
  assert.deepEqual(next.extensions["x-orr-legacy-setup"],old.extensions["x-orr-legacy-setup"]);
  assert.deepEqual(next.event["x-orr-legacy-setup-2"],{sim:old.event.sim});
  assert.deepEqual(orr.upgrade(next),next);
  assert.equal(orr.validate({...next,orr:"0.7"}).valid,true);
});
