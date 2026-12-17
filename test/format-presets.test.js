"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const data = require("open-race-record/data");
const {formatPresets, sessionFromFormat, read, write} = require("open-race-record");

const race = session => ({orr:"0.6", event:{id:"summer"}, participants:[], sessions:[session]});
const ace = () => formatPresets().find(p => p.id === "chase-the-ace");

test("the standard library supplies complete, versioned sessions in both entry points", () => {
  const presets = formatPresets();
  assert.deepEqual(presets, data.formatPresets());
  assert.equal(new Set(presets.map(p => p.id)).size, presets.length);
  for (const preset of presets) {
    const session = sessionFromFormat(preset,"s1");
    assert.equal(session.template, preset.id+"@"+preset.version);
    assert.deepEqual(session, {id:"s1",name:preset.name,...preset.session});
    assert.deepEqual(data.sessionFromFormat(preset,"s1"), session);
    assert.deepEqual(read(write(race(session))), race(session));
  }
});

test("saved races are independent of the library, template names and later club choices", () => {
  const preset = ace();
  const final = sessionFromFormat(preset,"f");
  const copy = {name:"Friday final", session:preset.session};
  copy.session.rules.repeat.until.wins = 3;
  copy.session.rules.repeat.rank = ["position-sum","last"];
  const fromFile = JSON.parse(JSON.stringify(copy));
  const custom = sessionFromFormat(fromFile,"f2");
  fromFile.session.rules.repeat.rank.pop();
  assert.equal(final.rules.repeat.until.wins, 2);
  assert.deepEqual(final.rules.repeat.rank, ["wins","last"]);
  assert.deepEqual(ace().session.rules.repeat, final.rules.repeat);
  assert.equal(custom.template, "Friday final");
  assert.deepEqual(custom.rules.repeat.rank, ["position-sum","last"]);
  assert.equal(read(write(race(custom))).sessions[0].rules.repeat.until.wins, 3);
  const namedOnly = {id:"f",kind:"final",template:"chase-the-ace@1",format:{type:"chase-the-ace"}};
  assert.deepEqual(read(write(race(namedOnly))).sessions[0], namedOnly);
});

test("portable sessions never capture race evidence, links, unrecognized settings or invalid defaults", () => {
  for (const extra of [
    {heats:[]},{class:"open"},{opening_eligibility:null},{standings:[]},{id:"old"},
    {rules:{repeat:{profile:"unknown"}}},{rule_ref:{}},{format:{cut:{advance:1,to:"final"}}},
    {format:{combine:{how:"sum"}}},{format:{combine:{how:"avg",count:0}}},
    {format:{measure:"unknown"}},{rules:{repeat:{...ace().session.rules.repeat,max_heats:1}}}
  ]) assert.throws(()=>sessionFromFormat({name:"Club",session:{kind:"final",...extra}},"s1"),TypeError);
  const p = ace();
  for (const bad of [{...p,id:"bad@"},{...p,version:undefined},{...p,name:"  "},{...p,session:null},
    {session:p.session},{...p,script:"void 0"}]) assert.throws(()=>sessionFromFormat(bad,"s1"),TypeError);
  assert.throws(()=>sessionFromFormat(p," "),TypeError);
});
