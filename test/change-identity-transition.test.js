"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {applyChanges, createChanges, validate} = require("../lib/data.js");

const race = {
  orr:"0.11", event:{id:"spring"},
  participants:[{id:"a",ref:"club:a"},{id:"b",ref:"club:b"}],
};
const registry = {
  orr:"0.11", kind:"racers", id:"registry",
  racers:[{id:"club:a"},{id:"club:b"},{id:"club:c"}],
};
const patch = (...operations) => ({orr:"0.11",kind:"changes",reason:"Identity correction",operations});
const split = participant => ({from:"club:a",into:"club:c",reason:"Check the entry sheet",entries:[{race:"spring",participant}]});

test("generic edits and generation require the same split source evidence as a split command", () => {
  const before = [race,registry];
  const invalid = {...registry,splits:[split("b")]};
  for (const edit of [
    {op:"add",racers:"registry",path:["splits"],value:invalid.splits},
    {op:"replace",racers:"registry",before:registry,value:invalid},
  ]) {
    const result = applyChanges(before,patch(edit));
    assert.equal(result.ok,false);
    assert.equal(result.conflicts[0].code,"identity");
    assert.match(result.conflicts[0].message,/No source identity for split entry/);
  }
  assert.throws(() => createChanges(before,[race,invalid],{reason:"Wrong split"}),/No source identity for split entry/);

  const after = [race,{...registry,splits:[split("a")]}];
  const result = applyChanges(before,createChanges(before,after,{reason:"Confirmed split"}));
  assert.equal(result.ok,true);
  assert.deepEqual(result.records,after);
  assert.deepEqual(applyChanges(result.records,result.inverse).records,before);
});

test("an identity split stays supported by the resulting records", () => {
  const result = applyChanges([race,registry],patch(
    {op:"split",racers:"registry",from:"club:a",into:"club:c",entries:split("a").entries},
    {op:"replace",race:"spring",path:["participants",{id:"a"},"ref"],before:"club:a",value:"club:b"},
  ));
  assert.equal(result.ok,false);
  assert.match(result.conflicts[0].message,/No source identity for split entry/);
});

test("a change that would leave no valid inverse is rejected before returning records", () => {
  const merges = [{from:"club:a",into:"club:b",reason:"Old decision"}];
  const linked = {...registry,merges};
  assert.equal(validate(linked).valid,true);
  const before = [race,linked];
  const remove = applyChanges(before,patch({op:"remove",racers:"registry",path:["merges"],before:merges}));
  assert.equal(remove.ok,false);
  assert.equal(remove.conflicts[0].code,"identity");
  assert.match(remove.conflicts[0].message,/Cannot reverse this change/);
  assert.throws(() => createChanges(before,[race,registry],{reason:"Retract old merge"}),/Cannot reverse this change/);

  const independent = applyChanges(before,patch({op:"add",race:"spring",path:["event","name"],value:"Spring Cup"}));
  assert.equal(independent.ok,true);
  assert.deepEqual(applyChanges(independent.records,independent.inverse).records,before);
});
