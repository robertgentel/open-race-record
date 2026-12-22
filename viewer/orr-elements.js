/* Optional light DOM hosts for the same HTML that the viewer renders in Node.
 * Load after orr-profile.js and orr-view.js, or use the browser bundle. */
(function (root) {
  "use strict";
  const commonJS = typeof module === "object" && module.exports;
  const viewer = commonJS ? require("./orr-view.js") : root.ORRView;
  const views = {
    "orr-race":"race", "orr-results":"finish", "orr-heats":"sessions",
    "orr-heat":"heat", "orr-laps":"laps", "orr-bracket":"bracket", "orr-racers":"racers"
  };
  const componentTags = Object.freeze([...Object.keys(views),
    "orr-leaderboard","orr-profile","orr-rating-history","orr-racer-summary"]);

  function checkRecord(doc) {
    if (!doc || typeof doc !== "object" || Array.isArray(doc) ||
        doc.kind === "entries" || doc.kind === "racers")
      throw new TypeError("Expected a public competition record");
  }

  function content(tag, doc, options) {
    if (!componentTags.includes(tag)) throw new RangeError("Unknown ORR element");
    checkRecord(doc);
    const race = (doc.kind ?? "race") === "race" && (doc.event || (["0.6", "0.7", "0.8", "0.9", "0.10", "0.11"].includes(doc.orr) && doc.results));
    if (Object.hasOwn(views,tag)) {
      if (!race) throw new TypeError("Expected a race record");
      return viewer.renderHTML(doc,{view:views[tag],...options});
    }
    if (tag === "orr-profile") {
      const section = options.section ?? options.view;
      return section && section !== "profile" ? viewer.renderProfileSection(doc,section,options) :
        viewer.renderProfile(doc,options);
    }
    if (tag === "orr-rating-history" && doc.kind === "profile")
      return viewer.renderProfileSection(doc,"history",options);
    // A host can also pass a single standings, classification or rating snapshot.
    if (doc.kind === "profile" || (!race && doc.kind !== "season" &&
        ![doc.entries,doc.standings,doc.classifications,doc.ratings].some(Array.isArray)))
      throw new TypeError("Expected competition tables or a snapshot");
    if (tag === "orr-racer-summary") return viewer.renderRacerSummary(doc,options);
    if (tag === "orr-rating-history") return viewer.renderRatingHistory(doc,options);
    return viewer.renderLeaderboard(doc,options);
  }

  // No script, src, serialized record or function is required for enhancement.
  function renderComponent(tag, doc, options = {}) {
    const html = content(tag,doc,options);
    return "<" + tag + ">" + html + "</" + tag + ">";
  }

  const selectors = ["class-id","classification-id","session-id","heat-id","participant-id",
    "division","bracket-id","id-prefix","rating-id","series-id","after-round","as-of",
    "type","system","dimension","section","context-id","view"];
  const words = value => value.split(/[\s,]+/).filter(Boolean);

  function registerElements(scope = root) {
    const {customElements,HTMLElement} = scope;
    if (!customElements || !HTMLElement) return;
    let instance = 0;

    // A new record redraws the view. Carry over what the reader had typed,
    // chosen or closed when the same controls come back.
    const controls = root => Array.from(root.querySelectorAll("input, select"));
    const sections = root => Array.from(root.querySelectorAll("details"));
    const caption = details => details.querySelector("summary")?.textContent;
    function remember(root) {
      const active = root.ownerDocument.activeElement;
      const fields = controls(root).map(el => ({tag:el.localName,type:el.type,value:el.value,checked:el.checked,
        // A reader on the latest round stays on the latest round.
        latest:el.localName === "select" && el.selectedIndex === el.options.length - 1,
        focused:el === active,range:el === active && el.type === "search" ? [el.selectionStart,el.selectionEnd] : null}));
      return {fields,closed:sections(root).map(el => [caption(el),el.open])};
    }
    function restore(root, {fields,closed}) {
      const next = controls(root);
      sections(root).forEach((el,i) => { if (closed[i]?.[0] === caption(el)) el.open = closed[i][1]; });
      if (next.length !== fields.length) return;
      next.forEach((el,i) => {
        const old = fields[i];
        if (el.localName !== old.tag || el.type !== old.type) return;
        if (el.type === "checkbox") {
          if (el.checked !== old.checked) {
            el.checked = old.checked;
            el.dispatchEvent(new scope.Event("change",{bubbles:true}));
          }
        } else if (el.type === "search" || el.localName === "select") {
          const before = el.value;
          if (el.localName !== "select") el.value = old.value;
          else if (!old.latest && Array.from(el.options).some(option => option.value === old.value)) el.value = old.value;
          if (el.value !== before) el.dispatchEvent(new scope.Event(el.localName === "select" ? "change" : "input",{bubbles:true}));
        }
        if (!old.focused) return;
        el.focus({preventScroll:true});
        if (old.range) el.setSelectionRange(...old.range);
      });
    }

    class ORRElement extends HTMLElement {
      static observedAttributes = ["src","columns",...selectors];
      #prefix = "orr" + (++instance);
      #record = null;
      #fetched = null;
      #options = {};
      #request = null;
      #queued = false;
      #dirty = true;
      #dynamic = false;

      get record() { return this.#record ?? this.#fetched; }
      set record(doc) {
        this.#cancel();
        this.#record = doc ?? null;
        this.#fetched = null;
        this.#change();
      }

      get options() { return this.#options; }
      set options(value) {
        this.#options = value ?? {};
        this.#change();
      }

      get columns() {
        return this.hasAttribute("columns") ? words(this.getAttribute("columns")) : this.#options.columns;
      }
      set columns(value) {
        if (value == null) this.removeAttribute("columns");
        else this.setAttribute("columns",Array.isArray(value) ? value.join(",") : value);
      }

      get src() { return this.getAttribute("src"); }
      set src(value) {
        if (value == null) this.removeAttribute("src");
        else this.setAttribute("src",value);
      }

      connectedCallback() {
        // Preserve properties written before the script registered this tag.
        for (const key of ["src","options","columns","record"]) {
          if (!Object.hasOwn(this,key)) continue;
          const value = this[key];
          delete this[key];
          this[key] = value;
        }
        if (this.#dirty) this.#change();
      }

      disconnectedCallback() {
        this.ownerDocument.removeEventListener("DOMContentLoaded",this.#flush);
        this.#cancel();
      }

      attributeChangedCallback(name,before,after) {
        if (before === after) return;
        if (name === "src") {
          // Application data always wins. Clear record to resume loading src.
          if (this.#record !== null) return;
          this.#cancel();
          this.#fetched = null;
        }
        this.#change();
      }

      #cancel() {
        if (!this.#request) return;
        this.#request.abort();
        this.#request = null;
        this.removeAttribute("aria-busy");
      }

      #change() {
        this.#dirty = true;
        if (!this.isConnected || this.#queued) return;
        this.#queued = true;
        queueMicrotask(this.#flush);
      }

      #fail(error) {
        this.#dirty = false;
        const alert = this.ownerDocument.createElement("p");
        alert.setAttribute("role","alert");
        alert.textContent = "Unable to display this record.";
        this.replaceChildren(alert);
        this.dispatchEvent(new scope.CustomEvent("orr-error",{bubbles:true,detail:{error}}));
      }

      async #load() {
        const request = this.#request = new AbortController();
        this.setAttribute("aria-busy","true");
        this.replaceChildren();
        try {
          const url = new URL(this.src,this.baseURI);
          if (!["http:","https:"].includes(url.protocol) || url.username || url.password)
            throw new TypeError("Expected an HTTP or HTTPS record URL");
          const response = await scope.fetch(url,{signal:request.signal,referrerPolicy:"no-referrer"});
          if (!response.ok) throw new Error("Could not load ORR file (HTTP " + response.status + ")");
          const doc = await response.json();
          if (request.signal.aborted) return;
          checkRecord(doc);
          this.#fetched = doc;
          this.#change();
        } catch (error) {
          if (!request.signal.aborted) this.#fail(error);
        } finally {
          if (this.#request === request) {
            this.#request = null;
            this.removeAttribute("aria-busy");
          }
        }
      }

      #flush = () => {
        this.#queued = false;
        if (!this.isConnected || !this.#dirty || this.#request) return;
        // A parser can connect the element before parsing its child tables.
        if (!this.record && !this.src && this.ownerDocument.readyState === "loading") {
          this.ownerDocument.addEventListener("DOMContentLoaded",this.#flush,{once:true});
          return;
        }
        this.#dirty = false;
        let kept;
        try {
          if (this.record !== null) {
            this.#dynamic = true;
            const options = {idPrefix:this.#prefix,...this.#options};
            if (this.hasAttribute("columns")) options.columns = this.columns;
            for (const name of selectors) {
              if (this.hasAttribute(name))
                options[name.replace(/-([a-z])/g,(_,letter) => letter.toUpperCase())] = this.getAttribute(name);
            }
            const html = content(this.localName,this.record,options);
            kept = this.firstElementChild && remember(this);
            this.innerHTML = html;
          } else if (this.src) {
            this.#dynamic = true;
            this.#dirty = true;
            this.#load();
            return;
          } else if (this.#dynamic) {
            this.replaceChildren();
            return;
          } else if (!this.firstElementChild) return;
          viewer.enhance(this);
          if (kept) restore(this,kept);
          this.dispatchEvent(new scope.CustomEvent("orr-ready",{bubbles:true}));
        } catch (error) {
          this.#fail(error);
        }
      };
    }

    for (const tag of componentTags)
      if (!customElements.get(tag)) customElements.define(tag,class extends ORRElement {});
  }

  if (commonJS) {
    module.exports.renderComponent = renderComponent;
    module.exports.registerElements = registerElements;
    module.exports.componentTags = componentTags;
  } else root.ORRElements = {renderComponent,registerElements,componentTags};
  registerElements();
})(typeof globalThis !== "undefined" ? globalThis : this);
