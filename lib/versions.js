"use strict";

// Visit only format-owned locations. User extensions and arbitrary JSON may use
// identical names. Never rewrite the original document under a hash or signature.
const fields = require("../schema/legacy-fields.json");

function visit(value, path, rename) {
  if (path.length === 0) {
    if (value && typeof value === "object" && !Array.isArray(value)) rename(value);
    return;
  }
  const [key, ...rest] = path;
  if (key === "*") {
    if (Array.isArray(value)) for (const child of value) visit(child, rest, rename);
  } else if (value && Object.hasOwn(value,key)) visit(value[key], rest, rename);
}

function current(input) {
  const legacy = input.orr === "0.4";
  if (!legacy && !["0.5","0.6"].includes(input.orr)) throw Error("Unsupported ORR record version");
  if (legacy && input.kind === "catalogue") throw Error("Catalogues require ORR 0.5");
  if (legacy && input.kind === "racers") throw Error("Racer registries require ORR 0.5");
  const doc = legacy ? structuredClone(input) : input;
  const kind = doc.kind ?? "race";
  if (legacy && Object.hasOwn(doc,"rulings") && ["race","season"].includes(kind)) {
    throw Error("Rulings require ORR 0.5");
  }
  if (legacy) doc.orr = "0.5";
  for (const [path,aliases] of Object.entries(fields[kind] ?? {})) {
    visit(doc,path ? path.split("/") : [], obj => {
      // 'series' is the old calendar key and the new list key. Move old
      // keys as a group, independent of the order of properties in JSON.
      const moves = [];
      for (const [old,key] of Object.entries(aliases)) {
        if (legacy && !Object.hasOwn(aliases,key) && Object.hasOwn(obj,key))
          throw Error(key+" requires ORR 0.5");
        if (!Object.hasOwn(obj,old)) continue;
        if (legacy) moves.push([old,key,obj[old]]);
        else if (old.startsWith("x-")) throw Error("Use "+key+" instead of "+old+" in ORR 0.5");
      }
      for (const [old] of moves) delete obj[old];
      for (const [,key,value] of moves) obj[key] = value;
    });
  }
  return doc;
}

module.exports = {current};
