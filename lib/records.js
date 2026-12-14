"use strict";

const Ajv = require("ajv/dist/2020").default;
const formats = require("ajv-formats");
const ajv = formats(new Ajv({strict: false, ownProperties: true}));
const validators = new Map([
  ["race", ajv.compile(require("../schema/race.schema.json"))],
  ["season", ajv.compile(require("../schema/season.schema.json"))],
  ["entries", ajv.compile(require("../schema/entries.schema.json"))]
]);

function validate(doc) {
  const kind = doc?.kind === undefined ? "race" : doc.kind;
  const check = validators.get(kind);
  const errors = [];
  if (!check) errors.push("Unsupported ORR document kind");
  else if (!check(doc)) {
    for (const error of check.errors) errors.push((error.instancePath || "/") + " " + error.message);
  } else if (doc.orr !== "0.4") errors.push("Expected ORR 0.4");
  return {valid: !errors.length, errors};
}

function read(input) {
  const text = typeof input === "string" ? input : new TextDecoder("utf-8", {fatal:true}).decode(input);
  const doc = JSON.parse(text);
  const {valid, errors} = validate(doc);
  if (!valid) throw new TypeError(errors.join("\n"));
  return doc;
}

function write(doc) {
  const text = JSON.stringify(doc, (key, value) => {
    if (typeof value === "number" && !Number.isFinite(value)) throw new TypeError("Expected finite numbers");
    return value;
  }, 2);
  read(text);
  return text + "\n";
}

function extensionKey(key) {
  if (typeof key !== "string" || !/^x-.+/.test(key)) throw new TypeError("Expected an x- extension key");
}

function declareExtension(doc, key, declaration) {
  extensionKey(key);
  if (typeof declaration?.about !== "string" || !declaration.about.trim()) {
    throw new TypeError("Extension declaration requires about");
  }
  return {...doc, extensions: {...doc.extensions, [key]: declaration}};
}

function getExtension(object, key) {
  extensionKey(key);
  return Object.hasOwn(object, key) ? object[key] : undefined;
}

module.exports = {read, write, validate, declareExtension, getExtension};
