// Preview a flat event package locally. Check every byte and identity used
// for navigation. Full schema and history validation stay in the Node tools.
async function openEvents(manifest, files) {
  const records = new Map(), seen = new Set();
  const invalid = () => { throw Error("Invalid event collection"); };
  if (manifest.kind !== "collection" || !numbers.supports(manifest.orr, 10) || !manifest.id ||
      manifest.files.length + 1 !== files.size) invalid();
  const parse = require("./records.js").parse;
  for (const item of manifest.files) {
    const bytes = files.get(item.path);
    if (!bytes || item.path === zip.manifestPath || seen.has(item.path) || item.url !== undefined ||
        await zip.digest(bytes) !== item.sha256) throw Error("Missing or changed file: " + item.path);
    seen.add(item.path);
    if (item.kind === "evidence") {
      if (!item.path.startsWith("evidence/") || item.path.endsWith(".orr.json") ||
          !["private","public"].includes(item.visibility)) invalid();
      continue;
    }
    const doc = parse(bytes);
    const kind = doc.kind ?? "race";
    if (kind === "entries") throw Error("Private entries cannot be shared in a collection");
    if (kind === "collection" || kind === "history") throw Error("Open nested collections and histories separately");
    if (kind !== item.kind || !numbers.supports(doc.orr) ||
        numbers.minor(doc.orr) > numbers.minor(manifest.orr)) invalid();
    if (kind === "event") {
      if (!numbers.supports(doc.orr, 10) || !doc.id || doc.id !== item.id || !doc.name ||
          (doc.members !== undefined && !Array.isArray(doc.members))) invalid();
      for (const ref of doc.members ?? []) {
        if (!["race","event"].includes(ref?.kind) || typeof ref.id !== "string" || !ref.id) invalid();
      }
      eventChecks(doc, (_, reason) => { throw Error(reason); });
    }
    if (kind === "race" && (!item.id || (doc.results ? doc.id : doc.event?.id) !== item.id)) invalid();
    records.set(item.path, doc);
  }
  const expanded = Array.from(records.values(), doc => doc.results ? expandFinish(doc) : doc);
  const {roots} = eventGraph(expanded);
  return {records, roots};
}

function showEvents(out, screen, {records, roots}) {
  const paths = Array.from(records.keys());
  const rootPaths = paths.filter(path => records.get(path).kind === "event" && roots.includes(records.get(path).id));
  const stack = [];
  function render(path) {
    screen.clear();
    if (path === undefined) {
      document.title = "Events · Open Race Record";
      for (const root of rootPaths) {
        const button = document.createElement("button");
        button.textContent = records.get(root).name;
        button.onclick = () => { stack.push(undefined); render(root); };
        out.append(button);
      }
      return;
    }
    screen.render(JSON.stringify(records.get(path), null, 2), {
      records, link:child => "#orr-member-" + paths.indexOf(child.path)
    });
    if (records.get(path).kind === "event") {
      for (const link of out.querySelectorAll('a[href^="#orr-member-"]')) {
        link.onclick = e => {
          e.preventDefault();
          stack.push(path);
          render(paths[Number(link.getAttribute("href").slice("#orr-member-".length))]);
        };
      }
    }
    if (stack.length) {
      const back = document.createElement("button");
      back.textContent = "← " + (records.get(stack.at(-1))?.name ?? "All events");
      back.onclick = () => render(stack.pop());
      out.prepend(back);
    }
  }
  render(rootPaths.length === 1 ? rootPaths[0] : undefined);
}
