"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const {createHash} = require("node:crypto");
const {mkdtemp, readFile, rm, writeFile} = require("node:fs/promises");
const {join} = require("node:path");
const {tmpdir} = require("node:os");
const {zipSync, unzipSync} = require("fflate");
const tools = require("open-race-record/tools");

const race = {orr:"0.8", event:{id:"test-event"}, participants:[]};
const registry = {orr:"0.8", kind:"racers", racers:[
  {id:"fiction:public", entries:[{race:"test-event", participant:"p1"}]},
  {id:"fiction:withheld", private:true, entries:[{race:"test-event", participant:"p2"}]}
]};
const encoded = value => Buffer.from(JSON.stringify(value));

async function temp(t) {
  const path = await mkdtemp(join(tmpdir(), "orr-reference-"));
  t.after(() => rm(path, {recursive:true, force:true}));
  return path;
}

test("pack local ORR bytes and verify both directory and ZIP forms", async t => {
  const dir = await temp(t);
  const raceBytes = encoded(race);
  await writeFile(join(dir, "race.orr.json"), raceBytes);
  const zip = await tools.packCollection(dir, {id:"test"});
  const packed = unzipSync(zip);
  assert.deepEqual(Buffer.from(packed["race.orr.json"]), raceBytes);
  await writeFile(join(dir, "collection.orr.json"), packed["collection.orr.json"]);
  for (const input of [dir, zip]) {
    const result = await tools.verifyCollection(input);
    assert.equal(result.manifest.id, "test");
    assert.deepEqual(result.records.get("race.orr.json"), race);
  }
  await writeFile(join(dir, "unlisted.orr.json"), raceBytes);
  await assert.rejects(tools.verifyCollection(dir), /Unlisted collection files/);
  packed["race.orr.json"] = encoded({...race, event:{id:"changed"}});
  await assert.rejects(tools.verifyCollection(zipSync(packed)), /Missing or changed file/);
  await assert.rejects(tools.packCollection(new Map([["../race.orr.json", raceBytes]]), {id:"test"}), /Invalid collection path/);
});

test("report duplicate system IDs across an otherwise valid collection", async () => {
  const first = {...race, event:{id:"race-one", ids:{livefpv:"fictional"}}};
  const second = {...race, event:{id:"race-two", ids:{livefpv:"fictional"}}};
  const zip = await tools.packCollection(new Map([
    ["one.orr.json", encoded(first)], ["two.orr.json", encoded(second)]
  ]), {id:"test"});
  const {records, warnings} = await tools.verifyCollection(zip);
  assert.equal(records.size, 2);
  assert.ok(warnings.some(warning => warning.includes("livefpv")));
});

test("keep current correction trails out of collections and public projections", async () => {
  const changes = {orr:"0.11", kind:"changes", id:"title-correction", reason:"Restore the published title",
    by:"Director", at:"2026-06-10T12:00:00Z",
    operations:[{op:"add", race:"test-event", path:["event", "name"], value:"Club Race"}]};
  const history = {orr:"0.11", kind:"history", id:"trail", originals:[race], changes:[changes]};
  for (const doc of [changes, history]) {
    const path = doc.kind + ".orr.json";
    const bytes = encoded(doc);
    assert.throws(() => tools.redactedCopy(doc), /private prior values/);
    await assert.rejects(tools.packCollection(new Map([[path, bytes]]), {id:"test"}), /private prior values/);
    const manifest = {orr:"0.11", kind:"collection", id:"test", files:[
      {path, kind:doc.kind, id:doc.id, sha256:createHash("sha256").update(bytes).digest("hex")}
    ]};
    await assert.rejects(tools.verifyCollection(new Map([[path, bytes],
      ["collection.orr.json", encoded(manifest)]])), /private prior values/);
  }
});

test("verify a nested collection against its own manifest", async () => {
  const inner = await tools.packCollection(new Map([["race.orr.json", encoded(race)]]), {id:"inner"});
  const directoryEntries = new Map(Object.entries(unzipSync(inner)).map(([path, bytes]) => ["inner/" + path, bytes]));
  const outer = await tools.packCollection(directoryEntries, {id:"outer"});
  const {manifest, records} = await tools.verifyCollection(outer);
  assert.equal(manifest.files[0].kind, "collection");
  assert.equal(manifest.files[0].id, "inner");
  assert.deepEqual(records.get("inner/race.orr.json"), race);
});

