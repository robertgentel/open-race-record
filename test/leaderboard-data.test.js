"use strict";

const assert = require("node:assert/strict");
const {mkdtemp, rm, writeFile} = require("node:fs/promises");
const {tmpdir} = require("node:os");
const {join} = require("node:path");
const test = require("node:test");
const {inspect, normalize, read, upgrade, validate, write} = require("open-race-record/data");
const {checkFiles} = require("open-race-record/files");

function leaderboard() {
  return {
    orr:"0.7", kind:"leaderboard", id:"summer", name:"Summer results", note:"Recorded at the final round.",
    participants:[{id:"a", callsign:"Aster"}, {id:"b", callsign:"Birch"}],
    organizations:[{id:"club", name:"River Club", kind:"club"}],
    classes:[{id:"open", name:"Open", divisions:["Pro"]}, {id:"stock", name:"Stock"}],
    rounds:[{id:"one", name:"Opening round", date:"2026-05-10"}, {id:"two", date:"2026-05-20"}],
    standings:[
      {name:"Club points", scope:"club", published:true, entries:[{org:"club", members:["a", "b"], points:15}]},
      {name:"Points after round two", published:true, class:"open", division:"Pro", after_round:"two", entries:[
        {participant:"a", position:1, previous_position:3, points:17, by_round:{one:10, two:9},
          adjustments:[{points:-3, reason:"Penalty", round:"two"}, {points:1, reason:"Award correction"}]},
        {participant:"b", position:1, points:17}
      ]}
    ],
    ratings:[{id:"performance", system:"Club rating", class:"open", after_round:"two", primary:"overall",
      dimensions:[{key:"overall"}], entries:[{participant:"a", values:{overall:{value:1300, rank:1, previous_rank:5, of:2}}}]}],
    classifications:[{id:"time", kind:"speed", measure:"best_lap", class:"stock", published:true,
      entries:[{participant:"b", position:1, mark:12.875}]}]
  };
}

function rejects(doc, pattern) {
  const result = validate(doc);
  assert.equal(result.valid, false);
  assert.match(result.errors.join("\n"), pattern);
  assert.throws(() => write(doc), pattern);
}

test("a leaderboard round-trips published orders and leaves totals, ties and history intact", () => {
  const doc = leaderboard();
  const before = structuredClone(doc);
  assert.deepEqual(inspect(doc), {valid:true, errors:[], warnings:[]});
  assert.deepEqual(read(write(doc)), before);
  assert.deepEqual(normalize(doc), before);
  assert.deepEqual(upgrade(doc), {...before,orr:"0.10"});
  assert.deepEqual(doc, before);
  doc.standings[1].entries[0].points = 16;
  const report = inspect(doc);
  assert.equal(report.valid, true);
  assert.match(report.warnings.join("\n"), /ORR-051.*recorded 16 points, counted 17/);
  assert.equal(read(write(doc)).standings[1].entries[0].points, 16);
});

test("each board kind can stand alone and empty lists cannot create a leaderboard", () => {
  const {id, note, standings, ratings, classifications, ...doc} = leaderboard();
  const boards = {standings, ratings, classifications};
  for (const [field, value] of Object.entries(boards)) assert.equal(validate({...doc, [field]:value}).valid, true);
  rejects(doc, /anyOf|required property/);
  rejects({...doc, standings:[], ratings:[], classifications:[]}, /fewer than 1/);
  rejects({...doc, standings, orr:"0.5"}, /\/orr/);
  rejects({...doc, standings, id:"not an id"}, /\/id/);
  rejects({...doc, ratings:[{...ratings[0], id:""}]}, /\/ratings\/0\/id/);
  rejects({...doc, standings, rounds:[{id:"one", date:"2026-02-29"}]}, /\/rounds\/0\/date/);
});

