# ORR viewer

[Explore the viewer gallery](https://robertgentel.github.io/open-race-record/viewer/components.html) · [Customize the design](#customize-the-design) · [Use Web Components](#web-components)

[Open the Pacific FPV Cup](https://robertgentel.github.io/open-race-record/demo/) and choose Open or Spec.
Follow a pilot’s highest heat to its lap times. Select **Finish** after sorting to restore the published order.
The [gallery example](https://robertgentel.github.io/open-race-record/viewer/components.html#pacific-cup)
includes the HTML, JavaScript, CSS, public race file and an offline download.

The demo follows the [race presentation guidelines](../spec/presentation.md). It combines `ORRView.renderTable` calls with its own [navigation](../tools/race-demo.js)
and [styles](../tools/race-demo.css). Its links use the event, class, session and heat IDs.
Your app can arrange those tables differently. The regular file viewer still opens uploads
and the [Valley Open](https://robertgentel.github.io/open-race-record/demo/?src=../examples/valley-open.orr.json)
with the full record inspector.

If you have your own file, open [the standalone viewer](https://robertgentel.github.io/open-race-record/viewer/viewer.html) and choose a race, event, season, leaderboard, profile, catalogue, racers, interpretation or rules
JSON file. You can also drag a [meet ZIP](../spec/meet.md), a [racer registry ZIP](../spec/orr.md#partitioned-racer-registries)
or a single-record history ZIP onto the page. For offline use, open `viewer/viewer.html` from the checkout.

Open a flat [event collection](../spec/events.md) ZIP to follow its program
into nested events and individual races. The viewer checks file hashes and
member identities locally. Use the CLI for full validation, nested collection
manifests or event packages with attached histories. Opening just the event
JSON shows the program without fetching any files. Embedders can supply
`renderHTML(event, {records, link})` with the verified records map and a
callback that receives each resolved member’s kind, ID and path.

Choose **Preview** to read the results or **JSON** to inspect the same file with indentation
and highlighted fields. The JSON view keeps number spellings and field order. Large files
use plain text with indentation. The demo groups its examples by races, seasons, archives and rules.
Use **Download JSON** to get an example you can edit and reopen.

Open a [catalogue](../spec/catalogue.md) to search the archive or filter for races without a linked record. The viewer reads only the catalogue itself.
The registry preview shows counts only. The JSON view contains the full registry.

The file picker reads local files in your browser. Entries files contain private registration
details and are excluded from both views. History ZIPs open in the revision viewer.

## Reading a race

[See ORR in action on FPVRank](https://fpvrank.com/) or try these examples in the file viewer.

- [Reported field](../demo/?src=../examples/field-report.orr.json) shows how many started or entered and how many competitors are named in the results. **Evidence** opens the cited public page. A file-only citation displays the filename. An older record without an explicit basis shows the field total without guessing what was counted.
- [Missing name](../demo/?src=../examples/unnamed-place.orr.json) keeps second place in the finish order as **Unknown pilot**. No profile link appears. When embedding a single table, pass the race’s `participants` so the viewer can recognize unnamed places.
- [Session warning](../demo/?src=../examples/session-warning.orr.json) links to the unassigned warm-up. Warnings in a catalogue link to the affected rows within the file. Use `omit: ["warnings"]` to hide these notices in an embed. Run `orr validate` for a full check.


The finish answers **who won?** The speed order answers **who went fastest?** The two can differ.
The viewer shows a published official order first when one exists. Other orders stay
visible even when the names match, because places, penalties or points can differ.
**Published** means the organizer issued the order. **Calculated** marks an order
derived from the record. The viewer displays both as supplied.

A time trial may have only a time board. A single-class race shows the standings and all
sessions on one page. A multi-class race starts on the final standings for every class and
division. Select a class heading to see the full class results, and select a division
heading to see its sessions when it raced separately. Heats that divisions race together
appear once, with the class sessions.

A final result can include official qualifying places, Top Qualifier (TQ), speed rank and
places gained when the matching orders and starting places are recorded. The full boards
retain their own places and measurements. A morning finish and an evening speed board
appear separately. Numbered laps keep their original labels across gaps, and a partial
result keeps its recorded places.

Read back from the result through the final, bracket or mains, then qualifying and practice.
Heat headings link directly to their tables. Rulings and protests appear alongside the
results or heats they concern when the record identifies them. **Racers** opens one
searchable table of public entrants and their class and division memberships.

A [rule edition](../spec/rules.md) shows its source, settings and expected results. A reference
to a rule shows the edition and fingerprint. The viewer never fetches or executes a referenced rule.

## Web Components

Open the [viewer gallery](https://robertgentel.github.io/open-race-record/viewer/components.html)
or open `viewer/components.html` locally. Try a different theme, inspect the code for a custom column or download a working HTML page. The gallery includes public
example data and runs offline.

### Embed a leaderboard

Copy [orr.css](orr.css) and [orr-components.js](orr-components.js) from the package's
`viewer/` directory. Serve them beside the page and a public
[leaderboard](../examples/league.leaderboard.orr.json).

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="orr.css">
<script src="orr-components.js"></script>
<orr-leaderboard src="league.leaderboard.orr.json" type="standings"></orr-leaderboard>
```

The script registers the elements and exposes `ORRView` and `ORRElements`. With a
bundler, import `open-race-record/components` and `open-race-record/orr.css`.
There are no external requests unless you supply a URL or enable a remote photo.
Use HTTP or HTTPS for `src`. A cross-origin server must permit the request.
For local files use the [file viewer](viewer.html) or assign an object with JavaScript.

| Element | Display | Selection |
|---|---|---|
| `orr-race` | Full race | Optional `class-id`, `division` or `view` |
| `orr-results` | Finish order | Use `view="qualifying"` or `view="speed"` for other orders |
| `orr-racers` | Race roster | Optional class or division |
| `orr-heats` | Sessions and heats | Optional `session-id` |
| `orr-heat` | One heat | `session-id` and `heat-id` |
| `orr-laps` | Lap times | Select a session and heat, optionally a `participant-id` |
| `orr-bracket` | Progression | Optional `bracket-id` |
| `orr-leaderboard` | Standings, classifications or ratings | Optional `type`, `system` or `series-id` |
| `orr-profile` | Profile for one racer or team | Optional `section` and `context-id` |
| `orr-rating-history` | Chart and observations | Profile or leaderboard with `participant-id` |
| `orr-racer-summary` | Current rating and skills | Leaderboard with `participant-id` |

### Set data and change a cell

Set `record` to a parsed object. It takes precedence over `src` until you set
`record = null`. Assign a new object to update the display. Use `options` for the
same settings as the corresponding renderer. Attributes take precedence over those
settings. For example, `class-id` selects `classId`. The `columns` property accepts an
array of keys, and the attribute accepts a list separated by spaces or commas.

```js
const view = document.createElement("orr-results");
view.columns = ["position", "racer", "qualifying", "change"];
view.options = {
  labels: {change: "Places gained"},
  renderers: {
    racer(entry, {html}) {
      if (entry.position === 1) return "<strong>" + html + "</strong>";
    }
  }
};
view.addEventListener("orr-error", event => console.error(event.detail.error));
view.record = race;
document.body.append(view);
```

Race and leaderboard table renderers receive the entry and `{html, key, index, kind}`.
Return HTML from trusted application code. The default `html` already includes
escaping. Escape any additional record text you interpolate yourself. Returning
`null` or `undefined` keeps the default cell. Use [extra columns](#embed-a-race)
to supply new values. A real change of record or options redraws the view.
A new record keeps the reader’s search text, focus, chosen round and closed sections when
the same controls come back. A reader on the latest round moves to the new latest round.
Reconnecting the same element preserves its current controls. Listen for
`orr-ready` after rendering and `orr-error` on failure. Both events bubble.
Use the [record reader](../spec/javascript.md#records-and-extensions) when you need full validation.

### Publish static HTML

Render only public fields on the server. The initial page contains the selected
content, including data needed for controls, without a copy of the complete record.
Search, sorting and chart controls activate when the script loads. All rounds are
readable with scripting disabled. Give each race view a different `idPrefix` when
embedding several on one page.

```js
import {renderComponent} from "open-race-record/components";

const html = renderComponent("orr-results", race, {
  idPrefix: "saturday",
  columns: ["position", "racer", "qualifying", "change"]
});
```

Write `html` directly into the page, alongside the stylesheet and optional script.
There is no need to host the original JSON. A static element can later accept a new
`record`. Without a record it can only work with the information already rendered.

**React 19.** For client rendering, load the script before mounting JSX so React
passes properties as objects. For example, render
`<orr-leaderboard record={league} type="standings" />`. If React is hydrating
pre-rendered ORR HTML, register the elements after hydration, for example by
importing the module in an effect. This keeps the HTML stable during hydration.
An object prop alone does not produce a table on the server. Use `renderComponent`
there. For fully custom JSX, use `leaderboardRows` or `profileModel` directly.

## Customize the design

All components render ordinary HTML in the page. You can style a single instance,
a whole section or every viewer on the site. The styles use the `orr.base` and
`orr.theme` cascade layers, so ordinary unlayered author rules take precedence.

| Stylesheet | Use |
|---|---|
| [orr.css](orr.css) | Complete layout and default theme |
| [orr-base.css](orr-base.css) | Layout, scrolling, responsive behavior, chart geometry and focus indicators for a custom theme |
| [orr-theme.css](orr-theme.css) | Add the default design on top of the base stylesheet |

The same files are available from `open-race-record/orr.css`,
`open-race-record/orr-base.css` and `open-race-record/orr-theme.css`.
Use either the combined file or the individual sheets.

```css
:root {
  --orr-font: system-ui, sans-serif;
  --orr-accent: #006d62;
}
orr-leaderboard {
  --orr-cell-padding: 6px 10px;
  --orr-radius: 4px;
}
.orr-row[data-tq="true"] [data-orr-column="racer"] { font-weight: 700; }
.orr-row[data-status="dnf"] .orr-position { font-style: italic; }
.orr-movement[data-direction="up"] { color: #087343; }
```

| Purpose | Custom properties |
|---|---|
| Typography | `--orr-font`, `--orr-font-size`, `--orr-heading-weight` |
| Palette | `--orr-background`, `--orr-surface`, `--orr-text`, `--orr-muted`, `--orr-border`, `--orr-accent` |
| Layout | `--orr-cell-padding`, `--orr-spacing`, `--orr-radius` |
| Direction | `--orr-positive`, `--orr-negative` |
| Podium | `--orr-gold`, `--orr-silver`, `--orr-bronze` |
| Charts | `--orr-chart-line`, `--orr-chart-grid` |

The default palette follows the device. Use `data-orr-theme="light"`, `"dark"`
or `"auto"` on an element or ancestor. For tighter or roomier tables set
`data-orr-density="compact"` or `"comfortable"`. Explicit CSS variables take
precedence. Check contrast in both modes when setting your own colors.
Tables and charts respond to the width of their container.

The stable hooks on result rows use published values. A row carrying
`data-position="1"` stays first by result even when sorted by another column.
Use `[data-orr-column="racer"]` for the column, `.orr-position` for a place cell,
`.orr-movement` for places gained and `.orr-delta` for numeric rating changes.
Their `data-direction` is `up`, `down` or `same` when the change is known.
Missing information has no direction. `data-tq="true"` identifies an official
top qualifier. Use `hooks: false` for a renderer that supplies its own selectors.

## Embed a race

From a checkout, serve the project directory over HTTP and put this page at the root.
The CSS and JavaScript come from the same directory as the standalone viewer.

```html
<link rel="stylesheet" href="viewer/orr.css">
<div id="race"></div>
<script src="viewer/orr-view.js"></script>
<script type="module">
  const response = await fetch("examples/rc-mains-bump-ups.orr.json");
  if (!response.ok) throw new Error("Race file unavailable");
  const target = document.querySelector("#race");
  target.innerHTML = ORRView.renderHTML(await response.json(), {
    link: section => "#" + section.id
  });
  ORRView.enhance(target);
</script>
```

For static HTML, call `renderHTML` from Node.js. Include the [stylesheet](orr.css)
in the page that uses the returned markup.

```js
const {read, renderHTML} = require("open-race-record");
const {readFileSync} = require("node:fs");
const race = read(readFileSync("examples/rc-mains-bump-ups.orr.json"));
const html = renderHTML(race, {omit: ["ratings"]});
```

The example uses ordinary links to headings on the same page. Omit `link` for plain
headings. The embedded viewer leaves the page layout, navigation and URL to your site. `enhance(target)` enables local search in a roster or catalogue. Session
details use native HTML and open by default. Pass `open` with a list of session kinds
to choose which ones start open. Use `omit` to leave out the `header`, classification
tables (`results`), `ratings` or `racers` in a full view.

## Choose a race view

For example, a club could put a short table on its home page and link to a full
race report. Both can read the same [multi-class race](../examples/class-divisions.orr.json).

```js
const {renderHTML} = require("open-race-record/viewer");
const race = require("./examples/class-divisions.orr.json");

const overview = renderHTML(race, {
  view: "summary",
  columns: ["position", "racer", "qualifying", "change"],
  labels: {position: "Finish", change: "Places"},
  link: target => target.kind === "class"
    ? "/results/" + encodeURIComponent(target.classId) + "/"
    : null
});

const report = renderHTML(race, {view: "class", classId: "stock"});
const finish = renderHTML(race, {
  view: "finish", classId: "stock", division: "Pro",
  columns: ["position", "racer"]
});
```

| `view` | What it shows |
| --- | --- |
| `race` (default) | The complete record, including supporting orders and sessions |
| `summary` | Standings across classes and divisions, without heats or the roster |
| `class` | One class, including its divisions and shared heats. Supply `classId` |
| `division` | That division’s own orders, sessions and racers. Supply `division` and, for multiple classes, `classId` |
| `finish`, `qualifying`, `speed`, `points`, `grid` | Current orders of that kind. `finish` includes official orders. Use `classificationId` to pick one |
| `sessions` | All sessions or one `sessionId` |
| `bracket` | Bracket sessions and heats, optionally limited to one `bracketId` or `sessionId` |
| `heat` | One heat. Supply both `sessionId` and `heatId` because heat IDs can repeat |
| `laps` | Recorded laps, optionally limited by `participantId`, `sessionId` or a session and heat |
| `racers` | The roster and memberships, optionally for one `participantId` |
| `rulings` | Decisions and protests, optionally scoped to a classification, participant, session or heat |

Use `classId` and `division` to narrow a view. A missing result stays missing. An
unknown class returns a short message. Unknown views, incomplete heat references and
incompatible selectors throw `RangeError`. A class view keeps a mixed heat together.
A division view includes only heats raced separately by that division.

A race or class with nothing to show reads “No results recorded”. The element carries
`data-orr-empty` for your own wording or style. Registration, Changes, History and
collection files are not result pages. `renderHTML` returns a short message for them and none of their contents.

Right-to-left names and names with direction controls are wrapped in `<bdi>`, so they
never reorder the text beside them. In a `name(person)` callback, do the same yourself.

Use `idPrefix` when placing several views on one page. A `link(target)` callback can
return a URL for a class, division or heat heading. It receives `kind`, the generated
`id` and the applicable record identifiers (`classId`, `division`, `sessionId`,
`heatId`). Return `null` to leave a heading as text. Use `href(person)` for racer
profiles. Default names are escaped. The optional `name(person)` callback returns
**trusted HTML**. Escape any user input in it.

## Render a single table

If your site has already chosen which results and names to publish, give
`renderTable` just those rows. It preserves their order and adds no headings, page
navigation or scripts. A site can add columns without modifying the record.

```js
const {renderTable} = require("open-race-record/viewer");

const html = renderTable({
  kind: "finish",
  entries: [{participant: "b", position: 1}, {participant: "d", position: 2}]
}, {
  participants: [{id: "b", callsign: "Kite"}, {id: "d", callsign: "Orbit"}],
  href: person => "/racers/" + encodeURIComponent(person.id),
  ariaLabel: "Stock final",
  columns: ["position", "racer", "rating"],
  extraColumns: [{
    key: "rating", label: "Rating", numeric: true,
    value: entry => ({b: 1580, d: 1540})[entry.participant]
  }],
  styles: {table: "standings", columns: {position: "place"}}
});
```

Pass a classification (`finish`, `official`, `qualifying`, `speed`, `points` or
`grid`), a heat with `kind: "heat"`, or a roster with `kind: "racers"`. A roster
entry is a participant and can include `groups` with a `name`, optional `href` and
array of `divisions`. For results and heats, supply `participants` or a
`participant(id)` lookup. For organizations, supply `organizations`. Set
`comparison(entry, index)` to supply known `qualifying`, `change`, `speed` and
`tq` values when rendering a single classification. A full race view matches orders
from the record. Speed alone never assigns TQ.

Both renderers support these table options.

- `columns` selects the visible keys in order. A key with no applicable data is
  skipped. Common keys include `position`, `racer`, `division`, `count`, `time`,
  `points`, `mark`, `qualifying`, `change`, `start`, `speed`, `speedMark` and `tq`.
  Heat tables also offer `best`, `laps`, `attempt`, `evidence`, `stops` and `stints`.
  The roster uses `racer` and `groups`.
- `labels` renames columns by key. `empty` supplies text for a missing value.
  `extraColumns` adds unique keys with a text label, a `value(entry, index)`
  callback and an optional `href(entry, index)`. Labels and values are escaped.
- `styles` supplies CSS class names for `wrapper`, `table`, `numeric`, `gain`, `loss`,
  `tq`, `members`, `laps` and individual keys under `columns`.
- `lapNumbers: true` labels every lap. `showExcludedTimes: false` shows “Excluded”
  for invalid laps. `compactLaps: true` folds logs longer than 20 laps.
- `rowHeaders: true` writes the racer cell as `<th scope="row">`, so a screen reader says whose row
  it is reading. Profile tables use their first column. It is off by default because your CSS may
  select `td`. The ORR stylesheet supports both, and the standalone viewer turns it on.

Call `enhance(container)` on any static table too. It names each table after the
headings above it for screen readers and gives a tab stop to a table wide enough to
scroll. Sorting a table announces the new order. Your own `ariaLabel` or caption is kept. Long endurance logs read best with
`compactLaps: true`, which the standalone viewer uses.

Choose public fields before rendering. A view or column selection controls display
only. Anyone receiving the source record can read its contents.

## Standalone links

To share a result in the standalone viewer, open `viewer.html?src=race.orr.json`
on a server that allows the viewer to read the file. Append `#race-class-open`
for the Open class, `#race-results` for the overview or `#race-racers` for the roster.
Copy the link on a division or heat heading for its exact address.

## Leaderboards

Open [Riverside FPV League](../examples/league.leaderboard.orr.json) in the standalone
viewer. Choose an earlier round, search for a callsign or sort a column. The original
places stay visible even when you sort by a different round. A crossed-out score is
a dropped round. A dash means the file supplies no value.

Use a [season or series](../spec/seasons.md) directly when you have one. To exchange
just the tables, see the [standalone leaderboard format](../spec/leaderboards.md).
You can also pass one standings or rating snapshot directly to the component.

### Embed standings

```js
const viewer = require("open-race-record/viewer");
const season = require("./examples/harbor.season.orr.json");

const year = viewer.renderLeaderboard(season, {type: "standings"});
const cup = viewer.renderLeaderboard(season, {
  seriesId: "cup",
  type: "standings",
  classId: "open",
  columns: ["position", "racer", "points", "round.r1", "round.r2"]
});
```

`renderLeaderboard(record, options)` starts at the root of the record. Select a series
with `seriesId`. Use `type` to show only `standings`, `classifications` or `ratings`.
Further selectors include `classId`, `division`, `afterRound`, `classificationId`,
`system`, `asOf`, `ratingId` and `participantId`. A missing match returns no table.
`renderHTML(record, {view: "leaderboard"})` calls the same component.

Insert the markup into a container and call `ORRView.enhance(container)` for sorting,
search and snapshot selection. The latest recorded round opens first. A series uses
the order of its own rounds. Dated ratings can use `as_of` without any rounds. When
the dates or rounds do not establish a unique order, the viewer keeps the tables
separate. Static markup includes every selected snapshot. Pass `interactive: false`
to omit the controls, or `afterRound` to include only one round.
When filtering by racer, the timeline includes rounds where that racer has no
result. This keeps an older place from appearing as their current one.

### Bring your own table

For one table without headings, pass a snapshot and its directory. The component
accepts the [table options](#render-a-single-table), including custom columns and
profile links. To enable the controls on a single snapshot, set `interactive: true`.

```js
const {renderLeaderboard, leaderboardRows} = require("open-race-record/viewer");
const league = require("./examples/league.leaderboard.orr.json");
const board = league.standings.find(s => s.name === "Pilot championship" && s.after_round === "night");

const html = renderLeaderboard(board, {
  participants: league.participants,
  rounds: league.rounds,
  labels: {movement: "Places gained"},
  styles: {winner: "first-place"},
  href: p => "/pilots/" + encodeURIComponent(p.id)
});
const rows = leaderboardRows(board);
```

`leaderboardRows(snapshot)` returns `{entry, cells}` pairs for a native or custom
interface. Each `entry` is the supplied row. Cells keep numeric precision. The
component preserves ties and gaps, respects supplied places and keeps unplaced
entries last. A rating table without ranks sorts by the primary numeric dimension
and its preferred direction. This never generates ranks.

| Column | Meaning |
|---|---|
| `position`, `racer` | Published place or supplied rank and entrant label |
| `movement` | Previous place or rank minus the current one |
| `points`, `round.<id>`, `adjustments` | Recorded total, individual round score and signed adjustments |
| `mark`, `time`, `count` | Classification mark, total time and lap count |
| `value.<key>`, `change` | Rating dimension and numeric change in the primary dimension |

The original entry carries membership, dropped rounds, adjustment details, grades
and uncertainty. For a participant with no score in a round, leave the cell empty.
Neither filtering nor sorting changes the recorded points.

### Show ratings with a finish

On a race with recorded ratings, select a snapshot explicitly. The rating cells join
by local participant ID, so finishing first and being ranked first remain independent.

```js
const {renderHTML} = require("open-race-record/viewer");
const race = require("./examples/kart-sprint-ratings.orr.json");
const finish = renderHTML(race, {
  view: "finish",
  ratingId: "rating-after",
  columns: ["position", "racer", "rank", "rankChange", "rating", "ratingChange"]
});
```

For a separate rating snapshot, pass `rating: snapshot` to `renderTable` or
`renderHTML`. Use the participant IDs from the displayed race. A missing or
ambiguous identity gets no rating. If the snapshot specifies a class or division,
it must match the result.

### Show one racer

```js
const {renderRacerSummary, renderRatingHistory} = require("open-race-record/viewer");
const league = require("./examples/league.leaderboard.orr.json");
const racer = {participantId: "aadi", system: "Riverside pace ratings"};
const summary = renderRacerSummary(league, racer);
const skills = renderRacerSummary(league, {...racer, skillsOnly: true});
const history = renderRatingHistory(league, {...racer, dimension: "pace"});
```

A summary uses the latest selected snapshot. An absent racer stays absent. Supply
a percentile or a dimension's minimum and maximum to show a meter. The history
chart gives each snapshot equal spacing and leaves gaps in missing numeric values.
A table lists the observations alongside their ranks and changes. If several rating
systems or populations match, narrow the scope before drawing one racer's history.

## Racer profiles

Open the [Riverside profile](https://robertgentel.github.io/open-race-record/demo/?src=../examples/riverside.profile.orr.json)
in the demo or download its [JSON](../examples/riverside.profile.orr.json) and open it
in the standalone viewer. Choose a context to see the recorded results, ratings,
standings or awards for that competition. The file can describe a racer or a team.
See the [profile format](../spec/profiles.md) to write your own.

### Embed a profile

Serve the checkout over HTTP and put this page at its root. Load
`orr-profile.js` before `orr-view.js`. Call `enhance` to enable the context controls.

```html
<link rel="stylesheet" href="viewer/orr.css">
<div id="profile"></div>
<script src="viewer/orr-profile.js"></script>
<script src="viewer/orr-view.js"></script>
<script type="module">
  const response = await fetch("examples/riverside.profile.orr.json");
  if (!response.ok) throw new Error("Profile unavailable");
  const target = document.querySelector("#profile");
  target.innerHTML = ORRView.renderProfile(await response.json());
  ORRView.enhance(target);
</script>
```

Use `renderProfileSection(profile, "results", {contextId})` for one section without
the page header or context controls. `renderProfile` also accepts `sections`, an
array in the order you want to display them. Use `identity`, `stats`, `ratings`,
`history`, `standings`, `awards`, `results` and `head_to_head` as section keys.
Use `system` to select a rating system and `dimension` to select a plotted rating
dimension. Photos load when you pass `showPhoto: true` and the file supplies an
HTTPS photo URL.

Pass `contextId` for a single context. When a section has no `contextId`, it uses
the profile’s root sections or, if there are none, the first context. A full
profile includes the independent contexts. Its sections remain readable without
JavaScript. Use `interactive: false` to omit controls from the generated markup.
The [JavaScript guide](../spec/javascript.md#build-a-racer-profile) shows the same
API for server rendering and data access.

### Keep your site's layout

Use `profileModel` for one competition context and `renderProfileParts` to pass
the sections to your site's own components. Each callback receives the section
and the selected model. Use only trusted rendering code and escape any text you
insert into HTML. The file itself contains data only.

```js
const {profileModel, renderProfileParts} = require("open-race-record/viewer");
const profile = require("./examples/riverside.profile.orr.json");
const model = profileModel(profile);
const counts = renderProfileParts(model, {
  results: rows => `<p>${rows.length} recorded results</p>`,
  awards: rows => `<p>${rows.length} awards</p>`
});
```

The model keeps results in their supplied order. Each rating has `metrics`
with a label, unit and recorded reading, plus a chronological `history` that
keeps separate observations on the same day. A missing reading leaves a gap
in the graph. Use the pointer or arrow keys on the date slider to inspect a point.

## Seasons

Open the [Harbor season](../examples/harbor.season.orr.json) to compare the season with its
[two overlapping series](../spec/seasons.md). The header shows the league, operators and dates.
Each series shows its own rounds, weights, rule reference and results when present. The points
breakdown is copied from the record, including dropped rounds. Published and calculated tables
are labeled separately. Ratings show the recorded system, class, score dimensions, rank and uncertainty when provided. The viewer does not calculate results or load linked races.

## Rulings and corrections

The [Valley Open](../examples/valley-open.orr.json) shows a director's ruling together with
the original laps. A superseded ruling stays visible and the new decision names the ruling it replaces.
A ruling describes a decision. A revision preserves an edit to the file.

Open the standalone viewer or the demo and drop a single race or season history ZIP.
The latest record opens first. Select an earlier revision to inspect it without changing the
file. The browser checks the archive and revision hashes locally. Like the JSON viewer,
it is not a full schema or authorship validator. Use the package reader for multi-race
season archives. Keep `orr-components.js`, `orr.css`, `orr-file.js` and
`orr-history.js` beside `viewer.html`. Run `npm run demo` to refresh the generated history
script and the self-contained demo and gallery after changing the reader.
For optional browser checks, make Playwright available to Node and run
`npm run check:components` with `CHROMIUM_BIN` set to your Chromium executable.

## Working with your own results

Start with [CSV to ORR](https://robertgentel.github.io/csv-to-orr/) if you have a spreadsheet.
Open a single race JSON file in the [demo](https://robertgentel.github.io/open-race-record/demo/)
to check the finish order. To compare rating models across several dates, open the
season ZIP in [RaceRank Lab](https://madlab.github.io/RaceRank-Lab/).

<!-- repository-footer -->

---

Created by [Robert Gentel](https://madlab.com/is/robertgentel) with support from [MadLab](https://madlab.com).

**Related projects** · [CSV to ORR](https://robertgentel.github.io/csv-to-orr/) · [RaceRank Lab](https://madlab.github.io/RaceRank-Lab/) · [RaceRank](https://github.com/MadLab/RaceRank)

### Published rankings

`renderRankingTable(columns, rows, key, ascending, options, compact)` returns
the header and body for a host's table. Supply the published order, places,
ratings and public labels. No ratings or ranks are calculated here. Use
`leaderboardRows` first when adapting an ORR rating board.

Each column uses a trusted key `k`, a label, and optional `html(row)` and
`sort(row)` callbacks. Default text cells are escaped. The host must escape
any untrusted data in custom HTML. Only include public values in sort keys.
A column's `flag(row)` callback runs only with `siteKind: "archive"`.
For local sorting set the table's `data-initial` to the initial key and call
`wireRankingTable(table)` once. A host with existing sorting can use its
own controls instead. Sorting never renumbers a row.
