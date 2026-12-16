/* ORR viewer: draws an Open Race Record (ORR) file as a race page.
 *
 *   ORRView.renderHTML(doc, options) -> HTML text   (no browser needed: runs at build time for static pages)
 *   ORRView.enhance(element)                        (optional, in a browser: class tabs show one class at a time)
 *
 * The page: per class, the finish order and the speed order side by side (a time board alone, full width, when the
 * race has no finish order), then how the result was decided, final first: finals, mains and bracket rounds, the
 * organizer's own qualifying ranking (kept apart from the speed order: it is a different list), qualifying rounds
 * and practice. Heats are <details>, so the page works without JavaScript.
 *
 * Options (all optional):
 *   classId      draw this class only (no tabs)
 *   omit         parts to leave out: "header", "results" (the finish/speed tables, for a site that draws its own),
 *                "ratings"
 *   name(p)      HTML for a participant (default: callsign, then name, escaped)
 *   href(p)      a link for a participant, or null
 *   open         session kinds open by default (default: final, main, bracket-round)
 *   idPrefix     prefix for element ids (default "orr")
 *
 * Plain script: works as a CommonJS module (require), a <script> tag (window.ORRView) or inlined in a page.
 */
(function (root) {
  "use strict";
  var VERSION = "0.6.0";
  var ORDER = {"race": 0, "final": 0, "main": 1, "bracket-round": 2, "heat-round": 3, "stage": 3, "qualifying": 5, "practice": 6};
  var KIND_LABEL = {"race": "Race", "final": "Final", "main": "Mains", "bracket-round": "Bracket", "heat-round": "Heat rounds",
    "stage": "Stage", "qualifying": "Qualifying", "practice": "Practice"};
  var CLASS_LABEL = {official: "Organizer’s classification", finish: "Finish order", speed: "Speed order", grid: "Starting grid", qualifying: "Qualifying"};
  var CONTROL = {"safety-car": "Safety car", "virtual-safety-car": "Virtual safety car", "full-course-yellow": "Full-course yellow", "false-start": "False start",
    "yellow": "Yellow flag", "red-flag": "Red flag", "restart": "Restart", "rerun": "Run again", "shortened": "Shortened",
    "abandoned": "Abandoned", "other": ""};
  var STATUS = {dns: "DNS", dnf: "DNF", dq: "DQ", nc: "NC"};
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
  function num(v) { return typeof v === "number" && isFinite(v) ? v : null; }
  function secs(s) {
    s = num(s); if (s == null) return "";
    // Carry rounding into minutes and hours before splitting the clock.
    s = Number(s.toFixed(3));
    if (s < 60) return s.toFixed(3);
    var hr = Math.floor(s / 3600), m = Math.floor((s - hr * 3600) / 60), r = s - hr * 3600 - m * 60;
    return (hr ? hr + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (r < 10 ? "0" : "") + r.toFixed(3);
  }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }

  function inClass(x, cid, single) {
    if (single) return true;
    if (x["class"]) return x["class"] === cid;
    return typeof x.id === "string" && x.id.slice(-(cid.length + 1)) === "-" + cid;
  }

  function boards(rows) {
    var groups = new Map(), result = [];
    rows.forEach(function (c) {
      var key = JSON.stringify([c.class, c.field, c.scope || "participant"]);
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
        group.finish.sort(function (a,b) {
          function priority(c) { return (c.published ? 2 : 0) + (c.kind === "official" ? 1 : 0); }
          return priority(b) - priority(a);
        });
        group.finish.forEach(function (c,i) { result.push({finish:c, ambiguous:true, secondary:i>0}); });
        group.speed.forEach(function (c) { result.push({speed:c, ambiguous:true}); });
      }
    });
    return result;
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
    function label(p) {
      return esc(p.callsign || p.name || p.ref || ("Unknown participant (" + p.id + ")"));
    }
    var who = function (pid) {
      var p = parts[pid] || {id: pid};
      var h = o.name ? o.name(p) : null;
      if (h == null) {
        h = label(p);
        if (p.callsign && p.name && p.name !== p.callsign) h += ' <span class="orr-sub">' + esc(p.name) + "</span>";
      }
      var u = o.href ? o.href(p) : null;
      return u ? '<a href="' + esc(u) + '">' + h + "</a>" : h;
    };
    who.org = function (id) { var g = orgs[id] || {}; return esc(g.name || id); };
    who.short = function (pid) { var p = parts[pid] || {id: pid}; return label(p); };
    who.members = function (pid) { var p = parts[pid]; return p && p.members ? p.members : null; };
    who.label = function (E) {  // "Team" when every entry is a team, else "Racer"
      return E.length && E.every(function (e) { var p = parts[e.participant]; return p && p.type === "team"; }) ? "Team" : "Racer";
    };
    return who;
  }

  var SCOPE = {team: ["Team", "Teams"], manufacturer: ["Maker", "Makers"], nation: ["Nation", "Nations"], club: ["Club", "Clubs"]};

  function table(head, rows, cls) {
    return '<div class="orr-tw"><table class="orr-t' + (cls ? " " + cls : "") + '"><thead><tr>' +
      head.map(function (c) { return "<th" + (c[1] ? ' class="orr-n"' : "") + ">" + esc(c[0]) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + rows.map(function (r) {
        return "<tr>" + r.map(function (v, i) { return "<td" + (head[i][1] ? ' class="orr-n"' : "") + ">" + (v == null ? "" : v) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table></div>";
  }

  function pos(e) {
    var st = e.status && STATUS[e.status];
    if (e.position == null) return st ? '<span class="orr-st">' + st + "</span>" : "";
    return esc(e.position) + (st ? ' <span class="orr-st">' + st + "</span>" : "");
  }

  function markOf(e, c) {
    if (num(e.mark) != null) return secs(e.mark);
    if (c.measure && e.marks && num(e.marks[c.measure]) != null) return secs(e.marks[c.measure]);
    if (e.result != null) return esc(e.result);
    return "";
  }

  function measureLabel(c) {
    return c.measure_label || (c.measure && measureText(c.measure)) || "";
  }

  function classTable(c, who, timeLabel) {
    var hasMark = c.entries.some(function (e) { return markOf(e, c) !== ""; });
    var hasLaps = c.entries.some(function (e) { return e.lap_count != null; });
    var hasPoints = !hasMark && c.entries.some(function (e) { return num(e.points) != null; });
    var hasTime = !hasMark && c.entries.some(function (e) { return num(e.total_time) != null; });
    var head = [["#", 1], [SCOPE[c.scope] ? SCOPE[c.scope][0] : who.label(c.entries), 0]];
    if (hasLaps) head.push(["Laps", 1]);
    if (hasMark) head.push([timeLabel || cap(measureLabel(c)) || "Time", 1]);
    if (hasTime) head.push(["Time", 1]);
    if (hasPoints) head.push(["Points", 1]);
    var other = new Set();
    if (!c.measure) c.entries.forEach(function (e) {
      Object.keys(e.marks || {}).forEach(function (key) { if (num(e.marks[key]) != null) other.add(key); });
    });
    other.forEach(function (key) { head.push([cap(measureText(key) || key), 1]); });
    return evidenceHTML(c.evidence) + table(head, c.entries.map(function (e) {
      var name = e.org != null && who.org ? who.org(e.org) : who(e.participant);
      if (e.org != null && e.members && e.members.length) name += ' <span class="orr-sub">' + e.members.map(function (m) { return who(m); }).join(", ") + "</span>";
      else if (e.participant != null && who.members && who.members(e.participant)) name += ' <span class="orr-sub">' + who.members(e.participant).map(who.short).join(", ") + "</span>";
      var r = [pos(e), name + penaltyNote(e) + (e.note ? '<span class="orr-note">' + esc(e.note) + "</span>" : "")];
      if (hasLaps) r.push(e.lap_count == null ? "" : esc(e.lap_count));
      if (hasMark) r.push(markOf(e, c));
      if (hasTime) r.push(secs(e.total_time));
      if (hasPoints) r.push(num(e.points) == null ? "" : esc(e.points));
      other.forEach(function (key) { r.push(secs(e.marks && e.marks[key])); });
      return r;
    }));
  }

  function penaltyNote(e) {
    return (e.penalties || []).length ? '<span class="orr-note">' + e.penalties.map(function (p) {
      return esc([p.effect, p.what && "(" + p.what + ")"].filter(Boolean).join(" "));
    }).join("; ") + "</span>" : "";
  }

  function lapRange(a, b) { return a == null ? "" : a === b || b == null ? "lap " + a : "laps " + a + "–" + b; }

  function stintText(st, who, showEq) {
    var eq = showEq && st.equipment ? Object.keys(st.equipment).map(function (k) {
      var v = st.equipment[k]; return v && typeof v === "object" ? (v.spec || v.model || v.brand || "") : v;
    }).filter(Boolean).join(", ") : "";
    var label = [st.member != null ? (who.short ? who.short(st.member) : who(st.member)) : "", esc(eq)].filter(Boolean).join(" ");
    var range = st.lap_from == null ? "" : st.lap_from + (st.lap_to != null && st.lap_to !== st.lap_from ? "–" + st.lap_to : "");
    return label + (range ? ' <span class="orr-m">' + range + "</span>" : "");
  }

  function controlLine(h) {
    return (h.race_control || []).length ? '<p class="orr-note orr-rc">' + h.race_control.map(function (c) {
      var what = CONTROL[c.kind] != null ? CONTROL[c.kind] : c.kind;
      return esc([what, lapRange(c.lap_from, c.lap_to)].filter(Boolean).join(", ")) + (c.what ? " (" + esc(c.what) + ")" : "");
    }).join(" · ") + "</p>" : "";
  }

  function heatTable(h, who, s) {
    var E = h.entries || [];
    var best = function (e) {
      if (e.marks && num(e.marks.best_lap) != null) return e.marks.best_lap;
      var coverage = e.evidence && e.evidence.laps && e.evidence.laps.coverage;
      if (["missing", "lost", "not-applicable"].includes(coverage)) return null;
      var l = (e.laps || []).map(function (x) { return x && typeof x === "object" ? (x.valid === false ? null : x.time) : x; })
        .filter(function (x) { return num(x) != null && x > 0; });
      return l.length ? l.reduce(function (a, b) { return Math.min(a, b); }) : null;
    };
    var has = function (f) { return E.some(function (e) { return f(e) != null && f(e) !== ""; }); };
    var cols = [["#", 1, pos], [who.label(E), 0, function (e) { return who(e.participant); }]];
    if (has(function (e) { return e.evidence; })) cols.push(["Evidence", 0, function (e) {
      return evidenceHTML(e.evidence);
    }]);
    if (has(function (e) { return e.attempt || e["x-orr-attempt"]; })) cols.push(["Attempt", 0, function (e) {
      var a = e.attempt || e["x-orr-attempt"];
      return a ? esc(a.sequence) + " · " + esc(a.status) + (a.reason ? '<span class="orr-note">' + esc(a.reason) + '</span>' : "") : "";
    }]);
    if (has(function (e) { return e.lap_count; })) cols.push(["Laps", 1, function (e) { return e.lap_count == null ? "" : esc(e.lap_count); }]);
    if (has(function (e) { return num(e.total_time); })) cols.push(["Time", 1, function (e) { return secs(e.total_time); }]);
    if (has(best)) cols.push(["Best recorded lap", 1, function (e) { return secs(best(e)); }]);
    if (has(function (e) { return e.points; })) cols.push(["Pts", 1, function (e) { return e.points == null ? "" : esc(e.points); }]);
    if (E.some(function (e) { return (e.pit_stops || []).length; })) cols.push(["Stops", 1, function (e) { return (e.pit_stops || []).length || ""; }]);
    if (E.some(function (e) { return (e.stints || []).length > 1 || (e.stints || []).some(function (st) { return st.member != null; }); }))
      cols.push([s && s.format && s.format.legs ? "Legs" : "Stints", 0, function (e) {
        var S = e.stints || [], eqs = S.map(function (st) { return JSON.stringify(st.equipment || null); });
        var showEq = eqs.some(function (x) { return x !== eqs[0]; }) || S.every(function (st) { return st.member == null; });
        return '<span class="orr-laps">' + S.map(function (st) { return stintText(st, who, showEq); }).join(" · ") + "</span>"; }]);
    if (E.some(function (e) { return (e.laps || []).length; })) cols.push(["Lap times (s)", 0, function (e) {
      var L = e.laps || [];
      if (!L.length) return "";
      var numbered = L.some(function (x) { return x && x.lap != null; }), last = 0;
      var txt = '<span class="orr-laps">' + L.map(function (x) {
        var v = typeof x === "object" && x ? x.time : x;
        last = x && x.lap != null ? x.lap : last + 1;
        return (numbered ? "#" + esc(last) + " " : "") +
          (num(v) == null ? "–" : x.valid === false ? "<del>" + v.toFixed(3) + "</del> (invalid)" : v.toFixed(3));
      }).join(" · ") + "</span>";
      return L.length > 20 ? '<details class="orr-lapx"><summary>' + L.length + " laps</summary>" + txt + "</details>" : txt; }]);
    return table(cols.map(function (c) { return [c[0], c[1]]; }), E.map(function (e) { return cols.map(function (c) { return c[2](e); }); }), "orr-heat");
  }

  function sessionBlock(s, who, o) {
    var heats = s.heats || [];
    var open = (o.openSession && s.id === o.openSession) || (o.open || ["race", "final", "main", "bracket-round"]).indexOf(s.kind) >= 0;
    var n = heats.length, fmt = s.format && s.format.type ? s.format.type.replace(/-/g, " ") : "";
    var h = '<details class="orr-s orr-k-' + esc(s.kind || "x") + '"' + (open ? " open" : "") + "><summary><b>" + esc((s.group && s.name && s.name.indexOf(s.group) < 0 ? s.group + " · " : "") + (s.name || KIND_LABEL[s.kind] || s.id)) +
      "</b> <span class=\"orr-m\">" + [n > 1 ? n + " heats" : "", fmt && fmt !== "heats" ? esc(fmt) : "", s.date ? esc(s.date) : ""]
        .filter(Boolean).map(function (x) { return "· " + x; }).join(" ") + "</span></summary>";
    if (s.note) h += '<p class="orr-note">' + esc(s.note) + "</p>";
    heats.forEach(function (ht) {
      if (n > 1 || ht.name && (s.name || "").indexOf(ht.name) < 0) h += '<p class="orr-hn">' + esc(ht.name || ht.id) + "</p>";
      h += heatTable(ht, who, s) + controlLine(ht);
    });
    return h + "</details>";
  }

  function classSection(doc, cid, single, o, who) {
    var C = (doc.classifications || []).filter(function (c) { return inClass(c, cid, single) && (c.entries || []).length; });
    var S = (doc.sessions || []).filter(function (s) { return inClass(s, cid, single) && (s.heats || []).length; });
    var superseded = new Set((doc.classifications || []).map(function (c) { return c.supersedes; }).filter(Boolean));
    var old = C.filter(function (c) { return superseded.has(c.id); });
    var current = C.filter(function (c) { return !superseded.has(c.id); }), h = "";
    var other = current.filter(function (c) { return !["finish", "official", "speed"].includes(c.kind); });
    var showResults = !(o.omit || []).includes("results");
    if (showResults) {
      if (old.length && old.length === C.length) {
        h += '<p class="orr-m">No current result is available. Check the replacement links between classifications.</p>';
      }
      boards(current).forEach(function (group) {
        var fin = group.finish, spd = group.speed;
        function label(c, title) {
          var name = c.name || (group.ambiguous ? c.id : "");
          var cls = !doc.classes && c.class ? " · " + esc(c.class) : "";
          return "<h3>" + title + provenance(c) + (name ? " · " + esc(name) : "") + cls + "</h3>";
        }
        var finishHTML = fin ? label(fin, group.secondary ? CLASS_LABEL[fin.kind] : "Final result") + classTable(fin, who) : "";
        var speedHTML = spd ? label(spd, fin ? "Fastest" : "Time board") + classTable(spd, who) : "";
        if (fin && spd) h += '<div class="orr-two"><div>' + finishHTML + "</div><div>" + speedHTML + "</div></div>";
        else if (fin) h += finishHTML;
        else if (spd) h += '<div class="orr-board">' + speedHTML + "</div>";
      });
    }
    var decided = "";
    var sorted = S.map(function (s, i) { return [s, i]; }).sort(function (a, b) {
      var ka = ORDER[a[0].kind] != null ? ORDER[a[0].kind] : 4, kb = ORDER[b[0].kind] != null ? ORDER[b[0].kind] : 4;
      if (ka === 1 && kb === 1) return String(a[0].name || "").localeCompare(String(b[0].name || ""), "en", {numeric: true});  // mains: A before B before C, legs in order
      return ka - kb || (ka < 5 ? b[1] - a[1] : a[1] - b[1]);  // finals and brackets latest round first; qualifying and practice in order
    }).map(function (x) { return x[0]; });
    var before = sorted.filter(function (s) { return (ORDER[s.kind] != null ? ORDER[s.kind] : 4) < 5; });
    var after = sorted.filter(function (s) { return (ORDER[s.kind] != null ? ORDER[s.kind] : 4) >= 5; });
    decided += before.map(function (s) { return sessionBlock(s, who, o); }).join("");
    if (showResults) other.forEach(function (c) {
      var ml = measureLabel(c);
      var title = c.name || CLASS_LABEL[c.kind] || (SCOPE[c.scope] ? SCOPE[c.scope][1] : cap(c.kind));
      decided += '<div class="orr-q"><h4>' + esc(title) + provenance(c) +
        (ml ? ' <span class="orr-m">· ' + esc(ml) + "</span>" : "") + "</h4>" +
        (c.method && (!ml || c.method.indexOf(ml) < 0) ? '<p class="orr-m">' + esc(c.method) + "</p>" : "") + classTable(c, who, ml ? cap(ml.replace(/\s*\(.*\)$/, "")) : "Result") + "</div>";
    });
    if (showResults) old.forEach(function (c) {
      decided += "<details><summary>Superseded result · " + esc(c.name || c.id) + provenance(c) + "</summary>" + classTable(c, who) + "</details>";
    });
    decided += after.map(function (s) { return sessionBlock(s, who, o); }).join("");
    if (decided) h += '<div class="orr-decided"><h3>How the result was decided</h3>' + decided + "</div>";
    return h;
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

  function rulingsHTML(doc, who, o) {
    var list = doc.rulings || [];
    var replaced = new Set(list.map(function (r) { return r.supersedes; }));
    return list.filter(function (r) {
      return !o.classId || !r.scope.class || r.scope.class === o.classId;
    }).map(function (r) {
      var target = Object.keys(r.scope).map(function (field) {
        var id = r.scope[field];
        if (field === "whole") return doc.kind === "season" ? "Whole season" : "Whole race";
        if (field === "participant") return who(id);
        if (field === "class") return className(doc,id);
        return esc(cap(field)) + " " + esc(id);
      }).join(" · ");
      return '<section class="orr-ruling"><h3>Ruling · ' + esc(r.id) +
        (replaced.has(r.id) ? " · Superseded" : "") + '</h3><p>' + target +
        '</p><p><strong>' + esc(r.decision) + '</strong> ' + esc(r.reason) +
        '</p><p class="orr-m">' + [r.by,r.date,r.source,r.supersedes && "Replaces "+r.supersedes]
        .filter(Boolean).map(esc).join(" · ") + '</p></section>';
    }).join("");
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
      if (!(o.omit || []).includes("ratings")) html += ratingsSection(scope, who, o, doc);
      (scope.standings || []).filter(selected).forEach(function (s) {
        html += "<h3>Standings" + (s.class ? " · " + className(doc, s.class) : "") +
          (s.after_round ? " · after " + esc(names.get(s.after_round) || s.after_round) : "") +
          (s.published === true ? " · Published" : s.published === false ? " · Calculated" : "") + "</h3>";
        html += evidenceHTML(s.evidence);
        var breakdown = (s.entries || []).some(function (e) { return e.by_round; });
        var head = [["Place",1],["Entrant",0],["Points",1]];
        if (breakdown) head.push(["By round",0]);
        html += table(head, (s.entries || []).map(function (e) {
          var row = [esc(e.position), e.org ? who.org(e.org) : who(e.participant), esc(e.points)];
          if (breakdown) row.push(Object.keys(e.by_round || {}).map(function (id) {
            return esc(names.get(id) || id) + " " + esc(e.by_round[id]) +
              ((e.dropped || []).includes(id) ? " (dropped)" : "");
          }).join(" · "));
          return row;
        }));
        if (s.note) html += '<p class="orr-m">' + esc(s.note) + '</p>';
      });
      (scope.champions || []).filter(selected).forEach(function (entry) {
        html += '<p>Champion' + (entry.class ? " · " + className(doc, entry.class) : "") +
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

  function ratingsSection(doc, who, o, calendar) {
    var R = (doc.ratings || []).filter(function (r) {
      return (r.entries || []).length && (!o.classId || !r.class || r.class === o.classId);
    });
    if (!R.length) return "";
    return '<div class="orr-ratings"><h3>Ratings</h3>' + R.map(function (r) {
      var dims = (r.dimensions || []).slice();
      if (!dims.length) {  // no dimensions declared: take them from the values, in order seen
        var seen = {};
        r.entries.forEach(function (e) { Object.keys(e.values || {}).forEach(function (k) { if (!seen[k]) { seen[k] = 1; dims.push({key: k}); } }); });
      }
      var prim = dims.filter(function (d) { return d.key === r.primary; })[0] || dims[0];
      var val = function (e, d) { var v = (e.values || {})[d.key]; return v != null && typeof v === "object" ? v : {value: v}; };
      var E = r.entries.slice();
      if (prim) E.sort(function (a, b) {
        var x = val(a, prim).value, y = val(b, prim).value;
        if (typeof x !== "number") return 1; if (typeof y !== "number") return -1;
        return prim.higher_is_better === false ? x - y : y - x;
      });
      var when = {before: "before the race", after: "after the race"}[r.when];
      var h = "<h4>" + esc(r.system) + ' <span class="orr-m">' +
        [r.class ? className(calendar || doc, r.class) : "", r.after_round ? "after " + esc(r.after_round) : "", r.version ? "version " + esc(r.version) : "", when, r.as_of ? "as of " + esc(r.as_of) : ""].filter(Boolean).map(function (x) { return "· " + x; }).join(" ") + "</span></h4>";
      if (r.method) h += '<p class="orr-m">' + esc(r.method) + "</p>";
      if ((r.field || []).length) h += '<p class="orr-m">Field: ' + r.field.map(function (f) {
        var d = dims.filter(function (x) { return x.key === f.dimension; })[0];
        return (d ? esc(d.name || d.key) + " " : "") + ratingNum(f.value) + (f.method ? " (" + esc(f.method) + ")" : "");
      }).join(" · ") + "</p>";
      var head = [["Racer", 0]].concat(dims.map(function (d) { return [d.name || cap(d.key), 1]; }));
      return h + table(head, E.map(function (e) {
        return [who(e.participant)].concat(dims.map(function (d) {
          var v = val(e, d);
          if (v.value == null && v.grade == null) return "";
          var extra = [];
          if (v.rank != null) extra.push("#" + esc(v.rank) + (v.of ? " of " + esc(v.of) : ""));
          if (typeof v.uncertainty === "number") extra.push("uncertainty " + ratingNum(v.uncertainty));
          if (typeof v.change === "number" && v.change) extra.push((v.change > 0 ? "+" : "\u2212") + ratingNum(Math.abs(v.change)));
          if (v.provisional) extra.push("provisional");
          return (v.grade != null ? esc(v.grade) + (v.value != null ? " " : "") : "") + (v.value != null ? ratingNum(v.value) : "") +
            (extra.length ? ' <span class="orr-sub">' + extra.join(" · ") + "</span>" : "");
        }));
      }));
    }).join("") + "</div>";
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
      return (items || []).map(function (s) { return detail([s.title, s.url || s.file].filter(Boolean)); }).join("");
    }
    h += sources(doc.sources);
    (doc.orders || []).forEach(function (order) {
      h += '<h3>' + esc(order.kind) + (order.class ? ' · ' + esc(order.class) : '') +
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

  function raceEvidence(doc, classId) {
    var rows = [];
    function add(scope, item) {
      var text = evidenceHTML(item.evidence);
      if (text) rows.push([esc(scope), text]);
    }
    add("Race", doc);
    (doc.sessions || []).forEach(function (session) {
      if (classId && session.class && session.class !== classId) return;
      var name = session.name || session.id;
      add(name, session);
      (session.heats || []).forEach(function (heat) { add(name + " / " + (heat.name || heat.id), heat); });
    });
    return rows.length ? "<h3>Evidence</h3>" + table([["Scope"], ["Coverage"]], rows) : "";
  }

  function catalogueHTML(doc) {
    var linked = 0;
    var rows = doc.races.map(function (entry) {
      var s = entry.snapshot, r = entry.record, a = s && s.audit;
      if (r) linked++;
      var location = r ? esc(r.path || r.url) + detail(r.member) : '<strong data-orr-gap>No record</strong>';
      var title = entry.name || (s && s.name) || entry.id;
      var date = entry.date || entry.when || (s && s.date);
      var evidence = evidenceHTML(entry.evidence);
      if (s && s.evidence) evidence += "<strong>Record</strong>" + evidenceHTML(s.evidence);
      var counts = s ? detail(s.participants + " participants · " + s.heats + " heats · " +
        s.lap_times + " lap times · " + s.classifications + " classifications") : "";
      var audit = a ? esc(a.findings) + " findings" + detail(a.checked + " checked · " + a.unavailable + " unavailable") +
        detail(a.policy + " · " + a.run) : "—";
      return [esc(date || "Unknown"), "<strong>" + esc(title) + "</strong>" + (title === entry.id ? "" : detail(entry.id)) +
        detail(entry.source) + detail(entry.note), location + counts + (s && s.revision ? detail("Revision " + s.revision) : ""),
        evidence || "—", audit];
    });
    return '<div class="orr"><div class="orr-catalogue"><header class="orr-head"><h2>' + esc(doc.name || "Race catalogue") +
      '</h2><p class="orr-m">' + [doc.scope, doc.coverage && doc.coverage + " list", rows.length + " races",
      linked + " linked", (rows.length - linked) + " without a record"].filter(Boolean).map(esc).join(" · ") +
      detail(doc.note) + '</p></header><div class="orr-filters" hidden><label>Find a race <input type="search"></label>' +
      '<label><input type="checkbox"> Only races without a record</label><output aria-live="polite"></output></div>' +
      table([["Date"], ["Race"], ["Record"], ["Evidence"], ["Audit"]], rows) +
      '<p class="orr-note">A dash means no information was supplied. Links are listed without opening the files.</p></div></div>';
  }

  function enableSearch(controls) {
    if (!controls.hidden) return;
    var box = controls.parentElement;
    var search = controls.querySelector('input[type="search"]'), gaps = controls.querySelector('input[type="checkbox"]');
    var rows = Array.from(box.querySelectorAll("tbody tr"), function (tr) {
      return {tr:tr, text:tr.textContent.toLowerCase(), gap:!!tr.querySelector("[data-orr-gap]")};
    });
    function filter() {
      var term = search.value.trim().toLowerCase(), count = 0;
      rows.forEach(function (row) {
        row.tr.hidden = (gaps.checked && !row.gap) || !row.text.includes(term);
        if (!row.tr.hidden) count++;
      });
      controls.querySelector("output").textContent = count + " of " + rows.length;
    }
    search.addEventListener("input", filter);
    gaps.addEventListener("change", filter);
    controls.hidden = false;
    filter();
  }

  /* finish:begin */
  function expandFinish(doc) {
    if (doc?.orr !== "0.6" || (doc.kind ?? "race") !== "race" || !Object.hasOwn(doc,"results")) return doc;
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
      keys(row, ["name","callsign","ref","position","status","lap_count","total_time","points","note"], label);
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
    return {orr:"0.6",kind:"race",event,participants,
      classifications:[{id:"finish",kind:"finish",published,...(evidence !== undefined && {evidence}),entries}], ...(note !== undefined && {note})};
  }
  /* finish:end */
  function renderHTML(doc, options) {
    doc = expandFinish(doc);
    if (doc.kind === "racers") return '<div class="orr"><header class="orr-head"><h2>Racer registry</h2></header><p>' +
      esc(doc.racers.length) + " racers · " + esc((doc.merges || []).length) + " merges · " +
      esc((doc.splits || []).length) + " splits</p></div>";
    if (doc.kind === "catalogue") return catalogueHTML(doc);
    if (doc.kind === "rules") return rulesHTML(doc);
    if (doc.kind === "interpretation") return interpretationHTML(doc);
    var o = options || {}, P = esc(o.idPrefix || "orr"), who = makeWho(doc, o);
    if (doc.kind === "season") return seasonHTML(doc, who, o);
    var classes = (doc.classes || []).slice();
    var single = classes.length <= 1;
    if (o.classId && classes.length) {
      classes = classes.filter(function (c) { return c.id === o.classId; });
      if (!classes.length) return '<div class="orr"><p>Unknown class · ' + esc(o.classId) + '</p></div>';
    }
    if (!classes.length) classes = [{id: "_", name: ""}];
    // Case, punctuation and non-Latin class names may share a URL slug.
    var used = new Set();
    var anchors = classes.map(function (c) {
      var base = P + "-c-" + slug(c.id), anchor = base, n = 1;
      while (used.has(anchor)) anchor = base + "-" + (++n);
      used.add(anchor);
      return anchor;
    });
    var h = '<div class="orr" data-orr-version="' + VERSION + '">';
    if (!o.omit || o.omit.indexOf("header") < 0) {
      var ev = doc.event || {};
      if (!o.classId && (ev.name || ev.id || ev.date || ev.date_end)) h += '<header class="orr-head"><h2>' + esc(ev.name || ev.id || "") + '</h2><p class="orr-m">' +
        [ev.date_end && ev.date_end !== ev.date ? (ev.date ? ev.date + " to " : "Ended ") + ev.date_end : ev.date, ev.venue && (ev.venue.name || ev.venue), ev.country,
         ev.sim && [ev.sim.title, ev.sim.version].filter(Boolean).join(" ") + (ev.sim.track ? ", " + ev.sim.track : "")]
          .filter(Boolean).map(esc).join(" · ") + "</p></header>";
    }
    h += detail(doc.note) + raceEvidence(doc, o.classId) + stagesHTML(doc) + rulingsHTML(doc, who, o);
    (doc.sessions || []).forEach(function (s) {
      if (!o.classId || !s.class || s.class === o.classId) h += ruleLink(s, "Rules for " + (s.name || s.id));
    });
    if (classes.length > 1) {
      h += '<nav class="orr-tabs" role="tablist">' + classes.map(function (c, i) {
        return '<a role="tab" href="#' + anchors[i] + '"' + (i ? "" : ' aria-selected="true"') + ">" + esc(c.name || c.id) + "</a>";
      }).join("") + "</nav>";
    }
    classes.forEach(function (c, i) {
      var body = classSection(doc, c.id, single, o, who);
      h += '<section class="orr-class" id="' + anchors[i] + '">' + (classes.length > 1 ? "<h2 class=\"orr-cn\">" + esc(c.name || c.id) + "</h2>" : "") + body + "</section>";
    });
    if (!o.omit || o.omit.indexOf("ratings") < 0) h += ratingsSection(doc, who, o);
    return h + "</div>";
  }

  function enhance(el) {
    if (!el || !el.querySelectorAll) return;
    // Expand once per record or revision, leaving readers free to close sections.
    el.querySelectorAll("[data-orr-expand] details").forEach(function (section) { section.open = true; });
    el.querySelectorAll(".orr-filters").forEach(enableSearch);
    el.querySelectorAll(".orr").forEach(function (box) {
      var tabs = box.querySelectorAll(".orr-tabs a"), secs_ = box.querySelectorAll(".orr-class");
      if (!tabs.length) return;
      var show = function (id) {
        secs_.forEach(function (s) { s.hidden = "#" + s.id !== id; });
        tabs.forEach(function (t) { t.setAttribute("aria-selected", t.getAttribute("href") === id ? "true" : "false"); });
      };
      tabs.forEach(function (t) { t.addEventListener("click", function (ev) { ev.preventDefault(); show(t.getAttribute("href")); }); });
      box.classList.add("orr-js");
      show(tabs[0].getAttribute("href"));
    });
  }

  var api = {renderHTML: renderHTML, enhance: enhance, measureText: measureText, version: VERSION, _secs: secs};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ORRView = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
