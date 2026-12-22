"use strict";

// Properties every Changes implementation should keep, checked on random but
// repeatable input. A failure prints its seed. Rerun one with ORR_SEED=1234.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {createChanges, applyChanges, replayHistory, validate} = require("open-race-record/data");

const only = process.env.ORR_SEED && Number(process.env.ORR_SEED);
const json = value => JSON.parse(JSON.stringify(value));
const text = value => JSON.stringify(value);

function random(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// deepEqual ignores member order, as preconditions do, and treats a key called
// __proto__ like any other when both sides come from JSON.
function sameSet(actual, expected, label) {
  const sorted = docs => json(docs).map(doc => [doc.kind ?? "race", doc.event?.id ?? doc.id, doc])
    .sort((a, b) => text(a.slice(0, 2)) < text(b.slice(0, 2)) ? -1 : 1);
  assert.deepEqual(sorted(actual), sorted(expected), label);
}

function eachSeed(count, check) {
  if (only !== undefined) return check(random(only), "seed " + only);
  for (let seed = 1; seed <= count; seed++) check(random(seed), "seed " + seed);
}

const patch = (operations, day = 1) =>
  ({orr:"0.11", kind:"changes", reason:"Checked", by:"Kite", at:`2026-01-0${day}T00:00:00Z`, operations});

// The promises made for any accepted group.
function checkAccepted(before, change, result, label) {
  for (const record of result.records) assert.equal(validate(record).valid, true, label);
  const restored = applyChanges(result.records, json(result.inverse));
  assert.equal(restored.ok, true, label + text(restored.conflicts));
  sameSet(restored.records, before, label + " reversed");
  const repeated = applyChanges(result.records, change);
  assert.equal(repeated.ok, false, label + " applied twice");
  const generated = applyChanges(before, json(createChanges(before, result.records, {reason:"Compared"})));
  assert.equal(generated.ok, true, label + text(generated.conflicts));
  sameSet(generated.records, result.records, label + " generated");
}

function records(next) {
  const ids = ["a","b","c","d","e"].slice(0, 3 + Math.floor(next() * 3));
  const races = ["r1","r2"].map((id, shift) => ({
    orr:"0.11", event:{id},
    participants:ids.map((person, i) => ({id:person, callsign:"P" + person,
      ...(next() < .8 && {ref:"club:" + (i + shift) % ids.length})})),
    sessions:[{id:"s", kind:"final", heats:[{id:"h", entries:ids.map(participant => ({participant,
      laps:[1,2,3].map(lap => ({lap, time:10 + Math.floor(next() * 50) / 10}))}))}]}],
    classifications:[{id:"f", kind:"finish", published:true,
      entries:ids.map((participant, i) => ({participant, position:i + 1}))}]
  }));
  return [...races, {orr:"0.11", kind:"racers", id:"g", racers:ids.map((_, i) => ({id:"club:" + i}))}];
}

function operation(docs, next) {
  const pick = rows => rows[Math.floor(next() * rows.length)];
  const doc = pick(docs.filter(row => row.event)), race = doc.event.id;
  const {racers} = docs.find(row => row.kind === "racers");
  const before = doc.classifications[0].entries.map(row => row.participant);
  const choice = next();
  if (choice < .2) {
    const value = before.map(id => [next(), id]).sort((a, b) => a[0] - b[0]).map(row => row[1]);
    return {op:"reorder", race, classification:"f", before, value};
  }
  if (choice < .35) return {op:"merge", racers:"g", from:pick(racers).id, into:pick(racers).id};
  if (choice < .5) {
    const person = pick(doc.participants);
    return {op:"split", racers:"g", from:person.ref ?? pick(racers).id, into:pick(racers).id,
      entries:[{race, participant:person.id}]};
  }
  const participant = pick(before);
  const {laps} = doc.sessions[0].heats[0].entries.find(row => row.participant === participant);
  const path = ["sessions",{id:"s"},"heats",{id:"h"},"entries",{participant},"laps"];
  const lap = laps.length && pick(laps);
  if (lap && choice < .7) return {op:"replace", race, path:[...path,{lap:lap.lap},"time"], before:lap.time, value:lap.time + 1};
  if (lap && choice < .8) return {op:"remove", race, path:[...path,{lap:lap.lap}], before:lap};
  const number = (laps.at(-1)?.lap ?? 0) + 1;
  return {op:"add", race, path:[...path,{lap:number}], value:{lap:number, time:9.5}};
}

const identity = op => op.op === "merge" || op.op === "split";

test("corrections reverse, regenerate, replay and never apply twice", () => {
  let accepted = 0, refused = 0;
  eachSeed(120, (next, label) => {
    const originals = records(next), changes = [];
    let current = originals;
    for (let day = 9; day > 5; day--) {
      const change = patch(Array.from({length:1 + Math.floor(next() * 2)}, () => operation(current, next)), day);
      const input = text(current), group = text(change);
      const result = applyChanges(current, change);
      assert.equal(text(current) + text(change), input + group, label + " changed its input");
      if (!result.ok) {
        refused++;
        assert.deepEqual(Object.keys(result).sort(), ["conflicts","ok"], label);
        assert.ok(result.conflicts[0].code && result.conflicts[0].message, label);
        continue;
      }
      accepted++;
      checkAccepted(current, change, result, label);
      changes.push(change);
      current = result.records;
    }
    // The timestamps run backwards. Array order alone decides.
    if (changes.length) sameSet(replayHistory({orr:"0.11", kind:"history", originals, changes}), current, label + " replayed");
  });
  if (only === undefined) assert.ok(accepted > 100 && refused > 100, `${accepted} accepted, ${refused} refused`);
});

test("independent edits from one base agree in either order", () => {
  let both = 0;
  eachSeed(250, (next, label) => {
    const base = records(next);
    const [first, second] = [patch([operation(base, next)]), patch([operation(base, next)])];
    // Merges and splits decide identity in sequence, so their order matters.
    if (identity(first.operations[0]) || identity(second.operations[0])) return;
    const a = applyChanges(base, first), b = applyChanges(base, second);
    if (!a.ok || !b.ok) return;
    const ab = applyChanges(a.records, second), ba = applyChanges(b.records, first);
    assert.equal(ab.ok, ba.ok, label);
    if (!ab.ok) return;
    both++;
    sameSet(ab.records, ba.records, label);
  });
  if (only === undefined) assert.ok(both > 30, both + " pairs");
});

test("generated patches carry any valid edit of the example records", () => {
  const kinds = new Set([undefined,"race","racers","event","season","profile","leaderboard","interpretation","catalogue"]);
  const examples = fs.readdirSync("examples").filter(name => name.endsWith(".json"))
    .map(name => JSON.parse(fs.readFileSync("examples/" + name, "utf8")))
    .filter(doc => kinds.has(doc.kind) && !doc.results && text(doc).length < 40000);
  const nodes = (value, out = []) => {
    if (value && typeof value === "object") { out.push(value); for (const item of Object.values(value)) nodes(item, out); }
    return out;
  };
  let compared = 0;
  eachSeed(400, (next, label) => {
    const pick = rows => rows[Math.floor(next() * rows.length)];
    const before = pick(examples), after = json(before);
    for (let i = 0; i < 2; i++) {
      const node = pick(nodes(after));
      if (Array.isArray(node)) {
        if (!node.length) continue;
        if (next() < .5) node.splice(Math.floor(next() * node.length), 1);
        else node.push(node.shift());
      } else {
        const key = pick(Object.keys(node));
        if (next() < .3) Object.defineProperty(node, "x-" + pick(["note","0","a/b~c","__proto__"]),
          {value:pick([null, 0, "", [], {}, [1,1], [{id:"z"}], JSON.parse('{"__proto__":1}')]), enumerable:true, configurable:true, writable:true});
        else if (typeof node[key] === "number") node[key] += 1;
        else if (typeof node[key] === "string") node[key] += pick(["x"," é","日本","\u202e"]);
        else if (key !== undefined && next() < .4) delete node[key];
      }
    }
    if (!validate(after).valid) return;
    let change;
    try { change = createChanges([before], [after], {reason:"Compared"}); }
    catch (error) {
      assert.ok(["unchanged","identity","missing","invalid"].includes(error.code), label + " " + error.message);
      return;
    }
    const result = applyChanges([before], json(change));
    assert.equal(result.ok, true, label + text(result.conflicts));
    sameSet(result.records, [after], label);
    checkAccepted([before], change, result, label);
    compared++;
  });
  if (only === undefined) assert.ok(compared > 60, compared + " comparisons");
});

test("numbers readers could round are refused as guards and values", () => {
  const race = {orr:"0.11", event:{id:"r"}, participants:[], "x-id":9007199254740992, "x-ok":Number.MAX_SAFE_INTEGER};
  const replace = (field, before, value) => applyChanges([race], patch([{op:"replace", race:"r", path:[field], before, value}]));
  for (const args of [["x-id", 9007199254740992, 1], ["x-ok", Number.MAX_SAFE_INTEGER, 1e21], ["x-ok", Number.MAX_SAFE_INTEGER, {deep:[-9007199254740992]}]])
    assert.equal(replace(...args).conflicts?.[0].code, "invalid");
  assert.equal(replace("x-ok", Number.MAX_SAFE_INTEGER, 2).ok, true);
  assert.throws(() => createChanges([race], [{...race, "x-id":1}], {reason:"Checked"}), {code:"invalid"});
});

test("values JSON cannot hold are refused or read as a file would hold them", () => {
  const race = {orr:"0.11", event:{id:"r"}, participants:[{id:"a",callsign:"Kite"}]};
  const edited = extra => createChanges([race], [{...race, ...extra}], {reason:"Checked"});
  for (const value of [NaN, Infinity, -Infinity, {deep:[NaN]}])
    assert.throws(() => edited({"x-time":value}), {code:"invalid", message:/finite/});
  assert.throws(() => edited({"x-time":undefined}), {code:"unchanged"});
  assert.equal(edited({"x-time":new Date(0)}).operations[0].value, "1970-01-01T00:00:00.000Z");
  assert.equal(edited({"x-a":1, note:undefined}).operations.length, 1);
  const result = applyChanges([{...race, note:undefined}], patch([{op:"add", race:"r", path:["note"], value:"Wet track"}]));
  assert.equal(result.ok, true);
  const refused = applyChanges([race], patch([{op:"add", race:"r", path:["x-time"], value:NaN}]));
  assert.equal(refused.conflicts[0].code, "invalid");
  assert.equal(refused.records, undefined);
});
