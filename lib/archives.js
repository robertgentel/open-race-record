"use strict";

const {minor, supports} = require("./version-numbers.js");

const {collectRules,resolveTargets} = require("./rules.js");
const {activeEvents,checkMissing} = require("./season-checks.js");
const {checkDivisionSources} = require("./divisions.js");
const {fingerprint} = require("./fingerprint.js");
const {verifyHistory} = require("./legacy-history.js");
const {raceIdentityChecks, raceClassNames} = require("./race-identity.js");
const {reporter} = require("./checks.js");
const {parse, normalizeMember, write} = require("./records.js");
const {pack,unpack,manifestPath,digest,limit,maxFiles,encode} = require("./zip.js");

function member(input) {
  return normalizeMember(parse(input));
}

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

// A season can preserve a known gap. Only the events explicitly recorded
// as missing may be absent. Check every shared revision in a single walk.
function dependencies() {
  const events=new Set(), targets=[];
  function collect(record) {
    collectRules(targets,record);
    if (record.kind==="season") activeEvents(record,events);
  }
  async function check(ids,missing,rules) {
    await resolveTargets(targets,rules);
    checkMissing(missing,events,ids,true);
  }
  return {collect,check};
}

// The sidecar points to its existing record by manifest path. Reordering
// rounds or reusing an event ID across different seasons needs no file copy.
async function writeSeason(input, {collectionId} = {}) {
  for (const key of Object.keys(input)) {
    if (!["season","races","histories","rules","manifest","missingRaces","warnings"].includes(key))
      throw Error("Unsupported season collection member: "+key);
  }
  // Hash the same snapshot we validate, even when the caller edits a later
  // race while this archive is being written.
  const {season,races,histories=[],rules=[],missingRaces:missing=[],manifest:prior={}}=structuredClone(input);
  if (!prior || typeof prior!=="object" || Array.isArray(prior)) throw Error("Invalid collection metadata");
  if (!Array.isArray(races) || !Array.isArray(histories) || !Array.isArray(rules) || races.length + histories.length + rules.length + 2 > maxFiles) throw Error("Invalid race list");
  const files = {};
  const links=dependencies(), editions=[];
  const raceIds = new Set();
  const events = [];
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
    const record = member(text);
    if (minor(record.orr) > minor(manifest.orr)) manifest.orr = record.orr;
    const id = identity(record, kind);
    if (kind === "race") {
      trackRace(raceIds, id);
      events.push(input.results ? record : input);
    }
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
    const key=JSON.stringify([kind,id]);
    const item=pending.get(key);
    if (item) {
      pending.delete(key);
      const {history,head}=item;
      await verifyHistory({record,history,head},head,links.collect);
      const side=path.replace(/\.orr\.json$/, ".history.orr.json");
      const bytes=encode(JSON.stringify(history, null, 2) + "\n");
      size+=bytes.length;
      files[side]=bytes;
      manifest.files.push({path:side,kind:"history",id,for:path,head,sha256:await digest(bytes)});
    } else links.collect(record);
  }
  await add("season.orr.json", "season", season);
  manifest.id = collectionId ?? prior.id ?? manifest.files[0].id;
  if (typeof manifest.id!=="string" || !manifest.id.trim()) throw Error("Invalid collection ID");
  manifest.name = prior.name ?? (season.season.name || (season.calendar ?? season.series).name || manifest.id);
  // Preserve the descriptive metadata on a read/edit/write cycle. Membership,
  // file hashes, dependencies and the version are always derived afresh.
  for (const key of ["by","date","licence","url","note"]) {
    if (Object.hasOwn(prior,key)) manifest[key]=prior[key];
  }
  for (const [i, race] of races.entries()) await add("races/" + (i+1) + ".orr.json", "race", race);
  for (const [i,rule] of rules.entries()) await add("rules/" + (i+1) + ".rules.orr.json", "rules", rule);
  if (pending.size) throw Error("Missing history target");
  await links.check(raceIds,missing,editions);
  checkDivisionSources(season,events);
  if (missing.length) {
    if (minor(manifest.orr) < 6) manifest.orr="0.6";
    manifest.missing_races=missing;
  }
  files[manifestPath] = encode(JSON.stringify(manifest, null, 2) + "\n");
  if (size + files[manifestPath].length > limit) throw Error("Season too large");
  return pack(files);
}

async function readSeason(input) {
  const files = unpack(input);
  const raw = files.get(manifestPath);
  if (!raw) throw Error("Missing collection manifest");
  files.delete(manifestPath);
  const manifest = parse(raw);
  if (!supports(manifest?.orr) || manifest.kind !== "collection" ||
      typeof manifest.id!=="string" || !manifest.id.trim() || !Array.isArray(manifest.files) ||
      manifest.layout!==undefined || (manifest.missing_races!==undefined && minor(manifest.orr) < 6)) {
    throw Error("Invalid collection manifest");
  }
  const links=dependencies();
  let season;
  const raceIds = new Set();
  const warnings = [], report = reporter([], warnings);
  const track = raceIdentityChecks();
  const races = [], rules = [], histories = [], sides = [], records = new Map();
  for (const item of manifest.files) {
    if (!item || typeof item.path!=="string") throw Error("Invalid collection member");
    const {path, kind, id, sha256} = item;
    const bytes = files.get(path);
    if (!bytes || await digest(bytes) !== sha256) throw Error("Missing or changed file: " + path);
    files.delete(path);
    if (kind==="history") {
      sides.push({item,history:parse(bytes)});
      continue;
    }
    const wire = parse(bytes);
    const doc = normalizeMember(wire);
    if (minor(doc.orr) > minor(manifest.orr)) throw Error("Collection version predates a member");
    if (identity(doc, kind) !== id) throw Error("Wrong manifest ID: " + path);
    if (kind === "rules") {
      if (item.version !== doc.version) throw Error("Wrong manifest rule version: "+path);
      rules.push(doc);
      continue;
    }
    records.set(path,{record:doc,kind,id});
    if (kind === "race") {
      trackRace(raceIds, id);
      track(path, doc.event.ids, await fingerprint(wire), report, raceClassNames(doc.classes));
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
    await verifyHistory({record,history,head},head,links.collect);
    histories.push({kind,id,history,head});
  }
  for (const {record} of records.values()) links.collect(record);
  const {missing_races:missing=[]}=manifest;
  await links.check(raceIds,missing,rules);
  checkDivisionSources(season,races);
  return {season,races,manifest,...(missing.length && {missingRaces:structuredClone(missing)}),...(rules.length && {rules}),...(histories.length && {histories}),...(warnings.length && {warnings})};
}

module.exports = {readSeason, writeSeason};
