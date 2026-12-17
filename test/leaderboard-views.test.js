"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const {leaderboardRows, renderHTML, renderLeaderboard} = require("../viewer/orr-view.js");

function tableRows(html) {
  return Array.from(html.matchAll(/<tbody>(.*?)<\/tbody>/gs), ([,body]) =>
    Array.from(body.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs), ([,row]) =>
      Array.from(row.matchAll(/<td\b[^>]*>(.*?)<\/td>/gs), ([,cell]) => cell.replace(/<[^>]*>/g, ""))
    )
  ).flat();
}

function noRows(doc, opts) {
  let html;
  try {
    html = renderLeaderboard(doc, opts);
  } catch (error) {
    if (error instanceof RangeError) return;
    throw error;
  }
  assert.deepEqual(tableRows(html), []);
}

function standings(participant, scope = {}) {
  return {published:true, ...scope, entries:[{participant, position:1, points:12}]};
}

function rating(participant, system, scope = {}) {
  return {system, primary:"score", ...scope,
    entries:[{participant, values:{score:{value:12, rank:1}}}]};
}

function season() {
  return {
    orr:"0.6", kind:"season", calendar:{id:"autumn", name:"Autumn Series"}, season:{id:"2026"},
    classes:[{id:"open", name:"Open"}, {id:"stock", name:"Stock"}],
    rounds:[{id:"r1", name:"Opening Round", event:"opening"}, {id:"r2", name:"Second Round", event:"second"}],
    participants:[
      {id:"root", callsign:"Root Racer"}, {id:"open", callsign:"Open Racer"},
      {id:"previous", callsign:"Earlier Racer"}, {id:"stock", callsign:"Stock Racer"},
      {id:"division", callsign:"Other Division Racer"}, {id:"rated", callsign:"Rated Racer"}
    ],
    standings:[standings("root")],
    ratings:[rating("root", "Root Rating")],
    series:[{id:"club", name:"Club Cup", rounds:[{round:"r1"}, {round:"r2"}], standings:[
      standings("open", {class:"open", division:"Sport", after_round:"r2"}),
      standings("previous", {class:"open", division:"Sport", after_round:"r1"}),
      standings("stock", {class:"stock", division:"Sport", after_round:"r2"}),
      standings("division", {class:"open", division:"Pro", after_round:"r2"})
    ], ratings:[rating("rated", "Club Rating", {class:"open", division:"Sport", after_round:"r2"})]}]
  };
}

test("a leaderboard scope selects the root or one series and intersects class, division, round and type", () => {
  const doc = season(), before = structuredClone(doc);
  const root = renderLeaderboard(doc, {type:"standings"});
  assert.equal(tableRows(root).length, 1);
  assert.match(root, /Root Racer/);
  assert.doesNotMatch(root, /Root Rating|Open Racer|Club Rating/);

  const scope = {seriesId:"club", classId:"open", division:"Sport", afterRound:"r2"};
  const options = {...scope, type:"standings"};
  const html = renderLeaderboard(doc, options);
  assert.equal(tableRows(html).length, 1);
  assert.match(html, /Open Racer/);
  assert.doesNotMatch(html, /Earlier Racer|Stock Racer|Other Division Racer|Root Racer|Rated Racer/);
  assert.deepEqual(tableRows(renderHTML(doc, {...options, view:"leaderboard"})), tableRows(html));

  const ratings = renderLeaderboard(doc, {...scope, type:"ratings"});
  assert.equal(tableRows(ratings).length, 1);
  assert.match(ratings, /Club Rating/);
  assert.match(ratings, /Rated Racer/);
  assert.doesNotMatch(ratings, /Root Rating|Open Racer/);
  assert.deepEqual(doc, before);

  for (const mismatch of [{seriesId:"absent"}, {classId:"absent"}, {division:"absent"}, {afterRound:"absent"},
    {participantId:"stock"}, {type:"absent"}, {classificationId:"absent"}]) {
    noRows(doc, {...options, ...mismatch});
  }
});

test("participant and classification selections leave unrelated entrants and team orders out", () => {
  const doc = {
    orr:"0.6", kind:"leaderboard",
    participants:[{id:"a", callsign:"Atlas"}, {id:"b", callsign:"Beacon"}],
    organizations:[{id:"team", kind:"team", name:"Team <North>"}],
    classifications:[
      {id:"solo", kind:"finish", published:true, entries:[{participant:"a", position:1}, {participant:"b", position:2}]},
      {id:"teams", kind:"points", published:true, scope:"team", entries:[{org:"team", position:1, points:0, members:["b"]}]}
    ]
  };
  const selected = renderLeaderboard(doc, {type:"classifications", classificationId:"solo", participantId:"a"});
  assert.equal(tableRows(selected).length, 1);
  assert.match(selected, /Atlas/);
  assert.doesNotMatch(selected, /Beacon|Team /);

  const team = renderHTML(doc, {view:"leaderboard", type:"classifications", classificationId:"teams"});
  assert.equal(tableRows(team).length, 1);
  assert.match(team, /Team &lt;North&gt;/);
  assert.match(team, /Beacon/);
  assert.ok(tableRows(team)[0].includes("0"));
  assert.doesNotMatch(team, /Atlas|Team <North>/);
  noRows(doc, {type:"classifications", classificationId:"absent"});
  noRows(doc, {type:"classifications", classificationId:"solo", participantId:"absent"});
});

