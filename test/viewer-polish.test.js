"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const viewer = require("open-race-record/viewer");
const profile = require("../examples/riverside.profile.orr.json");

const race = more => ({orr:"0.11", event:{id:"r",name:"Dock Sprint"}, participants:[{id:"a",callsign:"Kite",name:"Kit Rowe"}], ...more});
const finish = [{id:"f",kind:"finish",published:true,entries:[{participant:"a",position:1}]}];

test("right-to-left names and direction controls are isolated from the text around them", () => {
  for (const callsign of ["محمد", "דניאל", "\u202eevil", "a\u2066b"]) {
    const html = viewer.renderHTML(race({event:{id:"r",name:callsign}, participants:[{id:"a",callsign,name:"Kit Rowe"}], classifications:finish}));
    assert.ok(html.includes("<h2><bdi>" + callsign + "</bdi></h2>"), callsign);
    assert.ok(html.includes("<bdi>" + callsign + "</bdi> <span class=\"orr-sub\">Kit Rowe</span>"), callsign);
  }
  for (const callsign of ["Kite", "Žofie", "佐藤", "สมชาย", "🚁 Zoom"])
    assert.equal(viewer.renderHTML(race({participants:[{id:"a",callsign}], classifications:finish})).includes("<bdi>"), false, callsign);
  const person = structuredClone(profile);
  person.participant = {...person.participant, name:"محمد", callsign:"Kite"};
  assert.match(viewer.renderProfile(person), /<h2><bdi>محمد<\/bdi> <span class="orr-p-handle">Kite/);
  assert.ok(viewer.renderHTML(race({participants:[{id:"a",callsign:"\u202e<b>"}], classifications:finish})).includes("<bdi>\u202e&lt;b&gt;</bdi>"));
});

test("a race or class without results says so", () => {
  const message = /data-orr-empty>No results recorded\./g;
  assert.equal(viewer.renderHTML(race()).match(message).length, 1);
  const two = race({classes:[{id:"open",name:"Open"},{id:"spec",name:"Spec"}], classifications:[{...finish[0], class:"open"}]});
  assert.equal(viewer.renderHTML(two).match(message).length, 1);
  assert.equal(viewer.renderHTML(race({classifications:finish})).match(message), null);
  assert.equal(viewer.renderHTML(race(), {omit:["results"]}).match(message), null);
  assert.equal(viewer.renderHTML(race(), {view:"finish"}).match(message), null);
});

test("files that are not pages show a message and none of their contents", () => {
  for (const kind of ["entries","changes","history","collection"]) {
    const html = viewer.renderHTML({orr:"0.11", kind, reason:"private", entries:[{participant:"private"}]});
    assert.match(html, new RegExp("no page view for an ORR " + kind));
    assert.equal(html.includes("private"), false);
  }
});

test("stint lap numbers from an unchecked file are escaped", () => {
  const bad = "<img src=x>";
  const html = viewer.renderHTML(race({sessions:[{id:"s",kind:"race",heats:[{id:"h",entries:[
    {participant:"a",stints:[{member:"a",lap_from:bad,lap_to:bad + "2"}]}]}]}]}));
  assert.equal(html.includes("<img"), false);
  assert.ok(html.includes("&lt;img"));
});

test("racer cells become row headers only when asked", () => {
  const participants = [{id:"a",name:"<b>Ada"}];
  for (const kind of ["finish","heat","racers"]) {
    const entries = kind === "racers" ? participants : [{participant:"a",position:1}];
    const plain = viewer.renderTable({kind,entries}, {participants});
    const marked = viewer.renderTable({kind,entries}, {participants,rowHeaders:true});
    assert.equal(plain.includes('scope="row"'), false);
    assert.match(marked, /<th scope="row"[^>]*>.*&lt;b&gt;Ada.*<\/th>/);
    assert.equal(marked.replace(/<th scope="row"(.*?)<\/th>/g, "<td$1</td>"), plain);
  }
});
