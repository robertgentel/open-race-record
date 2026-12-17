"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const {profileModel, renderHTML, renderProfile, renderProfileParts, renderProfileSection} = require("open-race-record/viewer");

function sample() {
  return {
    orr:"0.6", kind:"profile", participant:{id:"finch", name:"Finch Pilot"},
    stats:[{label:"Overall starts", value:2}], results:[{event:"Overall race", date:"2026-06-11"}],
    ratings:[
      {system:"Pace Board", primary:"pace", dimensions:[{key:"pace", name:"Lap pace", unit:"s"}, {key:"grade", name:"Grade", unit:"%"}],
        values:{pace:{value:0, change:0, uncertainty:0, percentile:0}, grade:{grade:"Novice"}}},
      {system:"Skill Board", primary:"skill", values:{skill:1510}}
    ],
    contexts:[
      {id:"sport", name:"Sport class", class:"Open", division:"Sport", season:2026,
        stats:[{label:"Sport starts", value:1}], results:[{event:"Sport final", date:"2026-06-12"}]},
      {id:"team[open]#1", name:"Team Cup", series:"Summer Cup",
        awards:[{name:"Team trophy"}], results:[{event:"Team relay", date:"2026-06-13"}]}
    ]
  };
}

function cellText(html, tag) {
  return Array.from(html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "g")), ([,value]) =>
    value.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim());
}

function containsInOrder(html, values) {
  let after = 0;
  for (const value of values) {
    const index = html.indexOf(value, after);
    assert.ok(index >= 0, `Expected ${value} after offset ${after}`);
    after = index + value.length;
  }
}

test("profile models keep root and context data independent and narrow ratings by exact system", () => {
  const doc = sample(), original = structuredClone(doc);
  const overall = profileModel(doc, {system:"Pace Board"});
  assert.equal(overall.context, null);
  assert.deepEqual(overall.results.map(row => row.event), ["Overall race"]);
  assert.deepEqual(overall.ratings.map(board => board.system), ["Pace Board"]);
  assert.deepEqual(overall.ratings[0].metrics.map(metric => [metric.key, metric.reading.value, metric.reading.grade]),
    [["pace", 0, undefined], ["grade", undefined, "Novice"]]);

  const team = profileModel(doc, {contextId:"team[open]#1"});
  assert.equal(team.context.name, "Team Cup");
  assert.deepEqual(team.results.map(row => row.event), ["Team relay"]);
  assert.deepEqual(team.stats, []);
  assert.deepEqual(team.ratings, []);
  assert.deepEqual(profileModel(doc, {system:"pace board"}).ratings, []);
  assert.throws(() => profileModel(doc, {contextId:"Team Cup"}), RangeError);
  assert.throws(() => renderProfile(doc, {contextId:"team[open]"}), RangeError);

  const contextOnly = {orr:doc.orr, kind:doc.kind, participant:doc.participant, results:[], contexts:doc.contexts};
  assert.equal(profileModel(contextOnly).context.id, "sport");
  assert.match(renderProfileSection(contextOnly, "results"), /Sport final/);
  assert.deepEqual(doc, original);
});

test("full and section profile rendering use the same public exports and support host-owned components", async () => {
  const publicAPI = await import("open-race-record");
  for (const [key,fn] of Object.entries({profileModel, renderHTML, renderProfile, renderProfileParts, renderProfileSection})) {
    assert.equal(publicAPI[key], fn);
  }
  const doc = sample();
  assert.equal(renderHTML(doc), renderProfile(doc));
  const options = {contextId:"sport", interactive:false};
  const results = renderProfileSection(doc, "results", options);
  assert.equal(renderHTML(doc, {...options, view:"results"}), results);
  assert.match(results, /Sport final/);
  assert.doesNotMatch(results, /Finch Pilot|Overall race|Team relay|data-orr-order|<input|Profile views/);
  assert.equal(renderProfileSection(doc, "awards", options), "");
  assert.throws(() => renderProfileSection(doc, "gallery", options), RangeError);

  const model = profileModel(doc, options);
  const components = {
    identity: ({participant}) => `<header>${participant.name}</header>`,
    results: (rows, current) => `<p>${current.context.name}: ${rows[0].event}</p>`,
    awards: () => null
  };
  assert.equal(renderProfileParts(model, components, ["results", "awards", "identity"]),
    "<p>Sport class: Sport final</p><header>Finch Pilot</header>");
  assert.throws(() => renderProfileParts(model, components, ["toString"]), RangeError);
});

test("the full profile keeps every selected context visible in static HTML and emits controls only when requested", () => {
  const doc = sample();
  const markup = renderProfile(doc);
  assert.match(markup, /aria-label="Profile views"/);
  assert.deepEqual(Array.from(markup.matchAll(/<button[^>]+aria-pressed="(true|false)">([^<]+)<\/button>/g),
    ([,selected,label]) => [label, selected]), [["Overall", "true"], ["Sport class", "false"], ["Team Cup", "false"]]);
  assert.doesNotMatch(markup, /<div[^>]+data-orr-profile-panel[^>]+hidden/);
  const html = renderProfile(doc, {sections:["identity", "results"], interactive:false});
  containsInOrder(html, ["Finch Pilot", "Overall race", "Sport final", "Team relay"]);
  assert.equal((html.match(/Finch Pilot/g) || []).length, 1);
  assert.doesNotMatch(html, /Profile views|Team trophy|Skill Board|data-orr-order|<input/);
  assert.throws(() => renderProfile(doc, {sections:["results", "results"]}), RangeError);
});

