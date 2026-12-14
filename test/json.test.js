"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const {inspect} = require("..");

function checkJSON(text, location) {
  // Preserve the spelling of measurements such as 281.0 during the layout check.
  const tokens = JSON.parse(text, (key, value, context) =>
    typeof value === "number" ? JSON.rawJSON(context.source) : value);
  assert.equal(text, JSON.stringify(tokens, null, 2) + "\n", location);
}

test("examples and schemas use readable two-space JSON", () => {
  for (const dir of ["examples", "schema"]) {
    for (const file of fs.readdirSync(dir, {recursive:true})) {
      if (!file.endsWith(".json")) continue;
      const path = join(dir, file);
      checkJSON(fs.readFileSync(path, "utf8"), path);
    }
  }
});

test("documentation uses readable JSON and valid complete records", () => {
  const guides = fs.readdirSync("spec").filter(f => f.endsWith(".md")).map(f => join("spec", f));
  for (const file of ["README.md", "viewer/README.md", ...guides]) {
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(/^( *)```json\n([\s\S]*?)^\1```/gm)) {
      const location = file + ":" + text.slice(0, match.index).split("\n").length;
      const body = match[2].replace(new RegExp("^" + match[1], "gm"), "");
      checkJSON(body, location);
      const doc = JSON.parse(body);
      if (doc?.orr && !["collection", "racers"].includes(doc.kind)) {
        const {errors, warnings} = inspect(doc);
        assert.deepEqual([...errors, ...warnings], [], location);
      }
    }
  }
});
