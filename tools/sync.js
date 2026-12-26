"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {measures} = require("../schema/measures.json");
const {checksMarkdown} = require("../lib/checks.js");
const check = process.argv.includes("--check");

function sync(file, begin, end, content) {
  const target = path.resolve(__dirname, "..", file);
  const source = fs.readFileSync(target, "utf8");
  const start = source.indexOf(begin);
  const finish = source.indexOf(end, start + begin.length);
  if (start < 0 || finish < 0) throw Error("Missing generated section in " + file);
  const next = source.slice(0, start + begin.length) + "\n" + content + "\n" + source.slice(finish);
  if (next === source) return;
  if (check) throw Error(file + " is out of date. Run npm run sync");
  fs.writeFileSync(target, next);
  console.log("Updated " + file);
}

sync("viewer/orr-view.js", "/* finish:begin */", "  /* finish:end */",
  require("../lib/compact.js").expandFinish.toString().split("\n").map(line => "  " + line).join("\n"));

const {resultHolders, resultRow} = require("../lib/archive-checks.js");
const {emptySessions} = require("../lib/race-checks.js");
const {raceIdentityChecks} = require("../lib/race-identity.js");
sync("viewer/orr-view.js", "/* archive:begin */", "  /* archive:end */",
  [resultRow,resultHolders,emptySessions,raceIdentityChecks]
    .map(fn => fn.toString().split("\n").map(line => line ? "  " + line : "").join("\n")).join("\n\n"));

const labels = measures.map(({name, label}) => "    [" + JSON.stringify(name) + ", " + JSON.stringify(label) + "]");
sync("viewer/orr-view.js", "/* measures:begin (made by tools/sync.js from schema/measures.json) */",
  "  /* measures:end */", "  var MEASURES = [\n" + labels.join(",\n") + "];");
sync("spec/orr.md", "<!-- checks:begin (made by tools/sync.js from schema/checks.json) -->",
  "<!-- checks:end -->", checksMarkdown());
sync("spec/migration.md", "<!-- versions:begin -->", "<!-- versions:end -->",
  require("./version-table.js").versionTable());
