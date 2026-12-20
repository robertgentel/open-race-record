"use strict";

const {normalize} = require("./records.js");

function resultRows(doc, classificationId) {
  const race = normalize(doc);
  if ((race.kind ?? "race") !== "race") throw new TypeError("Expected an ORR race");
  const table = race.classifications?.find(row => row.id === classificationId);
  if (!table) throw new TypeError(`Unknown classification ${JSON.stringify(classificationId)}`);
  if ((table.scope ?? "participant") !== "participant" || table.entries.some(entry => entry.participant === undefined)) {
    throw new TypeError(`Expected participant entries in classification ${JSON.stringify(classificationId)}`);
  }

  const unnamed = new Set(race.participants.filter(person => person.unnamed === true).map(person => person.id));
  return table.entries.map(({participant, position, status}) => {
    const row = unnamed.has(participant)
      ? {participant:null, unnamed:true, placeKey:JSON.stringify([race.event.id, table.id, participant])}
      : {participant};
    if (position !== undefined) row.position = position;
    if (status !== undefined) row.status = status;
    return row;
  });
}

module.exports = {resultRows};
