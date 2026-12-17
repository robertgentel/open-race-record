"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const orr = require("open-race-record/data");
const {renderHTML} = require("open-race-record/viewer");
const race = () => structuredClone(require("../examples/class-divisions.orr.json"));
const issue = (doc, pattern) => {
  const {valid,errors} = orr.validate(doc);
  assert.equal(valid,false);
  assert.match(errors.join("\n"),pattern);
};

test("one participant can enter different divisions in two classes without ranking the divisions", () => {
  const doc = race();
  const finch = doc.participants[0];
  finch.divisions = ["Junior"];
  const saved = orr.read(orr.write(doc));
  assert.deepEqual(saved, doc);
  assert.deepEqual(saved.participants[0].class_divisions,{open:["Pro"],stock:["Sport"]});
  assert.equal(saved.classes[0].division_order,undefined);
  const page = renderHTML(saved,{classId:"open"});
  assert.match(page,/Junior, Pro/);
  assert.match(page,/A Main/);
  assert.equal((page.match(/class="orr-t orr-heat"/g)||[]).length,1);
  assert.equal((page.match(/Final result/g)||[]).length,3);
  const stock = renderHTML(saved,{classId:"stock"});
  assert.equal((stock.match(/Final result/g)||[]).length,2);
  assert.doesNotMatch(stock,/Overall|A Main/);
});

test("class directories constrain exact labels and preserve only explicit priorities", () => {
  const doc = race();
  doc.classes[0].divisions.push("Junior");
  doc.classes[0].division_order = ["Sport","Pro"];
  assert.deepEqual(orr.read(orr.write(doc)).classes[0].division_order,["Sport","Pro"]);
  for (const values of [["Sport","Sport"],[" Pro"],["  "],["pro"],["Masters"]]) {
    doc.classes[0].division_order = values;
    issue(doc,/division_order/);
  }
  const bad = race();
  bad.participants[0].class_divisions.open = ["Missing"];
  issue(bad,/ORR-085/);
  delete bad.classes[0].divisions;
  assert.equal(orr.validate(bad).valid,true);
  bad.participants[0].class_divisions.typo = ["Sport"];
  issue(bad,/ORR-004/);
  const partial = {orr:"0.7",event:{id:"one"},participants:[],sessions:[{id:"p",kind:"practice",division:"Club"}]};
  assert.equal(orr.validate(partial).valid,true);
  partial.classes = doc.classes.map(({id})=>({id}));
  issue(partial,/missing class|select a class/);
});

test("published qualifiers, ties and corrections stay inside one division and contest", () => {
  const doc = race();
  const q = doc.classifications.find(row=>row.id==="pro-qualifying");
  const overall = {...q,id:"overall-q",entries:[{participant:"a",position:1}]};
  delete overall.division;
  const later = {...q,id:"pm",field:"pm"};
  doc.classifications.push(overall,later);
  assert.deepEqual(orr.officialQualifying(doc).map(t=>[t.division,t.field,t.topQualifiers]),
    [["Pro",null,["b"]],["Sport",null,["c"]],[undefined,null,["a"]],["Pro","pm",["b"]]]);
  doc.classifications.push({...q,id:"corrected",supersedes:q.id,entries:[{participant:"b",position:1},{participant:"d",position:1}]});
  assert.deepEqual(orr.officialQualifying(doc).at(-1).topQualifiers,["b","d"]);
  doc.classifications.at(-1).division="Sport";
  issue(doc,/ORR-015/);
});

test("separate sessions and rulings cannot name a different division", () => {
  const doc = race();
  doc.rulings=[{id:"call",by:"Director",reason:"Timing review",decision:"Result confirmed",
    scope:{class:"stock",division:"Pro",classification:"pro-finish"}}];
  assert.equal(orr.validate(doc).valid,true);
  doc.rulings[0].scope.division="Sport";
  issue(doc,/ORR-078/);
  delete doc.rulings;
  doc.brackets=[{id:"b",class:"stock",division:"Sport",sessions:["stock-pro"]}];
  issue(doc,/ORR-085/);
  delete doc.brackets;
  delete doc.classifications.at(-1).division;
  issue(doc,/ORR-085/);
});

