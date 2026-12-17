"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const orr = require("open-race-record/data");

const recipes = {
  "single-elimination":{type:"single-elimination",size:2,advance:1},
  "double-elimination":{type:"double-elimination",reset:true},
  "four-up-double-elimination":{type:"double-elimination",size:4,advance:2,reset:false},
  "ladder-mains":{type:"mains",size:8,advance:2},
  "last-chance":{type:"last-chance",size:8,advance:2},
  "multi-stage":{type:"stages",stages:[{size:4,advance:2}],final_size:4},
  "round-robin":{type:"round-robin",cycles:1},
  "seeded-heats":{type:"heats",size:4,rounds:1,seeding:"snake"},
  "team-endurance":{type:"endurance"},
  relay:{type:"relay"}
};
const session = (draw,extra={}) => ({id:"s",kind:"race",rules:{draw},...extra});
const race = row => ({
  orr:"0.7",event:{id:"race"},participants:[{id:"a"},{id:"b"}],sessions:[row]
});
const valid = doc => assert.deepEqual(orr.validate(doc),{valid:true,errors:[]});
const invalid = doc => assert.equal(orr.validate(doc).valid,false,JSON.stringify(doc));

test("standard draws store the recipe with the session and take their seeds from the race", () => {
  const presets = orr.formatPresets();
  for (const [id,draw] of Object.entries(recipes)) {
    const preset = presets.find(row=>row.id === id);
    assert.deepEqual(preset.session.rules,{draw});
    const row = orr.sessionFromFormat(preset,"round");
    assert.equal(row.seeds,undefined);
    row.seeds = ["b","a"];
    const doc = race(row);
    assert.deepEqual(orr.read(orr.write(doc)),doc);
    assert.deepEqual(orr.sessionFromFormat(preset,"s").rules,{draw});
    const {kind,format,rules,seeds} = row;
    const club = {name:"Club draw",session:{kind,format,rules}};
    assert.deepEqual(orr.sessionFromFormat(club,"s").rules,{draw});
    assert.throws(()=>orr.sessionFromFormat({...club,session:{...club.session,seeds}},"s"),TypeError);
  }
  const label = {id:"s",kind:"race",format:{type:"bracket-double"},template:"double-elimination@1"};
  assert.deepEqual(orr.read(orr.write(race(label))).sessions[0],label);
});

test("seeds are independent of the recipe, distinct and local to the race", () => {
  const row = {id:"s",kind:"heat-round",seeds:["b","a"]};
  valid(race(row));
  valid(race({...row,seeds:["a"]}));
  for (const seeds of [[],["a","a"],["B"],["unknown"],[1],null,{from:"q"}]) invalid(race({...row,seeds}));
  assert.match(orr.validate(race({...row,seeds:["unknown"]})).errors[0],/ORR-003/);
  // The source of the seeds remains ordinary rule metadata.
  valid(race({...row,rules:{seeds:{positions:[1,2]},draw:recipes["single-elimination"]}}));
});

test("draw variants require all and only their own parameters", () => {
  const possible = {size:4,advance:1,lower_size:3,reset:false,cycles:1,rounds:2,stages:[{size:4,advance:2}],
    final_size:2,seeding:"groups",seeds:["a","b"],note:"Source","x-record":true};
  for (const draw of Object.values(recipes)) {
    const asRace = d => race(session(d,draw.type === "relay" ? {format:{legs:3,laps_per_leg:2}} : {}));
    valid(asRace(draw));
    for (const key of Object.keys(draw)) {
      const copy = {...draw};
      delete copy[key];
      invalid(asRace(copy));
    }
    for (const [key,value] of Object.entries(possible)) {
      if (Object.hasOwn(draw,key) || (draw.type === "mains" && key === "lower_size")) continue;
      invalid(asRace({...draw,[key]:value}));
    }
  }
  for (const draw of [null,"heats",[],{},{type:"custom"},{type:"double-elimination",reset:1},
    {...recipes["seeded-heats"],seeding:"random"},{...recipes["multi-stage"],stages:[]},
    {...recipes["multi-stage"],stages:[{size:4,advance:2,extra:true}]}]) invalid(race(session(draw)));
  valid(race(session({...recipes["double-elimination"],reset:false})));
  valid(race(session({...recipes["seeded-heats"],seeding:"groups"})));
});

test("a missing setting reports the selected draw only", () => {
  for (const [draw,key] of [[{},"type"],[{type:"mains",size:4},"advance"],
    [{type:"double-elimination"},"reset"],[{type:"stages",stages:[{size:4,advance:2}]},"final_size"]]) {
    const {valid,errors} = orr.validate(race(session(draw)));
    assert.equal(valid,false);
    assert.equal(errors.length,1);
    assert.ok(errors[0].includes(key),errors[0]);
  }
});

