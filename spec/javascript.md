# Using ORR in JavaScript

[First race](guide.md) · [Format reference](orr.md) · [Viewer](../viewer/README.md) · [Moving to 0.6](migration.md)

Use Node.js 22.12 or newer. The examples use ES modules. CommonJS users can load the
same functions with `require("open-race-record")`. Each example runs in its own `.mjs` file.
The [quick start](../README.md#javascript-quick-start) reads a qualifying attempt from the Valley Open.

| Task | Functions |
|---|---|
| Create a standalone results page | [renderHTML and the viewer stylesheet](#build-a-results-page) |
| Check a record, expand a finish board or upgrade it | [read, write, normalize, validate, upgrade](#records-and-extensions) |
| Load a single session or share a meet | [splitMeet, openMeet, writeMeet](meet.md#a-meet-directory-or-zip) |
| Check a batch or save a record | [inspect, checkFiles, writeFile](#check-files) |
| Verify which rules apply | [ruleReference, resolveRules, validateRuleInput](#reusable-competition-rules) |
| Correct a race or inspect an earlier version | [startHistory, appendRevision, atRevision, undoRevision](#optional-revision-history) |
| Exchange a season and its races | [readSeason, writeSeason](#season-zips) |

For a browser app, import the lightweight viewer from `open-race-record/viewer` and its
stylesheet from `open-race-record/viewer/orr-view.css`. See the [viewer guide](../viewer/README.md)
for plain script tags, rendering options and class tabs.

## Records and extensions

Use `open-race-record/data` for the data library alone. The main entry also loads the viewer.
`normalize(doc)` validates a parsed object and expands a compact finish board. The returned
object can share the input when it already has the full shape. Treat it as read-only.
See [meet files](meet.md) for lazy loading, assembly and ZIP export.

- `validate(doc)` returns `{valid, errors}` for a parsed ORR race, season, catalogue, racers, rules, interpretation or private entries
  document. Errors are strings. A missing kind means race. Keep entries files private.
- `read(textOrBytes)` returns a checked document. `write(doc)` returns formatted JSON text.
  Both throw on invalid records. Pass JSON values only.
- `upgrade(doc)` moves 0.4 fields to the 0.5 vocabulary and preserves newer markers. Keep immutable 0.4 rule editions intact.
- `declareExtension(doc, "x-club", {about: "Club data"})` returns a copy with that declaration.
  `getExtension(object, "x-club")` reads the value on a record or nested object. Unknown
  extensions survive a JSON round trip.
- `inspect(doc)` adds a `warnings` array to the validation result. The same checks run
  for `read` and `write`. Only errors prevent reading or writing.
- `measure("avg 3 best laps")` returns `"best_3_laps_avg"`. `describeMeasure(name)`
  returns the canonical name, value type and applicable lap count and aggregation.
  Unknown measures raise an error. Suggestions never change a record.
- The schema files are available under `open-race-record/schema/` as `finish.schema.json` (compact board), `race.schema.json` (full race),
  `racers.schema.json`, `catalogue.schema.json`, `evidence.schema.json`, `season.schema.json`, `entries.schema.json`, `interpretation.schema.json`, `rules.schema.json`, `competition.schema.json` and the measure list `measures.json`.

## Build a results page

Save this as `results.mjs` and run `node results.mjs`. It reads the bundled Valley Open,
writes a formatted copy to `copy.orr.json` and creates `results.html`. Open the page in
a browser. The file includes its own styles and works offline.

```js
import { readFile, writeFile } from "node:fs/promises";
import { read, write, renderHTML } from "open-race-record";

const root = import.meta.resolve("open-race-record/package.json");
const race = read(await readFile(new URL("examples/valley-open.orr.json", root)));
const css = await readFile(new URL("viewer/orr-view.css", root), "utf8");
const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Race results</title>
<style>${css}</style>
<body>${renderHTML(race)}</body>
</html>`;

await writeFile("results.html", page);
await writeFile("copy.orr.json", write(race));
```

To use your own race, replace `new URL("examples/valley-open.orr.json", root)` with
`"my-race.orr.json"`. For interactive class tabs and expandable heats,
see [embedding the viewer](../viewer/README.md#embed-a-race).

## Check files

The CLI ships with the package. From a project with ORR installed, run

```sh
npx orr-validate --warnings --summary race.orr.json race.entries.orr.json
npx orr-validate --list-checks
```

A batch checks every file, even after a failure. When you supply a race and its private
entries file together, the validator matches their event IDs and checks the registered
participants. A registration file can also be checked alone. Keep it private.

Use `--quiet` for one line per file, `--max 5` to limit details per severity and
`--summary` for counts by [check code](orr.md#checks-beyond-the-schema).
The exit status is 0 when all files pass, 1 for invalid or unreadable files and 2 for
incorrect command arguments. From the repository root use `npm run validate --`
followed by the same flags and paths.

The Node.js file helpers live in `open-race-record/files`. This example checks a bundled
record and writes a copy. `writeFile` validates and serializes the document before opening
the destination. It replaces an existing file on success and returns warnings.

```js
import { readFile } from "node:fs/promises";
import { read } from "open-race-record";
import { checkFiles, writeFile } from "open-race-record/files";

const root = import.meta.resolve("open-race-record/package.json");
const path = new URL("examples/valley-open.orr.json", root);
const [report] = await checkFiles([path]);
if (!report.valid) throw Error(report.errors.join("\n"));
const warnings = await writeFile("checked.orr.json", read(await readFile(path)));
console.log(warnings);
```

The validator checks local references and inline extension schemas. It never fetches remote
schemas. A warning about a recorded lap or total calls for review. The file keeps the supplied
value. Scoring and deciding which laps count are responsibilities of the consuming application.

## Reusable competition rules

See [rules and editions](rules.md) for the file format.

Use `rule_ref` to identify an exact edition. Keep one-off [rulings](orr.md#rulings) with their race or season.
A rules file contains a named edition, its source, settings and worked examples. Try the
[points table](../examples/hillside.rules.orr.json) and [qualifying attempts](../examples/valley.rules.orr.json)
in the viewer. The [Valley Open](../examples/valley-open.orr.json) shows a refund alongside the original laps. Existing inline rules continue to work.

See [competition profiles](competition.md) for [qualifying cuts](../examples/rules/qualifying-cut.rules.orr.json),
[team overtime](../examples/rules/race-clock.rules.orr.json), [two-track qualifying](../examples/rules/rank-merge.rules.orr.json),
[club standings](../examples/rules/field-points.rules.orr.json) and [first to two wins](../examples/rules/win-series.rules.orr.json).
The [regional plan](../examples/rules/valley.season.orr.json) links points to invitations using [stages](rules.md#multiple-stages).

```js
import { readFile, writeFile } from "node:fs/promises";
import { read, ruleReference, resolveRules, writeSeason } from "open-race-record";

const root = import.meta.resolve("open-race-record/package.json");
const rule = read(await readFile(new URL("examples/hillside.rules.orr.json", root)));
const season = {
  orr: "0.6", kind: "season", calendar: {id: "cup", name: "Cup"},
  season: {id: "2026"}, rounds: [], "rule_ref": await ruleReference(rule)
};
const [{path, rule: edition}] = await resolveRules([season], [rule]);
console.log(path, edition.profile);
await writeFile("season.orr.zip", await writeSeason({season, races: [], rules: [rule]}));
```

`resolveRules(records, rules)` verifies the supplied files locally. It returns one
`{record, path, rule}` per reference in input order. `record` is the zero-based record index.
`path` is `season`, `series/N`, `sessions/N`, `orders/N` or `stages/N`, also zero-based. Profiles beginning with
`x-` are available for other implementations. Check support before calculating.
`validateRuleInput(profile, input)` returns `{valid, errors}` for the shape of a normalized calculation input.
ORR checks the data and references. Calculation and comparison with expected results belong to scoring software.

## Optional revision history

See the [revision bundle format](orr.md#optional-revision-bundles) for storage and verification.

The history API stores the current document once and a separate list of reversible
changes. The software computes revision IDs. A race needs no revision fields of its own.

```js
import { readFile } from "node:fs/promises";
import { read, startHistory, appendRevision, writeHistory, readHistory, atRevision, undoRevision } from "open-race-record";

const root = import.meta.resolve("open-race-record/package.json");
const race = read(await readFile(new URL("examples/valley-open.orr.json", root)));
const original = await startHistory(race);
const corrected = structuredClone(original.record);
corrected.event.name = "Valley Open Finals";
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
Undo rejects later edits that overlap an earlier change or reassign its row. If an
entrant changed after a position correction, review the current result and append
a new attributed correction. An array splice reserves the whole array.
Appending verifies the entire history including the new edit. Each change path
can have up to 128 components. Each history can have up to 4,096 revisions and
512 MiB of cumulative canonical revision data during verification. Use the history ZIP reader for individual race, season or racer registry histories.

To attach an edited race to a season ZIP, pass `histories: [{kind:"race", id:edited.record.event.id,
history:edited.history, head:edited.head}]` and include the current race in `races`. Use kind
`season` and its calendar/season ID for season edits. Review the entire history before sharing.

Use `await selectRevisions(collection, selections)` to verify the stored histories and
choose the inputs for a calculation. Each selection is a `{kind, id, revision}` object.
Omitted records use the current version. The result contains season, races, the selected
revision IDs in `revisions`, and a content fingerprint. Any `missingRaces` relevant to
the selected season travel with their exact reasons and contribute to the fingerprint.
The result omits the history logs.
A selected document can still contain personal information. Check it before sharing.
Use `await fingerprint(record)` for the canonical digest of a single JSON document.
Use `write(edited.record)` to export only the latest JSON.

## Season ZIPs

For this example, put a self-contained season archive named `season.orr.zip` next to your script. Run the script from that directory.

```js
import { readFile, writeFile } from "node:fs/promises";
import { readSeason, writeSeason } from "open-race-record";

const collection = await readSeason(await readFile("season.orr.zip"));
console.log(collection.manifest.name, collection.races.length);
await writeFile("copy.orr.zip", await writeSeason(collection));
```

For a new collection, the default ID is the calendar and season IDs joined with a slash.
Pass `{collectionId: "league-2026"}` as the second argument to `writeSeason` to override it.
A copy keeps the manifest's ID, name, attribution (`by`), date, licence, URL and note.
Review these fields before sharing a copy. The writer regenerates the file list and checksums.

These helpers handle one season with races, rules and optional histories. Keep separate
interpretation files alongside the archive. The writer rejects unsupported members.

Include each event ID once. Several rounds or series can refer to that race.
Give a compact board an explicit `id` before using it in a season. Both
`selectRevisions` and `readSeason` return its expanded form.
A planned, cancelled or moved round requires no race file. For a completed
round with a known gap, keep the event ID and explain why the file is absent.

```js
import { readSeason, writeSeason } from "open-race-record";

const season = {
  orr: "0.6",
  kind: "season",
  calendar: { id: "club", name: "Club Series" },
  season: { id: "spring" },
  rounds: [{ id: "r1", event: "sprint", status: "run" }]
};
const missingRaces = [{ event: "sprint", reason: "The timing export was lost." }];
const archive = await writeSeason({ season, races: [], missingRaces });
const restored = await readSeason(archive);
console.log(restored.missingRaces[0].reason);
```

The manifest stores these declarations in `missing_races`. The reader returns them in
`missingRaces`. A declaration cannot duplicate another or refer to an included race.
The archive must account for events linked by earlier season revisions as well.
When the race itself survives but some laps do not, include it and use
[evidence](catalogue.md#when-one-entrant-loses-timing) on the affected entries.

To preserve earlier versions of the same race, attach its revision history. Include each referenced rules edition once in `rules`. Keep prior editions needed by shared revisions.
The reader verifies each listed path, kind, ID and SHA-256 digest and returns races in manifest
order. Keep the original archive if you need custom paths or fields outside this profile.
Both helpers use Web Crypto and limit archives to 4,096 files and 64 MiB each
for the compressed and expanded totals. External references, directory entries, private entries
and extra files are unsupported.
