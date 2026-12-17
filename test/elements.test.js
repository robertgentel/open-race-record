"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {setImmediate:tick} = require("node:timers/promises");
const viewer = require("../viewer/orr-view.js");
const {componentTags, renderComponent, registerElements} = require("../viewer/orr-elements.js");
const race = require("../examples/class-divisions.orr.json");
const sprint = require("../examples/club-sprint.orr.json");
const drone = require("../examples/drone-qualifying-double-elim.orr.json");
const league = require("../examples/league.leaderboard.orr.json");
const pilot = require("../examples/riverside.profile.orr.json");
const racer = {participantId:"aadi",system:"Riverside pace ratings"};

test("each element can publish the same complete HTML without a browser or a record URL", () => {
  const cases = [
    ["orr-race", race, {}, "Riverside Club Race"],
    ["orr-results", sprint, {columns:["racer"]}, "Finch"],
    ["orr-heats", race, {}, "A Main"],
    ["orr-heat", race, {sessionId:"stock-pro",heatId:"h1"}, "Orbit"],
    ["orr-laps", drone, {sessionId:"q",heatId:"q-r1h1"}, "15.404"],
    ["orr-bracket", drone, {}, "Chase the Ace"],
    ["orr-racers", race, {}, "Classes and divisions"],
    ["orr-leaderboard", league, {type:"standings"}, "Pilot championship"],
    ["orr-profile", pilot, {}, "Aadi Sen"],
    ["orr-rating-history", league, racer, "Canal Circuit"],
    ["orr-racer-summary", league, racer, "Pace rating"]
  ];
  assert.deepEqual(new Set(cases.map(([tag]) => tag)),new Set(componentTags));
  for (const [tag,doc,options,text] of cases) {
    const html = renderComponent(tag,doc,options);
    assert.ok(html.startsWith("<" + tag + ">") && html.endsWith("</" + tag + ">"));
    assert.ok(html.includes(text),tag + " should include " + text);
    assert.doesNotMatch(html, /<script|<orr-[^>]+\ssrc=|data-record=|&quot;orr&quot;/i);
  }
  const results = {classId:"stock",division:"Sport",idPrefix:"saturday"};
  assert.equal(renderComponent("orr-results",race,results),
    "<orr-results>" + viewer.renderHTML(race,{view:"finish",...results}) + "</orr-results>");
  const history = viewer.renderProfileSection(pilot,"history");
  assert.equal(renderComponent("orr-rating-history",pilot),"<orr-rating-history>" + history + "</orr-rating-history>");
  assert.equal(renderComponent("orr-profile",pilot,{section:"history"}),"<orr-profile>" + history + "</orr-profile>");
  assert.match(renderComponent("orr-leaderboard",league.standings[0],{participants:league.participants}),/<table/);
  assert.match(renderComponent("orr-leaderboard",require("../examples/harbor.season.orr.json")),/<table/);
});

test("element names, record kinds and render options stay separate from untrusted input", () => {
  const entries = require("../examples/fpv-team-relay.entries.orr.json");
  for (const tag of componentTags) assert.throws(() => renderComponent(tag,entries),/public competition/);
  assert.throws(() => renderComponent("orr-results onclick=''",sprint),/Unknown ORR/);
  assert.throws(() => renderComponent("orr-results",pilot),/race record/);
  assert.throws(() => renderComponent("orr-leaderboard",pilot),/competition tables/);
  assert.throws(() => renderComponent("orr-leaderboard",{}),/competition tables/);
  assert.throws(() => renderComponent("orr-heat",race,{heatId:"h1"}),/sessionId/);
  const doc = {...race,options:{name:() => "<script>bad()</script>"},
    event:{name:"<script>alert()</script>"}};
  const html = renderComponent("orr-race",doc);
  assert.match(html,/&lt;script&gt;alert/);
  assert.doesNotMatch(html,/<script>/);
});

