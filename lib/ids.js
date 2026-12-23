"use strict";

// This file loads nothing else. The advice it serves is in spec/orr.md under "IDs that say nothing".

const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

// A new ID that says nothing about who or what it names: 20 characters, 100 random bits.
// Make it once and store it. For a `ref`, put the publisher's own prefix first: "example:" + newId().
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, byte => ALPHABET[byte & 31]).join("");
}

// One spelling for comparing a name with an ID: letters and digits only, accents removed, lower case.
const slug = text => String(text).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

// Participants and racers whose `id` or `ref` spells their own name or callsign.
// Not part of validation: nothing here makes a record invalid or adds a warning to inspect().
function idsFromNames(record) {
  const found = [];
  for (const list of ["participants", "racers"]) {
    if (!Array.isArray(record?.[list])) continue;
    for (const item of record[list]) {
      if (item === null || typeof item !== "object") continue;
      const names = [["name", item.name], ["callsign", item.callsign]];
      for (const alias of Array.isArray(item.aliases) ? item.aliases : []) {
        names.push(["name", alias?.name], ["callsign", alias?.callsign]);
      }
      for (const member of ["id", "ref"]) {
        if (typeof item[member] !== "string") continue;
        const id = slug(item[member]);
        const from = names.find(([, name]) => typeof name === "string" && slug(name).length >= 4 && id.includes(slug(name)));
        if (from) found.push({list, id:item.id, member, from:from[0]});
      }
    }
  }
  return found;
}

module.exports = {newId, idsFromNames};