test("0.9 collection manifests accept nested 0.9 records and enforce version boundaries", async () => {
  const record = {...race, orr:"0.9"};
  const inner = await tools.packCollection(new Map([["race.orr.json", encoded(record)]]), {id:"inner"});
  const contents = unzipSync(inner);
  const outer = await tools.packCollection(new Map(Object.entries(contents).map(([path, bytes]) =>
    ["inner/" + path, bytes])), {id:"outer"});
  const {manifest, records} = await tools.verifyCollection(outer);
  assert.equal(manifest.orr, "0.9");
  assert.deepEqual(records.get("inner/race.orr.json"), record);
  const original = JSON.parse(Buffer.from(contents["collection.orr.json"]));
  for (const [orr, reason] of [["0.8", /predates/], ["0.15", /Invalid collection manifest/]]) {
    contents["collection.orr.json"] = encoded({...original, orr});
    await assert.rejects(tools.verifyCollection(zipSync(contents)), reason);
  }
});

test("use only explicit merge and split decisions", () => {
  const merged = tools.mergeRacers(registry, {from:"fiction:old", into:"fiction:public", reason:"Same fictional account"});
  assert.equal(merged.merges[0].from, "fiction:old");
  assert.equal(registry.merges, undefined);
  assert.throws(() => tools.mergeRacers(registry, {from:"fiction:old", into:"fiction:missing", reason:"Unknown target"}), /Unknown merge target/);
  const split = tools.splitRacers(registry, {
    from:"fiction:public", into:"fiction:withheld", reason:"Shared fictional timing account",
    entries:[{race:"test-event", participant:"p1"}]
  });
  assert.deepEqual(split.racers, registry.racers);
  assert.equal(split.splits[0].entries[0].participant, "p1");
});

test("make a public registry and redact linked race rows without reranking", () => {
  const merged = tools.mergeRacers(registry, {from:"fiction:alias", into:"fiction:withheld", reason:"Fictional decision"});
  const publicRegistry = tools.redactedCopy(merged);
  assert.deepEqual(publicRegistry.racers.map(r => r.id), ["fiction:public"]);
  assert.deepEqual(publicRegistry.merges, []);
  const input = {...race, event:{...race.event, sources:[
    {url:"https://example.org/withheld", archive:"https://example.org/archive", visibility:"private"},
    {url:"https://example.org/official", visibility:"public"}
  ]}, participants:[{id:"p1"}, {id:"p2", ref:"fiction:alias"}], classifications:[{
    id:"finish", kind:"official", published:true, source:"https://example.org/archive",
    entries:[{participant:"p2", position:1}, {participant:"p1", position:2}]
  }]};
  const copy = tools.redactedCopy(input, {registry:merged});
  assert.deepEqual(copy.event.sources, [input.event.sources[1]]);
  assert.equal(copy.classifications[0].source, undefined);
  assert.deepEqual(copy.participants, [{id:"p1"}]);
  assert.deepEqual(copy.classifications[0].entries, [{participant:"p1", position:2}]);
  assert.equal(input.event.sources.length, 2);
  assert.equal(tools.validate(copy).valid, true);
});

test("refresh a catalogue from an exact member and preserve remote snapshots", async t => {
  const dir = await temp(t);
  const zip = await tools.packCollection(new Map([["race.orr.json", encoded(race)]]), {id:"test"});
  await writeFile(join(dir, "test.zip"), zip);
  const remote = {id:"remote", record:{url:"https://example.org/remote.orr.json"}};
  const path = join(dir, "catalogue.orr.json");
  await writeFile(path, encoded({orr:"0.8", kind:"catalogue", id:"test", races:[
    {id:"local", record:{path:"test.zip", member:"race.orr.json"}}, remote
  ]}));
  const result = await tools.refreshCatalogueFile(path);
  assert.equal(result.races[0].snapshot.event, race.event.id);
  assert.deepEqual(result.races[1], remote);
});

test("orr CLI upgrades, validates and protects an existing output", async t => {
  const dir = await temp(t);
  const input = join(dir, "old.orr.json");
  const output = join(dir, "new.orr.json");
  await writeFile(input, encoded({...race, orr:"0.7"}));
  const run = (...args) => spawnSync(process.execPath, [join(__dirname, "../tools/orr.js"), ...args], {encoding:"utf8"});
  const upgraded = run("upgrade", input, output);
  assert.equal(upgraded.status, 0, upgraded.stderr);
  assert.equal(JSON.parse(await readFile(output)).orr, "0.14");
  const checked = run("validate", output);
  assert.equal(checked.status, 0, checked.stderr);
  assert.match(checked.stdout, /1 of 1 files pass/);
  assert.equal(run("redacted-copy", input, output).status, 1);
  assert.equal(JSON.parse(await readFile(output)).orr, "0.14");
});

