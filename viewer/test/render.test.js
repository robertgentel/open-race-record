// Renders sample ORR files and checks the page has its parts. Usage: node test/render.test.js [file.orr.json ...]
const fs = require("fs"), path = require("path"), V = require("../orr-view.js");
const ex = path.join(__dirname, "../../examples");
const files = process.argv.slice(2).length ? process.argv.slice(2) :
  fs.readdirSync(ex).filter(f => f.endsWith(".orr.json") && !f.includes(".season.") && !f.includes(".entries.") && !/\.changes\.|-trail\./.test(f)).map(f => path.join(ex, f));
let bad = 0;
for (const f of files) {
  const doc = JSON.parse(fs.readFileSync(f, "utf8")), h = V.renderHTML(doc);
  const heats = (doc.sessions || []).reduce((n, s) => n + (s.heats || []).length, 0), drawn = (h.match(/class="orr-t orr-heat"/g) || []).length;
  const ok = h.startsWith('<div class="orr"') && drawn === heats;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${path.basename(f)}: ${heats} heats, ${drawn} drawn, ${Math.round(h.length / 1024)} KB`);
}
const assert = require("node:assert/strict");
const {renderComponent} = require("../orr-elements.js");
const compactRace = {...require("../../examples/club-sprint.orr.json"), orr:"0.11"};
assert.match(renderComponent("orr-race",compactRace), /^<orr-race>.*Dock Sprint.*Kite.*Finch.*<\/orr-race>$/s);
assert.match(renderComponent("orr-results",compactRace), /^<orr-results>.*Kite.*Finch.*<\/orr-results>$/s);

// An incomplete record keeps distinct entrants and a surviving end date.
const partial = {
  orr: "0.4", event: {id: "race1", date_end: "2026-05-12"},
  participants: [{id: "p47"}, {id: "p<48>"}],
  classifications: [{id: "final", kind: "official", published: true,
    entries: [{participant: "p47", position: 1}, {participant: "p<48>", position: 2}]}]
};
const html = V.renderHTML(partial);
assert.ok(html.includes("Unknown participant (p47)"));
assert.ok(html.includes("Unknown participant (p&lt;48&gt;)"));
assert.ok(html.includes("Ended 2026-05-12"));
assert.deepEqual(partial.participants, [{id: "p47"}, {id: "p<48>"}]);

// The profile supplies the settings. A name or template alone says nothing about how to rank the heats.
const profile = "repeated-heats-v1";
const firstTo = {until:{wins:2}, max_heats:3, opening_win:true, rank:["wins","position-sum","last"]};
const eligible = {participant:"p1", reason:"Won <qualifying>"};
function finalPage(repeat, opening_eligibility) {
  return V.renderHTML({orr:"0.6", event:{id:"cup"}, participants:[{id:"p1",name:"Kai"}], sessions:[{
    id:"final", kind:"final", name:"Chase the Ace", template:"first-to-two", rules:{repeat}, opening_eligibility,
    heats:[{id:"internal-a",run:1,entries:[{participant:"p1",position:1}]},{id:"internal-b",run:2,entries:[]}]
  }]});
}
const final = finalPage({profile,...firstTo}, eligible);
assert.match(final, /First to 2 wins, up to 3 heats/);
assert.match(final, /most wins, then lowest sum of all finishing places, then best finish in the last heat/);
assert.match(final, /Entrants still tied share a place/);
assert.match(final, /Eligible for an opening win · Kai · Won &lt;qualifying&gt;/);
assert.match(final, /Heat 1.*Heat 2/);
assert.equal(final.match(/class="orr-t orr-heat"/g).length, 2);
assert.doesNotMatch(final, /internal-|p1|<qualifying>|repeated-heats-v1|position-sum/);
assert.match(finalPage({profile,...firstTo}, null), /No entrant is eligible/);
assert.match(finalPage({profile,...firstTo}), /eligibility is unconfirmed/);
assert.doesNotMatch(finalPage(firstTo), /First to 2 wins|most wins/);
const fixed = finalPage({profile, count:3, best:2, rank:["position-sum","last"]});
assert.match(fixed, /Run 3 heats\. Rank by lowest sum of the best 2 finishes, then best finish in the last heat/);
assert.doesNotMatch(fixed, /First to|opening win|most wins/i);

const rules = JSON.parse(fs.readFileSync(path.join(ex, "rules/repeated-heats.rules.orr.json"), "utf8"));
const examples = V.renderHTML(rules);
assert.match(examples, /First to 2 wins.*Finish order.*Counted.*Uncounted.*Expected standings/);
assert.match(examples, /Expected result · Pending/);
assert.doesNotMatch(examples, /<pre/);

// A draw is readable before any heat has been run. A label alone never supplies its settings.
const presets = require("../../schema/format-presets.json");
const starting = id => structuredClone(presets.find(p => p.id === id).session);
function drawPage(session, options) {
  return V.renderHTML({orr:"0.6",event:{id:"summer"},
    participants:[{id:"x",name:"Private",callsign:"Red <Fox>"},{id:"y",callsign:"Blue & Gold"}],
    sessions:[{id:"internal-s",...session}]},options);
}
for (const [id, expected] of [
  ["single-elimination", /Single elimination.*Up to 2 per heat.*Winner advances/],
  ["double-elimination", /Double elimination.*If the unbeaten finalist loses, run a deciding heat/],
  ["four-up-double-elimination", /Four-racer double elimination.*Top two advance.*One grand final/],
  ["ladder-mains", /A-Main up to 8.*Lower mains up to 8.*Top 2 advance/],
  ["last-chance", /Final of up to 8.*6 direct spots.*Top 2 advance/],
  ["multi-stage", /Stage 1.*Up to 4 per heat.*Top 2 advance.*final when 4 or fewer/],
  ["round-robin", /Round robin.*1 race per pair.*Equal totals share a place/],
  ["seeded-heats", /Seeded heats.*1 round.*Up to 4 per heat.*Snake seeding/],
  ["relay", /Team relay.*3 legs of 3 laps.*Shortest elapsed time wins/],
  ["team-endurance", /Team endurance.*Most laps wins.*Shorter elapsed time breaks ties/]
]) {
  const plan = drawPage(starting(id));
  assert.match(plan, /Race format.*<details [^>]* open>/);
  assert.match(plan, expected);
  assert.doesNotMatch(plan, /internal-s|undefined|orr-heat|<strong>Seeds|How the result was decided/);
}
const seeded = {kind:"heat-round",name:"Saturday <races>",seeds:["y","x"],
  rules:{draw:{type:"heats",rounds:2,seeding:"groups",size:3}}};
const planPage = drawPage(seeded);
assert.match(planPage, /Saturday &lt;races&gt;.*2 rounds.*Consecutive seeds.*Rotate the starting order/);
assert.match(planPage, /Seeds.*1\.&nbsp;Blue &amp; Gold · 2\.&nbsp;Red &lt;Fox&gt;/);
assert.doesNotMatch(planPage.split('id="race-racers"')[0], /Private|<Fox>|<races>/);
assert.match(planPage.split('id="race-racers"')[1], /Red &lt;Fox&gt;.*Private/);
const redacted = drawPage(seeded,{name:p=>"<i>Guest "+(p.id==="x" ? "A" : "B")+"</i>",open:[]});
assert.match(redacted, /Seeds.*<i>Guest B<\/i>.*<i>Guest A<\/i>/);
assert.doesNotMatch(redacted, /Private|Blue|Red| open>/);
assert.deepEqual(seeded.seeds, ["y","x"]);
const labelOnly = drawPage({kind:"bracket-round",format:{type:"bracket-double"},
  template:"double-elimination@1",seeds:["y","x"]});
assert.match(labelOnly,/Seeds.*Blue/);
assert.doesNotMatch(labelOnly,/deciding heat|grand final|first loss/);
assert.match(drawPage({kind:"main",rules:{draw:{type:"mains",size:8,lower_size:6,advance:1}}}),
  /Lower mains up to 6.*Winner advances/);
assert.match(drawPage({kind:"bracket-round",rules:{draw:{type:"double-elimination",reset:false}}}),
  /Head to head.*One grand final/);
const multi = starting("multi-stage");
multi.rules.draw.stages.push({size:3,advance:1});
multi.heats = [{id:"internal-1",entries:[]},{id:"internal-2",entries:[]}];
const multiPage = drawPage(multi);
assert.match(multiPage, /Stage 1.*Stage 2.*Up to 3 per heat.*Winner advances.*Heat 1.*Heat 2/);
assert.doesNotMatch(multiPage,/internal-|final_size|bracket-round@/);

// Side labels follow the destination of a progression, even if both sessions
// have a heat with the same local ID. Archived tokens retain their meaning.
const bracketRace = {
  orr:"0.6",event:{id:"sprint"},participants:[{id:"x",name:"Private",callsign:"Red <Fox>"}],
  sessions:[
    {id:"a",kind:"bracket-round",heats:[{id:"h",side:"winners",entries:[]}]},
    {id:"b",kind:"bracket-round",heats:[{id:"h",side:"elimination",entries:[]}]}
  ],
  progressions:[
    {participant:"x",from:{session:"a",heat:"h"},to:{session:"b",heat:"h"},reason:"to-elimination-bracket"},
    {participant:"x",to:{session:"a",heat:"h"},reason:"time-qualifier"}
  ]
};
const sides = V.renderHTML(bracketRace);
assert.match(sides,/<b>Winners bracket<\/b>/);
assert.match(sides,/<b>Elimination bracket<\/b>/);
assert.match(sides,/To Elimination bracket<\/strong> · Red &lt;Fox&gt;/);
assert.match(sides,/Qualified on time<\/strong> · Red &lt;Fox&gt;/);
assert.doesNotMatch(sides.split('id="race-racers"')[0],/Private|<Fox>|loser/i);
const archive = structuredClone(bracketRace);
archive.sessions[1].heats[0].side = "losers";
archive.progressions[0].reason = "drop-to-losers";
archive.progressions[1].reason = "fastest-loser";
const untouched = structuredClone(archive);
assert.equal(V.renderHTML(archive),sides);
assert.deepEqual(archive,untouched);
archive.sessions[1].name = "Losers round 1";
archive.sessions[1].heats[0].name = "Losers final";
assert.match(V.renderHTML(archive),/Losers round 1.*Losers final/);

// A session can override one side and inherit the rest. Inference is only
// valid when a single bracket includes the session.
bracketRace.brackets = [
  {id:"one",sessions:["b"],side_labels:{elimination:"Lower <A>",final:"Decider"}},
  {id:"two",sessions:[],side_labels:{elimination:"Lower B",final:"Final B"}}
];
const second = bracketRace.sessions[1];
assert.match(V.renderHTML(bracketRace),/To Lower &lt;A&gt;/);
bracketRace.brackets[1].sessions.push("b");
assert.equal(V.renderHTML(bracketRace),sides);
second.bracket = "two";
assert.match(V.renderHTML(bracketRace),/To Lower B/);
second.heats[0].bracket = "one";
assert.match(V.renderHTML(bracketRace),/To Lower &lt;A&gt;/);
second.heats.push({id:"f",side:"final",name:"Showdown",entries:[]});
second.side_labels = {elimination:"Losers bracket"};
const custom = V.renderHTML(bracketRace,{name:()=>"<i>Guest</i>"});
assert.match(custom,/To Losers bracket<\/strong> · <i>Guest<\/i>/);
assert.match(custom,/Heat 1 · Losers bracket.*Showdown · Final B/);
assert.doesNotMatch(custom,/Red|Private|Lower|<A>|Elimination bracket/);
assert.match(drawPage({...starting("double-elimination"),side_labels:{elimination:"Lower <A>"}}),
  /from Winners bracket to Lower &lt;A&gt;/);

// Division results and sessions stay inside the explicitly named division.
const divided = {orr:"0.6", event:{id:"cup"}, classes:[{id:"open",name:"Open",divisions:["Pro","Club"]}],
  participants:[{id:"a",name:"A",divisions:["Pro"],class_divisions:{open:["Pro"]}},
    {id:"b",name:"B",divisions:["Club"],class_divisions:{open:["Club"]}}],
  classifications:[
    {id:"pro",kind:"official",class:"open",division:"Pro",entries:[{participant:"a",position:1}]},
    {id:"club",kind:"official",class:"open",division:"Club",entries:[{participant:"b",position:1}]}
  ], sessions:[
    {id:"pro-qual",kind:"qualifying",class:"open",division:"Pro",heats:[{id:"p",entries:[{participant:"a",position:1}]}]},
    {id:"club-qual",kind:"qualifying",class:"open",division:"Club",heats:[{id:"c",entries:[{participant:"b",position:1}]}]}
  ]};
const divisionHTML = V.renderHTML(divided);
const proHTML = divisionHTML.slice(divisionHTML.indexOf('id="race-division-open-Pro"'), divisionHTML.indexOf('id="race-division-open-Club"'));
const clubHTML = divisionHTML.slice(divisionHTML.indexOf('id="race-division-open-Club"'), divisionHTML.indexOf('id="race-racers"'));
assert.match(proHTML,/>A<\/td>/); assert.doesNotMatch(proHTML,/>B<\/td>|race-heat-club/);
assert.match(clubHTML,/>B<\/td>/); assert.doesNotMatch(clubHTML,/>A<\/td>|race-heat-pro/);
assert.doesNotMatch(divisionHTML,/>Division<\/th>/);
const mixed = structuredClone(divided);
mixed.classes[0].divisions = ["Pro", "Club"];
mixed.classifications[0].division = "Pro <A>";
mixed.classifications.push({id:"overall",kind:"official",class:"open",entries:[{participant:"a",position:1},{participant:"b",position:2}]});
mixed.sessions.push({id:"shared-practice",kind:"practice",class:"open",heats:[{id:"shared",entries:[]}]});
const mixedHTML = V.renderHTML(mixed);
assert.match(mixedHTML, /Pro &lt;A&gt;/);
assert.match(mixedHTML, /data-orr-overall>.*Final result<\/h3>.*Division<\/th>/);
assert.match(mixedHTML, />A<\/td><td[^>]*>Pro<\/td>/);
assert.equal((mixedHTML.match(/orr-k-practice/g) || []).length, 1);
assert.equal((mixedHTML.match(/Final result/g) || []).length, 3);
const standalone = {orr:"0.6",event:{id:"single"},classes:[{id:"x",divisions:["Senior","Junior"]}],
  classifications:[{id:"senior",kind:"official",division:"Senior",entries:[{participant:"s",position:1}]}],
  participants:[{id:"s",name:"Sam"}]};
assert.match(V.renderHTML(standalone),/Senior/);

// One standings table can read across a contest, while the original orders
// and each heat keep their own entries, measurements and decisions.
const summaryRace = {
  orr:"0.6", event:{id:"cup"}, classes:[{id:"open",name:"Open"}],
  participants:[{id:"a",callsign:"Atlas"},{id:"b",callsign:"Beacon"}],
  classifications:[
    {id:"final",kind:"official",class:"open",field:"cup",session:"f",published:true,
      entries:[{participant:"a",position:1},{participant:"b",position:2}]},
    {id:"qual",kind:"qualifying",field:"cup",published:true,entries:[{participant:"b",position:1},{participant:"a",position:2}]},
    {id:"grid",kind:"grid",class:"open",field:"cup",session:"f",published:true,
      entries:[{participant:"b",position:2},{participant:"a",position:4}]},
    {id:"speed",kind:"speed",class:"open",field:"cup",measure:"best_lap",published:false,
      entries:[{participant:"b",position:1,mark:9.9},{participant:"a",position:2,mark:10.2}]},
    {id:"other",kind:"qualifying",class:"open",field:"unrelated",published:true,entries:[{participant:"a",position:1}]}
  ],
  sessions:[{id:"f",class:"open",kind:"final",heats:[{id:"h1",entries:[{participant:"a",position:1,laps:[10.2]}]}]}],
  rulings:[{id:"decision",scope:{session:"f",heat:"h1"},by:"Director",decision:"Lap <upheld>",reason:"Reviewed replay"}]
};
const summaryHTML = V.renderHTML(summaryRace);
const [stands] = summaryHTML.split("How the result was decided");
assert.match(stands,/Qualified<\/th>.*Speed rank<\/th>.*Fastest lap<\/th>.*Start<\/th>.*Places gained<\/th>/);
assert.match(stands,/Atlas<\/td>.*>2<\/td>.*>10\.200<\/td>.*>4<\/td>.*>\+3<\/td>/);
assert.match(stands,/Beacon<\/td>.*Top Qualifier.*>9\.900<\/td>/);
assert.match(summaryHTML,/id="race-heat-f-h1".*Lap &lt;upheld&gt;/);
assert.match(summaryHTML,/Speed order.*Qualifying · cup · Published/);
summaryRace.classifications.push({id:"qual2",kind:"qualifying",field:"cup",published:true,
  entries:[{participant:"a",position:1}]});
assert.doesNotMatch(V.renderHTML(summaryRace).split("How the result was decided")[0], /Qualified<\/th>|Top Qualifier/);

// The viewer's measure labels must match schema/measures.json, the one shared list.
const M = JSON.parse(fs.readFileSync(path.join(__dirname, "../../schema/measures.json"), "utf8"));
for (const m of M.measures) {
  const name = m.name.replace("{n}", "3"), want = m.label.replace("{n}", "3"), got = V.measureText(name);
  if (got !== want) { bad++; console.log(`FAIL measure ${name}: viewer says ${JSON.stringify(got)}, measures.json ${JSON.stringify(want)}`); }
}
console.log(`${bad ? "FAIL" : "ok  "} ${M.measures.length} measure labels checked against schema/measures.json`);
const season = JSON.parse(fs.readFileSync(path.join(ex, "example-league-2026.season.orr.json")));
season.ratings = [{system: "Sample", class: "open", entries: [
  {participant: "ana", values: {skill: {value: 1500, uncertainty: 48, rank: 1}}}
]}];
const page = V.renderHTML(season);
for (const part of ["Standings", "Rounds", "Open 5-inch", "uncertainty 48", "#1", "1500"]) assert.ok(page.includes(part), part);
process.exit(bad ? 1 : 0);
