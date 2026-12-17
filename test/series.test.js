"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const orr = require("open-race-record");
const harbor = require("../examples/harbor.season.orr.json");
const rules = require("../examples/hillside.rules.orr.json");
const copy = () => structuredClone(harbor);

test("series share a calendar, with independent awards and dependencies", () => {
  const doc = copy();
  assert.deepEqual(orr.read(orr.write(doc)), harbor);
  const [cup, group] = doc["series"];
  assert.equal(doc.standings[0].entries[1].by_round.r2, 3);
  assert.equal(cup.standings[0].entries[0].by_round.r2, 20);
  assert.equal(group.scoring, undefined);
  const html = orr.renderHTML(doc);
  for (const text of ["Harbor League","East Pier Club","through 2026-12-31","from 2027-01-01",
    "Dock Sprint × 2","Dock Sprint 20","Uses results from Pier Cup","Series · New Year Series",
    "Champion · Open","Kite","Published"]) assert.ok(html.includes(text), text);
  assert.equal(html.match(/harbor-jan/g).length,1);
  assert.deepEqual(doc,harbor);
  assert.doesNotMatch(orr.renderHTML(doc,{classId:"other"}), /Series · Pier Cup/);
  cup.name = "<script>bad</script>";
  doc["league"].name = "<svg>";
  doc.organizations[0].name = "<img>";
  group.note = "<iframe>";
  assert.doesNotMatch(orr.renderHTML(doc), /<(script|svg|img|iframe)>/);
});

test("unknown operators, backwards intervals and ambiguous links fail validation", () => {
  for (const edit of [
    d => d.season.end = "2026-05-01",
    d => d.organizations.push(d.organizations[0]),
    d => d["league"].operators[0].org = "unknown",
    d => d["league"].operators[0].from = "2027-01-01",
    d => d.rounds.push(d.rounds[0]),
    (_,s,t) => t.id = s.id,
    (_,s) => s.rounds[1].round = "r1",
    (_,s) => s.rounds[0].round = "harbor-jan",
    (_,s) => s.classes = ["other"],
    (_,s) => s.uses = ["new-year"],
    (_,s,t) => t.uses = ["new-year"],
    (_,s) => s.standings[0].after_round = "r3",
    (_,s) => s.standings[0].entries[0].dropped = ["r3"],
    (_,s) => s.standings[0].entries[0].by_round.r3 = 10,
    (_,s) => s.ratings = [{system:"test", after_round:"r3", entries:[]}],
    (_,s) => s.champions[0].participant = "missing",
    (_,s) => s.champions[0].class = "other",
    (_,s) => s.rounds[1].weight = -1
  ]) {
    const doc = copy();
    edit(doc,...doc["series"]);
    assert.equal(orr.validate(doc).valid,false,String(edit));
  }
});

test("a league may have joint or unknown operators, and no series or known end", () => {
  const doc = copy();
  delete doc.season.end;
  delete doc["series"];
  doc["league"].operators = [{org:"east"}, {org:"west"}];
  assert.deepEqual(orr.read(orr.write(doc)), doc);
  delete doc["league"].operators;
  assert.deepEqual(orr.read(orr.write(doc)), doc);
});

test("a series-only rule pin travels through archives and selected revisions", async () => {
  const season = copy(), [cup] = season["series"];
  delete cup.scoring;
  cup["rule_ref"] = await orr.ruleReference(rules);
  const input = {season,races:[],rules:[rules],
    missingRaces:season.rounds.map(({event}) => ({event,reason:"Only the standings survive."}))};
  await assert.rejects(orr.writeSeason({...input,rules:[]}), /Missing rules edition/);
  const bundle = await orr.readSeason(await orr.writeSeason(input));
  assert.equal(bundle.manifest.files[0].id,"harbor-nights/winter-26");
  assert.deepEqual((await orr.selectRevisions(bundle)).rules,[rules]);
  assert.equal((await orr.resolveRules([season],[rules]))[0].path,"series/0");
  cup.scoring = structuredClone(rules.parameters);
  await orr.resolveRules([season],[rules]);
  cup.scoring.points.by_position[0]++;
  await assert.rejects(orr.resolveRules([season],[rules]), /Inline scoring conflicts/);
  const qualifying = require("../examples/valley.rules.orr.json");
  cup["rule_ref"] = await orr.ruleReference(qualifying);
  await assert.rejects(orr.resolveRules([season],[qualifying]), /Wrong rule profile/);
});

