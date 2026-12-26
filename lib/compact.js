"use strict";

// Embedded verbatim in the offline viewer by tools/sync.js.
function expandFinish(doc) {
  if (typeof doc?.orr !== "string" || !/^0\.(?:[6-9]|[1-9]\d)$/.test(doc.orr)) return doc;
  if ((doc.kind ?? "race") !== "race" || !Object.hasOwn(doc,"results")) return doc;
  function keys(row, allowed, label) {
    if (!row || typeof row !== "object" || Array.isArray(row)) throw Error("Expected " + label);
    for (const key of Object.keys(row)) {
      if (!allowed.includes(key)) throw Error(label + ": unexpected " + key);
    }
  }
  keys(doc, ["orr","kind","id","date","name","sport","sources","published","evidence","results","note"], "compact race");
  if (!Array.isArray(doc.results) || !doc.results.length) throw Error("Expected at least one result");
  const {id = "local", date, name, sport, sources, note, evidence, published = false} = doc;
  const participants = [], refs = new Set();
  const entries = doc.results.map((row, index) => {
    const label = "Result " + (index + 1);
    keys(row, ["name","callsign","ref","position","status","lap_count","total_time","gap","interval","points","note"], label);
    const {name, callsign, ref, ...result} = row;
    if (![name,callsign,ref].some(v => typeof v === "string" && v.trim())) throw Error(label + ": missing identity");
    if (ref !== undefined && refs.has(ref)) throw Error(label + ": duplicate ref");
    if (ref !== undefined) refs.add(ref);
    if (result.position === undefined && result.status === undefined) throw Error(label + ": missing position or status");
    const participant = "p" + (index + 1);
    participants.push({id:participant, ...(name !== undefined && {name}), ...(callsign !== undefined && {callsign}),
      ...(ref !== undefined && {ref})});
    return {participant, ...result};
  });
  const event = {id};
  for (const [key,value] of Object.entries({name,date,sport,sources})) if (value !== undefined) event[key] = value;
  const early = Number(doc.orr.slice(2)) < 15;
  if (early) {
    return {orr:doc.orr,kind:"race",event,participants,
      classifications:[{id:"finish",kind:"finish",published,...(evidence !== undefined && {evidence}),entries}],
      ...(note !== undefined && {note})};
  }
  if (note !== undefined) event.note = note;
  const {results, ...raceEvidence} = evidence ?? {};
  const finish = {id:"finish",kind:"finish",published,entries};
  if (results !== undefined) finish.evidence = {results};
  return {orr:doc.orr,kind:"race",event,participants,classifications:[finish],
    ...(Object.keys(raceEvidence).length && {evidence:raceEvidence})};
}

module.exports = {expandFinish};
