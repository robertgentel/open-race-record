"use strict";

require("./lib/compiler.js");
const records = require("./lib/records.js");
const archives = require("./lib/archives.js");

// Preserve the historical root-level viewer exports without loading viewer code
// for consumers that only read or validate ORR documents. The assignments are
// kept explicit so Node can discover these names for CommonJS named ESM imports.
function lazyViewerExport(name) {
  Object.defineProperty(exports, name, {
    enumerable: true,
    get() { return require("./viewer/orr-view.js")[name]; }
  });
}
exports.renderHTML = undefined;
exports.renderTable = undefined;
exports.renderLeaderboard = undefined;
exports.leaderboardRows = undefined;
exports.renderRacerSummary = undefined;
exports.renderRatingHistory = undefined;
exports.profileModel = undefined;
exports.renderProfileParts = undefined;
exports.renderProfileSection = undefined;
exports.renderProfile = undefined;
exports.enhance = undefined;
exports.measureText = undefined;
exports.version = undefined;
exports._secs = undefined;
lazyViewerExport("renderHTML");
lazyViewerExport("renderTable");
lazyViewerExport("renderLeaderboard");
lazyViewerExport("leaderboardRows");
lazyViewerExport("renderRacerSummary");
lazyViewerExport("renderRatingHistory");
lazyViewerExport("profileModel");
lazyViewerExport("renderProfileParts");
lazyViewerExport("renderProfileSection");
lazyViewerExport("renderProfile");
lazyViewerExport("enhance");
lazyViewerExport("measureText");
lazyViewerExport("version");
lazyViewerExport("_secs");
exports.normalize = records.normalize;
exports.eventRaces = records.eventRaces;
exports.resultRows = require("./lib/result-rows.js").resultRows;
exports.validate = records.validate;
exports.inspect = records.inspect;
exports.diagnose = records.diagnose;
exports.dateRange = require("./lib/dates.js").dateRange;
const measures = require("./lib/measures.js");
exports.measure = measures.measure;
exports.describeMeasure = measures.describeMeasure;
exports.read = records.read;
exports.upgrade = records.upgrade;
exports.write = records.write;
exports.declareExtension = records.declareExtension;
exports.getExtension = records.getExtension;
exports.readSeason = archives.readSeason;
exports.writeSeason = archives.writeSeason;

const history = require("./lib/legacy-history.js");
exports.startHistory = history.startHistory;
exports.appendRevision = history.appendRevision;
exports.atRevision = history.atRevision;
exports.writeHistory = history.writeHistory;
exports.readHistory = history.readHistory;
exports.undoRevision = history.undoRevision;
const hashes = require("./lib/fingerprint.js");
exports.fingerprint = hashes.fingerprint;
exports.canonical = hashes.canonical;
exports.withoutNames = hashes.withoutNames;
exports.fingerprintWithoutNames = hashes.fingerprintWithoutNames;
exports.newId = require("./lib/ids.js").newId;
exports.idsFromNames = require("./lib/ids.js").idsFromNames;
exports.selectRevisions = require("./lib/revisions.js").selectRevisions;
exports.inspectRaces = require("./lib/race-identity.js").inspectRaces;
const {catalogueSnapshot, refreshCatalogue} = require("./lib/data.js");
exports.catalogueSnapshot = catalogueSnapshot;
exports.refreshCatalogue = refreshCatalogue;
const rules = require("./lib/rules.js");
exports.ruleReference = rules.ruleReference;
exports.resolveRules = rules.resolveRules;
exports.validateRuleInput = records.validateRuleInput;

const meet = require("./lib/meet.js");
exports.splitMeet = meet.splitMeet;
exports.openMeet = meet.openMeet;
exports.writeMeet = meet.writeMeet;

const registry = require("./lib/registry.js");
exports.splitRegistry = registry.splitRegistry;
exports.openRegistry = registry.openRegistry;
exports.writeRegistry = registry.writeRegistry;

const formats = require("./lib/formats.js");
exports.formatPresets = formats.formatPresets;
exports.sessionFromFormat = formats.sessionFromFormat;
exports.officialQualifying = require("./lib/qualifying.js").officialQualifying;

const changes = require("./lib/changes.js");
exports.createChanges = changes.createChanges;
exports.applyChanges = changes.applyChanges;
exports.replayHistory = changes.replayHistory;
