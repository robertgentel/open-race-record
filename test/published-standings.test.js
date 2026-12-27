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

test("a team's own name survives, and exact private names disappear throughout the table", () => {
  const doc = structuredClone(example);
  doc.participants[0].ref = "demo:ana";
  doc.organizations = [{id:"team", kind:"team", name:"North"}];
  const standings = doc.standings[0];
  standings.scope = "team";
  standings.entries = [
    {org:"team", members:["ana"], cells:["North","Ana","009","","27"]},
    {org:"team", members:["ana"], cells:["Published as Ana","Ana","Ana won","","27"]},
    {org:"team", cells:["Public Team","Ana","","",""]},
    {org:"team", members:["ana"], cells:["Unrelated label","","","",""]}
  ];
  const registry = {orr:"0.15",kind:"racers",id:"demo",racers:[{id:"demo:ana",name:"Ana",private:true}]};
  const rows = redactedCopy(doc, {registry}).standings[0].entries;
  assert.deepEqual(rows.map(row => row.cells), [
    ["North","Hidden racer","009","","27"],
    ["Hidden racer","Hidden racer","Ana won","","27"],
    ["Public Team","Hidden racer","","",""],
    ["Hidden racer","","","",""]
  ]);
  assert.deepEqual(rows[0].members, []);
  assert.equal(doc.standings[0].entries[0].cells[1], "Ana");
});

test("standings remove whole-cell private identifiers in both printed forms", () => {
  const doc = structuredClone(example);
  Object.assign(doc.participants[0], {name:"Ána", callsign:"Fénix", ref:"demo:ana"});
  doc.organizations = [{id:"team", kind:"team", name:"North"}];
  const registry = {orr:"0.15", kind:"racers", id:"demo",
    racers:[{id:"demo:ana", name:"Ana García", callsign:"Gavilán", private:true}]};
  const table = doc.standings[0];
  table.scope = "team";
  const row = {org:"team", members:["ana"], cells:["North"," FENIX ","ＡＮＡ","DEMO:ANA","Ana took the lead"],
    as_published:{Team:"North", Name:" ANA GARCIA ", Callsign:"Fe\u0301nix", Local:" ANA ", Registry:"DEMO:ANA",
      Other:"GAVILAN", Comment:"Ana took the lead", Points:27}};
  table.entries = [row, {cells:["GAVILAN","Ana Garci\u0301a","","",""]}];
  const {cells, ...legacy} = row;
  doc.series = [{id:"cup", name:"Cup", rounds:[], standings:[{scope:"team", published:true, entries:[legacy,
    {org:"team", as_published:{Name:"Ána"}}]}]}];
  const copy = redactedCopy(doc, {registry});
  assert.deepEqual(copy.standings[0].entries.map(entry => entry.cells), [
    ["North","Hidden racer","Hidden racer","Hidden racer","Ana took the lead"],
    ["Hidden racer","Hidden racer","","",""]
  ]);
  const printed = {Team:"North", Comment:"Ana took the lead", Points:27};
  assert.deepEqual(copy.standings[0].entries[0].as_published, printed);
  assert.deepEqual(copy.series[0].standings[0].entries.map(entry => entry.as_published), [printed, undefined]);
});

function teamNamedAfterRacer() {
  const doc = structuredClone(example);
  doc.participants[0].ref = "demo:ana";
  doc.organizations = [{id:"team", kind:"team", name:"Ana", aliases:["Ana Racing"]}];
  const registry = {orr:"0.15", kind:"racers", id:"demo", racers:[{id:"demo:ana", name:"Ana", private:true}]};
  const table = doc.standings[0];
  table.scope = "team";
  table.columns[0].label = "Team";
  table.entries = [{org:"team", members:["ana"], cells:[" ANA ","Ana","","","27"],
    as_published:{Team:"Ana", Racer:"Ana", Points:27}}, {cells:["Ana Racing","Ana","","",""]}];
  return {doc, registry};
}

test("a public team keeps its own name even when the namesake is private", () => {
  const {doc, registry} = teamNamedAfterRacer();
  const open = redactedCopy(doc, {registry});
  assert.equal(open.organizations[0].name, "Ana");
  assert.equal(open.standings[0].entries[0].cells[0], " ANA ");
  assert.deepEqual(open.standings[0].entries[0].as_published, {Team:"Ana", Points:27});

});

test("a private team loses its names in structured and printed standings", () => {
  const {doc, registry} = teamNamedAfterRacer();
  doc.participants.push({id:"fen", name:"Fen", team:"ANA RACING"});
  doc.organizations[0]["x-private"] = true;
  const closed = redactedCopy(doc, {registry});
  assert.doesNotMatch(JSON.stringify(closed), /ana/i);
  assert.doesNotMatch(renderLeaderboard(closed), /ana/i);
});

function namesakes(entries, untyped = false) {
  const doc = structuredClone(example);
  doc.participants = [{id:"7", ref:"demo:private", name:"Mía Azul", callsign:"DNS"},
    {id:"public", name:"Mia Azul"}];
  doc.standings[0].entries = entries;
  if (untyped) delete doc.standings[0].columns[0].role;
  const registry = {orr:"0.15", kind:"racers", id:"demo",
    racers:[{id:"demo:private", name:"Mía Azul", private:true}]};
  return redactedCopy(doc, {registry}).standings[0].entries;
}

test("private identity columns hide any spelling and unmatched columns fold whitespace", () => {
  const rows = namesakes([
    {participant:"7", cells:["Different","","","","7"],
      as_published:{Name:"Different", Callsign:"Other", ID:"007", Total:"7"}},
    {cells:["Mía  Azul","ＭＩＡ   AZUL","","",""], as_published:{Other:"Mía  Azul", Note:"Mía Azul won"}}
  ]);
  assert.deepEqual(rows[1].cells.slice(0,2), ["Hidden racer","Hidden racer"]);
  assert.deepEqual(rows[1].as_published, {Note:"Mía Azul won"});
  assert.deepEqual(rows[0].as_published, {Total:"7"});
  assert.equal(rows[0].cells[0], "Hidden racer");
});

test("a linked public namesake keeps their own printed identity", () => {
  const row = {participant:"public", cells:["Mia Azul","","","","12"],
    as_published:{Name:"Mia Azul", ID:"public", Other:"Mia Azul"}};
  assert.deepEqual(namesakes([row]), [row]);
});

test("numeric IDs never match by text and result fields bypass identity matching", () => {
  const row = {participant:"public", points:7, cells:["Public","7","","","7"],
    as_published:{Points:"7", Place:"7", Total:"DNS", Time:"DNS", Other:"7"}};
  assert.deepEqual(namesakes([row]), [row]);
  const unlinked = {cells:["7","","","","DNS"], as_published:{Result:"DNS"}};
  assert.deepEqual(namesakes([unlinked]), [unlinked]);
});

test("compound identity and timing headings follow the linked row", () => {
  const [row] = namesakes([{participant:"7", cells:["Different","","","","7"],
    as_published:{"Racer callsign":"Different", participant_ref:"unexpected", time_s:"DNS", total_time_s:"DNS"}}]);
  assert.deepEqual(row.as_published, {time_s:"DNS", total_time_s:"DNS"});
});

test("a missing participant role cannot erase another linked racer's published results", () => {
  const row = {participant:"public", cells:["Mia Azul","7","","","7"], as_published:{Name:"Mia Azul"}};
  assert.deepEqual(namesakes([{participant:"7", cells:["Different","","","","7"]}, row], true), [row]);
});
