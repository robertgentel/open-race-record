"use strict";

const {hasRules} = require("./rule-checks.js");
const {resolveRules} = require("./rules.js");
const {atRevision,fingerprint} = require("./history.js");

// The caller retains the original collection. Return only the chosen inputs,
// never private history, to a calculation or worker.
async function selectRevisions({season,races,histories=[],rules=[]}, selections=[]) {
  season=structuredClone(season); races=structuredClone(races); histories=structuredClone(histories); selections=structuredClone(selections);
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
    const chosen=await atRevision({record,history:item.history,head:item.head},revision);
    revisions.push({kind,id,revision});
    requested.delete(k);
    available.delete(k);
    return chosen;
  }
  const chosenSeason=await pick(season,"season",(season.calendar ?? season.series).id+"/"+season.season.id);
  const selected=[];
  for (const race of races) selected.push(await pick(race,"race",race.event.id));
  if (available.size || requested.size) throw Error("Missing revision target");
  const records={season:chosenSeason,races:selected};
  // In-memory callers also use minimal records. Rule resolution applies only
  // to documents carrying a reference in the selected revision.
  const matches=await resolveRules([chosenSeason,...selected].filter(hasRules),rules);
  const editions=[...new Set(matches.map(m=>m.rule))];
  return {...records,...(editions.length && {rules:editions}),revisions,content:await fingerprint(records)};
}

module.exports={selectRevisions};
