"use strict";

const {sportOperation, checkIdentities, checkFinalIdentities} = require("./change-sports.js");
const {eventGraph} = require("./events.js");

const own = Object.hasOwn;
const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
const kinds = new Set(["race","racers","event","season","profile","leaderboard","interpretation","catalogue","entries"]);

// Preconditions compare JSON values. JSON writers serialize both signed
// zeros as 0. Object key order is insignificant, array order is significant.
function equal(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v,i) => equal(v,b[i]));
  if (Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => own(b,k) && equal(a[k],b[k]));
}

function fail(code, message) {
  throw Object.assign(new Error(message), {code});
}

// Work on what a file would contain. An object built in an application can
// hold an undefined member or a Date, which JSON omits or writes as text.
// JSON would also turn NaN into null, which could replace a time in silence.
function wire(value) {
  const text = JSON.stringify(value, (key, item) => {
    if (typeof item === "number" && !Number.isFinite(item)) fail("invalid", "Expected finite numbers at " + (key || "the root"));
    return item;
  });
  return text === undefined ? undefined : JSON.parse(text);
}

// Address the wire record. In particular, never give two anonymous compact
// results the same synthetic race ID or silently rewrite issued evidence.
function address(doc) {
  if (!object(doc)) fail("invalid", "Expected a sporting record");
  const kind = doc.kind ?? "race";
  let id = doc?.id;
  if (kind === "race") id = own(doc,"results") ? doc.id : doc.event?.id;
  if (kind === "entries") id = doc.event;
  if (kind === "profile") id = doc.participant?.ref ?? doc.participant?.id;
  if (kind === "interpretation" && !(typeof id === "string" && id.trim())) id = doc.about?.race;
  if (kind === "season") id = JSON.stringify([(doc.calendar ?? doc.series)?.id,doc.season?.id]);
  if (!kinds.has(kind) || typeof id !== "string" || !id.trim())
    fail("invalid", "Expected a supported sporting record with an explicit identity");
  return {kind,id};
}

const key = ({kind,id}) => JSON.stringify([kind,id]);
const target = op => op.record ?? (op.race ? {kind:"race",id:op.race} : {kind:"racers",id:op.racers});
// Changes made before interpretations had IDs name the race, even for a file
// that carries an ID. They still mean the only such file about that race.
const about = (doc, {kind,id}) => kind === "interpretation" && doc?.kind === kind && doc.about?.race === id;
function resolve(docs, op) {
  const wanted = target(op), id = key(wanted);
  if (wanted.kind !== "interpretation" || docs.has(id)) return id;
  const found = [...docs].filter(([,doc]) => about(doc,wanted));
  if (found.length > 1) fail("ambiguous", "Several interpretations of race " + wanted.id + ". Name one by its ID");
  if (found.length) return found[0][0];
  // Restore a whole record under the ID it carries.
  return !op.path?.length && object(op.value) ? key(address(op.value)) : id;
}

const scope = ({kind,id}) => kind === "race" || kind === "racers" ? {[kind]:id} : {record:{kind,id}};

function checked(doc) {
  const {valid,errors} = require("./records.js").validate(doc);
  if (!valid) fail("invalid", errors.join("\n"));
}

function index(records) {
  if (!Array.isArray(records)) fail("invalid", "Expected an array of sporting records");
  const docs = new Map();
  for (const doc of records) {
    const id = key(address(doc));
    if (docs.has(id)) fail("ambiguous", "Duplicate document " + id);
    docs.set(id,doc);
  }
  return docs;
}

function matches(row, selector) {
  return object(row) && Object.keys(selector).every(k => own(row,k) && row[k] === selector[k]);
}

function locate(array, selector) {
  let found = -1;
  for (let i = 0; i < array.length; i++) {
    if (!matches(array[i],selector)) continue;
    if (found >= 0) fail("ambiguous", "Multiple matches for " + JSON.stringify(selector));
    found = i;
  }
  return found;
}

// Readers disagree about integers past 2^53 - 1. One that rounds would see two
// different stored values as equal, so a guard on such a number proves nothing.
function exactNumbers(value) {
  const open = [value];
  while (open.length) {
    const item = open.pop();
    if (typeof item === "number" && !(Math.abs(item) <= Number.MAX_SAFE_INTEGER))
      fail("invalid", "Changes can't guard or write the number " + item + ". Store a long ID as text.");
    if (item && typeof item === "object") open.push(...Object.values(item));
  }
}

