"use strict";

const {normalizeMember} = require("./records.js");
const {hasRules} = require("./rule-checks.js");
const {resolveRules} = require("./rules.js");
const {activeEvents,checkMissing} = require("./season-checks.js");
const {checkDivisionSources} = require("./divisions.js");
const {fingerprint} = require("./fingerprint.js");
const {verifyHistory} = require("./legacy-history.js");

// The caller retains the original collection. Return only the chosen inputs,
// never private history, to a calculation or worker.
async function selectRevisions({season,races,histories=[],rules=[],missingRaces=[]}, selections=[]) {
  // Capture the entire calculation input before verification yields.
  ({season,races,histories,rules,missingRaces,selections}=structuredClone(
    {season,races,histories,rules,missingRaces,selections}));
  if (!Array.isArray(missingRaces)) throw Error("Expected missingRaces array");
  const events=new Set();
  const key = ({kind,id})=>JSON.stringify([kind,id]);
  function unique(rows) {
    const map=new Map();
    for (const row of rows) {
      if (map.has(key(row))) throw Error("Repeated revision target: "+row.id);
      map.set(key(row),row);
    }
    return map;
  }
  const available=unique(histories), requested=unique(selections);
  const revisions=[], seen=new Set();
  async function pick(record,kind,id) {
    const k=key({kind,id});
    if (seen.has(k)) throw Error("Repeated record: "+id);
    seen.add(k);
    const item=available.get(k), selection=requested.get(k);
    if (!item) {
      if (selection) throw Error("No history for "+id);
      return record;
    }
    const revision=selection ? selection.revision : item.head;
    if (typeof revision!=="string") throw Error("Missing revision for "+id);
    const collect=kind==="season" && missingRaces.length ? doc=>activeEvents(doc,events) : undefined;
    const chosen=await verifyHistory({record,history:item.history,head:item.head},revision,collect);
    revisions.push({kind,id,revision});
    requested.delete(k);
    available.delete(k);
    return chosen;
  }
  const chosenSeason=await pick(season,"season",(season.calendar ?? season.series).id+"/"+season.season.id);
  const selected=[];
  for (const input of races) {
    const race=input && Object.hasOwn(input,"results") ? normalizeMember(input) : input;
    selected.push(await pick(race,"race",race.event.id));
  }
  if (available.size || requested.size) throw Error("Missing revision target");
  const records={season:chosenSeason,races:selected};
  checkDivisionSources(chosenSeason,selected);
  if (missingRaces.length) {
    const active=activeEvents(chosenSeason);
    for (const event of active) events.add(event);
    checkMissing(missingRaces,events,new Set(selected.map(r=>r.event.id)),false);
    const gaps=missingRaces.filter(item=>active.has(item.event));
    if (gaps.length) records.missingRaces=gaps;
  }
  // In-memory callers also use minimal records. Rule resolution applies only
  // to documents carrying a reference in the selected revision.
  const matches=await resolveRules([chosenSeason,...selected].filter(hasRules),rules);
  const editions=[...new Set(matches.map(m=>m.rule))];
  return {...records,...(editions.length && {rules:editions}),revisions,content:await fingerprint(records)};
}

module.exports={selectRevisions};
