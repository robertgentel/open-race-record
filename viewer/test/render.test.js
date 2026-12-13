// Renders sample ORR files and checks the page has its parts. Usage: node test/render.test.js [file.orr.json ...]
const fs = require("fs"), path = require("path"), V = require("../orr-view.js");
const ex = path.join(__dirname, "../../examples");
const files = process.argv.slice(2).length ? process.argv.slice(2) :
  fs.readdirSync(ex).filter(f => f.endsWith(".orr.json") && !f.includes(".season.")).map(f => path.join(ex, f));
let bad = 0;
for (const f of files) {
  const doc = JSON.parse(fs.readFileSync(f, "utf8")), h = V.renderHTML(doc);
  const heats = (doc.sessions || []).reduce((n, s) => n + (s.heats || []).length, 0), drawn = (h.match(/class="orr-t orr-heat"/g) || []).length;
  const ok = h.startsWith('<div class="orr"') && drawn === heats;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${path.basename(f)}: ${heats} heats, ${drawn} drawn, ${Math.round(h.length / 1024)} KB`);
}
process.exit(bad ? 1 : 0);
