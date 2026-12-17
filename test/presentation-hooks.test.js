"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {renderHTML,renderTable,renderLeaderboard,renderProfile,enhance} = require("open-race-record/viewer");
const riverside = require("../examples/class-divisions.orr.json");
const stock = {classId:"stock",division:"Pro"};

function rows(html) {
  return Array.from(html.matchAll(/<tr\b[^>]*>.*?<\/tr>/gs), m => m[0]).filter(row => row.includes("<td"));
}

test("a winner and a top qualifier can occupy different rows, even with renamed, reordered columns", () => {
  const [winner,tq] = rows(renderHTML(riverside,{...stock,view:"finish",
    columns:["change","qualifying","racer","position"],labels:{position:"Finish"}}));
  assert.match(winner,/<tr class="orr-row" data-position="1">/);
  assert.match(winner,/data-orr-column="position" class="[^"]*orr-position">1<\/td>/);
  assert.match(winner,/orr-movement" data-direction="up">\+1/);
  assert.doesNotMatch(winner,/data-tq/);
  assert.match(tq,/data-position="2" data-tq="true".*Kite/);
  assert.match(tq,/orr-movement" data-direction="down">−1/);
  for (const markup of [
    renderHTML(riverside,{...stock,view:"qualifying"}),
    renderLeaderboard(riverside,{...stock,type:"classifications",classificationId:"pro-qualifying"})
  ]) assert.match(rows(markup)[0],/data-position="1" data-tq="true".*Kite/);

  const uncertain = structuredClone(riverside);
  uncertain.classifications.find(c => c.id === "pro-qualifying").published = false;
  assert.doesNotMatch(renderHTML(uncertain,{...stock,view:"finish"}),/data-tq/);
  assert.doesNotMatch(renderHTML(riverside,{...stock,view:"finish",columns:["racer"]}),
    /data-position|data-tq|data-direction|orr-position/);
});

test("heat positions, non-finishes, unchanged places and missing comparisons stay distinct", () => {
  const heat = {kind:"heat",entries:[
    {participant:"a",start:3,position:3,status:"finished"},
    {participant:"b",start:1,position:4,status:"dnf"},
    {participant:"c",start:2,status:"dns"}
  ]};
  const [finished,dnf,dns] = rows(renderTable(heat));
  assert.match(finished,/data-position="3" data-status="finished"/);
  assert.match(finished,/orr-movement" data-direction="same">0/);
  assert.match(dnf,/data-position="4" data-status="dnf"/);
  assert.match(dns,/data-status="dns"/);
  assert.doesNotMatch(dns,/data-position/);
  assert.doesNotMatch(dnf + dns,/data-direction/);
  assert.doesNotMatch(renderTable(heat,{columns:["racer"]}),/data-status|data-position|data-direction/);
});

test("rank movement and rating change have independent directions and retain the original sort keys", () => {
  const board = {system:"Series",primary:"skill",entries:[
    {participant:"a",values:{skill:{value:1212,rank:3,previous_rank:4,change:-5}}},
    {participant:"b",values:{skill:{value:1212,rank:3,previous_rank:1,change:0}}},
    {participant:"c",values:{skill:{value:1100}}}
  ]};
  const [a,b,c] = rows(renderLeaderboard(board,{interactive:true,styles:{winner:"winner"},
    renderers:{movement:(_,context) => "<strong>"+context.html+"</strong>"}}));
  assert.match(a,/data-position="3"/);
  assert.match(b,/data-position="3"/);
  assert.match(a,/orr-movement" data-direction="up" data-orr-value="1"><strong>\+1<\/strong>/);
  assert.match(a,/orr-delta" data-direction="down" data-orr-value="-5">−5/);
  assert.match(b,/orr-movement" data-direction="down" data-orr-value="-2"/);
  assert.match(b,/orr-delta" data-direction="same" data-orr-value="0"/);
  assert.doesNotMatch(c,/data-position|data-direction/);
  assert.doesNotMatch(a + b + c,/winner/);
});

test("only selected host renderers run, after escaped cell content and safe links are ready", () => {
  const entries = [{participant:"a",position:2},{participant:"b",position:3}];
  const board = {kind:"finish",entries,renderers:{racer:"<script>bad()<\/script>"}};
  const key = 'heat" onclick="bad()';
  const html = renderTable(board,{
    participants:[{id:"a",name:"<A>"},{id:"b",name:"B"}],href:p => "/pilots/"+p.id,
    columns:["racer",key],extraColumns:[{key,label:"Heat",value:()=>"<2>"}],
    renderers:{
      racer(entry,cell) {
        assert.equal(entry,entries[cell.index]);
        assert.equal(cell.kind,"finish");
        assert.equal(cell.key,"racer");
        if (cell.index === 0) return "<b>"+cell.html+"</b>";
      },
      [key]:(_,cell) => "<span>"+cell.html+"</span>",
      position:() => assert.fail("hidden column rendered")
    }
  });
  assert.match(html,/<b><a href="\/pilots\/a">&lt;A&gt;<\/a><\/b>/);
  assert.match(html,/<td[^>]*><a href="\/pilots\/b">B<\/a><\/td>/);
  assert.match(html,/data-orr-column="heat&quot; onclick=&quot;bad\(\)"/);
  assert.match(html,/<span>&lt;2&gt;<\/span>/);
  assert.doesNotMatch(html,/<script>| onclick="|data-position/);
  assert.throws(()=>renderTable(board,{renderers:board.renderers}),TypeError);
  assert.doesNotMatch(renderTable(board),/<script>/);
});

test("profile finish, qualifying and rating rank remain independent, with no TQ or rank movement inferred", () => {
  const profile = {kind:"profile",participant:{callsign:"Sparrow"},results:[
    {event:"Cup",date:"2026-05-10",position:4,status:"dnf",qualifying:1,rank:3,change:-8}
  ]};
  const [result] = rows(renderProfile(profile));
  assert.match(result,/data-position="4" data-status="dnf"/);
  assert.match(result,/data-orr-column="position" class="orr-position"/);
  assert.match(result,/data-orr-column="rank"/);
  assert.match(result,/orr-delta" data-direction="down"/);
  assert.doesNotMatch(result,/data-tq|orr-movement/);
  assert.doesNotMatch(renderProfile(profile,{hooks:false}),/orr-row|data-position|orr-position|data-orr-column|data-direction/);
});

test("a second enhancement keeps user choices and expands only new sections", () => {
  const details = [{open:false}];
  const host = {querySelectorAll:selector => selector === "[data-orr-expand] details" ? details : []};
  enhance(host);
  assert.equal(details[0].open,true);
  details[0].open = false;
  details.push({open:false});
  enhance(host);
  assert.deepEqual(details.map(el => el.open),[false,true]);
});
