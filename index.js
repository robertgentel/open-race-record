"use strict";

const viewer = require("./viewer/orr-view.js");
const records = require("./lib/records.js");
const archives = require("./lib/archives.js");

// Keep the original viewer entry points and support named ESM imports.
exports.renderHTML = viewer.renderHTML;
exports.enhance = viewer.enhance;
exports.measureText = viewer.measureText;
exports.version = viewer.version;
exports._secs = viewer._secs;
exports.validate = records.validate;
exports.read = records.read;
exports.write = records.write;
exports.declareExtension = records.declareExtension;
exports.getExtension = records.getExtension;
exports.readSeason = archives.readSeason;
exports.writeSeason = archives.writeSeason;
