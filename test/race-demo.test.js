"use strict";

const assert = require("node:assert/strict");
const {test} = require("node:test");
const {readFileSync} = require("node:fs");
const viewer = require("open-race-record/viewer");
const {racePage} = require("../tools/race-demo");
const cup = require("../examples/pacific-cup.orr.json");
const draw = (hash, race = cup) => racePage(race, viewer, hash);
const row = (html, name) => html.match(/<tr[^>]*>.*?<\/tr>/g).find(tr => tr.includes(name));

test("the first gallery and demo example share the public record and stable class links", () => {
  for (const file of ["demo/index.html","viewer/components.html"]) {
    const html = readFileSync(file,"utf8");
    assert.ok(html.includes(JSON.stringify(cup,null,2)));
    assert.match(html, /function racePage\(/);
  }
  const summary = draw("");
  assert.match(summary, /href="#pacific-cup\/open"/);
  assert.match(summary, /href="#pacific-cup\/spec"/);
  assert.doesNotMatch(summary,/Semifinal|Bluejay/);
  const race = structuredClone(cup);
  race.event.name = "New name";
  race.event.date = "2027-01-02";
  race.classes.reverse()[1].name = "New class name";
  race.classifications.push({kind:"finish",entries:[{position:1,participant:"o5"}]});
  assert.match(draw("",race), /Overall results.*Bluejay/);
  assert.match(draw("#pacific-cup/open",race), /New class name.*Semifinal A/);
});

test("official finish, TQ and speed winner are three different pilots", () => {
  const html = draw("#pacific-cup/open");
  assert.equal((html.match(/<table /g) || []).length,1);
  assert.equal((html.match(/data-tq=/g) || []).length,1);
  assert.match(row(html,"Latch"), /data-position="1".*Eli Navarro.*\+3.*A Final.*41.370/);
  assert.match(row(html,"Aster"), /data-tq="true".*TQ/);
  assert.match(row(html,"Mako"), /data-orr-column="speed"[^>]*>1<.*41.220/);
  assert.match(row(html,"Pip"), /data-orr-column="qualifying"[^>]*>9</);
  assert.doesNotMatch(row(html,"Pip"), /data-position|A Final|Semifinal/);
  assert.doesNotMatch(html,/ratingChange/);
  for (const board of cup.classifications.filter(b => b.kind === "speed")) {
    for (const e of board.entries) {
      const times = cup.sessions.flatMap(s => s.heats.flatMap(h => h.entries))
        .filter(r => r.participant === e.participant)
        .map(r => Number(r.laps.reduce((a,b) => a+b,0).toFixed(2)));
      assert.equal(e.mark,Math.min(...times));
    }
  }
});

test("follow the highest heat through the recorded advancement and decision", () => {
  const html = draw("#pacific-cup/open");
  const semi = row(html,"Orbit").match(/href="([^"]+)"/)[1];
  assert.equal(semi,"#pacific-cup/open/heats/open-semis/semi-b");
  const heats = draw(semi);
  assert.match(heats,/data-run><a [^>]*>Semifinal B/);
  assert.match(heats,/Confirm Kestrel in second place/);
  assert.match(row(heats,"Latch"), /13.770.*href="#pacific-cup\/open\/heats\/open-final\/open-final-heat"/);
  assert.match(draw("#pacific-cup/open/qualifying"),/Pip placed ninth/);
  assert.match(draw("#pacific-cup/open/practice"),/Lap times/);
  const spec = draw("#pacific-cup/spec");
  assert.match(spec,/Pro.*Sport/);
  assert.doesNotMatch(spec,/Practice|Semifinal/);
  const race = structuredClone(cup);
  delete race.progressions;
  assert.doesNotMatch(row(draw("#pacific-cup/open",race),"Latch"),/A Final/);
});

test("plain single-class results retain unknown places, ties, zero, statuses and escaped text", () => {
  const race = {event:{name:"<Meet>",id:"meet"},participants:[
    {id:"p",name:"<Pilot>"},{id:"b",unnamed:true},{id:"c",name:"Rain"},{id:"d",name:"Wave"}
  ],classifications:[{kind:"finish",entries:[
    {participant:"p",position:1,points:0},{participant:"b",position:2},
    {participant:"c",position:2},{participant:"d",status:"dnf"}
  ]}]};
  const html = draw("",race);
  assert.match(html,/&lt;Meet&gt;.*&lt;Pilot&gt;.*>0<.*Unknown pilot.*Rain.*DNF/);
  assert.equal((html.match(/data-position="2"/g)||[]).length,2);
  assert.doesNotMatch(html,/All classes|Highest heat|Qualifying|Practice|Heats|Speed|TQ/);
});

