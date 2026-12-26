#!/usr/bin/env node
"use strict";

const {readFile, writeFile} = require("node:fs/promises");
const {join} = require("node:path");
const {spawnSync} = require("node:child_process");
const {parseArgs} = require("node:util");
const {parse, write} = require("../lib/records.js");
const {resultRows} = require("../lib/result-rows.js");
const tools = require("../lib/reference-tools.js");
const data = require("../lib/data.js");

const usage = `Usage:
  orr upgrade INPUT [OUTPUT]
  orr results INPUT CLASSIFICATION
  orr validate [OPTIONS] FILE...
  orr event races EVENT_ID ZIP_OR_DIRECTORY
  orr catalogue refresh CATALOGUE [OUTPUT]
  orr collection pack INPUT OUTPUT [--id ID] [--name NAME] [--evidence evidence/FILE]...
  orr collection audit ZIP_OR_DIRECTORY
  orr collection verify ZIP_OR_DIRECTORY
  orr racers merge REGISTRY DECISION [OUTPUT]
  orr racers split REGISTRY DECISION [OUTPUT]
  orr changes create BEFORE AFTER --reason TEXT [--by NAME] [--at TIME] [--id ID] [OUTPUT]
  orr changes apply BASE PATCH [OUTPUT]
  orr changes reverse BASE PATCH [OUTPUT]
  orr history replay HISTORY [OUTPUT]
  orr redacted-copy INPUT [OUTPUT] [--racers REGISTRY]

JSON output goes to stdout when OUTPUT is omitted. An existing output is never overwritten.
Use orr validate --help for validation options.`;

class UsageError extends Error {}

function args(argv, minimum, maximum, options = {}) {
  let parsed;
  try { parsed = parseArgs({args:argv, allowPositionals:true, options}); }
  catch (error) { throw new UsageError(error.message); }
  if (parsed.positionals.length < minimum || parsed.positionals.length > maximum) throw new UsageError("Wrong number of arguments");
  return parsed;
}

async function json(path) { return parse(await readFile(path)); }

async function output(text, path) {
  if (path === undefined) process.stdout.write(text);
  else await writeFile(path, text, {flag:"wx"});
}

async function records(path) {
  const value = await json(path);
  return Array.isArray(value) ? value : [value];
}

function jsonArray(value) { return JSON.stringify(value, null, 2) + "\n"; }

async function main([group, ...argv]) {
  if (group === "--help" || group === "-h") { console.log(usage); return; }
  if (group === "validate") {
    const run = spawnSync(process.execPath, [join(__dirname, "validate.js"), ...argv], {stdio:"inherit"});
    if (run.error) throw run.error;
    process.exitCode = run.status ?? 1;
    return;
  }
  if (group === "upgrade") {
    const {positionals:[input, out]} = args(argv, 1, 2);
    return output(write(tools.upgrade(await json(input))), out);
  }
  if (group === "results") {
    const {positionals:[input, classification]} = args(argv, 2, 2);
    return output(JSON.stringify(resultRows(await json(input), classification), null, 2) + "\n");
  }
  if (group === "redacted-copy") {
    const {positionals:[input, out], values} = args(argv, 1, 2, {racers:{type:"string"}});
    const registry = values.racers === undefined ? undefined : await json(values.racers);
    return output(write(tools.redactedCopy(await json(input), {registry})), out);
  }
  const [command, ...rest] = argv;
  if (group === "changes" && command === "create") {
    const {positionals:[before, after, out], values} = args(rest, 2, 3, {
      reason:{type:"string"}, by:{type:"string"}, at:{type:"string"}, id:{type:"string"}});
    if (values.reason === undefined) throw new UsageError("Missing required --reason TEXT");
    return output(JSON.stringify(data.createChanges(await records(before), await records(after), {...values}), null, 2) + "\n", out);
  }
  if (group === "changes" && (command === "apply" || command === "reverse")) {
    const {positionals:[base, patch, out]} = args(rest, 2, 3);
    const result = data.applyChanges(await records(base), await json(patch));
    if (!result.ok) throw new Error(result.conflicts.map(conflict => `${conflict.code}: ${conflict.message}`).join("\n"));
    return output(command === "reverse" ? JSON.stringify(result.inverse, null, 2) + "\n" : jsonArray(result.records), out);
  }
  if (group === "history" && command === "replay") {
    const {positionals:[history, out]} = args(rest, 1, 2);
    return output(jsonArray(data.replayHistory(await json(history))), out);
  }
  if (group === "event" && command === "races") {
    const {positionals:[id, source]} = args(rest, 2, 2);
    const {records} = await tools.verifyCollection(source);
    const ids = tools.eventRaces(id, records.values()).map(doc => doc.event.id);
    return output(JSON.stringify(ids, null, 2) + "\n");
  }
  if (group === "catalogue" && command === "refresh") {
    const {positionals:[input, out]} = args(rest, 1, 2);
    return output(write(await tools.refreshCatalogueFile(input)), out);
  }
  if (group === "collection" && command === "pack") {
    const {positionals:[input, out], values} = args(rest, 2, 2, {id:{type:"string"}, name:{type:"string"}, evidence:{type:"string",multiple:true}});
    return output(await tools.packCollection(input, values), out);
  }
  if (group === "collection" && command === "audit") {
    const {positionals:[input]} = args(rest, 1, 1);
    const report = await tools.auditCollection(input);
    if (report.issues.length) process.exitCode = 1;
    return output(JSON.stringify(report, null, 2) + "\n");
  }
  if (group === "collection" && command === "verify") {
    const {positionals:[input]} = args(rest, 1, 1);
    const {manifest, warnings} = await tools.verifyCollection(input);
    for (const warning of warnings) console.error(warning);
    console.log(`PASS ${input}: ${manifest.files.length} verified files`);
    return;
  }
  if (group === "racers" && (command === "merge" || command === "split")) {
    const {positionals:[input, decision, out]} = args(rest, 2, 3);
    const edit = command === "merge" ? tools.mergeRacers : tools.splitRacers;
    return output(write(edit(await json(input), await json(decision))), out);
  }
  throw new UsageError("Unknown ORR command");
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  if (error instanceof UsageError) console.error(usage);
  process.exitCode = error instanceof UsageError ? 2 : 1;
});
