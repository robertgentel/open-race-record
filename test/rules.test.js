"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {zipSync,unzipSync}=require("fflate");
const orr=require("open-race-record");
const points=require("../examples/hillside.rules.orr.json");
const qualifying=require("../examples/valley.rules.orr.json");
const season={orr:"0.5",kind:"season",calendar:{id:"cup",name:"Cup"},season:{id:"26"},rounds:[]};
const race=pin=>({orr:"0.5",event:{id:"open"},participants:[],sessions:[
  {id:"q",kind:"qualifying","rule_ref":pin}]});
const bad=doc=>assert.equal(orr.validate(doc).valid,false);

test("rule files have stable edition pins and references at the correct scope",async()=>{
  const pin=await orr.ruleReference(qualifying);
  assert.equal(pin.content,"7f8dde5a7b49a00c5e5466f12f0d5a35bc9750b871c8ab08a141680b267239df");
  assert.deepEqual(pin,await orr.ruleReference(Object.fromEntries(Object.entries(qualifying).reverse())));
  bad(race({...pin,content:""}));
  bad(race({...pin,version:1}));
  bad({...season,"rule_ref":null});
  const order={kind:"speed",complete:false,entries:[],method:"Qualifying","rule_ref":pin};
  const interpretation={orr:"0.5",kind:"interpretation",by:"Steward",date:"2026-01-01",
    about:{race:"open"},orders:[order]};
  const matches=await orr.resolveRules([race(pin),interpretation],[qualifying]);
  assert.deepEqual(matches.map(m=>[m.record,m.path]),[[0,"sessions/0"],[1,"orders/0"]]);
  assert.deepEqual(matches[1].rule,qualifying);
  await assert.rejects(orr.resolveRules([{...season,"rule_ref":pin}],[qualifying]),/Wrong rule profile/);
  await assert.rejects(orr.resolveRules([race(pin)],[{...qualifying,version:"2"}]),/Missing/);
  await assert.rejects(orr.resolveRules([race(pin)],[{...qualifying,name:"Changed"}]),/Changed/);
  await assert.rejects(orr.ruleReference(season),/rules file/);
});

test("a qualifying result cannot override the decision on the original attempt", () => {
  const doc = structuredClone(qualifying);
  doc.tests[0].expected.decision = {sequence: 1, status: "void", reason: "Timing fault"};
  bad(doc);
});

test("well-formed cases have unique identities and eligible targets",()=>{
  bad({...points,version:""});
  bad({...points,tests:[]});
  bad({...points,tests:[points.tests[0],points.tests[0]]});
  bad({...points,profile:"season-points-v2"});
  bad({...points,parameters:{...points.parameters,drop_worst:1}});
  bad({...qualifying,parameters:{...qualifying.parameters,laps:0}});
  const p=structuredClone(points);
  p.tests[0].expected.standings.pop();
  bad(p);
  const q=structuredClone(qualifying);
  q.tests[0].input.attempts.push(q.tests[0].input.attempts[0]);
  bad(q);
  q.tests[0].input.attempts.pop();
  q.tests[0].expected.attempt="missing";
  bad(q);
  const r=structuredClone(qualifying);
  r.tests[3].expected.attempt="c";
  bad(r);
  delete r.tests[3].input.attempts[1].reason;
  r.tests[3].expected.attempt="b";
  bad(r);
});

test("season bundles verify every referenced edition, including the manifest",async()=>{
  const doc={...season,"rule_ref":await orr.ruleReference(points),scoring:points.parameters};
  const source={season:doc,races:[race(await orr.ruleReference(qualifying))],rules:[points,qualifying]};
  const zip=await orr.writeSeason(source);
  const opened=await orr.readSeason(zip);
  assert.deepEqual(opened.rules,source.rules);
  assert.deepEqual((await orr.readSeason(await orr.writeSeason(opened))).season,doc);
  await assert.rejects(orr.writeSeason({...source,rules:[points]}),/Missing rules/);
  await assert.rejects(orr.writeSeason({...source,rules:[points,qualifying,points]}),/Duplicate/);
  await assert.rejects(orr.writeSeason({...source,season:{...doc,scoring:{}}}),/conflicts/);
  const files=unzipSync(zip), key="collection.orr.json";
  const m=JSON.parse(new TextDecoder().decode(files[key]));
  const item=m.files.find(i=>i.kind==="rules");
  item.version="wrong";
  files[key]=new TextEncoder().encode(JSON.stringify(m));
  await assert.rejects(orr.readSeason(zipSync(files)),/manifest rule version/);
  m.files.splice(m.files.indexOf(item),1);
  delete files[item.path];
  files[key]=new TextEncoder().encode(JSON.stringify(m));
  await assert.rejects(orr.readSeason(zipSync(files)),/Missing rules/);
});

