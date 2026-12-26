"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const {versionTable} = require("../tools/version-table.js");
const {inspect, normalize} = require("open-race-record/data");
const {runConformance} = require("open-race-record/conformance");
const vectors = require("../conformance/inputs/cases.json");
const expected = require("../conformance/expected.json");

test("the migration table matches the reader's version rules", () => {
  const guide = fs.readFileSync("spec/migration.md", "utf8");
  const table = guide.split("<!-- versions:begin -->")[1].split("<!-- versions:end -->")[0].trim();
  assert.equal(table, versionTable());
});

test("board evidence stays at its own scope and leaves no empty objects", () => {
  const {input} = vectors["compact-note-and-evidence"];
  const before = structuredClone(input);
  assert.deepEqual(normalize(input), expected["compact-note-and-evidence"]);
  for (const [key, claim] of Object.entries(input.evidence)) {
    const evidence = {[key]:claim};
    const race = normalize({...input, evidence});
    assert.deepEqual(race.evidence, key === "results" ? undefined : evidence);
    assert.deepEqual(race.classifications[0].evidence, key === "results" ? evidence : undefined);
  }
  assert.deepEqual(input, before);
});

test("conformance compares acceptance and numbered checks independently", async () => {
  const results = await runConformance({
    inspect(doc) {
      const {valid, errors, warnings} = inspect(doc);
      if (errors.some(e => e.startsWith("ORR-092"))) return {valid, errors:["ORR-090"], warnings};
      if (errors.some(e => e.startsWith("ORR-104"))) return {valid:true, errors, warnings};
      return {valid, errors:errors.concat(errors), warnings:warnings.concat(warnings)};
    }
  });
  const failures = results.filter(r => !r.ok).map(r => r.name);
  assert.ok(failures.includes("incorrect-issuer"));
  assert.ok(failures.includes("postponed-session-in-finish-table"));
  assert.ok(!failures.includes("system-id-key"));
  assert.ok(!failures.includes("empty-race-and-session"));
  assert.ok(!failures.includes("check-gap-unknown-member"));
});
