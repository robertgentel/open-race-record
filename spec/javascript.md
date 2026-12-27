# Using ORR in JavaScript

See [portable archives](portable-archives.md) for `packCollection` with evidence,
`verifyCollection` and `auditCollection` from the Node-only tools entry point.

[First race](guide.md) · [Format reference](orr.md) · [Viewer](../viewer/README.md) · [Moving to ORR 0.14](migration.md)

Use Node.js 22.12 or newer. The examples use ES modules. CommonJS users can load the
same functions with `require("open-race-record")`. Each example runs in its own `.mjs` file.
The [quick start](../README.md#javascript-quick-start) reads a qualifying attempt from the Valley Open.

| Task | Functions |
|---|---|
| Embed results, standings and profiles | [Web Components](../viewer/README.md#web-components) · [Live examples](https://robertgentel.github.io/open-race-record/viewer/components.html) |
| Create a standalone results page | [renderHTML and the viewer stylesheet](#build-a-results-page) |
| Show a points table, ratings or one racer’s history | [Leaderboard components](../viewer/README.md#leaderboards) |
| Publish or embed a racer or team profile | [renderProfile, renderProfileSection, profileModel](#build-a-racer-profile) |
| Check a record, expand a finish board or upgrade it | [read, write, normalize, validate, upgrade](#records-and-extensions) |
| Read an order with unnamed places | [resultRows](#result-rows) |
| Compare dates, including a year or a month alone | [dateRange](#dates) |
| Load one heat or session, or share a meet | [splitMeet, openMeet, writeMeet](meet.md#a-meet-directory-or-zip) |
| Look up a racer by ID or share a registry | [splitRegistry, openRegistry, writeRegistry](#read-one-racer) |
| Check a batch or save a record | [inspect, checkFiles, writeFile](#check-files) |
| Prepare an archive or redacted copy | [Reference tools](#reference-tools) |
| Start a session from a standard or custom format | [formatPresets, sessionFromFormat](#session-formats) |
| Find qualifying positions and Top Qualifier (TQ) | [officialQualifying](#official-qualifying) |
| Verify which rules apply | [ruleReference, resolveRules, validateRuleInput](#reusable-competition-rules) |
| Record a correction | [ORR Changes and History](changes.md) |
| Read a legacy revision bundle | [Legacy history API](#optional-revision-history) |
| Exchange a season and its races | [readSeason, writeSeason](#season-zips) |

For a browser app, import the lightweight viewer from `open-race-record/viewer` and its
stylesheet from `open-race-record/viewer/orr.css`. See the [viewer guide](../viewer/README.md)
for plain script tags, scoped race views and custom tables.

## Result rows

Call `resultRows(race, classificationId)` to read a participant classification in
stored order. The function validates the race and expands compact finish boards.
Each row returns `position` and `status` when present. For a named participant it
returns the local `participant` ID. For an unnamed place it returns
`participant: null`, `unnamed: true` and a `placeKey` scoped to that race and
classification. Use the key to keep rows for unnamed places distinct in the table.

Import `resultRows` from `open-race-record/data`, or run
`orr results INPUT CLASSIFICATION` to write the same array as JSON to stdout.

## Dates

`dateRange(text)` returns the `first` and `last` day a date could mean, as full ISO dates, or `null` when the text
isn't a date. Use it to compare [partial dates](orr.md#partial-dates). Show the date as written, never one of these days.

```js
import {dateRange} from "open-race-record/data";

console.log(dateRange("1998-07")); // { first: '1998-07-01', last: '1998-07-31' }
```

## Official qualifying

`officialQualifying(race)` returns one summary per current published qualifying order for
participants, including teams. A race with no such order returns an empty array.

```js
import {readFileSync} from "node:fs";
import {read, officialQualifying} from "open-race-record/data";

const race = read(readFileSync("node_modules/open-race-record/examples/fpv-team-relay.orr.json"));
for (const result of officialQualifying(race)) {
  console.log(result.classification, result.topQualifiers); // qualifying [ 't1' ]
}
```

Each summary identifies its `classification`, `class` and `field`. A sole declared class
applies when omitted. Missing class and field values are `null`. A division-specific
order also returns `division`. An overall order omits it. Each division can have its own
Top Qualifier even when the heats are shared. For `status: "recorded"`, `positions`
contains the confirmed participant IDs and places in source order. `topQualifiers` contains
the IDs at first place and can be empty. A partial order never fills in missing places.

An `ambiguous` summary has competing orders. An `invalid` summary has repeated or mismatched
entrants. An `unavailable` summary has no usable positions or the table’s evidence says the
results were lost, missing, inapplicable or reconstructed. All three return empty lists.
The [TQ rule](orr.md#top-qualifier-tq) uses only the organizer’s qualifying positions.

## Session formats

`formatPresets()` returns fresh copies of the [standard session formats](formats.md).
`sessionFromFormat(preset, id)` returns a checked session with a local ID. Change its settings before
adding it to the race. The template tells readers where the settings came from.

```js
import {formatPresets, sessionFromFormat, write} from "open-race-record/data";

const ace = formatPresets().find(row => row.id === "chase-the-ace");
const final = sessionFromFormat(ace, "f");
final.rules.repeat.max_heats = 5;
final.rules.repeat.rank = ["position-sum", "last"];

const race = {orr:"0.11", event:{id:"summer"}, participants:[], sessions:[final]};
console.log(write(race));
```

For a [draw](formats.md#record-a-draw), assign `session.seeds` from the starting field after creating a session. Keep that list with the race.

For reuse, pass an object with a `name` and a `session` containing the portable settings.
For example, `sessionFromFormat({name:"Friday final", session:{kind:final.kind, format:final.format,
rules:final.rules}}, "f2")` makes a new copy. Choose an ID that is unique in the destination race.

## Records and extensions

Use `open-race-record/data` for the data library alone. The main entry also loads the viewer.
`normalize(doc)` validates a parsed object and expands a compact finish board. The returned
object can share the input when it already has the full shape. Treat it as read-only.
Use [meet files](meet.md) for lazy loading, assembly and ZIP export. For direct heat access,
pass `{partition: "heat"}` to `splitMeet` or `writeMeet`, then use
[`meet.heat(sessionId, heatId)`](meet.md#read-a-heat-or-assemble-the-race) on an opened meet.

- `validate(doc)` returns `{valid, errors}` for a parsed ORR race, event, season, leaderboard, profile, catalogue, racers, rules, interpretation or private entries
  document. Errors are strings. A missing kind means race. Keep entries files private.
- `read(textOrBytes)` returns a checked document. `write(doc)` returns formatted JSON text.
  Both throw on invalid records. Pass JSON values only.
- `upgrade(doc)` converts [0.2 and 0.3 races and seasons](migration.md#import-a-02-or-03-archive)
  directly to 0.14. Pass the parsed JSON object. It also converts supported records to 0.14,
  applying the historical field and vocabulary changes. Issued rules keep their edition and wire version.
  Keep 0.4 rule editions in their original files.
- `declareExtension(doc, "x-club", {about: "Club data"})` returns a copy with that declaration.
  `getExtension(object, "x-club")` reads the value on a record or nested object. Unknown
  extensions survive a JSON round trip.
- `inspect(doc)` adds a `warnings` array to the validation result. The same checks run
  for `read` and `write`. Only errors prevent reading or writing.
- `measure("avg 3 best laps")` returns `"best_3_laps_avg"`. `describeMeasure(name)`
  returns the canonical name, value type and applicable lap count and aggregation.
  Unknown measures raise an error. Suggestions never change a record.
- The schema files are available under `open-race-record/schema/` as `orr.schema.json` (any file, self-contained), `finish.schema.json` (compact board), `race.schema.json` (full race),
  `leaderboard.schema.json`, `profile.schema.json`, `racers.schema.json`, `catalogue.schema.json`, `evidence.schema.json`, `season.schema.json`, `entries.schema.json`, `interpretation.schema.json`, `rules.schema.json`, `competition.schema.json` and the measure list `measures.json`.

## Read one racer

`splitRegistry` takes a complete [racers record](orr.md#racers-files) from ORR 0.6 onward and
returns a `Map` of relative paths to `Uint8Array` values. Open that map directly,
provide a loader for a directory, or use `writeRegistry` to share a ZIP.

```js
import { splitRegistry, openRegistry, writeRegistry } from "open-race-record/data";

const record = {
  orr: "0.11",
  kind: "racers",
  racers: [
    { id: "club:1", callsigns: [{ callsign: "Kite" }] },
    { id: "club:2", callsigns: [{ callsign: "Finch" }] }
  ]
};
const files = await splitRegistry(record);
const registry = await openRegistry(path => files.get(path));
const racer = await registry.racer("club:2");
console.log(racer.callsigns[0].callsign); // Finch

const bytes = await writeRegistry(record, { partition: "bucket" });
const copy = await openRegistry(bytes);
console.log((await copy.assemble()).racers.length); // 2
```

A loader returns bytes or a promise for bytes. Opening reads only the manifest.
`racer(id)` reads one part and returns the exact stored racer. It rejects unknown
IDs, including aliases that appear only in `merges`. Use `assemble()` for the complete
record and its identity decisions. `part(path)` reads any listed part. Successful
reads are cached and results are independent copies. Open a new reader for each
manifest revision. A ZIP is unpacked in memory when opened.

By default, up to 256 racers get one file each. Larger registries use at most 256
[stable buckets](orr.md#partitioned-racer-registries). Pass `{partition:"bucket"}`
from the start if you expect to cross that threshold and want paths to stay stable.
Use `{partition:"racer"}` to keep one file per racer within the 4,096-file limit,
which includes the manifest, header and optional arrays. The library allows up to
64 MiB of expanded data. Compare the `sha256` values in consecutive manifests to
find the parts to transfer. Splitting still checks the entire source record.

## Build a results page

Save this as `results.mjs` and run `node results.mjs`. It reads the bundled Valley Open,
writes a formatted copy to `copy.orr.json` and creates `results.html`. Open the page in
a browser. The file includes its own styles and works offline.

```js
import { readFile, writeFile } from "node:fs/promises";
import { read, write, renderHTML } from "open-race-record";

const root = import.meta.resolve("open-race-record/package.json");
const race = read(await readFile(new URL("examples/valley-open.orr.json", root)));
const css = await readFile(new URL("viewer/orr.css", root), "utf8");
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
`"my-race.orr.json"`. For just one finish, class, division or heat, [choose a race view](../viewer/README.md#choose-a-race-view).
To add columns and profile links to rows your site has already selected,
[render a single table](../viewer/README.md#render-a-single-table).

## Build a racer profile

Read a [profile file](profiles.md) with the data library. Render the full profile or
just the section your site needs. Use `profileModel` if your application draws its
own interface.

```js
import {readFile} from "node:fs/promises";
import {read} from "open-race-record/data";
import {profileModel, renderProfile, renderProfileSection} from "open-race-record/viewer";

const root = import.meta.resolve("open-race-record/package.json");
const profile = read(await readFile(new URL("examples/riverside.profile.orr.json", root)));
const page = renderProfile(profile, {interactive: false});
const results = renderProfileSection(profile, "results");
const model = profileModel(profile);
```

`renderHTML(profile)` also renders the full profile. Pass `contextId` to select an
exact context for any of these profile functions. A single section or model uses
the root data by default, or the first context if the root has no sections.
The [viewer guide](../viewer/README.md#racer-profiles) covers the browser scripts,
section order and rating selectors.

## Pages and workers without generated code

`open-race-record/data` builds its validators on first use, which a strict content security policy or some workers forbid.
Import the same functions from `open-race-record/data/precompiled` there. Its validators are ready made.

The entry point adds about 2 MB of source, or 250 KB compressed, so use it only where you need it. It never
generates code, and a bundle made from it leaves the schema compiler out. A schema written inside a record's `extensions` is
therefore not applied. The rest of the record is checked and `inspect` reports ORR-121. In a checkout, run `npm run precompile` first.

## Show problems in an editor

`diagnose(record)` returns the findings of `inspect` as data. Each issue has a `code`, a `severity` and an English
`message`. A `schema` issue adds the `path` as a JSON Pointer, the `keyword` that failed and its `params`. Translate from those
and keep the message as a fallback. The other codes are listed in [checks.json](../schema/checks.json) and never change meaning.

```js
import { diagnose, upgrade } from "open-race-record/data";

const { valid, issues } = diagnose({ orr: "0.11", event: { id: "dock" }, participants: "none" });
console.log(valid, issues[0].path, issues[0].params.type);
console.log(upgrade({ orr: "0.7", event: { id: "dock" }, participants: [] }, { to: "0.9" }).orr);
```

`upgrade(record, {to: "0.9"})` converts to an earlier version than the newest, for readers that have yet to update.
It accepts 0.7 and later, and never takes a record back.

## Check files

Pass `{level: "consistent"}` to `validate` or `checkFiles`, or `--consistent` on the command line, to refuse a record whose
own facts contradict each other. The default accepts it and `inspect` lists the contradictions as warnings.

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

## Reference tools

Use `npx orr` in a project that has ORR installed. Commands that produce JSON write
to stdout when the output path is omitted. Pass a new path to save a copy.

```sh
npx orr upgrade race.orr.json current.orr.json
npx orr validate --warnings --summary current.orr.json
npx orr catalogue refresh catalogue.orr.json refreshed.orr.json
npx orr collection pack race-files archive.orr.zip --id league-finals
npx orr collection verify archive.orr.zip
npx orr racers merge racers.orr.json redirect.json merged.orr.json
npx orr racers split racers.orr.json split.json corrected.orr.json
npx orr redacted-copy corrected.orr.json public.racers.orr.json
npx orr redacted-copy race.orr.json public.orr.json --racers corrected.orr.json
```

The Node.js library is available without the viewer through `open-race-record/tools`.

| Function | Input and result |
|---|---|
| `upgrade(record)`, `validate(record)`, `inspect(record)` | An ORR document. These are the same functions as in [`open-race-record/data`](#records-and-extensions). |
| `refreshCatalogue(record, records, options)` | A catalogue and an iterable of `[entryId, {record, revision}]` pairs. It returns an updated catalogue and preserves matching audit decisions. Only supply a revision after verification. |
| `refreshCatalogueFile(path)` | A catalogue path. It loads local linked files and exact members of collection directories or ZIPs. It preserves existing snapshots for remote links. |
| `packCollection(input, {id, name})` | A directory, ZIP path, ZIP bytes or `Map` of relative paths to bytes. It returns a ZIP. Without a manifest, give the new collection an `id`. With a manifest, the original metadata and member bytes are preserved. |
| `verifyCollection(input)` | The same inputs as `packCollection`. It verifies local paths, hashes, member identities and any linked histories, and returns `{manifest, records, warnings}`. `records` is a `Map` keyed by member path. A partitioned meet or registry is assembled under `collection.orr.json`. |
| `mergeRacers(registry, decision)`, `splitRacers(registry, decision)` | A racers record and an explicit identity [decision](orr.md#merging-accounts-and-splitting-results). A merge requires `from`, `into` and `reason`. A split also needs `entries`. Both return a checked copy with the new decision appended. |
| `eventRaces(id, documents)` | Resolve an [event program](events.md) to normalized races in order. Pass the complete iterable of records, including the event itself, such as `records.values()` from `verifyCollection`. |
| `redactedCopy(record, {registry})` | An ORR document and an optional racers registry. It returns a checked copy after dropping private sources, their direct citations and private racer records. A supplied registry can withhold participants through exact racer references and entry links. |

Collection verification is local and self-contained. Verify a directory or ZIP directly.
Packing a bare directory accepts ORR JSON members. For a partitioned meet, partitioned
registry or history, use its dedicated writer to generate the manifest first. The
collection reader caps the member count at 4,096 and the input and expanded size at
64 MiB. Include nested collections as directories with their own `collection.orr.json`.
External or unlisted files fail verification.

Normally you publish the ordinary race file. Whoever publishes it is responsible for what they share.
ORR lets you mark a racer with `private: true` or a source with `visibility: "private"`.
In the rare case that a file includes private material, make a redacted copy. Unmarked personal details stay in the file.

Pass the original racers registry when making a redacted race copy. Private wins if references,
entry links or source citations disagree. The tool removes marked material, exact links to it and
dependent rows that cannot stand alone. Remaining finishers keep their places. It never guesses
from names or scans prose for personal details. Check notes, extensions and attachments yourself.
Keep registration files and correction trails separate. Repack collections from the checked files.

In printed standings (`cells` and `as_published`), the participant link and column
role take priority. A hidden racer's name, callsign and ID fields are hidden regardless
of spelling. A linked public racer keeps their own name, callsign, IDs and results,
even when they match a hidden racer. Points, places, totals, times and other recognized
result fields are never compared with identities. Use explicit roles where possible.
For legacy keys and untyped columns the tool recognizes common headings such as
`Name`, `Callsign`, `Local ID`, `Registry ID`, `Place`, `Time` and `Total`.

Remaining cells, including unlinked names and unknown columns, are checked for a
whole-cell match to a withheld name, callsign or nonnumeric ID. Comparison ignores
case, accents and equivalent Unicode spellings, trims whitespace and treats runs of
whitespace as one space. A numeric ID alone never triggers a text match. Names
inside longer text stay visible. Without a link a public namesake can be hidden too.
Review these cases and unfamiliar column headings before publishing.

A public team can share a name with a private racer. Its own name stays in the team
directory and in the designated team name column (the column with role `participant`).
Set `"x-private": true` on the team organization or team participant to hide the team's
own name and aliases, including in affiliation labels and printed cells. The local team ID
keeps references intact.

Use [`runConformance`](../conformance/README.md) from `open-race-record/conformance`
to check an application's ORR imports and standings against the packaged fixtures.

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
  orr: "0.11", kind: "season", calendar: {id: "cup", name: "Cup"},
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

## Changes and History

Use the [Changes reference](changes.md) for selectors, preconditions and
worked examples. Use the original wire objects when editing a compact record.
The usual `read` helper expands compact results.

```js
import { readFile } from "node:fs/promises";
import { createChanges, applyChanges, replayHistory } from "open-race-record/data";

const root = import.meta.resolve("open-race-record/package.json");
const load = async name => JSON.parse(await readFile(new URL("examples/" + name + ".orr.json", root), "utf8"));
const before = [await load("ridge-original")];
const after = [await load("ridge-result")];
const change = createChanges(before, after, {reason: "Checked against the timing sheet"});
const preview = applyChanges(before, change);
if (!preview.ok) throw Error(preview.conflicts[0].message);
const restored = applyChanges(preview.records, preview.inverse);
if (!restored.ok) throw Error(restored.conflicts[0].message);
const finalRecords = replayHistory(await load("ridge-trail"));
console.log(finalRecords.length);
```

These synchronous calls leave all inputs unchanged. Generation and replay
throw on invalid input. Application returns either `{ok:true,records,inverse}`
or `{ok:false,conflicts}`. Persist all records together only after success.
Check that the base is still current before saving in a concurrent application.

## Optional revision history

This compatibility API handles [ORR 0.4–0.10 revision bundles](legacy-history.md). Use
[ORR Changes and History](changes.md) for new correction trails.

The legacy history API stores the current document once and a separate list of reversible
changes. The software computes revision IDs. A race needs no revision fields of its own.

```js
import { readFile } from "node:fs/promises";
import { read, startHistory, appendRevision, writeHistory, readHistory, atRevision, undoRevision } from "open-race-record";

const root = import.meta.resolve("open-race-record/package.json");
const race = read(await readFile(new URL("examples/valley-open.orr.json", root)));
const original = await startHistory({...race, orr: "0.10"});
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
Use `await fingerprint(record)` for the canonical digest of a single JSON document and `canonical(record)` for the
exact text it is made from. `await fingerprintWithoutNames(race)` is the
[fingerprint that ignores who the participants are](orr.md#fingerprint-without-names), and `withoutNames(race)` shows
what it covers. All four are also in `open-race-record/fingerprint`, which loads nothing else.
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
  orr: "0.11",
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
