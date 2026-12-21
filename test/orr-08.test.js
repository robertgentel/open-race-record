"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const orr = require("open-race-record");

const race = {orr:"0.8", event:{id:"woodland"}, participants:[{id:"pilot", callsign:"Sprig"}]};
const timing = {id:"timing", kind:"speed", published:true, measure:"best_lap", entries:[{participant:"pilot", position:1, marks:{best_lap:8.1}}]};
const codes = (report, key) => report[key].map(message => message.split(" ",1)[0]);

test("all examples upgrade and preserve their original data and issued rule editions", async () => {
  const directory = path.join(__dirname, "../examples");
  for (const file of fs.readdirSync(directory, {recursive:true}).filter(name => name.endsWith(".json"))) {
    const original = JSON.parse(fs.readFileSync(path.join(directory,file),"utf8"));
    const before = await orr.fingerprint(original);
    const upgraded = orr.upgrade(original);
    assert.equal(upgraded.orr, original.kind === "rules" ? original.orr : "0.11", file);
    assert.deepEqual(orr.read(orr.write(upgraded)), upgraded, file);
    assert.deepEqual(orr.upgrade(upgraded), upgraded, file);
    assert.equal(await orr.fingerprint(original), before, file);
  }
});

test("a stated field size adds evidence without creating participants, and a held order keeps its marks", () => {
  const assessment = {coverage:"partial", source:"Signed attendance sheet"};
  const held = {...timing, comparable:false, reason:"The course was shortened", by:"Race director", date:"2026-04-22"};
  const input = {...race, field_size:9, evidence:{participants:assessment}, classifications:[held]};
  assert.deepEqual(orr.read(orr.write(input)),input);
  assert.equal(orr.normalize(input).participants.length,1);
  assert.ok(codes(orr.inspect({...input,evidence:undefined}),"errors").includes("ORR-091"));
  assert.equal(orr.validate({...input, field_size:-1}).valid,false);
  assert.equal(orr.validate({...input, classifications:[{...held,reason:undefined}]}).valid,false);
  assert.equal(orr.validate({...input, orr:"0.7"}).valid,false);
});

test("source archive, visibility, licence and event timezone round-trip without changing dates", () => {
  const source = {url:"https://example.invalid/board", archive:"https://example.invalid/archived-board",
    archived_at:"2026-04-22T16:00:00Z", licence:"CC BY 4.0", visibility:"public"};
  const event = {...race.event, date:"2026-04-22", timezone:"America/Costa_Rica", sources:[source], ids:{livefpv:1122}};
  const input = {...race,event};
  assert.deepEqual(orr.read(orr.write(input)).event,event);
  assert.equal(orr.validate({...input,orr:"0.7"}).valid,false);
  for (const timezone of ["+01:00","Europe/Somewhere"]) {
    assert.ok(codes(orr.inspect({...input,event:{...event,timezone}}),"errors").includes("ORR-095"));
  }
  const archived = archive => ({...input,event:{...event,sources:[{...source,archive}]}});
  assert.ok(codes(orr.inspect(archived("https://user@example.invalid/board")),"errors").includes("ORR-094"));
  assert.equal(orr.validate(archived(undefined)).valid,false);
});

test("dated country declarations, preferred names, privacy and a racer-provided title form round-trip", async () => {
  const registry = {orr:"0.8", kind:"racers", id:"woodland-directory", racers:[
    {id:"woodland:sprig", name:"Sample Racer", callsign:"SpRiG", private:true, title_form:"feminine",
      title_form_source:"Racer's own statement", countries:[{country:"NZ",to:"2024-12-31",source:"Racer"},
        {country:"AU",from:"2025-01-01",source:"Racer"}]},
  ]};
  assert.deepEqual(orr.read(orr.write(registry)),registry);
  assert.deepEqual(await (await orr.openRegistry(await orr.splitRegistry(registry))).assemble(),registry);
  assert.match(orr.renderHTML(registry),/0 racers/u);
  assert.doesNotMatch(orr.renderHTML(registry),/Sample Racer/u);
  assert.equal(orr.validate({...registry,orr:"0.7"}).valid,false);
  registry.racers[0].title_form = "assumed";
  assert.equal(orr.validate(registry).valid,false);
});