function checkOperations(patch) {
  if (patch.operations.every(op => op.op === "test")) fail("invalid", "Expected at least one edit");
  for (const op of patch.operations) {
    const path = op.path ?? [];
    if (op.insert_before && !object(path.at(-1))) fail("invalid", "An insertion needs a row selector");
    if (op.op === "reorder") {
      const ids = new Set(op.before);
      if (op.value.length !== ids.size || op.value.some(id => !ids.has(id)))
        fail("invalid", "Reorder must retain all participants");
    }
    if (op.op === "merge" || op.op === "split") {
      if (op.from === op.into) fail("invalid", "Expected distinct racer IDs");
    }
    if (op.op === "add" && object(path.at(-1)) && !matches(op.value,path.at(-1)))
      fail("invalid", "Added row must match its selector");
    if (!path.length && ["add","remove","replace","test"].includes(op.op)) {
      for (const prop of ["before","value"]) if (own(op,prop)) {
        const record = op[prop];
        if (!object(record) || (key(address(record)) !== key(target(op)) && !about(record,target(op)))) fail("invalid", "Wrong record identity");
        checked(record);
      }
    }
  }
}

// Applied when creating or applying a correction. Stored patches and
// histories that already hold such a number still validate and replay.
function checkNumbers(patch) {
  for (const {path, insert_before, before, value} of patch.operations) exactNumbers([path, insert_before, before, value]);
}

function guard(op, exists, current) {
  if (op.op === "add" && !exists) return;
  if (!exists) fail("missing", "Target is absent");
  if (op.op !== "add" && equal(current,op.before)) return;
  if (own(op,"value") && equal(current,op.value)) fail("already-applied", "Target already has the proposed value");
  fail("stale", op.op === "add" ? "Target already exists" : "Previous value differs");
}

// Only own JSON fields are reachable. Never interpret strings as indexes,
// inherited properties, prototype setters or expressions.
function edit(doc, op) {
  let parent = doc;
  for (const [i,step] of op.path.entries()) {
    const array = Array.isArray(parent);
    if (array ? !object(step) : !object(parent) || typeof step !== "string")
      fail("missing", "Expected an object field or a row selector at step " + i);
    const field = array ? locate(parent,step) : step;
    const exists = array ? field >= 0 : own(parent,field);
    if (i !== op.path.length - 1) {
      if (!exists) fail("missing", "Missing path step " + i);
      parent = parent[field];
      continue;
    }
    guard(op,exists,exists ? parent[field] : undefined);
    if (op.op === "test") return;
    if (op.op === "remove") {
      if (array) parent.splice(field,1);
      else delete parent[field];
    } else if (array && op.op === "add") {
      const at = op.insert_before ? locate(parent,op.insert_before) : parent.length;
      if (at < 0) fail("missing", "Insertion anchor is absent");
      parent.splice(at,0,structuredClone(op.value));
    } else {
      Object.defineProperty(parent,field,{value:structuredClone(op.value), enumerable:true, writable:true, configurable:true});
    }
  }
}

// Older groups could give an interpretation an ID in place. Keep its position.
function rename(docs, from, to) {
  if (docs.has(to)) fail("ambiguous", "Duplicate document " + to);
  const entries = [...docs];
  docs.clear();
  for (const [id,doc] of entries) docs.set(id === from ? to : id,doc);
}

function perform(docs, op, patch, id) {
  const doc = docs.get(id);
  if (["reorder","merge","split"].includes(op.op)) {
    if (!doc) fail("missing", "Missing record " + id);
    sportOperation(doc,op,patch,fail);
    checkIdentities(docs.values(),fail,op);
  } else if (!op.path?.length) {
    guard(op,docs.has(id),doc);
    if (op.op === "remove") docs.delete(id);
    else if (op.op !== "test") {
      docs.set(id,structuredClone(op.value));
      const next = key(address(op.value));
      if (next !== id) rename(docs,id,next);
    }
  } else {
    if (!doc) fail("missing", "Missing record " + id);
    edit(doc,op);
    const next = key(address(doc));
    if (next !== id && about(doc,target(op))) rename(docs,id,next);
    else if (next !== id) fail("identity", "Change record IDs with explicit remove and add operations");
  }
}

function checkSet(docs, base) {
  const races = [];
  for (const [id,doc] of docs) {
    if (docs === base || base.get(id) !== doc) checked(doc);
    if (key(address(doc)) !== id) fail("identity", "Record identity changed");
    if (doc.kind === "event" || (doc.kind ?? "race") === "race")
      races.push(require("./compact.js").expandFinish(doc));
  }
  eventGraph(races,{partial:true});
  if (docs !== base) checkFinalIdentities(docs.values(),fail,base.values());
}

function run(docs,patch,originals) {
  const initial = originals ?? new Map(docs);
  // Clone a touched document once, leaving all earlier values intact.
  const touched = new Set();
  for (const [i,op] of patch.operations.entries()) {
    try {
      const id = resolve(docs,op);
      if (!touched.has(id) && docs.has(id)) docs.set(id,structuredClone(docs.get(id)));
      touched.add(id);
      perform(docs,op,patch,id);
    } catch (error) {
      error.operation = i;
      error.target = target(op);
      if (op.path) error.path = op.path;
      throw error;
    }
  }
  checkSet(docs,initial);
  if (docs.size === initial.size && [...touched].every(id => equal(docs.get(id),initial.get(id))))
    fail("unchanged","No record changes");
}

