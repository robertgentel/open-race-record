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
  for (const p of ["schema/racers.schema.json","examples/valley.racers.orr.json","spec/catalogue.md","schema/catalogue.schema.json","schema/evidence.schema.json","examples/valley.catalogue.orr.json","spec/guide.md","spec/javascript.md","spec/seasons.md","spec/migration.md","viewer/viewer.html","viewer/orr-file.js",
    "tools/validate.js","schema/checks.json","schema/legacy-fields.json","examples/harbor.season.orr.json"]) assert(paths.includes(p),p);
  fs.writeFileSync(join(tmp,"package.json"),JSON.stringify({private:true}));
  npm(["install","--ignore-scripts","--no-audit","--no-fund",join(tmp,pkg.filename)],tmp);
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
    const season = upgrade({orr:"0.4",kind:"season",series:{id:"cup",name:"Cup"},season:{id:"a"},rounds:[]});
    const copy = await readSeason(await writeSeason({season,races:[]}));
    assert.equal(copy.season.calendar.id,"cup");
    assert.match(viewer.renderHTML(read(write(season))), /Cup/);
    assert.ok(require("open-race-record/schema/season.schema.json").properties.orr.enum.includes(season.orr));
    const data=await import("open-race-record/data");
    assert.equal(data.renderHTML,undefined);
    const sample=data.normalize({orr:"0.6",results:[{name:"Example",position:1}]});
    assert.deepEqual(await (await data.openMeet(await data.writeMeet(sample))).assemble(),sample);
    for (const file of ${JSON.stringify(paths.filter(p=>p.startsWith("examples/") && p.endsWith(".json")))}) {
      const doc=api.read(require("node:fs").readFileSync("node_modules/open-race-record/"+file));
      assert.ok(["0.5","0.6"].includes(doc.orr),file);
    }
  `;
  execFileSync(process.execPath,["--input-type=module","-e",check],{cwd:tmp,stdio:"inherit"});
  // Exercise the published instructions verbatim, including their relative paths.
  for (const path of ["README.md", "spec/javascript.md", "spec/meet.md"]) {
    const doc = fs.readFileSync(join(tmp, "node_modules/open-race-record", path), "utf8");
    const snippets = [...doc.matchAll(/```js\n([\s\S]*?)\n```/g)];
    assert(snippets.length, path);
    for (const [, code] of snippets) {
      fs.writeFileSync(join(tmp, "example.mjs"), code);
      execFileSync(process.execPath, ["example.mjs"], {cwd:tmp, stdio:"inherit"});
    }
  }
  const page = fs.readFileSync(join(tmp,"results.html"), "utf8");
  assert.match(page, /<style>[\s\S]*?\.orr\{/);
  assert.match(page, /Valley Open/);
  assert(fs.existsSync(join(tmp,"copy.orr.zip")));
  console.log("Checked "+pkg.filename+" with "+paths.length+" files");
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
