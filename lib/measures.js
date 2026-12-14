"use strict";

const data = require("../schema/measures.json");
const vocabulary = data.measures.map(row => ({
  ...row, pattern: new RegExp("^" + row.name.replace("{n}", "([0-9]+)") + "$")
}));
const patterns = data.alias_patterns.map(({match, to}) => [new RegExp("^(?:" + match + ")$"), to]);
const normalize = name => String(name).trim().toLowerCase().replace(/[-\s]+/g, "_");

function alias(name) {
  if (typeof name !== "string") return null;
  if (Object.hasOwn(data.aliases, name)) return data.aliases[name];
  const key = normalize(name);
  if (vocabulary.some(row => row.pattern.test(key))) return key;
  if (Object.hasOwn(data.aliases, key)) return data.aliases[key];
  for (const [pattern, to] of patterns) {
    const match = pattern.exec(key);
    if (match) return to.replace("{1}", match[1]);
  }
  return null;
}

// Suggestions are editorial hints only. An approximate match never picks a measure.
function distance(a, b) {
  let row = Array.from({length:b.length + 1}, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++) {
      next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (a[i] === b[j] ? 0 : 1)));
    }
    row = next;
  }
  return row[b.length];
}

function suggest(name) {
  const key = normalize(name);
  if (!key || key.length > 100) return [];
  const variants = [...data.examples, ...Object.keys(data.aliases)]
    .map(input => ({name:alias(input), score:distance(key, normalize(input))}))
    .filter(item => item.score <= Math.max(2, key.length / 2))
    .sort((a, b) => a.score - b.score);
  return [...new Set(variants.map(item => item.name))].slice(0, 3);
}

function measure(name) {
  const canonical = alias(name);
  if (canonical) return canonical;
  const hints = suggest(name);
  throw new TypeError("Unknown ORR measure " + JSON.stringify(name) +
    (hints.length ? ". Check " + hints.join(", ") : ". See schema/measures.json"));
}

function describeMeasure(name) {
  const canonical = measure(name);
  const row = vocabulary.find(item => item.pattern.test(canonical));
  const [, n] = row.pattern.exec(canonical);
  const result = {name:canonical, value:row.value};
  if (n) result.laps = Number(n);
  if (canonical.includes("consecutive")) result.consecutive = true;
  if (canonical.startsWith("best_") && canonical !== "best_lap") {
    result.aggregate = canonical.endsWith("_avg") ? "avg" : "sum";
  }
  return result;
}

module.exports = {alias, suggest, measure, describeMeasure};
