"use strict";

const {Unzip, UnzipInflate, zipSync} = require("fflate");
const {read, write} = require("./records.js");
const manifestPath = "collection.orr.json";
const limit = 64 * 1024 * 1024;
const maxFiles = 4096;
const encode = text => new TextEncoder().encode(text);

async function digest(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}

function identity(doc, kind) {
  if ((doc.kind ?? "race") !== kind) throw Error("Expected " + kind);
  if (kind === "race") return doc.event.id;
  if (kind === "season") return doc.series.id + "/" + doc.season.id;
  throw Error("Season bundles accept only races and a season");
}

async function writeSeason({season, races}, {collectionId} = {}) {
  if (!Array.isArray(races) || races.length + 2 > maxFiles) throw Error("Invalid race list");
  const files = {};
  const manifest = {orr:"0.4", kind:"collection", id:undefined, name:undefined, files:[]};
  let size = 0;
  async function add(path, kind, input) {
    const text = write(input);
    const id = identity(JSON.parse(text), kind);
    const data = encode(text);
    size += data.length;
    if (size > limit) throw Error("Season too large");
    files[path] = data;
    manifest.files.push({path, kind, id, sha256:await digest(data)});
  }
  await add("season.orr.json", "season", season);
  manifest.id = collectionId ?? manifest.files[0].id;
  manifest.name = season.season.name || season.series.name || manifest.id;
  for (const [i, race] of races.entries()) await add("races/" + (i+1) + ".orr.json", "race", race);
  files[manifestPath] = encode(JSON.stringify(manifest, null, 2) + "\n");
  if (size + files[manifestPath].length > limit) throw Error("Season too large");
  const result = zipSync(files, {mtime:new Date(2000, 0, 1)});
  if (result.length > limit) throw Error("Season too large");
  return result;
}

// Count actual output as it arrives, independent of sizes in ZIP headers.
function unpack(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length > limit) throw Error("ZIP too large");
  const files = new Map();
  let size = 0;
  const unzip = new Unzip(file => {
    const path = file.name;
    if (files.size >= maxFiles || files.has(path) || /[\\:\0]/.test(path) ||
        path.split("/").some(part => !part || part === "." || part === "..")) {
      throw Error("Invalid or duplicate ZIP path");
    }
    files.set(path, null);
    const chunks = [];
    let length = 0;
    file.ondata = (error, chunk, final) => {
      if (error) throw error;
      size += chunk.length;
      if (size > limit) throw Error("Expanded ZIP too large");
      chunks.push(chunk);
      length += chunk.length;
      if (final) {
        const data = new Uint8Array(length);
        let offset = 0;
        for (const part of chunks) {
          data.set(part, offset);
          offset += part.length;
        }
        files.set(path, data);
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  for (let i = 0; i < bytes.length; i += 8192) {
    unzip.push(bytes.subarray(i, i + 8192), i + 8192 >= bytes.length);
  }
  return files;
}

async function readSeason(input) {
  const files = unpack(input);
  const raw = files.get(manifestPath);
  if (!raw) throw Error("Missing collection manifest");
  files.delete(manifestPath);
  const manifest = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(raw));
  if (manifest.orr !== "0.4" || manifest.kind !== "collection" || !Array.isArray(manifest.files)) {
    throw Error("Invalid collection manifest");
  }
  let season;
  const races = [];
  for (const {path, kind, id, sha256} of manifest.files) {
    const bytes = files.get(path);
    if (!bytes || await digest(bytes) !== sha256) throw Error("Missing or changed file: " + path);
    files.delete(path);
    const doc = read(bytes);
    if (identity(doc, kind) !== id) throw Error("Wrong manifest ID: " + path);
    if (kind === "race") races.push(doc);
    else if (season) throw Error("Multiple seasons");
    else season = doc;
  }
  if (!season || files.size) throw Error("Missing season or unlisted files");
  return {season, races, manifest};
}

module.exports = {readSeason, writeSeason};