test("ambiguous courses and rating snapshots never change the finish table", () => {
  const race = structuredClone(cup);
  const speed = race.classifications.find(c => c.id === "open-speed");
  race.classifications.push({...speed,id:"other",course:"other"});
  race.courses.push({id:"other",name:"Second course"});
  const rating = {when:"after",class:"open",system:"Club rating",primary:"overall",
    entries:[{participant:"o2",values:{overall:{value:1400,change:0}}}]};
  race.ratings = [rating];
  const html = draw("#pacific-cup/open",race);
  assert.match(html,/Speed · Harbor Loop.*Speed · Second course/);
  assert.doesNotMatch(row(html,"Latch"),/41.370/);
  assert.match(row(html,"Latch"),/data-orr-column="ratingChange"[^>]*>0</);
  race.ratings.push({...rating,system:"Another rating"});
  assert.doesNotMatch(draw("#pacific-cup/open",race), /ratingChange/);
  race.ratings = [{...rating,class:"spec"}];
  assert.doesNotMatch(draw("#pacific-cup/open",race), /ratingChange/);
});

test("qualifying follows current published evidence, including tied TQ and withheld rows", () => {
  const race = structuredClone(cup);
  const q = race.classifications.find(b => b.id === "open-qualifying-order");
  const revised = {...q,id:"revised",supersedes:q.id,entries:[
    {participant:"o3",position:1}, {participant:"o4",position:1},
    {participant:"o1",position:3,withheld:["position"]}
  ]};
  race.classifications.push(revised);
  const html = draw("#pacific-cup/open",race);
  assert.match(row(html,"Kestrel"),/data-tq=/);
  assert.match(row(html,"Mako"),/data-tq=/);
  assert.doesNotMatch(row(html,"Aster"),/data-tq=|data-direction=/);
  revised.evidence = {results:{origin:"reconstructed"}};
  assert.doesNotMatch(draw("#pacific-cup/open",race),/data-tq=|data-orr-column="qualifying"/);
  revised.published = false;
  delete revised.evidence;
  assert.doesNotMatch(draw("#pacific-cup/open",race),/data-tq=|data-orr-column="qualifying"/);
});

test("morning and afternoon finishes use only their own orders and supporting sessions", () => {
  const race = structuredClone(cup);
  const open = race.classifications.filter(b => b.class === "open");
  for (const b of open) b.field = "morning";
  const finish = open.find(b => b.kind === "finish");
  finish.sessions = ["open-semis","open-final"];
  race.classifications.push({id:"other",class:"open",kind:"finish",field:"afternoon",
    published:true,entries:[{participant:"o2",position:1}]});
  const [,morning,afternoon] = draw("#pacific-cup/open",race).split('<section class="cup-results">');
  assert.match(morning,/morning.*A Final.*41.370/);
  assert.match(afternoon,/afternoon.*Latch/);
  assert.doesNotMatch(afternoon,/Highest heat|Speed pts|Qual\.|data-tq/);
  delete finish.field;
  assert.doesNotMatch(draw("#pacific-cup/open",race),/data-tq=|data-orr-column="qualifying"/);
});

test("a withdrawn speed comparison stays visible beside the organizer's reason", () => {
  const race = structuredClone(cup);
  const speed = race.classifications.find(b => b.id === "open-speed");
  const reason = "Timing loop moved between heats.";
  race.classifications.push({...speed,id:"recheck",supersedes:speed.id,comparable:false,reason});
  const html = draw("#pacific-cup/open",race);
  assert.doesNotMatch(row(html,"Latch"),/41.370/);
  assert.equal(html.split("41.370").length,2);
  assert.ok(html.includes(reason));
});

test("heat replacement is local and an unused advancement slot never counts as a start", () => {
  const race = structuredClone(cup);
  const [practice,,semis,final] = race.sessions;
  practice.heats = [];
  final.heats[0].entries.find(e => e.participant === "o2").status = "dns";
  final.heats.unshift({id:"semi-b",status:"void",entries:[]});
  final.heats[1].replaces = "semi-b";
  const html = draw("#pacific-cup/open",race);
  assert.match(row(html,"Latch"),/Semifinal B/);
  assert.doesNotMatch(html,/Practice/);
  const run = draw("#pacific-cup/open/heats",race);
  assert.doesNotMatch(row(run,"Latch"),/A Final/);
  assert.match(run,/Replaced heat/);
  semis.heats[1].status = "void";
  assert.doesNotMatch(row(draw("#pacific-cup/open",race),"Latch"),/Semifinal B/);
});

test("the Cup summary loads from verified meet parts before any session or lap file", async () => {
  const {splitMeet,openMeet} = require("open-race-record/data");
  const files = await splitMeet(cup,{partition:"heat"});
  const reads = [];
  const meet = await openMeet(path => {
    reads.push(path);
    return files.get(path);
  });
  const summary = {};
  for (const {section,path} of meet.manifest.files) {
    if (section === "event") Object.assign(summary,await meet.part(path));
    if (["classes","participants","classifications","courses"].includes(section))
      summary[section] = await meet.part(path);
  }
  assert.equal(draw("",summary),draw("",cup));
  assert.doesNotMatch(draw("#pacific-cup/open",summary),/Highest heat/);
  assert.equal(reads.some(path => path.startsWith("sessions/")),false);
  const before = reads.length;
  const semi = await meet.heat("open-semis","semi-b");
  assert.equal(semi.name,"Semifinal B");
  assert.equal(reads.length,before+1);
  assert.deepEqual(semi,cup.sessions[2].heats[1]);
});