// Use the platform's events and fetch primitives with a minimal element host.
// No browser or DOM package is needed to exercise scheduling and cancellation.
function host() {
  const tags = new Map(), requests = [];
  const doc = Object.assign(new EventTarget(),{readyState:"complete",createElement:() => ({
    setAttribute(key,value) { this[key] = value; }
  })});
  const scope = {
    CustomEvent,
    customElements:{
      get:tag => tags.get(tag),
      define(tag,cls) { assert.ok(!tags.has(tag)); tags.set(tag,cls); }
    },
    HTMLElement:class extends EventTarget {
      ownerDocument = doc;
      baseURI = "https://example.org/races/";
      attrs = new Map();
      innerHTML = "";
      hasAttribute(k) { return this.attrs.has(k); }
      getAttribute(k) { return this.attrs.get(k) ?? null; }
      setAttribute(k,v) {
        const old = this.getAttribute(k);
        if (v == null) this.attrs.delete(k);
        else this.attrs.set(k,v);
        if (this.constructor.observedAttributes.includes(k)) this.attributeChangedCallback(k,old,v);
      }
      removeAttribute(k) { this.setAttribute(k,null); }
      replaceChildren(first) { this.firstElementChild = first; this.innerHTML = first?.textContent || ""; }
      querySelectorAll() { return []; }
      connect() { this.isConnected = true; this.connectedCallback(); }
      disconnect() { this.isConnected = false; this.disconnectedCallback(); }
    },
    fetch(url,{signal}) {
      return new Promise(resolve => requests.push({url,signal,finish:doc => resolve(Response.json(doc))}));
    }
  };
  registerElements(scope);
  registerElements(scope);
  assert.equal(tags.size,componentTags.length);
  const el = new (tags.get("orr-results"))();
  el.localName = "orr-results";
  return {el,requests,doc};
}

test("a parser-created element waits for its children and reconnects without replacing them", async () => {
  const {el,doc} = host();
  doc.readyState = "loading";
  let ready = 0;
  el.addEventListener("orr-ready",() => ready++);
  el.connect();
  await tick();
  assert.equal(ready,0);
  const child = el.firstElementChild = {};
  doc.readyState = "interactive";
  doc.dispatchEvent(new Event("DOMContentLoaded"));
  el.disconnect();
  el.connect();
  await tick();
  assert.equal(ready,1);
  assert.equal(el.firstElementChild,child);
});

test("pre-upgrade data and option changes use one local render and do not request src", async () => {
  const {el,requests} = host();
  Object.defineProperty(el,"record",{value:race,configurable:true});
  el.src = "example.json";
  el.connect();
  el.columns = ["position","racer"];
  el.setAttribute("class-id","stock");
  el.options = {division:"Sport",labels:{position:"Finish"}};
  let ready = 0;
  el.addEventListener("orr-ready",() => ready++);
  await tick();
  assert.equal(ready,1);
  assert.deepEqual(requests,[]);
  assert.match(el.innerHTML,/Finish.*Finch/);
  assert.doesNotMatch(el.innerHTML,/Kite/);
  el.setAttribute("columns","racer");
  el.setAttribute("division","Pro");
  await tick();
  assert.match(el.innerHTML,/Kite/);
  assert.doesNotMatch(el.innerHTML,/Finch/);
  el.src = null;
  el.record = null;
  await tick();
  assert.equal(el.innerHTML,"");
});

test("changed sources, disconnection and explicit data defeat stale responses", async () => {
  const {el,requests} = host();
  el.src = "first.json";
  el.connect();
  await tick();
  assert.equal(requests[0].url.href,"https://example.org/races/first.json");
  el.src = "second.json";
  await tick();
  assert.equal(requests[0].signal.aborted,true);
  el.columns = ["racer"];
  await tick();
  assert.equal(requests.length,2);
  requests[1].finish(sprint);
  await tick();
  const rendered = el.innerHTML;
  assert.match(rendered,/Kite/);
  assert.equal(el.hasAttribute("aria-busy"),false);
  requests[0].finish(race);
  await tick();
  assert.equal(el.innerHTML,rendered);
  el.src = "third.json";
  await tick();
  el.disconnect();
  assert.equal(requests[2].signal.aborted,true);
  el.connect();
  await tick();
  assert.equal(requests.length,4);
  el.record = sprint;
  requests[3].finish(race);
  await tick();
  assert.equal(el.innerHTML,rendered);
  assert.equal(el.record,sprint);
});

test("unsafe URLs and malformed records give accessible errors and allow recovery", async () => {
  const {el,requests} = host();
  const failures = [];
  el.addEventListener("orr-error",e => failures.push(e.detail.error));
  el.src = "data:text/html,not-a-record";
  el.connect();
  await tick();
  assert.deepEqual(requests,[]);
  assert.match(failures[0].message,/HTTP/);
  assert.equal(el.firstElementChild.role,"alert");
  el.src = "bad.json";
  await tick();
  requests[0].finish(null);
  await tick();
  assert.equal(failures.length,2);
  assert.equal(el.hasAttribute("aria-busy"),false);
  el.src = "private.json";
  await tick();
  requests[1].finish(require("../examples/fpv-team-relay.entries.orr.json"));
  await tick();
  assert.equal(failures.length,3);
  assert.equal(el.record,null);
  el.record = sprint;
  await tick();
  assert.match(el.innerHTML,/Finch/);
});
