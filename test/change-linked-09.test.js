"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {applyChanges, createChanges, replayHistory, validate} = require("../lib/data.js");

const raceId = "balsa-fpv-open";
const oldDate = "2026-05-16";
const correctedDate = "2026-05-17";
const originals = [
  {
    orr: "0.9",
    event: {id: raceId, name: "Balsa FPV Open", date: oldDate, ids: {timing: "00041"}},
    participants: [
      {id: "p1", callsign: "Luciérnga", ref: "balsa:p1"},
      {id: "p2", callsign: "Nube", ref: "balsa:p2"},
    ],
    classifications: [{
      id: "final", kind: "finish", published: true,
      entries: [{participant: "p2", position: 1}, {participant: "p1", position: 2}],
    }],
    evidence: {original: {coverage: "complete", origin: "recorded", source: "Timing export 00041"}},
    "x-timing-export": {"event.local_date": oldDate, "driver.1": "Luciérnga"},
  },
  {
    orr: "0.9", kind: "season",
    calendar: {id: "balsa-fpv-cup", name: "Balsa FPV Cup"},
    season: {id: "2026"},
    rounds: [{id: "round-2", event: raceId, date: oldDate, status: "run"}],
  },
  {
    orr: "0.9", kind: "catalogue", id: "balsa-archive",
    races: [{id: "open-2026", record: {path: raceId + ".orr.json"}, date: oldDate}],
  },
];

function withDate(records, date) {
  const revised = structuredClone(records);
  revised[0].event.date = date;
  revised[1].rounds[0].date = date;
  revised[2].races[0].date = date;
  return revised;
}

function withCallsign(records) {
  const revised = structuredClone(records);
  revised[0].participants[0].callsign = "Luciérnaga";
  return revised;
}

const dateMetadata = {
  id: "date", reason: "Corrected the race date against the signed results sheet",
  by: "Race director", at: "2026-05-24T10:00:00-06:00",
};
const callsignMetadata = {
  id: "callsign", reason: "Corrected the published callsign against the entry sheet",
  by: "Results steward", at: "2026-05-24T11:00:00-06:00",
};

function apply(records, patch) {
  const snapshot = structuredClone({records, patch});
  const result = applyChanges(records, patch);
  assert.deepEqual({records, patch}, snapshot);
  assert.equal(result.ok, true, JSON.stringify(result.conflicts));
  return result;
}

function expectCatalogueConflict(records, patch, code) {
  const snapshot = structuredClone({records, patch});
  const {conflicts, ...result} = applyChanges(records, patch);
  assert.deepEqual({records, patch}, snapshot);
  assert.deepEqual(result, {ok: false});
  assert.equal(conflicts.length, 1);
  const {message, ...conflict} = conflicts[0];
  assert.ok(message);
  assert.deepEqual(conflict, {
    code, operation: 2, target: {kind: "catalogue", id: "balsa-archive"},
    path: ["races", {id: "open-2026"}, "date"],
  });
}

test("ORR 0.11 Changes update all linked dates in 0.9 records and reverse exactly", () => {
  const revised = withDate(originals, correctedDate);
  const patch = createChanges(originals, revised, dateMetadata);
  assert.equal(patch.orr, "0.11");
  const result = apply(originals, patch);
  assert.deepEqual(result.records, revised);
  assert.deepEqual(validate(result.inverse), {valid: true, errors: []});
  assert.deepEqual(apply(result.records, result.inverse).records, originals);
});

test("a conflicting or already corrected linked date rejects the entire batch", () => {
  const patch = createChanges(originals, withDate(originals, correctedDate), dateMetadata);
  const changedCatalogue = structuredClone(originals);
  changedCatalogue[2].races[0].date = "2026-05-18";
  expectCatalogueConflict(changedCatalogue, patch, "stale");
  changedCatalogue[2].races[0].date = correctedDate;
  expectCatalogueConflict(changedCatalogue, patch, "already-applied");
});

test("concurrent date and callsign patches compose and date reversal preserves the callsign", () => {
  const dates = withDate(originals, correctedDate);
  const callsign = withCallsign(originals);
  const datePatch = createChanges(originals, dates, dateMetadata);
  const callsignPatch = createChanges(originals, callsign, callsignMetadata);
  const dated = apply(originals, datePatch);
  const both = withCallsign(dates);

  assert.deepEqual(apply(dated.records, callsignPatch).records, both);
  assert.deepEqual(apply(apply(originals, callsignPatch).records, datePatch).records, both);
  assert.deepEqual(apply(both, dated.inverse).records, callsign);

  const later = structuredClone(both);
  later[2].races[0].date = "2026-05-18";
  expectCatalogueConflict(later, dated.inverse, "stale");
});

test("ORR 0.11 History replays a linked correction and its attributed reversal in array order", () => {
  const datePatch = createChanges(originals, withDate(originals, correctedDate), dateMetadata);
  const callsign = withCallsign(originals);
  const callsignPatch = createChanges(originals, callsign, callsignMetadata);
  const {inverse} = apply(originals, datePatch);
  const reversal = {...inverse, id: "date-reversal", by: "Race director", at: "2026-05-24T09:00:00-06:00"};
  const history = {orr: "0.11", kind: "history", originals, changes: [datePatch, callsignPatch, reversal]};
  const snapshot = structuredClone(history);

  assert.deepEqual(replayHistory(history), callsign);
  assert.deepEqual(history, snapshot);
});

test("JSON serialization preserves numeric guards and cannot manufacture a change from signed zero", () => {
  const before = [{...originals[0], "x-clock": {offset: -0}}];
  const after = JSON.parse(JSON.stringify(before));
  assert.throws(() => createChanges(before, after, dateMetadata), {code:"unchanged"});
  after[0]["x-clock"].offset = 1;
  const transported = JSON.parse(JSON.stringify(createChanges(before, after, dateMetadata)));
  assert.deepEqual(apply(before, transported).records, after);
});
