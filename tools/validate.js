#!/usr/bin/env node
"use strict";

const {parseArgs} = require("node:util");
const {checkFiles} = require("../lib/files.js");
const {checksMarkdown} = require("../lib/checks.js");

const usage = [
  "Usage: orr-validate [options] FILE...",
  "  --list-checks  Print the ORR checks beyond JSON Schema",
  "  --summary      Count issues by check across files",
  "  --warnings     Include warning details",
  "  --consistent   Refuse files whose own facts contradict each other",
  "  --quiet        Print one line per file",
  "  --max N        Limit details per severity and file (default 12)",
  "  --help         Show this help"
].join("\n");

async function main() {
  const flag = {type:"boolean"};
  const {values, positionals} = parseArgs({allowPositionals:true, options:{
    "list-checks":flag, summary:flag, warnings:flag, quiet:flag, consistent:flag, help:{...flag, short:"h"},
    max:{type:"string", default:"12"}
  }});
  if (values.help) return console.log(usage);
  if (values["list-checks"]) return console.log(checksMarkdown());
  const limit = Number(values.max);
  if (!positionals.length || !Number.isSafeInteger(limit) || limit < 0) throw Error(usage);
  const results = await checkFiles(positionals, {level:values.consistent ? "consistent" : "valid"});
  const counts = new Map();
  for (const {path, kind, valid, errors, warnings} of results) {
    console.log((valid ? "PASS " : "FAIL ") + path + " (" + kind + "): " +
      errors.length + " errors" + (warnings.length ? ", " + warnings.length + " warnings" : ""));
    const seen = new Set();
    for (const [level, messages] of [["error", errors], ["warning", warnings]]) {
      for (const message of messages) {
        const id = /^ORR-\d{3}/.exec(message)?.[0] ?? "File or schema";
        const row = counts.get(id) ?? {level, files:0, total:0};
        row.total++;
        if (!seen.has(id)) row.files++;
        seen.add(id);
        counts.set(id, row);
      }
      if (values.quiet || (level === "warning" && !values.warnings)) continue;
      for (const message of messages.slice(0, limit)) console.log("    " + level + " " + message);
      if (messages.length > limit) console.log("    ... " + (messages.length - limit) + " more");
    }
  }
  const passed = results.filter(r => r.valid).length;
  console.log("\n" + passed + " of " + results.length + " files pass");
  if (values.summary && counts.size) {
    for (const [id, row] of [...counts].sort((a,b) => b[1].total - a[1].total)) {
      console.log(id + " " + row.level + ": " + row.total + " occurrences in " + row.files + " files");
    }
  }
  if (passed < results.length) process.exitCode = 1;
}

main().catch(error => { console.error(error.message); process.exitCode = 2; });
