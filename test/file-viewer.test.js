"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

function viewer() {
  const document = {
    createDocumentFragment() {
      return {textContent: "", append(part) { this.textContent += part.textContent ?? part; }};
    },
    createElement() { return {}; }
  };
  const controls = vm.runInNewContext(fs.readFileSync("viewer/orr-file.js", "utf8") + "\nORRFile",
    {document, ORRView: require("open-race-record/viewer")});
  const button = () => ({setAttribute() {}});
  const buttons = {"#preview":button(), "#source":button()};
  const toggle = {querySelector: selector => buttons[selector]};
  const out = {querySelectorAll: () => [], replaceChildren() {}};
  const code = {
    hasChildNodes() { return !!this.text; },
    replaceChildren(content = "") { this.text = content.textContent ?? content; }
  };
  const screen = controls.attach(out, code, toggle);
  return {screen, toggle, code, out, show:buttons["#source"].onclick};
}

test("the JSON view keeps number spellings, strings and empty containers", () => {
  const {screen, code, show} = viewer();
  for (const extra of ["", "a".repeat(500000)]) {
    const record = {orr:"0.5", event:{id:"open"}, participants:[],
      "x-example":[{}, [], '<b>"quoted" : [ ]</b>', null, false, extra, 123]};
    const number = "9007199254740993.00";
    screen.clear();
    screen.render(JSON.stringify(record).replace("123", number));
    show();
    assert.equal(code.text, JSON.stringify(record, null, 2).replace("123", number));
  }
});

test("choosing another file clears the previous source and refuses private entries", () => {
  const {screen, toggle, code, show} = viewer();
  screen.render(fs.readFileSync("examples/valley-open.orr.json","utf8"));
  show();
  assert.match(code.text, /refunded/);
  screen.clear();
  assert.throws(() => screen.render(fs.readFileSync("examples/fpv-team-relay.entries.orr.json","utf8")), /private/);
  assert.equal(code.text, "");
  assert.equal(toggle.hidden, true);
});

test("a calculated order cannot hide a published tie with the same entrant sequence", () => {
  const orr = require("open-race-record");
  const finish = {id:"finish",kind:"finish",published:false,
    entries:[{participant:"a",position:1},{participant:"b",position:2}]};
  const official = {id:"issued",kind:"official",published:true,
    entries:[{participant:"a",position:1},{participant:"b",position:1}]};
  const race = {orr:"0.5",event:{id:"open"},participants:[{id:"a"},{id:"b"}],
    classifications:[finish,official]};
  assert.equal(orr.validate(race).valid, true);
  const html = orr.renderHTML(race);
  const [primary, secondary] = html.split("Finish order · Calculated");
  assert.match(primary, /Final result · Published/);
  assert.equal(primary.match(/>1<\/td>/g).length, 2);
  assert.match(secondary, />2<\/td>/);
  assert.doesNotMatch(orr.renderHTML(race, {omit:["results"]}), /Published|Calculated/);
});

