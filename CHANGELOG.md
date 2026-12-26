# Changelog

Open Race Record versions, newest first.

## Unreleased

- Use `redactedCopy()` or `orr redacted-copy` for files with private marks. The previous names have been removed. Private marks take precedence over conflicting links and citations. The record format is unchanged.

- **Format 0.15.** Published standings can preserve ordered columns and cells, including empty and repeated labels. Existing structured points and positions still travel with the table.

## 0.14.0

- **Format 0.14.** All additions are optional. Every 0.13 record is a valid 0.14 record, and `upgrade()` changes only
  `orr`. [Migration](spec/migration.md#from-013-to-014).
  - [Partial dates](spec/orr.md#partial-dates): a year or a month alone for the dates of events, sessions and rounds.
  - The status `dnq`, did not qualify. Season scoring can give it points or use its listed position.
  - [`gap` and `interval`](spec/orr.md#gap-and-interval): behind the leader and behind the racer ahead, in seconds or laps.
  - [`included`](spec/orr.md#is-the-penalty-in-the-time) says whether a published time includes a penalty.
  - [`inferred`](spec/orr.md#worked-out-not-stated) marks facts that were worked out and not stated.
- Schemas have [permanent addresses](spec/orr.md#schema-addresses), one set for each format version. Their `$id`
  changed to match. The old addresses keep working.
- New: `dateRange()` gives the first and last day a date could mean.
- New: a [combined schema](schema/orr.schema.json) for any ORR file, so that editors can
  [suggest fields and underline mistakes](README.md#write-files-by-hand). It is built from the schema for each kind.
- New warning ORR-123: an order with `published: false` replaces a published one. A consistent record has none.
- Every member of the hand-written schemas now has a `description`, so editors show help on hover. No rule changed.
- Fixed: compact finish boards saying 0.12 or 0.13 were refused.

## 0.13.0

- **Format 0.13.** [Start and finish times](spec/orr.md#start-and-finish-times): `end_time` on a session or heat, for
  sources that say only when a heat was completed, and `start_time` on a race's event. A `start_time` may be the
  announced start. Both are optional. Every 0.12 record is a valid 0.13 record, and `upgrade()` changes only `orr`.
  [Migration](spec/migration.md#from-012-to-013).

## 0.12.0

- **Format 0.12.** A race's event can say [what kind of event it was](spec/orr.md#what-kind-of-event-it-was):
  `activity` (race, practice, exhibition, test), `level` (local to world) and `championship` (none, round, final).
  All three are optional and are the publisher's own statement. `practice` and `exhibition` in `status` stay valid;
  ORR-122 warns when `activity` and such a status disagree. Every 0.11 record is a valid 0.12 record, and `upgrade()`
  changes only `orr`. [Migration](spec/migration.md#from-011-to-012).
- The [content fingerprint](spec/orr.md#canonical-content-fingerprints) has a full written rule and
  [test vectors](conformance/README.md#fingerprint-vectors). No fingerprint changes. `canonical()` returns the exact
  text that is hashed. `open-race-record/fingerprint` is a new entry point that loads nothing else. The rule is named
  `orr-whole-1`. `parseStrict()` reads a file and refuses what would let two different files share a fingerprint:
  a repeated member name, an integer beyond 9007199254740991 and half of a surrogate pair.
- New and optional: a [fingerprint without names](spec/orr.md#fingerprint-without-names),
  `fingerprintWithoutNames()`. It stays the same when a participant's name is corrected, hidden or added and
  changes when a result does. `withoutNames()` shows what it covers.
- [IDs that say nothing](spec/orr.md#ids-that-say-nothing): what `id`, `ref` and `ids` are each for, and advice not to
  make an ID from a name. `newId()` makes a random one and `idsFromNames()` lists IDs that spell a name. Neither is part
  of validation. The examples no longer use a ref made from a name.
- [Changes and History](spec/changes.md) identify an interpretation by its `id` when it has one, so an archive
  can hold several readings of one race. Existing groups that name the race still apply when one reading matches.
  ORR 0.11.0 answers `missing` to a group that names an interpretation by its own `id`.

## 0.11.0

The first npm release since 0.7.0. It also carries the 0.8, 0.9 and 0.10 changes below.
[Upgrade from 0.7](spec/migration.md#from-the-07-package-to-011).

- [Changes and History](spec/changes.md) support guarded edits across records,
  lap and result corrections, merges, splits and self-contained replay.
  A value JSON can't hold, such as `NaN`, is refused instead of becoming `null`.
  `orr changes create` accepts `--by`, `--at` and `--id`.
  Use the JavaScript API or the `orr changes` and `orr history` commands.
- Collection manifests have a [schema](schema/collection.schema.json). `validate()` and
  `orr validate` accept them and `orr collection verify` reports manifest problems as warnings.
- New warnings for unknown keys in an interpretation, registry ratings that break the rules for other
  rating tables, repeated JSON keys in a file and stints that leave the last laps uncovered.
  Nothing that validated before is refused. Extreme nesting is an error where it used to throw.
- Schemas compile on first use. Importing the library is quick and the first validation does the work.
- A stricter [consistent level](conformance/README.md#two-levels) refuses records whose own facts contradict each other,
  such as an impossible date or a total time shorter than its laps. Use `validate(record, {level: "consistent"})` or
  `orr validate --consistent`. Ordinary validation reports them as warnings.
  Software that shows every warning from `inspect()` will show the new ones too. Filter by code to choose which appear.
- [`open-race-record/data/precompiled`](spec/javascript.md#pages-and-workers-without-generated-code) validates where
  generated code is forbidden, such as a page with a strict content security policy.
- [`auditRecords()`](spec/portable-archives.md#check-records-in-a-store) checks the links in an archive of any size without a package.
- `diagnose()` returns validation problems as [codes, paths and rules](spec/javascript.md#show-problems-in-an-editor) for
  editors and translations. `upgrade(record, {to: "0.9"})` stops at a chosen version. The browser code no longer needs `node:util`.
- An [interpretation](spec/orr.md#interpretation-files) can carry an `id`. A collection can list one without it under its race ID.
- A first [normative text](spec/core.md) for exchanging race records.
- The [conformance suite](conformance/README.md) covers every validation code.
- Breaking change for correction trails. New histories contain originals
  and ordered changes. The [legacy tools](spec/legacy-history.md) still
  handle revision bundles through 0.10 and refuse a 0.11 record. See [migration](spec/migration.md).
- The data entry point stays independent of the viewer. Existing embeds
  continue to work during [viewer extraction](docs/viewer-extraction.md).
  The [viewer](viewer/README.md) isolates right-to-left names, names tables for screen readers,
  keeps rows short on phones, says when a race has no results, prints whole tables and keeps
  a reader's search and focus when the record updates. Sorting is announced, and
  `rowHeaders: true` marks each racer's name as the header of its row. Files that are not result pages show a short message.
- [Scope review](docs/scope-review.md) and [text patch proposal](docs/patch-proposal.md).
- Viewer: stint lap numbers are now escaped when displayed, as other values already were. This concerns
  displaying records that have not been validated. Records that pass validation were never affected.
  Values of an unexpected type are displayed as text, and long measure labels are shortened quickly.
  Updating from 0.7.0 or earlier is recommended.
- TypeScript declarations cover the viewer, components and file entry points.

## 0.10.0

Never published to npm.

- Keep [calculated results](spec/portable-archives.md) alongside the official
  record. Audit saved inputs against current and historical revisions, verify
  offline links and include explicitly selected evidence files.
- Record [organizer roles, attributed designations, represented countries and
  location references](spec/sporting-context.md) when known.
- [Events](spec/events.md) group independently recorded races and nested events
  across multiple dates. An empty event can announce a program before racing.
  Existing files and their identities stay intact.
- Verify member references, cycles and duplicate paths in collections. Follow
  the program in the offline viewer, call `eventRaces()` or run `orr event races`.
- Read versions numerically through 0.10. See the [migration guide](spec/migration.md)
  before exchanging a mixed-version package.

- [Pacific FPV Cup](https://robertgentel.github.io/open-race-record/demo/) opens the
  gallery and example viewer. Follow either class from its finish order to
  individual heats or download the interactive race as a single HTML file.
  [Presenting a race](spec/presentation.md) explains which orders can share a
  table and how the demo handles corrections and incomplete timing.

## 0.9.0

Never published to npm.

- The [viewer](viewer/README.md#reading-a-race) shows reported field sizes, links
  evidence and highlights the affected records in warnings. Unnamed places
  stay in the result order and have no profile link or leaderboard row.
- [Cite a published field total](spec/orr.md#reported-field-size) as starters or
  entrants. Preserve [published places without names](spec/orr.md#unnamed-places)
  when the source shows a position.
- Review warnings for [empty sessions with no class](spec/orr.md#sessions) and
  [classification revisions that change course](spec/orr.md#classifications).
  Duplicate event IDs use class names when available and local class IDs otherwise.
- [Upgrade through ORR 0.9](spec/migration.md), including 0.2 and 0.3 races and
  seasons. Preserve exact issued rule editions.
- Use `orr results INPUT CLASSIFICATION` or `resultRows()` for ordered
  results with distinct place keys and no invented identities.
- [Review open questions for 1.0](docs/proposals-1.0.md).

## 0.8.0

Never published to npm.

- Record [event IDs by timing and organizer system](spec/orr.md#external-event-ids).
  Catalogue snapshots keep them for offline duplicate checks.
- Record the [known size of an incomplete field](spec/orr.md#participants) with
  participant evidence. Missing racers stay absent.
- Keep a [classification excluded from comparison](spec/orr.md#classifications)
  with its reason, attribution and published order.
- Share [preferred racer names and callsigns, dated country history, privacy
  flags and racer-stated title forms](spec/orr.md#racers-files).
- Link an [archived copy and capture time](spec/orr.md#source-citations) from
  the source citation.
- Carry [practice, exhibition, cancellation and postponement status](spec/orr.md#dates-and-status)
  with dates and recorded evidence as applicable.
- [Warn about possible duplicate races, copied tables and activities with
  participants but no results](spec/orr.md#checks-beyond-the-schema).
- Store [IANA event time zones](spec/orr.md#dates-and-status) alongside local
  calendar dates and timestamp offsets.
- Label [source visibility and licence](spec/orr.md#source-citations) and omit
  private sources from public views.
- Use [the reference command and library](spec/javascript.md) to upgrade,
  validate, refresh catalogues, verify collections, edit racer links and
  prepare redacted copies.
- Run the [conformance fixtures](conformance/) to check portable behavior and
  expected standings.
- Set out [the ORR 1.0 roadmap](spec/roadmap-1.0.md) for a frozen core,
  declared extensions and long-term compatibility.
- Added a [guide to viewing spreadsheet results](viewer/README.md#working-with-your-own-results) and removed the duplicate footer on the documentation homepage.

## 0.7.0

- Use `"orr": "0.7"` for new records. To update an existing race, [migrate a copy](spec/migration.md)
  and validate it before saving a revision. The original record and its history stay intact.

- [Split a racer registry](spec/orr.md#partitioned-racer-registries) into files by
  ID or in stable groups. [Look up one racer](spec/javascript.md#read-one-racer),
  verify the full registry or open its ZIP in the viewer.

- Store [one file per heat](spec/meet.md#one-file-per-heat) in a meet directory or ZIP.
  Read a single heat by session and heat ID, or assemble the complete race.

- Embed [Web Components](viewer/README.md#web-components) for race views, leaderboards,
  profiles and charts. Render them as static HTML or set a record in the browser.
  Try the [viewer gallery](viewer/components.html) and [customize the theme](viewer/README.md#customize-the-design).

- Share [standalone leaderboards](spec/leaderboards.md) or use the same entries
  on a season and its series. Track round scores, drops, adjustments and movement.
  The viewer supports search, column sorting, historical snapshots and racer summaries.

- Share a [standalone racer or team profile](spec/profiles.md) with recorded results,
  ratings and awards grouped by competition context. Open it in the viewer or embed it on a site.

- [Embed an overview, class, division, heat or individual result](viewer/README.md#choose-a-race-view).
  Use `renderTable` for custom columns and profile links. The standalone viewer
  handles race navigation. Embedded views leave the page URL alone.

- Use [divisions](spec/orr.md#divisions) for groups within a class. Racers can enter
  different divisions in different classes. Keep shared heats, separate finals,
  overall results and division titles in one record.

- Read [Top Qualifier (TQ)](spec/orr.md#top-qualifier-tq) and official qualifying positions
  by class and contest, including partial tables and shared first places.

- Double elimination uses **Winners bracket** and **Elimination bracket** by default.
  [Custom labels](spec/orr.md#brackets) let organizers use their own terms.

- Record the seed order and [draw settings](spec/formats.md#record-a-draw) for elimination, mains, last chance,
  multi-stage, round-robin, seeded heats, relay and team endurance sessions.

- Start a session from a [standard or club format](spec/formats.md). Each race keeps its own copy of the settings.
- Describe repeated finals with [explicit stopping rules and tie-breaks](spec/competition.md#repeated-heats-v1).
  The viewer shows the rule and any recorded opening decision alongside the heats.

- Use organizer-defined classes for all races. Remove the `sim` fields and the `virtual` course
  environment from current records. [Upgrading an older race](spec/migration.md) preserves those
  details in an extension.
- Show the class name in the race header when the organizer names a single class.
- Open a multi-class race on every class and division's final standings. Link directly to
  a class, a division or a heat. A single class shows its full race on one page.
- Search one public racer directory by name, class or division. Show matching qualifying,
  speed and starting positions in the final results and show scoped decisions with the
  applicable result or heat.

## 0.6.0

- Record one finish board without managing local IDs. Read it through the same API as a full race.
- Pair qualifying, speed and finish orders using a contest key within an event and class.
- Keep correction chains within a single contest. Protect reassigned entries during undo.
- Verify historical rules and race dependencies in season archives. Record missing races with reasons.
- Preserve collection IDs, attribution and licence when copying season archives. Recompute the file list and checksums.
- Select revisions from compact and full season inputs using the same event IDs.
- Keep partial results on compact boards and check numbered laps across timing gaps.
- Load one session at a time from a [meet directory](spec/meet.md) and share the entire meet in a ZIP.
- Import the data API separately through `open-race-record/data`.
- [Race catalogues](spec/catalogue.md) can list missing races alongside local files,
  archive members and links. Snapshots can identify the record and audit version.
- Record evidence coverage for a race, session, heat, individual heat entry, classification or standings
  table. The viewer shows partial results alongside the available places.
- Keep racer identities, merges and scoped splits in a separate, versioned registry.
- Open a populated race from the README and reach the repository from the docs navigation.

## 0.5.0

- Write new files with `"orr": "0.5"`. Read and preserve 0.4 files. The optional JavaScript
  `upgrade` helper creates a separate 0.5 record. See [migration](spec/migration.md).
- Identify a recurring calendar with `calendar`. Record a league and its operators separately.
  Overlapping series share rounds and can keep independent rules, standings, ratings and titles.
- Record attributed rulings with explicit scope. Keep original observations and published
  results alongside alternative interpretations and reversible revision histories.
- Reference rule editions by ID, version and fingerprint. Include the exact editions in season ZIPs.
  The 31 documented profiles include worked tests. Scoring runs in the consuming application.
- Switch between a rendered preview and formatted JSON in the demo and standalone viewer.
  Use two-space indentation in examples, documentation and the JSON files inside new archives.
- Use JavaScript for the validator, file writer, measure lookup and repository checks.
  The `orr-validate` command ships with the package. `inspect` reports warnings.
  Invalid dates and broken local references now fail validation.
- Add guides, checks for cross-references and a clean package installation test.

## 0.4.2

- Prepare the first npm package with the viewer, schemas, JSON helpers, extension declarations
  and checked season ZIPs. Files still use `"orr": "0.4"`.

- Race events and participants now require only their IDs. The validator warns about unnamed participants
  (ORR-013), and the viewer labels them by ID. Omit missing names and callsigns when converting results.

## 0.4.1 (draft)

Fixes before anyone builds on 0.4. Files still say `"orr": "0.4"`.

- Registration moves out of the race file into a new private `entries` file: status, paid (yes or no), check-in,
  checks and contact. A race file never holds them, so publishing it cannot leak them. Entry terms (fees,
  requirements) stay public, on the event.
- The measure list is now one data file, `schema/measures.json`, read by every tool: names, meanings, the words a
  page shows and the aliases. The viewer had drifted (`laps_and_time` for `laps_then_time`); a test now keeps it
  exact.
- Every check the validator makes beyond the schema has a code (`ORR-001` ...), listed in the spec, so other
  validators can match it.
- One package, `open-race-record`: the schemas, the measure list and the viewer.

## 0.4 (draft)

The first public draft.

- Kinds of file: `race`, `season`, `racers`, `interpretation` and `collection`.
- JSON Schema for race and season files, including `url`, `transponder` and `passes`.
- Teams as entries (`type: "team"` with `members`), and relay legs and driver or tyre stints in one list, `stints`.
- Pit stops, and race control: safety car, virtual safety car, full-course yellow, red flag, false start, restart, rerun,
  shortened and abandoned races.
- Knockout qualifying (`format.cut`), qualifying and starting-grid orders, and grid penalties.
- Stages added up, head to head with reaction times and dial-ins, elimination and points races, and handicaps with
  corrected time.
- Sim racing: `sim` on the event, course and session; `virtual` courses.
- Entering and registration: entry fees, requirements and contact on the event or class, and each racer's
  registration, check-in, payment and checks.
- Ratings: what a named rating system said about the racers, with as many dimensions as it has, before or after a
  race, over a season, or as a racer's history. ORR records ratings; it never computes them.
- Sessions can be grouped (`group`), for example Q1 to Q3 as Qualifying.
- The viewer draws all of these, and a demo page shows five example races.
- Not done yet: JSON Schema and validator support for `racers`, `interpretation` and `collection` files.