test("the profile honors the requested section order even when it includes multiple contexts", () => {
  const html = renderProfile(sample(), {sections:["stats", "identity", "results"], interactive:false});
  containsInOrder(html, ["Overall starts", "Finch Pilot", "Overall race", "Sport starts", "Finch Pilot", "Sport final",
    "Finch Pilot", "Team relay"]);
});

test("result fields keep their place, field size, unit, sort direction and gaps", () => {
  const doc = {...sample(), contexts:[], results:[
    {event:"Time trial", date:"2026-06-11", position:2, of:10, qualifying:3, qualifying_of:11,
      speed_position:1, speed_of:12, speed:11.482, points:0, rating:1450, change:0, rank:4},
    {event:"Practice run", date:"2026-06-12", practice:true, speed:12.1}
  ]};
  const html = renderProfileSection(doc, "results");
  assert.deepEqual(cellText(html, "th"),
    ["Race", "Date", "Finish", "Qualifying", "Speed rank", "Time (s)", "Points", "Rating", "Change", "Rank"]);
  const rows = Array.from(html.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs), ([,row]) => cellText(row, "td")).filter(row => row.length);
  assert.deepEqual(rows, [
    ["Time trial", "2026-06-11", "2 of 10", "3 of 11", "1 of 12", "11.482", "0", "1450", "0", "4"],
    ["Practice run Practice", "2026-06-12", "—", "—", "—", "12.1", "—", "—", "—", "—"]
  ]);
  const directions = new Map(Array.from(html.matchAll(/data-orr-order="(asc|desc)">([^<]+)<\/th>/g),
    ([,direction,field]) => [field, direction]));
  for (const field of ["Finish", "Qualifying", "Speed rank", "Time (s)", "Rank"]) assert.equal(directions.get(field), "asc", field);
  for (const field of ["Date", "Points", "Rating", "Change"]) assert.equal(directions.get(field), "desc", field);
  assert.equal((html.match(/data-orr-value="0"/g) || []).length, 2);
  const ratings = renderProfileSection(doc, "ratings", {system:"Pace Board"});
  assert.match(ratings, /Lap pace.*<b>0 s<\/b>.*Change 0.*Uncertainty 0.*Percentile 0/s);
  assert.match(ratings, /<b>Novice<\/b>/);
  assert.doesNotMatch(ratings, /Skill Board|1510/);
});

test("profile text and attribute values are escaped and only opt-in HTTPS photos load", () => {
  const text = '\"><style>.escape{color:red}</style><img src=x onerror=alert(1)>';
  const doc = {
    orr:"0.6", kind:"profile", participant:{name:text, callsign:"<Tag>", type:"team", members:["<Member>"]},
    photo:"https://example.org/avatar.png?q=1&size=2", bio:text,
    links:[
      {label:"Official & race", url:"https://example.org/race?first=1&second=2"},
      {label:"Script link", url:"javascript:alert(1)"}, {label:"Network path", url:"//example.org/other"},
      {label:"Credential link", url:"https://user:password@example.org/secret"},
      {label:"Data link", url:"data:text/html,unsafe"}
    ],
    stats:[{label:text, value:0, unit:'" onmouseover="x'}],
    ratings:[{system:text, primary:"m", dimensions:[{key:"m", name:text}],
      values:{m:{grade:"<Grade>", percentile:0}}}],
    results:[{event:text, date:"2026-06-11", url:"javascript:alert(1)", note:"<Note>"}],
    awards:[{name:text, url:"//example.org/award"}],
    head_to_head:[{opponent:{name:"<Opponent>"}, wins:0, losses:0}],
    contexts:[{id:'context["open"]#1', name:text, class:"<Class>", stats:[{label:"Scoped value", value:1}]}]
  };
  const html = renderProfile(doc);
  assert.match(html, /&lt;style&gt;\.escape\{color:red\}&lt;\/style&gt;/);
  assert.match(html, /&lt;Tag&gt;/);
  assert.match(html, /&lt;Member&gt;/);
  assert.match(html, /&lt;Class&gt;/);
  assert.match(html, /&lt;Grade&gt;/);
  assert.match(html, /&lt;Note&gt;/);
  assert.match(html, /&lt;Opponent&gt;/);
  assert.match(html, /href="https:\/\/example\.org\/race\?first=1&amp;second=2"[^>]*>Official &amp; race/);
  assert.doesNotMatch(html, /<style\b|<img\b|<script\b|\s(?:onerror|onmouseover)="|href="(?:javascript:|data:|\/\/)|user:password/);

  const withPhoto = profile => renderProfileSection(profile, "identity", {showPhoto:true});
  assert.match(withPhoto(doc), /<img\b[^>]*referrerpolicy="no-referrer"[^>]*src="https:\/\/example\.org\/avatar\.png\?q=1&amp;size=2"/);
  for (const photo of ["http://example.org/insecure.png", "https://user:password@example.org/private.png", "//example.org/avatar.png", "data:image/png,unsafe"]) {
    assert.doesNotMatch(withPhoto({...doc, photo}), /<img\b/);
  }
});
