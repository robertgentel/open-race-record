"use strict";

const Ajv = require("ajv/dist/2020").default;
const formats = require("ajv-formats");
const ajv = formats(new Ajv({strict: false, ownProperties: true}));
const validators = new Map([
  ["interpretation", ajv.compile(require("../schema/interpretation.schema.json"))],
  ["race", ajv.compile(require("../schema/race.schema.json"))],
  ["season", ajv.compile(require("../schema/season.schema.json"))],
  ["entries", ajv.compile(require("../schema/entries.schema.json"))]
]);

function scoringChecks(doc, errors) {
  const fraction = doc.scoring?.counting?.["x-ore-drop-fraction"];
  if (fraction && fraction.numerator >= fraction.denominator) {
    errors.push("Drop fraction must be less than one");
  }
  const classes = new Set(doc.classes?.map(c=>c.id));
  const sources = new Set();
  for (const round of doc.rounds ?? []) {
    const selections = round["x-ore-results"];
    if (!selections) continue;
    const targets = new Set();
    for (const selection of selections) {
      const key = selection.class;
      if (targets.has(key) || (classes.size && !classes.has(key)) ||
          (round.classes?.length && !round.classes.includes(key))) {
        errors.push(round.id + ": invalid or repeated result class " + key);
      }
      targets.add(key);
      if (!round.event || ["planned","cancelled","moved"].includes(round.status)) continue;
      const source = JSON.stringify([round.event,selection.session,selection.classification]);
      if (sources.has(source)) errors.push(round.id + ": repeated scoring source");
      sources.add(source);
    }
    if (round.classes?.some(key=>!targets.has(key))) errors.push(round.id + ": missing result class");
  }
}

function validate(doc) {
  const kind = doc?.kind === undefined ? "race" : doc.kind;
  const check = validators.get(kind);
  const errors = [];
  if (!check) errors.push("Unsupported ORR document kind");
  else if (!check(doc)) {
    for (const error of check.errors) errors.push((error.instancePath || "/") + " " + error.message);
  } else if (doc.orr !== "0.4") errors.push("Expected ORR 0.4");
  if (!errors.length && kind === "season") scoringChecks(doc,errors);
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
