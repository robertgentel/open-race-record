// Shared controls for the standalone page and offline demo.
const ORRFile = (() => {
  "use strict";
  // Format parsed JSON from the original tokens. Even large IDs and trailing
  // decimal zeros survive. User strings are always inserted as plain text.
  function showJSON(code, text) {
    const fragment = document.createDocumentFragment();
    // Avoid a separate DOM element for every token in large timing exports.
    const highlight = text.length < 500000;
    const chunks = [];
    function append(value, tag) {
      if (!highlight) chunks.push(value);
      else if (!tag) fragment.append(value);
      else {
        const node = document.createElement(tag);
        node.textContent = value;
        fragment.append(node);
      }
    }
    let depth = 0;
    // Bound indentation for unusually deep extension payloads.
    const line = () => "\n" + "  ".repeat(Math.min(depth, 64));
    for (const [token, key] of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|\{\s*\}|\[\s*\]|[{}[\],:]|[^\s{}[\],:"]+/g)) {
      if (token === "{" || token === "[") {
        depth++;
        append(token + line());
      } else if (token === "}" || token === "]") {
        depth--;
        append(line() + token);
      } else if (token === ",") {
        append("," + line());
      } else if (token.startsWith("{") || token.startsWith("[")) {
        append(token.trim().replace(/\s+/g, ""));
      } else {
        append(key ? token.slice(0, -key.length) : token, key ? "b" : token.startsWith('"') ? "span" : "i");
        if (key) append(": ");
      }
    }
    code.replaceChildren(highlight ? fragment : chunks.join(""));
  }

  function attach(out, code, toggle) {
    let source = "";
    const preview = toggle.querySelector("#preview");
    const json = toggle.querySelector("#source");
    function view(raw) {
      if (raw && !code.hasChildNodes()) showJSON(code, source);
      code.hidden = !raw;
      out.hidden = raw;
      preview.setAttribute("aria-pressed", String(!raw));
      json.setAttribute("aria-pressed", String(raw));
    }
    preview.onclick = () => view(false);
    json.onclick = () => view(true);
    function clear() {
      source = "";
      toggle.hidden = true;
      code.replaceChildren();
      out.replaceChildren();
      view(false);
    }
    function render(text) {
      if (!text.trim()) throw Error("The file is empty.");
      const doc = JSON.parse(text);
      if (doc?.kind === "entries") throw Error("Entries contain private registration details. Open a public race record instead.");
      if (!doc?.orr || !(["season", "rules", "interpretation", "catalogue", "racers"].includes(doc.kind) ||
          ((doc.event || (doc.orr === "0.6" && doc.results)) && (doc.kind === "race" || doc.kind == null)))) {
        throw Error("Choose an ORR race, season, catalogue, racers, rules or interpretation file.");
      }
      out.innerHTML = ORRView.renderHTML(doc);
      ORRView.enhance(out);
      document.title = (doc.event?.name || doc.calendar?.name || doc.series?.name || doc.name || "Race") + " · Open Race Record";
      source = text;
      toggle.hidden = false;
      return doc;
    }
    return {clear, render};
  }
  return {attach};
})();
