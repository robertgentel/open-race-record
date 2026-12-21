"use strict";

const field = "rule_ref";

// Locations are local to the document. Two sessions may use different editions.
const season=["season-points-v1","field-points-v1","attendance-points-v1","cup-standings-v1"];
const qualifying=["qualifying-attempts-v1","lap-window-v1","qualifying-cut-v1","round-points-v1"];
const speed=[...qualifying,"layout-board-v1","rank-merge-v1"];
const repeatedHeats="repeated-heats-v1";
const finishKinds=["main","final","bracket-round"];
const finish=[repeatedHeats,"team-places-v1","heat-order-v1","final-series-v1","round-points-v1","group-points-v1","race-clock-v1","team-average-v1","round-sum-v1","win-series-v1","leg-points-v1","carried-win-v1","double-elimination-16-v1"];
function bindings(doc) {
  if (doc.kind === "leaderboard") return (doc.calculation?.rules ?? []).map((ref,i) =>
    [{rule_ref:ref}, "calculation/rules/"+i, null]);
  if (doc.kind === "interpretation") return doc.orders.map((o,i) => [
    o, "orders/"+i, o.kind==="standings" ? season : o.kind==="finish" ? finish : speed
  ]);
  if (!["race","season"].includes(doc.kind??"race")) return [];
  const stages=(doc["stages"]??[]).map((s,i)=>[s,"stages/"+i,null]);
  if (doc.kind==="season") return [[doc,"season",season],
    ...(doc["series"]??[]).map((s,i)=>[s,"series/"+i,season]),...stages];
  return [...(doc.sessions??[]).map((s,i)=>[s,"sessions/"+i,
    s.kind==="qualifying" ? qualifying :
    finishKinds.includes(s.kind) ? finish : []]),...stages];
}

function hasRules(doc) {
  if (doc.kind === "leaderboard" && doc.calculation?.rules?.length) return true;
  // Detect both spellings before choosing which records to validate. Otherwise
  // a pin for the wrong format version silently disappears during selection.
  const pinned = row => row && (Object.hasOwn(row, field) || Object.hasOwn(row, "x-orr-rule"));
  const anyPinned = rows => Array.isArray(rows) && rows.some(pinned);
  if (pinned(doc) || Object.hasOwn(doc, "stages") || Object.hasOwn(doc, "x-orr-stages")) return true;
  if (doc.kind === "season") return anyPinned(doc.series) || anyPinned(doc["x-orr-series"]);
  return anyPinned(doc.kind === "interpretation" ? doc.orders : doc.sessions);
}

function repeatParameters(p, report) {
  if (p.max_heats < p.until?.wins) report(82, "max_heats must permit the required number of wins");
  if (p.best > p.count) report(82, "best cannot exceed the heat count");
}

function drawParameters(draw, session, report) {
  // Structural checks already require integer settings and a complete recipe.
  // Advancing the entire heat would never narrow the field.
  const check = (row, label) => {
    if (row.advance >= row.size) report(82, label + " must advance fewer racers than the heat size");
    if (row.advance >= row.lower_size) report(82, label + " must leave a seed in each lower main");
  };
  if (draw.type === "stages") {
    draw.stages.forEach((row,i) => check(row, session + " stage " + (i+1)));
  } else if (draw.advance !== undefined) check(draw, session);
}

function sessionRules(doc, report) {
  const inline = row => row.rules?.repeat?.profile === repeatedHeats;
  if (inline(doc) || doc.classes?.some(inline) || doc.brackets?.some(inline)) {
    report(82, "Declare repeated-heats-v1 on a session");
  }
  let participants;
  for (const session of doc.sessions ?? []) {
    if (session.seeds) {
      participants ??= new Set(doc.participants.map(p => p.id));
      for (const id of session.seeds) {
        if (!participants.has(id)) report(3, session.id + " seeds an unknown participant " + id);
      }
    }
    if (session.rules?.draw) drawParameters(session.rules.draw, session.id, report);
    const repeat = session.rules?.repeat;
    if (Object.hasOwn(session,"opening_eligibility") && !(inline(session) && repeat.opening_win)) {
      report(82, session.id + " requires inline opening_win for opening_eligibility");
    }
    if (!inline(session)) continue;
    if (!finishKinds.includes(session.kind)) report(82, "Wrong repeated-heats-v1 session kind for " + session.id);
    if (session.rule_ref) report(80, "Choose a rule_ref or inline repeated-heats-v1 for " + session.id);
    repeatParameters(repeat, report);
    if (session.opening_eligibility) {
      participants ??= new Set(doc.participants.map(p => p.id));
      const id = session.opening_eligibility.participant;
      if (!participants.has(id)) report(3, session.id + " names an unknown eligible participant " + id);
    }
  }
}

