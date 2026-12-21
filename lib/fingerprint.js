"use strict";

const {encode,digest} = require("./zip.js");

// JSON data only. Sort keys by UTF-16 code units, including integer-like names.
function canonical(v) {
  if (Array.isArray(v)) return "["+v.map(canonical).join(",")+"]";
  if (v!==null && typeof v==="object") return "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";
  if (v!==null && typeof v!=="boolean" && !Number.isFinite(v) && typeof v!=="string") throw Error("Invalid JSON value");
  return JSON.stringify(v);
}
const fingerprint = value => digest(encode(canonical(value)));

module.exports = {canonical,fingerprint};
