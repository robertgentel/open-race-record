"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const orr = require("open-race-record");

const original = {
  orr:"0.10",
  event:{id:"harbor-open-2025",name:"Harbor Open",date:"2025-06-14",organizer:"Harbor Club",
    ids:{timing:"meet-82"},sources:[{file:"published-results.html",title:"Published results"}]},
  participants:[{id:"pilot-1",name:"A. Pilot",ref:"racer-db:person-17"}],
  classifications:[{id:"official",kind:"finish",published:true,source:"published-results.html",
    entries:[{participant:"pilot-1",position:1,as_published:{Place:"1st"}}]}],
  extensions:{"x-engine":{"about":"Engine-owned archive data","version":"2"}},
  "x-engine":{"historical":{"calculation":"calc-2025-06-14","sourceRevision":"r1"},
    relationships:[{type:"series-round",id:"series-9/round-2"}]}
};

test("generic edit round trip preserves extensions, citations and stable relationships", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orr-editor-"));
  try {
    const first = path.join(dir, "old-name.orr.json");
    const movedDir = path.join(dir, "archive", "2025");
    const moved = path.join(movedDir, "harbor-open-final.orr.json");
    await fs.mkdir(movedDir, {recursive:true});
    await fs.writeFile(first, orr.write(original));
    const opened = orr.read(await fs.readFile(first));
    opened.event.name = "Harbor Spring Open";
    await fs.writeFile(first, orr.write(opened));
    await fs.rename(first, moved);

    const reimported = orr.read(await fs.readFile(moved));
    assert.equal(reimported.event.name, "Harbor Spring Open");
    assert.deepEqual(reimported["x-engine"], original["x-engine"]);
    assert.deepEqual(reimported.extensions, original.extensions);
    assert.deepEqual(reimported.event.ids, original.event.ids);
    assert.deepEqual(reimported.event.sources, original.event.sources);
    assert.deepEqual(reimported.classifications, original.classifications);
  } finally {
    await fs.rm(dir, {recursive:true, force:true});
  }
});

test("corrections reimport as a linked revision and absent optional references remain absent", () => {
  const corrected = structuredClone(original);
  corrected.classifications.push({id:"official-corrected",kind:"finish",published:true,
    supersedes:"official",note:"Organizer corrected the transcription on 2025-06-16",
    source:"correction-notice.html",entries:[{participant:"pilot-1",position:2}]});
  const imported = orr.read(orr.write(corrected));
  assert.equal(imported.classifications[1].supersedes, "official");
  assert.equal(imported.classifications[1].entries[0].position, 2);
  assert.equal(imported.event.venue, undefined);
  assert.equal(imported.event.country, undefined);
  assert.deepEqual(imported["x-engine"], original["x-engine"]);
});

test("duplicate local participant identities are reported instead of silently reimported", () => {
  const duplicate = structuredClone(original);
  duplicate.participants.push({id:"pilot-1",name:"Different person"});
  const result = orr.validate(duplicate);
  assert.equal(result.valid, false);
  assert.match(result.errors.join("\n"), /duplicate|Duplicate|participant/i);
});
