"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {upgrade, read, write, validate} = require("../lib/records.js");
const timed = require("./fixtures/early/timed-heat-0.2.orr.json");
const points = require("./fixtures/early/points-tie-0.3.orr.json");
const tiers = require("./fixtures/early/skill-tiers-0.3.orr.json");

test("explicit early upgrades preserve published results, timing cells, ties and gaps", () => {
  for (const original of [timed, points, tiers]) {
    const before = structuredClone(original);
    assert.throws(() => read(JSON.stringify(original)), /ORR-079/);
    assert.equal(validate(original).valid, false);
    const race = upgrade(original);
    assert.equal(race.orr, "0.10");
    assert.deepEqual(read(write(race)), race);
    assert.deepEqual(upgrade(race), race);
    assert.deepEqual(race.classifications, before.classifications);
    assert.deepEqual(race.participants, before.participants);
    assert.deepEqual(race.sessions[0].heats, before.sessions[0].heats);
    race.participants[0].callsign = "Edited";
    assert.deepEqual(original, before);
  }
});

test("an ordered skill tier stays distinct from unordered categories", () => {
  const doc = structuredClone(tiers);
  doc.classes[0].divisions = ["Junior", "Expert"];
  const race = upgrade(doc);
  assert.deepEqual(race.classes[0].division_order, ["Pro", "Expert", "Open"]);
  assert.deepEqual(race.classes[0].divisions, ["Pro", "Expert", "Open", "Junior"]);
  assert.deepEqual(race.sessions.map(s=>s.division), ["Pro", "Expert", "Open"]);
  assert.ok(race.sessions.every(s=>!("tier" in s)));
  assert.deepEqual(race.classifications[0].entries.map(e=>e.position), [1,2,10,11,19,20]);
  assert.equal(race.classifications[0].division, undefined);
  doc.classes[0].division_order = ["Expert"];
  assert.throws(() => upgrade(doc), /Both tiers/);
});

test("empty cells and opaque extensions survive without guessing a callsign", () => {
  const doc = structuredClone(timed);
  doc.extensions = {"x-orr-legacy":{about:"Timer data"}};
  doc.participants[0] = {id:"p1", callsign:"", "x-orr-legacy":{tier:"Sport",side:"losers"}};
  doc.sessions[0].heats[0].side = "losers";
  const race = upgrade(doc);
  assert.deepEqual(race.participants[0], {
    id:"p1", "x-orr-legacy":{tier:"Sport",side:"losers"}, "x-orr-legacy-2":{callsign:""}
  });
  assert.equal(race.sessions[0].heats[0].side, "elimination");
  assert.deepEqual(read(write(race)), race);
});

test("early seasons migrate their calendar while event series stay intact", () => {
  const season = {orr:"0.3",kind:"season",series:{id:"league",name:"League"},
    season:{id:"winter"},rounds:[{id:"one",event:"first"}]};
  const {series,...other} = season;
  assert.deepEqual(upgrade(season), {...other,orr:"0.10",calendar:series});
  assert.throws(()=>upgrade({...season,calendar:series}), /series/);
  const race = structuredClone(points);
  race.event.series = "Winter League";
  assert.equal(upgrade(race).event.series, race.event.series);
});

test("a draft cannot bypass reference checks or convert an unrelated record", () => {
  const doc = structuredClone(points);
  doc.classifications[0].entries[0].participant = "absent";
  assert.throws(()=>upgrade(doc), /ORR-/);
  assert.throws(()=>upgrade({...timed,kind:"rules"}), /early full race/);
  assert.throws(()=>upgrade({...timed,orr:"0.1"}), /ORR-079/);
});
