"use strict";

const {latest, supports} = require("./version-numbers.js");

const {pack, encode, digest, maxFiles} = require("./zip.js");
const {read, write} = require("./records.js");
const {partWriter, openParts, need, layoutSince} = require("./parts.js");

const headerPath = "registry.orr.json";
const optional = ["merges", "splits", "ratings"];
const racerPath = /^racers\/[0-9a-f]{64}\.orr\.json$/;
const bucketPath = /^racers\/[0-9a-f]{2}\.orr\.json$/;
const validId = id => typeof id === "string" && /^[a-z0-9_-]+:.+/.test(id);

// Hash the ID alone. A correction to any other field leaves the address stable.
// JSON string encoding preserves even escaped control characters in opaque IDs.
async function pathFor(id, partition) {
  need(validId(id), "Expected a scoped racer ID");
  const hash = await digest(encode(JSON.stringify(id)));
  return "racers/" + (partition === "bucket" ? hash.slice(0,2) : hash) + ".orr.json";
}

// Bound concurrent Web Crypto operations on large registries.
async function visitPaths(rows, partition, visit) {
  for (let start = 0; start < rows.length; start += 64) {
    const batch = rows.slice(start, start + 64);
    const paths = await Promise.all(batch.map(row => pathFor(row?.id, partition)));
    batch.forEach((row, i) => visit(row, paths[i]));
  }
}

async function splitRegistry(input, {partition} = {}) {
  const record = read(write(input));
  need(supports(record.orr, layoutSince) && record.kind === "racers", "Expected a 0.6 through " + latest + " racer registry");
  const {racers, ...header} = record;
  if (partition === undefined) partition = racers.length > 256 ? "bucket" : "racer";
  need(partition === "racer" || partition === "bucket", "Unknown registry partition");
  const manifest = {orr:record.orr, kind:"collection", layout:"registry", partition, files:[]};
  if (record.id !== undefined) manifest.id = record.id;
  const {add, finish} = partWriter(manifest);
  header.racer_ids = racers.map(racer => racer.id);
  header.sections = optional.filter(key => Object.hasOwn(record,key));
  for (const key of header.sections) delete header[key];
  need(partition !== "racer" || racers.length + header.sections.length + 2 <= maxFiles,
    "Registry exceeds collection limits. Use the bucket partition.");
  await add("registry", headerPath, header);
  const groups = new Map();
  await visitPaths(racers, partition, (row, path) => {
    if (!groups.has(path)) groups.set(path, []);
    groups.get(path).push(row);
  });
  for (const path of [...groups.keys()].sort()) {
    const rows = groups.get(path);
    need(partition === "bucket" || rows.length === 1, "Racer address collision");
    // Keep the original sequence only in the header, so reordering is cheap.
    rows.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    await add("racers", path, partition === "bucket" ? rows : rows[0]);
  }
  for (const key of header.sections) await add(key, key + ".orr.json", record[key]);
  return finish();
}

function indexParts(manifest, entries) {
  need(manifest.partition === "racer" || manifest.partition === "bucket", "Unknown registry partition");
  need(manifest.id === undefined || (typeof manifest.id === "string" && manifest.id.trim()), "Invalid registry ID");
  const pattern = manifest.partition === "bucket" ? bucketPath : racerPath;
  for (const {path,section} of manifest.files) {
    if (section === "racers") need(pattern.test(path), "Invalid registry racer path");
    else need((section === "registry" || optional.includes(section)) && path === section + ".orr.json",
      "Invalid registry section or path");
  }
  need(entries.has(headerPath), "Missing registry header");
  return optional.filter(key => entries.has(key + ".orr.json"));
}

async function checkPart(value, {section,path}, manifest, sections) {
  if (section === "registry") {
    need(value?.kind === "racers" && value.orr === manifest.orr && value.id === manifest.id &&
      !["racers", ...optional].some(key => Object.hasOwn(value,key)) &&
      Array.isArray(value.racer_ids) && value.racer_ids.every(validId) &&
      new Set(value.racer_ids).size === value.racer_ids.length &&
      Array.isArray(value.sections) && value.sections.length === sections.length &&
      sections.every(key => value.sections.includes(key)), "Invalid registry header");
  } else if (section === "racers") {
    const rows = manifest.partition === "bucket" ? value : [value];
    need(Array.isArray(rows) && rows.length > 0, "Expected a nonempty racer bucket");
    let previous;
    await visitPaths(rows, manifest.partition, ({id}, expected) => {
      need(expected === path && (previous === undefined || previous < id),
        "Misplaced, duplicate or unsorted racer in " + path);
      previous = id;
    });
    read(JSON.stringify({orr:manifest.orr, kind:"racers", racers:rows}));
  } else need(Array.isArray(value), "Expected an array in " + path);
}

async function openRegistry(input) {
  const {manifest, entries, part} = await openParts(input, "registry", indexParts, checkPart);
  const rowsOf = value => manifest.partition === "racer" ? [value] : value;
  // An exact lookup deliberately does not follow redirects or load the header.
  async function racer(id) {
    const path = await pathFor(id, manifest.partition);
    need(entries.has(path), "Unknown racer");
    const row = rowsOf(await part(path)).find(row => row.id === id);
    need(row, "Unknown racer");
    return row;
  }
  async function assemble() {
    const {racer_ids, sections, ...record} = await part(headerPath);
    const byId = new Map();
    const paths = manifest.files.filter(item => item.section === "racers").map(item => item.path);
    // Keep remote loaders busy without starting one request per racer at once.
    for (let i = 0; i < paths.length; i += 8) {
      const batch = await Promise.all(paths.slice(i, i + 8).map(part));
      for (const value of batch) for (const row of rowsOf(value)) byId.set(row.id, row);
    }
    need(byId.size === racer_ids.length && racer_ids.every(id => byId.has(id)),
      "Racers do not match the registry header");
    record.racers = racer_ids.map(id => byId.get(id));
    for (const section of sections) record[section] = await part(section + ".orr.json");
    // Only the whole record can check participant links, redirects and ratings.
    return read(JSON.stringify(record));
  }
  return {manifest:structuredClone(manifest), part, racer, assemble};
}

async function writeRegistry(input, options) {
  return pack(Object.fromEntries(await splitRegistry(input, options)));
}

module.exports = {splitRegistry, openRegistry, writeRegistry};
