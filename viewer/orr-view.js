/* ORR viewer: draws an Open Race Record (ORR) file as a race page.
 *
 *   ORRView.renderHTML(doc, options)    Complete record or scoped component.
 *   ORRView.renderTable(board, options) One classification, heat or roster.
 *   ORRView.renderLeaderboard(doc, opts) Standings, time boards or ratings.
 *   ORRView.leaderboardRows(board)      Ordered entries and numeric cells.
 *   ORRView.renderRacerSummary(doc, o)   Current skills for one racer.
 *   ORRView.renderRatingHistory(doc, o)  One recorded metric over time.
 *   ORRView.renderProfile(doc, opts)     A standalone racer or team profile.
 *   ORRView.renderProfileSection(doc, key, opts) One profile component.
 *   ORRView.enhance(element)             Optional search, sorting and history.
 *
 * Static rendering does not require a browser. Hosts own routing and decide
 * which data to pass to these functions. See viewer/README.md for options.
 *
 * Plain script: works as a CommonJS module (require), a <script> tag (window.ORRView) or inlined in a page.
 */
(function (root) {
  "use strict";
  const profiles = typeof module === "object" && module.exports ? require("./orr-profile.js") : root.ORRProfile;
  var VERSION = "0.15.0";
  var ORDER = {"race": 0, "final": 0, "main": 1, "bracket-round": 2, "heat-round": 3, "stage": 3, "qualifying": 5, "practice": 6};
  var KIND_LABEL = {"race": "Race", "final": "Final", "main": "Mains", "bracket-round": "Bracket", "heat-round": "Heat rounds",
    "stage": "Stage", "qualifying": "Qualifying", "practice": "Practice"};
  var CLASS_LABEL = {official: "Organizer’s classification", finish: "Finish order", speed: "Speed order", grid: "Starting grid", qualifying: "Qualifying"};
  var CONTROL = {"safety-car": "Safety car", "virtual-safety-car": "Virtual safety car", "full-course-yellow": "Full-course yellow", "false-start": "False start",
    "yellow": "Yellow flag", "red-flag": "Red flag", "restart": "Restart", "rerun": "Run again", "shortened": "Shortened",
    "abandoned": "Abandoned", "other": ""};
  var STATUS = {dns: "DNS", dnf: "DNF", dq: "DQ", nc: "NC", dnq: "DNQ"};
  /* measures:begin (made by tools/sync.js from schema/measures.json) */
  var MEASURES = [
    ["best_lap", "fastest lap"],
    ["best_{n}_consecutive", "best {n} consecutive laps"],
    ["best_{n}_consecutive_avg", "best {n} consecutive laps, average"],
    ["best_{n}_laps", "best {n} laps"],
    ["best_{n}_laps_avg", "average of the best {n} laps"],
    ["time_{n}_laps", "time for {n} laps"],
    ["total_time", "total time"],
    ["avg_lap", "average lap"],
    ["laps", "laps"],
    ["laps_then_time", "laps, then time"],
    ["first_to_laps", "first to the line"],
    ["points", "points"],
    ["published_time", "time"],
    ["corrected_time", "corrected time"],
    ["elimination", "order of elimination"]];
  /* measures:end */
  function measureText(name) {  // "best_3_consecutive" -> "best 3 consecutive laps"
    for (var i = 0; i < MEASURES.length; i++) {
      var rx = new RegExp("^" + MEASURES[i][0].replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace("{n}", "([0-9]+)") + "$");
      var m = rx.exec(name || "");
      if (m) return MEASURES[i][1].replace("{n}", m[1] || "");
    }
    return "";
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]; });
  }
  // A right-to-left name or a direction control must not reorder the text
  // around it. Other names keep plain markup.
  const DIRECTIONAL = /[\u0590-\u08ff\u200e\u200f\u202a-\u202e\u2066-\u2069\ufb1d-\ufdff\ufe70-\ufeff\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;
  function nameText(s) { return DIRECTIONAL.test(s ?? "") ? "<bdi>" + esc(s) + "</bdi>" : esc(s); }
  function num(v) { return typeof v === "number" && isFinite(v) ? v : null; }
  function secs(s) {
    s = num(s); if (s == null) return "";
    // Carry rounding into minutes and hours before splitting the clock.
    s = Number(s.toFixed(3));
    if (s < 60) return s.toFixed(3);
    var hr = Math.floor(s / 3600), m = Math.floor((s - hr * 3600) / 60), r = s - hr * 3600 - m * 60;
    return (hr ? hr + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (r < 10 ? "0" : "") + r.toFixed(3);
  }
  // Only printed gaps are facts here. Never apply a penalty or derive a finish time.
  const evidenceKeys = "gap interval penalty included excluded inferred status date date_end start_time timezone venue city country lap laps few".split(" ");
  const evidenceWords = {"en": ["To leader", "To racer ahead", "Penalty", "Included in time", "Not included in time", "inferred", "Status", "Date", "End date", "Start time", "Time zone", "Venue", "City", "Country", "lap", "laps"],
    "es": ["Al líder", "Al anterior", "Penalización", "Incluida en el tiempo", "No incluida en el tiempo", "por deducción", "Estado", "Fecha", "Fecha de fin", "Hora de inicio", "Zona horaria", "Lugar", "Ciudad", "País", "vuelta", "vueltas"],
    "pt": ["Para o líder", "Para o anterior", "Penalização", "Incluída no tempo", "Não incluída no tempo", "por dedução", "Estado", "Data", "Data de término", "Hora de início", "Fuso horário", "Local", "Cidade", "País", "volta", "voltas"],
    "fr": ["Au leader", "Au précédent", "Pénalité", "Incluse dans le temps", "Non incluse dans le temps", "par déduction", "Statut", "Date", "Date de fin", "Heure de départ", "Fuseau horaire", "Lieu", "Ville", "Pays", "tour", "tours"],
    "de": ["Zur Spitze", "Zum Vordermann", "Strafe", "In der Zeit enthalten", "Nicht in der Zeit enthalten", "abgeleitet", "Status", "Datum", "Enddatum", "Startzeit", "Zeitzone", "Austragungsort", "Stadt", "Land", "Runde", "Runden"],
    "it": ["Dal primo", "Dal precedente", "Penalità", "Inclusa nel tempo", "Non inclusa nel tempo", "per deduzione", "Stato", "Data", "Data di fine", "Ora di partenza", "Fuso orario", "Sede", "Città", "Paese", "giro", "giri"],
    "nl": ["Tot koploper", "Tot voorganger", "Straf", "In tijd verwerkt", "Niet in tijd verwerkt", "afgeleid", "Status", "Datum", "Einddatum", "Starttijd", "Tijdzone", "Locatie", "Plaats", "Land", "ronde", "ronden"],
    "pl": ["Do lidera", "Do poprzednika", "Kara", "Wliczona do czasu", "Niewliczona do czasu", "na podstawie danych", "Status", "Data", "Data zakończenia", "Godzina startu", "Strefa czasowa", "Miejsce", "Miasto", "Kraj", "okrążenie", "okrążeń", "okrążenia"],
    "ja": ["首位との差", "直前との差", "ペナルティ", "タイムに反映済み", "タイムに未反映", "推定", "ステータス", "日付", "終了日", "開始時刻", "タイムゾーン", "会場", "都市", "国", "周", "周"],
    "zh": ["距第一名", "距前一名", "处罚", "已计入用时", "未计入用时", "推断", "状态", "日期", "结束日期", "开始时间", "时区", "场地", "城市", "国家", "圈", "圈"],
    "zh-Hant": ["距第一名", "距前一名", "處罰", "已計入用時", "未計入用時", "推斷", "狀態", "日期", "結束日期", "開始時間", "時區", "場地", "城市", "國家", "圈", "圈"],
    "ko": ["선두와 차이", "앞 순위와 차이", "페널티", "기록에 포함됨", "기록에 미포함", "추정", "상태", "날짜", "종료일", "시작 시간", "시간대", "장소", "도시", "국가", "바퀴", "바퀴"],
    "ru": ["До лидера", "До предыдущего", "Штраф", "Учтён во времени", "Не учтён во времени", "по косвенным данным", "Статус", "Дата", "Дата окончания", "Время старта", "Часовой пояс", "Место", "Город", "Страна", "круг", "кругов", "круга"]};
  function evidenceLanguage(o) {
    const lang = o.evidenceLanguage || "en";
    return Object.hasOwn(evidenceWords, lang) ? lang : "en";
  }
  const finished = {"en": "Finished", "es": "Finalizó", "pt": "Concluiu", "fr": "Classé", "de": "Im Ziel", "it": "Arrivato", "nl": "Gefinisht", "pl": "Ukończył", "ja": "完走", "zh": "完赛", "zh-Hant": "完賽", "ko": "완주", "ru": "Финишировал"};
  function word(o, key) {
    const fallback = key === "finished" ? finished[evidenceLanguage(o)] : evidenceWords[evidenceLanguage(o)][evidenceKeys.indexOf(key)];
    return esc(o.evidenceLabel ? o.evidenceLabel(key, fallback) : fallback);
  }
  function inferenceNotes(inferred, o = {}, status) {
    if (!inferred) return "";
    return evidenceKeys.slice(6,14).filter(key => typeof inferred[key] === "string" && inferred[key].trim())
      .map(key => {
        const label = key !== "status" ? word(o,key) : status === "finished" ? word(o,"finished") :
          Object.hasOwn(STATUS,status) ? STATUS[status] : word(o,"status");
        const source = word(o,"inferred");
        return '<span class="orr-note orr-evidence">' + label + ' (' + source + '): ' + esc(inferred[key]) + '</span>';
      }).join("");
  }
  function penaltyText(value, seconds) {
    if (typeof value !== "string") return "";
    const text = value.trim();
    if (seconds == null) return text;

    // Printed effects and reasons can repeat the structured time in either order.
    const matches = n => Number(n.replace(/\s/g, "").replace(",", ".")) === seconds;
    const leading = /^(?:penalty\s*(?:[:·–—]\s*)?)?([+-]?\s*\d+(?:[.,]\d+)?)\s*(?:seconds?|secs?|s)\b\s*[,;:·-]?\s*/i;
    const amount = /(?<![\p{L}\p{N}.,+-])([+-]?\s*\d+(?:[.,]\d+)?)\s*(?:seconds?|secs?|s)\b/giu;
    const rest = text.replace(leading, (all, n) => matches(n) ? "" : all);
    const cleaned = rest.replace(amount, (all, n) => matches(n) ? "" : all);
    return cleaned === rest ? rest : cleaned.replace(/\(\s*\)/g, "").trim().replace(/\s*[,;:·–—-]\s*$/, "").trim();
  }
  function resultNotes(e, o = {}) {
    const notes = Array.isArray(e.penalties) ? e.penalties.map(p => {
      if (!p) return "";
      const seconds = num(p.time_s);
      const value = seconds == null ? "" : (seconds > 0 ? "+" : "") + seconds + " s";
      const included = typeof p.included === "boolean" ? word(o,p.included ? "included" : "excluded") : "";
      const effect = penaltyText(p.effect, seconds).replace(/^\p{Ll}/u, c => c.toUpperCase());
      const reason = [effect, penaltyText(p.what, seconds)].filter(Boolean).map(esc).join(" · ");
      const count = Number.isSafeInteger(p.count) && p.count > 1 ? " ×" + p.count : "";
      return '<span class="orr-note orr-evidence">' + [word(o,"penalty")+count,value,included,reason].filter(Boolean).join(" · ") + "</span>";
    }).join("") : "";
    return notes + inferenceNotes(e.inferred,o,e.status);
  }
  function gapValue(g, o) {
    const laps = num(g?.laps), time = num(g?.time);
    const parts = [];
    if (laps != null) {
      const form = new Intl.PluralRules(evidenceLanguage(o)).select(laps);
      const unit = form === "one" ? "lap" : form === "few" && evidenceWords[evidenceLanguage(o)][16] ? "few" : "laps";
      parts.push("+" + laps + " " + word(o,unit));
    }
    if (time != null) parts.push("+" + secs(time) + " s");
    return parts.join(" ");
  }
  function timingColumns(E, cols, o) {
    if (E.some(e => num(e.total_time) != null)) cols.push(["time","Time",1,e => secs(e.total_time)]);
    for (const key of ["gap","interval"]) {
      if (E.some(e => num(e[key]?.time) != null || num(e[key]?.laps) != null))
        cols.push([key, word(o,key),1,e => gapValue(e[key],o)]);
    }
  }
  function fragmentPart(s) {
    return Array.from(String(s), function (c) {
      return /^[a-z0-9]$/i.test(c) ? c : "_" + c.codePointAt(0).toString(16) + "_";
    }).join("");
  }

  function raceLinks(prefix) {
    return function (kind) {
      return [prefix, kind].concat(Array.from(arguments).slice(1).map(fragmentPart)).join("-");
    };
  }

  function boards(rows, cid) {
    var groups = new Map(), result = [];
    function priority(c) { return c ? (c.published ? 2 : 0) + (c.kind === "official" ? 1 : 0) : -1; }
    rows.forEach(function (c) {
      var key = contestKey(c, cid);
      if (!groups.has(key)) groups.set(key, {finish: [], speed: []});
      var group = groups.get(key);
      if (c.kind === "finish" || c.kind === "official") group.finish.push(c);
      else if (c.kind === "speed") group.speed.push(c);
    });
    groups.forEach(function (group) {
      // A local ID, array order or publication flag cannot pair ambiguous orders.
      if (group.finish.length <= 1 && group.speed.length <= 1) {
        if (group.finish.length || group.speed.length) result.push({finish:group.finish[0], speed:group.speed[0]});
      } else {
        group.finish.sort(function (a,b) { return priority(b) - priority(a); });
        group.finish.forEach(function (c,i) { result.push({finish:c, ambiguous:true, ambiguousFinish:group.finish.length > 1, secondary:i>0}); });
        group.speed.forEach(function (c) { result.push({speed:c, detail:group.finish.length>0, ambiguous:true}); });
      }
    });
    return result.sort(function (a,b) { return priority(b.finish) - priority(a.finish); });
  }

  function provenance(c) {
    return (c.field ? " · " + esc(c.field) : "") +
      (c.published === true ? " · Published" : c.published === false ? " · Calculated" : "");
  }

  function makeWho(doc, o) {
    var parts = Object.create(null);
    (doc.participants || []).forEach(function (p) { parts[p.id] = p; });
    (doc.participants || []).forEach(function (p) {
      if (p.ref && !parts[p.ref]) parts[p.ref] = p;
    });
    var orgs = Object.create(null);
    (doc.organizations || []).forEach(function (g) { orgs[g.id] = g; });
    function lookup(pid) { return parts[pid] || o.participant?.(pid) || {id:pid}; }
    function label(p) {
      return nameText(p.callsign || p.name || p.ref || ("Unknown participant (" + p.id + ")"));
    }
    var who = function (pid) {
      var p = lookup(pid);
      if (p.unnamed) return "Unknown pilot";
      var h = o.name ? o.name(p) : null;
      if (h == null) {
        h = label(p);
        if (p.callsign && p.name && p.name !== p.callsign) h += ' <span class="orr-sub">' + nameText(p.name) + "</span>";
      }
      var u = o.href ? o.href(p) : null;
      return anchor(u,h);
    };
    who.options = o;
    who.unnamed = pid => lookup(pid).unnamed === true;
    who.org = function (id) { var g = orgs[id] || {}; return nameText(g.name || id); };
    who.short = function (pid) {
      var p = lookup(pid);
      if (p.unnamed) return "Unknown pilot";
      // A site may replace a participant's label for privacy, even in compact lists.
      var h = o.name ? o.name(p) : null;
      return h == null ? label(p) : h;
    };
    var sole = doc.classes && doc.classes.length === 1 && doc.classes[0].id;
    who.soleClass = sole || undefined;
    who.memberships = function (pid, key) {
      var p = lookup(pid), local = p.class_divisions || {};
      return new Set((p.divisions || []).concat(Object.hasOwn(local, key) ? local[key] : []));
    };
    who.divisions = function (entry, owner) {
      if (entry.org) return "";
      var key = entry.class || owner.class || sole;
      var labels = who.memberships(entry.participant, key);
      labels.delete(owner.division || owner.tier);
      return Array.from(labels).map(esc).join(", ");
    };
    who.members = function (pid) { var p = lookup(pid); return p && p.members ? p.members : null; };
    who.label = function (E) {  // "Team" when every entry is a team, else "Racer"
      return E.length && E.every(function (e) { var p = lookup(e.participant); return p && p.type === "team"; }) ? "Team" : "Racer";
    };
    return who;
  }

  var SCOPE = {team: ["Team", "Teams"], manufacturer: ["Maker", "Makers"], nation: ["Nation", "Nations"], club: ["Club", "Clubs"]};

  function table(head, rows, cls) {
    return '<div class="orr-tw"><table class="orr-t' + (cls ? " " + cls : "") + '"><thead><tr>' +
      head.map(function (c) { return "<th scope=\"col\"" + (c[1] ? ' class="orr-n"' : "") + ">" + esc(c[0]) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + rows.map(function (r) {
        return "<tr>" + r.map(function (v, i) { return "<td" + (head[i][1] ? ' class="orr-n"' : "") + ">" + (v == null ? "" : v) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table></div>";
  }

  function pos(e) {
    var st = Object.hasOwn(STATUS,e.status) && STATUS[e.status];
    if (e.position == null) return st ? '<span class="orr-st">' + st + "</span>" : "";
    return esc(e.position) + (st ? ' <span class="orr-st">' + st + "</span>" : "");
  }

  // Links come from the host. Do not accept script URLs or network paths.
  function anchor(url, content) {
    if (typeof url !== "string" || !url || /[\u0000-\u001f\u007f\\]/.test(url) ||
        /^\s*\/\//.test(url) || (/^\s*[a-z][a-z\d+.\-]*:/i.test(url) && !/^https?:\/\//i.test(url))) return content;
    return '<a href="' + esc(url) + '">' + content + '</a>';
  }

  function headingLink(o, target, name) {
    return anchor(o.link && o.link(target), nameText(name));
  }

  function classAttr(...names) {
    const value = names.filter(Boolean).join(" ");
    return value ? ' class="' + esc(value) + '"' : "";
  }

  // A column's key, not its heading, identifies it to styles and renderers.
  // Only selected columns contribute attributes, including the row's place
  // and TQ. Sorting cannot change these facts about the recorded result.
  // Public rankings use the same row and sort values in static exports and
  // live pages. Only host-defined column callbacks may return trusted HTML.
  function rankingLayout(cols, opt, PHONE, esc) {
    // phones: secondary columns ("opt") become a small line under the main cell, so the table reads as a list
    const isSub = c => PHONE && /\bopt\b/.test(c.cls || "") && !c.nosub;
    const shown = PHONE ? cols.filter(c => !/\bopt\b/.test(c.cls || "")) : cols;
    const subs = cols.filter(isSub);
    // Only archive hosts may add a flag. Ordinary sites never request one.
    const flag = opt.siteKind === "archive" ? cols.find(c=>c.flag) : null;
    // The compact host can lay out rows independently. Keep their table roles explicit.
    const club = opt.siteKind === "club";
    const mainK = (cols.find(c => c.main) || cols.find(c => /^(Pilot|Race|Champion|Leader|Championship|Class)$/.test(c.label)) || shown[1] || shown[0] || {}).k;
    const cell = (c, r) => c.html ? c.html(r) : esc(r[c.k]);
    const plain = h => String(h).replace(/<[^>]+>/g, "").trim();
    const subline = r => { const parts = subs.map(c => { const v = cell(c, r); if (v == null || plain(v) === "") return "";
      const lab = c.sub ?? plain(c.label); return lab ? `${esc(lab)}&nbsp;${v}` : v; }).filter(Boolean);
      return parts.length ? `<div class="subl">${parts.map(x => `<span class="nw">${x}</span>`).join(" · ")}</div>` : ""; };  // each piece whole, never split mid-date
    const sv = r => esc(JSON.stringify(Object.fromEntries(shown.map(c => [c.k, c.sort ? c.sort(r) : r[c.k]]).filter(([, v]) => v != null && typeof v !== "object"))));
    return {shown, row: (r, ri) => `<tr data-i="${ri}" data-s="${sv(r)}"${club ? ' role="row"' : ""}${opt.rowCls ? ` class="${opt.rowCls(r)}"` : ""}>${shown.map(c => `<td class="${c.num ? "n" : ""}${c.wrap ? " w" : ""}${c.label === "Pilot" ? " nm" : ""} ${c.cls || ""}${c.seq ? " seqc" : ""}${PHONE && c.k === mainK && subs.length ? " hassub" : ""}"${club ? ' role="cell"' : ""}${c.seq ? ` data-seq="${esc(r[c.k] ?? "")}"` : ""}>${flag===c?c.flag(r):""}${cell(c, r)}${PHONE && c.k === mainK ? subline(r) : ""}</td>`).join("")}</tr>`};
  }

  function renderRankingTable(cols, sorted, key, asc = true, opt = {}, PHONE = false, escaper = esc) {
    const {shown,row} = rankingLayout(cols,opt,PHONE,escaper);
    const club = opt.siteKind === "club";
    const group = club ? ' role="rowgroup"' : "";
    const rowRole = club ? ' role="row"' : "";
    const band = g => g ? `<tr class="gaprow"${rowRole}><td colspan="${shown.length}"${club ? ' role="cell"' : ""}>${g}</td></tr>` : "";
    const first = opt.before ? band(opt.before(sorted)) : "";
    const rendered = sorted.flatMap((r, ri) => {
      const html = row(r, ri);
      const gap = opt.after ? band(opt.after(r, sorted[ri + 1])) : "";
      return gap ? [html, gap] : [html];
    });
    if (first) rendered.unshift(first);
    const bodies = [];
    // Compact hosts can defer layout for groups of offscreen rows.
    const size = club ? 25 : Math.max(rendered.length, 1);
    for (let i = 0; i < rendered.length || i === 0; i += size) {
      bodies.push(`<tbody${group}>${rendered.slice(i, i + size).join("")}</tbody>`);
    }
    return `<thead${group}><tr${rowRole}>${shown.map(c => `<th scope="col" data-k="${c.k}"${c.descending ? " data-descending" : ""} class="${c.num ? "n" : ""} ${c.cls || ""}${c.nosort ? " nosort" : ""} ${c.k === key ? "sorted" + (asc ? " asc" : "") : ""}"${club ? ' role="columnheader"' : ""}${c.k === key ? ` aria-sort="${asc ? "ascending" : "descending"}"` : ""}>${/<a\b/.test(c.label) || c.nosort ? c.label : `<button type="button" class="thb">${c.label}</button>`}</th>`).join("")}</tr></thead>
      ${bodies.join("")}`;
  }

  // Local to a single document. Keep equal values in their published order.
  function wireRankingTable(table) {
    const bodies = [...table.tBodies].map(body => ({body, length:body.rows.length}));
    const order = bodies.flatMap(({body}) => [...body.rows]);
    const rows = order.filter(r => r.hasAttribute("data-s")).map(row =>
      ({row,values:JSON.parse(row.dataset.s)}));
    const bands = order.filter(row => row.classList.contains("gaprow"));
    const collator = new Intl.Collator(table.closest("[lang]")?.lang || undefined,{numeric:true});
    function arrange(nodes) {
      let start = 0;
      for (const {body, length} of bodies) {
        const group = nodes.slice(start, start + length);
        start += length;
        if (!body.moveBefore) { body.append(...group); continue; }
        // Reorder in place to keep the browser's row state and deferred layouts.
        let next = null;
        for (let i = group.length - 1; i >= 0; i--) {
          const row = group[i];
          if (row.parentNode !== body || row.nextSibling !== next) body.moveBefore(row, next);
          next = row;
        }
      }
    }
    table.tHead.addEventListener("click", event => {
      const header = event.target.closest("button")?.closest("th[data-k]");
      if (!header) return;
      const key = header.dataset.k;
      const current = header.getAttribute("aria-sort");
      const ascending = current ? current === "descending" : !header.hasAttribute("data-descending");
      for (const h of table.tHead.querySelectorAll("th")) {
        h.removeAttribute("aria-sort");
        h.classList.remove("sorted","asc");
      }
      header.setAttribute("aria-sort",ascending ? "ascending" : "descending");
      header.classList.add("sorted");
      header.classList.toggle("asc",ascending);
      const original = key === table.dataset.initial && ascending;
      for (const band of bands) band.hidden = !original;
      if (original) { arrange(order); return; }
      const sorted = rows.slice().sort((a,b) => {
        const x = a.values[key], y = b.values[key];
        if (x == null || y == null) return (x == null) - (y == null);
        const delta = typeof x === "number" ? x-y : collator.compare(x,y);
        return ascending ? delta : -delta;
      });
      arrange([...sorted.map(r => r.row), ...bands]);
    });
  }

  function raceTable(rows, available, o, kind, layout) {
    const styles = o.styles || {}, labels = o.labels || {};
    const hooks = o.hooks !== false;
    const definitions = new Map(available.map(col => [col[0], col]));
    for (const col of o.extraColumns || []) {
      if (!col.key || definitions.has(col.key) || typeof col.value !== "function")
        throw new TypeError("Expected a unique column key and a value function");
      definitions.set(col.key, [col.key, col.label || col.key, !!col.numeric, (entry, i) => {
        const value = esc(col.value(entry, i));
        return value && col.href ? anchor(col.href(entry, i), value) : value;
      }]);
    }
    const keys = o.columns || Array.from(definitions.keys());
    const cells = Array.from(new Set(keys)).filter(key => definitions.has(key)).map(key => {
      const [,title,numeric,render,meta = {}] = definitions.get(key);
      const cls = Object.hasOwn(styles.columns || {}, key) ? styles.columns[key] : numeric ? styles.numeric ?? "orr-n" : "";
      const order = layout?.interactive && layout.sort.get(key);
      const attr = hooks ? ' data-orr-column="' + esc(key) + '"' : "";
      const custom = Object.hasOwn(o.renderers || {},key) ? o.renderers[key] : null;
      if (custom != null && typeof custom !== "function") throw new TypeError("Expected a cell renderer for " + key);
      return {key,order,cls,attr,meta,custom,title:Object.hasOwn(labels,key) ? labels[key] : title,render};
    });
    if (!cells.length) return "";
    const showPosition = cells.some(cell => cell.key === "position");
    const qualifiers = cells.filter(cell => cell.meta.tq);
    const css = styles.table ?? (kind === "heat" ? "orr-t orr-heat" : "orr-t");
    const aria = o.ariaLabel ? ' aria-label="' + esc(o.ariaLabel) + '"' : "";
    const empty = esc(o.empty);
    return '<div class="' + esc(styles.wrapper ?? "orr-tw") + '"><table class="' + esc(css) + '"' + aria + (cells.some(c=>c.key === "interval") ? " data-orr-interval" : "") + '><thead><tr>' +
      cells.map(cell => '<th scope="col"' + cell.attr + classAttr(cell.cls) +
        (cell.order ? ' data-orr-order="' + cell.order + '"' : "") + '>' + esc(cell.title) + '</th>').join("") +
      '</tr></thead><tbody>' + rows.map((row,i) => {
        const values = layout?.rows[i].cells;
        const position = showPosition && positionOf(values ? values.position : row.position);
        const winner = position === 1 && styles.winner;
        let attrs = classAttr(hooks && "orr-row",winner);
        if (hooks) {
          if (position) attrs += ' data-position="' + position + '"';
          if (showPosition && (row.status === "finished" || Object.hasOwn(STATUS,row.status)))
            attrs += ' data-status="' + esc(row.status) + '"';
          if (qualifiers.some(cell => cell.meta.tq(row,i))) attrs += ' data-tq="true"';
        }
        const notes = !layout && (row.penalties || row.inferred) ? resultNotes(row,o) : "";
        return '<tr' + attrs + '>' + cells.map(cell => {
          const value = cell.render(row,i);
          const delta = cell.meta.delta && num(value) != null;
          let attr = cell.attr + classAttr(cell.cls,hooks && cell.key === "position" && "orr-position",
            hooks && delta && cell.meta.delta);
          if (hooks && delta) attr += ' data-direction="' + (value > 0 ? "up" : value < 0 ? "down" : "same") + '"';
          if (cell.order && cell.key !== "racer") {
            const raw = values[cell.key];
            const key = raw?.laps != null ? [raw.laps,raw.time ?? null] : raw ?? null;
            attr += ' data-orr-value="' + esc(JSON.stringify(key)) + '"';
          }
          const formatted = cell.meta.delta ? deltaCell(value,o,cell.key === "ratingChange") : value;
          const html = formatted == null || formatted === "" ? empty : String(formatted);
          // Callbacks belong to the host, never to the document. The return
          // value is trusted HTML. Preserve the original sort value and scope.
          const body = cell.custom?.(row,{html,key:cell.key,index:i,kind}) ?? html;
          // Host styles may select td, so a row header is the host's choice.
          return o.rowHeaders && cell.key === "racer" ? '<th scope="row"' + attr + '>' + body + '</th>' :
            '<td' + attr + '>' + body + '</td>';
        }).join("") + '</tr>' + (notes ? '<tr class="orr-evidence-row"><td colspan="' + cells.length +
          '"><div class="orr-evidence-line">' + notes + '</div></td></tr>' : "");
      }).join("") + '</tbody></table></div>';
  }

  function markOf(e, c) {
    const m = e.mark ?? e.marks?.[c.measure];
    if (num(m) != null) return ["points","laps","number","elimination"].includes(c.measure) ? esc(m) : secs(m);
    if (num(m?.laps) != null) return [m.laps + (m.laps === 1 ? " lap" : " laps"), secs(m.time)].filter(Boolean).join(" · ");
    return esc(e.result);
  }

  // "best lap (seconds)" becomes "best lap", in one pass whatever the length.
  function withoutUnit(label) {
    const at = label.endsWith(")") && !/[\n\r\u2028\u2029]/.test(label) ? label.indexOf("(") : -1;
    return at < 0 ? label : label.slice(0, at).trimEnd();
  }

  function measureLabel(c) {
    return c.measure_label || (c.measure && measureText(c.measure)) || "";
  }

  function qualifierBadge(o) {
    return '<abbr class="' + esc(o.styles?.tq ?? "orr-tq") + '" title="Top Qualifier">TQ</abbr>';
  }

  function racerCell(e, who, tq) {
    const o = who.options;
    let name = e.org != null ? who.org(e.org) : who(e.participant);
    if (tq && !who.unnamed(e.participant)) name += ' ' + qualifierBadge(o);
    const members = e.members || who.members(e.participant);
    if (members?.length) name += ' <span class="' + esc(o.styles?.members ?? "orr-sub") + '">' +
      (e.members ? members.map(who).join("<br> ") : members.map(who.short).join(", ")) + "</span>";
    return name + detail(e.note);
  }

  function classTable(c, who, timeLabel, extras = [], comparisons) {
    const E = c.entries, o = who.options;
    const hasMark = E.some(e => markOf(e,c) !== "");
    const cols = [
      ["position","#",1,pos],
      ["racer",SCOPE[c.scope]?.[0] || who.label(E),0,(e,i) => racerCell(e,who,comparisons?.[i]?.tq),
        {tq:(_,i) => comparisons?.[i]?.tq === true}]
    ];
    const divisions = E.map(e => who.divisions(e, c));
    if (divisions.some(Boolean)) cols.push(["division","Division",0,(_,i) => divisions[i]]);
    if (E.some(e => e.lap_count != null)) cols.push(["count","Laps",1,e => esc(e.lap_count)]);
    if (hasMark) cols.push(["mark",timeLabel || cap(measureLabel(c)) || "Time",1,e => markOf(e,c)]);
    timingColumns(E,cols,o);
    if (E.some(e => num(e.points) != null)) cols.push(["points","Points",1,e => esc(num(e.points))]);
    if (!c.measure) {
      const other = new Set();
      E.forEach(e => Object.keys(e.marks || {}).forEach(key => { if (num(e.marks[key]) != null) other.add(key); }));
      other.forEach(key => cols.push(["marks."+key,cap(measureText(key) || key),1,e => markOf({mark:e.marks?.[key]},{measure:key})]));
    }
    return evidenceHTML(c.evidence) + raceTable(E, cols.concat(extras,rankingColumns(c,who)), o, c.kind);
  }

  function deltaCell(n, o, plain = false) {
    if (num(n) == null) return "";
    if (plain) return (n > 0 ? "+" : "") + esc(n);
    const value = n > 0 ? "+" + n : n < 0 ? "−" + Math.abs(n) : "0";
    const style = n && o.styles?.[n > 0 ? "gain" : "loss"];
    return style ? '<span class="' + esc(style) + '">' + value + '</span>' : value;
  }

  // A host can supply one already selected classification or heat without
  // making the complete record available to its page renderer.
  function renderTable(board, options = {}) {
    const {kind, entries} = board;
    if (!Array.isArray(entries)) throw new TypeError("Expected an array of entries");
    const who = makeWho(kind === "racers" ? {participants:entries} : options, options);
    if (kind === "racers") return rosterTable(entries.filter(p => !p.unnamed), who, options);
    if (kind === "heat") return heatTable(board, who, board);
    if (!["finish","official","speed","qualifying","grid","points"].includes(kind))
      throw new RangeError("Unknown race table " + kind);
    const extra = [];
    const comparison = options.comparison && entries.map((e,i) => options.comparison(e,i));
    if (comparison) {
      for (const [key,title] of [["qualifying","Qualified"],["change","Places gained"],["speed","Speed rank"]]) {
        if (comparison.some(row => num(row?.[key]) != null)) extra.push([key,title,1,
          (_,i) => num(comparison[i]?.[key]),key === "change" ? {delta:"orr-movement"} : {}]);
      }
    }
    return classTable(board, who, null, extra, comparison);
  }

  function positionOf(n) { return Number.isSafeInteger(n) && n > 0 ? n : null; }

  function change(start, entry) {
    if (!positionOf(start) || !positionOf(entry.position) || entry.status && entry.status !== "finished") return null;
    return start - entry.position;
  }

  function qualifyingPositions(c, who) {
    var evidence = c.evidence && c.evidence.results || {};
    if (["missing", "lost", "not-applicable"].includes(evidence.coverage) || evidence.origin === "reconstructed")
      return new Map();
    var positions = new Map(), seen = new Set();
    for (var e of c.entries) {
      if (!e.participant || e.org != null || seen.has(e.participant) || e.class && c.class && e.class !== c.class) return new Map();
      seen.add(e.participant);
      if (who.unnamed(e.participant)) continue;
      if (positionOf(e.position) && (!e.status || e.status === "finished") &&
          !(e.withheld || []).some(function (field) { return ["position","participant","status"].includes(field); }))
        positions.set(e.participant, e.position);
    }
    return positions;
  }

  function contestKey(row, cid) {
    return JSON.stringify([row.class || cid, row.field, row.scope || "participant"]);
  }

  function finishingExtras(fin, speed, qualifying, grids, cid, o) {
    const extras = [], key = contestKey(fin, cid), scope = fin.scope || "participant";
    const qual = qualifying.get(key);
    const hasQual = qual && fin.entries.some(e => qual.has(e.participant));
    if (hasQual) extras.push(["qualifying","Qualified",1,e => {
      const n = qual.get(e.participant);
      return n === 1 ? "1 " + qualifierBadge(o) : esc(n);
    },{tq:e => qual.get(e.participant) === 1}]);
    if (speed) {
      const entries = new Map();
      const entryKey = e => e.org != null ? "org:" + e.org : "participant:" + e.participant;
      speed.entries.forEach(e => {
        const id = entryKey(e);
        entries.set(id, entries.has(id) ? null : e);
      });
      const get = e => entries.get(entryKey(e));
      if (fin.entries.some(get)) {
        extras.push(["speed","Speed rank",1,e => get(e) ? pos(get(e)) : ""]);
        if (speed.entries.some(e => markOf(e,speed) !== ""))
          extras.push(["speedMark",cap(measureLabel(speed)) || "Speed mark",1,e => get(e) ? markOf(get(e),speed) : ""]);
      }
    }
    const grid = fin.session && grids.get(JSON.stringify([key, fin.session]));
    const start = e => e.start ?? grid?.get(e.participant);
    if (scope === "participant" && fin.entries.some(e => start(e) != null)) {
      extras.push(["start","Start",1,e => esc(start(e))]);
      if (fin.entries.some(e => change(start(e),e) != null))
        extras.push(["change","Places gained",1,e => change(start(e),e),{delta:"orr-movement"}]);
    } else if (hasQual && fin.entries.some(e => change(qual.get(e.participant),e) != null)) {
      extras.push(["change","Change from qualifying",1,e => change(qual.get(e.participant),e),{delta:"orr-movement"}]);
    }
    return extras;
  }

  function lapRange(a, b) { return a == null ? "" : a === b || b == null ? "lap " + a : "laps " + a + "–" + b; }

  function stintText(st, who, showEq) {
    var eq = showEq && st.equipment ? Object.keys(st.equipment).map(function (k) {
      var v = st.equipment[k]; return v && typeof v === "object" ? (v.spec || v.model || v.brand || "") : v;
    }).filter(Boolean).join(", ") : "";
    var label = [st.member != null ? (who.short ? who.short(st.member) : who(st.member)) : "", esc(eq)].filter(Boolean).join(" ");
    var range = st.lap_from == null ? "" : esc(st.lap_from) + (st.lap_to != null && st.lap_to !== st.lap_from ? "–" + esc(st.lap_to) : "");
    return label + (range ? ' <span class="orr-m">' + range + "</span>" : "");
  }

  function controlLine(h) {
    return (h.race_control || []).length ? '<p class="orr-note orr-rc">' + h.race_control.map(function (c) {
      var what = CONTROL[c.kind] != null ? CONTROL[c.kind] : c.kind;
      return esc([what, lapRange(c.lap_from, c.lap_to)].filter(Boolean).join(", ")) + (c.what ? " (" + esc(c.what) + ")" : "");
    }).join(" · ") + "</p>" : "";
  }

  function numberedLaps(entry) {
    let last = 0;
    return (entry.laps || []).map(lap => {
      last = lap?.lap ?? last + 1;
      return {number:last, time:num(typeof lap === "object" ? lap?.time : lap), valid:lap?.valid !== false};
    });
  }

  function lapList(laps, entry, o) {
    if (!laps.length) return "";
    const numbered = o.lapNumbers || entry.laps.some(lap => lap?.lap != null);
    const text = laps.map(({time,number,valid}) => {
      const value = time == null ? "–" : time.toFixed(3);
      const label = !numbered ? "" : o.lapNumbers ? "<small>" + esc(number === 0 ? "Start" : number) + "</small> " : "#" + esc(number) + " ";
      const result = valid ? value : o.showExcludedTimes === false || time == null ?
        '<span title="Excluded lap">Excluded</span>' : "<del>" + value + "</del> (invalid)";
      return o.lapNumbers ? "<span>" + label + result + "</span>" : label + result;
    }).join(o.lapNumbers ? "" : " · ");
    const html = '<span class="' + esc(o.styles?.laps ?? "orr-laps") + '">' + text + '</span>';
    return laps.length > 20 && o.compactLaps === true ?
      '<details class="orr-lapx"><summary>' + laps.length + ' laps</summary>' + html + '</details>' : html;
  }

  function heatTable(h, who, s) {
    const E = h.entries || [], o = who.options;
    const laps = E.map(numberedLaps);
    const best = E.map((e,i) => {
      if (num(e.marks?.best_lap) > 0) return e.marks.best_lap;
      if (["missing","lost","not-applicable"].includes(e.evidence?.laps?.coverage)) return null;
      let best = null;
      for (const lap of laps[i]) if (lap.valid && lap.number > 0 && lap.time > 0 && (best == null || lap.time < best)) best = lap.time;
      return best;
    });
    const cols = [["position","#",1,pos],["racer",who.label(E),0,e => racerCell(e,who)]];
    const divisions = E.map(e => who.divisions(e,s));
    if (divisions.some(Boolean)) cols.push(["division","Division",0,(_,i) => divisions[i]]);
    if (E.some(e => e.start != null)) cols.push(["start","Start",1,e => esc(e.start)]);
    if (E.some(e => change(e.start,e) != null))
      cols.push(["change","Places gained",1,e => change(e.start,e),{delta:"orr-movement"}]);
    if (E.some(e => e.evidence)) cols.push(["evidence","Evidence",0,e => evidenceHTML(e.evidence)]);
    if (E.some(e => e.attempt || e["x-orr-attempt"])) cols.push(["attempt","Attempt",0,e => {
      const a = e.attempt || e["x-orr-attempt"];
      return a ? esc(a.sequence) + " · " + esc(a.status) + detail(a.reason) : "";
    }]);
    if (E.some(e => e.lap_count != null)) cols.push(["count","Laps",1,e => esc(e.lap_count)]);
    timingColumns(E,cols,o);
    if (best.some(x => x != null)) cols.push(["best","Best recorded lap",1,(_,i) => secs(best[i])]);
    if (E.some(e => e.points != null)) cols.push(["points","Pts",1,e => esc(e.points)]);
    const stops = e => Array.isArray(e.pit_stops) && e.pit_stops.length || "";
    if (E.some(stops)) cols.push(["stops","Stops",1,stops]);
    if (E.some(e => e.stints?.length > 1 || e.stints?.some(st => st.member != null)))
      cols.push(["stints",s.format?.legs ? "Legs" : "Stints",0,e => {
        const stints = e.stints || [], equipment = new Set(stints.map(st => JSON.stringify(st.equipment || null)));
        const show = equipment.size > 1 || stints.every(st => st.member == null);
        return '<span class="orr-laps">' + stints.map(st => stintText(st,who,show)).join(" · ") + "</span>";
      }]);
    if (laps.some(list => list.length)) cols.push(["laps","Lap times (s)",0,(e,i) => lapList(laps[i],e,o)]);
    return raceTable(E,cols,o.view === "laps" ? {columns:["racer","laps"],...o} : o,"heat");
  }

  function repeatText(p) {
    function heats(n) { return n + (n === 1 ? " heat" : " heats"); }
    var wins = p.until && p.until.wins;
    if ((!wins && !p.count) || !Array.isArray(p.rank) || !p.rank.length) return "";
    var text = wins ? "First to " + wins + (wins === 1 ? " win" : " wins") +
      (p.max_heats ? ", up to " + heats(p.max_heats) : "") : "Run " + heats(p.count);
    if (p.opening_win) text += ". Only an entrant with confirmed eligibility can win outright by winning the first heat";
    var order = p.rank.map(function (key) {
      if (key === "wins") return "most wins";
      if (key === "last") return "best finish in the last heat";
      if (key === "position-sum") return p.best === 1 ? "best finish" : "lowest sum of " +
        (p.best ? "the best " + p.best + " finishes" : "all finishing places");
    });
    return text + (wins ? ". Decide any remaining places by " : ". Rank by ") +
      order.join(", then ") + ". Entrants still tied share a place.";
  }

  function openingEligibility(eligible, label) {
    if (eligible === null) return detail("No entrant is eligible for an opening win.");
    if (!eligible) return detail("Opening win eligibility is unconfirmed.");
    return '<span class="orr-note">Eligible for an opening win · ' + label(eligible.participant) +
      " · " + esc(eligible.reason) + "</span>";
  }

  // Use the organizer's label for each side independently. An unfinished
  // draw may belong to more than one bracket, so infer only unique links.
  function bracketGuide(doc, who) {
    var defaults = {winners:"Winners bracket", elimination:"Elimination bracket", final:"Final"};
    var brackets = new Map(), membership = new Map(), sessions = new Map(), heats = new Map();
    (doc.brackets || []).forEach(function (b) {
      brackets.set(b.id, b);
      (b.sessions || []).forEach(function (id) { membership.set(id, membership.has(id) ? null : b); });
    });
    (doc.sessions || []).forEach(function (s) { sessions.set(s.id, s); });
    function label(s, h, key) {
      if (key === "losers") key = "elimination";
      if (!Object.hasOwn(defaults, key)) return "";
      var ref = h && h.bracket || s.bracket;
      var b = ref ? brackets.get(ref) : membership.get(s.id);
      return s.side_labels && s.side_labels[key] || b && b.side_labels && b.side_labels[key] || defaults[key];
    }
    // Keep each progression beside its source result. A qualifier may only
    // have a destination, in which case show the note with that grid.
    var notes = new Map();
    (doc.progressions || []).forEach(function (row) {
      var to = row.to || {}, point = row.from && row.from.session ? row.from : to;
      var title;
      if (row.reason === "time-qualifier" || row.reason === "fastest-loser") title = "Qualified on time";
      else if (row.reason === "to-elimination-bracket" || row.reason === "drop-to-losers") {
        var s = sessions.get(to.session);
        if (!s) return;
        if (!heats.has(s)) heats.set(s, new Map((s.heats || []).map(function (h) { return [h.id, h]; })));
        title = "To " + label(s, heats.get(s).get(to.heat), "elimination");
      } else return;
      var key = JSON.stringify([point.session,point.heat]);
      if (!notes.has(key)) notes.set(key, new Map());
      var group = notes.get(key);
      if (!group.has(title)) group.set(title, []);
      group.get(title).push(row.participant);
    });
    function summaries(s, h) {
      var group = notes.get(JSON.stringify([s.id,h && h.id])), text = "";
      if (group) group.forEach(function (ids, title) {
        text += '<span class="orr-note"><strong>' + esc(title) + "</strong> · " + ids.map(who.short).join(", ") + "</span>";
      });
      return text;
    }
    function parent(s) { return s.bracket ? brackets.get(s.bracket) : membership.get(s.id); }
    function division(s, h) {
      return brackets.get(h?.bracket)?.division || s.division || s.tier || parent(s)?.division;
    }
    function classId(s, h) {
      return brackets.get(h?.bracket)?.class || s.class || parent(s)?.class;
    }
    function bracket(s,h) { return h?.bracket || s.bracket || membership.get(s.id)?.id; }
    return {label:label, summaries:summaries, division:division, bracket:bracket, classId:classId};
  }

  // Describe only a recorded draw. Format names and templates supply no defaults.
  function sessionDraw(s, guide) {
    var d = s.rules && s.rules.draw, f = s.format || {};
    if (!d) return null;
    function positive(n) { return Number.isSafeInteger(n) && n > 0; }
    function count(n, unit) { return n + " " + unit + (n === 1 ? "" : "s"); }
    function hasCut(row) { return row && positive(row.size) && positive(row.advance) && row.advance < row.size; }
    function cut(n) { return n === 1 ? "Winner advances" : "Top " + n + " advance"; }
    switch (d.type) {
      case "single-elimination":
        if (hasCut(d)) return ["Single elimination", "Up to " + d.size + " per heat · " + cut(d.advance) + " to the next round."];
        break;
      case "double-elimination":
        var from = guide.label(s, null, "winners"), to = guide.label(s, null, "elimination");
        if (d.size === 4 && d.advance === 2 && d.reset === false)
          return ["Four-racer double elimination", "Top two advance from each heat. In " + from + ", the others move to " + to + ". " +
            "One grand final decides the winner."];
        if (d.size == null && d.advance == null && typeof d.reset === "boolean")
          return ["Double elimination", "Head to head. A first loss moves a racer from " + from + " to " + to + ". " +
            (d.reset ? "If the unbeaten finalist loses, run a deciding heat." : "One grand final decides the winner.")];
        break;
      case "mains":
        if (hasCut(d) && (d.lower_size == null || positive(d.lower_size) && d.lower_size > d.advance))
          return ["Ladder mains", "A-Main up to " + d.size + " · Lower mains up to " + (d.lower_size || d.size) +
            " · " + cut(d.advance) + " from each lower main."];
        break;
      case "last-chance":
        if (hasCut(d)) return ["Last chance qualifier", "Final of up to " + d.size + ". For a larger field, reserve " +
          count(d.size - d.advance, "direct spot") + ". " + cut(d.advance) + " from the qualifier."];
        break;
      case "stages":
        if (Array.isArray(d.stages) && d.stages.length && d.stages.every(hasCut) && positive(d.final_size))
          return ["Multi-stage elimination", d.stages.map(function (row, i) {
            return "Stage " + (i + 1) + " · Up to " + row.size + " per heat · " + cut(row.advance) + ".";
          }).join(" ") + " Start the final when " + d.final_size + " or fewer remain."];
        break;
      case "round-robin":
        if (positive(d.cycles)) return ["Round robin", count(d.cycles, "race") +
          " per pair. Rank by total wins. Equal totals share a place."];
        break;
      case "heats":
        if (positive(d.size) && positive(d.rounds) && (d.seeding === "snake" || d.seeding === "groups"))
          return ["Seeded heats", count(d.rounds, "round") + " · Up to " + d.size + " per heat · " +
            (d.seeding === "snake" ? "Snake seeding" : "Consecutive seeds") +
            (d.rounds > 1 ? ". Rotate the starting order each round." : ".")];
        break;
      case "relay":
        if (positive(f.legs) && positive(f.laps_per_leg)) return ["Team relay",
          count(f.legs, "leg") + " of " + count(f.laps_per_leg, "lap") + " per team. Shortest elapsed time wins."];
        break;
      case "endurance":
        return ["Team endurance", "Most laps wins. Shorter elapsed time breaks ties."];
    }
    return null;
  }

  function selectSession(view, o, guide) {
    const {session:s} = view;
    if (o.sessionId != null && s.id !== o.sessionId) return;
    if (!["bracket","heat","laps"].includes(o.view)) return view;
    function inBracket(heat) {
      const id = guide.bracket(s,heat);
      if (o.bracketId != null) return id === o.bracketId;
      return id || s.kind === "bracket-round" || ["bracket-single","bracket-double"].includes(s.format?.type) ||
        ["single-elimination","double-elimination"].includes(s.rules?.draw?.type);
    }
    const heats = [], numbers = new Map();
    for (const heat of view.heats) {
      if (o.heatId != null && heat.id !== o.heatId) continue;
      if (o.view === "bracket" && !inBracket(heat)) continue;
      let selected = heat;
      if (o.view === "laps") {
        const entries = (heat.entries || []).filter(e => e.laps?.length && (o.participantId == null || e.participant === o.participantId));
        if (!entries.length) continue;
        selected = {...heat,entries};
      }
      heats.push(selected);
      numbers.set(selected,view.numbers.get(heat));
    }
    if (!heats.length && !(o.view === "bracket" && !view.heats.length && inBracket())) return;
    // Session-wide standings and seeds cannot be attributed to a subset.
    return {...view,heats,numbers,primary:view.primary && heats.length === (s.heats || []).length};
  }

  function sessionBlock(view, who, o, guide, link, notes) {
    var s = view.session, heats = view.heats;
    const singleHeat = o.view === "heat" || o.view === "laps";
    if (singleHeat) return heats.map(ht => heatBlock(ht, "", view, who, o, guide, link, notes)).join("");
    var repeat = s.rules && s.rules.repeat;
    var repeated = repeat && repeat.profile === "repeated-heats-v1";
    var sides = heats.map(function (h) { return guide.label(s, h, h.side); });
    var shared = sides.length && sides.every(function (side) { return side === sides[0]; }) ? sides[0] : "";
    var draw = sessionDraw(s, guide), seeds = Array.isArray(s.seeds) ? s.seeds : [];
    var open = (o.openSession && s.id === o.openSession) ||
      (o.open ? o.open.includes(s.kind) : heats.length || draw || seeds.length || repeated || view.primary);
    var n = heats.length, fmt = draw ? (s.name && s.name !== draw[0] ? draw[0] : "") :
      s.format && s.format.type ? s.format.type.replace(/-/g, " ") : "";
    var title = (s.group && s.name && s.name.indexOf(s.group) < 0 ? s.group + " · " : "") +
      (s.name || (draw && draw[0]) || shared || KIND_LABEL[s.kind] || s.id);
    if (fmt === "bracket double") fmt = "Double elimination";
    if (fmt === "bracket single") fmt = "Single elimination";
    if (fmt && title.toLowerCase().indexOf(fmt.toLowerCase()) >= 0) fmt = "";
    var sideLabel = shared && title.toLowerCase().indexOf(shared.toLowerCase()) < 0 ? shared : "";
    var h = '<details class="orr-s orr-k-' + esc(s.kind || "x") + '"' +
      (view.primary ? ' id="' + link("session",s.id) + '" data-orr-target' : "") + (open ? " open" : "") +
      (view.primary && o.openSession && s.id === o.openSession ? " data-orr-current" : "") + "><summary><b>" + nameText(title) +
      '</b> <span class="orr-m">' + [n > 1 ? n + " heats" : "", sideLabel, fmt !== "heats" && fmt, s.date]
        .filter(Boolean).map(function (x) { return "· " + esc(x); }).join(" ") + "</span></summary>";
    if (view.primary && draw) h += detail(draw[1]);
    if (view.primary && seeds.length) h += '<span class="orr-note"><strong>Seeds</strong> · ' + seeds.map(function (pid, i) {
      return (i + 1) + ".&nbsp;" + who.short(pid);
    }).join(" · ") + "</span>";
    if (view.primary && repeated) {
      h += detail(repeatText(repeat));
      if (repeat.opening_win) h += openingEligibility(s.opening_eligibility, who.short);
    }
    if (view.primary && s.note) h += '<p class="orr-note">' + esc(s.note) + "</p>";
    if (view.primary) h += evidenceHTML(s.evidence) + ruleLink(s, "Session rules") + notes("session", s.id);
    if (view.primary && s.standings?.length) h += classTable({...s,entries:s.standings},who);
    heats.forEach(function (ht, i) {
      h += heatBlock(ht, shared ? "" : sides[i], view, who, o, guide, link, notes);
    });
    return h + (view.primary ? guide.summaries(s) : "") + "</details>";
  }

  function heatBlock(ht, side, view, who, o, guide, link, notes) {
    const s = view.session;
    var name = ht.name || "Heat " + (ht.run || view.numbers.get(ht));
    if (side && name.toLowerCase().indexOf(side.toLowerCase()) < 0) name += " · " + side;
    var division = guide.division(s, ht);
    var heatLink = link("heat", s.id, ht.id);
    const target = {kind:"heat", id:heatLink, sessionId:s.id, heatId:ht.id, classId:guide.classId(s, ht), division};
    let h = '<section class="orr-heat-block" id="' + heatLink + '" data-orr-target tabindex="-1"><h4 class="orr-hn">' +
      headingLink(o,target,name) + (ht.status && ht.status !== "run" ? ' <span class="orr-m">· ' +
      esc(cap(ht.status)) + "</span>" : "") + "</h4>";
    h += heatTable(ht, who, {class:target.classId, division:division, format:s.format});
    if (o.view !== "laps") h += controlLine(ht) + guide.summaries(s, ht) +
      detail(ht.note) + evidenceHTML(ht.evidence) + notes("heat", s.id, ht.id);
    return h + "</section>";
  }

  // Place each heat in the division that actually races it. Classes can
  // publish extracted division standings for heats raced together.
  function classGroups(c, input, guide, o) {
    var groups = new Map();
    function group(name) {
      if (!groups.has(name)) groups.set(name, {name:name, tables:[], sessions:[]});
      return groups.get(name);
    }
    group(null);
    var declarations = c.divisions || [];
    (c.division_order || []).forEach(group);
    declarations.forEach(group);
    input.tables.forEach(function (row) {
      if (row.entries) {
        const place = e => positionOf(e.position) ?? Infinity;
        const entries = row.entries.slice().sort((a,b) => place(a) - place(b));
        group(row.division || null).tables.push({...row,entries});
      }
    });
    for (const view of input.sessions) {
      const s = view.session, parts = new Map(), division = guide.division(s) || null;
      for (const heat of view.heats) {
        const key = guide.division(s, heat) || null;
        if (!parts.has(key)) parts.set(key, []);
        parts.get(key).push(heat);
      }
      if (!parts.size) parts.set(division, []);
      const first = parts.has(division) ? division : parts.keys().next().value;
      for (const [name,heats] of parts) {
        const primary = view.primary && name === first && (o.division == null || heats.length === (s.heats || []).length);
        group(name).sessions.push({...view,heats,primary});
      }
    }
    return groups;
  }

  function contestSection(doc, rows, o, who, guide, superseded, link, notes, cid, level) {
    const full = ["race","class","division"].includes(o.view);
    const compact = o.view === "summary";
    const selected = c => o.classificationId == null || c.id === o.classificationId;
    var old = rows.tables.filter(function (c) { return superseded.has(c.id); });
    var current = rows.tables.filter(function (c) { return !superseded.has(c.id); });
    var other = current.filter(function (c) { return !["finish", "official", "speed"].includes(c.kind); });
    const showSessions = full || ["sessions","bracket","heat","laps"].includes(o.view);
    const showResults = (full || !showSessions) && !o.omit.includes("results");
    var summary = "", decided = "";
    var heading = "h" + level;
    function title(text) { return "<" + heading + ">" + text + "</" + heading + ">"; }
    function result(c, body) {
      return (c.method ? '<p class="orr-m">' + esc(c.method) + "</p>" : "") + body + detail(c.note) +
        notes("classification", c.id);
    }
    if (showResults) {
      if (full && old.length && old.length === rows.tables.length) {
        summary += '<p class="orr-m">No current result is available. Check the replacement links between classifications.</p>';
      }
      var qualifiers = new Map(), grids = new Map();
      other.forEach(function (c) {
        var key = contestKey(c, cid);
        if ((c.scope || "participant") !== "participant") return;
        if (c.kind === "qualifying" && c.published === true)
          qualifiers.set(key, qualifiers.has(key) ? null : qualifyingPositions(c, who));
        if (c.kind === "grid" && c.session) {
          var keySession = JSON.stringify([key, c.session]);
          grids.set(keySession, grids.has(keySession) ? null : qualifyingPositions(c, who));
        }
      });
      boards(current, cid).forEach(function (group) {
        var fin = group.finish, spd = group.speed;
        function label(c, text) {
          var name = c.name || (group.ambiguous ? c.id : "");
          var cls = !doc.classes && c.class ? " · " + esc(c.class) : "";
          return title(text + provenance(c) + (name ? " · " + esc(name) : "") + cls);
        }
        if (fin && selected(fin) && (full || compact || o.view === "finish")) summary += label(fin, group.secondary ? CLASS_LABEL[fin.kind] : "Final result") +
          result(fin, classTable(fin, who, null, finishingExtras(fin, spd, group.ambiguousFinish ? new Map() : qualifiers, grids, cid, o)));
        if (spd && selected(spd) && (full || o.view === "speed" || (compact && !fin && !group.detail))) {
          var speedHTML = label(spd, fin || group.detail ? "Speed order" : "Time board") + result(spd, classTable(spd, who));
          if (fin || group.detail) decided += speedHTML;
          else summary += speedHTML;
        }
      });
      const fallback = compact && !summary && ["points","qualifying","grid"].find(kind => other.some(c => c.kind === kind));
      other.forEach(function (c) {
        if (!selected(c) || (!full && o.view !== c.kind && fallback !== c.kind)) return;
        var ml = measureLabel(c), name = c.name || CLASS_LABEL[c.kind] || (SCOPE[c.scope] ? SCOPE[c.scope][1] : cap(c.kind));
        var qual = c.kind === "qualifying" && c.published === true && qualifiers.get(contestKey(c, cid));
        var extras = qual && Array.from(qual.values()).includes(1) ?
          [["tq","Top qualifier",1,e => qual.get(e.participant) === 1 ? qualifierBadge(o) : "",
            {tq:e => qual.get(e.participant) === 1}]] : [];
        decided += '<div class="orr-q">' + title(esc(name) + provenance(c) +
          (ml ? ' <span class="orr-m">· ' + esc(ml) + "</span>" : "")) +
          result(c, classTable(c, who, ml ? cap(withoutUnit(ml)) : "Result", extras)) + "</div>";
      });
      if (full) old.forEach(function (c) {
        decided += "<details><summary>Superseded result · " + esc(c.name || c.id) + provenance(c) + "</summary>" +
          result(c, classTable(c, who)) + "</details>";
      });
    }
    if (!showSessions) return {summary:summary + decided, detail:""};
    function priority(view) {
      var kind = view.session.kind;
      return ORDER[kind] != null ? ORDER[kind] : 4;
    }
    var sorted = rows.sessions.map(view => selectSession(view,o,guide)).filter(Boolean).map(function (view, i) { return [view, i]; }).sort(function (a, b) {
      var ka = priority(a[0]), kb = priority(b[0]);
      if (ka === 1 && kb === 1) return String(a[0].session.name || "").localeCompare(String(b[0].session.name || ""), "en", {numeric:true});
      return ka - kb || (ka < 5 ? b[1] - a[1] : a[1] - b[1]);
    }).map(function (x) { return x[0]; });
    var before = "", after = "";
    sorted.forEach(function (view) {
      var block = sessionBlock(view, who, o, guide, link, notes);
      if (priority(view) < 5) before += block;
      else after += block;
    });
    decided = before + decided + after;
    if (full && decided) {
      var planned = !rows.tables.length && !rows.sessions.some(function (view) { return view.heats.length; });
      decided = '<div class="orr-decided">' + title(planned ? "Race format" : "How the result was decided") + decided + "</div>";
    }
    return {summary:summary, detail:decided};
  }

  function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

  function ratingNum(v) {
    if (typeof v !== "number") return v == null ? "" : esc(v);
    return esc(Math.round(v) === v ? String(v) : String(Math.round(v * 100) / 100));
  }

  function className(doc, id) {
    var c = (doc.classes || []).find(function (item) { return item.id === id; });
    return esc(c && c.name || id);
  }

  function decisionHTML(doc, r, who, replaced) {
    var target = Object.keys(r.scope).map(function (field) {
      var id = r.scope[field];
      if (field === "whole") return doc.kind === "season" ? "Whole season" : "Whole race";
      if (field === "participant") return who(id);
      if (field === "class") return className(doc, id);
      return esc(cap(field)) + " " + esc(id);
    }).join(" · ");
    return '<div class="orr-ruling"><p class="orr-m">Ruling · ' + esc(r.id) +
      (replaced.has(r.id) ? " · Superseded" : "") + " · " + target +
      '</p><p><strong>' + esc(r.decision) + '</strong> ' + esc(r.reason) +
      '</p><p class="orr-m">' + [r.by,r.date,r.source,r.supersedes && "Replaces "+r.supersedes]
      .filter(Boolean).map(esc).join(" · ") + '</p></div>';
  }

  function rulingsHTML(doc, who, o) {
    var list = doc.rulings || [];
    var replaced = new Set(list.map(function (r) { return r.supersedes; }));
    return list.filter(function (r) {
      return !o.classId || !r.scope.class || r.scope.class === o.classId;
    }).map(function (r) { return decisionHTML(doc, r, who, replaced); }).join("");
  }

  function raceDecisions(doc, who, o, views) {
    const classifications = new Set(), sessions = new Set(), heats = new Set();
    for (const {groups} of views) for (const rows of groups.values()) {
      for (const table of rows.tables) classifications.add(table.id);
      for (const view of rows.sessions) {
        sessions.add(view.session.id);
        for (const heat of view.heats) heats.add(JSON.stringify([view.session.id,heat.id]));
      }
    }
    function matches(scope) {
      if (o.sessionId != null && scope.session !== o.sessionId ||
          o.heatId != null && scope.heat !== o.heatId ||
          o.classificationId != null && scope.classification !== o.classificationId ||
          o.participantId != null && scope.participant !== o.participantId) return false;
      if (o.classId == null && o.division == null) return true;
      if (o.classId != null && scope.class && scope.class !== o.classId ||
          o.division != null && scope.division && scope.division !== o.division) return false;
      if (scope.classification) return classifications.has(scope.classification);
      if (scope.heat) return heats.has(JSON.stringify([scope.session,scope.heat]));
      if (scope.session) return sessions.has(scope.session);
      return o.division != null ? scope.division === o.division : scope.class === o.classId;
    }
    var indices = new Map(), list = doc.rulings || [];
    var replaced = new Set(list.map(function (r) { return r.supersedes; }));
    function add(key, html) {
      if (!indices.has(key)) indices.set(key, []);
      indices.get(key).push(html);
    }
    list.forEach(function (r) {
      var s = r.scope;
      if (!matches(s)) return;
      var key = s.classification ? ["classification", s.classification] : s.heat ? ["heat", s.session, s.heat] :
        s.session ? ["session", s.session] : s.division ? ["division", s.class || doc.classes?.[0]?.id || "_", s.division] :
        s.class ? ["class", s.class] : s.participant ? ["participant", s.participant] : ["race"];
      add(JSON.stringify(key), decisionHTML(doc, r, who, replaced));
    });
    (doc.protests || []).forEach(function (r) {
      if (!matches(r)) return;
      var key = r.heat ? ["heat", r.session, r.heat] : r.session ? ["session", r.session] : ["race"];
      add(JSON.stringify(key), '<div class="orr-ruling"><p class="orr-m">Protest' +
        [r.id, r.outcome, r.date].filter(Boolean).map(function (v) { return " · " + esc(v); }).join("") +
        '</p><p>' + [r.by && who(r.by), r.against && "against " + who(r.against), esc(r.about)].filter(Boolean).join(" · ") +
        '</p>' + detail(r.decision) + detail(r.decided_by) + detail(r.note) + '</div>');
    });
    return function () {
      if (!arguments.length) return Array.from(indices.values()).flat().join("");
      var key = JSON.stringify(Array.from(arguments)), html = indices.get(key);
      indices.delete(key);
      return html ? html.join("") : "";
    };
  }

  function seasonHTML(doc, who, o) {
    var calendar = doc.calendar || doc.series || {}, season = doc.season || {}, league = doc.league || doc["x-orr-league"];
    var rounds = doc.rounds || [], groups = Array.isArray(doc.series) ? doc.series : doc["x-orr-series"] || [];
    var names = new Map(rounds.map(function (r) { return [r.id, r.name || r.id]; }));
    var titles = new Map(groups.map(function (s) { return [s.id, s.name]; }));
    function range(from, until) {
      if (from && until) return esc(from) + " – " + esc(until);
      return from ? "from " + esc(from) : until ? "through " + esc(until) : "";
    }
    function selected(row) { return !o.classId || !row.class || row.class === o.classId; }
    function results(scope) {
      var html = "", points = scope.scoring && scope.scoring.points;
      if (points && points.by_position) {
        html += '<p class="orr-m">Points by place · ' + esc(points.by_position.join(" / ")) + '</p>';
      }
      const selection = {...o,seriesId:scope === doc ? undefined : scope.id};
      html += boardSections(doc,{...selection,type:"standings"});
      if (!(o.omit || []).includes("ratings")) html += ratingsSection(doc,who,selection);
      (scope.champions || []).filter(selected).forEach(function (entry) {
        html += '<p>Champion' + (entry.class ? " · " + className(doc, entry.class) : "") +
          (entry.division ? ' · ' + esc(entry.division) : '') +
          ' · <strong>' + (entry.org ? who.org(entry.org) : who(entry.participant)) + '</strong></p>';
      });
      return html;
    }
    var h = '<div class="orr" data-orr-version="' + VERSION + '">';
    if (!(o.omit || []).includes("header")) {
      h += '<header class="orr-head"><h2>' + [calendar.name || calendar.id, season.name || season.id]
        .filter(Boolean).map(esc).join(" · ") + "</h2>";
      if (season.start || season.end) h += '<p>' + range(season.start,season.end) + '</p>';
      if (league) {
        h += '<p><strong>' + esc(league.name) + '</strong></p>';
        (league.operators || []).forEach(function (op) {
          h += '<p class="orr-m">Operated by ' + who.org(op.org) + ' ' + range(op.from,op.until) + '</p>';
        });
      } else if (calendar.organizer) h += '<p>' + esc(calendar.organizer) + '</p>';
      h += '</header>';
    }
    h += ruleLink(doc, "Season rules") + stagesHTML(doc) + rulingsHTML(doc, who, o) + results(doc);
    if (rounds.length) {
      h += "<h3>Rounds</h3>" + table([["Round",0],["Date",0],["Event",0],["Status",0]],
        rounds.map(function (r) { return [esc(r.name || r.id), esc(r.date), esc(r.event), esc(r.status)]; }));
    }
    groups.forEach(function (s) {
      if (o.classId && s.classes && !s.classes.includes(o.classId)) return;
      h += '<section class="orr-series"><h3>Series · ' + esc(s.name) + '</h3>';
      if (s.classes) h += '<p class="orr-m">' + s.classes.map(function (id) { return className(doc,id); }).join(", ") + '</p>';
      h += '<p>' + s.rounds.map(function (item) {
        return esc(names.get(item.round) || item.round) +
          (item.weight != null ? " × " + esc(item.weight) : "") + (item.must_count ? " (required)" : "");
      }).join(" · ") + '</p>';
      if (s.uses) h += '<p>Uses results from ' + s.uses.map(function (id) { return esc(titles.get(id) || id); }).join(", ") + '</p>';
      if (s.note) h += '<p>' + esc(s.note) + '</p>';
      h += ruleLink(s, "Series rules") + results(s) + '</section>';
    });
    return h + "</div>";
  }

  // A snapshot is a report of an order. Neither a points rule nor a rating
  // algorithm runs here. Keep the original entries for links and annotations.
  function dimensionsOf(board) {
    const dims = new Map((board.dimensions || []).map(d => [d.key,d]));
    for (const e of board.entries) for (const key of Object.keys(e.values || {})) {
      if (!dims.has(key)) dims.set(key,{key});
    }
    return Array.from(dims.values());
  }

  function ratingValue(entry, key) {
    const v = Object.hasOwn(entry.values || {},key) ? entry.values[key] : null;
    return v && typeof v === "object" ? v : {value:v};
  }

  function leaderboardRows(board, options = {}) {
    if (!Array.isArray(board?.entries)) throw new TypeError("Expected one leaderboard snapshot with entries");
    const rating = board.system != null, dims = rating ? dimensionsOf(board) : [];
    const primary = board.primary ?? dims[0]?.key;
    const list = [];
    const unnamed = new Set((options.participants || board.participants || []).filter(p => p.unnamed).map(p => p.id));
    for (const entry of board.entries) {
      if (unnamed.has(entry.participant)) continue;
      if (options.participantId != null && entry.participant !== options.participantId) continue;
      const cells = {};
      let previous;
      if (rating) {
        const v = ratingValue(entry,primary);
        cells.position = positionOf(v.rank);
        previous = positionOf(v.previous_rank);
        cells.change = num(v.change);
        for (const d of dims) {
          const item = ratingValue(entry,d.key);
          cells["value."+d.key] = item.value ?? item.grade ?? item.percentile ?? null;
          if (item.percentile != null) cells["percentile."+d.key] = item.percentile;
        }
      } else {
        cells.position = positionOf(entry.position);
        previous = positionOf(entry.previous_position);
        if (entry.points != null) cells.points = entry.points;
        for (const [id,value] of Object.entries(entry.by_round || {})) cells["round."+id] = value;
        if (entry.adjustments?.length) cells.adjustments = entry.adjustments.reduce((sum,item) => sum + item.points,0);
        if (entry.mark != null || board.measure)
          cells.mark = entry.mark ?? entry.marks?.[board.measure] ?? null;
        if (entry.lap_count != null) cells.count = entry.lap_count;
        if (entry.total_time != null) cells.time = entry.total_time;
      }
      if (previous && cells.position) cells.movement = previous - cells.position;
      list.push({entry,cells});
    }
    // A published position always wins over a numeric sort, even when tied
    // or incomplete. A grade or an unknown value does not imply a position.
    if (list.some(row => row.cells.position != null)) {
      list.sort((a,b) => (a.cells.position ?? Infinity) - (b.cells.position ?? Infinity));
    } else if (rating && primary) {
      const direction = dims.find(d => d.key === primary)?.higher_is_better === false ? 1 : -1;
      const score = row => num(ratingValue(row.entry,primary).value);
      list.sort((a,b) => {
        const x = score(a), y = score(b);
        return x == null || y == null ? Number(x == null) - Number(y == null) : direction * (x-y);
      });
    }
    return list;
  }

  function ratingCell(item, primary, o) {
    const text = [esc(item.grade),ratingNum(item.value)].filter(Boolean).join(" ");
    const extra = [];
    if (!primary && item.rank != null) extra.push("#" + esc(item.rank) + (item.of ? " of " + esc(item.of) : ""));
    if (!primary && item.change != null) extra.push(deltaCell(item.change,o));
    if (item.percentile != null) extra.push("Percentile " + ratingNum(item.percentile));
    if (item.uncertainty != null) extra.push("uncertainty " + ratingNum(item.uncertainty));
    if (item.provisional) extra.push("provisional");
    if (!text) return extra.join(" · ");
    return text + (extra.length ? ' <span class="orr-sub">' + extra.join(" · ") + '</span>' : "");
  }

  function roundColumns(rounds, rows) {
    const keys = new Set();
    for (const {entry} of rows) {
      for (const key of Object.keys(entry.by_round || {})) keys.add(key);
      for (const key of entry.dropped || []) keys.add(key);
    }
    const list = [];
    for (const item of rounds) if (keys.delete(item.id)) list.push(item);
    for (const id of keys) list.push({id});
    return list;
  }

  function leaderboardTable(board, who, o) {
    if (Array.isArray(board.columns)) {
      const columns = board.columns.map(column => [column.label, column.role === "points"]);
      const entries = board.entries.filter(row => o.participantId == null || row.participant === o.participantId);
      return table(columns, entries.map(row => row.cells.map(cell => '<span class="orr-printed-cell">' + esc(cell) + '</span>')));
    }
    const rows = leaderboardRows(board,o);
    const rating = board.system != null, dims = rating ? dimensionsOf(board) : [];
    const primary = board.primary ?? dims[0]?.key;
    const has = key => rows.some(row => row.cells[key] != null);
    const entries = rows.map(row => row.entry);
    const cols = [];
    const sort = new Map();
    function add(key,label,order,render,numeric = true,meta) {
      cols.push([key,label,numeric,render || ((e,i) => esc(rows[i].cells[key])),meta]);
      if (order) sort.set(key,order);
    }
    if (has("position") || entries.some(e => e.status)) {
      add("position",rating ? "Rank" : "Place","asc",(e,i) => {
        if (!rating) return pos(e);
        const v = ratingValue(e,primary);
        return v.rank == null ? "" : (o.showRankPrefix ? "#" : "") + esc(v.rank) + (v.of ? " of " + esc(v.of) : "");
      });
    }
    add("racer",entries.some(e => e.org) ? "Entrant" : who.label(entries),"asc",e => racerCell(e,who),false);
    if (o.qualifying?.size && board.kind === "qualifying") {
      const tq = e => o.qualifying.get(e.participant) === 1;
      add("tq","Top qualifier",null,e => tq(e) ? qualifierBadge(o) : "",true,{tq});
    }
    if (has("movement")) add("movement",rating ? "Rank change" : "Move","desc",(_,i) => rows[i].cells.movement,true,{delta:"orr-movement"});
    if (has("points")) add("points","Points","desc");
    if (entries.some(e => markOf(e,board) !== "")) {
      const lower = !["points","laps","laps_then_time"].includes(board.measure);
      add("mark",cap(measureLabel(board)) || "Result",lower ? "asc" : "desc",e => markOf(e,board));
    }
    if (has("count")) add("count","Laps","desc");
    if (has("time")) add("time","Time","asc",e => secs(e.total_time));
    for (const d of dims) {
      const label = (d.name || cap(d.key)) + (d.unit ? " (" + d.unit + ")" : "");
      add("value."+d.key,label,d.higher_is_better === false ? "asc" : "desc",e =>
        ratingCell(ratingValue(e,d.key),d.key === primary,o));
      if (d.key === primary && has("change")) add("change","Change","desc",(_,i) => rows[i].cells.change,true,{delta:"orr-delta"});
    }
    for (const round of roundColumns(o.rounds || board.rounds || [],rows)) {
      const key = "round."+round.id, name = round.name || round.id;
      add(key,name,"desc",(entry,i) => {
        const value = rows[i].cells[key];
        const dropped = (entry.dropped || []).includes(round.id);
        const text = value == null ? "" : esc(value);
        if (!text && !dropped) return "";
        const title = esc(name) + (text ? " " + text : "") + (dropped ? " (dropped)" : "");
        return '<span title="' + title + '">' +
          (dropped ? (text ? "<s>" + text + "</s> " : "") + '<small class="orr-drop">Dropped</small>' : text) + "</span>";
      });
    }
    if (has("adjustments")) {
      const rounds = new Map((o.rounds || board.rounds || []).map(r => [r.id,r.name || r.id]));
      add("adjustments","Adjustments",null,entry => (entry.adjustments || []).map(a =>
        deltaCell(a.points,o) + " " + esc(a.reason) + (a.round ? " · " + esc(rounds.get(a.round) || a.round) : "")
      ).join("<br>"),false);
    }
    const layout = {rows,sort,interactive:o.interactive};
    return raceTable(entries,cols,o,"leaderboard",layout);
  }

  // Join a rating snapshot by participant identity. Missing or duplicate
  // identities stay empty. A result never takes its order from this join.
  function rankingColumns(c, who) {
    const o = who.options, snapshot = o.rating;
    if (!snapshot || o.view && !["finish","official"].includes(c.kind) ||
        snapshot.class && snapshot.class !== (c.class ?? who.soleClass) ||
        snapshot.division && snapshot.division !== c.division) return [];
    const primary = snapshot.primary ?? dimensionsOf(snapshot)[0]?.key;
    if (!primary) return [];
    const values = new Map();
    for (const entry of snapshot.entries) {
      const id = entry.participant;
      if (id != null) values.set(id, values.has(id) ? null : ratingValue(entry,primary));
    }
    const value = e => values.get(e.participant);
    const cols = [];
    function add(key,label,get,delta) {
      if (c.entries.some(e => get(value(e)) != null))
        cols.push([key,label,1,e => delta ? get(value(e)) : esc(get(value(e))),{delta}]);
    }
    add("rank","Rank",v => v?.rank);
    add("rankChange","Rank change",v => v?.previous_rank && v.rank ? v.previous_rank - v.rank : null,"orr-movement");
    add("rating",snapshot.system || "Rating",v => v?.value ?? v?.grade);
    add("ratingChange","Change",v => v?.change,"orr-delta");
    return cols;
  }

  function ratingSeries(doc,o) {
    if (!o.participantId) throw new RangeError("Select a participantId");
    const {groups,rounds} = boardScope(doc,{...o,participantId:undefined,type:"ratings"});
    const matches = groups.filter(group => group.some(b => b.entries.some(e => e.participant === o.participantId)));
    if (matches.length > 1) throw new RangeError("Select one rating system and scope");
    if (!matches.length) return [];
    const names = new Map(rounds.map(r => [r.id,r.name || r.id]));
    return matches[0].map(board => {
      const entries = board.entries.filter(e => e.participant === o.participantId);
      const label = names.get(board.after_round) || board.after_round || board.as_of || board.id || board.system;
      return {board,label,entry:entries.length === 1 ? entries[0] : null};
    });
  }

  function skillList(board,entry,o) {
    const items = [];
    for (const d of dimensionsOf(board)) {
      if (o.dimension != null && d.key !== o.dimension) continue;
      const v = ratingValue(entry,d.key);
      const text = ratingCell(v,false,o);
      if (!text) continue;
      const percentile = num(v.percentile) != null;
      const [value,min,max] = percentile ? [v.percentile,0,100] : [num(v.value),num(d.min),num(d.max)];
      const label = esc(d.name || cap(d.key)) + (d.unit ? " (" + esc(d.unit) + ")" : "");
      const meter = value != null && min != null && max != null && max > min && min <= value && value <= max ?
        '<meter aria-label="' + label + (percentile ? ' percentile' : '') + '" min="' + min + '" max="' + max + '" value="' + value + '"></meter>' : "";
      items.push("<div><dt>" + label + "</dt><dd>" + text + meter + "</dd></div>");
    }
    return items.length ? '<dl class="orr-metrics">' + items.join("") + "</dl>" : "";
  }

  function renderRacerSummary(doc,o = {}) {
    const latest = ratingSeries(doc,o).at(-1);
    if (!latest?.entry) return "";
    const {board,entry,label} = latest;
    const skills = skillList(board,entry,o);
    if (o.skillsOnly) return skills ? '<div class="orr">' + skills + "</div>" : "";
    const who = makeWho(o.participants ? o : doc,o);
    return '<section class="orr orr-summary"><h3>' + who(entry.participant) + "</h3><p>" +
      boardTitle(board,doc) + (label !== board.system ? " · " + esc(label) : "") + "</p>" + skills + "</section>";
  }

  // The points are observations, spaced by snapshot. Leave gaps in the line
  // wherever there is no numeric observation. The table is always available.
  function trendLine(values,labels) {
    const scores = values.filter(v => v != null);
    if (scores.length < 2) return "";
    const low = scores.reduce((a,b) => Math.min(a,b)), high = scores.reduce((a,b) => Math.max(a,b));
    let path = "", dots = "";
    values.forEach((value,i) => {
      if (value == null) return;
      const x = 55 + i * 525 / (values.length - 1);
      const y = low === high ? 66 : 116 - 100 * (value-low)/(high-low);
      if (!Number.isFinite(y)) return;
      path += (values[i-1] == null ? "M" : "L") + x + " " + y + " ";
      dots += '<circle cx="' + x + '" cy="' + y + '" r="3.5"><title>' +
        esc(labels[i]) + " · " + ratingNum(value) + "</title></circle>";
    });
    return '<svg viewBox="0 0 595 132" aria-hidden="true" focusable="false">' +
      '<g fill="currentColor" font-size="13" text-anchor="end"><text x="43" y="' + (low === high ? 70 : 20) +
      '">' + ratingNum(high) + '</text>' + (low === high ? "" : '<text x="43" y="120">' + ratingNum(low) + "</text>") +
      '</g><path fill="none" stroke="currentColor" stroke-width="2" d="' + path +
      '"/><g fill="currentColor">' + dots + "</g></svg>";
  }

  function renderRatingHistory(doc,o = {}) {
    const frames = ratingSeries(doc,o);
    if (!frames.length) return "";
    const {board} = frames.at(-1);
    const key = o.dimension ?? board.primary ?? dimensionsOf(board)[0]?.key;
    const dimension = frames.flatMap(f => dimensionsOf(f.board)).find(d => d.key === key);
    if (!dimension) return "";
    const values = frames.map(({entry}) => entry ? ratingValue(entry,key) : {});
    const label = dimension.name || cap(key);
    const who = makeWho(o.participants ? o : doc,o);
    return '<section class="orr orr-rating-history"><h3>' + who(o.participantId) + " · " + esc(board.system) +
      " · " + esc(label) + "</h3>" + trendLine(values.map(v => num(v.value)),frames.map(f => f.label)) +
      table([["Snapshot",0],[label,1],["Rank",1],["Change",1]],frames.map(({label},i) => {
        const v = values[i];
        return [esc(label),ratingCell(v,true,o) || "—",esc(v.rank) || "—",deltaCell(v.change,o) || "—"];
      })) + "</section>";
  }

  const BOARD_TYPES = ["standings","classifications","ratings"];

  function boardType(board) {
    return board.system != null ? "ratings" : board.kind ? "classifications" : "standings";
  }

  function boardScope(doc, o) {
    if (doc.kind === "entries" || doc.kind === "racers") throw new RangeError("Expected public competition results");
    if (o.type != null && !BOARD_TYPES.includes(o.type)) throw new RangeError("Unknown leaderboard type");
    const scope = o.seriesId == null ? doc :
      (Array.isArray(doc.series) ? doc.series : doc["x-orr-series"])?.find(s => s.id === o.seriesId);
    if (!scope) return {rounds:[],groups:[]};
    const all = o.rounds || doc.rounds || [];
    const round = new Map(all.map(r => [r.id,r]));
    const rounds = scope === doc ? all : scope.rounds.map(r => round.get(r.round) || {id:r.round});
    const order = new Map(rounds.map((r,i) => [r.id,i]));
    const groups = new Map();
    function append(type,b) {
      if (o.type && type !== o.type) return;
      if (o.classId != null && (b.class ?? (doc.classes?.length === 1 ? doc.classes[0].id : null)) !== o.classId ||
          o.division != null && b.division !== o.division ||
          o.afterRound != null && b.after_round !== o.afterRound ||
          o.asOf != null && b.as_of !== o.asOf ||
          o.system != null && b.system !== o.system ||
          o.ratingId != null && (type !== "ratings" || b.id !== o.ratingId) ||
          o.classificationId != null && (type !== "classifications" || b.id !== o.classificationId)) return;
      // Only snapshots of the same competition and population share a selector.
      const pool = typeof b.scope === "object" && b.scope ? Object.keys(b.scope).sort().map(k => [k,b.scope[k]]) : b.scope;
      const key = JSON.stringify([type,b.class,b.division,pool,b.name,b.published,b.system,b.version,b.primary,
        b.when,type === "classifications" ? b.id : null]);
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(b);
    }
    if (Array.isArray(doc.entries)) append(boardType(doc),doc);
    else {
      const replaced = new Set((scope.classifications || []).map(c => c.supersedes).filter(Boolean));
      for (const type of BOARD_TYPES) for (const b of scope[type] || []) {
        if (type === "classifications" && (replaced.has(b.id) || !b.entries)) continue;
        append(type,b);
      }
    }
    const result = [];
    for (const group of groups.values()) {
      const byRound = group.every(b => b.after_round && order.has(b.after_round));
      const byDate = group.every(b => Number.isFinite(Date.parse(b.as_of)));
      const stamp = b => byRound ? order.get(b.after_round) : byDate ? Date.parse(b.as_of) : null;
      if (group.length > 1 && new Set(group.map(stamp)).size !== group.length) {
        // Parallel or undated orders are not a time series.
        for (const b of group) result.push([b]);
      } else result.push(group.sort((a,b) => stamp(a)-stamp(b)));
    }
    // Keep the full timeline for a selected racer. A missing latest result
    // must never make an older one look current.
    const selected = o.participantId == null ? result : result.filter(group =>
      group.some(b => b.entries.some(e => e.participant === o.participantId)));
    return {scope,rounds,groups:selected};
  }

  function boardTitle(board,doc) {
    const type = boardType(board);
    const title = board.name || board.system || CLASS_LABEL[board.kind] ||
      (type === "standings" ? "Standings" : cap(board.kind));
    const when = {before:"before the race",after:"after the race"}[board.when];
    return [esc(title), board.class && className(doc,board.class),esc(board.division),
      typeof board.scope === "string" ? SCOPE[board.scope]?.[1] :
        Object.entries(board.scope || {}).map(([key,v]) => esc(cap(key)) + " " + esc(v)).join(" · "),
      board.version && "version " + esc(board.version),when,esc(board.field && typeof board.field === "string" ? board.field : null),
      board.published === true ? "Published" : board.published === false ? "Calculated" : ""
    ].filter(Boolean).join(" · ");
  }

  function boardDescription(board,o) {
    let html = evidenceHTML(board.evidence) + detail(board.method) + detail(board.note);
    if (board.system && board.field?.length && o.participantId == null) {
      const dims = dimensionsOf(board);
      html += '<p class="orr-m">Field: ' + board.field.map(f => {
        const d = dims.find(d => d.key === f.dimension);
        return (d ? esc(d.name || d.key) + " " : "") + ratingNum(f.value) + (f.method ? " (" + esc(f.method) + ")" : "");
      }).join(" · ") + "</p>";
    }
    return html;
  }

  function boardGroup(group, doc, who, o) {
    const title = boardTitle(group[0],doc);
    const names = new Map(o.rounds.map(r => [r.id,r.name || r.id]));
    const dates = group.map(b => [
      b.after_round && "After " + esc(names.get(b.after_round) || b.after_round),
      b.as_of && esc(b.as_of)
    ].filter(Boolean).join(" · "));
    const choose = o.interactive && group.length > 1;
    const controls = o.interactive ? '<div class="orr-board-tools" hidden>' +
      (choose ? '<label>Standings <select>' + dates.map((label,i) =>
        '<option value="' + i + '"' + (i === dates.length-1 ? ' selected' : '') + '>' + label + '</option>'
      ).join("") + "</select></label>" : "") +
      '<label>Find <input type="search" placeholder="Racer or team"></label><output aria-live="polite"></output></div>' : "";
    const frames = group.map((b,i) => {
      const opts = {...o,ariaLabel:o.ariaLabel || [b.name || b.system || "Standings",b.division,b.after_round || b.as_of].filter(Boolean).join(" · ")};
      if (b.kind === "qualifying" && b.published === true && (!b.scope || b.scope === "participant")) {
        const replaced = new Set((doc.classifications || []).map(c => c.supersedes));
        const matches = (doc.classifications || []).filter(c => c.kind === "qualifying" && c.published === true &&
          !replaced.has(c.id) && c.division === b.division &&
          contestKey(c,who.soleClass) === contestKey(b,who.soleClass));
        if (matches.length === 1) opts.qualifying = qualifyingPositions(b, who);
      }
      const absent = o.participantId != null && !b.entries.some(e => e.participant === o.participantId);
      return '<div data-orr-frame>' + (dates[i] ? '<p class="orr-m" data-orr-date>' + dates[i] + "</p>" : "") +
        (absent ? '<p class="orr-m">No result for this racer.</p>' :
          boardDescription(b,o) + leaderboardTable(b,who,opts)) + "</div>";
    });
    return '<section class="orr-board"><h3>' + title + '</h3>' + controls + frames.join("") + '</section>';
  }

  function boardSections(doc, options = {}) {
    const {groups,rounds} = boardScope(doc,options);
    const styles = {columns:{racer:"orr-identity",points:"orr-total",adjustments:"orr-adjust"}};
    const opts = {interactive:true,showRankPrefix:true,empty:"—",styles,...options,rounds,
      participants:doc.participants ?? options.participants};
    const who = makeWho({...doc,participants:options.participants ?? doc.participants,
      organizations:options.organizations ?? doc.organizations},opts);
    return groups.map(group => boardGroup(group,doc,who,opts)).join("");
  }

  function renderLeaderboard(doc, options = {}) {
    doc = expandFinish(doc);
    if (Array.isArray(doc.entries) && !options.interactive) {
      const {groups} = boardScope(doc,options);
      return groups.length ? leaderboardTable(doc,makeWho(options,options),options) : "";
    }
    const body = boardSections(doc,options);
    if (!body) return "";
    const scope = options.seriesId == null ? null : doc.series?.find?.(s => s.id === options.seriesId);
    const title = scope?.name || (doc.kind === "leaderboard" && doc.name) || doc.season?.name || doc.event?.name;
    const heading = title && !options.omit?.includes("header") ?
      '<header class="orr-head"><h2>' + nameText(title) + "</h2></header>" : "";
    return '<div class="orr">' + heading + body + "</div>";
  }

  function ratingsSection(doc, who, o) {
    const html = boardSections(doc,{...o,type:"ratings"});
    return html ? '<div class="orr-ratings"><h3>Ratings</h3>' + html + '</div>' : "";
  }

  function enhanceLeaderboard(section) {
    const tools = section.querySelector(".orr-board-tools");
    if (tools ? !tools.hidden : !section.hasAttribute("data-orr-sortable")) return;
    section.removeAttribute("data-orr-sortable");
    const search = tools?.querySelector("input"), select = tools?.querySelector("select");
    const frames = Array.from(section.querySelectorAll("[data-orr-frame]"));
    const count = tools?.querySelector("output");
    const collator = new Intl.Collator(undefined,{numeric:true,sensitivity:"base"});
    // Sorting moves rows without moving focus, so say the new order aloud.
    // The styles are set here because a host may not load the ORR stylesheet.
    const status = section.ownerDocument.createElement("div");
    status.setAttribute("role","status");
    for (const [key,value] of [["position","absolute"],["width","1px"],["height","1px"],["overflow","hidden"],
      ["clip-path","inset(50%)"],["white-space","nowrap"]]) status.style.setProperty(key,value);
    section.appendChild(status);
    function compare(a,b,sign) {
      if (a == null || b == null) return Number(a == null) - Number(b == null);
      if (Array.isArray(a) && Array.isArray(b)) return sign*(a[0]-b[0]) || compare(a[1],b[1],-sign);
      return sign * (typeof a === "number" && typeof b === "number" ? a-b : collator.compare(a,b));
    }
    const tables = frames.map(frame => {
      if (select) frame.querySelector("[data-orr-date]").hidden = true;
      const table = frame.querySelector("table");
      if (!table) return [];
      const body = table.tBodies[0];
      const rows = Array.from(body.rows,row => ({row,text:Array.from(row.cells,c => c.textContent).join(" ").toLowerCase()}));
      const headers = Array.from(table.tHead.rows[0].cells);
      for (const cell of headers) {
        const first = cell.dataset.orrOrder;
        if (!first) continue;
        const button = section.ownerDocument.createElement("button");
        const label = cell.textContent;
        button.type = "button";
        button.textContent = label;
        button.setAttribute("aria-label",label);
        cell.replaceChildren(button);
        button.addEventListener("click", () => {
          const previous = cell.getAttribute("aria-sort");
          const direction = previous === "ascending" ? "descending" : previous === "descending" ? "ascending" :
            first === "asc" ? "ascending" : "descending";
          for (const h of headers) h.removeAttribute("aria-sort");
          cell.setAttribute("aria-sort",direction);
          const ordered = rows.map(({row}) => {
            const td = row.cells[cell.cellIndex];
            const value = td.hasAttribute("data-orr-value") ? JSON.parse(td.dataset.orrValue) : td.textContent;
            return {row,value};
          });
          ordered.sort((a,b) => compare(a.value,b.value,direction === "ascending" ? 1 : -1));
          for (const item of ordered) body.appendChild(item.row);
          status.textContent = "Sorted by " + label + ", " + direction;
        });
      }
      return rows;
    });
    function update() {
      const current = select ? select.selectedIndex : 0;
      frames.forEach((frame,i) => {frame.hidden = i !== current;});
      const terms = search.value.trim().toLowerCase().split(/\s+/);
      let shown = 0;
      for (const {row,text} of tables[current]) {
        row.hidden = !terms.every(word => text.includes(word));
        if (!row.hidden) shown++;
      }
      count.textContent = shown + " of " + tables[current].length;
    }
    if (!tools) return;
    if (select) select.addEventListener("change",update);
    search.addEventListener("input",update);
    tools.hidden = false;
    update();
  }

  function ruleLink(obj, label) {
    var ref = obj.rule_ref || obj["x-orr-rule"];
    if (!ref) return "";
    return '<details class="orr-s orr-rule"><summary>' + esc(label) + ' · ' + esc(ref.id) +
      ' · version ' + esc(ref.version) + '</summary>Content SHA-256 <code>' + esc(ref.content) + '</code></details>';
  }

  function stagesHTML(doc) {
    var stages = doc.stages || doc["x-orr-stages"];
    if (!Array.isArray(stages) || !stages.length) return "";
    return "<h3>Competition stages</h3>" + stages.map(function (s,i) {
      return ruleLink(s, (i+1) + ". " + s.id) +
        (s.uses && s.uses.length ? '<p class="orr-m">Uses ' + esc(s.uses.join(", ")) + '</p>' : "") +
        (s.note ? "<p>" + esc(s.note) + "</p>" : "");
    }).join("");
  }

  function rulesHTML(doc) {
    var p = doc.parameters || {}, source = doc.source || {};
    var h = '<div class="orr" data-orr-version="' + VERSION + '"><header class="orr-head"><h2>' +
      esc(doc.name || doc.id) + '</h2><p class="orr-m">' + esc(doc.id) + ' · version ' +
      esc(doc.version) + ' · ' + esc(doc.profile) + '</p></header><p><strong>' + esc(cap(source.status || "")) +
      '</strong> · ' + esc(source.reference) + '</p>';
    if (doc.note) h += '<p>' + esc([].concat(doc.note).join(" ")) + '</p>';
    if (doc.profile === "season-points-v1") {
      var points = p.points || {};
      h += '<h3>Points by ' + esc(points.from) + ' position</h3>' +
        table([["Place"],["Points",true]], (points.by_position || []).map(function (n,i) {
          return [i+1, esc(n)];
        }).concat([["All later places",esc(points.beyond)]]));
    } else if (doc.profile === "qualifying-attempts-v1") {
      h += '<h3>Best consecutive laps</h3>' + table([["Laps",true],["Attempt limit",true],["Seconds from start",true]],
        [[esc(p.laps),esc(p.limit),esc(p.duration)]]) +
        '<p>Finish the lap in progress. An invalid lap breaks the run. Each attempt stands alone.</p>';
    } else if (doc.profile === "qualifying-cut-v1") {
      h += "<h3>" + (p.mode === "flight" ? "Best flight" : "Average of fastest laps") + "</h3>" +
        "<p>Laps · " + esc(p.laps) + " · " + (p.mode === "flight" ? "Compare up to " + esc(p.compare_runs) + " flights" :
          p.compare_extra ? "Compare extra laps at the cut" : "Hold ties at the cut") + "</p>";
    } else if (doc.profile === "race-clock-v1") {
      h += "<h3>" + esc(cap(p.mode)) + "</h3><p>" +
        (p.mode === "target" ? esc(p.laps) + " laps" : esc(p.duration) + " seconds") + "</p>";
    } else if (doc.profile === "rank-merge-v1") {
      h += "<h3>Priority at each place</h3><p>" + esc(p.priority.join(" → ")) +
        "</p><p>Take each racer once. Keep the original places on each track.</p>";
    } else if (doc.profile === "repeated-heats-v1") {
      h += "<h3>Repeated heats</h3><p>" + esc(repeatText(p)) + "</p>";
    } else if (doc.profile === "win-series-v1") {
      h += "<p>First to " + esc(p.wins) + " wins · " + esc(p.distance) + " laps per leg</p>" +
        (p.opening_win ? "<p>A confirmed unbeaten top seed can win outright in the opening leg.</p>" : "");
    } else if (doc.profile === "field-points-v1") {
      h += table([["Participation"],["Per racer beaten"],["Podium bonuses"],["Fastest bonus"]],
        [[esc(p.participation),esc(p.per_beaten),esc(p.podium.join(", ")),esc(p.fastest_bonus)]]) +
        "<p>Counting · " + Object.keys(p.counting || {}).map(function (key) {
          return (key === "mode" ? "" : esc(key.replace(/_/g, " ")) + " ") +
            esc(String(p.counting[key]).replace(/-/g, " "));
        }).join(", ") + " · Tie rule · " + esc(p.tie) + "</p>";
    } else {
      h += '<h3>Parameters</h3><pre class="orr-rule">' + esc(JSON.stringify(p,null,2)) + '</pre>';
    }
    h += '<h3>Worked examples</h3><p class="orr-m">Expected results supplied by the author.</p>';
    (doc.tests || []).forEach(function (t,i) {
      var e = t.expected || {};
      h += '<details class="orr-s orr-rule"' + (i ? "" : " open") + '><summary><b>' + esc(t.name) + '</b></summary>';
      if (doc.profile === "season-points-v1") {
        h += '<div class="orr-two"><div><h4>Rounds</h4>' + table([["Order"],["Weight",true]],t.input.rounds.map(function (r) {
          return [esc(r.order.join(" → ")),esc(r.weight == null ? 1 : r.weight)];
        })) + '</div><div><h4>Expected standings</h4>' + table([["Place",true],["Participant"],["Points",true]],
          e.standings.map(function (r) { return [esc(r.position),esc(r.participant),esc(r.points)]; })) + '</div></div>';
      } else if (doc.profile === "qualifying-attempts-v1") {
        h += table([["Attempt"],["Status"],["First crossing (s)",true],["Lap times (s)"]], t.input.attempts.map(function (a) {
          var laps = a.entry && a.entry.laps.map(function (l) {
            return typeof l === "number" ? l : l.time + (l.valid === false ? " (invalid)" : "");
          });
          return [esc(a.id),esc(a.status)+(a.reason ? " · "+esc(a.reason) : ""),esc(a.entry && a.entry.holeshot),esc(laps && laps.join(", "))];
        })) + '<p>Expected result · ' + (e.status === "no-mark" ? "No mark" : esc(e.mark)+" s on attempt "+esc(e.attempt)) + '</p>';
      } else if (doc.profile === "qualifying-cut-v1") {
        h += "<p>Available places · " + esc(t.input.places) + "</p>" +
          table([["Participant"],["Flights and lap times (s)"]],t.input.pilots.map(function (pilot) {
            return [esc(pilot.id),esc(pilot.runs.map(function (run) {
              return run.id + " (" + run.laps.join(", ") + ")";
            }).join(" · "))];
          })) + "<h4>Expected cut</h4>" + table([["Place",true],["Participant"],["Decision"]],e.standings.map(function (row) {
            return [esc(row.position),esc(row.participant),e.qualified.includes(row.participant) ? "Qualified" :
              e.pending.includes(row.participant) ? "Pending" : "Outside cut"];
          })) + "<p>Open places · " + esc(e.open) + "</p>";
      } else if (doc.profile === "race-clock-v1") {
        h += table([["Group"],["Member"],["Crossings (s)"]],t.input.groups.flatMap(function (group) {
          return group.members.map(function (m) { return [esc(group.id),esc(m.id),esc(m.crossings.join(", "))]; });
        })) + "<h4>Expected standings</h4>" +
          table([["Place",true],["Group"],["Laps",true]],e.standings.map(function (r) {
            return [esc(r.position),esc(r.participant),esc(r.lap_count)];
          })) + (e.pending.length ? "<p>Pending · " + esc(e.pending.join(", ")) + "</p>" : "");
      } else if (doc.profile === "rank-merge-v1") {
        h += '<div class="orr-two">' + t.input.boards.map(function (b) {
          return "<div>" + table([["Place",true],[b.id]],b.entries.map(function (r) {
            return [esc(r.position),esc(r.ref)];
          })) + "</div>";
        }).join("") + "</div><h4>Expected order</h4><p>" + esc(e.order.join(" → ")) + "</p>";
      } else if (doc.profile === "repeated-heats-v1") {
        if (p.opening_win) h += openingEligibility(t.input.eligible, esc);
        var counted = new Set(e.counted), uncounted = new Set(e.uncounted);
        h += table([["Heat",true],["Finish order"],["Expected decision"]],t.input.legs.map(function (leg,j) {
          return [j+1,esc(leg.order.join(" → ")),counted.has(leg.id) ? "Counted" : uncounted.has(leg.id) ? "Uncounted" : ""];
        }));
        h += e.status === "pending" ? "<p>Expected result · Pending</p>" :
          "<h4>Expected standings</h4>" + table([["Place",true],["Participant"]],e.standings.map(function (r) {
            return [esc(r.position),esc(r.participant)];
          }));
      } else if (doc.profile === "field-points-v1" || doc.profile === "win-series-v1") {
        if (t.input.eligible) h += "<p>" + esc(t.input.eligible.participant) + " · " + esc(t.input.eligible.reason) + "</p>";
        h += table([["Round"],["Order"],["Evidence"]],(t.input.legs || t.input.rounds).map(function (r) {
          var notes = r.lap_counts ? ["Laps " + r.lap_counts.join(", "),e.voids.includes(r.id) && "Void"] :
            ["Weight " + (r.weight == null ? 1 : r.weight),r.excluded && "Excluded " + r.excluded.join(", "),
             r.fastest && "Fastest " + r.fastest.join(", "),r.no_award,r.must_count && "Required"];
          return [esc(r.id),esc(r.order.join(" → ")),esc(notes.filter(Boolean).join(" · "))];
        })) + "<h4>Expected standings</h4>" +
          table([["Place",true],["Participant"],["Points",true],["Dropped"]],e.standings.map(function (r) {
            return [esc(r.position),esc(r.participant),esc(r.points),esc((r.dropped || []).join(", "))];
          }));
      } else h += '<pre>' + esc(JSON.stringify({input:t.input,expected:e},null,2)) + '</pre>';
      h += '</details>';
    });
    return h + '</div>';
  }

  function interpretationHTML(doc) {
    var about = doc.about || {}, season = about.season || "";
    var title = about.name || about.race || (typeof season === "string" ? season : season.season);
    var h = '<div class="orr"><h2>Interpretation · ' + esc(title) + '</h2><p>' +
      esc(doc.by) + ' · ' + esc(doc.date) + '</p>';
    if (about.race && about.name) h += detail("Race " + about.race);
    if (about.revision) h += detail("Revision " + about.revision);
    if (about.content) h += detail("Content " + about.content);
    function sources(items) {
      return (items || []).filter(s => s.visibility !== "private")
        .map(s => detail([s.title, s.url || s.archive || s.file].filter(Boolean))).join("");
    }
    h += sources(doc.sources);
    (doc.orders || []).forEach(function (order) {
      h += '<h3>' + esc(order.kind) + (order.class ? ' · ' + esc(order.class) : '') +
        (order.division ? ' · ' + esc(order.division) : '') +
        (order.field ? ' · ' + esc(order.field) : '') + (order.complete ? '' : ' · Partial') + '</h3><p>' + esc(order.method) + '</p>';
      h += ruleLink(order, "Order rules") + evidenceHTML(order.evidence) + sources(order.sources);
      h += table([["Place", true], ["Participant"], ["Mark", true], ["Points", true]],
        order.entries.map(function (e) {
          return [esc(e.position), esc(e.name || e.racer || e.participant), esc(e.mark), esc(e.points)];
        }));
    });
    return h + (doc.note ? '<p>' + esc(doc.note) + '</p>' : '') + '</div>';
  }

  function evidenceHTML(evidence) {
    return Object.keys(evidence || {}).filter(function (key) { return !key.startsWith("x-"); }).map(function (key) {
      var claim = evidence[key];
      return "<div>" + esc(key) + " · " + esc(claim.coverage) +
        (claim.origin ? " (" + esc(claim.origin) + ")" : "") +
        detail(claim.source) + detail(claim.note) + "</div>";
    }).join("");
  }

  function detail(value) {
    return value ? '<span class="orr-note">' + esc(Array.isArray(value) ? value.join(" · ") : value) + "</span>" : "";
  }

  /* archive:begin */
  function resultRow(row) {
    return row.position !== undefined || row.status !== undefined || row.points !== undefined ||
      row.lap_count > 0 || row.total_time !== undefined || row.gap !== undefined || row.interval !== undefined || row.holeshot !== undefined ||
      row.laps?.length > 0 || row.best_laps?.length > 0 || Object.keys(row.marks ?? {}).length > 0 ||
      Object.keys(row.by_heat ?? {}).length > 0 || Object.keys(row.by_session ?? {}).length > 0;
  }

  function resultHolders(doc) {
    const holders = new Set();
    const tables = doc.classifications ?? [];
    const replaced = new Set(tables.map(table => table.supersedes));
    function count(row) {
      if (row.status === "dns" && doc.field_size_evidence?.basis !== "entrants") return;
      if (row.participant && (row.mark !== undefined || resultRow(row))) holders.add(row.participant);
    }
    for (const table of tables) if (table.kind !== "grid" && !replaced.has(table.id)) {
      for (const row of table.entries) count(row);
    }
    for (const session of doc.sessions ?? []) {
      for (const row of session.standings ?? []) count(row);
      for (const heat of session.heats ?? []) for (const row of heat.entries) count(row);
    }
    return holders;
  }

  function emptySessions(doc) {
    // An unclassified empty placeholder has no competitive meaning. Keep requiring
    // a class as soon as another record refers to the session or it contains data.
    const implicatedSessions = new Set();
    const addPoint = value => {
      if (value) implicatedSessions.add(typeof value === "string" ? value : value.session);
    };
    for (const c of doc.classifications ?? []) {
      addPoint(c.session);
      for (const id of c.sessions ?? []) addPoint(id);
    }
    for (const p of doc.progressions ?? []) { addPoint(p.from); addPoint(p.to); }
    for (const b of doc.brackets ?? []) {
      for (const id of b.sessions ?? []) addPoint(id);
      addPoint(b.seeding?.from);
    }
    for (const s of doc.sessions ?? []) {
      addPoint(s.rules?.seeding?.from);
      addPoint(s.format?.cut?.to);
      for (const rule of s.rules?.advance ?? []) addPoint(rule.to);
    }
    const empty = new Set();
    for (const s of doc.sessions ?? []) {
      const hasEntries = (s.standings?.length ?? 0) > 0 || (s.heats ?? []).some(h => h.entries?.length);
      const hasImplications = implicatedSessions.has(s.id) || s.bracket || (s.seeds?.length ?? 0) > 0 ||
        s.rules?.seeding?.from || s.rules?.seeds?.from || s.format?.cut?.to ||
        (s.rules?.advance?.length ?? 0) > 0;
      if (!s.class && !hasEntries && !hasImplications) empty.add(s.id);
    }
    return empty;
  }

  function raceIdentityChecks(onPair) {
    const fingerprints = new Map(), systems = new Map();
    return (label, ids, fingerprint, warn, classes = []) => {
      const matched = new Set();
      if (fingerprint !== undefined) {
        if (fingerprints.has(fingerprint)) {
          const first = fingerprints.get(fingerprint);
          onPair?.(label, first);
          warn(88, `${label} repeats the race fingerprint of ${first}`);
          matched.add(first);
        } else fingerprints.set(fingerprint, label);
      }
      for (const [system, id] of Object.entries(ids ?? {})) {
        const key = JSON.stringify([system,String(id)]);
        let candidates = systems.get(key);
        if (!candidates) {
          candidates = [];
          systems.set(key, candidates);
        }
        const first = candidates.find(previous => !classes.length || !previous.classes.length
          || classes.some(name => previous.classes.includes(name)));
        if (first && !matched.has(first.label)) {
          onPair?.(label, first.label);
          warn(88, `${label} and ${first.label} share ${system} event ID ${id}`);
          matched.add(first.label);
        }
        candidates.push({label, classes});
      }
    };
  }
  /* archive:end */

  function fieldLine(doc) {
    if (doc.field_size == null) return "";
    const evidence = doc.field_size_evidence, source = evidence?.source;
    const holders = resultHolders(doc);
    const named = doc.participants.filter(p => !p.unnamed && (p.name || p.callsign) && holders.has(p.id)).length;
    const basis = evidence?.basis === "starters" ? "started" : evidence?.basis === "entrants" ? "entered" : "in the field";
    let citation = "";
    if (source && source.visibility !== "private") {
      const url = source.url || source.archive;
      if (url) {
        try {
          const parsed = new URL(url);
          if (!parsed.username && !parsed.password && ["https:","http:"].includes(parsed.protocol))
            citation = anchor(url,"Evidence");
        } catch { /* An unreadable link must not hide the result. */ }
      } else if (source.file) citation = "Evidence · " + esc(source.file);
    }
    return '<p class="orr-field">' + esc(doc.field_size) + " " + basis + " · " + named + " named" +
      (citation ? " · " + citation : "") + "</p>";
  }

  function warning(message) {
    return '<p class="orr-warning"><strong>Warning</strong> ' + message + '</p>';
  }

  // Only link to sections present in this projection. The standalone viewer
  // already reveals the class containing the target when its fragment opens.
  function raceWarnings(doc, link, o) {
    if (o.view !== "race" || o.division != null || o.omit.includes("warnings")) return "";
    const messages = [];
    const empty = doc.classes?.length > 1 ? emptySessions(doc) : new Set();
    const tables = new Map((doc.classifications || []).map(c => [c.id,c]));
    const linked = new Set();
    for (const c of tables.values()) {
      if (c.kind === "grid" || !c.entries.some(resultRow)) continue;
      if (c.session) linked.add(c.session);
      for (const id of c.sessions || []) linked.add(id);
    }
    for (const s of doc.sessions || []) {
      if (o.sessionId != null && s.id !== o.sessionId) continue;
      const label = anchor("#" + link("session",s.id),esc(s.name || s.id));
      if (empty.has(s.id)) {
        messages.push(warning(label + " has no class or results."));
      } else if (!linked.has(s.id) && !["planned","postponed","cancelled"].includes(s.status)) {
        const rows = (s.standings || []).concat((s.heats || []).flatMap(h => h.entries));
        if ((s.seeds?.length || rows.length) && !rows.some(resultRow))
          messages.push(warning(label + (s.class ? " in " + className(doc,s.class) : "") + " lists racers but has no results."));
      }
    }
    if (!o.omit.includes("results") && o.classificationId == null) {
      const group = id => anchor("#" + link("class",id),className(doc,id));
      for (const c of tables.values()) {
        const prior = tables.get(c.supersedes);
        if (prior && prior.course !== c.course) {
          const context = c.class ? " in " + group(c.class) : "";
          messages.push(warning(esc(c.name || c.id) + context + " replaces " + esc(prior.name || prior.id) + " on a different course."));
        }
      }
      if (doc.classes?.length > 1) {
        const seen = new Map();
        for (const c of tables.values()) {
          if (!c.class || c.kind === "grid" || !c.entries.some(resultRow)) continue;
          const key = JSON.stringify([c.kind,c.measure,c.scope || "participant",c.entries], (_,value) =>
            value && typeof value === "object" && !Array.isArray(value)
              ? Object.fromEntries(Object.keys(value).sort().map(k => [k,value[k]])) : value);
          const previous = seen.get(key);
          if (previous && previous !== c.class)
            messages.push(warning(group(previous) + " and " + group(c.class) + " have identical " + esc(c.kind) + " results."));
          else seen.set(key,c.class);
        }
      }
    }
    return messages.join("");
  }

  function catalogueHTML(doc, options) {
    const link = raceLinks(fragmentPart(options?.idPrefix || "catalogue"));
    const races = new Map(doc.races.map(r => [r.id,r]));
    const titleOf = entry => entry.name || entry.snapshot?.name || entry.id;
    const target = id => {
      const entry = races.get(id);
      return anchor("#" + link("race",id), esc(titleOf(entry)));
    };
    const warnings = [];
    const track = raceIdentityChecks((id,prior) => {
      warnings.push(warning(target(prior) + " and " + target(id) + " may be the same race."));
    });
    var linked = 0;
    var rows = doc.races.map(function (entry) {
      var s = entry.snapshot, r = entry.record, a = s && s.audit;
      if (r) linked++;
      var location = r ? esc(r.path || r.url) + detail(r.member) : '<strong data-orr-gap>No record</strong>';
      var title = titleOf(entry);
      if (r && s && !options?.omit?.includes("warnings")) track(entry.id, s.ids, s.fingerprint, () => {}, s.classes);
      var date = entry.date || entry.when || (s && s.date);
      var evidence = evidenceHTML(entry.evidence);
      if (s && s.evidence) evidence += "<strong>Record</strong>" + evidenceHTML(s.evidence);
      var counts = s ? detail(s.participants + " participants · " + s.heats + " heats · " +
        s.lap_times + " lap times · " + s.classifications + " classifications") : "";
      var audit = a ? esc(a.findings) + " findings" + detail(a.checked + " checked · " + a.unavailable + " unavailable") +
        detail(a.policy + " · " + a.run) : "—";
      return [esc(date || "Unknown"), '<strong id="' + link("race",entry.id) + '">' + esc(title) + "</strong>" + (title === entry.id ? "" : detail(entry.id)) +
        detail(entry.source) + detail(entry.note), location + counts + (s && s.revision ? detail("Revision " + s.revision) : ""),
        evidence || "—", audit];
    });
    return '<div class="orr"><div class="orr-catalogue"><header class="orr-head"><h2>' + esc(doc.name || "Race catalogue") +
      '</h2><p class="orr-m">' + [doc.scope, doc.coverage && doc.coverage + " list", rows.length + " races",
      linked + " linked", (rows.length - linked) + " without a record"].filter(Boolean).map(esc).join(" · ") +
      detail(doc.note) + '</p></header>' + warnings.join("") + '<div class="orr-filters" hidden><label>Find a race <input type="search"></label>' +
      '<label><input type="checkbox"> Only races without a record</label><output aria-live="polite"></output></div>' +
      table([["Date"], ["Race"], ["Record"], ["Evidence"], ["Audit"]], rows) +
      '<p class="orr-note">A dash means no information was supplied. Links are listed without opening the files.</p></div></div>';
  }

  function enableSearch(controls) {
    if (!controls.hidden) return;
    var box = controls.parentElement;
    var search = controls.querySelector('input[type="search"]'), gaps = controls.querySelector('input[type="checkbox"]');
    var rows = Array.from(box.querySelectorAll("tbody tr"), function (tr) {
      var text = tr.cells ? Array.from(tr.cells, function (cell) { return cell.textContent; }).join(" ") : tr.textContent;
      return {tr:tr, text:text.toLowerCase(), gap:!!tr.querySelector("[data-orr-gap]")};
    });
    function filter() {
      var term = search.value.trim().toLowerCase(), terms = gaps ? [term] : term.split(/\s+/), count = 0;
      rows.forEach(function (row) {
        row.tr.hidden = (gaps && gaps.checked && !row.gap) || !terms.every(function (word) { return row.text.includes(word); });
        if (!row.tr.hidden) count++;
      });
      controls.querySelector("output").textContent = count + " of " + rows.length;
    }
    search.addEventListener("input", filter);
    if (gaps) gaps.addEventListener("change", filter);
    controls.hidden = false;
    filter();
  }

  /* finish:begin */
  function expandFinish(doc) {
    if (typeof doc?.orr !== "string" || !/^0\.(?:[6-9]|[1-9]\d)$/.test(doc.orr)) return doc;
    if ((doc.kind ?? "race") !== "race" || !Object.hasOwn(doc,"results")) return doc;
    function keys(row, allowed, label) {
      if (!row || typeof row !== "object" || Array.isArray(row)) throw Error("Expected " + label);
      for (const key of Object.keys(row)) {
        if (!allowed.includes(key)) throw Error(label + ": unexpected " + key);
      }
    }
    keys(doc, ["orr","kind","id","date","name","sport","sources","published","evidence","results","note"], "compact race");
    if (!Array.isArray(doc.results) || !doc.results.length) throw Error("Expected at least one result");
    const {id = "local", date, name, sport, sources, note, evidence, published = false} = doc;
    const participants = [], refs = new Set();
    const entries = doc.results.map((row, index) => {
      const label = "Result " + (index + 1);
      keys(row, ["name","callsign","ref","position","status","lap_count","total_time","gap","interval","points","note"], label);
      const {name, callsign, ref, ...result} = row;
      if (![name,callsign,ref].some(v => typeof v === "string" && v.trim())) throw Error(label + ": missing identity");
      if (ref !== undefined && refs.has(ref)) throw Error(label + ": duplicate ref");
      if (ref !== undefined) refs.add(ref);
      if (result.position === undefined && result.status === undefined) throw Error(label + ": missing position or status");
      const participant = "p" + (index + 1);
      participants.push({id:participant, ...(name !== undefined && {name}), ...(callsign !== undefined && {callsign}),
        ...(ref !== undefined && {ref})});
      return {participant, ...result};
    });
    const event = {id};
    for (const [key,value] of Object.entries({name,date,sport,sources})) if (value !== undefined) event[key] = value;
    const early = Number(doc.orr.slice(2)) < 15;
    if (early) {
      return {orr:doc.orr,kind:"race",event,participants,
        classifications:[{id:"finish",kind:"finish",published,...(evidence !== undefined && {evidence}),entries}],
        ...(note !== undefined && {note})};
    }
    if (note !== undefined) event.note = note;
    const {results, ...raceEvidence} = evidence ?? {};
    const finish = {id:"finish",kind:"finish",published,entries};
    if (results !== undefined) finish.evidence = {results};
    return {orr:doc.orr,kind:"race",event,participants,classifications:[finish],
      ...(Object.keys(raceEvidence).length && {evidence:raceEvidence})};
  }
  /* finish:end */
  function raceInputs(doc, classes, guide, o) {
    var byClass = new Map(classes.map(function (c) { return [c.id, {tables:[], sessions:[]}]; }));
    var sessions = new Map(), unclassified = {tables:[], sessions:[]};
    function owner(row) {
      if (classes.length === 1) return byClass.get(classes[0].id);
      if (row.class) return byClass.get(row.class) || unclassified;
      if (row.session && sessions.has(row.session)) return sessions.get(row.session);
      return unclassified;
    }
    for (const session of doc.sessions || []) {
      const parent = owner({class:guide.classId(session)});
      sessions.set(session.id, parent);
      const parts = new Map(), numbers = new Map(), all = session.heats || [];
      for (const heat of all) {
        numbers.set(heat, numbers.size + 1);
        let input = owner({class:guide.classId(session,heat)});
        // In a single-class projection include mixed heats in which that
        // class competed. The heat and its original positions stay intact.
        if (o.classId != null && o.division == null && byClass.has(o.classId) &&
            heat.entries?.some(e => e.class === o.classId)) input = byClass.get(o.classId);
        if (!parts.has(input)) parts.set(input, []);
        parts.get(input).push(heat);
      }
      if (!parts.size) parts.set(parent, []);
      const first = parts.has(parent) ? parent : parts.keys().next().value;
      for (const [input,heats] of parts) {
        const primary = o.classId == null ? input === first : input === parent && heats.length === all.length;
        input.sessions.push({session,heats,numbers,primary});
      }
    }
    (doc.classifications || []).forEach(function (table) { owner(table).tables.push(table); });
    if (unclassified.tables.length || unclassified.sessions.length) {
      var id = "_";
      while (byClass.has(id)) id += "_";
      classes.push({id:id, name:"Unclassified"});
      byClass.set(id, unclassified);
    }
    return byClass;
  }

  function rosterTable(people, who, options, notes = () => "") {
    const columns = [["racer","Racer or team",0,p => who(p.id) + notes("participant",p.id)]];
    if (people.some(p => p.groups?.length)) columns.push(["groups","Classes and divisions",0,p =>
      (p.groups || []).map(group => [
        anchor(group.href,esc(group.name)), (group.divisions || []).map(esc).join(", ")
      ].filter(Boolean).join(" · ")).filter(Boolean).join("<br>")]);
    return raceTable(people, columns, options, "racers");
  }

  function racerRows(doc, views, who, link, o, guide) {
    const entrants = new Map((doc.participants || []).map(p => [p.id,new Map()]));
    function add(pid,cid,division) {
      const memberships = entrants.get(pid);
      if (!memberships) return;
      if (!memberships.has(cid)) memberships.set(cid,new Set());
      if (division) memberships.get(cid).add(division);
    }
    function observe(entry,cid,division) {
      const owner = entry.class ?? cid;
      const group = owner === cid ? division : undefined;
      for (const id of [entry.participant, ...(entry.members || []), ...(entry.stints || []).map(st => st.member)]) add(id,owner,group);
    }
    for (const {c,groups} of views) for (const rows of groups.values()) {
      for (const table of rows.tables) for (const entry of table.entries) observe(entry,c.id,rows.name);
      for (const view of rows.sessions) {
        if (view.primary) {
          for (const pid of view.session.seeds || []) add(pid,c.id,rows.name);
          for (const entry of view.session.standings || []) observe(entry,c.id,rows.name);
        }
        for (const heat of view.heats) {
          const owner = guide.classId(view.session,heat) ?? (doc.classes?.length > 1 ? null : c.id);
          for (const entry of heat.entries || []) observe(entry,owner,rows.name);
        }
      }
    }
    for (const p of doc.participants || []) {
      for (const [cid,divisions] of Object.entries(p.class_divisions || {})) {
        add(p.id,cid);
        divisions.forEach(name => add(p.id,cid,name));
      }
    }
    for (const p of doc.participants || []) for (const member of p.members || []) {
      for (const [cid,divisions] of entrants.get(p.id)) {
        add(member,cid);
        divisions.forEach(name => add(member,cid,name));
      }
    }
    const single = (doc.classes || []).length <= 1;
    const rows = [];
    for (const [id,memberships] of entrants) {
      if (who.unnamed(id)) continue;
      if (o.participantId != null && o.participantId !== id) continue;
      const groups = [];
      for (const {c} of views) {
        const known = memberships.get(c.id);
        if (!known && !single) continue;
        const divisions = new Set([...(known || []), ...who.memberships(id,c.id)]);
        if (o.division != null && !divisions.has(o.division)) continue;
        const name = c.id === "_" && !c.name ? "" : c.name || c.id;
        const href = name && o.link ? o.link({kind:"class",id:link("class",c.id),classId:c.id}) : null;
        groups.push({name,href,divisions:o.division != null ? [o.division] : Array.from(divisions)});
      }
      if (!groups.length && (o.classId != null || o.division != null)) continue;
      if (!groups.length && who.memberships(id).size) groups.push({divisions:Array.from(who.memberships(id))});
      rows.push({id,groups:groups.filter(g => g.name || g.divisions.length)});
    }
    return rows;
  }

  function racersHTML(rows, who, link, notes, o) {
    if (!rows.length) return "";
    return '<section class="orr-racers" id="' + link("racers") + '" data-orr-racers data-orr-target tabindex="-1"><h2>Racers</h2>' +
      '<div class="orr-filters" hidden><label>Find a racer <input type="search"></label><output aria-live="polite"></output></div>' +
      rosterTable(rows, who, o, notes) + "</section>";
  }

  function eventHTML(doc, options) {
    const period = row => row.date_end && row.date_end !== row.date ?
      (row.date ? row.date + " to " : "Ended ") + row.date_end : row.date;
    const date = period(doc);
    const location = [doc.venue, doc.city, doc.country].filter(Boolean).map(esc).join(", ");
    const metadata = [date && esc(date) + inferenceNotes(doc.inferred,options), location, doc.organizer && "Organized by " + esc(doc.organizer)]
      .filter(Boolean).join(" · ");
    const records = new Map();
    const key = (kind, id) => JSON.stringify([kind, id]);
    for (const [path, record] of options.records || []) {
      const kind = record.kind ?? "race";
      const identity = kind === "event" ? record : kind === "race" ? (record.event ?? record) : null;
      if (!identity || typeof identity.id !== "string" || !identity.id) continue;
      const ref = key(kind, identity.id);
      // A duplicate identity does not select a destination.
      records.set(ref, records.has(ref) ? null : {path, name:identity.name, date:period(identity)});
    }
    const members = (doc.members || []).map(({kind, id, name}) => {
      const match = kind === "event" && id === doc.id ? null : records.get(key(kind, id));
      const title = esc(name || match?.name || id);
      const href = match && options.link?.({kind,id,path:match.path});
      return '<li>' + anchor(href,title) + ' <span class="orr-m">· ' + esc(cap(kind)) +
        (match?.date ? " · " + esc(match.date) : "") + '</span></li>';
    }).join("");
    return '<div class="orr" data-orr-version="' + VERSION + '"><article data-orr-event><header class="orr-head"><h2>' +
      esc(doc.name || doc.id) + '</h2>' + (metadata ? '<p class="orr-m">' + metadata + '</p>' : "") + '</header>' +
      (doc.description ? '<p>' + esc(doc.description) + '</p>' : "") +
      (members ? '<section><h3>Program</h3><ol>' + members + '</ol></section>' :
        '<p class="orr-m">No races listed yet.</p>') + '</article></div>';
  }

  function renderHTML(doc, options) {
    if (doc?.kind === "profile") {
      if (!profiles) throw new Error("Load orr-profile.js before orr-view.js to view profiles");
      if (options?.view != null && options.view !== "profile")
        return profiles.renderProfileSection(doc,options.view,options);
      return profiles.renderProfile(doc,options);
    }
    if (doc?.kind === "event") {
      if (options?.view != null && options.view !== "event") throw new RangeError("Expected an event view");
      return eventHTML(doc, options || {});
    }
    // Registrations hold private details, and the other kinds are not results.
    if (["entries","changes","history","collection"].includes(doc?.kind))
      return '<div class="orr"><p class="orr-m" data-orr-empty>There is no page view for an ORR ' + doc.kind + ' file.</p></div>';
    doc = expandFinish(doc);
    if (options?.view === "leaderboard" || (doc.kind === "leaderboard" && options?.view == null))
      return renderLeaderboard(doc,options);
    if (BOARD_TYPES.includes(options?.view)) return renderLeaderboard(doc,{...options,type:options.view});
    if (options?.view != null && doc.kind && doc.kind !== "race")
      throw new RangeError("Race views require a race record");
    if (doc.kind === "racers") return '<div class="orr"><header class="orr-head"><h2>Racer registry</h2></header><p>' +
      esc(doc.racers.filter(racer => racer.private !== true).length) + " racers · " +
      esc((doc.merges || []).length) + " merges · " + esc((doc.splits || []).length) + " splits</p></div>";
    if (doc.kind === "catalogue") return catalogueHTML(doc,options);
    if (doc.kind === "rules") return rulesHTML(doc);
    if (doc.kind === "interpretation") return interpretationHTML(doc);
    if (doc.kind === "season") return seasonHTML(doc, makeWho(doc, options || {}), options || {});
    const o = raceOptions(options || {}, doc);
    if (o.ratingId != null) {
      const matches = (doc.ratings || []).filter(b => b.id === o.ratingId);
      if (matches.length !== 1) throw new RangeError("Select one rating snapshot");
      o.rating = matches[0];
    }
    const who = makeWho(doc, o);
    const link = raceLinks(fragmentPart(o.idPrefix || "race"));
    let classes = (doc.classes || []).slice();
    if (!classes.length) classes.push({id:"_", name:""});
    const guide = bracketGuide(doc, who), inputs = raceInputs(doc, classes, guide, o);
    if (o.classId != null) {
      classes = classes.filter(c => c.id === o.classId);
      if (!classes.length) return '<div class="orr"><p>Unknown class · ' + esc(o.classId) + '</p></div>';
    }
    const multi = classes.length > 1, full = ["race","class","division"].includes(o.view);
    const superseded = new Set((doc.classifications || []).map(c => c.supersedes));
    const views = classes.map(c => {
      const groups = classGroups(c, inputs.get(c.id), guide, o);
      if (o.division != null) for (const key of groups.keys()) if (key !== o.division) groups.delete(key);
      return {c, groups};
    });
    const notes = raceDecisions(doc, who, o, views);
    let h = '<div class="orr" data-orr-version="' + VERSION + '"' +
      (o.view === "race" ? " data-orr-race" + (multi ? " data-orr-multi" : "") : "") + ">";
    if (o.division != null && !views.some(v => v.groups.has(o.division))) return h + "</div>";
    if (o.view === "rulings") return h + notes() + "</div>";
    if (o.view === "racers") return h + racersHTML(racerRows(doc,views,who,link,o,guide),who,link,notes,o) + "</div>";
    function className(c) {
      return headingLink(o, {kind:"class",id:link("class",c.id),classId:c.id}, c.name || c.id);
    }
    if (!o.omit.includes("header") && ["race","summary"].includes(o.view)) {
      const ev = doc.event || {};
      if (o.classId == null && (ev.name || ev.id || ev.date || ev.date_end || doc.field_size != null)) {
        const display = [ev.date_end && ev.date_end !== ev.date ? (ev.date ? ev.date + " to " : "Ended ") + ev.date_end : ev.date,
          ev.venue && (ev.venue.name || ev.venue), ev.country].filter(Boolean).map(esc);
        if (display.length) display[0] += inferenceNotes(ev.inferred,o);
        if (!multi && classes[0].name && classes[0].name !== ev.name) display.push(className(classes[0]));
        h += '<header class="orr-head"><h2>' + nameText(ev.name || ev.id || "") + "</h2>" +
          (display.length ? '<p class="orr-m">' + display.join(" · ") + "</p>" : "") +
          (!display.length ? inferenceNotes(ev.inferred,o) : "") + fieldLine(doc) + raceWarnings(doc,link,o) + "</header>";
      }
    }
    h += '<div id="' + link("results") + '" data-orr-results data-orr-target tabindex="-1">';
    for (const {c,groups} of views) {
      const render = (rows,level) => contestSection(doc,rows,o,who,guide,superseded,link,notes,c.id,level);
      const overall = groups.has(null) ? render(groups.get(null),3) : {summary:"", detail:""};
      let body = overall.summary + (full && groups.has(null) ? notes("class",c.id) : "");
      if (body || full) body = '<div data-orr-overall>' + body + "</div>";
      for (const [division,rows] of groups) {
        if (!division) continue;
        const board = render(rows,4);
        if (!full && !board.summary && !board.detail) continue;
        const separate = rows.sessions.some(view => view.heats.length || view.primary);
        const id = link("division",c.id,division);
        body += '<section class="orr-division" id="' + id + '" data-orr-division' +
          (separate ? ' data-orr-separate' : '') + ' data-orr-target tabindex="-1"><h3>' +
          headingLink(o,{kind:"division",id,classId:c.id,division},division) + "</h3>" +
          board.summary + (full ? notes("division",c.id,division) : "") +
          (board.detail ? '<div data-orr-detail>' + board.detail + "</div>" : "") + "</section>";
      }
      if (overall.detail) body += '<div data-orr-detail data-orr-shared>' + overall.detail + "</div>";
      if (full && !o.omit.includes("results") && !body.replace(/<[^>]*>/g,"").trim())
        body = '<p class="orr-m" data-orr-empty>No results recorded.</p>';
      if (!body) continue;
      const title = (multi || o.classId != null || o.view === "division") && (c.name || c.id !== "_");
      h += '<section class="orr-class" id="' + link("class",c.id) + '" data-orr-class data-orr-target tabindex="-1">' +
        (title ? '<h2 class="orr-cn">' + className(c) + "</h2>" : "") + body + "</section>";
    }
    const racers = full && !o.omit.includes("racers") ?
      racersHTML(racerRows(doc,views,who,link,o,guide),who,link,notes,o) : "";
    if (full) {
      const extras = (o.classId == null && o.division == null ? detail(doc.event?.note) + detail(doc.note) + evidenceHTML(doc.evidence) +
        stagesHTML(doc) + (o.omit.includes("ratings") ? "" : ratingsSection(doc,who,o)) : "") + notes();
      if (extras) h += '<div data-orr-race-extra>' + extras + "</div>";
    }
    return h + "</div>" + racers + "</div>";
  }

  function raceOptions(options, doc) {
    const o = {view:"race", omit:[], ...options};
    const boards = ["finish","qualifying","speed","grid","points"];
    const timed = ["sessions","bracket","heat","laps"];
    if (!["race","summary","class","division","racers","rulings",...boards,...timed].includes(o.view))
      throw new RangeError("Unknown race view " + o.view);
    if (o.view === "class" && !o.classId) throw new RangeError("A class requires classId");
    if (o.view === "division" && !o.division) throw new RangeError("A division requires division");
    if (o.division != null && !o.classId && doc.classes?.length > 1) throw new RangeError("Select a class for this division");
    if (o.view === "heat" && !o.heatId) throw new RangeError("A heat requires heatId");
    if (o.heatId != null && !o.sessionId) throw new RangeError("A heat requires sessionId");
    const selectors = {classificationId:[...boards,"rulings"], sessionId:[...timed,"rulings"],
      heatId:["heat","laps","rulings"], bracketId:["bracket"], participantId:["laps","racers","rulings"]};
    for (const [key,views] of Object.entries(selectors)) {
      if (o[key] != null && !views.includes(o.view)) throw new RangeError(key + " is not a selector for " + o.view);
    }
    return o;
  }

  // Name each table after the headings above it, so a list of tables makes
  // sense to a screen reader. A label or caption from the host always wins.
  function nameTables(el) {
    const path = [];
    for (const node of el.querySelectorAll("h2, h3, h4, summary, .orr-t")) {
      if (node.localName !== "table") {
        const depth = node.localName === "summary" ? 3 : Number(node.localName[1]);
        path.length = Math.min(path.length,depth);
        path[depth] = node.textContent.replace(/\s+/g," ").trim();
      } else if (!node.caption && !node.hasAttribute("aria-label") && !node.hasAttribute("aria-labelledby")) {
        const label = path.filter(Boolean).slice(-2).join(", ");
        if (label) node.setAttribute("aria-label",label);
      }
    }
  }

  // Only a table wider than its frame needs a keyboard stop. Check again
  // whenever the frame or the table changes size.
  const watched = new WeakSet();
  function enableScrolling(el) {
    const Observer = el.ownerDocument?.defaultView?.ResizeObserver;
    if (!Observer) return;
    const observer = new Observer(entries => {
      for (const {target} of entries) {
        const frame = target.matches(".orr-tw") ? target : target.parentElement;
        if (!frame) continue;
        if (frame.scrollWidth > frame.clientWidth + 1) {
          const label = frame.querySelector("table")?.getAttribute("aria-label");
          frame.tabIndex = 0;
          frame.setAttribute("role","group");
          if (label) frame.setAttribute("aria-label",label + ", scrolls sideways");
        } else for (const name of ["tabindex","role","aria-label"]) frame.removeAttribute(name);
      }
    });
    for (const frame of el.querySelectorAll(".orr-tw")) {
      if (watched.has(frame) || !frame.firstElementChild) continue;
      watched.add(frame);
      observer.observe(frame);
      observer.observe(frame.firstElementChild);
    }
  }

  const expanded = new WeakSet();
  function enhance(el) {
    if (!el || !el.querySelectorAll) return;
    // An element and its parent may both enhance pre-rendered content.
    // Keep details a reader has subsequently chosen to close.
    el.querySelectorAll("[data-orr-expand] details").forEach(section => {
      if (expanded.has(section)) return;
      section.open = true;
      expanded.add(section);
    });
    el.querySelectorAll(".orr-filters").forEach(enableSearch);
    el.querySelectorAll(".orr-board").forEach(enhanceLeaderboard);
    profiles?.enhance(el);
    nameTables(el);
    enableScrolling(el);
  }

  // Explicit assignments also expose named imports from the viewer subpath.
  if (typeof module === "object" && module.exports) {
    module.exports.resultNotes = resultNotes;
    module.exports.inferenceNotes = inferenceNotes;
    module.exports.renderHTML = renderHTML;
    module.exports.rankingLayout = rankingLayout;
    module.exports.renderRankingTable = renderRankingTable;
    module.exports.wireRankingTable = wireRankingTable;
    module.exports.renderTable = renderTable;
    module.exports.leaderboardRows = leaderboardRows;
    module.exports.renderRacerSummary = renderRacerSummary;
    module.exports.renderRatingHistory = renderRatingHistory;
    module.exports.renderLeaderboard = renderLeaderboard;
    module.exports.renderProfile = profiles.renderProfile;
    module.exports.renderProfileSection = profiles.renderProfileSection;
    module.exports.profileModel = profiles.profileModel;
    module.exports.renderProfileParts = profiles.renderProfileParts;
    module.exports.enhance = enhance;
    module.exports.measureText = measureText;
    module.exports.version = VERSION;
    module.exports._secs = secs;
  } else root.ORRView = {...profiles, renderRankingTable, rankingLayout, wireRankingTable, resultNotes, inferenceNotes, renderHTML, renderTable, renderLeaderboard, leaderboardRows, renderRacerSummary, renderRatingHistory, enhance, measureText, version:VERSION, _secs:secs};
})(typeof globalThis !== "undefined" ? globalThis : this);
