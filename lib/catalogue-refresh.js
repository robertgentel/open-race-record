"use strict";

const {minor} = require("./version-numbers.js");

const {raceClassNames} = require("./race-identity.js");

function createCatalogueRefresh({fingerprint, normalize, upgrade, validate}) {
  async function catalogueSnapshot(record, {revision} = {}) {
    if (revision !== undefined && (typeof revision !== "string" || !/^[0-9a-f]{64}$/u.test(revision))) {
      throw Error("Expected a verified revision fingerprint");
    }
    const early = record?.orr === "0.2" || record?.orr === "0.3";
    const race = early ? upgrade(record) : normalize(record);
    if ((race.kind ?? "race") !== "race") throw Error("Expected an ORR race record");

    let heats = 0;
    let lapTimes = 0;
    const sessions = race.sessions ?? [];
    for (const session of sessions) {
      for (const heat of session.heats ?? []) {
        heats += 1;
        for (const entrant of heat.entries) lapTimes += entrant.laps?.length ?? 0;
      }
    }

    const {id, name, date} = race.event;
    const classes = raceClassNames(race.classes);
    return {
      event: id,
      ...(minor(race.orr) >= 8 && race.event.ids !== undefined && {ids: structuredClone(race.event.ids)}),
      ...(classes.length > 0 && {classes}),
      ...(name !== undefined && {name}),
      ...(date !== undefined && {date}),
      fingerprint: await fingerprint(record),
      ...(revision !== undefined && {revision}),
      participants: race.participants.length,
      sessions: sessions.length,
      heats,
      lap_times: lapTimes,
      classifications: race.classifications?.length ?? 0,
      ...(race.evidence !== undefined && {evidence: structuredClone(race.evidence)}),
    };
  }

  async function refreshCatalogue(catalogue, records, {partial = false} = {}) {
    if (catalogue?.kind !== "catalogue") throw Error("Expected an ORR catalogue");
    const {valid, errors} = validate(catalogue);
    if (!valid) throw Error(`Invalid catalogue: ${errors.join("\n")}`);

    const result = structuredClone(catalogue);
    const entries = new Map(result.races.map(entry => [entry.id, entry]));
    const refreshed = new Set();
    for await (const [id, {record, revision}] of records) {
      const entry = entries.get(id);
      if (!entry) throw Error(`Unknown catalogue entry ${JSON.stringify(id)}`);
      if (!entry.record) throw Error(`Catalogue entry ${id} has no record link`);
      if (refreshed.has(id)) throw Error(`Catalogue entry ${id} was supplied more than once`);

      try {
        const snapshot = await catalogueSnapshot(record, {revision});
        if (minor(result.orr) < 8) delete snapshot.ids;
        if (minor(result.orr) < 9) delete snapshot.classes;
        const audit = entry.snapshot?.audit;
        if (audit && audit.fingerprint === snapshot.fingerprint && audit.revision === snapshot.revision) {
          snapshot.audit = audit;
        }
        entry.snapshot = snapshot;
        refreshed.add(id);
      } catch (error) {
        throw Error(`Catalogue entry ${id}: ${error.message}`);
      }
    }
    if (!partial) {
      for (const entry of result.races) {
        if (!refreshed.has(entry.id)) delete entry.snapshot;
      }
    }
    const checked = validate(result);
    if (!checked.valid) throw Error(`Invalid refreshed catalogue: ${checked.errors.join("\n")}`);
    return result;
  }

  return {catalogueSnapshot, refreshCatalogue};
}

module.exports = {createCatalogueRefresh};
