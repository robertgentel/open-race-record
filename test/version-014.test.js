"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const orr = require("open-race-record/data");
const viewer = require("open-race-record/viewer");
const {racePage} = require("../tools/race-demo.js");
const {latest, versions} = require("../lib/version-numbers.js");
const {publishSchemas} = require("../tools/publish-schemas.js");

const race = (event = {}, extra = {}) => ({orr:"0.14", event:{id:"r", ...event},
  participants:[{id:"p1", callsign:"Kite"}, {id:"p2", callsign:"Finch"}], ...extra});
const codes = doc => {
  const {errors, warnings} = orr.inspect(doc);
  return [...errors, ...warnings].map(message => /^ORR-\d{3}/.exec(message)?.[0] ?? message);
};
const refused = (doc, what) => {
  const {valid, errors} = orr.validate(doc);
  assert.equal(valid, false, what);
  assert.match(errors[0], /^ORR-079 .* requires ORR 0\.14$/, what);
};

test("dateRange gives the first and last day a date could mean", () => {
  const range = (first, last) => ({first, last});
  assert.deepEqual(orr.dateRange("1998"), range("1998-01-01", "1998-12-31"));
  assert.deepEqual(orr.dateRange("1998-07"), range("1998-07-01", "1998-07-31"));
  assert.deepEqual(orr.dateRange("1998-12"), range("1998-12-01", "1998-12-31"));
  assert.deepEqual(orr.dateRange("2000-02"), range("2000-02-01", "2000-02-29"));
  assert.deepEqual(orr.dateRange("1900-02"), range("1900-02-01", "1900-02-28"));
  assert.deepEqual(orr.dateRange("0099-01"), range("0099-01-01", "0099-01-31"));
  assert.deepEqual(orr.dateRange("1998-07-14"), range("1998-07-14", "1998-07-14"));
  for (const text of ["1998-13", "1998-00", "1998-02-30", "1998-7", "1998-07-", "98", "July 1998", "", undefined, 1998])
    assert.equal(orr.dateRange(text), null, String(text));
});

test("partial dates are checked by the periods they cover", () => {
  const session = (date, event) => race(event, {sessions:[{id:"s", kind:"main", date}]});
  for (const [date, event] of [
    ["1998", {date:"1998-07-14"}], ["1998-07-14", {date:"1998"}], ["1998-08", {date:"1998-07-14"}],
    ["1998-08-31", {date:"1998-07"}], ["1998-07-14", {date:"1998-07-14", date_end:"1998"}]
  ]) assert.deepEqual(codes(session(date, event)).filter(code => code === "ORR-116"), [], date);
  for (const [date, event] of [["1999", {date:"1998-07-14"}], ["1998-09", {date:"1998-07-14"}], ["1998-09-01", {date:"1998-07"}]])
    assert.ok(codes(session(date, event)).includes("ORR-116"), date);

  const event = (date, date_end) => ({orr:"0.14", kind:"event", id:"e", name:"Cup", date, date_end});
  for (const [date, end] of [["1998-07", "1998"], ["1998", "1998-01-01"], ["1998-07-31", "1998-07"]])
    assert.equal(orr.validate(event(date, end)).valid, true, date + " " + end);
  for (const [date, end] of [["1998", "1997-12-31"], ["1998-07", "1998-06"], ["1998-07-01", "1998-06"]])
    assert.ok(codes(event(date, end)).includes("ORR-100"), date + " " + end);

  const moved = (date, postponed_to) => race({date, status:"postponed", postponed_to});
  assert.equal(orr.validate(moved("1998", "1998-03-01")).valid, true);
  assert.equal(orr.validate(moved("1998-07", "1998-07-01")).valid, true);
  assert.ok(codes(moved("1998-07", "1998-06-30")).includes("ORR-092"));

  // An age needs a full day.
  const age = date => ({...race({date}), participants:[{id:"p", callsign:"Kite", birth_date:"1980", age:40}]});
  assert.deepEqual(codes(age("1998-07")).filter(code => code === "ORR-111"), []);
  assert.ok(codes(age("1998-07-14")).includes("ORR-111"));
});

