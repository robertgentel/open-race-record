"use strict";

const {supports, minor} = require("./version-numbers.js");

const {read,write,parse} = require("./records.js");
const {pack,unpack,manifestPath,encode,digest} = require("./zip.js");

const check = (ok,msg) => { if (!ok) throw Error(msg); };
const text = v => typeof v === "string" && v.trim().length > 0;
const natural = v => Number.isSafeInteger(v) && v>=0;
const object = v => v!==null && typeof v==="object" && !Array.isArray(v);
const head = log => log.revisions.at(-1)?.id ?? log.base;

// JSON data only. Sort keys by UTF-16 code units, including integer-like names.
function canonical(v) {
  if (Array.isArray(v)) return "["+v.map(canonical).join(",")+"]";
  if (object(v)) return "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";
  check(v===null || typeof v==="boolean" || Number.isFinite(v) || typeof v==="string","Invalid JSON value");
  return JSON.stringify(v);
}
const fingerprint = value => digest(encode(canonical(value)));
const same = (a,b) => a===b || canonical(a)===canonical(b);

function identity(record) {
  const kind=record.kind ?? "race";
  check(["race","season","racers","event"].includes(kind),"History supports race, season, racers and event files");
  check(supports(record.orr, kind === "event" ? 10 : 4),"Missing record identity");
  if (kind==="event") {
    check(text(record.id),"Missing event identity");
    return {kind,id:record.id};
  }
  if (kind==="racers") {
    check(text(record.id),"Missing registry identity");
    return {kind,id:record.id};
  }
  if (kind==="race") {
    check(text(record.event?.id),"Missing record identity");
    return {kind,id:record.event.id};
  }
  // The display key alone cannot distinguish "a/b" + "c" from "a" + "b/c".
  const calendar=(record.calendar ?? record.series)?.id, season=record.season?.id;
  check(text(calendar) && text(season),"Missing record identity");
  return {kind,id:calendar+"/"+season,calendar,season};
}

// Store the current record once. Each inverse delta only stores displaced
// values. Equal-length arrays recurse so a timing edit never copies a heat.
function diff(old, next, path=[], out=[]) {
  if (old===next) return out;
  if (object(old) && object(next)) {
    for (const key of [...new Set([...Object.keys(old),...Object.keys(next)])].sort()) {
      const p=path.concat(key);
      if (!Object.hasOwn(old,key)) out.push({path:p,restore:[]});
      else if (!Object.hasOwn(next,key)) out.push({path:p,restore:[old[key]]});
      else diff(old[key],next[key],p,out);
    }
  } else if (Array.isArray(old) && Array.isArray(next)) {
    if (old.length===next.length) old.forEach((v,i)=>diff(v,next[i],path.concat(i),out));
    else {
      let at=0, tail=0;
      const min=Math.min(old.length,next.length);
      while (at<min && same(old[at],next[at])) at++;
      while (tail<min-at && same(old.at(-1-tail),next.at(-1-tail))) tail++;
      out.push({path,at,remove:next.length-at-tail,restore:old.slice(at,old.length-tail)});
    }
  } else out.push({path,restore:[old]});
  return out;
}

function reverse(record,changes) {
  check(Array.isArray(changes) && changes.length,"Empty revision");
  for (const change of changes) {
    const {path,restore,at,remove}=change;
    check(Array.isArray(path) && path.length && path.length<=128 && Array.isArray(restore),"Invalid change");
    let node=record;
    for (let i=0;i<path.length;i++) {
      const k=path[i], last=i===path.length-1;
      check(Array.isArray(node) ? natural(k) && k<node.length : object(node) && typeof k==="string","Invalid path");
      if (last && at===undefined) {
        check(restore.length<=1 && (restore.length || (object(node) && Object.hasOwn(node,k))),"Invalid restore");
        if (!restore.length) delete node[k];
        else Object.defineProperty(node,k,{value:structuredClone(restore[0]),enumerable:true,writable:true,configurable:true});
      } else {
        check(Object.hasOwn(node,k),"Missing path");
        if (!last) node=node[k];
        else {
          const array=node[k];
          check(Array.isArray(array) && natural(at) && natural(remove) && at+remove<=array.length,"Invalid range");
          node[k]=array.slice(0,at).concat(structuredClone(restore),array.slice(at+remove));
        }
      }
    }
  }
}

