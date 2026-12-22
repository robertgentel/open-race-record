"use strict";

// The same API as ./data for pages and workers that forbid generated code.
let validators;
try { validators = require("./precompiled.js"); }
catch (error) {
  if (error.code !== "MODULE_NOT_FOUND") throw error;
  throw new Error("The published package includes the prebuilt validators. In a checkout run npm run precompile first.");
}
require("./validators.js").usePrecompiled(validators);
const data = require("./data.js");

// Written out because some Node versions find no named exports through a re-export
// when generated code is blocked. A test compares this list with data.js.
exports.normalize = data.normalize;
exports.eventRaces = data.eventRaces;
exports.resultRows = data.resultRows;
exports.validate = data.validate;
exports.inspect = data.inspect;
exports.diagnose = data.diagnose;
exports.measure = data.measure;
exports.describeMeasure = data.describeMeasure;
exports.read = data.read;
exports.upgrade = data.upgrade;
exports.write = data.write;
exports.declareExtension = data.declareExtension;
exports.getExtension = data.getExtension;
exports.readSeason = data.readSeason;
exports.writeSeason = data.writeSeason;
exports.startHistory = data.startHistory;
exports.appendRevision = data.appendRevision;
exports.atRevision = data.atRevision;
exports.writeHistory = data.writeHistory;
exports.readHistory = data.readHistory;
exports.undoRevision = data.undoRevision;
exports.fingerprint = data.fingerprint;
exports.selectRevisions = data.selectRevisions;
exports.catalogueSnapshot = data.catalogueSnapshot;
exports.refreshCatalogue = data.refreshCatalogue;
exports.inspectRaces = data.inspectRaces;
exports.ruleReference = data.ruleReference;
exports.resolveRules = data.resolveRules;
exports.validateRuleInput = data.validateRuleInput;
exports.splitMeet = data.splitMeet;
exports.openMeet = data.openMeet;
exports.writeMeet = data.writeMeet;
exports.splitRegistry = data.splitRegistry;
exports.openRegistry = data.openRegistry;
exports.writeRegistry = data.writeRegistry;
exports.formatPresets = data.formatPresets;
exports.sessionFromFormat = data.sessionFromFormat;
exports.officialQualifying = data.officialQualifying;
exports.createChanges = data.createChanges;
exports.applyChanges = data.applyChanges;
exports.replayHistory = data.replayHistory;
