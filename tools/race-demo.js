// Host example. Keep routes, presentation and sorting outside the ORR components.
function racePage(doc, viewer, hash = "") {
  const {event, participants, classifications = [], sessions = [], progressions = []} = doc;
  const esc = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;")
    .replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const url = (...keys) => "#" + [event.id, ...keys].map(encodeURIComponent).join("/");
  const [raceId, classId, page, sessionId, heatId] = hash.slice(1).split("/");
  const classes = doc.classes?.length ? doc.classes : [{id:"race", name:""}];
  const active = classes.length === 1 ? classes[0] :
    classes.find(c => raceId === encodeURIComponent(event.id) && encodeURIComponent(c.id) === classId);
  const same = (row, c) => row.class === c.id || (!row.class && classes.length === 1);
  const finish = b => b.kind === "finish" || b.kind === "official";
  const scope = b => [b.division, doc.courses?.find(c => c.id === b.course)?.name].filter(Boolean).join(" · ");
  const note = text => text ? '<p class="cup-note">' + esc(text) + '</p>' : "";
  const unique = list => list.length === 1 ? list[0] : undefined;
  const options = {participants, classes, empty:"—", labels:{racer:"Pilot"}};
  const heading = active?.name ? event.name + " · " + active.name : event.name;
  const date = event.date && new Date(event.date + "T00:00Z");
  const when = Number.isFinite(date?.valueOf()) ? date.toLocaleDateString("en-GB",
    {day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}) : event.date;
  const meta = [when, event.venue].filter(Boolean).map(esc).join(" · ");
  const title = '<header class="cup-head">' +
    (active && classes.length > 1 ? '<a href="' + url() + '">← All classes</a>' : '<span>Race results</span>') +
    '<h2 tabindex="-1">' + esc(heading) + '</h2><div>' + meta + '</div></header>';
  const wrap = body => '<article class="orr cup">' + title + body + '</article>';

  function decisions(applies) {
    return (doc.rulings || []).filter(r => applies(r.scope)).map(r =>
      '<p class="cup-decision"><strong>' + esc(r.by) + '</strong> · ' + esc(r.decision) + ' ' + esc(r.reason) + '</p>').join("");
  }
  function plain(board, label) {
    return viewer.renderTable(board, {...options, ariaLabel:label}) + note(board.note) +
      decisions(scope => board.id && scope.classification === board.id);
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
  const rounds = sessions.filter(s => same(s, active));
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

  function round(s) {
    const heats = runs.filter(r => r.s === s).map(run => {
      const {h} = run;
      const target = encodeURIComponent(s.id) === sessionId && encodeURIComponent(h.id) === heatId;
      const destinations = new Map();
      for (const p of progressions) {
        if (!p.from || !p.to || !matches(run, p.from)) continue;
        const next = runs.find(r => matches(r,p.to));
        if (next) destinations.set(p.participant,next);
      }
      const next = row => destinations.get(row.participant);
      const extraColumns = destinations.size ? [{key:"next", label:"Advanced to",
        value:e => next(e)?.h.name || next(e)?.h.id, href:e => link(next(e))}] : [];
      return '<section class="cup-run"><h4 tabindex="-1"' + (target ? ' data-run' : "") +
        '><a href="' + link(run) + '">' + esc(h.name || h.id) + '</a></h4>' + note(h.note) +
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
  function results(b) {
    // Join only compatible published orders. Never infer TQ from lap times.
    const compatible = item => item.division === b.division && (!b.course || !item.course || b.course === item.course);
    const related = kind => unique(boards.filter(a => a.kind === kind && a.published && compatible(a)));
    const qualifying = related("qualifying"), speed = related("speed");
    if (speed && (speed.measure === "best_3_consecutive" || !speed.entries.some(e => e.mark != null))) combined.add(speed);
    const find = (board,e) => unique((board?.entries || []).filter(r => r.participant === e.participant));
    const timed = e => find(speed,e);
    const entries = b.entries.slice();
    for (const order of [qualifying,speed]) {
      for (const e of order?.entries || []) {
        if (!entries.some(row => row.participant === e.participant)) entries.push({participant:e.participant});
      }
    }
    function highest(e) {
      const starts = runs.filter(({s,h}) => compatible(s) && tab(s) === "heats" &&
        h.entries?.some(row => row.participant === e.participant && row.status !== "dns"));
      // A unique terminal appearance is only meaningful along an observed path.
      return unique(starts.filter(r => !progressions.some(p => p.participant === e.participant &&
        p.from && p.to && matches(r,p.from) && starts.some(to => matches(to,p.to)))));
    }
    const reached = new Map(entries.map(row => [row,highest(row)]));
    const rating = unique((doc.ratings || []).filter(r => r.when === "after" && r.system &&
      r.division === b.division && same(r,active)));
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
        const q = find(qualifying,e)?.position;
        return {qualifying:q,tq:q === 1,change:q && e.position ? q - e.position : null,speed:timed(e)?.position};
      }});
    return '<section class="cup-results">' + (scope(b) ? '<h3>' + esc(scope(b)) + '</h3>' : "") +
      table + note(b.note) + decisions(scope => b.id && scope.classification === b.id) + note(speed?.method) + '</section>';
  }
  const finishes = boards.filter(finish);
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
