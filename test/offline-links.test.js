"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {normalize} = require("../lib/records.js");
const {ruleReference} = require("../lib/rules.js");
const {offlineLinks} = require("../lib/offline-links.js");
const edition = require("../examples/hillside.rules.orr.json");

const race = normalize({
  orr:"0.10", id:"sprint", name:"Saturday Sprint", results:[{name:"Example Racer", position:1}]
});
const season = {
  orr:"0.10", kind:"season", calendar:{id:"cup", name:"Sprint Cup"}, season:{id:"spring"},
  rounds:[
    {id:"one", event:"sprint", status:"run", results:[{class:"open", classification:"finish"}]},
    {id:"two", status:"planned"},
    {id:"three", event:"old-race", status:"moved"},
    {id:"four", event:"rain-out", status:"cancelled"}
  ]
};
const registry = {
  orr:"0.10", kind:"racers", id:"club",
  racers:[
    {id:"club:1", entries:[{race:"sprint", participant:"p1", basis:"Club records"}]},
    {id:"club:2"}
  ],
  splits:[{
    from:"club:1", into:"club:2", reason:"Shared timing account",
    entries:[{race:"sprint", participant:"p1"}]
  }]
};
const interpretation = {
  orr:"0.10", kind:"interpretation", by:"Example Club", date:"2026-03-10",
  about:{race:"sprint"}, orders:[{kind:"finish", method:"Posted podium", complete:false, entries:[]}]
};
const snapshot = {
  event:"sprint", fingerprint:"0".repeat(64), participants:1, sessions:0,
  heats:0, lap_times:0, classifications:1
};
const catalogue = {
  orr:"0.10", kind:"catalogue", races:[
    {id:"sprint-catalogue-key", record:{path:"races/sprint.orr.json"}, snapshot},
    {id:"mirror", record:{url:"https://example.test/race"}, snapshot},
    {id:"program", name:"Race mentioned in a program"}
  ]
};
const archive = entries => new Map(entries.map(([path, doc]) => [path, normalize(doc)]));

test("offline links resolve exact IDs, typed names, relative paths, and rule editions", async () => {
  const pin = await ruleReference(edition);
  const records = archive([
    ["sub/races/sprint.orr.json", race],
    ["sub/catalogue.orr.json", catalogue],
    ["event.orr.json", {orr:"0.10", kind:"event", id:"sprint", name:"Sprint Festival"}],
    ["season.orr.json", {...season, rule_ref:pin}],
    ["rule.orr.json", edition],
    ["rule-next.orr.json", {...edition, version:"next"}],
    ["sub/collection.orr.json", registry],
    ["interpretation.orr.json", interpretation],
    ["season-interpretation.orr.json", {...interpretation, about:{season:{calendar:"cup", season:"spring"}}}],
    ["legacy-interpretation.orr.json", {...interpretation, about:{season:"cup/spring"}}],
    ["name-only.orr.json", {...interpretation, about:{name:"Only the printed label survives"}}]
  ]);
  const before = structuredClone(records);
  assert.deepEqual(await offlineLinks(records), []);
  assert.deepEqual(records, before);
});

test("offline links flag a missing active race, explicit result source, or exact rule edition", async () => {
  const rule_ref = await ruleReference(edition);
  const rounds = [
    ...season.rounds,
    {id:"missing", event:"missing-race", status:"run"},
    {id:"broken", event:"sprint", results:[{class:"open", session:"missing-session"}]}
  ];
  const raced = archive([
    ["season.orr.json", {...season, rounds, rule_ref}],
    ["moved/race.orr.json", race]
  ]);
  const issues = await offlineLinks(raced);
  assert.equal(issues.length, 3);
  assert.match(issues[0], /season\.orr\.json: Missing race.*missing-race/);
  assert.match(issues[1], /Round broken.*missing session missing-session/);
  assert.match(issues[2], /Missing rules edition: hillside-cup 2026\.1/);
  raced.set("edited-rules.orr.json", {...edition, note:"Edited without changing the edition"});
  assert.match((await offlineLinks(raced)).at(-1), /Changed rules content/);
});

