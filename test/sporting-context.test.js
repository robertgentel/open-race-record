"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {eventRaces, read, validate, write} = require("open-race-record");
const harbor = require("../examples/harbor.season.orr.json");

function fullRace() {
  return {
    orr:"0.10",
    event:{
      id:"headland", name:"Headland Open", date:"2027-05-15", country:"PT",
      organizer:"Headland Racing Club", organizers:["club"],
      venue:"Headland Field", venue_ref:"example-venues:headland",
      designations:[
        {label:"National championship", by:"club", authority:"organizer"},
        {label:"Major", by:"review", authority:"third-party", date:"2027-05-16", source:"Headland Open recap"}
      ]
    },
    organizations:[
      {id:"club", name:"Headland Racing Club", kind:"club", ref:"example-clubs:headland", country:"ES"},
      {id:"review", name:"Track Review"}
    ],
    participants:[{id:"finch", callsign:"Finch", country:"ESP", representing_country:"FR"}],
    courses:[{id:"short", name:"Short Circuit", track_ref:"example-circuits:headland", layout_ref:"example-circuits:headland-short"}],
    classifications:[{id:"result", kind:"finish", published:true, entries:[{participant:"finch", position:1}]}]
  };
}

function rejects(doc, pattern) {
  const result = validate(doc);
  assert.equal(result.valid, false);
  assert.match(result.errors.join("\n"), pattern);
}

test("sporting context travels with the race through event grouping and an ordinary edit", () => {
  const race = fullRace();
  const event = {
    orr:"0.10", kind:"event", id:"program", name:"Headland Festival",
    members:[{kind:"race", id:"headland", name:"Saturday sprint"}],
    organizers:["festival"], organizations:[{id:"festival", name:"Festival Club"}],
    designations:[{label:"Invitational", by:"festival", authority:"organizer"}],
    layout_ref:"example-circuits:temporary"
  };
  const before = structuredClone(race);
  const [saved] = eventRaces("program", [read(write(event)), read(write(race))]);
  assert.deepEqual(saved, before);
  saved.event.name = "Headland Sprint";
  assert.deepEqual(read(write(saved)), {...before, event:{...before.event, name:"Headland Sprint"}});
  assert.deepEqual(race, before);
});

test("organizers and designations require explicit, local attribution", () => {
  const cases = [
    [site => { site.organizers = ["missing"]; }, /ORR-104.*unknown organizer missing/],
    [site => { site.organizers.push("club"); }, /organizers.*duplicate/],
    [site => { site.designations[0].by = "missing"; }, /ORR-104.*unknown organization missing/],
    [site => { site.designations[0].by = "review"; }, /ORR-104.*organizer role/],
    [site => { site.designations[1].by = "club"; }, /ORR-104.*organizer role/],
    [site => { delete site.organizers; }, /ORR-104.*organizer role/],
    [site => { site.designations[0].label = " "; }, /designations\/0\/label/],
    [site => { delete site.designations[0].authority; }, /required property 'authority'/]
  ];
  for (const [edit, message] of cases) {
    const race = fullRace();
    edit(race.event);
    rejects(race, message);
    rejects({
      ...race.event, orr:"0.10", kind:"event", organizations:race.organizations
    }, message);
  }
});

test("location references can stand independently and require a namespace", () => {
  const race = fullRace();
  delete race.event.venue_ref;
  delete race.courses[0].track_ref;
  assert.equal(validate(race).valid, true);
  race.courses[0].layout_ref = "unqualified";
  rejects(race, /courses\/0\/layout_ref/);
});

test("sporting context requires ORR 0.10 on full races and shared participants", () => {
  const race = fullRace(), {event, courses, participants} = race;
  for (const context of [
    {...race, orr:"0.9"},
    {orr:"0.9", event:{id:event.id}, participants},
    {orr:"0.9", event:{id:event.id}, participants:[], courses}
  ]) rejects(context, /ORR-079.*requires ORR 0.10/);
  const board = {
    orr:"0.10", kind:"leaderboard", name:"Headland results", participants,
    standings:[{published:true, entries:[{participant:"finch", position:1}]}]
  };
  const season = structuredClone(harbor);
  season.orr = "0.10";
  season.participants[0].representing_country = "FR";
  for (const doc of [board, season]) {
    assert.deepEqual(read(write(doc)), doc);
    rejects({...doc, orr:"0.9"}, /ORR-079.*representing_country requires ORR 0.10/);
  }
  board.participants[0].representing_country = "FRA";
  rejects(board, /representing_country/);
});
