"use strict";

const versions = Object.freeze(["0.4", "0.5", "0.6", "0.7", "0.8", "0.9", "0.10", "0.11", "0.12", "0.13", "0.14", "0.15"]);
const latest = versions.at(-1);

function minor(version) {
  return typeof version === "string" && /^0\.(0|[1-9]\d*)$/.test(version) ? Number(version.slice(2)) : NaN;
}

function supports(version, since = 4) {
  return versions.includes(version) && minor(version) >= since;
}

module.exports = {versions, latest, minor, supports};
