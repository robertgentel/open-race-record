"use strict";

const {supports} = require("./version-numbers.js");
const layoutSince = 6;

const {unpack, manifestPath, encode, digest, limit, maxFiles} = require("./zip.js");
const {parse} = require("./records.js");

function need(ok, message) {
  if (!ok) throw Error(message);
}

// Directory and ZIP exports use the same bytes, limits and checksums.
function partWriter(manifest) {
  const files = new Map();
  let size = 0;
  function store(path, value) {
    const data = encode(JSON.stringify(value, null, 2) + "\n");
    size += data.length;
    need(!files.has(path), "Duplicate collection path");
    need(size <= limit && files.size < maxFiles, "Export exceeds collection limits");
    files.set(path, data);
    return data;
  }
  async function add(section, path, value, ids) {
    const data = store(path, value);
    manifest.files.push({path, kind:"part", section, ...ids, sha256:await digest(data)});
  }
  function finish() {
    store(manifestPath, manifest);
    return files;
  }
  return {add, finish};
}

// Layout-specific code approves every path before the caller's loader sees it.
async function openParts(input, layout, indexParts, checkPart) {
  const files = typeof input === "function" ? null : input instanceof Map ? input : unpack(input);
  const load = files ? path => files.get(path) : input;
  let size = 0;
  async function bytes(path) {
    const data = await load(path);
    need(data instanceof Uint8Array, "Missing " + layout + " part: " + path);
    need(size + data.length <= limit, "Expanded data exceeds collection limits");
    const copy = new Uint8Array(data);
    size += copy.length;
    return copy;
  }
  const manifest = parse(await bytes(manifestPath));
  need(supports(manifest?.orr, layoutSince) && manifest.kind === "collection" && manifest.layout === layout &&
    Array.isArray(manifest.files) && manifest.files.length < maxFiles, "Invalid " + layout + " manifest");
  const entries = new Map();
  for (const item of manifest.files) {
    need(item?.kind === "part" && typeof item.sha256 === "string" && /^[a-f0-9]{64}$/.test(item.sha256) &&
      typeof item.path === "string" && !entries.has(item.path), "Invalid or duplicate " + layout + " path");
    entries.set(item.path,item);
  }
  const index = indexParts(manifest, entries);
  if (files) {
    need(files.size === entries.size + 1, "Unlisted " + layout + " files");
    for (const path of entries.keys()) need(files.has(path), "Missing " + layout + " part: " + path);
  }
  const cache = new Map();
  async function verified(path) {
    let data;
    try {
      data = await bytes(path);
      const item = entries.get(path);
      need(await digest(data) === item.sha256, "Changed " + layout + " part: " + path);
      const value = parse(data);
      await checkPart(value, item, manifest, index);
      return value;
    } catch (error) {
      // Allow a later retry against the same manifest after a failed read.
      cache.delete(path);
      if (data) size -= data.length;
      throw error;
    }
  }
  async function part(path) {
    need(entries.has(path), "Unknown " + layout + " part");
    if (!cache.has(path)) cache.set(path, verified(path));
    return structuredClone(await cache.get(path));
  }
  return {manifest, entries, index, part};
}

module.exports = {partWriter, openParts, need, layoutSince};
