"use strict";

const viewer = require("./viewer/orr-view.js");
const records = require("./lib/records.js");
const archives = require("./lib/archives.js");

// Keep the original viewer entry points and support named ESM imports.
exports.renderHTML = viewer.renderHTML;
exports.renderTable = viewer.renderTable;
exports.renderLeaderboard = viewer.renderLeaderboard;
exports.leaderboardRows = viewer.leaderboardRows;
exports.renderRacerSummary = viewer.renderRacerSummary;
exports.renderRatingHistory = viewer.renderRatingHistory;
exports.profileModel = viewer.profileModel;
exports.renderProfileParts = viewer.renderProfileParts;
exports.renderProfileSection = viewer.renderProfileSection;
exports.renderProfile = viewer.renderProfile;
exports.enhance = viewer.enhance;
exports.measureText = viewer.measureText;
exports.version = viewer.version;
exports._secs = viewer._secs;
exports.normalize = records.normalize;
exports.eventRaces = records.eventRaces;
exports.resultRows = require("./lib/result-rows.js").resultRows;
exports.validate = records.validate;
exports.inspect = records.inspect;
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

const history = require("./lib/history.js");
exports.startHistory = history.startHistory;
exports.appendRevision = history.appendRevision;
exports.atRevision = history.atRevision;
exports.writeHistory = history.writeHistory;
exports.readHistory = history.readHistory;
exports.undoRevision = history.undoRevision;
exports.fingerprint = history.fingerprint;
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
