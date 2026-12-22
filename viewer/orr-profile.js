/* Reusable profile components. The browser viewer and server-side hosts use
 * the same context selection, dimensions and recorded section data. */
(function (root) {
  "use strict";

  // Keep the model and section composer independent of the DOM and HTML theme.
  function profileModel(doc, options = {}) {
    if (doc?.kind !== "profile" || !doc.participant || !(doc.participant.name || doc.participant.callsign))
      throw new TypeError("Expected a racer profile with a name or callsign");
    const contexts = doc.contexts || [];
    const overall = ["stats","ratings","results","standings","awards","head_to_head"].some(k => doc[k]?.length);
    const source = options.contextId == null ? (overall ? doc : contexts[0] || doc) :
      contexts.find(c => c.id === options.contextId);
    if (!source) throw new RangeError("Unknown profile context");
    const {participant,bio,links = [],photo,as_of} = doc;
    const identity = {participant,bio,links,photo,as_of};
    const ratings = (source.ratings || []).filter(r => options.system == null || r.system === options.system).map(r => {
      const values = r.values || {};
      const dimensions = new Map((r.dimensions || []).map(d => [d.key,d]));
      const keys = new Set([r.primary,...dimensions.keys(),...Object.keys(values)]);
      const metrics = [];
      for (const key of keys) {
        if (!Object.hasOwn(values,key) || values[key] == null) continue;
        const raw = values[key], d = dimensions.get(key);
        metrics.push({key,name:d?.name || key,unit:d?.unit,primary:key === r.primary,
          reading:typeof raw === "object" ? raw : {value:raw}});
      }
      // A same-day race is a separate observation. Never merge it into another.
      const history = (r.history || []).slice().sort((a,b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
      return {...r,metrics,history};
    });
    return {identity,participant,context:source === doc ? null : source,stats:source.stats || [],ratings,
      history:ratings.filter(r => r.history.length),standings:source.standings || [],
      awards:source.awards || [],results:source.results || [],head_to_head:source.head_to_head || []};
  }

  // A custom theme owns its HTML. Only host code can supply callbacks.
  function renderProfileParts(model, components, order = Object.keys(components)) {
    return order.map(key => {
      if (!Object.hasOwn(components,key) || !Object.hasOwn(model,key) || typeof components[key] !== "function")
        throw new RangeError("Unknown profile section");
      return components[key](model[key],model) ?? "";
    }).join("");
  }

  const esc = value => String(value ?? "").replace(/[&<>"']/g,ch =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
  const DIRECTIONAL = /[\u0590-\u08ff\u200e\u200f\u202a-\u202e\u2066-\u2069\ufb1d-\ufdff\ufe70-\ufeff\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;
  const nameText = value => DIRECTIONAL.test(value ?? "") ? "<bdi>" + esc(value) + "</bdi>" : esc(value);
  const num = value => Number.isFinite(value) ? value : null;
  const delta = n => n == null ? "" : (n > 0 ? "+" : "") + esc(n);
  const reading = (v,u) => esc(v) + (u && v != null ? (u === "%" ? "" : " ") + esc(u) : "");
  const note = text => Array.isArray(text) ? text.map(esc).join("<br>") : esc(text);
  const place = (n,total) => n == null ? "" : esc(n) + (total ? ' <small>of ' + esc(total) + '</small>' : "");
  const section = (title,html,tools = "") => !html ? "" : '<section class="orr-p-section">' +
    '<div class="orr-p-section-head"><h3>' + esc(title) + '</h3>' + tools + '</div>' + html + '</section>';
  function safeURL(value,photo = false) {
    if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return "";
    try {
      const url = new URL(value);
      if (url.username || url.password || (photo && url.protocol !== "https:")) return "";
      return esc(url.href);
    } catch { return ""; }
  }
  function link(value,html) {
    const url = safeURL(value);
    return url ? '<a href="' + url + '" rel="noreferrer">' + html + '</a>' : html;
  }
  function display(p) {
    return nameText(p.name || p.callsign) + (p.name && p.callsign && p.callsign !== p.name ?
      ' <span class="orr-p-handle">' + nameText(p.callsign) + '</span>' : "");
  }
  function identityCard({participant:p,bio,links,photo,as_of},options) {
    const initials = String(p.name || p.callsign).trim().split(/\s+/).slice(0,2).map(s => Array.from(s)[0]).join("");
    const image = options.showPhoto === true && safeURL(photo,true);
    const avatar = image ? '<img alt="" referrerpolicy="no-referrer" src="' + image + '">' : esc(initials.toUpperCase());
    const meta = [p.number != null && "#" + p.number,p.team,p.club,p.hometown,p.country].filter(Boolean);
    const aliases = (p.aliases || []).map(display).join(", ");
    const social = links.filter(l => safeURL(l.url)).map(l => link(l.url,esc(l.label))).join(" · ");
    return '<header class="orr-p-header"><div class="orr-p-avatar" aria-hidden="true">' + avatar + '</div>' +
      '<div><h2>' + display(p) + '</h2>' +
      (meta.length ? '<p>' + meta.map(nameText).join(" · ") + '</p>' : "") +
      (p.members?.length ? '<p>Members · ' + p.members.map(nameText).join(", ") + '</p>' : "") +
      (aliases ? '<p>Also known as ' + aliases + '</p>' : "") + '</div>' +
      (as_of ? '<span class="orr-p-date">As of ' + esc(as_of) + '</span>' : "") + '</header>' +
      (bio ? '<p class="orr-p-bio">' + esc(bio) + '</p>' : "") +
      (social ? '<p class="orr-p-links">' + social + '</p>' : "");
  }
  function statsList(stats) {
    if (!stats.length) return "";
    return '<dl class="orr-p-stats">' + stats.map(s =>
      '<div><dt>' + esc(s.label) + '</dt><dd>' + reading(s.value,s.unit) + '</dd></div>').join("") + '</dl>';
  }
  function metric({name,unit,reading:v}) {
    const value = v.value ?? v.grade;
    const detail = [
      v.rank != null && "Rank " + place(v.rank,v.of),
      v.change != null && "Change " + delta(v.change),
      v.uncertainty != null && "Uncertainty " + esc(v.uncertainty),
      v.grade != null && v.value != null && esc(v.grade),
      v.provisional && "Provisional"
    ].filter(Boolean);
    const bar = num(v.percentile) == null ? "" : '<span class="orr-p-percentile">Percentile ' + esc(v.percentile) +
      '</span><meter aria-label="' + esc(name) + ' percentile" min="0" max="100" value="' + esc(v.percentile) + '"></meter>';
    return '<div><dt>' + esc(name) + '</dt><dd>' + (value != null ? '<b>' + reading(value,v.value != null && unit) + '</b>' : "") +
      (detail.length ? '<span>' + detail.join(" · ") + '</span>' : "") + bar +
      (v.note ? '<span>' + note(v.note) + '</span>' : "") + '</dd></div>';
  }
  function ratingsList(ratings) {
    return ratings.filter(r => r.metrics.length).map(r => section(r.system,
      '<dl class="orr-p-metrics">' + r.metrics.map(metric).join("") + '</dl>',
      r.as_of ? '<span class="orr-p-date">As of ' + esc(r.as_of) + '</span>' : "")).join("");
  }

  // Only display columns with supplied data. A zero is still a result.
  function grid(title,rows,columns,options = {}) {
    if (!rows.length) return "";
    const fields = columns.filter(([key]) => rows.some(row => row[key] != null));
    const enhanced = options.interactive !== false;
    const hooks = options.hooks !== false;
    const column = key => hooks ? ' data-orr-column="' + esc(key) + '"' : "";
    const th = fields.map(([key,label,render,order = "desc"]) => '<th scope="col"' + column(key) +
      (enhanced ? ' data-orr-order="' + order + '"' : "") + '>' + esc(label) + '</th>').join("");
    const showPosition = hooks && fields.some(([key]) => key === "position");
    const showStatus = hooks && fields.some(([key]) => key === "status");
    const body = rows.map(row => {
      let attrs = hooks ? ' class="orr-row"' : "";
      if (showPosition && Number.isSafeInteger(row.position) && row.position > 0)
        attrs += ' data-position="' + row.position + '"';
      if (showStatus && row.status) attrs += ' data-status="' + esc(row.status) + '"';
      return '<tr' + attrs + '>' + fields.map(([key,,render],i) => {
        const value = row[key];
        const text = render ? render(row) : esc(value);
        let attr = column(key);
        if (hooks && key === "position") attr += ' class="orr-position"';
        if (hooks && key === "change" && num(value) != null)
          attr += ' class="orr-delta" data-direction="' + (value > 0 ? "up" : value < 0 ? "down" : "same") + '"';
        const tag = options.rowHeaders && !i ? 'th' : 'td';
        return '<' + tag + (tag === 'th' ? ' scope="row"' : "") + attr + (enhanced && typeof value !== "object" ? ' data-orr-value="' + esc(JSON.stringify(value ?? null)) + '"' : "") +
          '>' + (text || "—") + '</' + tag + '>';
      }).join("") + '</tr>';
    }).join("");
    const tools = !enhanced || rows.length < 5 ? "" : '<div class="orr-board-tools" hidden><label>Find <input type="search" aria-label="Search ' +
      esc(title.toLowerCase()) + '"></label><output aria-live="polite"></output></div>';
    return '<div class="orr-board orr-p-grid"' + (enhanced ? ' data-orr-sortable' : '') + '>' + section(title,'<div data-orr-frame><div class="orr-tw">' +
      '<table class="orr-t" aria-label="' + esc(title) + '"><thead><tr>' + th + '</tr></thead><tbody>' + body +
      '</tbody></table></div></div>',tools) + '</div>';
  }
  function resultGrid(rows,o) {
    return grid("Results",rows,[
      ["event","Race",r => link(r.url,esc(r.event)) + (r.practice ? ' <small>Practice</small>' : "") +
        (r.note ? '<small class="orr-note">' + note(r.note) + '</small>' : ""),"asc"],
      ["date","Date"],["position","Finish",r => place(r.position,r.of),"asc"],
      ["qualifying","Qualifying",r => place(r.qualifying,r.qualifying_of),"asc"],
      ["speed_position","Speed rank",r => place(r.speed_position,r.speed_of),"asc"],
      ["speed","Time (s)",null,"asc"],["status","Status",null,"asc"],["points","Points"],
      ["rating","Rating"],["change","Change",r => delta(r.change)],["rank","Rank",null,"asc"]
    ],o);
  }
  function standingGrid(rows,o) {
    return grid("Standings",rows,[
      ["series","Series",r => link(r.url,esc(r.series)),"asc"],["season","Season"],
      ["position","Place",r => place(r.position,r.of),"asc"],["points","Points"],["rounds","Rounds"],["wins","Wins"]
    ],o);
  }
  function rivalGrid(rows,o) {
    return grid("Head to head",rows,[
      ["opponent","Opponent",r => link(r.url,display(r.opponent)),"asc"],
      ["wins","Wins"],["losses","Losses",null,"asc"],["ties","Ties"]
    ],o);
  }
  function honors(items) {
    if (!items.length) return "";
    return section("Awards",'<ul class="orr-p-awards">' + items.map(a => '<li>' +
      '<strong>' + link(a.url,esc(a.name)) + '</strong>' +
      '<span>' + [a.year,a.event,a.position && "Place " + a.position].filter(Boolean).map(esc).join(" · ") + '</span>' +
      (a.note ? '<small>' + note(a.note) + '</small>' : "") + '</li>').join("") + '</ul>');
  }
  const historyDay = 86400000;
  const historyNumber = new Intl.NumberFormat("en", {maximumSignificantDigits:12});
  const historyAxisNumber = new Intl.NumberFormat("en", {maximumSignificantDigits:5});
  const historyAxisLabel = value => Math.abs(value) >= 1e6 || (value && Math.abs(value) < 1e-3)
    ? value.toExponential(2) : historyAxisNumber.format(value);
  const historyDate = new Intl.DateTimeFormat("en", {month:"short", day:"numeric", year:"numeric", timeZone:"UTC"});
  const historyTickDate = [
    new Intl.DateTimeFormat("en", {month:"short", day:"numeric", timeZone:"UTC"}),
    new Intl.DateTimeFormat("en", {month:"short", year:"numeric", timeZone:"UTC"})
  ];

  function historyValue(value) {
    if (value == null) return {};
    const item = typeof value === "object" ? value : {value};
    const numeric = typeof item.value === "number" ? num(item.value) : null;
    return {
      value: typeof item.value === "string" ? item.value : numeric,
      rank: Number.isSafeInteger(item.rank) && item.rank > 0 ? item.rank : null,
      of: Number.isSafeInteger(item.of) && item.of > 0 ? item.of : null,
      grade: typeof item.grade === "string" ? item.grade : "",
      change: num(item.change), uncertainty: num(item.uncertainty), percentile: num(item.percentile),
      provisional: item.provisional === true
    };
  }

  function historyParts(value, unit) {
    const {value:score, rank, of, grade, change, uncertainty, percentile, provisional} = value;
    return [
      typeof score === "number" ? historyNumber.format(score) + (unit ? " " + unit : "") : score,
      rank && "Rank " + historyNumber.format(rank) + (of ? " of " + historyNumber.format(of) : ""),
      grade && grade !== score && "Grade " + grade,
      change != null && "Change " + (change > 0 ? "+" : "") + historyNumber.format(change),
      uncertainty != null && "Uncertainty ±" + historyNumber.format(uncertainty),
      percentile != null && "Percentile " + historyNumber.format(percentile),
      provisional && "Provisional"
    ].filter(item => item !== null && item !== undefined && item !== false && item !== "");
  }

  function historyData(board, dimension) {
    const frames = [];
    for (const row of board.history || []) {
      const date = row?.date;
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const stamp = Date.parse(date + "T00:00:00Z");
      if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0,10) !== date) continue;
      frames.push({date, stamp, event:typeof row.event === "string" ? row.event : "", values:row.values || {}});
    }
    const names = new Map((board.dimensions || []).map(d => [d.key,d]));
    for (const frame of frames) for (const key of Object.keys(frame.values))
      if (!names.has(key)) names.set(key,{key});
    const series = [];
    for (const [key,label] of names) {
      const points = frames.map(frame => historyValue(Object.hasOwn(frame.values,key) ? frame.values[key] : null));
      const metrics = ["value","rank"].filter(metric => points.some(point => typeof point[metric] === "number"));
      const unit = typeof label.unit === "string" ? label.unit : "";
      if (points.some(point => historyParts(point,unit).length))
        series.push({key, name:label.name || key, unit, points, metrics, lower:label.higher_is_better === false});
    }
    const index = series.findIndex(item => item.key === (dimension ?? board.primary));
    if (dimension != null && index < 0) return {series:[]};
    return {system:board.system, series, index:Math.max(0,index),
      frames:frames.map(({date,stamp,event}) => ({date,stamp,event}))};
  }

  // Spread same-day observations in record order. A fraction of one day
  // keeps those starts together in a longer history without changing labels.
  function historyPositions(frames) {
    const times = [];
    for (let i = 0; i < frames.length;) {
      let end = i+1;
      while (end < frames.length && frames[end].stamp === frames[i].stamp) end++;
      for (let j = i; j < end; j++) times.push(frames[i].stamp + (j-i)/(end-i)*historyDay/2);
      i = end;
    }
    const span = times.at(-1)-times[0];
    return times.map(stamp => span ? 20 + (stamp-times[0])/span*960 : 500);
  }

  function historyScale(values, rank) {
    let low = Infinity, high = -Infinity;
    for (const value of values) if (value != null) {
      low = Math.min(low,value);
      high = Math.max(high,value);
    }
    if (low === high) {
      const pad = rank ? 1 : Math.abs(low)*0.02 || 1;
      low = rank ? Math.max(1,low-pad) : Number.isFinite(low-pad) ? low-pad : low;
      if (Number.isFinite(high+pad)) high += pad;
    }
    const span = high-low;
    if (Number.isFinite(span) && span > 0) {
      const base = 10**Math.floor(Math.log10(span/4));
      const steps = [1,2,2.5,5,10];
      const step = steps.find(size => size*base >= span/4)*base;
      const tickStep = rank ? Math.max(1,Math.ceil(step)) : step;
      if (tickStep > 0 && Number.isFinite(low/tickStep) && Number.isFinite(high/tickStep)) {
        const bottom = rank ? Math.max(1,Math.floor(low/tickStep)*tickStep) : Math.floor(low/tickStep)*tickStep;
        const top = Math.ceil(high/tickStep)*tickStep;
        if (Number.isFinite(top-bottom) && top > bottom) {
          const ticks = Array.from({length:Math.min(8,Math.floor((top-bottom)/tickStep + 0.000001)+1)},
            (_,i) => historyAxisLabel(bottom+i*tickStep));
          const at = value => rank ? (value-bottom)/(top-bottom) : (top-value)/(top-bottom);
          return {ticks:ticks.map((label,i) => ({label,y:10+at(bottom+i*tickStep)*230})),
            y:value => 10+at(value)*230};
        }
      }
    }
    // Differences can overflow for finite values at opposite extremes.
    const max = Math.max(Math.abs(low),Math.abs(high),1), a = low/max, b = high/max;
    const at = v => b === a ? 0.5 : rank ? (v/max-a)/(b-a) : (b-v/max)/(b-a);
    return {ticks:[low,high].map(value => ({label:historyAxisLabel(value),y:10+at(value)*230})),
      y:value => 10+at(value)*230};
  }

  function historyGeometry(frames, series, metric) {
    const values = series.points.map(point => typeof point[metric] === "number" ? point[metric] : null);
    const x = historyPositions(frames);
    if (!values.some(value => value != null)) return {x};
    const scale = historyScale(values,metric === "rank");
    if (series.lower && metric === "value") {
      const invert = y => 250-y;
      return {x, y:values.map(value => value == null ? null : invert(scale.y(value))),
        ticks:scale.ticks.map(t => ({label:t.label,y:invert(t.y)}))};
    }
    return {x, y:values.map(value => value == null ? null : scale.y(value)), ticks:scale.ticks};
  }

  function historyAxes(frames, geometry) {
    const span = frames.at(-1).stamp-frames[0].stamp;
    const fmt = historyTickDate[span < 32*historyDay ? 0 : 1];
    const steps = span === 0 ? [0.5] : [0,0.5,1];
    const dates = steps.map(fraction => fmt.format(frames[0].stamp+fraction*span));
    const ticks = dates.filter((date,i) => i === 0 || date !== dates[i-1]);
    const widest = geometry.ticks.reduce((a,b) => a.label.length >= b.label.length ? a : b).label;
    return '<div class="orr-ph-axis" aria-hidden="true"><span class="orr-ph-axis-width">'+esc(widest)+'</span>'+
      geometry.ticks.map(({label,y}) => '<span style="top:'+y/2.5+'%">'+esc(label)+'</span>').join("") +
      '</div><div class="orr-ph-dates" aria-hidden="true">'+ticks.map(date => '<span>'+esc(date)+'</span>').join("")+'</div>';
  }

  function historyPlot(data,series,metric,geometry) {
    const {x,y,ticks} = geometry;
    if (!y) return "";
    let path = "", points = "";
    y.forEach((value,i) => {
      if (value == null) return;
      const a = x[i].toFixed(2), b = value.toFixed(2);
      path += (y[i-1] == null ? "M" : " L") + a + " " + b + " ";
      if (y.length < 90 || y[i-1] == null && y[i+1] == null)
        points += '<path class="orr-ph-dot" d="M'+a+' '+b+'h0.01"/>';
    });
    const label = series.name + (metric === "rank" ? " rank" : "");
    return '<div class="orr-ph-graph"><div class="orr-ph-plot" data-orr-ph-plot>' +
      '<svg viewBox="0 0 1000 250" preserveAspectRatio="none" role="img" aria-label="'+
      esc(label+' history. The observations are listed in the table below.')+'">' +
      '<path class="orr-ph-grid" d="'+ticks.map(({y}) => 'M0 '+y+'H1000').join(" ")+'"/>' +
      '<path class="orr-ph-line" d="'+path.trim()+'"/>'+ points + '</svg>' +
      '<span class="orr-ph-crosshair" aria-hidden="true" hidden></span>' +
      '<span class="orr-ph-marker" aria-hidden="true" hidden></span></div>'+
      historyAxes(data.frames,geometry)+'</div>';
  }

  function historyObservation(frame) {
    const date = '<time datetime="'+esc(frame.date)+'">'+esc(historyDate.format(frame.stamp))+'</time>';
    return frame.event ? '<strong>'+esc(frame.event)+'</strong><span>'+date+'</span>' : '<strong>'+date+'</strong>';
  }

  function historyTable(data,series) {
    const label = series.name + " history";
    return '<div class="orr-ph-table" tabindex="0" role="region" aria-label="'+esc(label)+'">' +
      '<table><thead><tr><th scope="col">Date</th><th scope="col">Event</th><th scope="col">'+esc(series.name)+'</th></tr></thead>' +
      '<tbody>'+data.frames.map((frame,i) => {
        const parts = historyParts(series.points[i],series.unit);
        return '<tr><td><time datetime="'+esc(frame.date)+'">'+esc(historyDate.format(frame.stamp))+'</time></td>' +
          '<td>'+esc(frame.event || "—")+'</td><td>'+esc(parts.join(" · ") || "—")+'</td></tr>';
      }).join("")+'</tbody></table></div>';
  }

  function historyContent(data,index,metric,geometry) {
    const series = data.series[index];
    return historyPlot(data,series,metric,geometry)+historyTable(data,series);
  }

  function historySection(model,options={}) {
    return (model.ratings || []).map(board => {
      const data = historyData(board,options.dimension);
      if (!data.series.length) return "";
      const series = data.series[data.index], metric = series.metrics[0];
      const interactive = options.interactive !== false && (data.frames.length > 1 || data.series.length > 1 || series.metrics.length > 1);
      const attr = interactive ? ' data-orr-ph-model="'+esc(JSON.stringify(data))+'"' : "";
      const picker = data.series.length > 1 ? '<label>Dimension <select data-orr-ph-dimension>'+
        data.series.map((item,i) => '<option value="'+i+'"'+(i === data.index ? ' selected' : '')+'>'+esc(item.name)+'</option>').join("")+
        '</select></label>' : "";
      const tools = interactive ? '<div class="orr-ph-tools" hidden>'+picker+
        '<label data-orr-ph-mode hidden>Plot <select><option value="value">Value</option><option value="rank">Rank</option></select></label></div>' : "";
      return '<article class="orr-ph-history"'+attr+'><header class="orr-ph-header"><strong>'+esc(data.system || "Rating system")+
        '</strong>'+tools+'</header>'+
        '<div data-orr-ph-content>'+historyContent(data,data.index,metric,historyGeometry(data.frames,series,metric))+'</div></article>';
    }).join("");
  }

  function enhanceHistory(root) {
    if (!root?.querySelectorAll) return;
    const selector = "[data-orr-ph-model]";
    const histories = [...root.querySelectorAll(selector)];
    if (root.matches?.(selector)) histories.unshift(root);
    for (const node of histories) {
      if (node.hasAttribute("data-orr-ph-ready")) continue;
      const data = JSON.parse(node.getAttribute("data-orr-ph-model"));
      const tools = node.querySelector(".orr-ph-tools");
      const dimension = node.querySelector("[data-orr-ph-dimension]");
      const mode = node.querySelector("[data-orr-ph-mode]");
      const metric = mode.querySelector("select");
      const content = node.querySelector("[data-orr-ph-content]");
      let index = data.index, selected = data.frames.length-1, geometry, series, plot, detail, output, input, marker, crosshair;

      function show(i) {
        selected = i;
        const frame = data.frames[i], value = series.points[i], x = geometry.x[i], y = geometry.y?.[i];
        detail.innerHTML = historyObservation(frame);
        output.textContent = historyParts(value,series.unit).join(" · ") || "No rating recorded";
        if (input) {
          input.value = i;
          input.setAttribute("aria-valuetext",[historyDate.format(frame.stamp),frame.event,output.textContent].filter(Boolean).join(" · "));
        }
        if (marker) {
          marker.hidden = y == null;
          marker.style.left = x/10+"%";
          marker.style.top = y == null ? "" : y/2.5+"%";
          crosshair.hidden = false;
          crosshair.style.left = x/10+"%";
        }
      }

      function pointAt(event) {
        const box = plot.getBoundingClientRect();
        const x = event.clientX-box.left, y = event.clientY-box.top;
        let closest = selected, distance = Infinity;
        for (let i = 0; i < geometry.x.length; i++) {
          const dx = geometry.x[i]/1000*box.width-x;
          const dy = geometry.y[i] == null ? Infinity : geometry.y[i]/250*box.height-y;
          const next = dx*dx + Math.min(dy*dy,14*14);
          if (next < distance) { closest = i; distance = next; }
        }
        if (closest !== selected) show(closest);
      }

      function render(next) {
        series = data.series[index];
        const key = series.metrics.includes(next) ? next : series.metrics[0];
        metric.value = key || "";
        mode.hidden = series.metrics.length < 2;
        tools.hidden = !dimension && mode.hidden;
        geometry = historyGeometry(data.frames,series,key);
        content.innerHTML = historyContent(data,index,key,geometry);
        plot = content.querySelector("[data-orr-ph-plot]");
        marker = plot?.querySelector(".orr-ph-marker");
        crosshair = plot?.querySelector(".orr-ph-crosshair");
        const selection = node.ownerDocument.createElement("div");
        selection.className = "orr-ph-selection";
        selection.innerHTML = '<div class="orr-ph-observation"></div><p class="orr-ph-value"></p>' +
          (data.frames.length > 1 ? '<label class="orr-ph-range">Date '+
            '<input type="range" min="0" max="'+(data.frames.length-1)+'" step="1"></label>' : "");
        (content.querySelector(".orr-ph-graph") || content).insertAdjacentElement(
          plot ? "afterend" : "afterbegin",selection);
        detail = selection.querySelector(".orr-ph-observation");
        output = selection.querySelector(".orr-ph-value");
        input = selection.querySelector("input");
        input?.addEventListener("input",() => show(Number(input.value)));
        plot?.addEventListener("pointermove",event => { if (event.pointerType === "mouse") pointAt(event); });
        plot?.addEventListener("pointerup",pointAt);
        show(selected);
      }

      node.setAttribute("data-orr-ph-ready","");
      dimension?.addEventListener("change",() => {index = Number(dimension.value); render(metric.value);});
      metric.addEventListener("change",() => render(metric.value));
      render(data.series[index].metrics[0]);
    }
  }

  const order = ["identity","stats","ratings","history","standings","awards","results","head_to_head"];
  function components(o) {
    return {
      identity:info => identityCard(info,o),
      stats:statsList,
      ratings:ratingsList,
      history:items => section("Rating history",historySection({ratings:items},o)),
      standings:items => standingGrid(items,o),
      awards:honors,
      results:items => resultGrid(items,o),
      head_to_head:items => rivalGrid(items,o)
    };
  }

  function wrap(html) {
    return html ? '<div class="orr"><article class="orr-profile">' + html + '</article></div>' : "";
  }

  function renderProfileSection(doc,key,o = {}) {
    return wrap(renderProfileParts(profileModel(doc,o),components(o),[key]));
  }

  function renderProfile(doc,o = {}) {
    const first = profileModel(doc,o);
    const parts = components(o);
    const sections = o.sections ?? order;
    if (!Array.isArray(sections) || new Set(sections).size !== sections.length)
      throw new RangeError("Expected a list of distinct profile sections");
    if (o.contextId != null || !doc.contexts?.length)
      return wrap(renderProfileParts(first,parts,sections));
    const models = [first,...doc.contexts.filter(c => c !== first.context)
      .map(c => profileModel(doc,{...o,contextId:c.id}))];
    const lead = sections[0] === "identity";
    const body = lead ? sections.slice(1) : sections;
    const panels = models.map(model => ({
      label:model.context?.name || "Overall",
      detail:model.context && [...new Set(["series","season","class","division"]
        .map(k => model.context[k]).filter(v => v != null && v !== model.context.name))].map(esc).join(" · "),
      html:renderProfileParts(model,parts,body)
    })).filter(panel => panel.html);
    const tabs = o.interactive !== false && panels.length > 1 ?
      '<div class="orr-p-nav" role="group" aria-label="Profile views" hidden>' +
      panels.map(({label},i) => '<button type="button" aria-pressed="' + (i === 0) + '">' +
        esc(label) + '</button>').join("") + '</div>' : "";
    const views = tabs + panels.map(p => '<div data-orr-profile-panel>' +
      '<h3 data-orr-profile-label>' + esc(p.label) + '</h3>' +
      (p.detail ? '<p class="orr-m">' + p.detail + '</p>' : "") + p.html + '</div>').join("");
    return wrap((lead ? parts.identity(first.identity) : "") + views);
  }

  function enhance(el) {
    for (const nav of el.querySelectorAll(".orr-p-nav[hidden]")) {
      const panels = nav.parentElement.querySelectorAll("[data-orr-profile-panel]");
      const buttons = Array.from(nav.querySelectorAll("button"));
      function select(i) {
        buttons.forEach((button,j) => {
          button.setAttribute("aria-pressed",String(i === j));
          panels[j].hidden = i !== j;
          panels[j].querySelector("[data-orr-profile-label]").hidden = true;
        });
      }
      buttons.forEach((button,i) => button.addEventListener("click",() => select(i)));
      select(0);
      nav.hidden = false;
    }
    enhanceHistory(el);
  }

  const api = {profileModel,renderProfileParts,renderProfileSection,renderProfile,enhance};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ORRProfile = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
