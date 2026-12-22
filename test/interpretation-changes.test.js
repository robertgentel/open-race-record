"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {createChanges, applyChanges, replayHistory} = require("open-race-record/data");

const race = {orr:"0.11", event:{id:"r1", name:"Valley"}, participants:[{id:"a", callsign:"Kite"}]};
const reading = (by, id, about = {race:"r1"}) => ({orr:"0.11", kind:"interpretation", ...(id && {id}), by, date:"2026-12-22", about,
  orders:[{kind:"finish", method:"Recount", complete:true, entries:[{participant:"a", position:1}]}]});
const reason = {reason:"Correct the note"};
const dated = (doc, date) => ({...structuredClone(doc), date});
const apply = (records, patch) => {
  const result = applyChanges(records, patch);
  assert.equal(result.ok, true, JSON.stringify(result.conflicts));
  const back = applyChanges(result.records, result.inverse);
  assert.equal(back.ok, true, JSON.stringify(back.conflicts));
  const sort = docs => docs.map(doc => JSON.stringify(doc)).sort();
  assert.deepEqual(sort(back.records), sort(records));
  return result.records;
};
// A group as 0.11.0 wrote it: the race names the interpretation.
const legacy = (...operations) => ({orr:"0.11", kind:"changes", ...reason,
  operations:operations.map(op => ({record:{kind:"interpretation", id:"r1"}, ...op}))});
const redate = {op:"replace", path:["date"], before:"2026-12-22", value:"2026-12-23"};

test("two readings of one race can be corrected apart from each other and the race", () => {
  const one = reading("One", "one"), two = reading("Two", "two"), plain = reading("Three");
  const records = [race, one, two, plain];
  const edits = [
    [{...race, event:{...race.event, name:"Valley Open"}}, one, two, plain],
    [race, dated(one, "2026-12-23"), two, plain],
    [race, one, dated(two, "2026-12-23"), plain],
    [race, one, two, dated(plain, "2026-12-23")]
  ];
  for (const after of edits) assert.deepEqual(apply(records, createChanges(records, after, reason)), after);
  const target = after => createChanges(records, after, reason).operations.at(-1).record;
  assert.deepEqual(edits.slice(1).map(target), ["one","two","r1"].map(id => ({kind:"interpretation", id})));
});

test("a season reading needs an ID to be corrected", () => {
  const about = {season:"cup/2026"}, doc = reading("One", "cup-1", about);
  apply([doc], createChanges([doc], [dated(doc, "2026-12-23")], reason));
  assert.throws(() => createChanges([reading("One", null, about)], [], reason), /explicit identity/);
});

test("groups that name the race apply to the only reading of it", () => {
  const one = reading("One", "one"), two = reading("Two", "two");
  assert.deepEqual(apply([race, one], legacy(redate)), [race, dated(one, "2026-12-23")]);
  assert.deepEqual(apply([one], legacy({op:"replace", before:one, value:dated(one, "2026-12-23")})), [dated(one, "2026-12-23")]);
  assert.deepEqual(apply([race, one], legacy({op:"remove", before:one})), [race]);
  assert.deepEqual(apply([race], legacy({op:"add", value:one})), [race, one]);
  assert.equal(applyChanges([one, two], legacy(redate)).conflicts[0].code, "ambiguous");
  assert.equal(applyChanges([race], legacy(redate)).conflicts[0].code, "missing");
  // The file without an ID is the one the race names.
  const plain = reading("Three");
  assert.deepEqual(apply([one, plain], legacy(redate)), [one, dated(plain, "2026-12-23")]);
});

test("a stored history that gave a reading an ID in place still replays", () => {
  const plain = reading("One"), named = {...plain, id:"one"};
  const signed = {...legacy({op:"add", path:["id"], value:"one"}), by:"One", at:"2026-12-22T10:00:00Z"};
  const later = {...legacy(redate), by:"One", at:"2026-12-22T11:00:00Z"};
  const records = replayHistory({orr:"0.11", kind:"history", originals:[plain, race], changes:[signed, later]});
  assert.deepEqual(records, [dated(named, "2026-12-23"), race]);
  apply([plain, race], createChanges([plain, race], [named, race], reason));
  const clash = applyChanges([plain, reading("Two", "one")], legacy({op:"add", path:["id"], value:"one"}));
  assert.equal(clash.conflicts[0].code, "ambiguous");
});

test("a reading keeps its own ID", () => {
  const one = reading("One", "one");
  const patch = {orr:"0.11", kind:"changes", ...reason,
    operations:[{record:{kind:"interpretation", id:"one"}, op:"replace", path:["id"], before:"one", value:"other"}]};
  assert.equal(applyChanges([one], patch).conflicts[0].code, "identity");
});
