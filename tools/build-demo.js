// Build a single offline page from the same viewer and files used in the tests.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const template = read("tools/demo.html.in");
const examples = {};
for (const [, src] of template.matchAll(/data-src="([^"]+)"/g)) {
  const text = read("demo/" + src);
  const doc = JSON.parse(text);
  if (!doc.event && doc.kind !== "season") throw Error("Expected a race or season: " + src);
  examples[src] = text;
}
const html = template
  .replace("/* viewer styles */", () => read("viewer/orr-view.css"))
  .replace("/* viewer code */", () => read("viewer/orr-view.js").replace(/<\/script/gi, "<\\/script"))
  .replace("EXAMPLES", () => JSON.stringify(examples).replaceAll("<", "\\u003c"));
if (process.argv.includes("--check")) {
  if (html !== read("demo/index.html")) throw Error("Refresh the demo with npm run demo");
} else fs.writeFileSync(path.join(root, "demo/index.html"), html);
