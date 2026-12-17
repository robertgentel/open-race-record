"use strict";

const {test}=require("node:test");
const assert=require("node:assert/strict");
const {unzipSync,zipSync}=require("fflate");
const orr=require("open-race-record");

const event={orr:"0.6",event:{id:"sprint"},participants:[{id:"a",callsign:"Kite"},{id:"b",callsign:"Gull"}]};
const season={orr:"0.6",kind:"season",calendar:{id:"club",name:"Club"},season:{id:"cup"},
  rounds:[{id:"one",event:"sprint",status:"run"},{id:"two",event:"final",status:"planned"}]};
const rows=[{participant:"a",position:1},{participant:"b",position:2}];
const finish={id:"finish",kind:"finish",published:true,field:"morning",entries:rows};
const race={...event,classifications:[finish]};
const meta=b=>({expectedHead:b.head,by:"Clerk",action:"correct",reason:"Checked times",at:"2026-06-01T12:00:00Z"});
const edit=(base,next)=>orr.appendRevision(base,next,meta(base));
const withEntries=entries=>({...event,classifications:[{...finish,entries}]});

test("undo preserves the owner of a position in either order of edits", async()=>{
  const base=await orr.startHistory(race);
  const places=await edit(base,withEntries(rows.map(e=>({...e,position:3-e.position}))));
  const swapped=await edit(places,withEntries([...rows].reverse()));
  await assert.rejects(orr.undoRevision(swapped,places.head,meta(swapped)),/owner changed/);
  const changed=await edit(swapped,withEntries([...rows].reverse().map(e=>({...e,position:3-e.position}))));
  await assert.rejects(orr.undoRevision(changed,swapped.head,meta(changed)),/owner changed/);
  const notes=await edit(places,withEntries(places.record.classifications[0].entries.map(e=>({...e,note:"Reviewed"}))));
  const undo=await orr.undoRevision(notes,places.head,meta(notes));
  assert.deepEqual(undo.record,withEntries(rows.map(e=>({...e,note:"Reviewed"}))));
});

test("append refuses invalid earlier hashes and paths the reader cannot reverse", async()=>{
  const base=await orr.startHistory(race);
  const first=await edit(base,{...race,note:"First"});
  const second=await edit(first,{...race,note:"Second"});
  second.history.revisions[0].reason="Changed";
  await assert.rejects(edit(second,race),/Revision mismatch/);
  const deep=value=>({...race,"x-detail":Array.from({length:129}).reduce(n=>({nested:n}),value)});
  await assert.rejects(edit(await orr.startHistory(deep(1)),deep(2)),/Invalid change/);
});

function amendZip(bytes,change) {
  const files=unzipSync(bytes), key="collection.orr.json";
  const item=JSON.parse(new TextDecoder().decode(files[key]));
  change(item,files);
  files[key]=new TextEncoder().encode(JSON.stringify(item));
  return zipSync(files);
}

test("season archives preserve declared gaps and reject accidental omissions on both paths", async()=>{
  const source={season,races:[]};
  const missingRaces=[{event:"sprint",reason:"Only season totals survived."}];
  await assert.rejects(orr.writeSeason(source),/Missing race/);
  await assert.rejects(orr.writeSeason({...source,interpretations:[{}]}),/Unsupported.*interpretations/);
  await assert.rejects(orr.writeSeason({...source,races:[race],missingRaces}),/missing race declaration/);
  await assert.rejects(orr.writeSeason({...source,missingRaces:[{event:"sprint",reason:" "}]}),/missing race declaration/);
  const bytes=await orr.writeSeason({...source,missingRaces});
  const result=await orr.readSeason(bytes);
  assert.deepEqual(result.missingRaces,missingRaces);
  assert.deepEqual((await orr.readSeason(await orr.writeSeason(result))).missingRaces,missingRaces);
  await assert.rejects(orr.readSeason(amendZip(bytes,m=>{delete m.missing_races;})),/Missing race/);
  const skipped={...season,rounds:["planned","cancelled","moved"].map(status=>({id:status,status,event:status}))};
  assert.deepEqual((await orr.readSeason(await orr.writeSeason({season:skipped,races:[]}))).season,skipped);
});

test("archived edits require earlier rules even after the last reference was removed",async()=>{
  const rule=require("../examples/valley.rules.orr.json");
  const old=await orr.startHistory({...race,sessions:[{id:"q",kind:"qualifying",rule_ref:await orr.ruleReference(rule)}]});
  const {history,head}=await edit(old,race);
  const bundle={season,races:[race],histories:[{id:"sprint",kind:"race",history,head}]};
  await assert.rejects(orr.writeSeason(bundle),/Missing rules edition/);
  const bytes=await orr.writeSeason({...bundle,rules:[rule]});
  const before=await orr.selectRevisions(await orr.readSeason(bytes),[{kind:"race",id:"sprint",revision:old.head}]);
  assert.deepEqual(before.rules,[rule]);
  await assert.rejects(orr.readSeason(amendZip(bytes,(m,files)=>{
    const i=m.files.findIndex(f=>f.kind==="rules");
    delete files[m.files.splice(i,1)[0].path];
  })),/Missing rules edition/);
});