function pointsSnapshot() {
  return {entries:[
    {participant:"c", position:4, previous_position:2, points:1, by_round:{r2:1}},
    {participant:"a", position:1, previous_position:1, points:0, by_round:{r2:4, r1:0}, dropped:["r2"],
      adjustments:[{points:-2, reason:"Penalty <reviewed>", round:"r2"}]},
    {participant:"b", position:1, previous_position:3, points:3, by_round:{r1:3}},
    {participant:"d"}
  ]};
}

test("standings preserve ties, signed movement and round zeroes without adding missing values", () => {
  const snapshot = pointsSnapshot(), before = structuredClone(snapshot);
  const rows = leaderboardRows(snapshot);
  assert.deepEqual(rows.slice(0, 3).map(row => row.cells.position), [1, 1, 4]);
  const byId = new Map(rows.map(row => [row.entry.participant, row.cells]));
  assert.equal(byId.get("a").points, 0);
  assert.equal(byId.get("a").movement, 0);
  assert.equal(byId.get("a")["round.r1"], 0);
  assert.equal(byId.get("a")["round.r2"], 4);
  assert.equal(byId.get("b").movement, 2);
  assert.equal(byId.get("c").movement, -2);
  assert.ok(byId.get("b")["round.r2"] == null);
  assert.ok(byId.get("d").position == null);
  assert.ok(byId.get("d").points == null);
  assert.ok(byId.get("d").movement == null);
  assert.deepEqual(snapshot, before);
});

test("standings honor organizer round order and safely render participant names and custom columns", () => {
  const participants = [{id:"a", callsign:"A <Pilot>"}, {id:"b", name:"B & Pilot"}, {id:"c", name:"C"}, {id:"d", name:"D"}];
  const rounds = [{id:"r1", name:"Opening <Round>"}, {id:"r2", name:"Final & Round"}];
  const snapshot = pointsSnapshot(), before = structuredClone(snapshot);
  const html = renderLeaderboard(snapshot, {participants, rounds});
  assert.ok(html.includes("Opening &lt;Round&gt;") && html.includes("Final &amp; Round"));
  assert.ok(html.indexOf("Opening &lt;Round&gt;") < html.indexOf("Final &amp; Round"));
  assert.match(html, /A &lt;Pilot&gt;/);
  assert.match(html, /B &amp; Pilot/);
  assert.match(html, /Penalty &lt;reviewed&gt;/);
  assert.match(html, /dropped/i);
  assert.doesNotMatch(html, /<Pilot>|<reviewed>/);

  const customized = renderLeaderboard(snapshot, {participants, rounds, empty:"unrecorded",
    columns:["round.r1", "points", "comment"], labels:{points:"Total <points>"},
    extraColumns:[{key:"comment", label:"Notes", value:() => "<qualifier>"}]});
  assert.match(customized, /Opening &lt;Round&gt;.*Total &lt;points&gt;.*Notes/s);
  assert.doesNotMatch(customized, /Final &amp; Round|<qualifier>/);
  assert.deepEqual(tableRows(customized).find(row => row[0] === "0"), ["0", "0", "&lt;qualifier&gt;"]);
  assert.ok(tableRows(customized).some(row => row[0] === "unrecorded"));
  assert.deepEqual(snapshot, before);
});

test("rating rows follow recorded ranks even when scores differ and sort by the primary metric only without ranks", () => {
  const dimensions = [{key:"score", name:"Score"}, {key:"grade", name:"Grade"}];
  const snapshot = {system:"Rated Board", dimensions, primary:"score", entries:[
    {participant:"b", values:{score:{value:120, rank:2, previous_rank:1, change:-10}}},
    {participant:"a", values:{score:{value:0, rank:1, previous_rank:1, change:0, percentile:0}}},
    {participant:"c", values:{score:{value:140, rank:2, previous_rank:4, change:10}}},
    {participant:"d", values:{grade:{grade:"A <guest>"}}}
  ]};
  const before = structuredClone(snapshot);
  const rows = leaderboardRows(snapshot);
  assert.equal(rows[0].entry.participant, "a");
  assert.deepEqual(rows.slice(0, 3).map(row => row.cells.position), [1, 2, 2]);
  assert.equal(rows[0].cells["value.score"], 0);
  assert.equal(rows[0].cells.change, 0);
  assert.equal(rows[0].cells.movement, 0);
  const byId = new Map(rows.map(row => [row.entry.participant, row.cells]));
  assert.equal(byId.get("b").movement, -1);
  assert.equal(byId.get("c").movement, 2);
  assert.ok(rows[3].cells.position == null);
  assert.ok(rows[3].cells["value.score"] == null);
  assert.deepEqual(snapshot, before);

  const participants = ["a", "b", "c", "d"].map(id => ({id, name:`Racer ${id}`}));
  const html = renderLeaderboard(snapshot, {participants});
  assert.match(html, /A &lt;guest&gt;/);
  assert.doesNotMatch(html, /A <guest>/);

  const noRanks = {...snapshot, dimensions:[{key:"score", higher_is_better:false}], entries:[
    {participant:"b", values:{score:{value:7}}}, {participant:"a", values:{score:{value:0}}}
  ]};
  const sorted = leaderboardRows(noRanks);
  assert.deepEqual(sorted.map(row => row.entry.participant), ["a", "b"]);
  assert.ok(sorted.every(row => row.cells.position == null));
});

