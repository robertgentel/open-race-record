// Ship one offline gallery. Each example uses the same public data as the viewer.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const template = require("./viewer-shell")(read("tools/gallery.html.in"),"gallery");
const files = new Set(Array.from(template.matchAll(/file: "([a-z0-9.-]+\.orr\.json)"/g), m => m[1]));
if (!files.size) throw Error("No gallery records");
const examples = Array.from(files, file => {
  if (file.endsWith(".entries.orr.json")) throw Error("Private registration file");
  const text = read("examples/" + file);
  const record = JSON.parse(text);
  if (!["race", "profile", "leaderboard"].includes(record.kind)) throw Error("Unexpected gallery record " + file);
  return '<script type="application/json" id="' + file + '">' + text.replaceAll("<", "\\u003c") + '</script>';
});
const html = template
  .replace("/* viewer styles */", () => read("viewer/orr.css"))
  .replace("/* component code */", () => read("viewer/orr-components.js").replace(/<\/script/gi, "<\\/script"))
  .replace("<!-- public records -->", () => examples.join("\n"));
const output = "viewer/components.html";
if (process.argv.includes("--check")) {
  if (html !== read(output)) throw Error("Refresh the gallery with node tools/build-gallery.js");
} else {
  fs.writeFileSync(path.join(root, output), html);
}
