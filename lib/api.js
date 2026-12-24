"use strict";

const records = require("./records.js");
const archives = require("./archives.js");

exports.normalize = records.normalize;
exports.eventRaces = records.eventRaces;
exports.resultRows = require("./result-rows.js").resultRows;
exports.validate = records.validate;
exports.dateRange = require("./dates.js").dateRange;
exports.inspect = records.inspect;
exports.diagnose = records.diagnose;
const measures = require("./measures.js");
exports.measure = measures.measure;
exports.describeMeasure = measures.describeMeasure;
exports.read = records.read;
exports.upgrade = records.upgrade;
exports.write = records.write;
exports.declareExtension = records.declareExtension;
exports.getExtension = records.getExtension;
exports.readSeason = archives.readSeason;
exports.writeSeason = archives.writeSeason;

const history = require("./legacy-history.js");
exports.startHistory = history.startHistory;
exports.appendRevision = history.appendRevision;
exports.atRevision = history.atRevision;
exports.writeHistory = history.writeHistory;
exports.readHistory = history.readHistory;
exports.undoRevision = history.undoRevision;
exports.fingerprint = require("./fingerprint.js").fingerprint;
exports.canonical = require("./fingerprint.js").canonical;
exports.withoutNames = require("./fingerprint.js").withoutNames;
exports.fingerprintWithoutNames = require("./fingerprint.js").fingerprintWithoutNames;
exports.newId = require("./ids.js").newId;
exports.idsFromNames = require("./ids.js").idsFromNames;
exports.selectRevisions = require("./revisions.js").selectRevisions;
const catalogue = require("./catalogue-refresh.js").createCatalogueRefresh({
  fingerprint: require("./fingerprint.js").fingerprint,
  normalize: records.normalize,
  upgrade: records.upgrade,
  validate: records.validate,
});
exports.catalogueSnapshot = catalogue.catalogueSnapshot;
exports.refreshCatalogue = catalogue.refreshCatalogue;
exports.inspectRaces = require("./race-identity.js").inspectRaces;
const rules = require("./rules.js");
exports.ruleReference = rules.ruleReference;
exports.resolveRules = rules.resolveRules;
exports.validateRuleInput = records.validateRuleInput;

const meet = require("./meet.js");
exports.splitMeet = meet.splitMeet;
exports.openMeet = meet.openMeet;
exports.writeMeet = meet.writeMeet;

const registry = require("./registry.js");
exports.splitRegistry = registry.splitRegistry;
exports.openRegistry = registry.openRegistry;
exports.writeRegistry = registry.writeRegistry;

const formats = require("./formats.js");
exports.formatPresets = formats.formatPresets;
exports.sessionFromFormat = formats.sessionFromFormat;
exports.officialQualifying = require("./qualifying.js").officialQualifying;

const changes = require("./changes.js");
exports.createChanges = changes.createChanges;
exports.applyChanges = changes.applyChanges;
exports.replayHistory = changes.replayHistory;
