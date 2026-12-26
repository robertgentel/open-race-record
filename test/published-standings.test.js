"use strict";

const assert = require("node:assert/strict");
const {test} = require("node:test");
const orr = require("../lib/data.js");
const {redactedCopy} = require("../lib/reference-tools.js");
const {renderLeaderboard} = require("../viewer/orr-view.js");
const example = require("../examples/published-points.season.orr.json");

test("published standings round trip without changing the printed order or text", () => {
  const doc = structuredClone(example);
  doc.standings[0].entries[0].as_published = {Pilot:"Old value"};
  assert.deepEqual(orr.read(orr.write(doc)), doc);
  const html = renderLeaderboard(doc);
  assert.match(html, /R1<\/th><th scope="col">R1<\/th><th scope="col"><\/th>/);
  assert.match(html, /Ana.*009.*27.*Fen.*27\*/);
  assert.doesNotMatch(html, /Old value|data-orr-order/);
  assert.throws(() => orr.upgrade(doc, {to:"0.14"}), /Cannot take/);
});

test("the published shape also works for series and leaderboard standings", () => {
  const {standings, participants} = example;
  const series = {...example, standings:[], series:[{id:"cup", name:"Cup", rounds:[], standings}]};
  const leaderboard = {orr:"0.15",kind:"leaderboard",name:"Cup",participants,standings};
  for (const doc of [series, leaderboard]) assert.deepEqual(orr.validate(doc), {valid:true, errors:[]});
});

test("redaction hides the printed participant or removes the row when requested", () => {
  const doc = structuredClone(example);
  doc.participants[0].ref = "demo:ana";
  doc.standings[0].entries[0].as_published = {Pilot:"Ana"};
  const registry = {orr:"0.15",kind:"racers",id:"demo",racers:[{id:"demo:ana",name:"Ana",private:true}]};
  const hidden = redactedCopy(doc, {registry});
  assert.deepEqual(hidden.standings[0].entries, [
    {position:2,points:27,cells:["Hidden racer","009","18","","27"]}, doc.standings[0].entries[1]
  ]);
  const removed = redactedCopy(doc, {registry,removedParticipants:["demo:ana"]});
  assert.deepEqual(removed.standings[0].entries, [doc.standings[0].entries[1]]);
  delete doc.standings[0].columns[0].role;
  const withoutColumn = redactedCopy(doc, {registry});
  assert.equal(withoutColumn.standings[0].columns, undefined);
  assert.deepEqual(withoutColumn.standings[0].entries, []);
});
