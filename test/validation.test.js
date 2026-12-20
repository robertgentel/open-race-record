"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {execFileSync, spawnSync} = require("node:child_process");
const {join} = require("node:path");
const {tmpdir} = require("node:os");
const orr = require("open-race-record");
const {checkFiles, writeFile} = require("open-race-record/files");

function temporary(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), "orr-validate-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return name => join(dir, name);
}

const race = {orr:"0.5", event:{id:"sprint"}, participants:[{id:"a",callsign:"Kite"}]};
const heat = {id:"h",entries:[{participant:"a",laps:[10,11,12]}]};
const session = {id:"q",kind:"qualifying",heats:[heat]};
const full = {...race,sessions:[session]};
const season = require("../examples/harbor.season.orr.json");
const entries = require("../examples/fpv-team-relay.entries.orr.json");

function issue(doc, code) {
  const {errors, valid} = orr.validate(doc);
  assert.equal(valid, false, code);
  assert.ok(errors.some(e => e.startsWith(code)), JSON.stringify(errors));
  assert.throws(() => orr.write(doc));
}

test("measures resolve every alias, preserve meanings and refuse guesses", () => {
  const data = require("../schema/measures.json");
  for (const [key,name] of Object.entries(data.aliases)) assert.equal(orr.measure(key), name);
  for (const name of data.examples) assert.equal(orr.describeMeasure(name).name, name);
  assert.equal(orr.measure("Avg 7 best laps"), "best_7_laps_avg");
  assert.deepEqual(orr.describeMeasure("fastest 8 consecutive laps"), {
    name:"best_8_consecutive", laps:8, value:"seconds", consecutive:true, aggregate:"sum"
  });
  assert.throws(() => orr.measure("best_lapp"), /best_lap/);
  assert.throws(() => orr.measure("time"), /Unknown ORR measure/);
  const doc = {...race,sessions:[{...session,format:{type:"timed",measure:"avg_3_best_laps"}}]};
  assert.match(orr.validate(doc).errors.join(" "), /best_3_laps_avg/);
});

test("an incomplete historic result keeps unknowns and reports warnings separately", () => {
  const doc = {orr:"0.4",event:{id:"r"},participants:[{id:"p47"}],classifications:[
    {id:"final",kind:"official",published:true,entries:[{participant:"p47",position:1}]}
  ]};
  assert.deepEqual(orr.read(orr.write(doc)), doc);
  assert.deepEqual(orr.validate(doc), {valid:true,errors:[]});
  assert.match(orr.inspect(doc).warnings[0], /ORR-013.*p47/);
  doc.participants[0].id = "other";
  issue(doc, "ORR-003");
});

test("race links stay within the correct session, class and team", () => {
  issue({...race,participants:[...race.participants,...race.participants]}, "ORR-001");
  issue({...race,sessions:[{...session,heats:[heat,heat]}]}, "ORR-001");
  issue({...full,classes:[{id:"one"},{id:"two"}]}, "ORR-005");
  issue({...race,sessions:[{...session,course:"missing"}]}, "ORR-008");
  issue({...race,sessions:[{...session,bracket:"missing"}]}, "ORR-009");
  issue({...full,progressions:[{participant:"a",reason:"seed",to:{session:"missing"}}]}, "ORR-006");
  issue({...full,progressions:[{participant:"a",reason:"seed",to:{session:"q",heat:"other"}}]}, "ORR-007");
  issue({...race,participants:[{id:"a",orgs:{team:"unknown"}}]}, "ORR-010");
  const relay = structuredClone(require("../examples/fpv-team-relay.orr.json"));
  const row = relay.sessions.flatMap(s => s.heats).flatMap(h => h.entries).find(e => e.stints?.length);
  relay.participants.push({id:"outsider", name:"Visitor"});
  row.stints[0].member = "outsider";
  issue(relay, "ORR-021");
});

test("timing discrepancies warn without rewriting the timing evidence", () => {
  const d = structuredClone(full);
  const e = d.sessions[0].heats[0].entries[0];
  e.lap_count = 8;
  e.marks = {best_2_consecutive:40};
  const before = structuredClone(d);
  const {warnings,valid} = orr.inspect(d);
  assert.equal(valid, true);
  assert.deepEqual(warnings.map(s => s.slice(0,7)), ["ORR-030","ORR-031"]);
  assert.deepEqual(d, before);
  e.laps[1] = {time:11,valid:false};
  assert.deepEqual(orr.inspect(d).warnings, []);
  e.stints = [{lap_from:2,lap_to:1}];
  issue(d, "ORR-022");
  e.stints = [{lap_from:1,lap_to:2},{lap_from:2,lap_to:3}];
  issue(d, "ORR-023");
  e.stints = [{lap_from:1,lap_to:9}];
  issue(d, "ORR-025");
  e.stints = [];
  e.pit_stops = [{lap:9}];
  issue(d, "ORR-027");
});