test("a saved calculation resolves its listed rules without running an engine", async () => {
  const rule = await ruleReference(edition);
  const board = {
    orr:"0.10", kind:"leaderboard", id:"points", name:"Sprint Points", participants:[],
    standings:[{published:false, entries:[]}],
    calculation:{
      engine:"example:results",
      inputs:[{kind:"race", id:"sprint", fingerprint:snapshot.fingerprint}],
      rules:[rule]
    }
  };
  const files = archive([["points.orr.json", board], ["rule.orr.json", edition]]);
  assert.deepEqual(await offlineLinks(files), []);
  files.delete("rule.orr.json");
  assert.deepEqual(await offlineLinks(files), ["Missing rules edition: hillside-cup 2026.1"]);
});

test("registry entry and split links use exact race-local participant IDs", async () => {
  const broken = structuredClone(registry);
  broken.racers[0].entries[0].participant = "Example Racer";
  broken.splits[0].entries[0].race = "Saturday Sprint";
  const issues = await offlineLinks(archive([
    ["race.orr.json", race], ["registry.orr.json", broken]
  ]));
  assert.equal(issues.length, 2);
  assert.match(issues[0], /Missing participant Example Racer in race sprint/);
  assert.match(issues[1], /Missing race Saturday Sprint for racer registry link/);
});

test("offline links flag duplicate record identities and canonical racer IDs", async () => {
  const issues = await offlineLinks(archive([
    ["race.orr.json", race],
    ["copy/race.orr.json", {...race, event:{...race.event, name:"Renamed"}}],
    ["registry.orr.json", registry],
    ["copy/registry.orr.json", {orr:"0.10", kind:"racers", id:"club", racers:[{id:"club:2"}]}]
  ]));
  assert.equal(issues.length, 3);
  assert.match(issues[0], /copy\/race.*Duplicate race ID sprint.*at race.orr.json/);
  assert.match(issues[1], /Duplicate racers ID club/);
  assert.match(issues[2], /Duplicate racer ID club:2/);
});

test("catalogue links check the exact member location and stable snapshot identity", async () => {
  const records = archive([
    ["sprint.orr.json", race],
    ["sub/another.orr.json", {...race, event:{...race.event, id:"another"}}],
    ["sub/catalogue.orr.json", {...catalogue, races:[
      {id:"old", record:{path:"sprint.orr.json"}, snapshot},
      {id:"wrong", record:{path:"another.orr.json"}, snapshot},
      {id:"zip", record:{path:"legacy.orr.zip", member:"sprint.orr.json"}, snapshot},
      {id:"unavailable", record:{url:"https://example.test/unavailable"}, snapshot:{...snapshot, event:"absent"}},
      {id:"unknown", record:{url:"https://example.test/unknown"}}
    ]}]
  ]);
  const issues = await offlineLinks(records);
  assert.deepEqual(issues, [
    "sub/catalogue.orr.json: Catalogue entry old: missing race at sub/sprint.orr.json",
    "sub/catalogue.orr.json: Catalogue entry wrong: snapshot event sprint differs from race another at sub/another.orr.json",
    "sub/catalogue.orr.json: Catalogue entry zip: missing race at sub/legacy.orr.zip/sprint.orr.json",
    "sub/catalogue.orr.json: Catalogue entry unavailable: missing local race absent",
    "sub/catalogue.orr.json: Catalogue entry unknown: missing local race identity for URL"
  ]);
});

test("interpretations resolve their target by typed ID with or without a published name", async () => {
  const issues = await offlineLinks(archive([
    ["race.orr.json", race],
    ["event.orr.json", {orr:"0.10", kind:"event", id:"festival", name:"Sprint Festival"}],
    ["season.orr.json", season],
    ["race-interpretation.orr.json", {...interpretation, about:{race:"festival", name:"Saturday Sprint"}}],
    ["season-interpretation.orr.json", {...interpretation, about:{season:{calendar:"other", season:"spring"}}}]
  ]));
  assert.deepEqual(issues, [
    "race-interpretation.orr.json: Interpretation references missing race festival",
    "season-interpretation.orr.json: Interpretation references missing season other/spring"
  ]);
});
