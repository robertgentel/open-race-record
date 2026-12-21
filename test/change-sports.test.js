"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {applyChanges} = require("../lib/data.js");

const race = {
  orr:"0.11",
  event:{id:"spring"},
  participants:[
    {id:"a", callsign:"Finch", ref:"club:a"},
    {id:"b", callsign:"Tern", ref:"club:b"},
    {id:"c", callsign:"Jay", ref:"club:c"},
    {id:"d", callsign:"Lark"},
  ],
  classifications:[{
    id:"final",
    kind:"finish",
    published:true,
    entries:[
      {participant:"a", position:1, "x-proof":{source:"camera"}},
      {participant:"b", position:1, points:5},
      {participant:"c", position:3, lap_count:4},
      {participant:"d", status:"dnf"},
    ],
  }],
};
const registry = {
  orr:"0.11",
  kind:"racers",
  id:"reg",
  racers:[{id:"club:a"}, {id:"club:b"}, {id:"club:c"}, {id:"club:d"}],
};
const reorder = {op:"reorder", race:"spring", classification:"final", before:["a","b","c","d"], value:["c","a","b","d"]};
const merge = {op:"merge", racers:"reg", from:"club:a", into:"club:b"};
const split = {op:"split", racers:"reg", from:"club:a", into:"club:d", entries:[{race:"spring", participant:"a"}]};
const changes = (...operations) => ({orr:"0.11", kind:"changes", reason:"The club reviewed the archive.", operations});

async function conflict(records, patch, code) {
  const result = await applyChanges(records, patch);
  assert.equal(result.ok, false);
  assert.equal(result.conflicts[0].code, code);
  assert.equal(Object.hasOwn(result, "records"), false);
  assert.equal(Object.hasOwn(result, "inverse"), false);
}

test("reordering preserves participant row data and original position slots", async () => {
  const original = structuredClone(race);
  const result = await applyChanges([race], changes(reorder));
  assert.equal(result.ok, true, JSON.stringify(result.conflicts));
  assert.deepEqual(race, original);
  assert.deepEqual(result.records[0].classifications[0].entries, [
    {participant:"c", position:1, lap_count:4},
    {participant:"a", position:1, "x-proof":{source:"camera"}},
    {participant:"b", position:3, points:5},
    {participant:"d", status:"dnf"},
  ]);
  const restored = await applyChanges(result.records, result.inverse);
  assert.equal(restored.ok, true, JSON.stringify(restored.conflicts));
  assert.deepEqual(restored.records, [original]);
  await conflict(result.records, changes(reorder), "already-applied");
});

test("reordering requires the known prior order and a full permutation of named rows", async () => {
  await conflict([race], changes({...reorder, before:["b","a","c","d"]}), "stale");
  await conflict([race], changes({...reorder, value:["c","a","b","z"]}), "invalid");
  await conflict([race], changes({...reorder, value:["a","b","d","c"]}), "identity");
  await conflict([race], changes({...reorder, classification:"missing"}), "missing");
  const unnamed = structuredClone(race);
  unnamed.participants[0] = {id:"a", unnamed:true};
  await conflict([unnamed], changes(reorder), "identity");
});

test("merges use explicit refs and original registry links to avoid collapsing competitors", async () => {
  await conflict([race, registry], changes(merge), "identity");
  const linked = structuredClone(race);
  delete linked.participants[1].ref;
  const withEntry = structuredClone(registry);
  withEntry.racers[1].entries = [{race:"spring", participant:"b", basis:"Entry sheet"}];
  await conflict([linked, withEntry], changes(merge), "identity");
  await conflict([registry], changes({...merge, into:"club:unknown"}), "missing");
});

test("merges append the decision and keep the linked race and racer records", async () => {
  const linked = structuredClone(race);
  linked.participants[1].ref = "club:other";
  const result = await applyChanges([linked, registry], {
    ...changes(merge), by:"Example Club", at:"2027-01-02T03:04:05Z",
  });
  assert.equal(result.ok, true, JSON.stringify(result.conflicts));
  assert.deepEqual(result.records[0], linked);
  assert.deepEqual(result.records[1], {...registry, merges:[
    {from:"club:a", into:"club:b", reason:"The club reviewed the archive.", by:"Example Club", date:"2027-01-02"},
  ]});
  await conflict(result.records, changes(merge), "already-applied");
  await conflict(result.records, changes({...merge, from:"club:c", into:"club:a"}), "identity");
});

test("splits preserve original links and reject reassignment from another owner", async () => {
  const linked = structuredClone(registry);
  linked.racers[0].entries = [{race:"spring", participant:"a", basis:"Entry sheet"}];
  const original = structuredClone(linked);
  const result = await applyChanges([race, linked], changes(split));
  assert.equal(result.ok, true, JSON.stringify(result.conflicts));
  assert.deepEqual(linked, original);
  assert.deepEqual(result.records, [race, {...original, splits:[
    {from:"club:a", into:"club:d", reason:"The club reviewed the archive.", entries:split.entries},
  ]}]);
  await conflict(result.records, changes(split), "already-applied");
  await conflict(result.records, changes({...split, into:"club:c"}), "identity");
  await conflict([race, registry], changes({...split, entries:[{race:"spring", participant:"b"}]}), "identity");
  await conflict([race, registry], changes({...split, entries:[{race:"spring", participant:"unknown"}]}), "missing");
});

test("unrelated identity disagreements do not block an explicit split", async () => {
  const linked = structuredClone(registry);
  linked.racers[2].entries = [{race:"spring", participant:"b"}];
  const result = await applyChanges([race, linked], changes(split));
  assert.equal(result.ok, true, JSON.stringify(result.conflicts));
});

test("older splits determine identity without blocking unrelated historical disagreements", async () => {
  const linked = structuredClone(registry);
  linked.splits = [{
    from:"club:a", into:"club:c", entries:split.entries, reason:"The original race used a borrowed account.",
  }];
  const result = await applyChanges([race, linked], changes(merge));
  assert.equal(result.ok, true, JSON.stringify(result.conflicts));
  assert.deepEqual(result.records[1].splits, linked.splits);
});

test("a race edit after a merge cannot introduce an identity collision", async () => {
  const linked = structuredClone(race);
  linked.participants[1].ref = "club:other";
  const edit = {op:"replace", race:"spring", path:["participants", {id:"b"}, "ref"],
    before:"club:other", value:"club:b"};
  await conflict([linked, registry], changes(merge, edit), "identity");
});
