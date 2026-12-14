// Renders sample ORR files and checks the page has its parts. Usage: node test/render.test.js [file.orr.json ...]
const fs = require("fs"), path = require("path"), V = require("../orr-view.js");
const ex = path.join(__dirname, "../../examples");
const files = process.argv.slice(2).length ? process.argv.slice(2) :
  fs.readdirSync(ex).filter(f => f.endsWith(".orr.json") && !f.includes(".season.") && !f.includes(".entries.")).map(f => path.join(ex, f));
let bad = 0;
for (const f of files) {
  const doc = JSON.parse(fs.readFileSync(f, "utf8")), h = V.renderHTML(doc);
  const heats = (doc.sessions || []).reduce((n, s) => n + (s.heats || []).length, 0), drawn = (h.match(/class="orr-t orr-heat"/g) || []).length;
  const ok = h.startsWith('<div class="orr"') && drawn === heats;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${path.basename(f)}: ${heats} heats, ${drawn} drawn, ${Math.round(h.length / 1024)} KB`);
}
// An incomplete record keeps distinct entrants and a surviving end date.
const assert = require("node:assert/strict");
const partial = {
  orr: "0.4", event: {id: "race1", date_end: "2026-05-12"},
  participants: [{id: "p47"}, {id: "p<48>"}],
  classifications: [{id: "final", kind: "official", published: true,
    entries: [{participant: "p47", position: 1}, {participant: "p<48>", position: 2}]}]
};
const html = V.renderHTML(partial);
assert.ok(html.includes("Unknown participant (p47)"));
assert.ok(html.includes("Unknown participant (p&lt;48&gt;)"));
assert.ok(html.includes("Ended 2026-05-12"));
assert.deepEqual(partial.participants, [{id: "p47"}, {id: "p<48>"}]);

// The viewer's measure labels must match schema/measures.json, the one shared list.
const M = JSON.parse(fs.readFileSync(path.join(__dirname, "../../schema/measures.json"), "utf8"));
for (const m of M.measures) {
  const name = m.name.replace("{n}", "3"), want = m.label.replace("{n}", "3"), got = V.measureText(name);
  if (got !== want) { bad++; console.log(`FAIL measure ${name}: viewer says ${JSON.stringify(got)}, measures.json ${JSON.stringify(want)}`); }
}
console.log(`${bad ? "FAIL" : "ok  "} ${M.measures.length} measure labels checked against schema/measures.json`);
const season = JSON.parse(fs.readFileSync(path.join(ex, "example-league-2026.season.orr.json")));
season.ratings = [{system: "Sample", class: "open", entries: [
  {participant: "ana", values: {skill: {value: 1500, uncertainty: 48, rank: 1}}}
]}];
const page = V.renderHTML(season);
for (const part of ["Standings", "Rounds", "Open 5-inch", "uncertainty 48", "#1", "1500"]) assert.ok(page.includes(part), part);
process.exit(bad ? 1 : 0);