test("the guides contain runnable records and link to the same Dock Sprint", () => {
  const docs = ["guide","seasons"].map(name => {
    const source = fs.readFileSync("spec/"+name+".md","utf8");
    const examples = [...source.matchAll(/```json\n([\s\S]*?)\n```/g)];
    assert.ok(examples.length);
    return examples.map(([,json]) => orr.read(json))[0];
  });
  assert.equal(docs[0].event.id, harbor.rounds[1].event);
  assert.equal(docs[1].rounds[0].status, "planned");
});

test("local documentation links resolve to files and headings", () => {
  for (const file of ["README.md","viewer/README.md",...fs.readdirSync("spec").filter(f=>f.endsWith(".md")).map(f=>"spec/"+f)]) {
    const md = fs.readFileSync(file,"utf8").replace(/```[\s\S]*?```/g,"");
    for (const [,link] of md.matchAll(/\]\(([^ )]+)\)/g)) {
      if (/^[a-z]+:/i.test(link)) continue;
      const [url,anchor] = link.split("#");
      const target = url ? path.resolve(path.dirname(file),url.split("?")[0]) : file;
      assert.ok(fs.existsSync(target),file+" → "+link);
      if (!anchor || !target.endsWith(".md")) continue;
      const headings = [...fs.readFileSync(target,"utf8").matchAll(/^#+ (.*)$/gm)]
        .map(([,title])=>title.toLowerCase().replace(/[^\w\s-]/g,"").replace(/ /g,"-"));
      assert.ok(headings.includes(anchor),file+" → "+link);
    }
  }
});

test("Pages navigation and interactive examples point to local build inputs", () => {
  const prefix = "https://robertgentel.github.io/open-race-record/";
  const layout = fs.readFileSync("_layouts/default.html","utf8");
  const demo = fs.readFileSync("tools/demo.html.in","utf8");
  const links = [...layout.matchAll(/'\/([^']*)' \| relative_url/g)].map(m => m[1]);
  assert.ok(links.includes("spec/orr.html"));
  const repo = "https://github.com/robertgentel/open-race-record";
  const nav = fs.readFileSync("_includes/project-nav.html","utf8");
  const footer = fs.readFileSync("_includes/project-footer.html","utf8");
  assert.match(layout,/include project-nav.html/);
  assert.match(layout,/include project-footer.html/);
  assert.ok(nav.includes(`aria-label="GitHub repository" href="${repo}"`));
  for (const [,path] of nav.matchAll(/href="\.\.\/([^"]+)"/g)) links.push(path);
  assert.ok(nav.includes('href="../viewer/components.html"'));
  assert.ok(nav.includes('href="../spec/guide.html"'));
  for (const name of ["viewer/components.html","demo/index.html","viewer/viewer.html"]) {
    const html = fs.readFileSync(name,"utf8");
    assert.ok(html.includes('href="../spec/guide.html"'),name);
    assert.ok(html.includes('href="../viewer/components.html"'),name);
    assert.ok(html.includes(footer.trim()),name);
    assert.ok(!/<!-- project (?:navigation|footer) -->/.test(html),name);
  }
  const gallery = fs.readFileSync("tools/gallery.html.in","utf8");
  assert.ok(fs.readFileSync("README.md","utf8").includes(`[GitHub repository](${repo})`));
  for (const file of ["README.md","viewer/README.md", ...fs.readdirSync("spec").map(name => "spec/"+name)]) {
    const text = fs.readFileSync(file,"utf8");
    for (const [,link] of text.matchAll(/\]\((https:\/\/[^ )]+)\)/g)) {
      if (link.startsWith(prefix)) links.push(link.slice(prefix.length));
    }
  }
  for (const link of links) {
    const url = new URL(link, prefix);
    const target = url.pathname.slice(new URL(prefix).pathname.length);
    const file = target === "" ? "README.md" : target.endsWith("/") ? target+"index.html" :
      target.replace(/^spec\/(.+)\.html$/, "spec/$1.md");
    assert.ok(fs.existsSync(file), link);
    if (target === "viewer/components.html" && url.hash)
      assert.ok(gallery.includes('id: "' + url.hash.slice(1) + '"'),link);
    if (url.searchParams.has("src")) {
      const src = url.searchParams.get("src");
      assert.ok(demo.includes('value="' + src + '"'), link);
      assert.ok(fs.existsSync(path.resolve(path.dirname(file), src)), link);
    }
  }
});