test("a private racer reference wins over a public entry link without guessing from names", () => {
  const input = {...race,orr:"0.14",participants:[
    {id:"p1",ref:"fiction:withheld",name:"Finch"},
    {id:"p2",ref:"fiction:public",name:"Finch"},
    {id:"fiction:withheld",name:"Finch",birth_date:"2009-01-01",hometown:"Valley"}
  ], classifications:[{id:"final",kind:"finish",published:true,entries:[
    {participant:"p1",position:1},{participant:"p2",position:2},{participant:"fiction:withheld",position:3}
  ]}]};
  const copy = tools.redactedCopy(input,{registry});
  assert.deepEqual(copy.participants,[input.participants[2]]);
  assert.deepEqual(copy.classifications[0].entries,[input.classifications[0].entries[2]]);
  assert.deepEqual(tools.redactedCopy(input),input);
});

test("nested private marks win over repeated public citations in either order", () => {
  const url = "https://example.org/results";
  const other = {url:url + "-2"};
  for (const sources of [[{url,visibility:"public"},other],[other,{url}]]) {
    const input = {...race,event:{...race.event,sources},
      "x-extra":{rows:[{source:{url,visibility:"private"}},{private:true,name:"Hidden"}],
        grids:[[{visibility:"private"},1]],details:{private:true},note:url,keep:{private:false}}};
    const copy = tools.redactedCopy(input);
    assert.deepEqual(copy.event.sources,[other]);
    assert.deepEqual(copy["x-extra"],{rows:[{}],grids:[[1]],note:url,keep:{private:false}});
    assert.equal(input.event.sources.length,2);
  }
});

function redactHeat(fields) {
  const input = {...race,orr:"0.14",participants:[{id:"p1"},{id:"p2"},{id:"p3"}],
    sessions:[{id:"s",kind:"final",heats:[{id:"h",entries:[],...fields}]}]};
  const copy = tools.redactedCopy(input,{registry});
  assert.doesNotMatch(JSON.stringify(copy),/"p2"/);
  return copy.sessions[0].heats[0];
}

test("redacting a sprint keeps points paired with their original finishers", () => {
  const order = ["p1","p2","p3"];
  const heat = redactHeat({sprints:[{order,points:[5,3,1]},{order},{order,points:[5,3]}]});
  assert.deepEqual(heat.sprints,[
    {order:["p1","p3"],points:[5,1]}, {order:["p1","p3"]}, {order:["p1","p3"],points:[5]}
  ]);
  assert.deepEqual(order,["p1","p2","p3"]);
});

test("race control keeps the incident and only the remaining people", () => {
  const heat = redactHeat({race_control:[{kind:"red-flag",participants:["p1","p2"]},{kind:"restart"}]});
  assert.deepEqual(heat.race_control,[{kind:"red-flag",participants:["p1"]},{kind:"restart"}]);
});

test("a season without local participants uses registry IDs for champions and standings members", () => {
  const input = {orr:"0.14",kind:"season",calendar:{id:"club",name:"Club"},season:{id:"spring"},rounds:[],
    organizations:[{id:"team",kind:"team",name:"North"}],
    champions:[{participant:"fiction:withheld"},{participant:"fiction:public"}],
    standings:[{published:true,scope:"team",entries:[{org:"team",position:1,members:["fiction:withheld","fiction:public"]}]}]};
  const copy = tools.redactedCopy(input,{registry});
  assert.deepEqual(copy.champions,[{participant:"fiction:public"}]);
  assert.deepEqual(copy.standings[0].entries,[{org:"team",position:1,members:["fiction:public"]}]);
  assert.doesNotMatch(JSON.stringify(copy),/fiction:withheld/);
});

test("a session loses its optional seeds list when the only seed is private", () => {
  const input = {...race,orr:"0.14",participants:[{id:"p2"}],sessions:[{id:"s",kind:"final",seeds:["p2"]}]};
  const copy = tools.redactedCopy(input,{registry});
  assert.deepEqual(copy.sessions,[{id:"s",kind:"final"}]);
  assert.deepEqual(copy.participants,[]);
});

test("a race loses its optional rulings list when the only ruling is private", () => {
  const input = {...race,orr:"0.14",participants:[{id:"p2"}],rulings:[
    {id:"r",scope:{participant:"p2"},by:"Director",decision:"Rerun",reason:"Timing fault"}
  ]};
  assert.deepEqual(tools.redactedCopy(input,{registry}),{...race,orr:"0.14"});
});
