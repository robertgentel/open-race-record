"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {renderHTML, renderLeaderboard} = require("../viewer/orr-view.js");

function links(html) {
  return Array.from(html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gs), ([,href,label]) => ({href,label}));
}

test("field size evidence shows the provider wording and links only safe public sources", () => {
  const doc = {orr:"0.9",event:{id:"field"},participants:[
    {id:"p1",callsign:"Pilot One"},{id:"p2",callsign:"Pilot Two"},{id:"p3",callsign:"Pilot Three"}
  ],field_size:24,field_size_evidence:{basis:"starters",source:{url:"https://example.org/results"},value:"24 started"},
    classifications:[{id:"finish",kind:"finish",published:true,entries:[
      {participant:"p1",position:1},{participant:"p2",position:2},{participant:"p3",position:3}
    ]}]};
  const html = renderHTML(doc);
  assert.match(html,/24 started · 3 named/u);
  assert.ok(links(html).some(link => link.href === "https://example.org/results" && /Evidence/u.test(link.label)));
  const entrants = renderHTML({...doc,field_size_evidence:{...doc.field_size_evidence,basis:"entrants"}});
  assert.match(entrants,/24 entered · 3 named/u);

  for (const source of [{url:"javascript:alert(1)"},{url:"https://example.org/private",visibility:"private"}]) {
    const unsafe = renderHTML({...doc,field_size_evidence:{...doc.field_size_evidence,source}});
    assert.doesNotMatch(unsafe,/href="(?:javascript:|https:\/\/example\.org\/private)/u);
    assert.doesNotMatch(unsafe,/Evidence[^<]*<\/a>/u);
  }
});

test("unnamed results show Unknown pilot without exposing an ID or adding racer or leaderboard rows", () => {
  const doc = {orr:"0.9",event:{id:"mystery"},classes:[{id:"open",name:"Open"}],
    participants:[{id:"p1",callsign:"Known Pilot"},{id:"p2",callsign:"Second Pilot"},{id:"u2",unnamed:true}],
    classifications:[{id:"finish",kind:"finish",published:true,entries:[
      {participant:"p1",position:1},{participant:"p2",position:2},{participant:"u2",position:3}
    ],class:"open"}]};
  const html = renderHTML(doc,{view:"finish",classId:"open",href:p => "/pilots/" + p.id});
  const resultRows = Array.from(html.matchAll(/<tr class="orr-row"[^>]*>.*?<\/tr>/gs), ([row]) => row);
  const unnamedRow = resultRows.find(row => row.includes("Unknown pilot")) ?? "";
  assert.ok(unnamedRow);
  assert.doesNotMatch(html,/u2/u);
  assert.doesNotMatch(unnamedRow,/<a\b|href=|data-(?:racer|participant|host)/iu);
  assert.match(resultRows.find(row => row.includes("Known Pilot")),/href="\/pilots\/p1"/u);
  const racers = renderHTML(doc,{view:"racers",href:p => "/pilots/" + p.id});
  assert.doesNotMatch(racers,/Unknown pilot|u2/u);
  const board = renderLeaderboard(doc,{type:"classifications",classificationId:"finish",classId:"open",href:p => "/pilots/" + p.id});
  assert.doesNotMatch(board,/Unknown pilot|u2/u);
});

test("empty unassigned session warnings name and link to the session", () => {
  const doc = {orr:"0.9",event:{id:"multi"},classes:[{id:"open",name:"Open"},{id:"stock",name:"Stock"}],
    participants:[],sessions:[{id:"unused",name:"Unused Track Walk",kind:"practice",heats:[]}]};
  const html = renderHTML(doc);
  assert.match(html,/Unused Track Walk/u);
  const warningLink = links(html).find(link => link.href.includes("unused") && /Unused Track Walk/u.test(link.label));
  assert.ok(warningLink && html.includes('id="' + warningLink.href.slice(1) + '"'));
  assert.doesNotMatch(renderHTML(doc,{omit:["warnings"]}),/class="orr-warning"/u);
});

test("matching orders link to both class headings in the embed", () => {
  const doc = structuredClone(require("../examples/session-warning.orr.json"));
  doc.classifications[1].entries = doc.classifications[0].entries;
  const html = renderHTML(doc,{idPrefix:"demo"});
  const notice = html.match(/<p class="orr-warning">[^]*?identical finish results[.]<\/p>/u)?.[0];
  assert.ok(notice);
  for (const name of ["Open 5-inch","Micro Whoop"]) {
    const target = links(notice).find(link => link.label === name);
    assert.ok(target && target.href.startsWith("#demo-") && html.includes('id="' + target.href.slice(1) + '"'));
  }
});

test("duplicate catalogue snapshots show named, linked, escaped race rows", async () => {
  const {catalogueSnapshot} = require("..");
  const snapshot = async (id, name) => {
    const doc = structuredClone(require("../examples/session-warning.orr.json"));
    doc.event = {id,name,ids:{timing:"same"}};
    return catalogueSnapshot(doc);
  };
  const catalogue = {orr:"0.9",kind:"catalogue",races:[
    {id:"one",record:{path:"one.orr.json"},snapshot:await snapshot("one","A <First> Race")},
    {id:"two",record:{path:"two.orr.json"},snapshot:await snapshot("two","B Second Race")}
  ]};
  const html = renderHTML(catalogue);
  assert.match(html,/A &lt;First&gt; Race/u);
  assert.match(html,/B Second Race/u);
  assert.doesNotMatch(html,/A <First> Race/u);
  const warningLinks = links(html).filter(link => link.href.startsWith("#catalogue-race-"));
  assert.ok(warningLinks.some(link => link.href === "#catalogue-race-one" && /A &lt;First&gt; Race/u.test(link.label)));
  assert.ok(warningLinks.some(link => link.href === "#catalogue-race-two" && /B Second Race/u.test(link.label)));
  assert.match(html,/2 linked/u);
  for (const {href} of warningLinks) assert.ok(html.includes('id="' + href.slice(1) + '"'));
  catalogue.races[1].snapshot.classes = ["Stock"];
  assert.doesNotMatch(renderHTML(catalogue),/class="orr-warning"/u);
});