test("ranking columns join identities without sorting the finish or carrying ratings across classes", () => {
  const {renderTable} = require("../viewer/orr-view.js");
  const participants = [{id:"a",name:"A"}, {id:"b",name:"B"}, {id:"c",name:"C"}];
  const result = {kind:"finish",class:"stock",entries:participants.map((p,i) => ({participant:p.id,position:i+1}))};
  const rating = {system:"League",class:"stock",primary:"ability",entries:[
    {participant:"b",values:{ability:{value:1340,rank:1,previous_rank:4,change:22}}},
    {participant:"a",values:{ability:{value:1200,rank:6,previous_rank:6,change:0}}}
  ]};
  const columns = ["position","racer","rank","rankChange","rating","ratingChange"];
  const expected = [["1","A","6","0","1200","0"], ["2","B","1","+3","1340","+22"], ["3","C","","","",""]];
  const options = {participants,columns,rating};
  assert.deepEqual(tableRows(renderTable(result,options)),expected);
  assert.deepEqual(tableRows(renderTable({...result,class:"open"},options)),expected.map(row => row.slice(0,2)));
  const doc = {orr:"0.6",event:{id:"final"},participants,classes:[{id:"stock"}],
    classifications:[{...result,id:"f",published:true}],ratings:[{...rating,id:"cup"}]};
  assert.deepEqual(tableRows(renderHTML(doc,{view:"finish",columns,ratingId:"cup"})),expected);
  assert.throws(() => renderHTML(doc,{view:"finish",ratingId:"other"}),RangeError);
  assert.doesNotMatch(renderHTML(doc,{view:"finish",columns}), /1340|1200/);
});

test("a profile shows only the selected system and leaves gaps in history", () => {
  const {renderRacerSummary,renderRatingHistory} = require("open-race-record");
  const doc = {kind:"leaderboard",participants:[{id:"a",callsign:"Sky <A>"},{id:"b",name:"Other"}],
    rounds:["start","middle","end"].map(id => ({id})),
    ratings:["end","middle","start"].map((id,i) => ({
      system:"Cup",primary:"skill",after_round:id,dimensions:[{key:"skill",name:"Skill & form"}],
      entries:[{participant:i === 1 ? "b" : "a",values:{skill:{value:101-i,rank:1,change:0,percentile:93}}}]
    }))};
  const o = {participantId:"a"};
  const history = renderRatingHistory(doc,o);
  assert.deepEqual(tableRows(history).map(r => r[0]),["start","middle","end"]);
  assert.match(history,/Sky &lt;A&gt;.*Skill &amp; form/);
  assert.match(history,/<svg[^>]*aria-hidden="true"/);
  assert.doesNotMatch(history,/<path [^>]*d="[^"]*L|Other|Sky <A>/);
  assert.match(renderRacerSummary(doc,o),/101.*Percentile 93.*meter/);
  assert.equal(renderRacerSummary(doc,{participantId:"b"}),"");
  const filtered = renderLeaderboard(doc,{participantId:"b"});
  assert.match(filtered,/selected>After end/);
  assert.match(filtered,/After end<\/p><p class="orr-m">No result for this racer/);
  assert.deepEqual(tableRows(filtered).length,1);
  assert.doesNotMatch(filtered,/Sky/);
  assert.equal(renderRatingHistory(doc,{...o,dimension:"absent"}),"");
  assert.equal(renderRacerSummary(doc,{participantId:"missing"}),"");
  doc.ratings.push({...doc.ratings[0],system:"Other"});
  assert.throws(() => renderRacerSummary(doc,o),RangeError);
  assert.equal(renderRatingHistory(doc,{...o,system:"Cup"}),history);
});

test("dated snapshots use the recorded calendar and never replace a missing participant with older results", () => {
  const doc = require("../examples/league.leaderboard.orr.json");
  const html = renderLeaderboard({...doc,standings:doc.standings.slice().reverse()},{type:"standings"});
  assert.match(html,/After Rooftop Opener.*selected>After Night Final/s);
  assert.match(html,/Dropped/);
  assert.match(html,/class="orr-adjust"/);
  assert.match(html,/Vesper <span class="orr-sub">Nico Park<\/span><br> Switch/);
  assert.equal(renderLeaderboard(doc,{type:"ratings",afterRound:"opener"}),"");
  assert.doesNotMatch(renderLeaderboard(doc,{interactive:false}), /data-orr-order|<select|type="search"/);
  assert.throws(() => renderLeaderboard({kind:"entries",entries:[]}),RangeError);
});
