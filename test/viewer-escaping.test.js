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