// Validate evidence and references here. Calculators verify the stopping
// point and ranking against the supplied answer.
function repeatTest(p, {name,input,expected}, report) {
  const fail = detail => report(81, name + " " + detail);
  const field = new Set(input.legs[0].order);
  const ids = new Set();
  for (const {id,order} of input.legs) {
    if (ids.has(id)) fail("repeats heat " + id);
    ids.add(id);
    if (order.length !== field.size || order.some(id => !field.has(id))) fail("changes the field in heat " + id);
  }
  if (Object.hasOwn(input,"eligible") !== (p.opening_win === true)) fail("has inconsistent opening eligibility");
  if (input.eligible && !field.has(input.eligible.participant)) fail("names an eligible participant outside the field");
  const legs = expected.counted.concat(expected.uncounted);
  if (legs.length !== input.legs.length || legs.some((id,i) => id !== input.legs[i].id)) {
    fail("must list counted and uncounted heats in input order");
  }
  if (expected.status === "pending") return;
  let previous = 0;
  for (const [i,{participant,position}] of expected.standings.entries()) {
    if (!field.delete(participant)) fail("has an unexpected or repeated participant");
    if (position !== previous && position !== i+1) fail("has inconsistent competition places");
    previous = position;
  }
  if (field.size) fail("omits a participant");
}

function ruleChecks(doc, report) {
  if (doc.kind !== "season" && Object.hasOwn(doc, field)) report(80, "Unexpected top-level " + field);
  if (Object.hasOwn(doc,"stages") && !["race","season"].includes(doc.kind??"race")) report(80, "Unexpected stages");
  if (["race","season"].includes(doc.kind??"race")) {
    const seen=new Set();
    for (const stage of doc["stages"]??[]) {
      if (seen.has(stage.id) || stage.uses?.some(id=>!seen.has(id))) report(80, "Repeated stage or unknown dependency: "+stage.id);
      seen.add(stage.id);
    }
  }
  if ((doc.kind ?? "race") === "race") sessionRules(doc, report);
  if (doc.kind !== "rules") return;
  if (doc.profile === repeatedHeats) repeatParameters(doc.parameters, report);
  const c=doc.parameters.counting;
  if (doc.profile==="field-points-v1" && c.mode==="drop-fraction" && c.numerator>=c.denominator) {
    report(52, "Invalid drop fraction");
  }
  if (doc.profile==="draw-v1") {
    const seen=new Map(),used=new Set();
    for(const h of doc.parameters.heats){
      if(seen.has(h.id)) report(82, "Repeated draw heat");
      for(const slot of h.slots){
        const key=JSON.stringify([slot.heat??null,slot.seed??slot.position]);
        if(used.has(key)) report(82, "Repeated draw slot");
        used.add(key);
        if(slot.heat && !(slot.position<=seen.get(slot.heat))) report(82, "Invalid draw feeder");
      }
      seen.set(h.id,h.slots.length);
    }
  }
  if (doc.profile==="round-points-v1" && doc.parameters.count_by_rounds.some((n,i)=>n>i+1)) {
    report(82, "Cannot count more rounds than completed");
  }
  const names=new Set();
  for (const example of doc.tests) {
    const {name,input,expected} = example;
    if (names.has(name)) report(81, "Repeated rule test: "+name);
    names.add(name);
    if (doc.profile === repeatedHeats) repeatTest(doc.parameters, example, report);
    if (doc.profile === "rank-merge-v1") {
      const ids=new Set(doc.parameters.priority);
      const people=new Set();
      for(const b of input.boards){
        if (!ids.delete(b.id) || new Set(b.entries.map(r=>r.position)).size!==b.entries.length ||
            new Set(b.entries.map(r=>r.ref)).size!==b.entries.length) report(81, name+": duplicate rank, ref or unknown board");
        for(const r of b.entries) people.add(r.ref);
      }
      if(ids.size || expected.order.length!==people.size || expected.order.some(r=>!people.has(r))) report(81, name+": incomplete merge");
    }
    if (doc.profile === "season-points-v1") {
      const field=new Set(input.rounds.flatMap(r=>r.order));
      for (const row of expected.standings) {
        if (!field.delete(row.participant)) report(81, name+": unexpected or repeated participant");
      }
      if (field.size) report(81, name+": missing participant");
    }
    if (doc.profile === "qualifying-attempts-v1") {
      const seen=new Set();
      let charged=0, found=false;
      for (const a of input.attempts) {
        if (seen.has(a.id)) report(81, name+": repeated attempt");
        seen.add(a.id);
        if (["flown","forfeit"].includes(a.status)) charged++;
        if (a.id === expected.attempt && a.status === "flown" && charged <= doc.parameters.limit) found=true;
      }
      if (expected.attempt && !found) report(81, name+": ineligible expected attempt");
    }
  }
}

module.exports={bindings, hasRules, ruleChecks, field};
