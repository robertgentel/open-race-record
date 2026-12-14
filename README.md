# Open Race Record (ORR)

Open Race Record (ORR) is a JSON format for race and season data. A race file can contain a finish order alone or include sessions, heats, laps, penalties and progressions. A season file links races and can include standings and ratings. Private registration details belong in a separate entries file.

## [Read the Open Race Record documentation](https://robertgentel.github.io/open-race-record/spec/orr.html)

Start with the [format rules](https://robertgentel.github.io/open-race-record/spec/orr.html#rules-of-the-format), then see how to [record a race](https://robertgentel.github.io/open-race-record/spec/orr.html#the-race-file) or [build a season](https://robertgentel.github.io/open-race-record/spec/orr.html#seasons).

[JavaScript quick start](https://robertgentel.github.io/open-race-record/#javascript-quick-start) · [Viewer demo](https://robertgentel.github.io/open-race-record/demo/) · [Example files](https://github.com/robertgentel/open-race-record/tree/main/examples) · [JSON schemas](https://github.com/robertgentel/open-race-record/tree/main/schema)

The current draft is 0.4.2. Files use `"orr": "0.4"`. Omit unknown values when a source is incomplete.

## JavaScript quick start

Install with `npm install open-race-record`. Use Node.js 22.12 or newer. Both ES modules and
CommonJS work. This example renders a downloaded race and saves a formatted copy.

```js
import { readFile, writeFile } from "node:fs/promises";
import { read, write, renderHTML } from "open-race-record";

const race = read(await readFile("race.orr.json"));
await writeFile("results.html", renderHTML(race));
await writeFile("copy.orr.json", write(race));
```

For a browser app, import the lightweight viewer from `open-race-record/viewer` and its
stylesheet from `open-race-record/viewer/orr-view.css`. See the [viewer guide](viewer/README.md)
for plain script tags, rendering options and class tabs.

### Records and extensions

- `validate(doc)` returns `{valid, errors}` for a parsed ORR 0.4 race, season, interpretation or private entries
  document. Errors are strings. A missing kind means race. Keep entries files private.
- `read(textOrBytes)` returns a checked document. `write(doc)` returns formatted JSON text.
  Both throw on invalid records. Pass JSON values only.
- `declareExtension(doc, "x-club", {about: "Club data"})` returns a copy with that declaration.
  `getExtension(object, "x-club")` reads the value on a record or nested object. Unknown
  extensions survive a JSON round trip.
- The JavaScript checks cover the bundled schemas. Use the repository's
  [Python validator](tools/validate.py) for cross-references, inline extension schemas and
  other [checks beyond the schema](spec/orr.md#checks-beyond-the-schema).
- The schema files are available under `open-race-record/schema/` as `race.schema.json`,
  `season.schema.json`, `entries.schema.json` and the measure list `measures.json`.

### Optional [revision history](spec/orr.md#optional-revision-bundles-draft)

The history and interpretation APIs are available in the source tree. The npm release at 0.4.2 predates them.

The draft history API stores the current document once and a separate list of reversible
changes. The software computes revision IDs. A race needs no revision fields of its own.

```js
import { startHistory, appendRevision, writeHistory, readHistory, atRevision, undoRevision } from "open-race-record";

const original = await startHistory(race);
const corrected = structuredClone(original.record);
corrected.event.name = "Valley Open";
const edited = await appendRevision(original, corrected, {
  expectedHead: original.head, by: "Race director", at: new Date().toISOString(),
  action: "correct", reason: "Corrected event title"
});
const zip = await writeHistory(edited);
const verified = await readHistory(zip, {expectedHead: edited.head});
const oldRace = await atRevision(verified, verified.history.base);
const reverted = await undoRevision(verified, edited.head, {
  expectedHead: verified.head, by: "Race director", at: new Date().toISOString(),
  reason: "Restored the original title"
});
```

The current file is available as `verified.record`. Check an external head when available.
The application must compare and save the expected head atomically for concurrent writers.
Undo rejects overlapping later edits. A splice reserves the affected array. The reader limits
each history to 4,096 revisions and 512 MiB of cumulative canonical revision data during
verification. Use the history ZIP reader for individual race or season histories.

To attach an edited race to a season ZIP, pass `histories: [{kind:"race", id:edited.record.event.id,
history:edited.history, head:edited.head}]` and include the current race in `races`. Use kind
`season` and its series/season ID for season edits. Review the entire history before sharing.

Use `await selectRevisions(collection, selections)` to verify the stored histories and
choose the inputs for a calculation. Each selection is a `{kind, id, revision}` object.
Omitted records use the current version. The result contains season, races, the selected
revision IDs in revisions, and a content fingerprint. It omits the history logs.
A selected document can still contain personal information. Check it before sharing.
Use `await fingerprint(record)` for the canonical digest of a single JSON document.
Use `write(edited.record)` to export only the latest JSON.

### Season ZIPs

```js
import { readFile, writeFile } from "node:fs/promises";
import { readSeason, writeSeason } from "open-race-record";

const { season, races, manifest, histories } = await readSeason(await readFile("season.orr.zip"));
console.log(manifest.name, races.length);
await writeFile("copy.orr.zip", await writeSeason({ season, races, histories }));
```

Pass an optional second argument `{collectionId: "league-2026"}` to `writeSeason` to set the collection ID. The default is the series and season IDs joined with a slash.

These helpers handle self-contained collections with one season and its race files.
The reader verifies each listed path, kind, ID and SHA-256 digest and returns races in manifest
order. The writer generates a new manifest and paths, so keep the original archive if you need
custom manifest metadata. Both use Web Crypto and limit archives to 4,096 files and 64 MiB each
for the compressed and expanded totals. External references, directory entries, private entries
and extra files are unsupported.

## Show any race file as a page

```js
const ORRView = require("open-race-record/viewer");
const html = ORRView.renderHTML(raceFile);   // a complete race page as HTML: at build time or in the browser
container.innerHTML = html;
ORRView.enhance(container);                  // optional, in a browser: class tabs
```

The page shows the final result next to the fastest laps, then how the result was decided: finals, brackets and mains
(latest round first), qualifying, practice, and every heat with places, laps, times, legs or stints, pit stops and
race control, and any ratings the file holds as a plain table. Restyle it with CSS variables, link names to your own
pages, and leave out the parts you don't need (`omit: ["ratings"]`) to draw them your own way.
See [`viewer/README.md`](viewer/README.md).

## What ORR supports

**Example file**: a complete made-up race in [`examples/`](examples/), checked automatically: it passes the validator
and the viewer draws every heat. **In the spec**: the format holds it; no example file yet.

| Format | Sports | Status |
|---|---|---|
| Timed qualifying, then a double-elimination bracket | FPV drones | Example file: [drone-qualifying-double-elim](examples/drone-qualifying-double-elim.orr.json) |
| Team relay, with legs | FPV drones | Example file: [fpv-team-relay](examples/fpv-team-relay.orr.json) |
| Entry fees, requirements, registration, payment and check-in | any | Example files: [fpv-team-relay](examples/fpv-team-relay.orr.json) and its private [entries file](examples/fpv-team-relay.entries.orr.json) |
| Mains ladder with bump-ups, manufacturers' points | RC cars | Example file: [rc-mains-bump-ups](examples/rc-mains-bump-ups.orr.json) |
| Knockout qualifying, grid penalties, tyre stints, pit stops, safety car, teams' points | Formula racing | Example file: [f1-grand-prix](examples/f1-grand-prix.orr.json) |
| Endurance with shared cars and driver changes, in a simulator | Sim racing | Example file: [sim-endurance](examples/sim-endurance.orr.json) |
| Season: calendar, best N of M rounds, champions | any | Example file: [example-league-2026.season](examples/example-league-2026.season.orr.json) |
| Ratings with several dimensions, before and after a race; several rating systems in one file | any | Example file: [kart-sprint-ratings](examples/kart-sprint-ratings.orr.json) |
| Ratings over a season, and a racer's rating history | any | In the spec |
| One-on-one and team matches | esports, match play, duels | In the spec |
| Single elimination, ladders, Chase the Ace, points rounds, last-chance qualifiers, repechage | drones, RC, karting | In the spec |
| Heats, semis and finals by place; fastest losers | running, swimming, drones | In the spec |
| Stages added up | rally, slalom, downhill | In the spec |
| Head to head with reaction times, dial-ins and breakouts | drag racing | In the spec |
| Elimination races and points races | track cycling | In the spec |
| Handicaps, corrected time, discards | sailing | In the spec |
| Transponders and raw timer readings | any timed racing | In the spec |
| Reverse grids and draws | | Not yet |

The full list is in the spec: [Coverage](spec/orr.md#coverage-racing-formats-and-whether-orr-holds-them).

## Validate a file from a checkout

```sh
pip install jsonschema
python3 tools/validate.py examples/f1-grand-prix.orr.json
```

To see a file as a race page on your own computer, open `viewer/viewer.html` in a browser and drop the file on it.

## How a race file is built

```
event            what, when, where, how to enter, and the url of the official results
participants     who raced: racers, and teams with their members
classes          optional: Open, Spec, GT3 ...
sessions         practice, qualifying, heats, finals, races, stages, in the order they ran
  heats          who raced together, and race control (safety car, red flag, restart)
    entries      one racer or team in one heat: laps, time, place, status, legs or stints, pit stops
progressions     how racers moved on: top 8 to the finals, heat winners to the next round, bump-ups
classifications  the orders: the official result, the fastest laps, qualifying, the grid, points tables
ratings          optional: what a rating system said about the racers, before or after the race
```

A short race file:

```json
{"orr": "0.4", "kind": "race",
 "event": {"id": "example-valley-open-2026", "name": "Example Valley Open 2026", "date": "2026-06-13",
           "sport": "fpv-drone", "url": "https://results.example.org/valley-open-2026"},
 "participants": [{"id": "p1", "name": "Luca Moretti", "callsign": "LMoretti", "country": "IT"}],
 "sessions": [{"id": "q1", "kind": "qualifying", "format": {"type": "timed", "measure": "best_3_consecutive"},
               "heats": [{"id": "q1h1", "entries": [{"participant": "p1", "laps": [13.62, 13.71, 13.58],
                                                     "marks": {"best_3_consecutive": 40.91}}]}]}],
 "classifications": [{"id": "official", "kind": "official", "published": true,
                      "entries": [{"participant": "p1", "position": 1}]}]}
```

## Five ideas behind the format

1. **Keep what happened, not only the result.** Sessions, heats and laps are what happened. Orders are built from
   them, and each order says how it was built, so anyone can check it or build another.
2. **Record what was published, as published.** Keep the organizer's names, times and order exactly as printed, even
   when they look wrong. Your own reading goes in a separate order or an interpretation file.
3. **Unknown means absent.** Never guess to fill a gap, and never write an unknown time as `0`; leave it out.
4. **Say where things come from.** `source` says where a fact was read; `url` says where the official copy of a thing
   lives.
5. **Extend, don't fork.** Any key that starts with `x-` is allowed on any object, so a timing system or league can
   add what it needs (`x-acme-skill`, `x-acme-timer-node`) and still write valid ORR.

## Kinds of file

| Kind | What it holds |
|---|---|
| `race` | One event: entry terms, participants, classes, sessions, heats, laps, progressions, brackets and the orders built from them. It can also hold the plan before the race is run. |
| `season` | A series' calendar, scoring rules, standings and champions, pointing at race files. |
| `racers` | People across many race files: names, callsigns and countries over time, ids, merges and splits. |
| `interpretation` | Someone's own reading of a race or season (a finish order rebuilt by hand, a remembered podium), with its sources. |
| `collection` | A manifest that bundles many files into one folder or zip. |
| `entries` | Private: who entered a race, and whether each entry is confirmed, paid (yes or no) and checked in. Kept by the organizer, never published. |

## Where to read next

| To ... | Read |
|---|---|
| learn the rules every file follows | [Rules of the format](spec/orr.md#rules-of-the-format) |
| write a race file | [The race file](spec/orr.md#the-race-file), then [Measures](spec/orr.md#measures) |
| record bump-ups, brackets and who moved on | [progressions](spec/orr.md#progressions), [brackets](spec/orr.md#brackets) |
| record teams, relay legs, stints and pit stops | [Teams, legs and stints](spec/orr.md#teams-legs-and-stints) |
| take entries and registrations | [Entering and registration](spec/orr.md#entering-and-registration) |
| check files the way the validator does | [Checks beyond the schema](spec/orr.md#checks-beyond-the-schema) |
| store ratings | [Ratings](spec/orr.md#ratings) |
| record a sim race | [Sim racing](spec/orr.md#sim-racing) |
| store transponders and raw timer readings | [Transponders and timing readings](spec/orr.md#transponders-and-timing-readings) |
| publish a race before it is run | [Before the race: the plan](spec/orr.md#before-the-race-the-plan) |
| score a season | [Seasons](spec/orr.md#seasons) |
| see what changed | [CHANGELOG.md](CHANGELOG.md) |

The full specification is [`spec/orr.md`](spec/orr.md).

## In this repository

- `spec/orr.md`: the specification.
- `schema/`: JSON Schema (draft 2020-12) for race, season, interpretation and entries files, and `measures.json`: the measure names
  (`best_lap`, `best_3_consecutive`, ...), what each means, the words a page shows, and the aliases seen in the wild.
- `tools/validate.py`: checks files against the schema and against the rules a schema can't express, each with its
  code (`ORR-001` ...).
- `tools/measures.py`: reads `schema/measures.json` for Python tools.
- `tools/sync.py`: keeps the viewer's copy of the measure labels and the spec's table of checks exact.
- `tools/orr_lib.py`: `write()` validates and saves a file, and refuses a file with errors.
- `viewer/`: the viewer: a JavaScript library and a standalone page.
- `examples/`: complete, valid example files. All made up.
- `demo/`: the self-contained demo page. Edit `tools/demo.html.in` and run `npm run demo` after changing the template, viewer or examples.

## Road to 1.0

- JSON Schema and validator support for `racers`, `interpretation` and `collection` files.
- **Rules files:** a named, versioned ruleset that turns race files into finish and speed orders, or seasons into
  standings, as declarative JSON where possible, with test cases (these races must give these orders), so that two
  implementations can prove they agree.
- **Classes files:** shared class definitions that races and seasons can point to.
- Converters from timing systems and results pages, each in its own repository, with tests.
- Example files for every format the spec holds.
- Files written by at least one timing system or organizer outside this project.

## Contributing

Open an issue with a real race the format can't hold, or with a file that doesn't validate but should. Real races
decide what goes into the format.

## Licence

Apache License 2.0: see [`LICENSE`](LICENSE). It covers the specification, schemas, tools and viewer. Race files
written in ORR belong to whoever writes them.

---

<sub>Created by [Robert Gentel](https://github.com/robertgentel) with the support of [MadLab](https://madlab.com),
for [RaceRank](https://github.com/MadLab/RaceRank) and [RaceRank Lab](https://github.com/MadLab/RaceRank-Lab).</sub>
