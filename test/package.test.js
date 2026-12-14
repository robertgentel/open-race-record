"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {zipSync, unzipSync} = require("fflate");
const orr = require("open-race-record");
const season = require("../examples/example-league-2026.season.orr.json");
const race = {orr:"0.4", event:{id:"open"}, participants:[{id:"one"}]};

test("viewer and module exports agree", async () => {
  const esm = await import("open-race-record");
  assert.equal(esm.renderHTML, require("open-race-record/viewer").renderHTML);
  assert.equal(esm.version, require("../package.json").version);
  assert.equal(esm.read, orr.read);
});

test("all repository examples round trip", () => {
  for (const name of fs.readdirSync("examples").filter(name => name.endsWith(".json"))) {
    const input = fs.readFileSync("examples/" + name);
    assert.deepEqual(orr.read(orr.write(orr.read(input))), JSON.parse(input));
  }
});

test("partial records retain extensions and declarations", () => {
  const doc = orr.declareExtension({...race, "x-test":false}, "x-test", {about:"Test flag"});
  assert.equal(orr.getExtension(orr.read(orr.write(doc)), "x-test"), false);
  assert.equal(race.extensions, undefined);
  assert.throws(() => orr.declareExtension(doc, "flag", {}));
});

test("reject invalid records and unsupported versions", () => {
  for (const doc of [null, {}, {...race, event:{}}, {...race, kind:"unknown"}, {...race, orr:"0.5"}]) {
    assert.equal(orr.validate(doc).valid, false);
    assert.throws(() => orr.write(doc));
  }
  assert.throws(() => orr.write({...race, "x-time":NaN}));
});

test("season archives preserve race order and verify manifest contents", async () => {
  const races = [race, {...race, event:{id:"final"}}];
  const bytes = await orr.writeSeason({season, races});
  const result = await orr.readSeason(bytes);
  assert.deepEqual(result.season, season);
  assert.deepEqual(result.races, races);
  const files = unzipSync(bytes);
  await assert.rejects(orr.readSeason(zipSync({...files, "../escape":bytes})), /path/);
  await assert.rejects(orr.readSeason(zipSync({...files, "extra":bytes})), /unlisted/);
  files["races/1.orr.json"][0] ^= 1;
  await assert.rejects(orr.readSeason(zipSync(files)), /changed/);
});

test("private entries cannot be bundled as races", async () => {
  const entries = require("../examples/fpv-team-relay.entries.orr.json");
  await assert.rejects(orr.writeSeason({season, races:[entries]}), /Expected race/);
});

test("optional scoring extensions validate selectors, field points and drop rounding", () => {
  const doc = structuredClone(season);
  doc.rounds[0]["x-ore-results"] = [{class:"open", session:"final"}];
  const points = {from:"finish", "x-ore-field-points":{participation:1,per_beaten:1,podium:[5,3,1]},
    "x-ore-use-position":["dns"]};
  const counting = {"x-ore-drop-fraction":{numerator:1,denominator:3,rounding:"floor"}};
  doc.scoring = {points,counting};
  assert.deepEqual(orr.read(orr.write(doc)),doc);
  for (const edit of [
    d => d.scoring.points.by_position=[1],
    d => d.scoring.points.dns=0,
    d => d.scoring.counting.best=4,
    d => d.scoring.counting["x-ore-drop-fraction"].numerator=3,
    d => d.rounds[0]["x-ore-results"][0].class="missing",
    d => d.rounds[0]["x-ore-results"].push({class:"open",session:"other"}),
    d => d.scoring.counting["x-ore-drop-fraction"].denominator=0,
    d => delete d.scoring.counting["x-ore-drop-fraction"].rounding,
    d => d.rounds[0]["x-ore-results"][0].classification="other"
  ]) {
    const bad=structuredClone(doc);
    edit(bad);
    assert.equal(orr.validate(bad).valid,false);
  }
});

test("interpretations preserve independent attribution and partial results", () => {
  const doc = {orr:"0.4", kind:"interpretation", by:"Club", date:"2026-12-14", about:{race:"open"},
    orders:[{kind:"speed", method:"Video review", complete:false, entries:[{position:1,name:"<tag>",mark:0}]}]};
  assert.deepEqual(orr.read(orr.write(doc)),doc);
  const html = orr.renderHTML(doc);
  assert.match(html,/Partial/);
  assert.match(html,/&lt;tag&gt;/);
  assert.doesNotMatch(html,/<tag>/);
  assert.equal(orr.validate({...doc,by:""}).valid,false);
  assert.equal(orr.validate({...doc,orders:[{...doc.orders[0],entries:[{position:1}]}]}).valid,false);
});