test("activity statuses preserve practice or exhibition evidence and enforce calendar-only states", () => {
  const event = {...race.event, date:"2026-04-22", status:"postponed", postponed_to:"2026-04-29"};
  const input = {...race,event};
  assert.deepEqual(orr.read(orr.write(input)),input);
  assert.equal(codes(orr.inspect(input),"warnings").includes("ORR-090"),false);
  assert.ok(codes(orr.inspect({...input,classifications:[timing]}),"errors").includes("ORR-092"));
  assert.ok(codes(orr.inspect({...input,event:{...event,status:"cancelled"}}),"errors").includes("ORR-092"));
  for (const status of ["practice","exhibition"]) {
    const testSession = {id:"test",kind:"race",status,heats:[{id:"h",entries:[{participant:"pilot",laps:[8]}]}]};
    const doc = {...race,event:{...race.event,status},sessions:[testSession]};
    assert.deepEqual(orr.read(orr.write(doc)),doc);
    assert.ok(codes(orr.inspect({...race,sessions:[{...testSession,status:"cancelled"}]}),"errors").includes("ORR-092"));
  }
});

test("race inspection warns on copied cross-class tables and participants without a result", () => {
  const classes = [{id:"open"},{id:"spec"}];
  const result = orr.inspect({...race,classes,classifications:[{...timing,class:"open"},{...timing,id:"second",class:"spec"}]});
  assert.equal(result.valid,true);
  assert.deepEqual(codes(result,"warnings"),["ORR-089"]);
  const distinct = orr.inspect({...race,classes,classifications:[{...timing,class:"open"},
    {...timing,id:"second",class:"spec",entries:[{participant:"pilot",position:2}]}]});
  assert.equal(codes(distinct,"warnings").includes("ORR-089"),false);
  const empty = orr.inspect({...race,sessions:[{id:"seeded",kind:"final",seeds:["pilot"]}]});
  assert.deepEqual(codes(empty,"warnings"),["ORR-090","ORR-090"]);
});

test("catalogues and collections warn for repeated event IDs or canonical race contents", async () => {
  const first = {...race,event:{id:"woodland",ids:{livefpv:"1122"}}};
  const second = {...race,event:{id:"other",ids:{livefpv:1122}}};
  const different = {...race,event:{id:"different",ids:{multigp:"1122"}}};
  const report = await orr.inspectRaces([["a",first],["b",second],["c",different],["d",different]]);
  assert.deepEqual(codes(report,"warnings"),["ORR-088","ORR-088"]);
  assert.match(report.warnings[0],/livefpv event ID/u);
  assert.match(report.warnings[1],/fingerprint/u);

  const catalogue = {orr:"0.8",kind:"catalogue",races:[{id:"a",record:{path:"a.json"}},{id:"b",record:{path:"b.json"}}]};
  const records = [["a",{record:first}],["b",{record:second}]];
  const updated = await orr.refreshCatalogue(catalogue,records);
  assert.deepEqual(updated.races[0].snapshot.ids,first.event.ids);
  assert.deepEqual(codes(orr.inspect(updated),"warnings"),["ORR-088"]);
  const oldCatalogue = await orr.refreshCatalogue({...catalogue,orr:"0.7"},records);
  assert.equal(oldCatalogue.races[0].snapshot.ids,undefined);
  const season = {orr:"0.8",kind:"season",calendar:{id:"series",name:"Woodland"},season:{id:"season"},
    rounds:[{id:"one",event:"woodland"},{id:"two",event:"other"}]};
  const collection = await orr.readSeason(await orr.writeSeason({season,races:[first,second]}));
  assert.deepEqual(codes(collection,"warnings"),["ORR-088"]);
  assert.deepEqual(await orr.readSeason(await orr.writeSeason(collection)),collection);
});

test("0.8 compact races, partitioned meets and histories remain readable", async () => {
  const compact = {orr:"0.8",id:"woodland",results:[{callsign:"Sprig",position:1}]};
  assert.equal(orr.read(orr.write(compact)).event.id,"woodland");
  assert.match(require("open-race-record/components").renderComponent("orr-results",compact),/Sprig/u);
  const archive = await orr.writeMeet(race);
  assert.deepEqual(await (await orr.openMeet(archive)).assemble(),race);
  const old = {...race,orr:"0.7"};
  const base = await orr.startHistory(old);
  const updated = await orr.appendRevision(base,race,{
    by:"Archivist", at:"2026-04-22T10:00:00Z", reason:"Upgrade format", action:"amend", expectedHead:base.head,
  });
  const checked = await orr.readHistory(await orr.writeHistory(updated));
  assert.deepEqual(checked.record,race);
  const latest = orr.upgrade(checked.record);
  const change = orr.createChanges([checked.record],[latest],{reason:"Upgrade the record",by:"Archivist",at:"2026-04-23T10:00:00Z"});
  assert.deepEqual(orr.replayHistory({orr:"0.11",kind:"history",originals:[race],changes:[change]}),[latest]);
  assert.deepEqual(await orr.atRevision(checked,base.head),old);
});
