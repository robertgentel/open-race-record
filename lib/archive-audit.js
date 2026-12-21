"use strict";

const {recordSources} = require("./archive-checks.js");
const {parse} = require("./records.js");
const {fingerprint} = require("./fingerprint.js");
const {offlineLinks,recordId} = require("./offline-links.js");
const {eventGraph} = require("./events.js");
const {collectRules, resolveTargets} = require("./rules.js");
const {hasRules} = require("./rule-checks.js");
const {manifestPath} = require("./zip.js");

// File integrity alone cannot tell whether a saved calculation can still
// be traced. Index only verified revision IDs and canonical content hashes.
function archiveAudit(files) {
  const evidence = new Map(), roots = new Map(), histories = new Map();
  const issues = new Set(), inputs = [], priorRules = [], citations = new Map();

  function cite(path, root, doc) {
    for (const item of recordSources(doc)) {
      if (!item.file) continue;
      const file = root + item.file;
      const key = JSON.stringify([path,file,item.sha256]);
      citations.set(key, {path,file,hash:item.sha256});
    }
  }

  function history(path, root) {
    const editions = new Map();
    histories.set(path, editions);
    return (doc, revision, content) => {
      if (editions.size) {
        cite(path, root, doc);
        if (hasRules(doc)) collectRules(priorRules,doc,path);
      }
      editions.set(revision,content);
    };
  }

  async function check(records) {
    for (const issue of await offlineLinks(records)) issues.add(issue);
    // Single-record history bundles can have external event references.
    if ([...records.values()].some(doc => doc.kind === "event")) {
      try { eventGraph(records.values()); } catch (error) { issues.add(error.message); }
    }
    if (priorRules.length) {
      const rules = [...records.values()].filter(doc => doc.kind === "rules");
      try { await resolveTargets(priorRules,rules); } catch (error) { issues.add(error.message); }
    }
    const byId = new Map(), hashes = new Map();
    for (const [path, doc] of records) {
      const id = recordId(doc);
      if (id !== undefined) {
        const key = (doc.kind ?? "race") + ":" + id;
        byId.set(key, byId.has(key) ? null : path);
      }
      cite(path, roots.get(path), doc);
    }
    for (const {path,file,hash} of citations.values()) {
      const item = evidence.get(file);
      if (!item) issues.add(path + ": missing local evidence " + file);
      else if (hash && hash !== item.sha256) issues.add(path + ": changed evidence " + file);
    }

    async function pin(path, {kind,id,fingerprint:expected,revision}) {
      const key = kind + ":" + id;
      const target = byId.get(key);
      let status = target === null ? "ambiguous" : "missing";
      if (target) {
        const editions = histories.get(target);
        const head = editions?.keys().next().value;
        if (!hashes.has(target)) {
          // Compact documents are expanded for display. Catalogue fingerprints
          // cover the supplied JSON. Partitioned documents use their assembly.
          const doc = target.split("/").at(-1) === manifestPath ? records.get(target) : parse(files.get(target));
          hashes.set(target, await fingerprint(doc));
        }
        if (hashes.get(target) === expected && (!revision || revision === head)) status = "current";
        else if (editions && (revision ? editions.get(revision) === expected :
            [...editions.values()].includes(expected))) status = "historical";
        else status = "unresolved";
      }
      inputs.push({path,kind,id,fingerprint:expected,...(revision && {revision}),status});
      if (!["current","historical"].includes(status)) issues.add(path + ": " + status + " input " + key);
    }

    for (const [path, doc] of records) {
      if (doc.kind === "leaderboard") for (const input of doc.calculation?.inputs ?? []) await pin(path,input);
      if (doc.kind === "interpretation" && doc.about.content) {
        const {race,season,content,revision} = doc.about;
        const id = race ?? (typeof season === "string" ? season : season && season.calendar + "/" + season.season);
        if (id) await pin(path,{kind:race ? "race" : "season",id,fingerprint:content,revision});
        else issues.add(path + ": source fingerprint has no race or season identity");
      }
      if (doc.kind === "catalogue") for (const {snapshot} of doc.races) {
        if (snapshot) await pin(path,{kind:"race",id:snapshot.event,...snapshot});
      }
    }
    return {issues:[...issues], inputs, evidence:[...evidence].map(([path,{visibility}]) => ({path,visibility}))};
  }
  return {roots,evidence,history,check};
}

module.exports = {archiveAudit};
