"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {unzipSync} = require("fflate");
const orr = require("open-race-record");
const {auditCollection, packCollection, verifyCollection} = require("open-race-record/tools");

const eventPath = "thistle-cup.event.orr.json";
const racers = [
  {id:"ash", name:"Ashwing", ref:"thistle:ash"},
  {id:"tansy", name:"Tansyhawk", ref:"thistle:tansy"}
];
const participants = racers.map(person => ({...person, id:person.ref}));

function race(id, name, date, ashLaps, tansyLaps, corrected = false) {
  const localId = participant => id + "-" + participant;
  const finish = (id, name, order) => ({
    id, name, kind:"finish", published:true,
    entries:order.map((person, i) => ({participant:localId(person), position:i + 1}))
  });
  const ashFirst = ["ash", "tansy"];
  const classifications = [finish("finish", "Posted finish", corrected ? ["tansy", "ash"] : ashFirst)];
  if (corrected) classifications.push({
    ...finish("corrected-finish", "Corrected finish", ashFirst),
    supersedes:"finish", note:"Thistle Timing corrected the swapped racer numbers"
  });
  return {
    orr:"0.10", kind:"race",
    event:{id, name, date, sources:[{title:"Timing desk race sheet", file:"evidence/" + id + "-results.html"}]},
    participants:racers.map(person => ({...person, id:localId(person.id)})),
    sessions:[{id:"final", kind:"final", name:"Final", heats:[{id:"heat", entries:[
      {participant:localId("ash"), laps:ashLaps}, {participant:localId("tansy"), laps:tansyLaps}
    ]}]}],
    classifications
  };
}

function finishPoints(races, points) {
  const totals = new Map();
  for (const race of races) {
    const refs = new Map(race.participants.map(({id, ref}) => [id, ref]));
    const published = race.classifications.filter(table => table.kind === "finish" && table.published === true);
    const superseded = new Set(published.map(table => table.supersedes));
    const current = published.find(table => !superseded.has(table.id));
    for (const {participant, position} of current.entries) {
      const ref = refs.get(participant);
      totals.set(ref, (totals.get(ref) ?? 0) + points[position - 1]);
    }
  }
  const entries = [...totals].sort((a, b) => b[1] - a[1]).map(([participant, points], i) =>
    ({participant, position:i + 1, points}));
  return {standings:[{published:false, entries}]};
}

function bestLaps(races, sessionKind) {
  const laps = new Map();
  for (const race of races) {
    const refs = new Map(race.participants.map(({id, ref}) => [id, ref]));
    for (const session of race.sessions.filter(session => session.kind === sessionKind)) {
      for (const heat of session.heats) {
        for (const {participant, laps:times} of heat.entries) {
          const ref = refs.get(participant);
          laps.set(ref, Math.min(laps.get(ref) ?? Infinity, ...times));
        }
      }
    }
  }
  const entries = [...laps].sort((a, b) => a[1] - b[1]).map(([participant, mark], i) =>
    ({participant, position:i + 1, mark}));
  return {classifications:[{id:"best-laps", kind:"speed", measure:"best_lap", published:false, entries}]};
}

function tablesSite(event, races, boards) {
  return [
    orr.renderHTML(event, {records:races.map(race => [race.event.id, race])}),
    ...races.map(race => orr.renderHTML(race, {idPrefix:race.event.id})),
    ...boards.map(board => orr.renderLeaderboard(board))
  ].join("\n");
}

