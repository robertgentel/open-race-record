"use strict";

const assert = require("node:assert/strict");
const {mkdtemp, rm, writeFile} = require("node:fs/promises");
const {tmpdir} = require("node:os");
const {join} = require("node:path");
const test = require("node:test");
const {inspect, read, upgrade, validate, write} = require("open-race-record/data");
const {checkFiles} = require("open-race-record/files");

function profile() {
  return {
    orr:"0.6", kind:"profile",
    participant:{id:"aadi", name:"Aadi Sen", callsign:"Switch", country:"IN", team:"River Club", number:0,
      aliases:[{callsign:"Switchback", where:"Club series", url:"https://example.org/early-results"}],
      hometown:"Pune", club:"River Club", type:"racer"},
    photo:"https://example.org/racers/aadi.jpg", bio:"Club and regional racer.",
    links:[{label:"Club profile", url:"http://example.org/members/aadi"}], as_of:"2026-06-02",
    stats:[{label:"Races", value:28}, {label:"Consistency", value:87, unit:"%"}, {label:"Home class", value:"Open"}],
    ratings:[{system:"Regional index", primary:"overall", as_of:"2026-06-02",
      dimensions:[{key:"overall", higher_is_better:true}, {key:"pace", parent:"overall"}],
      values:{overall:{value:1290, rank:1, previous_rank:9, of:8}, pace:{grade:"A"}}, history:[
        {date:"2026-06-01", values:{}},
        {date:"2026-06-02", values:{overall:1260}, event:"Morning round"},
        {date:"2026-06-02", values:{overall:1290}, event:"Afternoon round"}
      ]}],
    results:[
      {id:"morning", date:"2026-06-02", event:"Morning round", position:2, of:8, qualifying:5, qualifying_of:10,
        speed:11.249, speed_position:1, speed_of:9, rank:2, practice:false, status:"finished", points:12,
        rating:1260, change:0, url:"https://example.org/races/morning", note:"Published result"},
      {id:"afternoon", date:"2026-06-02", event:"Afternoon round", status:"dnf", points:0, rating:1290, change:30}
    ],
    standings:[{series:"Summer Sprint", season:2026, position:1, of:8, points:17, rounds:5, wins:2}],
    awards:[{name:"Top qualifier", year:2026, event:"Afternoon round", position:1, note:"Best average"}],
    head_to_head:[{opponent:{id:"river", callsign:"River"}, wins:3, losses:4, ties:0}],
    contexts:[{id:"open-pro", name:"Open Pro", class:"Open", division:"Pro", season:"Summer 2026", series:"Summer Sprint",
      stats:[{label:"Races", value:5}], results:[{date:"2026-06-02", event:"Practice", practice:true}],
      ratings:[{system:"Club index", primary:"points", values:{}, history:[{date:"2026-04-01", values:{points:5}}]},
        {system:"Country index", primary:"rank", values:{rank:{rank:2}}, history:[{date:"2026-04-06", values:{rank:{rank:3}}}]}],
      standings:[], awards:[], head_to_head:[]}]
  };
}

function rejects(doc, pattern) {
  const result = validate(doc);
  assert.equal(result.valid, false);
  assert.match(result.errors.join("\n"), pattern);
  assert.throws(() => write(doc), pattern);
  return result.errors;
}

test("standalone profiles preserve independent contexts, same-day rows and sparse rating history", () => {
  const doc = profile();
  const before = structuredClone(doc);
  assert.deepEqual(inspect(doc), {valid:true, errors:[], warnings:[]});
  assert.deepEqual(read(write(doc)), before);
  assert.deepEqual(upgrade(doc), {...before,orr:"0.15"});
  assert.deepEqual(doc, before);
  const team = {orr:"0.6", kind:"profile", participant:{name:"River Relay", type:"team", members:["Aadi Sen", "River"]}};
  assert.deepEqual(read(write(team)), team);
  rejects({...team, orr:"0.5"}, /\/orr/);
  rejects({orr:"0.6", kind:"profile"}, /participant/);
  rejects({...team, participant:{id:"unlabelled"}}, /name|callsign/);
});

test("profile identities accept public labels and reject private fields on the racer, team members and opponents", () => {
  for (const key of ["contact", "email", "birth_date", "age", "licence", "transponder", "ids", "ref", "registration"]) {
    const doc = profile();
    doc.participant[key] = "private value";
    rejects(doc, new RegExp("/participant .*" + key));
  }
  const doc = profile();
  doc.participant.aliases[0].email = "private@example.org";
  rejects(doc, /\/participant\/aliases\/0 unknown field email/);
  delete doc.participant.aliases[0].email;
  doc.participant.members = [{name:"Alice"}];
  rejects(doc, /\/participant\/members\/0/);
  delete doc.participant.members;
  doc.head_to_head[0].opponent.transponder = "secret";
  rejects(doc, /\/head_to_head\/0\/opponent unknown field transponder/);
});

