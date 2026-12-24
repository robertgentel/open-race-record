const {qualifyingOrders} = require("../lib/qualifying");

// Host example. Keep routes, presentation and sorting outside the ORR components.
function racePage(doc, viewer, hash = "") {
  const {event, participants, sessions = [], progressions = []} = doc;
  function current(rows = []) {
    const replaced = new Set(rows.map(row => row.supersedes).filter(Boolean));
    return rows.filter(row => !replaced.has(row.id));
  }
  const classifications = current(doc.classifications);
  const rulings = current(doc.rulings);
  const esc = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;")
    .replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const url = (...keys) => "#" + [event.id, ...keys].map(encodeURIComponent).join("/");
  const [raceId, classId, page, sessionId, heatId] = hash.slice(1).split("/");
  const classes = doc.classes?.length ? doc.classes : [{id:"race", name:""}];
  const active = classes.length === 1 ? classes[0] :
    classes.find(c => raceId === encodeURIComponent(event.id) && encodeURIComponent(c.id) === classId);
  const same = (row, c) => row.class === c.id || (!row.class && classes.length === 1);
  const finish = b => b.kind === "finish" || b.kind === "official";
  const scope = b => [b.division, b.field, doc.courses?.find(c => c.id === b.course)?.name || b.course,
    b.scope && b.scope !== "participant" ? b.scope : null].filter(Boolean).join(" · ");
  const note = text => text ? '<p class="cup-note">' + esc(text) + '</p>' : "";
  const unique = list => list.length === 1 ? list[0] : undefined;
  const options = {participants, classes, organizations:doc.organizations, empty:"—", labels:{racer:"Pilot"}};
  const heading = active?.name ? event.name + " · " + active.name : event.name;
  // A year or a month alone is shown as written, never as a day.
  const date = event.date?.length === 10 && new Date(event.date + "T00:00Z");
  const when = Number.isFinite(date && date.valueOf()) ? date.toLocaleDateString("en-GB",
    {day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}) : event.date;
  const meta = [when, event.venue].filter(Boolean).map(esc).join(" · ");
  const title = '<header class="cup-head">' +
    (active && classes.length > 1 ? '<a href="' + url() + '">← All classes</a>' : '<span>Race results</span>') +
    '<h2 tabindex="-1">' + esc(heading) + '</h2><div>' + meta + '</div></header>';
  const wrap = body => '<article class="orr cup">' + title + body + '</article>';

  function decisions(applies) {
    return rulings.filter(r => applies(r.scope)).map(r =>
      '<p class="cup-decision"><strong>' + esc(r.by) + '</strong> · ' + esc(r.decision) + ' ' + esc(r.reason) + '</p>').join("");
  }
  function context(board) {
    return note(board.note) + note(board.comparable === false && board.reason) +
      decisions(scope => board.id && scope.classification === board.id);
  }
  function plain(board, label) {
    return viewer.renderTable(board, {...options, ariaLabel:label}) + context(board);
  }
  if (!active) {
    const overall = classifications.filter(b => !b.class && finish(b));
    const cards = classes.map(c => {
      const boards = classifications.filter(b => same(b,c) && finish(b));
      const main = boards.filter(b => !b.division);
      const podium = (main.length ? main : boards).map(b => {
        const entries = b.entries.filter(e => e.position > 0 && e.position <= 3);
        return (scope(b) ? '<h4>' + esc(scope(b)) + '</h4>' : "") +
          viewer.renderTable({...b, entries}, {...options, columns:["position","racer","points"],
            ariaLabel:c.name + " podium", labels:{racer:"Pilot",position:"Place",points:"Finish pts"}});
      }).join("");
      return '<section><h3><a href="' + url(c.id) + '">' + esc(c.name) +
        '<span>View results →</span></a></h3>' + podium + '</section>';
    }).join("");
    return wrap('<div class="cup-classes">' + cards + '</div>' +
      overall.map(b => '<h3>Overall results</h3>' + plain(b, "Overall results")).join(""));
  }

  const boards = classifications.filter(b => same(b, active));
  const rounds = sessions.filter(s => same(s, active) &&
    (s.heats?.length || s.standings?.length || s.note || s.evidence));
  const tab = s => ["practice","qualifying"].includes(s.kind) ? s.kind : "heats";
  const tabs = [["results","Results"],["heats","Heats"],["qualifying","Qualifying"],["practice","Practice"]]
    .filter(([key]) => key === "results" || rounds.some(s => tab(s) === key) ||
      (key === "qualifying" && boards.some(b => b.kind === key)));
  const selected = tabs.some(([key]) => key === page) ? page : "results";
  const nav = '<nav aria-label="Race sections">' + tabs.map(([key,label]) =>
    '<a href="' + (key === "results" ? url(active.id) : url(active.id,key)) + '"' +
    (key === selected ? ' aria-current="page"' : "") + '>' + label + '</a>').join("") + '</nav>';
  const runs = rounds.flatMap(s => (s.heats || []).map(h => ({s,h})));
  const link = ({s,h}) => url(active.id, tab(s), s.id, h.id);
  const matches = (run, ref) => run.s.id === ref.session && run.h.id === ref.heat;

  // Heat IDs are unique only within their session.
  const replacedRuns = new Set(runs.filter(({s,h}) => s.heats.some(next => next.replaces === h.id))
    .map(r => r.h));
  const appeared = ({s,h}, id) => !["planned","cancelled","postponed"].includes(s.status) &&
    !["planned","cancelled","void"].includes(h.status) && !replacedRuns.has(h) &&
    h.entries?.some(e => e.participant === id && e.status !== "dns");
  const advances = new Map();
  for (const p of progressions) {
    if (!p.from || !p.to || ["eliminated","withdrew"].includes(p.reason)) continue;
    const from = runs.find(r => matches(r,p.from)), to = runs.find(r => matches(r,p.to));
    if (!from || !to || !appeared(from,p.participant) || !appeared(to,p.participant)) continue;
    if (!advances.has(p.participant)) advances.set(p.participant,new Map());
    const path = advances.get(p.participant);
    path.set(from, path.has(from) && path.get(from) !== to ? null : to);
  }

  function round(s) {
    const heats = runs.filter(r => r.s === s).map(run => {
      const {h} = run;
      const target = encodeURIComponent(s.id) === sessionId && encodeURIComponent(h.id) === heatId;
      const next = row => advances.get(row.participant)?.get(run);
      const extraColumns = h.entries?.some(next) ? [{key:"next", label:"Advanced to",
        value:e => next(e)?.h.name || next(e)?.h.id, href:e => link(next(e))}] : [];
      return '<section class="cup-run"><h4 tabindex="-1"' + (target ? ' data-run' : "") +
        '><a href="' + link(run) + '">' + esc(h.name || h.id) + '</a></h4>' + note(h.note) +
        note(replacedRuns.has(h) ? "Replaced heat" : h.status !== "run" && h.status) +
        viewer.renderTable({...h,kind:"heat",class:s.class}, {...options, extraColumns,
          ariaLabel:[s.name,h.name || h.id].join(" · "), labels:{racer:"Pilot",best:"Best lap (s)",time:"Time (s)"}}) +
        decisions(scope => scope.session === s.id && scope.heat === h.id) + '</section>';
    }).join("");
    return '<h3>' + esc([s.name || s.id,scope(s)].filter(Boolean).join(" · ")) + '</h3>' + note(s.note) +
      (s.standings?.length ? plain({kind:"finish",entries:s.standings},s.name) : "") + heats;
  }
  if (selected !== "results") {
    const orders = selected === "qualifying" ? boards.filter(b => b.kind === "qualifying").map(b =>
      '<h3>' + esc(["Qualifying order",scope(b)].filter(Boolean).join(" · ")) + '</h3>' + plain(b,"Qualifying order")).join("") : "";
    return wrap(nav + orders + rounds.filter(s => tab(s) === selected).map(round).join(""));
  }

  const combined = new Set();
  const finishes = boards.filter(finish);
  const qualifyingById = new Map(qualifyingOrders(doc).map(q => [q.classification,q]));
  const participantOrder = b => (b.scope ?? "participant") === "participant";
  const sameContest = (a,b) => participantOrder(a) && participantOrder(b) &&
    a.division === b.division && a.field === b.field;
  const sameCourse = (a,b) => !a.course || !b.course || a.course === b.course;
  const named = new Set(participants.filter(p => !p.unnamed).map(p => p.id));

  // For independent contests a session must be connected to this finish.
  // Merely finding the same pilot in both contests proves no relationship.
  function highest(b, id) {
    const split = b.field != null || finishes.some(f => f !== b && f.division === b.division && participantOrder(f));
    const starts = runs.filter(r => r.s.division === b.division && sameCourse(r.s,b) &&
      (!split || b.sessions?.includes(r.s.id) || b.session === r.s.id) &&
      tab(r.s) === "heats" && appeared(r,id));
    if (starts.length <= 1) return starts[0];
    // Require one continuous path. Never choose a winner among disconnected
    // appearances, a cycle or competing destinations.
    const path = advances.get(id);
    if (!path) return;
    const incoming = new Set(starts.map(r => path.get(r)));
    let run = unique(starts.filter(r => !incoming.has(r)));
    const pending = new Set(starts);
    while (pending.delete(run)) {
      if (!pending.size && !path.has(run)) return run;
      run = path.get(run);
    }
  }

  function results(b) {
    // Join only compatible published orders. Never infer TQ from lap times.
    if (!participantOrder(b)) return '<h3>' + esc(scope(b)) + '</h3>' + plain(b,scope(b));
    const unambiguous = finishes.filter(f => sameContest(f,b) && sameCourse(f,b)).length === 1;
    const related = kind => unambiguous && b.comparable !== false ? unique(boards.filter(a =>
      a.kind === kind && a.published && sameContest(a,b) && sameCourse(a,b))) : undefined;
    const qualifying = related("qualifying");
    const positions = qualifying && qualifying.comparable !== false ?
      qualifyingById.get(qualifying.id)?.positions || [] : [];
    const places = new Map(positions.map(e => [e.participant,e.position]));
    const candidate = related("speed");
    const speed = candidate && candidate.comparable !== false &&
      (candidate.measure === "best_3_consecutive" || !candidate.entries.some(e => e.mark != null)) ?
      candidate : undefined;
    if (speed) combined.add(speed);
    const timed = e => named.has(e.participant) ?
      unique((speed?.entries || []).filter(r => r.participant === e.participant)) : undefined;
    const entries = b.entries.slice();
    for (const e of [...positions, ...(speed?.entries || [])]) {
      if (named.has(e.participant) && !entries.some(row => row.participant === e.participant))
        entries.push({participant:e.participant});
    }
    const reached = new Map(entries.filter(e => named.has(e.participant)).map(e => [e,highest(b,e.participant)]));
    // Rating snapshots are class scoped. Their field contains metrics,
    // not the string contest key on a classification.
    const rating = !b.field && finishes.filter(f => participantOrder(f) && f.division === b.division).length === 1
      ? unique((doc.ratings || []).filter(r =>
        r.when === "after" && r.system && r.division === b.division && same(r,active))) : undefined;
    const extraColumns = [];
    if (entries.some(e => reached.get(e))) extraColumns.push({key:"highest",label:"Highest heat",
      value:e => reached.get(e)?.h.name || reached.get(e)?.h.id, href:e => link(reached.get(e))});
    if (speed?.entries.some(e => Number.isFinite(e.mark)) && speed.measure === "best_3_consecutive")
      extraColumns.push({key:"mark3",label:"Best 3 (s)",numeric:true,value:e => Number.isFinite(timed(e)?.mark) ? timed(e).mark.toFixed(3) : null});
    if (speed?.entries.some(e => e.points != null))
      extraColumns.push({key:"speedPoints",label:"Speed pts",numeric:true,value:e => timed(e)?.points});
    const table = viewer.renderTable({...b, entries}, {...options, rating, extraColumns,
      ariaLabel:[active.name,scope(b),"results"].filter(Boolean).join(" "),
      columns:["position","racer","division","qualifying","change","highest","count","time","mark",
        "points","speed","mark3","speedPoints","ratingChange"],
      labels:{position:"Finish",racer:"Pilot",qualifying:"Qual.",change:"Gain",points:"Finish pts",
        speed:"Speed",ratingChange:rating?.system + " Δ"},
      comparison:e => {
        const q = places.get(e.participant);
        const placed = e.position && (!e.status || e.status === "finished");
        return {qualifying:q,tq:q === 1,change:q && placed ? q - e.position : null,speed:timed(e)?.position};
      }});
    return '<section class="cup-results">' + (scope(b) ? '<h3>' + esc(scope(b)) + '</h3>' : "") +
      table + context(b) + note(speed?.method) + (speed ? context(speed) : "") + '</section>';
  }
  const tables = finishes.map(results).join("");
  const separate = boards.filter(b => b.kind === "speed" && !combined.has(b));
  return wrap(nav + tables + separate.map(b =>
    '<h3>' + esc(["Speed",scope(b)].filter(Boolean).join(" · ")) + '</h3>' + plain(b,"Speed")).join(""));
}