function listsSite(event, races, boards) {
  const escape = value => String(value).replace(/[&<>]/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;"})[c]);
  const list = (record, {entries}) => "<ol>" + entries.map(entry => {
    const name = record.participants.find(person => person.id === entry.participant).name;
    const score = entry.points ?? (entry.mark == null ? "" : entry.mark + " s");
    return "<li>" + escape(name) + (score === "" ? "" : " · " + escape(score)) + "</li>";
  }).join("") + "</ol>";
  return [
    "<h1>" + escape(event.name) + "</h1>",
    ...races.map(race => "<article><h2>" + escape(race.event.name) + "</h2>" +
      race.classifications.map(table => "<h3>" + escape(table.name) + "</h3>" + list(race, table)).join("") +
      "</article>"),
    ...boards.map(board => "<article><h2>" + escape(board.name) + "</h2>" +
      list(board, (board.standings ?? board.classifications)[0]) + "</article>")
  ].join("\n");
}

test("one edited archive supports independent scoring engines and offline site builders", async () => {
  const event = {
    orr:"0.10", kind:"event", id:"thistle-cup", name:"Thistle Winter Cup",
    members:[{kind:"race", id:"meadow"}, {kind:"race", id:"orchard"}],
    extensions:{"x-registrar":{about:"Fictional registrar snapshot"}},
    "x-registrar":{scheduleKey:"archive-26"}
  };
  const originalRaces = [
    race("meadow", "Meadow Round", "2025-12-06", [11.25, 11.5], [12.5, 10.5]),
    race("orchard", "Orchard Round", "2025-12-13", [11.5, 11.75], [12.75, 10.25], true)
  ];
  const originalFiles = new Map([[eventPath, Buffer.from(orr.write(event))]]);
  for (const source of originalRaces)
    originalFiles.set(source.event.id + ".orr.json", Buffer.from(orr.write(source)));
  const timingSheets = {
    "evidence/meadow-results.html":"<h1>Meadow Round</h1><p>Ashwing: 11.25, 11.5. Tansyhawk: 12.5, 10.5.</p>",
    "evidence/orchard-results.html":"<h1>Orchard Round</h1><p>Ashwing: 11.5, 11.75. Tansyhawk: 12.75, 10.25.</p>"
  };
  for (const [path, html] of Object.entries(timingSheets)) originalFiles.set(path, Buffer.from(html));
  const collection = {id:"thistle-archive", evidence:Object.keys(timingSheets)};
  const originalZip = await packCollection(originalFiles, collection);
  assert.deepEqual((await auditCollection(originalZip)).issues, []);

  // A generic editor only understands the event name and ORR serialization.
  const editedFiles = new Map(Object.entries(unzipSync(originalZip)));
  editedFiles.delete("collection.orr.json");
  const renamed = orr.read(editedFiles.get(eventPath));
  renamed.name = "Thistle December Cup";
  editedFiles.set(eventPath, Buffer.from(orr.write(renamed)));
  const editedZip = await packCollection(editedFiles, collection);
  const {records} = await verifyCollection(editedZip);
  const races = orr.eventRaces(event.id, records.values());
  assert.deepEqual(races, originalRaces);

  const inputs = await Promise.all(races.map(async race => ({
    kind:"race", id:race.event.id, fingerprint:await orr.fingerprint(race)
  })));
  const calculation = {version:"1", calculated_at:"2026-01-01T00:00:00Z", scope:"Open", inputs};
  const points = [3, 1], sessionKind = "final";
  const boards = [
    {
      orr:"0.10", kind:"leaderboard", id:"finish-points", name:"Finish Points", participants,
      calculation:{...calculation, engine:"finish-points", configuration:{points}},
      ...finishPoints(races, points)
    },
    {
      orr:"0.10", kind:"leaderboard", id:"fastest-laps", name:"Fastest Laps", participants,
      calculation:{...calculation, engine:"fastest-laps", configuration:{sessionKind}},
      ...bestLaps(races, sessionKind)
    }
  ];
  assert.deepEqual(races, originalRaces);
  assert.deepEqual(boards[0].standings[0].entries, [
    {participant:"thistle:ash", position:1, points:6}, {participant:"thistle:tansy", position:2, points:2}
  ]);
  assert.deepEqual(boards[1].classifications[0].entries, [
    {participant:"thistle:tansy", position:1, mark:10.25}, {participant:"thistle:ash", position:2, mark:11.25}
  ]);

  const outputFiles = new Map(Object.entries(unzipSync(editedZip)));
  outputFiles.delete("collection.orr.json");
  const boardPaths = boards.map(board => {
    const path = board.id + ".leaderboard.orr.json";
    outputFiles.set(path, Buffer.from(orr.write(board)));
    return path;
  });
  const scoredZip = await packCollection(outputFiles, collection);
  const audit = await auditCollection(scoredZip);
  assert.deepEqual(audit.issues, []);
  assert.deepEqual(audit.inputs, boardPaths.flatMap(path => inputs.map(input => ({path, ...input, status:"current"}))));
  const {records:saved} = await verifyCollection(scoredZip);
  const savedEvent = saved.get(eventPath);
  const savedRaces = orr.eventRaces(event.id, saved.values());
  const savedBoards = boardPaths.map(path => saved.get(path));
  assert.deepEqual(savedEvent, {...event, name:"Thistle December Cup"});
  assert.deepEqual(savedBoards, boards);
  assert.deepEqual(savedRaces, originalRaces);
  const archiveFiles = unzipSync(scoredZip);
  for (const [path, bytes] of originalFiles) {
    if (path !== eventPath) assert.deepEqual(Buffer.from(archiveFiles[path]), bytes);
  }

  // Both builders consume only the reopened sporting records and saved outputs.
  for (const build of [tablesSite, listsSite]) {
    const html = build(savedEvent, savedRaces, savedBoards);
    assert.match(html, /Thistle December Cup/);
    assert.match(html, /Meadow Round[\s\S]*Orchard Round/);
    assert.match(html, /Finish Points[\s\S]*Ashwing[\s\S]*Tansyhawk[\s\S]*Fastest Laps[\s\S]*Tansyhawk[\s\S]*Ashwing/);
  }
  assert.deepEqual(savedRaces, originalRaces);
  assert.deepEqual(savedBoards, boards);
});
