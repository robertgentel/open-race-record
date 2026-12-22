"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {inspect} = require("open-race-record/data");
const {unzipSync, zipSync} = require("fflate");
const {packCollection, verifyCollection} = require("open-race-record/tools");
const example = require("../examples/valley-recount.interpretation.orr.json");

const bytes = value => new TextEncoder().encode(JSON.stringify(value));

async function collection(doc, id) {
  const files = unzipSync(await packCollection(zipSync({"reading.orr.json":bytes(doc)}), {id:"readings"}));
  const manifest = JSON.parse(new TextDecoder().decode(files["collection.orr.json"]));
  if (id === undefined) delete manifest.files[0].id;
  else manifest.files[0].id = id;
  return zipSync({...files, "collection.orr.json":bytes(manifest)});
}

test("an interpretation is listed by its own ID, its race or neither", async () => {
  const plain = structuredClone(example), named = {...plain, id:"recount-1"};
  delete plain.id;
  assert.deepEqual(inspect(named), inspect(plain));
  assert.equal(inspect({...plain, id:7}).valid, true);
  for (const [doc, id] of [[plain, undefined], [plain, plain.about.race], [named, "recount-1"]])
    await verifyCollection(await collection(doc, id));
  for (const [doc, id] of [[plain, "another-race"], [named, undefined], [named, named.about.race]])
    await assert.rejects(async () => verifyCollection(await collection(doc, id)), /Wrong manifest identity/);
  const season = {...plain, about:{season:"cup/2026"}};
  await verifyCollection(await collection(season));
  await assert.rejects(async () => verifyCollection(await collection(season, "cup/2026")), /Wrong manifest identity/);
});