test("leaderboard tables require local entrants and consistent classes, divisions and scopes", () => {
  const cases = [
    [d => { d.standings[1].entries[0].participant = "registry:unknown"; }, /ORR-003/],
    [d => { d.standings[0].entries[0].org = "unknown"; }, /ORR-010/],
    [d => { d.standings[0].entries[0].members.push("unknown"); }, /ORR-003/],
    [d => { d.standings[0].scope = "participant"; }, /ORR-086/],
    [d => { d.standings[1].class = "unknown"; }, /ORR-004/],
    [d => { d.standings[1].division = "unknown"; }, /ORR-085/],
    [d => { d.ratings[0].class = "unknown"; }, /ORR-041/],
    [d => { d.classifications[0].class = "unknown"; }, /ORR-004/],
    [d => { d.classifications[0].entries[0].class = "open"; }, /ORR-004.*outside the table/],
    [d => { d.classifications[0].entries[0].org = "club"; }, /ORR-086/],
    [d => { d.classifications[0].session = "not-in-file"; }, /ORR-006/],
    [d => { d.classifications[0].supersedes = "not-in-file"; }, /ORR-011/],
    [d => { d.classifications[0].supersedes = "time"; }, /ORR-014/],
    [d => { d.participants.push(d.participants[0]); }, /ORR-001/],
    [d => { d.classifications.push(d.classifications[0]); }, /ORR-001/],
    [d => { d.ratings.push(d.ratings[0]); }, /ORR-001/]
  ];
  for (const field of ["standings", "ratings", "classifications"]) {
    const doc = leaderboard();
    const {entries} = doc[field][0];
    entries.push(entries[0]);
    rejects(doc, /ORR-086.*repeated entrant/);
  }
  for (const [alter, pattern] of cases) {
    const doc = leaderboard();
    alter(doc);
    rejects(doc, pattern);
  }
});

test("every leaderboard round reference is checked within its local round directory", () => {
  for (const alter of [
    table => { table.after_round = "other"; },
    table => { table.entries[0].by_round.other = 10; },
    table => { table.entries[0].dropped = ["other"]; },
    table => { table.entries[0].adjustments[0].round = "other"; }
  ]) {
    const doc = leaderboard();
    alter(doc.standings[1]);
    rejects(doc, /ORR-050.*other/);
  }
  const doc = leaderboard();
  doc.ratings[0].after_round = "other";
  rejects(doc, /ORR-040.*other/);
  doc.ratings[0].after_round = "two";
  doc.rounds.push(doc.rounds[0]);
  rejects(doc, /ORR-001.*round/);
});

test("races and season series share the new optional rank and standings fields", () => {
  const {classes, participants, standings, ratings, rounds} = leaderboard();
  const race = {orr:"0.7", event:{id:"round"}, participants, classes,
    ratings:[{...ratings[0], after_round:undefined}]};
  assert.equal(validate(race).valid, true);
  assert.equal(read(write(race)).ratings[0].entries[0].values.overall.previous_rank, 5);
  const season = {orr:"0.7", kind:"season", calendar:{id:"league", name:"River League"}, season:{id:"summer"},
    participants, classes, rounds, standings:[standings[1]],
    series:[{id:"cup", name:"Cup", classes:["open"], rounds:[{round:"one"}, {round:"two"}], standings:[standings[1]], ratings}]};
  assert.deepEqual(read(write(season)), season);
  season.series[0].rounds.pop();
  rejects(season, /ORR-050.*Series cup:.*two/);
  ratings[0].entries[0].values.overall.previous_rank = 0;
  rejects(race, /previous_rank/);
  const invalid = leaderboard();
  invalid.standings[1].entries[0].previous_position = 1.5;
  rejects(invalid, /previous_position/);
  delete invalid.standings[1].entries[0].previous_position;
  invalid.standings[1].entries[0].adjustments[0].reason = " ";
  rejects(invalid, /reason/);
});

test("file inspection recognizes and enforces the leaderboard file suffix", async t => {
  const dir = await mkdtemp(join(tmpdir(), "orr-board-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const path = join(dir, "summer.leaderboard.orr.json");
  await writeFile(path, write(leaderboard()), "utf8");
  const [valid] = await checkFiles([path]);
  assert.deepEqual(valid, {path, kind:"leaderboard", valid:true, errors:[], warnings:[]});
  await writeFile(path, write({orr:"0.7", event:{id:"race"}, participants:[]}), "utf8");
  const [wrongKind] = await checkFiles([path]);
  assert.equal(wrongKind.valid, false);
  assert.match(wrongKind.errors.join("\n"), /Expected a leaderboard file/);
});
