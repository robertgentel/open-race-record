"use strict";

const {hasRules} = require("./rule-checks.js");
const {resolveRules} = require("./rules.js");
const {atRevision} = require("./history.js");
const {read, write} = require("./records.js");
const {pack,unpack,manifestPath,digest,limit,maxFiles,encode} = require("./zip.js");

function identity(doc, kind) {
  if ((doc.kind ?? "race") !== kind) throw Error("Expected " + kind);
  if (kind === "race") return doc.event.id;
  if (kind === "season") return (doc.calendar ?? doc.series).id + "/" + doc.season.id;
  if (kind === "rules") return doc.id;
  throw Error("Expected a season, race or rules file");
}

function trackRace(ids, id) {
  if (ids.has(id)) throw Error("Repeated race ID in season: " + id);
  ids.add(id);
}

// The sidecar points to its existing record by manifest path. Reordering
// rounds or reusing an event ID across different seasons needs no file copy.
async function writeSeason({season, races, histories=[], rules=[]}, {collectionId} = {}) {
  if (!Array.isArray(races) || !Array.isArray(histories) || !Array.isArray(rules) || races.length + histories.length + rules.length + 2 > maxFiles) throw Error("Invalid race list");
  const files = {};
  const documents=[], editions=[];
  const raceIds = new Set();
  const manifest = {orr:"0.4", kind:"collection", id:undefined, name:undefined, files:[]};
  const pending=new Map();
  for (const item of histories) {
    const key=JSON.stringify([item.kind,item.id]);
    if (pending.has(key)) throw Error("Duplicate history target");
    pending.set(key,item);
  }
  let size = 0;
  async function add(path, kind, input) {
    const text = write(input);
    const record = read(text);
    if (input.results && !input.id) throw Error("Supply a compact race ID for season membership");
    if (record.orr > manifest.orr) manifest.orr = record.orr;
    const id = identity(record, kind);
    if (kind === "race") trackRace(raceIds, id);
    const data = encode(text);
    size += data.length;
    if (size > limit) throw Error("Season too large");
    files[path] = data;
    const entry={path, kind, id, sha256:await digest(data)};
    manifest.files.push(entry);
    if (kind === "rules") {
      entry.version=record.version;
      editions.push(record);
      return;
    }
    if (hasRules(record)) documents.push(record);
    const key=JSON.stringify([kind,id]);
    const item=pending.get(key);
    if (item) {
      pending.delete(key);
      const {history,head}=structuredClone(item);
      await atRevision({record,history,head});
      const side=path.replace(/\.orr\.json$/, ".history.orr.json");
      const bytes=encode(JSON.stringify(history, null, 2) + "\n");
      size+=bytes.length;
      files[side]=bytes;
      manifest.files.push({path:side,kind:"history",id,for:path,head,sha256:await digest(bytes)});
    }
  }
  await add("season.orr.json", "season", season);
  manifest.id = collectionId ?? manifest.files[0].id;
  manifest.name = season.season.name || (season.calendar ?? season.series).name || manifest.id;
  for (const [i, race] of races.entries()) await add("races/" + (i+1) + ".orr.json", "race", race);
  for (const [i,rule] of rules.entries()) await add("rules/" + (i+1) + ".rules.orr.json", "rules", rule);
  await resolveRules(documents,editions);
  if (pending.size) throw Error("Missing history target");
  files[manifestPath] = encode(JSON.stringify(manifest, null, 2) + "\n");
  if (size + files[manifestPath].length > limit) throw Error("Season too large");
  return pack(files);
}

async function readSeason(input) {
  const files = unpack(input);
  const raw = files.get(manifestPath);
  if (!raw) throw Error("Missing collection manifest");
  files.delete(manifestPath);
  const manifest = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(raw));
  if (!["0.4","0.5","0.6"].includes(manifest.orr) || manifest.kind !== "collection" || !Array.isArray(manifest.files)) {
    throw Error("Invalid collection manifest");
  }
  let season;
  const raceIds = new Set();
  const races = [], rules = [], histories = [], sides = [], records = new Map();
  for (const item of manifest.files) {
    const {path, kind, id, sha256} = item;
    const bytes = files.get(path);
    if (!bytes || await digest(bytes) !== sha256) throw Error("Missing or changed file: " + path);
    files.delete(path);
    if (kind==="history") {
      sides.push({item,history:JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))});
      continue;
    }
    const doc = read(bytes);
    if (identity(doc, kind) !== id) throw Error("Wrong manifest ID: " + path);
    if (kind === "rules") {
      if (item.version !== doc.version) throw Error("Wrong manifest rule version: "+path);
      rules.push(doc);
      continue;
    }
    records.set(path,{record:doc,kind,id});
    if (kind === "race") {
      trackRace(raceIds, id);
      races.push(doc);
    }
    else if (season) throw Error("Multiple seasons");
    else season = doc;
  }
  if (!season || files.size) throw Error("Missing season or unlisted files");
  for (const {item,history} of sides) {
    const target=records.get(item.for);
    if (!target || target.id!==item.id) throw Error("Invalid history target");
    records.delete(item.for);
    const {record,kind,id}=target;
    const head=item.head;
    await atRevision({record,history,head});
    histories.push({kind,id,history,head});
  }
  await resolveRules([season,...races].filter(hasRules),rules);
  return {season,races,manifest,...(rules.length && {rules}),...(histories.length && {histories})};
}

module.exports = {readSeason, writeSeason};
