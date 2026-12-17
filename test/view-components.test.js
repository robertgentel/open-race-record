"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {validate} = require("open-race-record/data");
const {renderHTML} = require("open-race-record/viewer");

function riverside() {
  const race = structuredClone(require("../examples/class-divisions.orr.json"));
  const heats = ["Shared open run", "Stock pro run", "Stock sport run"];
  race.sessions.forEach((session, index) => { session.heats[0].name = heats[index]; });
  return race;
}

function assertValid(record) {
  const {valid, errors} = validate(record);
  assert.equal(valid, true, errors.join("\n"));
}

function cells(html, tag) {
  return [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\/${tag}>`, "g"))]
    .map(([, text]) => text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());
}

function rows(html) {
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .map(([, body]) => cells(body, "td")).filter(row => row.length);
}

function isolated(html) {
  assert.doesNotMatch(html, /<nav\b|data-orr-race(?=[\s>])/);
}

test("the default remains a race page while the summary carries no detailed heat markup", () => {
  const race = riverside();
  assertValid(race);
  assert.equal(renderHTML(race), renderHTML(race, {view:"race"}));
  assert.match(renderHTML(race), /Stock pro run/);
  const summary = renderHTML(race, {view:"summary"});
  assert.match(summary, /Riverside Club Race/);
  assert.match(summary, /Open/);
  assert.match(summary, /Stock/);
  assert.doesNotMatch(summary, /Shared open run|Stock pro run|Stock sport run/);
  isolated(summary);
});

test("the finish component expands compact races without a race wrapper", () => {
  const race = require("../examples/club-sprint.orr.json");
  assertValid(race);
  const html = renderHTML(race, {view:"finish", columns:["position", "racer"]});
  assert.deepEqual(rows(html), [["1", "Kite"], ["2", "Finch"]]);
  isolated(html);
});

test("class views include both independently raced divisions and only one shared open heat", () => {
  const race = riverside();
  const targets = [];
  const link = target => { targets.push(target); return `/example/${target.id}`; };
  const stock = renderHTML(race, {view:"class", classId:"stock", link});
  assert.match(stock, /Stock pro run/);
  assert.match(stock, /Stock sport run/);
  assert.doesNotMatch(stock, /Shared open run/);
  const heatTargets = targets.filter(target => target.heatId === "h1");
  assert.deepEqual([...new Set(heatTargets.map(target => target.sessionId))].sort(), ["stock-pro", "stock-sport"]);
  assert.equal(new Set(heatTargets.map(target => target.id)).size, 2);
  for (const {id} of heatTargets) assert.ok(stock.includes(`href="/example/${id}"`));
  isolated(stock);

  const open = renderHTML(race, {view:"class", classId:"open"});
  assert.equal([...open.matchAll(/Shared open run/g)].length, 1);
  assert.doesNotMatch(open, /Stock pro run|Stock sport run/);
  const pro = renderHTML(race, {view:"division", classId:"stock", division:"Pro"});
  assert.match(pro, /Stock pro run/);
  assert.doesNotMatch(pro, /Shared open run|Stock sport run|Finch|Ember/);
  isolated(pro);
});

test("a selected division finish sorts published places and uses that division's qualifiers", () => {
  const race = riverside();
  const finish = race.classifications.find(table => table.id === "pro-finish");
  finish.entries = [{participant:"b", position:2, start:1}, {participant:"d", position:1, start:2}];
  assertValid(race);
  const before = structuredClone(race);
  const html = renderHTML(race, {view:"finish", classId:"stock", division:"Pro", classificationId:"pro-finish",
    columns:["position", "racer", "qualifying", "change"],
    labels:{position:"Place", racer:"Pilot", qualifying:"Grid qualifying", change:"Places moved"}});
  assert.deepEqual(cells(html, "th"), ["Place", "Pilot", "Grid qualifying", "Places moved"]);
  const [winner, runnerUp] = rows(html);
  assert.deepEqual(winner, ["1", "Orbit", "2", "+1"]);
  assert.deepEqual(runnerUp.slice(0, 2), ["2", "Kite"]);
  assert.match(runnerUp[2], /^1\s*TQ$/);
  assert.match(runnerUp[3], /^[-−]1$/);
  assert.doesNotMatch(html, /Shared open run|Stock pro run|Stock sport run|Finch|Ember/);
  assert.deepEqual(race, before);
  isolated(html);
});

test("qualifying and speed views select their own measured orders", () => {
  const race = riverside();
  const qualifying = race.classifications.find(table => table.id === "pro-qualifying");
  qualifying.measure = "best_lap";
  qualifying.entries[0].mark = 11.234;
  race.classifications.push({id:"pro-speed", kind:"speed", class:"stock", division:"Pro", published:true,
    measure:"best_lap", entries:[{participant:"d", position:1, mark:10.456}]});
  assertValid(race);
  const scope = {classId:"stock", division:"Pro"};
  const qualifiers = renderHTML(race, {...scope, view:"qualifying", classificationId:"pro-qualifying"});
  assert.match(qualifiers, /Kite/);
  assert.match(qualifiers, /11\.234/);
  assert.match(qualifiers, /\bTQ\b/);
  assert.doesNotMatch(qualifiers, /10\.456|Stock pro run/);
  isolated(qualifiers);

  const speed = renderHTML(race, {...scope, view:"speed", classificationId:"pro-speed"});
  assert.match(speed, /Orbit/);
  assert.match(speed, /10\.456/);
  assert.doesNotMatch(speed, /\bTQ\b|11\.234|Kite|Stock pro run/);
  isolated(speed);
});

test("sessions, heats and laps keep repeated heat IDs scoped to their session", () => {
  const race = riverside();
  const [pro, other] = race.sessions[1].heats[0].entries;
  pro.laps = [31.321];
  other.laps = [33.339];
  assertValid(race);
  const sessionId = "stock-pro", heatId = "h1";
  for (const options of [{view:"sessions", sessionId}, {view:"heat", sessionId, heatId}]) {
    const html = renderHTML(race, options);
    assert.match(html, /Stock pro run|31\.321/);
    assert.doesNotMatch(html, /Shared open run|Stock sport run|Finch|Ember/);
    isolated(html);
  }
  const laps = renderHTML(race, {view:"laps", sessionId, heatId, participantId:"d"});
  assert.match(laps, /31\.321/);
  assert.doesNotMatch(laps, /33\.339|Shared open run|Stock sport run/);
  isolated(laps);
});

test("brackets expose their scoped heats and racer lists support the participant link callback", () => {
  const race = require("../examples/drone-qualifying-double-elim.orr.json");
  assertValid(race);
  const bracket = renderHTML(race, {view:"bracket", bracketId:"main"});
  assert.match(bracket, /Winners round 1/);
  assert.match(bracket, /Elimination final/);
  assert.doesNotMatch(bracket, /Round 1 Heat 1/);
  isolated(bracket);

  const racers = renderHTML(riverside(), {view:"racers", href:person => `/pilots/${person.id}`});
  assert.match(racers, /href="\/pilots\/a"[^>]*>Finch/);
  assert.match(racers, /Stock/);
  assert.doesNotMatch(racers, /Shared open run|Stock pro run|Stock sport run/);
  isolated(racers);
});

test("rulings honor the heat scope and escape decision text", () => {
  const race = structuredClone(require("../examples/valley-open.orr.json"));
  race.rulings[0].decision = "Refund the <timed attempt>.";
  race.rulings.push({...race.rulings[0], id:"other-heat", scope:{session:"q", heat:"h2"}, decision:"Keep the second attempt."});
  assertValid(race);
  const html = renderHTML(race, {view:"rulings", sessionId:"q", heatId:"h1"});
  assert.match(html, /Refund the &lt;timed attempt&gt;\./);
  assert.doesNotMatch(html, /Keep the second attempt|<timed attempt>|<table\b/);
  isolated(html);
});

test("an unknown component or invalid scope cannot fall back to the full race", () => {
  const race = riverside();
  assert.throws(() => renderHTML(race, {view:"unknown"}), RangeError);
  assert.throws(() => renderHTML({kind:"season"}, {view:"finish"}), RangeError);
  for (const options of [
    {view:"class", classId:"missing"},
    {view:"division", classId:"stock", division:"missing"},
    {view:"finish", classificationId:"missing"},
    {view:"sessions", sessionId:"missing"},
    {view:"heat", sessionId:"stock-pro", heatId:"missing"},
    {view:"heat", heatId:"h1"},
    {view:"heat", classId:"open", sessionId:"stock-pro", heatId:"h1"},
    {view:"laps", sessionId:"stock-pro", heatId:"h1", participantId:"missing"},
    {view:"bracket", bracketId:"missing"}
  ]) {
    let html;
    try { html = renderHTML(race, options); }
    catch (error) {
      assert.ok(error instanceof RangeError, String(error));
      continue;
    }
    assert.doesNotMatch(html, /Finch|Kite|Ember|Orbit|<table\b/, JSON.stringify(options));
    isolated(html);
  }
});

test("a host can provide only the public rows, profile links, and additional standings columns", () => {
  const {renderTable} = require("open-race-record/viewer");
  assert.equal(require("open-race-record").renderTable, renderTable);
  const entries = [{participant:"b",position:1}, {participant:"a",status:"dnf"}];
  const board = {kind:"finish",entries};
  const html = renderTable(board, {
    participant:id => ({id, name:id === "a" ? "Finch" : "Red <Kite>"}),
    href:p => "/profiles/" + p.id,
    comparison:(_,i) => i ? {qualifying:1,tq:true} : {qualifying:2,change:1,speed:2},
    columns:["racer","position","speed","change","rating"],
    extraColumns:[{key:"rating",label:"Rating",numeric:true,value:(_,i) => i ? 0 : 1170,
      href:e => "/history/" + e.participant}],
    labels:{racer:"Driver"}, empty:"—", ariaLabel:"Club final", hooks:false,
    styles:{wrapper:"scroll",table:"results",numeric:"right",columns:{racer:"left"},gain:"up",tq:"badge"}
  });
  assert.deepEqual(cells(html,"th"),["Driver","#","Speed rank","Places gained","Rating"]);
  assert.deepEqual(rows(html),[["Red &lt;Kite&gt;","1","2","+1","1170"],["Finch TQ","DNF","—","—","0"]]);
  assert.match(html, /class="results" aria-label="Club final"/);
  assert.match(html, /class="left"><a href="\/profiles\/b"/);
  assert.match(html, /class="right"><a href="\/history\/a">0/);
  assert.match(html, /class="up">\+1/);
  assert.match(html, /class="badge"/);
  assert.doesNotMatch(html, /<nav|<section|<header|data-orr-/);
});

test("plain-text extensions escape labels and values, and skip unsafe links and unused columns", () => {
  const {renderTable} = require("open-race-record/viewer");
  const board = {kind:"racers",entries:[{id:"1",name:"<Pilot>",groups:[{name:"A & B",divisions:["U18"]}]}]};
  const html = renderTable(board,{
    href:() => " javascript:alert(1)", ariaLabel:'" onfocus="',
    columns:["racer","groups","extra"], extraColumns:[
      {key:"extra",label:"<script>",value:() => "<img>",href:() => "//outside.invalid/"},
      {key:"omitted",value:() => assert.fail("omitted callback should not run")}
    ]
  });
  assert.match(html,/&lt;script&gt;/);
  assert.match(html,/&lt;Pilot&gt;.*A &amp; B · U18.*&lt;img&gt;/);
  assert.doesNotMatch(html,/<script|<img|href=| onfocus="|javascript:/);
  assert.throws(() => renderTable(board,{extraColumns:[{key:"racer",value:()=>0}]}),TypeError);
  assert.throws(() => renderTable({kind:"unknown",entries:[]}),RangeError);
});

test("host timing columns preserve lap labels, partial marks and explicit exclusions", () => {
  const {renderTable} = require("open-race-record/viewer");
  const options = {participant:id => ({id,name:"A"}),lapNumbers:true,showExcludedTimes:false};
  const heat = renderTable({kind:"heat",entries:[{participant:"a",
    laps:[{lap:0,time:1.111},{lap:1,time:2.222,valid:false},{lap:4,time:63.456},71]}]},options);
  assert.match(heat, /1:03\.456/);
  assert.match(heat, /Start.*Excluded.*<small>4<\/small> 63\.456.*<small>5<\/small> 71\.000/);
  assert.doesNotMatch(heat,/2\.222/);
  const timing = renderTable({kind:"speed",measure:"laps_then_time",entries:[
    {participant:"a",mark:{laps:4,time:71}}, {participant:"b",mark:{laps:1}}
  ]},options);
  assert.deepEqual(rows(timing).map(row => row.at(-1)),["4 laps · 1:11.000","1 lap"]);
});

test("a view with no result never falls back to sessions, and ambiguous finals stay independent", () => {
  const race = riverside();
  const scope = {classId:"stock",division:"Pro"};
  const other = race.classifications.find(t => t.id === "pro-finish");
  race.classifications.push({...other,id:"alternate",kind:"official"});
  const html = renderHTML(race,{view:"finish",...scope,classificationId:"pro-finish"});
  assert.doesNotMatch(html,/Qualified|Top Qualifier|alternate/);
  assert.doesNotMatch(renderHTML(race,{view:"summary",omit:["results"]}), /<table|Stock pro run/);
  assert.doesNotMatch(renderHTML(race,{view:"grid",...scope}), /<table|Stock pro run/);
  assert.doesNotMatch(renderHTML(race,{view:"racers",participantId:"b"}), /Finch|Ember|Orbit/);
  assert.throws(() => renderHTML(race,{view:"finish",sessionId:"stock-pro"}),RangeError);
  assert.throws(() => renderHTML(race,{view:"division",division:"Pro"}),RangeError);
});

test("class views respect bracket references and show mixed heats once without guessing from ID suffixes", () => {
  const race = riverside();
  race.sessions.push({id:"mystery-stock",kind:"practice",heats:[{id:"h",name:"Unassigned practice",entries:[]}]});
  race.sessions.push({id:"b",kind:"bracket-round",heats:[{id:"h1",name:"Shared bracket heat",entries:[
    {participant:"b",position:1},{participant:"c",position:2,class:"open"}
  ]}]});
  race.brackets = [{id:"stock-draw",class:"stock",sessions:["b"]}];
  for (const classId of ["open","stock"]) {
    const html = renderHTML(race,{view:"class",classId});
    assert.equal(html.split("Shared bracket heat").length,2);
    assert.doesNotMatch(html,/Unassigned practice/);
  }
  assert.equal(renderHTML(race).split("Shared bracket heat").length,2);
  assert.doesNotMatch(renderHTML(race,{view:"bracket",bracketId:"stock-draw"}),/Stock pro run|Shared open run/);
});

test("embedded search and section markup leave host routing alone", () => {
  const {enhance} = require("open-race-record/viewer");
  const race = riverside();
  const html = renderHTML(race,{view:"race",idPrefix:"stage1"});
  assert.match(html,/id="stage1-class-open"/);
  assert.doesNotMatch(html,/<nav\b|href="#|data-orr-class-back|data-orr-division-back/);
  enhance({querySelectorAll:() => [],ownerDocument:{defaultView:{addEventListener:() => assert.fail("host routing")}}});
});

test("a guest class can inspect the mixed heat without acquiring the host's racers", () => {
  const race = {orr:"0.6",event:{id:"mixed"},classes:[{id:"open",name:"Open"},{id:"stock",name:"Stock"}],
    participants:[{id:"a",name:"Host"},{id:"b",name:"Guest"}],sessions:[{id:"s",kind:"practice",class:"open",
      heats:[{id:"1",entries:[{participant:"a",position:1},{participant:"b",class:"stock",position:2}]}]}]};
  assertValid(race);
  const roster = renderHTML(race,{view:"racers",classId:"stock"});
  assert.match(roster,/Guest/);
  assert.doesNotMatch(roster,/Host/);
  assert.match(renderHTML(race,{view:"heat",classId:"stock",sessionId:"s",heatId:"1"}),/Host.*Guest/);
});

test("a bracket can override the session class and cannot take another bracket's session standings", () => {
  const race = {orr:"0.6",event:{id:"two"},classes:[{id:"open",name:"Open"},{id:"stock",name:"Stock"}],
    participants:[{id:"a",name:"Alpha"},{id:"b",name:"Beta"}],
    brackets:["open","stock"].map(id => ({id:id+"-draw",name:id,class:id,type:"bracket-single",sessions:["both"]})),
    sessions:[{id:"both",kind:"bracket-round",class:"open",seeds:["a","b"],
      standings:[{participant:"a",position:1},{participant:"b",position:2}],
      heats:[
        {id:"a",bracket:"open-draw",entries:[{participant:"a",position:1}]},
        {id:"b",bracket:"stock-draw",entries:[{participant:"b",position:1}]}
      ]}]};
  assertValid(race);
  const heat = {view:"heat",sessionId:"both",heatId:"b"};
  assert.doesNotMatch(renderHTML(race,{...heat,classId:"open"}), /Beta|<table/);
  assert.match(renderHTML(race,{...heat,classId:"stock"}), /Heat 2.*Beta/);
  for (const same of [false,true]) {
    if (same) race.brackets[1].class = "open";
    assertValid(race);
    const scoped = renderHTML(race,{view:"bracket",bracketId:"open-draw"});
    assert.match(scoped,/Alpha/);
    assert.doesNotMatch(scoped,/Beta|Seeds/);
  }
});