test("earlier season rounds require their own race or an explicit gap",async()=>{
  const base=await orr.startHistory(season);
  const empty={...season,rounds:[]};
  const {history,head}=await edit(base,empty);
  const bundle={season:empty,races:[],histories:[{id:"club/cup",kind:"season",history,head}]};
  await assert.rejects(orr.writeSeason(bundle),/Missing race/);
  const zip=await orr.writeSeason({...bundle,races:[race]});
  assert.equal((await orr.readSeason(zip)).races.length,1);
});

test("a correction stays within one contest, subject and order",()=>{
  const replacement={...finish,id:"new",supersedes:"finish"};
  const valid=(...tables)=>orr.validate({...race,classifications:[finish,...tables]}).valid;
  assert.ok(valid({...replacement,scope:"participant"}));
  for (const change of [{kind:"speed"},{field:"evening"},{class:"other"},{scope:"team"}]) {
    assert.equal(valid({...replacement,...change}),false);
  }
  assert.equal(valid(replacement,{...replacement,id:"other"}),false);
});

test("interpretations validate identity and scope and show their input pins",()=>{
  const about={race:"sprint",revision:"a".repeat(64),content:"b".repeat(64)};
  const order={kind:"finish",class:"open",field:"evening",method:"Finish photo",complete:false,entries:rows};
  const doc={orr:"0.6",kind:"interpretation",by:"Judge",date:"2026-06-01",about,
    orders:[order],sources:[{file:"<photo>"}]};
  const html=orr.renderHTML(orr.read(orr.write(doc)));
  assert.match(html,/finish · open · evening · Partial/);
  assert.ok(html.includes(about.revision) && html.includes(about.content));
  assert.match(html,/&lt;photo&gt;/);
  for (const change of [{class:42},{field:false},{scope:"unknown"},{published:true},{sources:0},
    {entries:[rows[0],rows[0]]},{entries:[{...rows[0],racer:"club:a"}]}]) {
    assert.equal(orr.validate({...doc,orders:[{...order,...change}]}).valid,false);
  }
  assert.equal(orr.validate({...doc,about:{race:"sprint",season:"cup"}}).valid,false);
  assert.equal(orr.validate({...doc,sources:0}).valid,false);
  assert.ok(orr.validate({...doc,orders:[{...order,entries:[{name:"Blue",position:1},{name:"Blue",position:1}]}]}).valid);
});

test("viewer pairs exactly one field, never guessing from order or mark insertion order",()=>{
  const speed={...finish,kind:"speed",id:"speed",measure:"best_3_consecutive",
    entries:[{participant:"b",position:1,marks:{best_lap:9,best_3_consecutive:30}}]};
  const view=(...classifications)=>orr.renderHTML(orr.normalize({...race,classifications}));
  const paired=view(finish,speed);
  const [standings,details]=paired.split("How the result was decided");
  assert.match(standings,/Final result.*Speed rank.*Best 3 consecutive laps.*Gull.*30\.000/);
  assert.match(details,/Speed order.*Gull.*30\.000/);
  assert.match(paired,/Best 3 consecutive laps/);
  assert.match(paired,/30\.000/);
  assert.doesNotMatch(paired,/9\.000/);
  const separate=view(finish,{...speed,field:"evening"});
  assert.doesNotMatch(separate,/Speed rank/);
  assert.match(separate,/morning/);
  assert.match(separate,/evening/);
  assert.doesNotMatch(view({...finish,field:"morning"},{...finish,id:"another"},speed),/Speed rank/);
  const without=board=>{const {field,...result}=board;return result;};
  assert.doesNotMatch(view(without(finish),without({...finish,id:"another"}),without(speed)),/Speed rank/);
});

test("a compact partial result keeps its original position, reference and coverage",()=>{
  const doc={orr:"0.6",results:[{ref:"club:kite",position:3}],note:"Only a <photo> survives",
    evidence:{results:{coverage:"partial"}}};
  const full=orr.read(orr.write(doc));
  assert.deepEqual(full.classifications[0].evidence,doc.evidence);
  assert.deepEqual(orr.inspect(doc).warnings,[]);
  const html=orr.renderHTML(doc);
  assert.equal(html,orr.renderHTML(full));
  assert.match(html,/club:kite/);
  assert.match(html,/results · partial/);
  assert.match(html,/&lt;photo&gt;/);
});