function showRace(root, doc, viewer, hash, navigate) {
  root.innerHTML = racePage(doc, viewer, hash);
  for (const table of root.querySelectorAll(".cup-results table")) {
    const rows = Array.from(table.tBodies[0].rows);
    const headers = Array.from(table.tHead.rows[0].cells);
    const dom = table.ownerDocument;
    const select = dom.createElement("select");
    select.setAttribute("aria-label","Sort " + table.getAttribute("aria-label"));
    select.className = "cup-sort";
    table.parentNode.before(select);
    headers.forEach((th,i) => {
      const label = th.textContent;
      const key = th.dataset.orrColumn;
      const option = dom.createElement("option");
      option.textContent = "Sort by " + label;
      select.append(option);
      for (const row of rows) row.cells[i].dataset.label = label;
      const button = dom.createElement("button");
      button.type = "button";
      button.textContent = label;
      const mobile = dom.createElement("span");
      mobile.className = "cup-label";
      mobile.textContent = label;
      th.replaceChildren(button,mobile);
      if (key === "position") th.setAttribute("aria-sort","ascending");
      button.onclick = () => {
        const descending = ["points","speedPoints","change","ratingChange"].includes(key);
        const direction = key === "position" ? 1 : th.hasAttribute("aria-sort") ?
          (th.getAttribute("aria-sort") === "ascending" ? -1 : 1) : descending ? -1 : 1;
        for (const h of headers) h.removeAttribute("aria-sort");
        th.setAttribute("aria-sort", direction === 1 ? "ascending" : "descending");
        select.selectedIndex = i;
        const value = row => row.cells[i].textContent.trim().replace("−","-");
        const sorted = key === "position" ? rows : rows.slice().sort((a,b) => {
          const x = value(a), y = value(b);
          if (x === "—" || y === "—") return Number(x === "—") - Number(y === "—");
          return direction * (Number(x) - Number(y) || x.localeCompare(y,"en",{numeric:true}));
        });
        table.tBodies[0].append(...sorted);
      };
    });
    select.onchange = () => headers[select.selectedIndex].firstChild.click();
  }
  for (const table of root.querySelectorAll(".cup-run table")) {
    for (const row of table.tBodies[0].rows) {
      for (const td of row.cells) td.dataset.label = table.tHead.rows[0].cells[td.cellIndex].textContent;
    }
  }
  const run = root.querySelector("[data-run]");
  if (navigate || run) {
    const focus = run || root.querySelector(".cup-head h2");
    focus.focus({preventScroll:true});
    (run || root).scrollIntoView({block:"start"});
  }
}

module.exports = {racePage, showRace};