// Match a collection only when every row has the same unambiguous key.
// Otherwise one guarded replacement preserves the exact order and contents.
function selectors(rows) {
  for (const k of ["id","participant","lap","ref"]) {
    if (!rows.every(row => object(row) && own(row,k) && ["string","number"].includes(typeof row[k]))) continue;
    if (new Set(rows.map(row => row[k])).size === rows.length) return rows.map(row => ({[k]:row[k]}));
  }
}

function diff(a,b,path,emit) {
  if (equal(a,b)) return;
  if (object(a) && object(b)) {
    for (const k of new Set([...Object.keys(a),...Object.keys(b)])) {
      const field = [...path,k];
      if (!own(a,k)) emit({op:"add",path:field,value:b[k]});
      else if (!own(b,k)) emit({op:"remove",path:field,before:a[k]});
      else diff(a[k],b[k],field,emit);
    }
    return;
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length && a.length === b.length) {
    const keys = selectors(a);
    if (keys && equal(keys,selectors(b))) {
      keys.forEach((selector,i) => diff(a[i],b[i],[...path,selector],emit));
      return;
    }
  }
  emit({op:"replace",path,before:a,value:b});
}

// A valid new result can still credit a reassigned local ID. Anchor
// generated result changes to the people they name at the base.
function guardParticipants(a,b,emit) {
  const guards = new Set();
  function visit(x,y) {
    if (equal(x,y)) return;
    if (Array.isArray(x) || Array.isArray(y)) {
      const left = Array.isArray(x) ? x : [], right = Array.isArray(y) ? y : [];
      for (let i = 0; i < Math.max(left.length,right.length); i++) visit(left[i],right[i]);
      return;
    }
    if (!object(x) && !object(y)) return;
    if (x?.participant || y?.participant) {
      guards.add(x?.participant);
      guards.add(y?.participant);
      return;
    }
    for (const field of new Set([...Object.keys(x ?? {}),...Object.keys(y ?? {})]))
      if (!field.startsWith("x-")) visit(x?.[field],y?.[field]);
  }
  visit(a.sessions,b.sessions);
  visit(a.classifications,b.classifications);
  for (const person of a.participants) if (guards.has(person.id))
    emit({op:"test",path:["participants",{id:person.id}],before:person});
}

function generate(from,to,metadata) {
  const operations = [];
  for (const id of new Set([...from.keys(),...to.keys()])) {
    const a = from.get(id), b = to.get(id);
    const target = scope(address(a ?? b));
    const emit = op => operations.push({...target,...op});
    if (!a) emit({op:"add",value:b});
    else if (!b) emit({op:"remove",before:a});
    // Compact expansion and older wire editions can relocate the very
    // fields that identify the record. Switch representations in one step.
    else if (a.orr !== b.orr || (target.race && own(a,"results") !== own(b,"results")))
      emit({op:"replace",before:a,value:b});
    else {
      if (target.race && a.participants) guardParticipants(a,b,emit);
      diff(a,b,[],emit);
    }
  }
  if (!operations.length) fail("unchanged","No record changes");
  const patch = structuredClone({...metadata,orr:"0.11",kind:"changes",operations});
  checked(patch);
  return patch;
}

function createChanges(before,after,metadata) {
  const from = index(wire(before)), to = index(wire(after));
  checkSet(from,from);
  checkSet(to,from);
  const patch = generate(from,to,wire(metadata));
  checkNumbers(patch);
  return patch;
}

function applyChanges(records,patch) {
  try {
    if (patch?.kind !== "changes") fail("invalid","Expected ORR Changes");
    patch = wire(patch);
    checked(patch);
    checkNumbers(patch);
    const base = index(wire(records));
    checkSet(base,base);
    const docs = new Map(base);
    run(docs,patch,base);
    const inverse = generate(docs,base,{reason:"Reverse: " + patch.reason});
    return {ok:true,records:[...docs.values()],inverse};
  } catch (error) {
    const {operation,target,path,message} = error;
    const conflict = {code:error.code ?? "invalid",message};
    if (operation !== undefined) Object.assign(conflict,{operation,target,path});
    return {ok:false,conflicts:[structuredClone(conflict)]};
  }
}

// The schema has already checked attribution. Never sort by clock time.
function replayChecked(history) {
  const docs = index(structuredClone(history.originals));
  checkSet(docs,docs);
  const ids = new Set();
  for (const [i,patch] of history.changes.entries()) {
    try {
      if (patch.id && ids.has(patch.id)) fail("invalid","Duplicate change ID " + patch.id);
      ids.add(patch.id);
      checkOperations(patch);
      run(docs,patch);
    } catch (error) { throw Error("Change " + i + ": " + error.message); }
  }
  return [...docs.values()];
}

function replayHistory(history) {
  if (history?.kind !== "history") throw TypeError("Expected ORR History");
  return require("./records.js").checkedHistory(wire(history));
}

module.exports = {createChanges, applyChanges, checkOperations, replayChecked, replayHistory};
