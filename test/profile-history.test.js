"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const {renderProfileSection} = require("../viewer/orr-view.js");

function profile(history) {
  return {kind:"profile",orr:"0.6",participant:{callsign:"Sky"},ratings:[{
    system:"Club Pace",primary:"pace",dimensions:[{key:"pace",name:"Pace"},{key:"clean",name:"Clean laps",unit:"%"}],
    values:{pace:1610,clean:92},history
  }]};
}

function line(html) {
  return html.match(/class="orr-ph-line" d="([^"]*)"/)?.[1] ?? "";
}

test("profile history has a static timeline, shows same-day observations and breaks gaps", () => {
  const doc = profile([
    {date:"2026-02-01",event:"Opening <heat>",values:{pace:{value:0,rank:9,of:30},clean:80}},
    {date:"2026-02-01",event:"Replay",values:{pace:{value:1510,rank:4,change:10},clean:85}},
    {date:"2026-02-07",event:"No timing",values:{}},
    {date:"2026-03-09",event:"Final",values:{pace:{value:1610,rank:1,provisional:true},clean:92}}
  ]);
  const before = structuredClone(doc);
  const html = renderProfileSection(doc,"history",{interactive:false});
  assert.match(html, /<svg\b[^>]+role="img"/);
  assert.match(html, /<th scope="col">Date<\/th><th scope="col">Event<\/th><th scope="col">Pace<\/th>/);
  assert.match(html, /Opening &lt;heat&gt;<\/td><td>0 · Rank 9 of 30/);
  assert.match(html, /Replay<\/td><td>1,510 · Rank 4 · Change \+10/);
  assert.match(html, /No timing<\/td><td>—/);
  assert.match(html, /Final<\/td><td>1,610 · Rank 1 · Provisional/);
  assert.doesNotMatch(html, /<heat>|<select|<summary|type="range"|data-orr-ph-model/);
  const path = line(html);
  assert.equal((path.match(/M/g)||[]).length,2);
  assert.equal((path.match(/L/g)||[]).length,1);
  assert.notEqual(path.match(/M([\d.]+)/)[1],path.match(/L([\d.]+)/)[1]);
  assert.deepEqual(doc,before);
});

test("a chosen dimension has its own points and progressive controls", () => {
  const doc = profile([
    {date:"2026-04-10",event:'First "start" & replay',values:{pace:{value:1490,rank:5},clean:81}},
    {date:"2026-05-01",event:"</script><img src=x onerror=alert(1)>",values:{pace:{value:1610,rank:1},clean:92}}
  ]);
  const html = renderProfileSection(doc,"history",{dimension:"clean"});
  assert.match(html, /data-orr-ph-dimension/);
  assert.match(html, /<option value="1" selected>Clean laps<\/option>/);
  assert.match(html, /<option value="rank">Rank<\/option>/);
  assert.match(html, /<th scope="col">Clean laps<\/th>/);
  assert.match(html, /<td>81 %<\/td>/);
  assert.match(html, /First &quot;start&quot; &amp; replay/);
  assert.match(html, /&lt;\/script&gt;&lt;img/);
  assert.doesNotMatch(html, /<script|<img/);
  const staticHtml = renderProfileSection(doc,"history",{dimension:"clean",interactive:false});
  assert.doesNotMatch(staticHtml, /1,610|data-orr-ph-model|<select/);
});

test("rank-only, qualitative, empty, and large rating histories stay readable", () => {
  const date = "2026-04-20";
  const single = renderProfileSection(profile([{date,values:{pace:{rank:1}}}]),"history",{interactive:false});
  assert.match(single, /aria-label="Pace rank history\./);
  assert.match(single, /Rank 1<\/td>/);
  assert.match(line(single), /^M500\.00 /);
  assert.doesNotMatch(single, /Infinity|NaN/);
  const grade = renderProfileSection(profile([{date,values:{pace:{grade:"Elite"}}}]),"history",{interactive:false});
  assert.match(grade, /Grade Elite<\/td>/);
  assert.doesNotMatch(grade, /<svg/);
  const empty = renderProfileSection(profile([{date,values:{}}]),"history",{interactive:false});
  assert.doesNotMatch(empty, /orr-ph-history|<svg/);
  const history = Array.from({length:1200},(_,i) => ({date,event:"Heat "+(i+1),values:{pace:i?i+1300:0}}));
  const full = renderProfileSection(profile(history),"history",{interactive:false});
  assert.equal((full.match(/<tr>/g)||[]).length,history.length+1);
  assert.equal((line(full).match(/L/g)||[]).length,history.length-1);
  assert.match(full, /Heat 1200/);
  assert.doesNotMatch(full, /Infinity|NaN/);
});

test("an unknown dimension stays empty and smaller places plot higher", () => {
  const doc = profile([
    {date:"2026-04-01",values:{pace:3}},
    {date:"2026-04-02",values:{pace:1}}
  ]);
  doc.ratings[0].dimensions[0].higher_is_better = false;
  assert.equal(renderProfileSection(doc,"history",{dimension:"absent"}),"");
  const points = line(renderProfileSection(doc,"history")).match(/\d+\.\d+/g).map(Number);
  assert.ok(points[3] < points[1]);
});
