"use strict";

// This file loads nothing else, so `open-race-record/fingerprint` can be used on its own.
// The rules are written out in spec/orr.md under "Canonical content fingerprints".

// JSON data only. Sort keys by UTF-16 code units, including integer-like names.
function canonical(v) {
  if (Array.isArray(v)) return "["+v.map(canonical).join(",")+"]";
  if (v!==null && typeof v==="object") return "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";
  if (v!==null && typeof v!=="boolean" && !Number.isFinite(v) && typeof v!=="string") throw Error("Invalid JSON value");
  return JSON.stringify(v);
}

async function digest(text) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}
const fingerprint = value => digest(canonical(value));

// The names of the two rules. Store the name beside every fingerprint. A rule never changes once released:
// a different rule gets a different name.
const WHOLE_RULE = "orr-whole-1";
const WITHOUT_NAMES_RULE = "orr-without-names-1";

const loneSurrogate = /[\ud800-\udfff]/u;
function wellFormed(text) {
  if (loneSurrogate.test(text)) throw Error("Text with half of a surrogate pair has no fingerprint");
  return text;
}

// Read JSON text for fingerprinting and refuse what would make two different texts one value:
// a repeated member name, an integer a double can't hold, or text that is not Unicode.
function parseStrict(input) {
  const text = typeof input === "string" ? input : new TextDecoder("utf-8", {fatal:true, ignoreBOM:true}).decode(input);
  const open = [];
  for (const [token, colon] of text.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"(\s*:)?|[{}]/g)) {
    if (token === "{") open.push(new Set());
    else if (token === "}") open.pop();
    else if (colon) {
      const name = JSON.parse(token.slice(0, -colon.length)), names = open.at(-1);
      if (names?.has(name)) throw Error("Repeated member name " + JSON.stringify(name));
      names?.add(name);
    }
  }
  const check = value => {
    if (typeof value === "string") wellFormed(value);
    else if (typeof value === "number") {
      if (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))) {
        throw Error("A number outside the range a fingerprint can hold: " + value);
      }
    } else if (Array.isArray(value)) value.forEach(check);
    else if (value !== null && typeof value === "object") for (const key of Object.keys(value)) { wellFormed(key); check(value[key]); }
    return value;
  };
  return check(JSON.parse(text));
}
// What a participant keeps: its ID in this record and what decides where it races. Everything else says who it is.
const PARTICIPANT_KEEPS = Object.freeze(["id", "type", "members", "divisions", "class_divisions", "handicap"]);

const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);

// One Unicode form (NFC) for every string and member name.
function composed(v) {
  if (typeof v === "string") return wellFormed(v).normalize("NFC");
  if (Array.isArray(v)) return v.map(composed);
  if (!plain(v)) return v;
  const out = Object.create(null);
  for (const key of Object.keys(v)) {
    const name = wellFormed(key).normalize("NFC");
    if (name in out) throw Error("Two member names are the same text: " + name);
    out[name] = composed(v[key]);
  }
  return out;
}

// The part of a race record that the fingerprint without names covers.
function withoutNames(record) {
  if (!plain(record) || (record.kind !== undefined && record.kind !== "race")) {
    throw Error("A fingerprint without names is defined for race records");
  }
  const out = {};
  for (const key of Object.keys(record)) {
    if (key === "orr" || key.startsWith("x-")) continue;
    out[key] = record[key];
  }
  if (out.participants !== undefined) {
    if (!Array.isArray(out.participants) || !out.participants.every(plain)) throw Error("participants must be a list of objects");
    out.participants = out.participants.map(participant => {
      const kept = {};
      for (const key of PARTICIPANT_KEEPS) if (Object.hasOwn(participant, key)) kept[key] = participant[key];
      return kept;
    });
  }
  return JSON.parse(canonical(composed(out)));
}
const fingerprintWithoutNames = record => digest(canonical(withoutNames(record)));

module.exports = {canonical, fingerprint, withoutNames, fingerprintWithoutNames, parseStrict, WHOLE_RULE, WITHOUT_NAMES_RULE, PARTICIPANT_KEEPS};