function attribution(meta) {
  check(Object.keys(meta).every(k=>["by","reason","action","at","target","source","undo","changes"].includes(k)),
    "Unexpected revision metadata");
  if (meta.source!==undefined) check(text(meta.source),"Expected an evidence reference");
  if (meta.target!==undefined) {
    const t=meta.target;
    check(object(t) && [t.session,t.heat,t.participant].every(text) && natural(t.index) &&
      (t.to===undefined || (text(t.to) && natural(t.toIndex))),"Invalid lap target");
  }
  if (meta.action==="undo" || meta.undo!==undefined) check(meta.action==="undo" && text(meta.undo),"Invalid undo reference");
  check(text(meta.by) && text(meta.reason) && text(meta.action),"Provide author, reason and action");
  check(typeof meta.at==="string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$/.test(meta.at) &&
    Number.isFinite(Date.parse(meta.at)) && new Date(meta.at).toISOString().slice(0,19)===meta.at.slice(0,19),
    "Expected UTC revision time");
}

async function startHistory(input) {
  const record=read(write(input));
  identity(record);
  const base=await fingerprint(record);
  return {record,history:{orr:record.orr,kind:"history",version:1,base,revisions:[]},head:base};
}

async function revisionId(parent,record,entry) {
  return fingerprint({parent,content:await fingerprint(record),entry});
}

async function appendRevision(input,next,meta) {
  const bundle=structuredClone(input);
  const {record,history}=bundle;
  const updated=read(write(next));
  check(same(identity(record),identity(updated)),"Cannot change record identity");
  const {expectedHead, ...details}=structuredClone(meta);
  check(!Object.hasOwn(details,"changes"),"Revision changes are computed");
  check(expectedHead===bundle.head,"Stale revision");
  attribution(details);
  const changes=diff(record,updated);
  check(changes.length,"Unchanged record");
  const entry={...details,changes};
  if (entry.undo) check(history.revisions.some(r=>r.id===entry.undo),"Unknown undo target");
  check(same(entry,JSON.parse(JSON.stringify(entry))),"Expected portable revision metadata");
  check(history.revisions.length<4096,"History too large to verify");
  check(bundle.head===head(history),"Invalid history head");
  const id=await revisionId(bundle.head,updated,entry);
  history.revisions.push({...entry,id});
  // Replay the candidate, including the new inverse delta, before handing it
  // back. This also checks old entries and the reader's path and size limits.
  const result={record:updated,history,head:id};
  await atRevision(result);
  return result;
}

// Verify from the current snapshot back to the original, keeping only the
// requested state and one working copy. Pin expectedHead outside the ZIP
// to detect a different, internally consistent history.
async function atRevision(input,wanted=input.head) {
  return verifyHistory(input,wanted);
}

// The archive checker takes references from each verified snapshot before
// the next delta mutates the working copy. Never expose this hook publicly.
async function verifyHistory(input,wanted,visit) {
  const bundle=structuredClone(input);
  const {history,record}=bundle;
  const key=identity(record);
  const rows=history.revisions;
  check(supports(history.orr) && history.kind==="history" && history.version===1 &&
    Array.isArray(rows) && bundle.head===head(history),"Invalid history");
  // Bound verification work in addition to the ZIP expansion limit.
  let remaining=512*1024*1024;
  const ids=new Set();
  let found;
  for (let i=rows.length-1;i>=0;i--) {
    const {id,...entry}=rows[i];
    attribution(entry);
    check(!ids.has(id) && id!==history.base,"Repeated revision");
    ids.add(id);
    if (entry.undo) check(!ids.has(entry.undo) && rows.some(r=>r.id===entry.undo),"Invalid undo target");
    const bytes=encode(canonical(record));
    remaining-=bytes.length;
    check(remaining>=0 && rows.length<=4096,"History too large to verify");
    const parent=rows[i-1]?.id ?? history.base;
    const content=await digest(bytes);
    check(await fingerprint({parent,content,entry})===id,"Revision mismatch");
    if (visit) visit(record,id,content);
    if (id===wanted) found=structuredClone(record);
    reverse(record,entry.changes);
    check(same(key,identity(record)),"Changed record identity");
  }
  check(await fingerprint(record)===history.base,"Base record changed");
  check(record.orr===history.orr,"History version does not match original record");
  if (visit) visit(record,history.base,history.base);
  if (wanted===history.base) found=record;
  check(found,"Unknown revision");
  return read(write(found));
}

