"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const orr = require("open-race-record");

const base = {
  orr:"0.8", event:{id:"event"},
  classes:[{id:"open"},{id:"stock"}],
  participants:[],
  sessions:[{id:"unused",kind:"practice",heats:[]}]
};

test("an empty unassigned session in a multiclass race is a warning", () => {
  assert.deepEqual(orr.inspect(base), {
    valid:true, errors:[], warnings:["ORR-096 session unused: empty session has no class"]
  });
});

test("a session with actual results still requires its class", () => {
  const doc = structuredClone(base);
  doc.participants = [{id:"p",callsign:"Pilot"}];
  doc.sessions[0].heats = [{id:"h",entries:[{participant:"p",laps:[1]}]}];
  assert.ok(orr.validate(doc).errors.some(error => error.startsWith("ORR-005")));
});

test("an empty session referenced by competition structure still requires its class", () => {
  const doc = {...structuredClone(base), brackets:[{id:"b",sessions:["unused"]}]};
  assert.ok(orr.validate(doc).errors.some(error => error.startsWith("ORR-005")));
});

test("single class races do not get the unassigned-session warning", () => {
  const doc = {...structuredClone(base), classes:[{id:"open"}]};
  assert.deepEqual(orr.inspect(doc).warnings, []);
});
