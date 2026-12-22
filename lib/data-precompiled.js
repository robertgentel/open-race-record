"use strict";

// The same API as ./data for pages and workers that forbid generated code.
let validators;
try { validators = require("./precompiled.js"); }
catch (error) {
  if (error.code !== "MODULE_NOT_FOUND") throw error;
  throw new Error("The published package includes the prebuilt validators. In a checkout run npm run precompile first.");
}
require("./validators.js").usePrecompiled(validators);
module.exports = require("./data.js");
