"use strict";

// The same API as ./data for pages and workers that forbid generated code.
let validators;
try { validators = require("./precompiled.js"); }
catch (error) {
  if (error.code !== "MODULE_NOT_FOUND") throw error;
  throw new Error("The published package includes the prebuilt validators. In a checkout run npm run precompile first.");
}
require("./validators.js").usePrecompiled(validators);
const api = require("./api.js");

// Written out because some Node versions find no named exports through a re-export
// when generated code is blocked. A test compares this list with data.js.
exports.normalize = api.normalize;
exports.eventRaces = api.eventRaces;
exports.resultRows = api.resultRows;
exports.validate = api.validate;
exports.dateRange = api.dateRange;
exports.inspect = api.inspect;
exports.diagnose = api.diagnose;
exports.measure = api.measure;
exports.describeMeasure = api.describeMeasure;
exports.read = api.read;
exports.upgrade = api.upgrade;
exports.write = api.write;
exports.declareExtension = api.declareExtension;
exports.getExtension = api.getExtension;
exports.readSeason = api.readSeason;
exports.writeSeason = api.writeSeason;
exports.startHistory = api.startHistory;
exports.appendRevision = api.appendRevision;
exports.atRevision = api.atRevision;
exports.writeHistory = api.writeHistory;
exports.readHistory = api.readHistory;
exports.undoRevision = api.undoRevision;
exports.fingerprint = api.fingerprint;
exports.canonical = api.canonical;
exports.withoutNames = api.withoutNames;
exports.fingerprintWithoutNames = api.fingerprintWithoutNames;
exports.newId = api.newId;
exports.idsFromNames = api.idsFromNames;
exports.selectRevisions = api.selectRevisions;
exports.catalogueSnapshot = api.catalogueSnapshot;
exports.refreshCatalogue = api.refreshCatalogue;
exports.inspectRaces = api.inspectRaces;
exports.ruleReference = api.ruleReference;
exports.resolveRules = api.resolveRules;
exports.validateRuleInput = api.validateRuleInput;
exports.splitMeet = api.splitMeet;
exports.openMeet = api.openMeet;
exports.writeMeet = api.writeMeet;
exports.splitRegistry = api.splitRegistry;
exports.openRegistry = api.openRegistry;
exports.writeRegistry = api.writeRegistry;
exports.formatPresets = api.formatPresets;
exports.sessionFromFormat = api.sessionFromFormat;
exports.officialQualifying = api.officialQualifying;
exports.createChanges = api.createChanges;
exports.applyChanges = api.applyChanges;
exports.replayHistory = api.replayHistory;
