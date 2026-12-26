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

  const raceWindows = new WeakMap();

  function enhanceRace(box, win) {
    const doc = box.ownerDocument;
    const results = box.querySelector("[data-orr-results]");
    const racers = box.querySelector("[data-orr-racers]");
    const extra = box.querySelector("[data-orr-race-extra]");
    const current = box.querySelector("[data-orr-current]");
    const classSections = box.querySelectorAll("[data-orr-class]");
    const multi = classSections.length > 1;

    function link(target, label) {
      const anchor = doc.createElement("a");
      anchor.href = "#" + target.id;
      anchor.textContent = label;
      return anchor;
    }
    function backLink(section, target, label, attr) {
      const row = doc.createElement("p");
      row.setAttribute(attr, "");
      row.hidden = true;
      row.append(link(target, label));
      section.prepend(row);
      return row;
    }

    let resultsLink, racersLink;
    if (racers) {
      const nav = doc.createElement("nav");
      nav.className = "orr-race-nav";
      nav.setAttribute("aria-label", "Race");
      resultsLink = link(results, "Results");
      racersLink = link(racers, "Racers");
      nav.append(resultsLink, racersLink);
      results.before(nav);
    }
    const classes = Array.from(classSections, section => {
      const name = section.querySelector(".orr-cn")?.textContent.trim();
      return {
        section,
        summary:section.querySelector("[data-orr-overall]"),
        detail:section.querySelector("[data-orr-shared]"),
        back:multi ? backLink(section, results, "← All results", "data-orr-class-back") : null,
        divisions:Array.from(section.querySelectorAll("[data-orr-division]"), division => ({
          section:division,
          detail:division.querySelector("[data-orr-detail]"),
          back:division.hasAttribute("data-orr-separate") ?
            backLink(division, section, "← Back to " + (name || "class results"), "data-orr-division-back") : null
        }))
      };
    });
    box.querySelectorAll("details.orr-s:not(.orr-rule)").forEach(session => { session.open = true; });

    function fragmentTarget() {
      const target = doc.getElementById(win.location.hash.slice(1));
      return target && box.contains(target) ? target : null;
    }
    function show(element, visible) {
      if (element) element.hidden = !visible;
    }
    function sync(focus) {
      const target = fragmentTarget();
      const point = target || (!win.location.hash && current);
      const selected = point && point.closest("[data-orr-class]");
      const division = point && point.closest("[data-orr-separate]");
      const onRacers = !!racers && target === racers;
      show(racers, onRacers);
      show(results, !onRacers);
      show(extra, (!multi && !division) || !selected);
      if (resultsLink) {
        resultsLink.setAttribute("aria-current", onRacers ? "false" : "page");
        racersLink.setAttribute("aria-current", onRacers ? "page" : "false");
      }
      for (const item of classes) {
        const classSelected = item.section === selected;
        show(item.section, !selected || classSelected);
        show(item.summary, !division);
        show(item.back, classSelected);
        show(item.detail, (!multi || classSelected) && !division);
        for (const part of item.divisions) {
          show(part.section, !division || part.section === division);
          show(part.detail, division ? part.section === division : !multi || classSelected);
          show(part.back, part.section === division);
        }
      }
      if (point) {
        for (let ancestor = point.parentElement; ancestor && ancestor !== box; ancestor = ancestor.parentElement) {
          if (ancestor.tagName === "DETAILS") ancestor.open = true;
        }
        if (focus && target) {
          target.tabIndex = -1;
          target.focus({preventScroll:true});
        }
        point.scrollIntoView();
      }
    }
    box.addEventListener("click", event => {
      const anchor = event.target.closest?.('a[href^="#"]');
      if (anchor && anchor.hash === win.location.hash && fragmentTarget() && !event.defaultPrevented &&
          !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        sync(true);
      }
    });
    sync(false);
    return sync;
  }

  // The history reader renders each revision with this same standalone preview.
  const preview = {
    renderHTML(doc, options) {
      const locale = globalThis.navigator?.language || "en";
      const language = /^zh-(Hant|TW|HK|MO)/i.test(locale) ? "zh-Hant" : locale.split("-")[0];
      options = {evidenceLanguage:language, ...options};
      if (doc.kind === "event") return ORRView.renderHTML(doc,options);
      // A log of 70 laps would push the next racer off a phone screen.
      const config = {compactLaps:true, rowHeaders:true, ...options, link:target => "#" + target.id};
      const kind = doc.kind || (doc.event || doc.results ? "race" : null);
      if (typeof ORRElements !== "undefined" && ["race","profile","leaderboard"].includes(kind))
        return ORRElements.renderComponent("orr-" + kind,doc,config);
      return ORRView.renderHTML(doc,config);
    },
    enhance(el) {
      ORRView.enhance(el);
      const win = el.ownerDocument?.defaultView;
      if (!win) return;
      let active = raceWindows.get(win);
      if (!active) {
        active = new Map();
        raceWindows.set(win, active);
        win.addEventListener("hashchange", () => {
          for (const [box, sync] of active) {
            if (box.isConnected) sync(true);
            else active.delete(box);
          }
        });
      }
      for (const box of active.keys()) if (!box.isConnected) active.delete(box);
      for (const box of el.querySelectorAll("[data-orr-race]")) {
        if (!active.has(box)) active.set(box, enhanceRace(box, win));
      }
    }
  };

  function attach(out, code, toggle) {
    let source = "";
    const previewButton = toggle.querySelector("#preview");
    const json = toggle.querySelector("#source");
    function view(raw) {
      if (raw && !code.hasChildNodes()) showJSON(code, source);
      code.hidden = !raw;
      out.hidden = raw;
      previewButton.setAttribute("aria-pressed", String(!raw));
      json.setAttribute("aria-pressed", String(raw));
    }
    previewButton.onclick = () => view(false);
    json.onclick = () => view(true);
    function clear() {
      source = "";
      toggle.hidden = true;
      code.replaceChildren();
      out.replaceChildren();
      view(false);
    }
    function render(text, options) {
      if (!text.trim()) throw Error("The file is empty.");
      const doc = JSON.parse(text);
      if (doc?.kind === "entries") throw Error("Entries contain private registration details. Open a public race record instead.");
      if (!doc?.orr || !(["event", "season", "leaderboard", "profile", "rules", "interpretation", "catalogue", "racers"].includes(doc.kind) ||
          ((doc.event || (["0.6", "0.7", "0.8", "0.9", "0.10", "0.11"].includes(doc.orr) && doc.results)) && (doc.kind === "race" || doc.kind == null)))) {
        throw Error("Choose an ORR race, event, season, leaderboard, profile, catalogue, racers, rules or interpretation file.");
      }
      out.innerHTML = preview.renderHTML(doc,options);
      preview.enhance(out);
      document.title = (doc.event?.name || doc.calendar?.name || doc.series?.name || doc.name ||
        doc.participant?.callsign || doc.participant?.name || (doc.kind === "racers" ? "Racer registry" : "Race")) + " · Open Race Record";
      source = text;
      toggle.hidden = false;
      return doc;
    }
    return {clear, render};
  }
  return {attach, preview};
})();