// Compensate for a prior change without erasing independent later edits.
// Array splices lock the whole array: positional paths may have shifted.
async function undoRevision(input,id,meta) {
  const bundle=structuredClone(input);
  const rows=bundle.history.revisions;
  const i=rows.findIndex(r=>r.id===id);
  check(i>=0,"Unknown revision");
  const target=rows[i];
  // If either edit reassigns an indexed row, all its descendants depend
  // on that assignment. Apply this in both directions, including the parent
  // session, classification, round or table that owns a nested entry.
  const owner = new Set(["id","participant","org","racer","ref","member","class","division","field",
    "kind","scope","session","heat","round","event","after_round","lap","key"]);
  for (const later of rows.slice(i+1)) {
    for (const {path:a} of target.changes) for (const {path:b} of later.changes) {
      let j=0;
      while (j<a.length && j<b.length && a[j]===b[j]) j++;
      check(j<a.length && j<b.length,"Later edits depend on this revision");
      if (natural(a[j-1]) && (owner.has(a[j]) || owner.has(b[j]))) {
        throw Error("Row owner changed or later edits depend on this assignment");
      }
    }
  }
  if (target.target) {
    const t=target.target;
    for (const {path} of target.changes) {
      if (path[0]!=="sessions" || path[2]!=="heats" || path[4]!=="entries" || path.length<=5) continue;
      const session=bundle.record.sessions?.[path[1]], heat=session?.heats?.[path[3]];
      const person=heat?.entries?.[path[5]]?.participant;
      check(session?.id===t.session && heat?.id===t.heat &&
        (person===t.participant || person===t.to),"Lap owner changed");
    }
  }
  const record=structuredClone(bundle.record);
  reverse(record,target.changes);
  return appendRevision(bundle,record,{...meta,action:"undo",undo:id});
}

async function writeHistory(input) {
  const bundle=structuredClone(input);
  await atRevision(bundle);
  const {kind,id}=identity(bundle.record);
  const files={}, manifest={orr:bundle.record.orr,kind:"collection",id,files:[]};
  for (const [type,data] of [[kind,write(bundle.record)],["history",JSON.stringify(bundle.history, null, 2) + "\n"]]) {
    const path=type+".orr.json";
    files[path]=encode(data);
    manifest.files.push({path,kind:type,id,sha256:await digest(files[path]),
      ...(type==="history" && {for:kind+".orr.json",head:bundle.head})});
  }
  files[manifestPath]=encode(JSON.stringify(manifest,null,2)+"\n");
  return pack(files);
}

async function readHistory(bytes,{expectedHead}={}) {
  const files=unpack(bytes);
  check(files.size===3 && files.has(manifestPath),"Expected a history collection");
  const manifest=parse(files.get(manifestPath));
  check(supports(manifest.orr) && manifest.kind==="collection" && Array.isArray(manifest.files) && manifest.files.length===2,"Unexpected history manifest or head");
  files.delete(manifestPath);
  const side=manifest.files.find(f=>f.kind==="history");
  check(side && manifest.files.some(f=>f.kind!=="history" && f.path===side.for) &&
    (expectedHead===undefined || expectedHead===side.head),"Unexpected history manifest or head");
  const bundle={head:side.head};
  for (const {path,kind,id,sha256} of manifest.files) {
    const data=files.get(path);
    check(data && path===kind+".orr.json" && id===manifest.id && await digest(data)===sha256,"Changed file: "+path);
    files.delete(path);
    if (kind==="history") bundle.history=parse(data);
    else {
      bundle.record=read(data);
      const actual=identity(bundle.record);
      check(actual.kind===kind && actual.id===id,"Wrong record identity");
      check(minor(bundle.record.orr) <= minor(manifest.orr), "Collection version predates a member");
    }
  }
  check(bundle.history && bundle.record,"Incomplete history");
  await atRevision(bundle);
  return bundle;
}

module.exports={fingerprint,reverse,verifyHistory,undoRevision,startHistory,appendRevision,atRevision,writeHistory,readHistory};
