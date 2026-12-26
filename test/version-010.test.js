"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const orr = require("open-race-record/data");

const race = {
  orr:"0.10",
  event:{id:"sprint", ids:{league:"race-1"}},
  participants:[{id:"p", name:"Pilot"}],
  classes:[{id:"open", name:"Open"}]
};

test("ORR 0.10 retains the 0.8 and 0.9 race semantics", () => {
  const doc = {
    ...race,
    field_size:1,
    field_size_evidence:{basis:"entrants", value:1, source:{url:"https://example.org/results"}}
  };
  assert.deepEqual(orr.read(orr.write(doc)), doc);
  const invalid = {...doc, field_size:2};
  assert.ok(orr.validate(invalid).errors.some(message => message.startsWith("ORR-097 ")));
  assert.equal(orr.validate({...doc, orr:"0.8"}).valid, false);
  assert.equal(orr.validate({...doc, orr:"0.010"}).valid, false);
  assert.equal(orr.validate({...doc, orr:"0.15"}).valid, false);
});

test("ORR 0.11 upgrades events and calculated leaderboards while preserving their data", () => {
  const records = [
    require("../examples/harbor-festival/cup.event.orr.json"),
    require("../examples/harbor-archive/ratings.leaderboard.orr.json")
  ];
  for (const original of records) {
    const upgraded = {...original, orr:"0.14"};
    assert.deepEqual(orr.upgrade(original), upgraded);
    assert.deepEqual(orr.read(orr.write(upgraded)), upgraded);
    assert.deepEqual(orr.read(orr.write(original)), original);
  }
});

test("ORR 0.10 catalogue refresh retains race identifiers and class names", async () => {
  const catalogue = {
    orr:"0.10",
    kind:"catalogue",
    races:[{id:"sprint", record:{path:"sprint.orr.json"}}]
  };
  const records = [["sprint", {record:race}]];
  const current = await orr.refreshCatalogue(catalogue, records);
  assert.deepEqual(current.races[0].snapshot.ids, race.event.ids);
  assert.deepEqual(current.races[0].snapshot.classes, ["Open"]);
  const older = await orr.refreshCatalogue({...catalogue, orr:"0.8"}, records);
  assert.deepEqual(older.races[0].snapshot.ids, race.event.ids);
  assert.equal(older.races[0].snapshot.classes, undefined);
});

test("season collection version follows its newest member", async () => {
  const season = {
    orr:"0.9", kind:"season", calendar:{id:"club", name:"Club"}, season:{id:"cup"},
    rounds:[{id:"one", event:"sprint", status:"run"}, {id:"two", event:"hill", status:"run"}]
  };
  const olderRace = {...race, orr:"0.8", event:{id:"hill"}};
  const archive = await orr.writeSeason({season, races:[race, olderRace]});
  const restored = await orr.readSeason(archive);
  assert.equal(restored.manifest.orr, "0.10");
  assert.deepEqual(restored.races.map(record => record.orr), ["0.10", "0.8"]);
});

test("ORR 0.10 compact results and race history round trip", async () => {
  const compact = {orr:"0.10", id:"sprint", results:[{name:"Pilot", position:1}]};
  const compactText = orr.write(compact);
  assert.deepEqual(JSON.parse(compactText), compact);
  const expanded = orr.read(compactText);
  assert.equal(expanded.orr, "0.10");
  assert.equal(expanded.classifications[0].entries[0].position, 1);
  const bundle = await orr.startHistory(race);
  const restored = await orr.readHistory(await orr.writeHistory(bundle));
  assert.deepEqual(restored.record, race);
  assert.equal(restored.history.orr, "0.10");
});

test("event history tracks its top-level ID", async () => {
  const event = {orr:"0.10", kind:"event", id:"cup", name:"Club Cup"};
  const bundle = await orr.startHistory(event);
  const updated = {...event, name:"Spring Club Cup"};
  const metadata = {by:"Organizer", action:"rename", at:"2026-01-02T12:00:00Z", reason:"Clarify the event name"};
  const edited = await orr.appendRevision(bundle, updated, {...metadata, expectedHead:bundle.head});
  const restored = await orr.readHistory(await orr.writeHistory(edited));
  assert.deepEqual(restored.record, updated);
  assert.deepEqual(await orr.atRevision(restored, bundle.head), event);
  await assert.rejects(orr.appendRevision(edited, {...updated, id:"new-cup"}, {...metadata, expectedHead:edited.head}), /identity/i);
});

test("ORR 0.10 split meets and racer registries retain their version", async () => {
  const registry = {orr:"0.10", kind:"racers", id:"club", racers:[{id:"club:pilot", name:"Pilot"}]};
  for (const [record, split, open] of [[race, orr.splitMeet, orr.openMeet],
    [registry, orr.splitRegistry, orr.openRegistry]]) {
    const parts = await split(record);
    const restored = await (await open(parts)).assemble();
    assert.equal(restored.orr, "0.10");
  }
});

test("start and finish times need ORR 0.13, and upgrading adds nothing", () => {
  const at = "2026-06-13T14:16+02:00";
  const timed = {orr:"0.13", event:{id:"r", start_time:at}, participants:[],
    sessions:[{id:"s", kind:"main", start_time:at, end_time:at, heats:[{id:"h", end_time:"2026-06-13T14:16", entries:[]}]}]};
  assert.deepEqual(orr.read(orr.write(timed)), timed);
  assert.equal(orr.validate({...timed, orr:"0.12"}).valid, false);
  const {start_time, ...event} = timed.event;
  const older = {...timed, orr:"0.12", event, sessions:[{id:"s", kind:"main", start_time:at, heats:[]}]};
  assert.deepEqual(orr.upgrade(older,{to:"0.14"}), {...older, orr:"0.14"});
});
