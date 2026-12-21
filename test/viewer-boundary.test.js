"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");

test("core entry does not load viewer modules until a compatibility export is read", () => {
  const result = execFileSync(process.execPath, ["-e", `
    const core = require("./");
    const cachedViewer = () => Object.keys(require.cache).filter(path => /\\/viewer\\//.test(path));
    if (cachedViewer().length) throw new Error("viewer loaded during core import");
    if (typeof core.validate !== "function") throw new Error("core validation export missing");
    if (cachedViewer().length) throw new Error("viewer loaded during core validation access");
    if (typeof core.renderHTML !== "function") throw new Error("compatibility viewer export missing");
    if (!cachedViewer().some(path => path.endsWith("/viewer/orr-view.js"))) throw new Error("viewer was not loaded on demand");
  `], {cwd: process.cwd(), encoding: "utf8"});
  assert.equal(result, "");
});

test("root compatibility exports retain viewer function identity and ESM names", async () => {
  const core = require("open-race-record");
  const viewer = require("open-race-record/viewer");
  const esm = await import("open-race-record");
  for (const name of ["renderHTML", "renderTable", "renderLeaderboard", "leaderboardRows",
    "renderRacerSummary", "renderRatingHistory", "profileModel", "renderProfileParts",
    "renderProfileSection", "renderProfile", "enhance", "measureText", "_secs"]) {
    assert.equal(core[name], viewer[name], name);
    assert.equal(esm[name], viewer[name], `ESM ${name}`);
  }
  assert.equal(esm.version, viewer.version);
});
