"use strict";

const {current}=require("./versions.js");
const {validate} = require("./records.js");
const {fingerprint} = require("./history.js");
const {bindings, field} = require("./rule-checks.js");

function checked(doc) {
  const {valid,errors}=validate(doc);
  if (!valid) throw new TypeError(errors.join("\n"));
}

async function ruleReference(doc) {
  checked(doc);
  if (doc.kind !== "rules") throw new TypeError("Expected rules file");
  return {id:doc.id,version:doc.version,content:await fingerprint(doc)};
}

// No network, dynamically loaded code or implicit version selection.
async function resolveRules(records, rules=[]) {
  if (!Array.isArray(records) || !Array.isArray(rules)) throw new TypeError("Expected record and rule arrays");
  const key = ref => JSON.stringify([ref.id,ref.version]);
  const index=new Map(), result=[];
  // Capture just the references and any inline scoring before the first await.
  // Large timing records can contain hundreds of thousands of laps.
  const targets=[];
  for (const [record,doc] of records.entries()) {
    checked(doc);
    for (const [target,path,profile] of bindings(current(doc))) {
      if (Object.hasOwn(target,field)) targets.push({record,path,profile,ref:structuredClone(target[field]),
        scoring:path==="season" || path.startsWith("series/") ? structuredClone(target.scoring) : undefined});
    }
  }
  const copies=structuredClone(rules);
  for (const rule of copies) {
    const pin=await ruleReference(rule);
    if (index.has(key(pin))) throw Error("Duplicate rules edition: "+pin.id+" "+pin.version);
    index.set(key(pin),{rule,content:pin.content});
  }
  for (const {record,path,profile,ref,scoring} of targets) {
    const item=index.get(key(ref));
    if (!item) throw Error("Missing rules edition: "+ref.id+" "+ref.version);
    const {rule,content}=item;
    if (content !== ref.content) throw Error("Changed rules content: "+ref.id+" "+ref.version);
    if (!rule.profile.startsWith("x-") && profile && !profile.includes(rule.profile)) throw Error("Wrong rule profile for "+path);
    if (scoring && await fingerprint(scoring) !== await fingerprint(rule.parameters)) {
      throw Error("Inline scoring conflicts with referenced rules");
    }
    result.push({record,path,rule});
  }
  return result;
}

module.exports={ruleReference,resolveRules};
