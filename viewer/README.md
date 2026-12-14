# ORR viewer

Draws an Open Race Record file (see `../spec/orr.md`) as a race page. Part of the `open-race-record` package (with
the schemas and the measure list). Import the standalone viewer from `open-race-record/viewer`.

What it draws, per class (tabs when a file has several):

1. **Final result** and **Fastest** side by side; a **Time board** across the whole width when the race has no finish
   order (a time trial).
2. **How the result was decided**, final first: finals, mains and bracket rounds (latest round first), the organizer's
   own **qualifying ranking** (kept apart from the speed order, which is a different list), then qualifying rounds and
   practice in the order they were run. Every heat shows places, laps, total time, best lap and every lap, and legs
   or stints, pit stops and race control when the file has them.
3. **Ratings**, when the file has them: one plain table per rating system and date.

Use:

```js
const ORRView = require("./orr-view.js");          // Node, at build time: static HTML
const html = ORRView.renderHTML(doc, {omit: ["ratings"], name: p => ..., href: p => ...});
// omit any of "header", "results", "ratings" to draw that part your own way
ORRView.enhance(element);                          // in a browser, optional: one class tab at a time
```

`viewer.html` opens any ORR file (drop it, choose it, or `viewer.html?src=race.orr.json`). `orr-view.css` is the
default look; a site restyles it with the `--orr-*` variables. `npm test` (from the repository root) renders the
example files, checks every heat is drawn, and checks the measure labels against `schema/measures.json`.

## Seasons

Open a season JSON file to view its rating tables, championship standings and rounds. Ratings show the recorded system, class, score dimensions, rank and uncertainty when provided. The viewer does not calculate results or load linked races.