test("sparse lap numbers survive stint checks and timing contradictions stay warnings",()=>{
  const heat=entry=>({...event,sessions:[{id:"q",kind:"qualifying",heats:[{id:"one",entries:[{participant:"a",...entry}]}]}]});
  const sparse={laps:[{lap:1,time:9},{lap:3,time:11}],evidence:{laps:{coverage:"partial"}},
    stints:[{member:"a",lap_from:1,lap_to:2,time:16},{member:"b",lap_from:3,lap_to:3,time:11}]};
  assert.deepEqual(orr.inspect(heat(sparse)),{valid:true,errors:[],warnings:[]});
  assert.match(orr.renderHTML(heat(sparse)),/#3 11\.000/);
  const warnings=entry=>orr.inspect(heat(entry)).warnings.join(" ");
  assert.match(warnings({...sparse,evidence:{laps:{coverage:"complete"}}}),/ORR-038/);
  assert.match(warnings({...sparse,evidence:{laps:{coverage:"lost"}}}),/ORR-038/);
  assert.match(warnings({laps:[12,8,8,8],marks:{best_3_consecutive:28}}),/ORR-031/);
  assert.match(warnings({...sparse,stints:[{member:"b",lap_from:3,lap_to:3,time:12}]}),/ORR-026/);
});

test("selection snapshots missing reasons and pinned rules before yielding",async()=>{
  const rule=structuredClone(require("../examples/hillside.rules.orr.json"));
  const source={season:{...season,rule_ref:await orr.ruleReference(rule)},races:[],rules:[rule],
    missingRaces:[{event:"sprint",reason:"Photo unreadable."}]};
  const pending=orr.selectRevisions(source);
  source.missingRaces[0].reason="Correction";
  rule.name="Another edition";
  const result=await pending;
  assert.equal(result.missingRaces[0].reason,"Photo unreadable.");
  assert.notEqual(result.rules[0].name,rule.name);
  const {season:selected,races,missingRaces}=result;
  assert.equal(result.content,await orr.fingerprint({season:selected,races,missingRaces}));
  for (const invalid of [{races:[race]},{missingRaces:[...missingRaces,...missingRaces]},
    {missingRaces:[{event:"final",reason:"Not run"}]},{missingRaces:0}]) {
    await assert.rejects(orr.selectRevisions({...result,...invalid}),/missing/i);
  }
});

test("selection includes only missing events relevant to the chosen season",async()=>{
  const base=await orr.startHistory(season);
  const next=await edit(base,{...season,rounds:[]});
  const gaps=[{event:"sprint",reason:"Lost record"}];
  const source={season:next.record,races:[],missingRaces:gaps,
    histories:[{kind:"season",id:"club/cup",history:next.history,head:next.head}]};
  assert.equal((await orr.selectRevisions(source)).missingRaces,undefined);
  const earlier=await orr.selectRevisions(source,[{kind:"season",id:"club/cup",revision:base.head}]);
  assert.deepEqual(earlier.missingRaces,gaps);
});

test("season export captures races at invocation and requires explicit compact IDs",async()=>{
  const compact={orr:"0.6",id:"sprint",results:[{position:1,callsign:"Kite"}]};
  const pending=orr.writeSeason({season,races:[compact]});
  compact.results[0].position=3;
  const restored=await orr.readSeason(await pending);
  assert.equal(restored.races[0].classifications[0].entries[0].position,1);
  delete compact.id;
  await assert.rejects(orr.writeSeason({season,races:[compact]}),/compact race ID/);
});

test("compact season input selects the same revision as a checked archive",async()=>{
  const board={orr:"0.6",id:"sprint",results:[{callsign:"A",position:1},{callsign:"B",position:2}]};
  const source={season,races:[board]};
  const direct=await orr.selectRevisions(source);
  const archive=await orr.readSeason(await orr.writeSeason(source));
  assert.deepEqual(direct,await orr.selectRevisions(archive));
  assert.deepEqual(direct.races,[orr.normalize(board)]);
  assert.equal(source.races[0].event,undefined);
  for(const id of [undefined,""," "]) {
    const invalid={season,races:[{...board,id}]};
    await assert.rejects(orr.selectRevisions(invalid),/compact race ID/);
    await assert.rejects(orr.writeSeason(invalid),/compact race ID|shorter|characters/);
  }
});

test("season copies preserve collection identity and attribution, rebuilding the file list and checksums",async()=>{
  const data={season,races:[race]};
  const archive=await orr.writeSeason(data,{collectionId:"club/collection"});
  const meta={name:"Winter results",by:"Club",date:"2026-12-01",url:"https://example.org/cup",
    licence:"CC-BY-4.0",note:"Issued after review"};
  const original=await orr.readSeason(amendZip(archive,m=>Object.assign(m,meta)));
  const digest=original.manifest.files[1].sha256;
  original.races[0].note="Updated race";
  original.manifest.files.length=0;
  const copy=await orr.readSeason(await orr.writeSeason(original));
  assert.equal(copy.manifest.id,"club/collection");
  for(const [k,v] of Object.entries(meta)) assert.equal(copy.manifest[k],v);
  assert.equal(copy.manifest.files.length,2);
  assert.notEqual(copy.manifest.files[1].sha256,digest);
  assert.equal((await orr.readSeason(await orr.writeSeason(copy,{collectionId:"reissue"}))).manifest.id,"reissue");
  await assert.rejects(orr.writeSeason(data,{collectionId:" "}),/collection ID/);
  for(const change of [m=>{delete m.id},m=>m.layout="meet",m=>m.files.push(null),m=>m.orr="0.5"])
    await assert.rejects(orr.readSeason(amendZip(archive,change)),/collection/i);
});