test("partial dates reach season, leaderboard and catalogue files, and need ORR 0.14", () => {
  const season = {orr:"0.14", kind:"season", calendar:{id:"cup", name:"Cup"},
    season:{id:"a", start:"1998-07", end:"1998"}, rounds:[{id:"one", event:"r", date:"1998-07", status:"planned"}]};
  const board = {orr:"0.14", kind:"leaderboard", name:"Cup", participants:[], rounds:[{id:"one", date:"1998"}],
    standings:[{published:true, entries:[]}]};
  const catalogue = {orr:"0.14", kind:"catalogue", races:[{id:"r", name:"Sprint", date:"1998-07"}]};
  for (const doc of [season, board, catalogue]) {
    assert.deepEqual(orr.validate(doc), {valid:true, errors:[]}, doc.kind);
    refused({...doc, orr:"0.13"}, doc.kind);
  }
  assert.ok(codes({...season, season:{id:"a", start:"1998-07", end:"1998-06"}}).includes("ORR-054"));
  refused({orr:"0.13", kind:"event", id:"e", name:"Cup", date:"1998"}, "event file");
});

test("a catalogue copies a partial date as written", async () => {
  const snapshot = await orr.catalogueSnapshot(race({date:"1998-07"}));
  assert.equal(snapshot.date, "1998-07");
  const catalogue = {orr:"0.14", kind:"catalogue", races:[{id:"r", record:{path:"r.orr.json"}, snapshot}]};
  assert.equal(orr.validate(catalogue).valid, true);
  refused({...catalogue, orr:"0.13"}, "snapshot date");
});

test("pages show a partial date as written", () => {
  for (const date of ["1998", "1998-07"]) {
    const doc = race({name:"Sprint", date});
    for (const page of [viewer.renderHTML(doc), racePage(doc, viewer)]) {
      assert.ok(page.includes(date), date);
      assert.doesNotMatch(page, /1 (January|July) 1998|1998-(01|07)-01/);
    }
  }
});

test("dnq, gap, included and inferred are kept, refused before 0.14 and shown", () => {
  const rows = [{participant:"p1", position:1, total_time:60},
    {participant:"p2", position:2, status:"dnq", gap:{time:3.2, laps:1}, penalties:[{time_s:3, included:true}],
      inferred:{status:"24th in qualifying, top 16 advanced"}}];
  const tables = [
    {sessions:[{id:"s", kind:"main", heats:[{id:"h", entries:rows}]}]},
    {sessions:[{id:"s", kind:"main", standings:rows}]},
    {classifications:[{id:"finish", kind:"finish", published:true, entries:rows}]}
  ];
  for (const table of tables) {
    const doc = race({}, table);
    assert.deepEqual(orr.validate(doc), {valid:true, errors:[]});
    assert.deepEqual(orr.read(orr.write(doc)), doc);
    assert.equal("total_time" in orr.read(orr.write(doc)).participants[1], false);
    refused({...doc, orr:"0.13"});
  }
  for (const member of [{status:"dnq"}, {gap:{laps:1}}, {interval:{time:0.4}}, {penalties:[{time_s:3, included:false}]},
    {status:"dnf", inferred:{status:"reason"}}]) {
    const doc = race({}, {classifications:[{id:"finish", kind:"finish", published:true,
      entries:[{participant:"p1", ...member}]}]});
    refused({...doc, orr:"0.13"}, Object.keys(member).join());
  }
  const html = viewer.renderHTML(race({}, tables[2]));
  assert.match(html, /DNQ/);
  assert.match(html, /\+1 lap \+3\.200/);
});

test("season and profile rows take dnq from ORR 0.14", () => {
  const season = {orr:"0.14", kind:"season", calendar:{id:"cup", name:"Cup"}, season:{id:"a"}, rounds:[],
    participants:[{id:"p", callsign:"Kite"}], standings:[{published:true, entries:[{participant:"p", status:"dnq"}]}]};
  const profile = {orr:"0.14", kind:"profile", participant:{name:"Kite"},
    results:[{date:"2026-06-13", event:"Sprint", status:"dnq"}]};
  for (const doc of [season, profile]) {
    assert.deepEqual(orr.validate(doc), {valid:true, errors:[]}, doc.kind);
    refused({...doc, orr:"0.13"}, doc.kind);
  }
});

