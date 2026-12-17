"use strict";

const {validate} = require("./records.js");

// Presets are starting values. No lookup by template, code loading or default
// substitution is involved when a saved race is read.
const presets = structuredClone(require("../schema/format-presets.json"));

function formatPresets() {
  return structuredClone(presets).map(preset => {
    preset.session.template = preset.id + "@" + preset.version;
    return preset;
  });
}

function only(obj, fields, label) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj) ||
      (Object.getPrototypeOf(obj) !== Object.prototype && Object.getPrototypeOf(obj) !== null) ||
      Object.keys(obj).some(key => !fields.includes(key))) {
    throw new TypeError("Unexpected " + label + " in session preset");
  }
}

// This small portable subset deliberately cannot bind a preset to a
// particular race, seeded participant, timing record or rule edition.
function sessionFromFormat(preset, id) {
  only(preset, ["name","session","id","version","description"], "field");
  const {name, session} = preset;
  if (![id, name].every(s => typeof s === "string" && s.trim())) {
    throw new TypeError("Provide a session ID and format name");
  }
  only(session, ["kind","format","rules","template"], "session field");
  if (Object.hasOwn(session,"format")) {
    const fmt = session.format;
    only(fmt, ["type","measure","combine","cut","time_limit_s","laps","legs","laps_per_leg"], "format field");
    if (Object.hasOwn(fmt,"combine")) {
      only(fmt.combine, ["how","count"], "combination");
      if (fmt.combine.how !== "best" && !Number.isSafeInteger(fmt.combine.count)) {
        throw new TypeError("Specify how many runs to combine");
      }
    }
    if (Object.hasOwn(fmt,"cut")) only(fmt.cut, ["advance"], "cut destination");
  }
  if (Object.hasOwn(session,"rules")) {
    only(session.rules, ["repeat","draw"], "rule");
    if (Object.keys(session.rules).length !== 1) throw new TypeError("Choose one session rule");
    if (Object.hasOwn(session.rules,"repeat") && session.rules.repeat?.profile !== "repeated-heats-v1") {
      throw new TypeError("Unsupported repeat profile");
    }
    if (Object.hasOwn(session.rules,"draw") && !session.rules.draw) throw new TypeError("Expected draw settings");
  }
  const copy = {id, name, ...structuredClone(session)};
  if (preset.id !== undefined || preset.version !== undefined) {
    if (![preset.id,preset.version].every(s => typeof s === "string" && s && !/\s|@/.test(s))) {
      throw new TypeError("Expected a preset ID and version");
    }
    copy.template = preset.id + "@" + preset.version;
  } else {
    copy.template = name;
  }
  const check = validate({orr:"0.7", event:{id:"plan"}, participants:[], sessions:[copy]});
  if (!check.valid) throw new TypeError(check.errors.join("\n"));
  return copy;
}

module.exports = {formatPresets,sessionFromFormat};
