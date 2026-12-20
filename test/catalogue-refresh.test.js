"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {catalogueSnapshot, fingerprint, refreshCatalogue} = require("open-race-record/data");

const race = {orr:"0.7", event:{id:"race"}, participants:[{id:"p"}]};
const linked = (id, fields) => ({id, record:{path:`${id}.orr.json`}, ...fields});
const catalogue = (...races) => ({orr:"0.7", kind:"catalogue", races});

test("snapshot counts invalid timed laps and copies only race evidence", async () => {
  const evidence = {laps:{coverage:"partial"}};
  const doc = {
    ...race,
    event:{id:"race", name:"Valley Open", date:"2026-04-01"},
    evidence,
    sessions:[{id:"qualifying", kind:"qualifying", evidence:{finish:{coverage:"lost"}}, heats:[
      {id:"h", entries:[{participant:"p", lap_count:3, laps:[5, {lap:2,time:6,valid:false}]}]},
    ]}],
  };
  const result = await catalogueSnapshot(doc);
  assert.deepEqual(result, {event:"race", name:"Valley Open", date:"2026-04-01",
    fingerprint:await fingerprint(doc), participants:1, sessions:1, heats:1, lap_times:2,
    classifications:0, evidence});
  assert.notEqual(result.evidence, doc.evidence);
});

test("snapshots fingerprint wire records and use normalized counts", async () => {
  const compact = {orr:"0.7", id:"race", results:[{name:"Lee", position:1}], evidence:{results:{coverage:"partial"}}};
  const result = await catalogueSnapshot(compact);
  assert.equal(result.fingerprint, await fingerprint(compact));
  assert.equal(result.participants, 1);
  assert.equal(result.classifications, 1);
  assert.equal(result.evidence, undefined);
  for (const orr of ["0.2", "0.3"]) {
    const early = {...race, orr, participants:[{id:"p", name:"Lee"}]};
    assert.equal((await catalogueSnapshot(early)).fingerprint, await fingerprint(early));
  }
});

test("partial and full refresh retain research and bind audits to content and revision", async () => {
  const revision = "a".repeat(64);
  const first = await catalogueSnapshot(race, {revision});
  const audit = {run:"audit", policy:"v1", fingerprint:first.fingerprint, revision, checked:1, unavailable:0, findings:0};
  const input = catalogue(
    linked("a", {source:"Newsletter", evidence:{laps:{coverage:"unknown"}}, snapshot:{...first, audit}}),
    linked("b", {snapshot:first}), {id:"gap", name:"Unknown race"},
  );
  const updated = await refreshCatalogue(input, new Map([["a", {record:race, revision}]]), {partial:true});
  assert.deepEqual(updated, input);
  assert.notEqual(updated, input);

  async function* records() {
    yield ["a", {record:race}];
  }
  const full = await refreshCatalogue(input, records());
  assert.deepEqual(full.races[0], {...input.races[0], snapshot:await catalogueSnapshot(race)});
  assert.deepEqual(full.races[1], linked("b"));
  assert.deepEqual(full.races[2], input.races[2]);
  assert.deepEqual(input.races[0].snapshot.audit, audit);

  const changed = await refreshCatalogue(input, [["a", {record:{...race, note:"New source"}, revision}]]);
  assert.equal(changed.races[0].snapshot.audit, undefined);
});

test("refresh rejects invalid catalogues, race documents and assignments", async () => {
  const entry = ["a", {record:race}];
  await assert.rejects(refreshCatalogue(catalogue(linked("a"), linked("a")), []), /duplicate key/u);
  await assert.rejects(refreshCatalogue(catalogue(linked("b")), [entry]), /Unknown catalogue entry/u);
  await assert.rejects(refreshCatalogue(catalogue({id:"a", name:"Missing"}), [entry]), /no record link/u);
  await assert.rejects(refreshCatalogue(catalogue(linked("a")), [entry, entry]), /more than once/u);
  await assert.rejects(refreshCatalogue(catalogue(linked("a")), [["a", {record:catalogue()}]]), /Expected an ORR race record/u);
  await assert.rejects(catalogueSnapshot(race, {revision:"unverified"}), /verified revision fingerprint/u);
});