test("four-racer double elimination needs an explicit top-two cut and one grand final", () => {
  const draw = recipes["four-up-double-elimination"];
  valid(race(session(draw)));
  for (const change of [{reset:true},{advance:1},{advance:3},{size:2},{size:8},{size:"4"}]) {
    invalid(race(session({...draw,...change})));
  }
});

test("sizes, counts and the number advancing make progress in each heat", () => {
  const mains = {...recipes["ladder-mains"],lower_size:6};
  valid(race(session(mains)));
  for (const draw of [mains,recipes["single-elimination"],recipes["last-chance"]]) {
    for (const advance of [0,-1,1.1,draw.size,draw.size+1]) invalid(race(session({...draw,advance})));
  }
  for (const lower_size of [1,2,2.5,2**53]) invalid(race(session({...mains,lower_size})));
  const stages = {...recipes["multi-stage"],stages:[{size:6,advance:4},{size:4,advance:2}]};
  valid(race(session(stages)));
  for (const advance of [0,4,5]) invalid(race(session({...stages,stages:[stages.stages[0],{size:4,advance}]})));
  for (const [id,field,min] of [["single-elimination","size",2],["round-robin","cycles",1],
      ["seeded-heats","rounds",1],["seeded-heats","size",2],["multi-stage","final_size",2]]) {
    for (const value of [null,"4",min-1,2.1,2**53]) invalid(race(session({...recipes[id],[field]:value})));
  }
});

test("a session has one explicit draw or repeat or pinned rule, with team distances on the relay", async () => {
  const draw = recipes["single-elimination"];
  const rules = {draw};
  const doc = race(session(draw));
  for (const extra of [{rules},{classes:[{id:"c",rules}]},{brackets:[{id:"b",sessions:["s"],rules}]}])
    invalid({...doc,...extra});
  const rule_ref = await orr.ruleReference(require("../examples/rules/repeated-heats.rules.orr.json"));
  invalid(race(session(draw,{kind:"final",rule_ref})));
  for (const repeat of [{count:3},{profile:"repeated-heats-v1",count:3,rank:["wins"]}]) {
    invalid(race(session(draw,{kind:"main",rules:{draw,repeat}})));
  }
  for (const format of [undefined,{},{legs:2},{laps_per_leg:2},{legs:1,laps_per_leg:2**53},{legs:0,laps_per_leg:3}])
    invalid(race(session(recipes.relay,{format})));
  valid(race(session(recipes.relay,{format:{legs:3,laps_per_leg:3}})));
});

test("current bracket sides and progression reasons are independent of their display labels", () => {
  const row = session(recipes["double-elimination"],{
    side_labels:{elimination:"Second chance"},
    heats:[{id:"first",side:"winners",entries:[]},{id:"next",side:"elimination",entries:[]},
      {id:"decider",side:"final",entries:[]}]
  });
  const doc = race(row);
  doc.brackets = [{id:"b",sessions:["s"],side_labels:{winners:"A",elimination:"B",final:"Grand final"}}];
  doc.progressions = ["to-elimination-bracket","time-qualifier"].map((reason,i)=>({
    participant:doc.participants[i].id,from:{session:"s",heat:"first"},to:{session:"s",heat:"next"},reason
  }));
  doc.rules = {advance:doc.progressions.map(({reason})=>({to:"s",reason}))};
  assert.deepEqual(orr.read(orr.write(doc)),doc);
  for (const target of [row,doc.brackets[0]]) {
    const original = target.side_labels;
    for (const labels of [{},null,[],{winners:2},{elimination:" "},{final:""},{losers:"B"},
      {winners:"A","x-sponsor":"B"},{unrecognized:"A"},{elimination:{label:"B"}}]) {
      target.side_labels = labels;
      invalid(doc);
    }
    target.side_labels = original;
  }
  for (const target of [doc,doc.rules,row.rules,row.rules.draw,row.heats[0]]) {
    target.side_labels = {winners:"Top"};
    invalid(doc);
    delete target.side_labels;
  }
  for (const side of ["losers","Second chance","B"]) {
    row.heats[1].side = side;
    invalid(doc);
  }
  row.heats[1].side = "elimination";
  for (const reason of ["drop-to-losers","fastest-loser","Second chance"]) {
    for (const target of [doc.progressions[0],doc.rules.advance[0]]) {
      target.reason = reason;
      invalid(doc);
      target.reason = "to-elimination-bracket";
    }
  }
  valid(doc);
});
