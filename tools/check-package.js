"use strict";

// Test the consumer's install, including export paths and relative schema files.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {join} = require("node:path");
const {tmpdir} = require("node:os");
const {execFileSync} = require("node:child_process");

const tmp = fs.mkdtempSync(join(tmpdir(), "orr-package-"));
const npm = (args, cwd) => execFileSync(process.execPath, [process.env.npm_execpath,...args],
  {cwd, encoding:"utf8"});
try {
  const [pkg] = JSON.parse(npm(["pack","--json","--pack-destination",tmp]));
  const paths = pkg.files.map(f=>f.path);
  assert(!paths.some(p=>/\.(entries|history)\.orr\.json$|\.zip$/.test(p)));
  assert(!paths.includes("examples/harbor-archive/evidence/finish.txt"), "Private Harbor finish evidence must stay out of npm");
  for (const p of ["schema/orr.schema.json","schema/collection.schema.json","lib/precompiled.js","spec/core.md","schema/changes.schema.json","schema/history.schema.json","lib/changes.js",
    "spec/changes.md","spec/legacy-history.md","docs/viewer-extraction.md","examples/ridge-trail.orr.json",
    "spec/portable-archives.md","spec/sporting-context.md",
    "spec/events.md","schema/event.schema.json","examples/harbor-festival/festival.event.orr.json","schema/format-presets.json","lib/formats.js","spec/formats.md","schema/racers.schema.json","examples/valley.racers.orr.json","spec/catalogue.md","schema/catalogue.schema.json","schema/evidence.schema.json","examples/valley.catalogue.orr.json","spec/guide.md","spec/javascript.md","spec/seasons.md","spec/migration.md","viewer/viewer.html","viewer/orr-file.js",
    "schema/leaderboard.schema.json","spec/leaderboards.md","examples/league.leaderboard.orr.json",
    "viewer/orr-base.css","viewer/orr-theme.css","viewer/orr.css","viewer/orr-components.js","viewer/components.html","viewer/orr-elements.js","demo/index.html",
    "viewer/orr-profile.js","schema/profile.schema.json","spec/profiles.md","examples/riverside.profile.orr.json",
    "spec/presentation.md","tools/race-demo.js","tools/race-demo.css","assets/race-demo.png","examples/pacific-cup.orr.json",
    "tools/validate.js","tools/orr.js","types/index.d.ts","types/data.d.ts","types/viewer.d.ts","types/components.d.ts","types/files.d.ts","spec/roadmap-1.0.md",
    "schema/checks.json","schema/legacy-fields.json","examples/harbor.season.orr.json"]) assert(paths.includes(p),p);
  fs.writeFileSync(join(tmp,"package.json"),JSON.stringify({private:true}));
  npm(["install","--ignore-scripts","--no-audit","--no-fund",join(tmp,pkg.filename)],tmp);
  execFileSync(process.execPath, ["node_modules/open-race-record/conformance/run.js"], {cwd:tmp, stdio:"inherit"});
  const cli = join(tmp, "node_modules/.bin/orr-validate");
  const output = execFileSync(cli, ["--warnings","node_modules/open-race-record/examples/valley-open.orr.json"],
    {cwd:tmp, encoding:"utf8"});
  assert.match(output, /1 of 1 files pass/);
  const check = `
    import assert from "node:assert/strict";
    import {createRequire} from "node:module";
    import {read, write, upgrade, readSeason, writeSeason, version} from "open-race-record";
    const require = createRequire(import.meta.url);
    const api = require("open-race-record");
    const viewer = require("open-race-record/viewer");
    assert.equal(version, require("open-race-record/package.json").version);
    assert.equal(api.upgrade, upgrade);
    assert.equal(api.renderTable, viewer.renderTable);
    assert.equal((await import("open-race-record/viewer")).renderTable, viewer.renderTable);
    assert.match(viewer.renderTable({kind:"racers",entries:[{id:"a",name:"Kite"}]}), /Kite/);
    assert.equal((await import("open-race-record")).renderTable, viewer.renderTable);
    const season = upgrade({orr:"0.4",kind:"season",series:{id:"cup",name:"Cup"},season:{id:"a"},rounds:[]});
    const copy = await readSeason(await writeSeason({season,races:[]}));
    assert.equal(copy.season.calendar.id,"cup");
    assert.match(viewer.renderHTML(read(write(season))), /Cup/);
    assert.ok(require("open-race-record/schema/season.schema.json").properties.orr.enum.includes(season.orr));
    const data=await import("open-race-record/data");
    assert.equal(data.renderHTML,undefined);
    assert.equal(data.officialQualifying,api.officialQualifying);
    const relay=api.read(require("node:fs").readFileSync("node_modules/open-race-record/examples/fpv-team-relay.orr.json"));
    assert.deepEqual(data.officialQualifying(relay)[0].topQualifiers,["t1"]);
    const league=api.read(require("node:fs").readFileSync("node_modules/open-race-record/examples/league.leaderboard.orr.json"));
    const components=await import("open-race-record/viewer");
    const elements=await import("open-race-record/components");
    assert.match(elements.renderComponent("orr-leaderboard",league),/^<orr-leaderboard>.*Pilot championship/s);
    assert.equal(require("open-race-record/components").renderComponent,elements.renderComponent);
    for (const sheet of ["orr-base.css","orr-theme.css","orr.css"])
      assert.match(require("node:fs").readFileSync(require.resolve("open-race-record/"+sheet),"utf8"),/@layer orr/);
    for(const name of ["renderLeaderboard","renderRacerSummary","renderRatingHistory","leaderboardRows"])
      assert.equal(components[name],api[name]);
    assert.match(components.renderLeaderboard(league),/Pilot championship/);
    assert.match(components.renderRatingHistory(league,{participantId:"aadi"}),/<svg/);
    const profile=api.read(require("node:fs").readFileSync("node_modules/open-race-record/examples/riverside.profile.orr.json"));
    for(const name of ["profileModel","renderProfileParts","renderProfile","renderProfileSection"])
      assert.equal(components[name],api[name]);
    assert.match(components.renderProfile(profile),/Switch/);
    assert.match(components.renderProfileSection(profile,"results"),/Night Final/);
    for (const p of data.formatPresets()) assert.deepEqual(data.sessionFromFormat(p,"s"),api.sessionFromFormat(p,"s"));
    const sample=data.normalize({orr:"0.9",results:[{name:"Example",position:1}]});
    assert.deepEqual(await (await data.openMeet(await data.writeMeet(sample))).assemble(),sample);
    for (const file of ${JSON.stringify(paths.filter(p=>p.startsWith("examples/") && p.endsWith(".json")))}) {
      const doc=api.read(require("node:fs").readFileSync("node_modules/open-race-record/"+file));
      assert.ok(["0.5","0.6","0.7","0.8","0.9","0.10","0.11","0.12","0.13","0.14","0.15"].includes(doc.orr),file);
    }
  `;
  execFileSync(process.execPath,["--input-type=module","-e",check],{cwd:tmp,stdio:"inherit"});
  execFileSync(process.execPath,["--disallow-code-generation-from-strings","--input-type=module","-e",`
    import {validate} from "open-race-record/data/precompiled";
    if (!validate({orr:"0.12",event:{id:"a",level:"local"},participants:[]}).valid) throw Error("Expected a valid race");`],{cwd:tmp,stdio:"inherit"});
  // Exercise the published instructions verbatim, including their relative paths.
  for (const path of ["README.md", "spec/javascript.md", "spec/meet.md", "spec/portable-archives.md"]) {
    const doc = fs.readFileSync(join(tmp, "node_modules/open-race-record", path), "utf8");
    const snippets = [...doc.matchAll(/```js\n([\s\S]*?)\n```/g)];
    assert(snippets.length, path);
    for (const [, code] of snippets) {
      fs.writeFileSync(join(tmp, "example.mjs"), code);
      execFileSync(process.execPath, ["example.mjs"], {cwd:tmp, stdio:"inherit"});
    }
  }
  const page = fs.readFileSync(join(tmp,"results.html"), "utf8");
  assert.match(page, /<style>[\s\S]*?@layer orr\.base[\s\S]*?\.orr\s*\{/);
  assert.match(page, /@layer orr\.theme\s*\{/);
  assert.match(page, /Valley Open/);
  assert(fs.existsSync(join(tmp,"copy.orr.zip")));
  console.log("Checked "+pkg.filename+" with "+paths.length+" files");
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