test("legacy tier names upgrade in a copy while preserving the archived file", () => {
  const old={orr:"0.5",event:{id:"old"},participants:[],
    classes:[{id:"open",tiers:["Expert","Sport"],divisions:["Junior"]}],
    sessions:[{id:"a",kind:"main",tier:"Expert","x-source":{tier:"original"}}]};
  const input = structuredClone(old);
  assert.deepEqual(orr.read(orr.write(old)),input);
  const upgraded=orr.upgrade(old);
  assert.deepEqual(old,input);
  assert.deepEqual(upgraded.classes,[{id:"open",divisions:["Expert","Sport","Junior"],division_order:["Expert","Sport"]}]);
  assert.deepEqual(upgraded.sessions,[{id:"a",kind:"main",division:"Expert","x-source":{tier:"original"}}]);
  assert.equal(orr.validate({...upgraded,orr:"0.7"}).valid,true);
  issue({...old,orr:"0.7"},/unknown field tiers/);
});

test("a legacy session can be the only declaration of a division", () => {
  const old={orr:"0.5",event:{id:"day"},classes:[{id:"open",divisions:["Junior"]},{id:"stock"}],
    participants:[{id:"a",callsign:"A"}],sessions:[{id:"main",kind:"main",class:"open",tier:"Pro"}],
    classifications:[{id:"finish",kind:"finish",class:"open",published:true,session:"main",entries:[{participant:"a",position:1}]}]};
  const copy=structuredClone(old);
  const next=orr.upgrade(old);
  assert.deepEqual(next.classes,[{id:"open",divisions:["Junior","Pro"]},{id:"stock"}]);
  assert.deepEqual(next.classifications,[{...old.classifications[0],class:"open",division:"Pro"}]);
  assert.deepEqual(old,copy);
  assert.equal(orr.validate({...next,orr:"0.7"}).valid,true);
});

test("a private registration can name divisions independently in each class", () => {
  const entries = {orr:"0.7",kind:"entries",event:"riverside",entries:[
    {class:"open",participant:"a",divisions:["Pro","Junior"]},
    {class:"stock",participant:"a",divisions:["Sport"]}]};
  assert.deepEqual(orr.read(orr.write(entries)),entries);
  entries.entries.push({...entries.entries[0],divisions:["Sport"]});
  issue(entries,/ORR-060/);
});

test("season standings preserve division winners and reject crossed or duplicate sources",async()=>{
  const doc=race();
  const season={orr:"0.7",kind:"season",calendar:{id:"club",name:"Club"},season:{id:"spring"},
    participants:doc.participants,classes:doc.classes,rounds:[{id:"r1",event:doc.event.id,classes:["open"],results:[
      {class:"open",classification:"open-finish"},{class:"open",division:"Pro",classification:"open-pro"},
      {class:"open",division:"Sport",classification:"open-sport"}]}],
    standings:[{class:"open",division:"Sport",published:true,entries:[{participant:"b",position:1,points:10}]}],
    champions:[{class:"open",division:"Sport",participant:"b"}]};
  const save=()=>orr.writeSeason({season,races:[doc]});
  assert.deepEqual((await orr.readSeason(await save())).season,season);
  const html=renderHTML(season);
  assert.match(html,/Standings · Open · Sport/);
  assert.match(html,/Champion · Open · Sport/);
  const results=season.rounds[0].results;
  results[1].division="Sport";
  issue(season,/ORR-053/);
  results[2].division="Pro";
  await assert.rejects(save(),/ORR-085/);
  await assert.rejects(orr.selectRevisions({season,races:[doc]}),/ORR-085/);
});