test("a season can score dnq from ORR 0.14", () => {
  const season = points => ({orr:"0.14", kind:"season", calendar:{id:"cup", name:"Cup"}, season:{id:"2026"}, rounds:[], scoring:{points}});
  for (const points of [{by_position:[10, 8], dnq:0}, {by_position:[10, 8], use_position:["dnq"]}]) {
    assert.deepEqual(orr.validate(season(points)), {valid:true, errors:[]});
    refused({...season(points), orr:"0.13"});
  }
  assert.equal(orr.validate(season({by_position:[10], use_position:["dnq"], dnq:0})).valid, false);
});

test("finish boards take the new members, including those saying 0.12 or 0.13", () => {
  const board = {orr:"0.14", date:"1998", results:[{callsign:"Kite", position:1},
    {callsign:"Finch", position:2, gap:{time:1.5}, interval:{time:1.5}}, {callsign:"Wren", status:"dnq"}]};
  assert.deepEqual(orr.validate(board), {valid:true, errors:[]});
  const race = orr.normalize(board);
  assert.equal(race.event.date, "1998");
  assert.deepEqual(race.classifications[0].entries[1].gap, {time:1.5});
  assert.deepEqual(race.classifications[0].entries[1].interval, {time:1.5});
  refused({...board, orr:"0.13"}, "board");
  // These versions were allowed by the finish board schema but not expanded.
  for (const version of ["0.12", "0.13"])
    assert.equal(orr.validate({orr:version, results:[{callsign:"Kite", position:1}]}).valid, true, version);
});

test("upgrade from 0.13 changes only orr", () => {
  const older = {...race({date:"1998-07-14"}), orr:"0.13"};
  assert.deepEqual(orr.upgrade(older,{to:"0.14"}), {...older, orr:"0.14"});
});

test("schema ids are the permanent address of the latest version", () => {
  const folder = path.join(__dirname, "../schema");
  for (const name of fs.readdirSync(folder).filter(name => name.endsWith(".schema.json"))) {
    const {$id} = require(path.join(folder, name));
    assert.equal($id, "https://robertgentel.github.io/open-race-record/schema/" + latest + "/" + name);
  }
});

test("a released schema never changes", t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "orr-schemas-"));
  t.after(() => fs.rmSync(folder, {recursive:true, force:true}));
  const write = (name, text) => fs.writeFileSync(path.join(folder, name), text);
  write("published.json", "{}\n");
  write("race.schema.json", "{}\n");
  const run = (mode, version = "0.14") => publishSchemas(mode, folder, version);

  assert.throws(() => run("--check"), /publish-schemas/);
  assert.throws(() => run("--release"), /publish-schemas/);
  run();
  run("--check");
  write("race.schema.json", "{\"type\":\"object\"}\n");
  assert.throws(() => run("--check"), /publish-schemas/);
  run();
  run("--release");
  run("--check");

  // A changed schema needs a new version. The released copy stays.
  write("race.schema.json", "{}\n");
  assert.throws(() => run("--check"), /Add a new format version/);
  assert.throws(() => run(), /is released/);
  assert.throws(() => run("--release"), /publish-schemas/);
  write("0.14/race.schema.json", "{}\n");
  assert.throws(() => run("--check"), /never changes/);
  assert.throws(() => run("--release"), /already released/);
  fs.rmSync(path.join(folder, "0.14/race.schema.json"));
  assert.throws(() => run("--check"), /never changes/);
});

test("a calculated order that replaces a published one is reported", () => {
  const order = (id, published, supersedes) => ({id, kind:"finish", published, entries:[{participant:"p1", position:1}],
    ...(supersedes && {supersedes})});
  const doc = second => race({}, {classifications:[order("official", true), second]});
  assert.equal(orr.validate(doc(order("ours", false, "official"))).valid, true);
  assert.match(orr.validate(doc(order("ours", false, "official")), {level:"consistent"}).errors.join(), /ORR-123/);
  for (const fine of [order("ours", false), order("corrected", true, "official")])
    assert.equal(orr.validate(doc(fine), {level:"consistent"}).valid, true);
});

test("the short form works at every version since 0.6, so also at the newest", () => {
  for (const version of versions.filter(v => Number(v.slice(2)) >= 6))
    assert.equal(orr.validate({orr:version, results:[{callsign:"Kite", position:1}]}).valid, true, version);
});