test("the viewer keeps similar class IDs separate and refuses an unknown filter", () => {
  const {renderHTML} = require("open-race-record/viewer");
  const race = {orr:"0.5",event:{id:"club"},participants:[],
    classes:["A","a","a-2","甲","乙"].map(id => ({id,name:id}))};
  const {screen, out} = viewer();
  screen.render(JSON.stringify(race));
  const html = out.innerHTML;
  const anchors = [...html.matchAll(/class="orr-cn"><a href="#([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(anchors).size, race.classes.length);
  for (const id of anchors) assert.ok(html.includes('class="orr-class" id="' + id + '"'));
  assert.doesNotMatch(html, /role="tab/);
  assert.doesNotMatch(renderHTML(race), /href="#race-class-/);
  race.classes.reverse();
  screen.render(JSON.stringify(race));
  const reversed = [...out.innerHTML.matchAll(/class="orr-cn"><a href="#([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(reversed, anchors.reverse());
  assert.match(renderHTML(race, {classId:"missing"}), /Unknown class/);
});

test("lap times carry across minute boundaries and a single invalid lap remains visible", () => {
  const {_secs, renderHTML} = require("open-race-record/viewer");
  assert.equal(_secs(119.9998), "2:00.000");
  assert.equal(_secs(3599.9999), "1:00:00.000");
  const doc = {event:{id:"race"}, participants:[{id:"p"}], sessions:[{id:"q",kind:"qualifying",
    heats:[{id:"h",entries:[{participant:"p", laps:[{time:12.345,valid:false}]}]}]}]};
  const html = renderHTML(doc);
  assert.match(html, /<del>12\.345<\/del> \(invalid\)/);
  assert.doesNotMatch(html, /Best lap/);
});

test("the file picker accepts a standalone catalogue", () => {
  const {screen} = viewer();
  assert.equal(screen.render(fs.readFileSync("examples/valley.catalogue.orr.json","utf8")).kind,"catalogue");
});

test("the file picker previews an event in member order and preserves its JSON", () => {
  const {screen, out, code, show} = viewer();
  const event = {orr:"0.10",kind:"event",id:"festival",name:"<Festival>",
    date:"2026-06-04",date_end:"2026-06-05",venue:"Track",city:"Town",country:"US",organizer:"Club",
    description:"Open to everyone <except bots>",members:[
      {kind:"event",id:"saturday",name:"Saturday"}, {kind:"race",id:"saturday"}, {kind:"race",id:"missing"}
    ]};
  assert.equal(screen.render(JSON.stringify(event)).kind, "event");
  assert.match(out.innerHTML, /&lt;Festival&gt;.*2026-06-04 to 2026-06-05.*Track, Town, US.*Organized by Club/);
  assert.match(out.innerHTML, /Open to everyone &lt;except bots&gt;/);
  assert.match(out.innerHTML, /<ol><li>Saturday .*Event.*<li>saturday .*Race.*<li>missing .*Race.*<\/ol>/);
  assert.doesNotMatch(out.innerHTML, /href=|Final result/);
  show();
  assert.deepEqual(JSON.parse(code.text), event);
  screen.clear();
  screen.render(JSON.stringify({...event,members:undefined}));
  assert.match(out.innerHTML, /No races listed yet/);
});

test("an event resolves only unambiguous kind and ID pairs in its collection", () => {
  const {screen, out} = viewer();
  const event = {orr:"0.10",kind:"event",id:"main",name:"Main",members:[
    {kind:"race",id:"shared"}, {kind:"event",id:"shared"}, {kind:"event",id:"main"},
    {kind:"event",id:"ambiguous"}, {kind:"event",id:"race-only"}, {kind:"race",id:"unsafe"}
  ]};
  const child = {...event,id:"shared",name:"Shared subevent",members:[{kind:"event",id:"main"},{kind:"race",id:"shared"}]};
  const race = id => ({orr:"0.9",kind:"race",event:{id,name:"Race " + id,date:"2026-06-06"}});
  const records = new Map([
    ["main.orr.json",event], ["shared.orr.json",race("shared")], ["shared.event.orr.json",child],
    ["ambiguous-a.event.orr.json",{...child,id:"ambiguous"}], ["ambiguous-b.event.orr.json",{...child,id:"ambiguous"}],
    ["race-only.orr.json",race("race-only")], ["unsafe.orr.json",race("unsafe")]
  ]);
  const linked = [];
  const options = {records, link(target) {
    linked.push([target.kind,target.id,target.path]);
    return target.id === "unsafe" ? "javascript:alert(1)" : "#file=" + target.path;
  }};
  screen.render(JSON.stringify(event),options);
  assert.match(out.innerHTML, /Race · 2026-06-06/);
  assert.deepEqual(linked, [
    ["race","shared","shared.orr.json"], ["event","shared","shared.event.orr.json"], ["race","unsafe","unsafe.orr.json"]
  ]);
  assert.match(out.innerHTML, /href="#file=shared\.orr\.json">Race shared.*href="#file=shared\.event\.orr\.json">Shared subevent/);
  assert.doesNotMatch(out.innerHTML, /href="javascript:|href="#file=main/);
  screen.clear();
  screen.render(JSON.stringify(child),options);
  assert.match(out.innerHTML, /href="#file=main\.orr\.json">Main.*href="#file=shared\.orr\.json">Race shared/);
  assert.equal((out.innerHTML.match(/<ol>/g) || []).length, 1);
});

test("the file picker previews a leaderboard and preserves its JSON", () => {
  const {screen, out, code, show, toggle} = viewer();
  const source = fs.readFileSync("examples/league.leaderboard.orr.json","utf8");
  const leaderboard = screen.render(source);
  assert.equal(leaderboard.kind, "leaderboard");
  assert.equal(toggle.hidden, false);
  assert.match(out.innerHTML, /Riverside FPV League/);
  show();
  assert.deepEqual(JSON.parse(code.text), JSON.parse(source));
});

test("the file picker previews a profile and preserves its JSON", () => {
  const {screen, out, code, show, toggle} = viewer();
  const source = fs.readFileSync("examples/riverside.profile.orr.json","utf8");
  const profile = screen.render(source);
  assert.equal(profile.kind, "profile");
  assert.equal(toggle.hidden, false);
  assert.match(out.innerHTML, /Switch/);
  assert.match(out.innerHTML, /Aadi Sen/);
  show();
  assert.deepEqual(JSON.parse(code.text), JSON.parse(source));
});

test("the README demo opens a bundled race without a file upload", () => {
  const readme = fs.readFileSync("README.md", "utf8");
  const link = readme.match(/\[Open the race demo\]\(([^)]+)\)/);
  const url = new URL(link[1]);
  assert.equal(url.pathname, "/open-race-record/demo/");
  const src = url.searchParams.get("src");
  assert.ok(src);
  const html = fs.readFileSync("demo/index.html", "utf8");
  const example = [...html.matchAll(/<script type="application\/json" data-example="([^"]+)">([\s\S]*?)<\/script>/g)]
    .find(match => match[1] === src);
  assert.ok(example);
  const {screen, toggle} = viewer();
  const race = screen.render(example[2]);
  assert.equal(race.event.name, "Pacific FPV Cup");
  assert.equal(toggle.hidden, false);
  assert.match(require("open-race-record/viewer").renderHTML(race), /Open Semifinals/);
});
