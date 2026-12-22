"use strict";

// The viewer displays files it has not validated, so any value of any type
// may hold markup. Replace every primitive in every example and look for it.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const viewer = require("open-race-record/viewer");

const payload = "\"'><b data-injected>";
const structural = new Set(["orr", "kind", "id", "participant", "class", "session", "status", "view"]);
const files = [...fs.readdirSync("examples").map(name => "examples/" + name),
  ...fs.readdirSync("examples/rules").map(name => "examples/rules/" + name),
  ...fs.readdirSync("examples/harbor-festival").map(name => "examples/harbor-festival/" + name)]
  .filter(name => name.endsWith(".json") && !/\.(entries|changes)\.orr\.json$|trail/.test(name));

function poison(value, mode, key) {
  if (Array.isArray(value)) return value.map(item => poison(item, mode, key));
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, poison(item, mode, name)]));
  if (mode === "numbers") return typeof value === "number" ? payload : value;
  if (mode === "text") return typeof value === "string" && !structural.has(key) ? value + payload : value;
  return typeof value === "string" && key !== "orr" && !(key === "kind") ? value + payload : value;
}

for (const mode of ["numbers", "text", "identifiers"]) {
  test("no " + mode + " in a record can add markup", () => {
    let rendered = 0;
    for (const file of files) {
      const doc = poison(JSON.parse(fs.readFileSync(file, "utf8")), mode);
      for (const options of [{}, {link:target => "#" + target.id, compactLaps:true, lapNumbers:true}]) {
        let html;
        // Refusing a malformed record is fine. Displaying its markup is not.
        try { html = viewer.renderHTML(doc, options); } catch { continue; }
        rendered++;
        assert.equal(html.includes("<b data-injected"), false, file);
      }
    }
    assert.ok(rendered > files.length, rendered + " of " + files.length * 2);
  });
}

// A field can also hold a value of another type. Try each field on its own,
// because a record with every value replaced is refused before it is displayed.
test("a value of an unexpected type cannot add markup", () => {
  const shapes = [{length:payload}, [payload], {name:payload,value:payload,id:payload}, {[payload]:1}];
  const seen = new Set();
  let rendered = 0;
  const visit = (doc, node, path, file) => {
    for (const key of Object.keys(node)) {
      const original = node[key], where = Array.isArray(node) ? path + "[]" : path + "/" + key;
      if (!seen.has(where)) {
        seen.add(where);
        for (const shape of shapes) {
          node[key] = shape;
          let html = "";
          try { html = viewer.renderHTML(doc); rendered++; } catch { /* Refusing it is fine. */ }
          assert.equal(html.includes("<b data-injected"), false, file + " " + where);
        }
        node[key] = original;
      }
      if (original && typeof original === "object") visit(doc, original, where, file);
    }
  };
  for (const file of files) {
    const doc = JSON.parse(fs.readFileSync(file, "utf8"));
    visit(doc, doc, doc.kind ?? "race", file);
  }
  assert.ok(seen.size > 500 && rendered > seen.size, rendered + " of " + seen.size);
});

const people = [{id:"a", callsign:"Kite"}];

test("the stop count needs a list of stops", () => {
  const heat = pit_stops => viewer.renderTable({kind:"heat", entries:[{participant:"a", position:1, pit_stops}]}, {participants:people});
  assert.match(heat([{lap:1}, {lap:3}]), /data-orr-column="stops"[^>]*>2</);
  for (const value of [{length:payload}, {length:2}, "text", []]) assert.equal(heat(value).includes("stops"), false);
});

test("a long measure label renders quickly and a short one loses its unit", () => {
  const page = measure_label => viewer.renderHTML({orr:"0.11", event:{id:"e"}, participants:people, classifications:[
    {id:"q", kind:"qualifying", measure_label, entries:[{participant:"a", position:1, mark:9}]},
    {id:"f", kind:"finish", entries:[{participant:"a", position:1}]}]});
  assert.match(page("best lap (seconds)"), />Best lap</);
  const started = performance.now();
  page(" (".repeat(100000));
  assert.ok(performance.now() - started < 2000);
});