test("season references, awards and totals are checked independently in every series", () => {
  const d = structuredClone(season);
  d.series[0].standings[0].entries[0].points = 98;
  const result = orr.inspect(d);
  assert.equal(result.valid, true);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /ORR-051.*cup:/);
  d.standings[0].entries[0].by_round.wrong = 1;
  issue(d, "ORR-050");
  const awards = structuredClone(require("../examples/example-league-2026.season.orr.json"));
  awards.champions[0].class = "other";
  issue(awards, "ORR-004");
  for (const field of ["participants","classes"]) {
    const club = structuredClone(require("../examples/example-league-2026.season.orr.json"));
    club[field].push(club[field][0]);
    issue(club, "ORR-001");
  }
  const ratings = structuredClone(require("../examples/kart-sprint-ratings.orr.json"));
  ratings.ratings[0].primary = "missing";
  issue(ratings, "ORR-043");
});

test("calendar validation rejects impossible dates and accepts leap days", () => {
  for (const [date, valid] of [["2026-02-29",false],["2024-02-29",true],["2025-13-01",false]]) {
    assert.equal(orr.validate({...race,event:{...race.event,date}}).valid, valid);
    assert.equal(orr.validate({...season,season:{id:"s",start:date}}).valid, valid);
  }
});

test("inline extension schemas validate original values and URL declarations remain offline", () => {
  const d = orr.declareExtension(structuredClone(race), "x-id", {about:"ID", schema:{type:"integer"}});
  d.participants[0]["x-id"] = "1";
  issue(d, "ORR-071");
  d.participants[0]["x-id"] = 1;
  d["x-label"] = "unknown";
  assert.ok(orr.inspect(d).warnings.some(warning => /^ORR-070/u.test(warning)));
  d.extensions["x-label"] = {about:"label",schema:"https://example.invalid/label.json"};
  assert.deepEqual(orr.inspect(d), {valid:true,errors:[],warnings:["ORR-090 Race sprint lists participants but has no results"]});
  d.extensions["x-id"].schema = {$ref:"#"};
  issue(d, "ORR-071");
});

test("file writer checks before opening the destination and preserves UTF-8", async t => {
  const path = temporary(t)("record.orr.json");
  const doc = {...race,note:"Café"};
  assert.deepEqual(await writeFile(path, doc), ["ORR-090 Race sprint lists participants but has no results"]);
  for (const invalid of [{...race,participants:[null]}, {...race,"x-test":NaN}, []]) {
    await assert.rejects(writeFile(path, invalid));
    assert.equal(fs.readFileSync(path,"utf8"), JSON.stringify(doc,null,2)+"\n");
  }
});

test("private registration checks use event IDs regardless of file order", async t => {
  const path = temporary(t)("club.entries.orr.json");
  const doc = structuredClone(entries);
  doc.entries[0].participant = "unknown";
  doc.entries[0].paid = false;
  await writeFile(path, doc);
  const [result, relay] = await checkFiles([path, "examples/fpv-team-relay.orr.json"]);
  assert.equal(relay.valid, true);
  assert.match(result.errors[0], /ORR-061/);
  assert.match(result.warnings[0], /ORR-062/);
  doc.entries.push(doc.entries[0]);
  issue(doc, "ORR-060");
});

test("batch CLI reports malformed files and still checks later records", t => {
  const path = temporary(t);
  const rows = ["null", '{"orr":"0.5","event":{"id":"r"},"participants":[null]}', '{"orr":"0.5","event":{"id":"r"},"participants":42}',
    '{"kind":{"toString":null}}', JSON.stringify(race).replace('"sprint"', '1e900'), 'NaN', Buffer.from([255]),
    JSON.stringify({...race, participants:[{id:"a"}]})];
  const paths = rows.map((text,i) => {
    const file = path(i+".orr.json");
    fs.writeFileSync(file,text);
    return file;
  });
  const cli = "tools/validate.js";
  const result = spawnSync(process.execPath,[cli,"--summary","--warnings",...paths],{encoding:"utf8"});
  assert.equal(result.status,1,result.stderr);
  assert.ok(result.stdout.includes("1 of " + rows.length + " files pass"));
  assert.match(result.stdout,/ORR-013/);
  assert.match(result.stdout,/\/participants\/0/);
  assert.match(execFileSync(process.execPath,[cli,"--list-checks"],{encoding:"utf8"}),/ORR-082/);
});
