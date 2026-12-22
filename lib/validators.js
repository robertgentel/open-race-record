"use strict";

// Where the checks find their validators. compiler.js supplies them for the
// ordinary entry points and data-precompiled.js supplies ready-made ones.
const recordKinds = new Set(["rules", "race", "changes", "history", "event", "catalogue", "interpretation", "racers",
  "season", "entries", "leaderboard", "profile", "collection"]);

let ready, compiler;
function useCompiler(supplier) { compiler = supplier; }
function usePrecompiled(validators) { ready = validators; }

// Ready-made validators win when an application loads both entry points,
// because one of its pages may not be able to compile.
function validator(name) {
  if (ready) return Object.hasOwn(ready, name) ? ready[name] : undefined;
  if (!compiler) throw new Error("Load the library through open-race-record/data");
  return compiler.get(name);
}
const inlineCompiler = () => compiler?.inline();

module.exports = {recordKinds, useCompiler, usePrecompiled, validator, inlineCompiler};
