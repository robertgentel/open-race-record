"use strict";

// Keep a permanent copy of each format version's schemas in schema/VERSION/,
// which GitHub Pages serves at the address in each schema's $id.
//   node tools/publish-schemas.js            copy the working schemas
//   node tools/publish-schemas.js --release  record their checksums in schema/published.json
//   node tools/publish-schemas.js --check    fail when a copy is stale or a released file changed
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");

const sha256 = data => createHash("sha256").update(data).digest("hex");
const names = folder => fs.existsSync(folder) ?
  fs.readdirSync(folder).filter(name => name.endsWith(".schema.json")).sort() : [];
const hashes = folder => Object.fromEntries(names(folder).map(name => [name, sha256(fs.readFileSync(path.join(folder, name)))]));
const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

function publishSchemas(mode, folder = path.join(__dirname, "../schema"), latest = require("../lib/version-numbers.js").latest) {
  const file = path.join(folder, "published.json");
  const published = JSON.parse(fs.readFileSync(file, "utf8"));
  const copy = path.join(folder, latest);
  const working = hashes(folder);
  const released = Object.hasOwn(published, latest);
  if (mode === "--check") {
    for (const [version, files] of Object.entries(published)) {
      if (!same(files, hashes(path.join(folder, version))))
        throw Error("schema/" + version + "/ was released and has changed. A published schema never changes.");
    }
    if (!same(working, hashes(copy))) throw Error(released ?
      latest + " is released. Add a new format version to change a schema." : "Run node tools/publish-schemas.js");
    return;
  }
  if (mode === "--release") {
    if (!same(working, hashes(copy))) throw Error("Run node tools/publish-schemas.js first");
    if (released && !same(published[latest], working)) throw Error(latest + " is already released with other schemas");
    published[latest] = working;
    fs.writeFileSync(file, JSON.stringify(published, null, 2) + "\n");
    return;
  }
  if (mode !== undefined) throw Error("Unknown option " + mode);
  if (released) {
    if (!same(published[latest], working)) throw Error(latest + " is released. Add a new format version to change a schema.");
    return;
  }
  fs.rmSync(copy, {recursive:true, force:true});
  fs.mkdirSync(copy);
  for (const name of Object.keys(working)) fs.copyFileSync(path.join(folder, name), path.join(copy, name));
}

module.exports = {publishSchemas};
if (require.main === module) publishSchemas(process.argv[2]);