test("an older revision selects only its exact edition and never falls forward",async()=>{
  const two={...qualifying,version:"2",note:"Clarification"};
  const base=await orr.startHistory(race(await orr.ruleReference(qualifying)));
  const {record,history,head}=await orr.appendRevision(base,race(await orr.ruleReference(two)),{
    expectedHead:base.head,reason:"Revised briefing",action:"amend",by:"Club",at:"2026-01-01T00:00:00Z"});
  const source=await orr.readSeason(await orr.writeSeason({season,races:[record],rules:[two,qualifying],
    histories:[{kind:"race",id:"open",history,head}]}));
  const pins=[{kind:"race",id:"open",revision:base.head}];
  assert.deepEqual((await orr.selectRevisions(source)).rules,[two]);
  assert.deepEqual((await orr.selectRevisions(source,pins)).rules,[qualifying]);
  await assert.rejects(orr.selectRevisions({...source,rules:[two]},pins),/Missing rules/);
});

test("unknown extensions and untrusted text are viewable as inert data",async()=>{
  const ext={...points,profile:"x-club-sprint-v1",parameters:{text:"<script>alert(1)</script>"}};
  assert.deepEqual(orr.read(orr.write(ext)),ext);
  assert.match(orr.renderHTML(ext),/&lt;script&gt;/);
  assert.doesNotMatch(orr.renderHTML(ext),/<script>/);
  assert.match(orr.renderHTML(qualifying),/No mark/);
  assert.match(orr.renderHTML(points),/Expected standings/);
  assert.match(orr.renderHTML(race(await orr.ruleReference(qualifying))),/valley-qualifying/);
});

// Independent, test-only reading of the two example contracts. No scoring API.
test("published test vectors agree with the profile definitions",()=>{
  for(const {input,expected} of points.tests){
    const totals=new Map(), p=points.parameters.points;
    for(const {order,weight=1} of input.rounds) order.forEach((id,i)=>{
      totals.set(id,(totals.get(id)??0)+weight*(p.by_position[i]??p.beyond));
    });
    for(const row of expected.standings){
      assert.equal(row.points,totals.get(row.participant));
      assert.equal(row.position,1+[...totals.values()].filter(n=>n>row.points).length);
    }
  }
  const {duration,limit,laps}=qualifying.parameters;
  const ms=s=>Math.round(s*1000);
  for(const {input,expected} of qualifying.tests){
    let best=null,charged=0;
    for(const a of input.attempts){
      if(!["flown","forfeit"].includes(a.status)||++charged>limit||a.status==="forfeit")continue;
      let elapsed=ms(a.entry.holeshot),run=[];
      for(const l of a.entry.laps){
        if(elapsed>=ms(duration))break;
        const time=ms(l.time??l);
        elapsed+=time;
        if(l.valid===false){run=[];continue;}
        run.push(time);
        const mark=run.slice(-laps).reduce((s,n)=>s+n,0)/1000;
        if(run.length>=laps && (!best||mark<best.mark))best={attempt:a.id,mark};
      }
    }
    assert.deepEqual(best??{status:"no-mark"},expected);
  }
});

test("revision selection keeps the existing contract for unpinned in-memory records",async()=>{
  const minimal={...season,calendar:{id:"cup"}};
  const choice=await orr.selectRevisions({season:minimal,races:[]});
  assert.deepEqual(choice.season,minimal);
  assert.equal(Object.hasOwn(choice,"rules"),false);
  await assert.rejects(orr.selectRevisions({season:{...season,"rule_ref":{}},races:[]}),/rule_ref/);
});

test("specification examples agree with the supplied files",async()=>{
  const md=require("node:fs").readFileSync("spec/rules.md","utf8");
  const examples=[...md.matchAll(/```json\n([\s\S]+?)\n```/g)].map(m=>JSON.parse(m[1]));
  assert.equal(orr.validate(examples[0]).valid,true);
  assert.equal(examples[0].kind,"rules");
  assert.deepEqual((await orr.resolveRules([examples[1]],[points]))[0].rule,points);
  const doc=structuredClone(require("../examples/valley-open.orr.json"));
  assert.deepEqual((await orr.resolveRules([doc],[qualifying]))[0].rule,qualifying);
  assert.match(orr.renderHTML(doc),/refunded/);
  doc.sessions[0].heats[0].entries[0]=examples[2];
  assert.equal(orr.validate(doc).valid,true);
  delete examples[2]["attempt"].reason;
  bad(doc);
});

test("selecting a revision refuses rule pins written for the wrong format version", async () => {
  const legacy = {orr:"0.4", kind:"season", series:season.calendar, season:season.season, rounds:[]};
  const pin = await orr.ruleReference(points);
  await assert.rejects(orr.selectRevisions({season:{...legacy,rule_ref:pin}, races:[]}), /requires ORR 0.5/);
  await assert.rejects(orr.selectRevisions({season:{...season,"x-orr-rule":pin}, races:[]}), /Use rule_ref/);
  const event = race(await orr.ruleReference(qualifying));
  await assert.rejects(orr.selectRevisions({season, races:[{...event,orr:"0.4"}]}), /requires ORR 0.5/);
});
