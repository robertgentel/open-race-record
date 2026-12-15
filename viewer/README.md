# ORR viewer

[Open the race demo](https://robertgentel.github.io/open-race-record/demo/?src=../examples/valley-open.orr.json) to explore the Valley Open or choose another example.

If you have your own file, open [the standalone viewer](https://robertgentel.github.io/open-race-record/viewer/viewer.html) and choose a race, season, catalogue, racers, interpretation or rules
JSON file. You can also drag a [meet ZIP](../spec/meet.md) or a single-record history ZIP onto the page. For offline use, open `viewer/viewer.html` from the checkout.

Choose **Preview** to read the results or **JSON** to inspect the same file with indentation
and highlighted fields. The JSON view keeps number spellings and field order. Large files
use plain text with indentation. The demo groups its examples by races, seasons, archives and rules.
Use **Download JSON** to get an example you can edit and reopen.

Open a [catalogue](../spec/catalogue.md) to search the archive or filter for races without a linked record. The viewer reads only the catalogue itself.
The registry preview shows counts only. The JSON view contains the full registry.

The file picker reads local files in your browser. Entries files contain private registration
details and are excluded from both views. History ZIPs open in the revision viewer.

## Reading a race

The finish answers **who won?** The speed order answers **who went fastest?** The two can differ.
The viewer shows a published official order first when one exists. Other orders stay
visible even when the names match, because places, penalties or points can differ.
**Published** means the organizer issued the order. **Calculated** marks an order
derived from the record. The viewer displays both as supplied.

A time trial may have only a time board. For a multi-class race, choose a class first.
A morning finish and an evening speed board appear separately. The viewer pairs one finish
and one speed order only when their class, field and scope match. Numbered laps keep their
original labels across gaps, and a partial result keeps its recorded places.

Work backwards from the result through the final, bracket or mains, then qualifying and practice.
Expand a heat to see the source laps, times and recorded decisions. A qualifying order can be
based on several attempts, even when the speed board shows a single best lap.

A [rule edition](../spec/rules.md) shows its source, settings and expected results. A reference
to a rule shows the edition and fingerprint. The viewer never fetches or executes a referenced rule.

## Embed a race

From a checkout, serve the project directory over HTTP and put this page at the root.
The CSS and JavaScript come from the same directory as the standalone viewer.

```html
<link rel="stylesheet" href="viewer/orr-view.css">
<div id="race"></div>
<script src="viewer/orr-view.js"></script>
<script type="module">
  const response = await fetch("examples/rc-mains-bump-ups.orr.json");
  if (!response.ok) throw new Error("Race file unavailable");
  const target = document.querySelector("#race");
  target.innerHTML = ORRView.renderHTML(await response.json());
  ORRView.enhance(target);
</script>
```

For static HTML, call `renderHTML` from Node.js. Include the [stylesheet](orr-view.css)
in the page that uses the returned markup.

```js
const {read, renderHTML} = require("open-race-record");
const {readFileSync} = require("node:fs");
const race = read(readFileSync("examples/rc-mains-bump-ups.orr.json"));
const html = renderHTML(race, {omit: ["ratings"]});
```

Use `classId` to select a class. An unknown ID in a race with named classes shows a message. Race pages accept `omit` entries for `header`, `results`
and `ratings`. The default labels are escaped. If you supply a custom `name` callback,
return trusted HTML and escape any user-supplied text. Use `href` only for trusted URLs.
The optional `enhance` call adds class tabs in a browser. To open a file by URL, use
`viewer.html?src=race.orr.json` on a server that allows the viewer to read that file.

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
season archives. Keep `orr-view.js`, `orr-view.css`, `orr-file.js` and
`orr-history.js` beside `viewer.html`. Run `npm run demo` to refresh the generated history
script and the self-contained demo after changing the reader.
