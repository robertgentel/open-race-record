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
// The viewer's measure labels must match schema/measures.json, the one shared list.
const M = JSON.parse(fs.readFileSync(path.join(__dirname, "../../schema/measures.json"), "utf8"));
for (const m of M.measures) {
  const name = m.name.replace("{n}", "3"), want = m.label.replace("{n}", "3"), got = V.measureText(name);
  if (got !== want) { bad++; console.log(`FAIL measure ${name}: viewer says ${JSON.stringify(got)}, measures.json ${JSON.stringify(want)}`); }
}
console.log(`${bad ? "FAIL" : "ok  "} ${M.measures.length} measure labels checked against schema/measures.json`);
process.exit(bad ? 1 : 0);
