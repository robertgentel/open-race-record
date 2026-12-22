"use strict";

const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const {mkdtemp, rm, writeFile, readFile} = require("node:fs/promises");
const {tmpdir} = require("node:os");
const {join} = require("node:path");
const test = require("node:test");

const cli = join(__dirname, "../tools/orr.js");
const original = require("../conformance/inputs/changes.json").records.race;
const revised = structuredClone(original);
revised.participants[0].callsign += " Two";

function run(...args) {
  return spawnSync(process.execPath, [cli, ...args], {encoding:"utf8"});
}

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "orr-changes-cli-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const before = join(dir, "before.json");
  const after = join(dir, "after.json");
  await writeFile(before, JSON.stringify(original));
  await writeFile(after, JSON.stringify([revised]));
  return {dir, before, after};
}

test("orr changes create, apply, and reverse preserve records and print the inverse patch", async t => {
  const {dir, before, after} = await fixture(t);
  const patchPath = join(dir, "patch.json");
  const created = run("changes", "create", before, after, "--reason", "Corrected callsign", patchPath);
  assert.equal(created.status, 0, created.stderr);
  const patch = JSON.parse(await readFile(patchPath, "utf8"));
  assert.equal(patch.reason, "Corrected callsign");

  const applied = run("changes", "apply", before, patchPath);
  assert.equal(applied.status, 0, applied.stderr);
  assert.deepEqual(JSON.parse(applied.stdout), [revised]);

  const reversed = run("changes", "reverse", before, patchPath);
  assert.equal(reversed.status, 0, reversed.stderr);
  const inverse = JSON.parse(reversed.stdout);
  const inversePath = join(dir, "inverse.json");
  await writeFile(inversePath, JSON.stringify(inverse));
  const restored = run("changes", "apply", after, inversePath);
  assert.equal(restored.status, 0, restored.stderr);
  assert.deepEqual(JSON.parse(restored.stdout), [original]);
});

test("orr history replay emits an array and output creation never clobbers", async t => {
  const {dir, before, after} = await fixture(t);
  const create = run("changes", "create", before, after, "--reason", "Corrected callsign");
  assert.equal(create.status, 0, create.stderr);
  const patch = JSON.parse(create.stdout);
  const historyPath = join(dir, "history.json");
  const attributed = {...patch, by:"Race steward", at:"2026-01-01T00:00:00Z"};
  await writeFile(historyPath, JSON.stringify({orr:"0.11", kind:"history", originals:[original], changes:[attributed]}));
  const replayed = run("history", "replay", historyPath);
  assert.equal(replayed.status, 0, replayed.stderr);
  assert.deepEqual(JSON.parse(replayed.stdout), [revised]);

  const outputPath = join(dir, "existing.json");
  await writeFile(outputPath, "keep me\n");
  const clobber = run("history", "replay", historyPath, outputPath);
  assert.notEqual(clobber.status, 0);
  assert.equal(await readFile(outputPath, "utf8"), "keep me\n");
});

test("orr changes apply reports conflicts without producing output", async t => {
  const {dir, before, after} = await fixture(t);
  const patch = JSON.parse(run("changes", "create", before, after, "--reason", "Corrected callsign").stdout);
  const patchPath = join(dir, "patch.json");
  const stalePath = join(dir, "stale.json");
  const outputPath = join(dir, "result.json");
  await writeFile(patchPath, JSON.stringify(patch));
  await writeFile(stalePath, JSON.stringify({...original, participants:[]}));
  const applied = run("changes", "apply", stalePath, patchPath, outputPath);
  assert.notEqual(applied.status, 0);
  await assert.rejects(readFile(outputPath));
});

test("orr changes create records who made a correction and when", async t => {
  const {dir, before, after} = await fixture(t);
  const args = ["changes", "create", before, after, "--reason", "Corrected callsign", "--by", "Race office", "--id", "fix-1"];
  const created = run(...args, "--at", "2026-06-10T18:00:00Z");
  assert.equal(created.status, 0, created.stderr);
  const patch = JSON.parse(created.stdout);
  assert.deepEqual([patch.by, patch.id, patch.at], ["Race office", "fix-1", "2026-06-10T18:00:00Z"]);
  const history = join(dir, "history.json");
  await writeFile(history, JSON.stringify({orr:"0.11", kind:"history", originals:[original], changes:[patch]}));
  const replayed = run("history", "replay", history);
  assert.deepEqual(JSON.parse(replayed.stdout), [revised]);
  assert.equal(run(...args, "--at", "yesterday").status, 1);
});