test("profile links are absolute and usable, and photos require HTTPS", () => {
  const doc = profile();
  for (const url of ["http://example.org/photo.jpg", "data:image/png;base64,Zg==", "/portrait.jpg", "//example.org/photo.jpg"]) {
    doc.photo = url;
    rejects(doc, /\/photo/);
  }
  doc.photo = "HTTPS://example.org/photo.jpg";
  assert.equal(validate(doc).valid, true);
  for (const url of ["javascript:void(0)", "mailto:a@example.org", "https:///", "https://user:secret@example.org", "https://example.org:99999/?token=secret"]) {
    doc.links[0].url = url;
    assert.doesNotMatch(rejects(doc, /\/links\/0\/url/).join("\n"), /secret/);
  }
  doc.links[0].url = "https://example.org/path?pilot=river@club";
  assert.equal(validate(doc).valid, true);
  for (const [section, row] of [["results", doc.results[0]], ["standings", doc.standings[0]],
    ["awards", doc.awards[0]], ["head_to_head", doc.head_to_head[0]]]) {
    const previous = row.url;
    row.url = "file:///private/report";
    rejects(doc, new RegExp("/" + section + "/0/url"));
    if (previous === undefined) delete row.url;
    else row.url = previous;
  }
  doc.ratings[0].dimensions[0].url = "ftp://example.org/ratings";
  rejects(doc, /\/ratings\/0\/dimensions\/0\/url/);
  delete doc.ratings[0].dimensions[0].url;
  doc.head_to_head[0].opponent.aliases = [{callsign:"River", url:"https://.:70000/"}];
  rejects(doc, /ORR-087.*\/opponent\/aliases\/0\/url/);
});

test("profile rating dimensions are checked independently in every history and context", () => {
  const mutations = [
    [d => { d.contexts[0].id = "open pro"; }, /\/contexts\/0\/id/],
    [d => { d.contexts.push(d.contexts[0]); }, /ORR-001.*profile context/],
    [d => { d.ratings[0].dimensions.push(d.ratings[0].dimensions[0]); }, /ORR-001.*dimension/],
    [d => { d.ratings[0].dimensions[1].parent = "missing"; }, /ORR-042/],
    [d => { d.ratings[0].primary = "missing"; }, /ORR-043/],
    [d => { d.ratings[0].values.other = 1; }, /ORR-045.*\/ratings\/0\/values/],
    [d => { d.ratings[0].history[0].values.other = 1; }, /ORR-045.*\/history\/0\/values/],
    [d => { d.ratings[0].history[2].values.overall = {rank:9, of:8}; }, /ORR-046.*\/history\/2\/values/],
    [d => { d.contexts[0].ratings[1].history[0].date = "2026-02-29"; }, /\/contexts\/0\/ratings\/1\/history\/0\/date/]
  ];
  for (const [alter, error] of mutations) {
    const doc = profile();
    alter(doc);
    rejects(doc, error);
  }
});

test("profile outcome fields preserve their distinct places, field sizes and signed scores", () => {
  const doc = profile();
  for (const [metric, size] of [["position", "of"], ["qualifying", "qualifying_of"], ["speed_position", "speed_of"]]) {
    const invalid = profile();
    invalid.results[0][metric] = invalid.results[0][size] + 1;
    rejects(invalid, new RegExp("ORR-046.*" + metric));
  }
  doc.results[0].speed = -1;
  rejects(doc, /\/results\/0\/speed/);
  doc.results[0].speed = 12;
  doc.results[0].practice = "yes";
  rejects(doc, /\/results\/0\/practice/);
  doc.results[0].practice = true;
  doc.results[0].points = -3;
  doc.results[0].change = -5;
  assert.equal(validate(doc).valid, true);
  doc.head_to_head[0].ties = -1;
  rejects(doc, /\/head_to_head\/0\/ties/);
});

test("file inspection recognizes a standalone profile and enforces the profile suffix", async t => {
  const dir = await mkdtemp(join(tmpdir(), "orr-profile-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const path = join(dir, "switch.profile.orr.json");
  await writeFile(path, write(profile()), "utf8");
  const [valid] = await checkFiles([path]);
  assert.deepEqual(valid, {path, kind:"profile", valid:true, errors:[], warnings:[]});
  await writeFile(path, write({orr:"0.6", event:{id:"race"}, participants:[]}), "utf8");
  const [wrongKind] = await checkFiles([path]);
  assert.equal(wrongKind.valid, false);
  assert.match(wrongKind.errors.join("\n"), /Expected a profile file/);
});
