"use strict";

const {atRevision} = require("./history.js");
const {read, write} = require("./records.js");
const {pack,unpack,manifestPath,digest,limit,maxFiles,encode} = require("./zip.js");

function identity(doc, kind) {
  if ((doc.kind ?? "race") !== kind) throw Error("Expected " + kind);
  if (kind === "race") return doc.event.id;
  if (kind === "season") return doc.series.id + "/" + doc.season.id;
  throw Error("Season bundles accept only races and a season");
}

// The sidecar points to its existing record by manifest path. Reordering
// rounds or reusing an event ID across different seasons needs no file copy.
async function writeSeason({season, races, histories=[]}, {collectionId} = {}) {
  if (!Array.isArray(races) || !Array.isArray(histories) || races.length + histories.length + 2 > maxFiles) throw Error("Invalid race list");
  const files = {};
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
    const record = JSON.parse(text);
    const id = identity(record, kind);
    const data = encode(text);
    size += data.length;
    if (size > limit) throw Error("Season too large");
    files[path] = data;
    manifest.files.push({path, kind, id, sha256:await digest(data)});
    const key=JSON.stringify([kind,id]);
    const item=pending.get(key);
    if (item) {
      pending.delete(key);
      const {history,head}=structuredClone(item);
      await atRevision({record,history,head});
      const side=path.replace(/\.orr\.json$/, ".history.orr.json");
      const bytes=encode(JSON.stringify(history));
      size+=bytes.length;
      files[side]=bytes;
      manifest.files.push({path:side,kind:"history",id,for:path,head,sha256:await digest(bytes)});
    }
  }
  await add("season.orr.json", "season", season);
  manifest.id = collectionId ?? manifest.files[0].id;
  manifest.name = season.season.name || season.series.name || manifest.id;
  for (const [i, race] of races.entries()) await add("races/" + (i+1) + ".orr.json", "race", race);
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
  if (manifest.orr !== "0.4" || manifest.kind !== "collection" || !Array.isArray(manifest.files)) {
    throw Error("Invalid collection manifest");
  }
  let season;
  const races = [], histories = [], sides = [], records = new Map();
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
    records.set(path,{record:doc,kind,id});
    if (identity(doc, kind) !== id) throw Error("Wrong manifest ID: " + path);
    if (kind === "race") races.push(doc);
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
  return {season,races,manifest,...(histories.length && {histories})};
}

module.exports = {readSeason, writeSeason};
