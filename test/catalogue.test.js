"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {read, write, renderHTML, enhance} = require("..");
const example = require("../examples/valley.catalogue.orr.json");
const catalogue = (...races) => ({orr:"0.5", kind:"catalogue", races});
const gap = {id:"one", name:"First race"};
const member = (id, path) => ({id, record:{path:"archive.zip", member:path}});

test("a catalogue can list gaps, archive members and remote records offline", () => {
  const doc = catalogue(gap, member("a","races/1.json"), member("b","races/2.json"),
    {id:"c", record:{url:"https://example.invalid/race.json"}});
  assert.deepEqual(read(write(doc)), doc);
  assert.throws(() => write({...doc,orr:"0.4"}));
  assert.throws(() => write(catalogue(gap,gap)), /ORR-083/);
  assert.throws(() => write(catalogue(member("a","r"),member("b","r"))), /ORR-083/);
  for (const row of [{id:"a"}, {...gap,date:"2026-02-29"}, {...gap,date:"2026-01-01",when:"Winter"},
    {...gap,evidence:{finish:{coverage:"probably"}}}, {...gap,evidence:{laps:{coverage:"lost",origin:"inferred"}}}])
    assert.throws(() => write(catalogue(row)));
  for (const path of ["../file","./nested","/home/race","a/../b","a//b","a\\b","c:/r"]) {
    assert.throws(() => write(catalogue({...gap,record:{path}})));
    assert.throws(() => write(catalogue(member("a",path))));
  }
  for (const url of ["file:///x","https://u:p@example.org/a","https://example.org/a#frag"])
    assert.throws(() => write(catalogue({...gap,record:{url}})));
});

test("audit summaries bind to both content and revision", () => {
  const fingerprint = "a".repeat(64), revision = "b".repeat(64);
  const audit = {run:"r",policy:"v1",fingerprint,revision,checked:1,unavailable:2,findings:0};
  const snapshot = {event:"race",fingerprint,revision,participants:2,sessions:0,heats:0,
    lap_times:0,classifications:1,audit};
  const row = {...member("a","r"),snapshot};
  write(catalogue(row));
  assert.throws(() => write(catalogue({...gap,snapshot})));
  for (const patch of [{fingerprint:revision},{revision:fingerprint},{revision:undefined}]) {
    assert.throws(() => write(catalogue({...row,snapshot:{...snapshot,...patch}})), /ORR-083/);
  }
});

test("a partial table keeps its published places and scoped evidence", () => {
  const race = structuredClone(require("../examples/kart-sprint-ratings.orr.json"));
  const season = structuredClone(require("../examples/example-league-2026.season.orr.json"));
  for (const [doc,table,key] of [[race,race.classifications[0],"results"],[season,season.standings[0],"standings"]]) {
    table.evidence = {[key]:{coverage:"partial",note:"<Only the podium survives>"}};
    assert.deepEqual(read(write(doc)),doc);
    const html = renderHTML(doc);
    assert.ok(html.includes(key+" · partial"));
    assert.ok(html.includes("&lt;Only the podium survives&gt;"));
    table.evidence[key].coverage = "some";
    assert.throws(() => write(doc));
  }
});

test("a single heat entry can lose laps while retaining its finish and recorded mark", () => {
  const race = structuredClone(require("../examples/valley-open.orr.json"));
  const [first,second] = race.sessions[0].heats[0].entries;
  first.evidence = {laps:{coverage:"partial",note:"<Receiver reset>"},finish:{coverage:"complete"}};
  first.lap_count = 6;
  first.laps = [10,10,10];
  first.marks = {best_3_consecutive:28};
  assert.deepEqual(read(write(race)),race);
  const warnings = () => require("..").inspect(race).warnings.filter(w=>/^ORR-03[01]/.test(w));
  assert.deepEqual(warnings(),[]);
  first.marks.best_3_consecutive = 35;
  assert.equal(warnings().length,1);
  first.laps = [{lap:1,time:10},{lap:3,time:10},{lap:4,time:10}];
  assert.deepEqual(warnings(),[]);
  const html = renderHTML(race);
  assert.equal(html.split("&lt;Receiver reset&gt;").length,2);
  assert.ok(html.includes("laps · partial"));
  assert.equal(second.evidence,undefined);
  first.evidence.laps.coverage = "some";
  assert.throws(() => write(race));
});

test("race, session and heat evidence is scoped and escaped", () => {
  const race = structuredClone(require("../examples/valley-open.orr.json"));
  for (const scope of [race,race.sessions[0],race.sessions[0].heats[0]]) {
    scope.evidence = {laps:{coverage:"partial",note:"<unsafe>"}};
    write(race);
    assert.ok(renderHTML(race).includes("&lt;unsafe&gt;"));
    scope.evidence.laps.coverage = "all";
    assert.throws(() => write(race));
    delete scope.evidence;
  }
});

test("catalogue search and missing record filter combine without opening links", () => {
  const html = renderHTML({...example,name:"<img onerror=bad>"});
  assert.match(html,/1 without a record/);
  assert.match(html,/&lt;img/);
  assert.doesNotMatch(html,/<img|href=|src=/);
  const search = {value:"", addEventListener(k,fn){ this[k]=fn; }};
  const check = {...search,checked:false}, output = {};
  const rows = example.races.map(r=>({textContent:r.name,querySelector:()=>!r.record}));
  const controls = {hidden:true,parentElement:{querySelectorAll:()=>rows},
    querySelector:key=>key.includes("search")?search:key.includes("checkbox")?check:output};
  enhance({querySelectorAll:key=>key===".orr-filters"?[controls]:[]});
  assert.equal(output.textContent,"2 of 2");
  search.value="OPEN";
  search.input();
  assert.deepEqual(rows.map(r=>r.hidden),[true,false]);
  check.checked=true;
  check.change();
  assert.equal(output.textContent,"0 of 2");
  search.value="";
  search.input();
  assert.deepEqual(rows.map(r=>r.hidden),[false,true]);
});
