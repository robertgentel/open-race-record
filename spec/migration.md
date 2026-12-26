# Moving to ORR 0.14

[Format reference](orr.md) · [League example](seasons.md) · [Changelog](../CHANGELOG.md)

Use **`"orr": "0.14"`** for new files. The ordinary reader accepts sporting
records from 0.4 through 0.14 and preserves their version. Keep an existing
file's marker until you deliberately migrate its syntax. Use `upgrade()` for a
validated 0.14 copy. Issued rules keep their original version and exact edition.
See [when each field first appeared](#when-each-field-first-appeared).

## From 0.13 to 0.14

ORR 0.14 adds these, all optional:

- [Partial dates](orr.md#partial-dates): a year or a month alone for the dates of events, sessions and rounds.
- The status `dnq`, did not qualify, also in season scoring.
- [`gap` and `interval`](orr.md#gap-and-interval) on a result row: behind the leader and behind the racer ahead.
- [`included`](orr.md#is-the-penalty-in-the-time) on a penalty with `time_s`.
- [`inferred`](orr.md#worked-out-not-stated) for facts the publisher worked out.

Every 0.13 record is a valid 0.14 record once its `orr` says so.

- For a full race, `upgrade()` changes only `orr`.
- A record that uses anything above MUST say `"orr": "0.14"`. A 0.13 reader refuses it.
- Changes and History documents may say 0.11 through 0.14. Their format has not changed.
- Adding any of these changes the record's [fingerprints](orr.md#canonical-content-fingerprints).
- Schemas now have [permanent addresses](orr.md#schema-addresses). Update a tool that names a schema by its `$id`.
- Compact finish boards saying 0.12 or 0.13 were wrongly refused by the reference reader. It accepts them now.

## From 0.12 to 0.13

ORR 0.13 adds [start and finish times](orr.md#start-and-finish-times): an optional `start_time` on a race's `event` and an
optional `end_time` on a session or heat. A `start_time` may be the announced start. Nothing else changes, and every 0.12
record is a valid 0.13 record once its `orr` says so.

- For a full race, `upgrade()` changes only `orr`.
- Either new member requires ORR 0.13 or later. A 0.12 reader refuses it.
- Adding a time changes the record's [fingerprints](orr.md#canonical-content-fingerprints).

## From 0.11 to 0.12

ORR 0.12 adds three optional members to a race's `event`: [`activity`, `level` and `championship`](orr.md#what-kind-of-event-it-was).
Nothing else changes, and every 0.11 record is a valid 0.12 record once its `orr` says so.

- For a full race, `upgrade()` changes only `orr`. It does not move a `practice` or `exhibition` `status` into `activity`,
  because only the publisher can say that is what was meant. Both spellings stay valid.
- Any of these members requires ORR 0.12 or later. A 0.11 reader refuses it, as it refuses any
  member it does not know.
- Adding a member changes the record's [fingerprints](orr.md#canonical-content-fingerprints). Fill them in before
  publishing a fingerprint, or accept that the record has a new one.

## From the 0.7 package to 0.11

The npm package went from 0.7.0 straight to 0.11.0. Every function exported by
0.7.0 is still exported, and files written for 0.7 keep their version and
validate as before. Check three things in an application that pins 0.7.

- `upgrade()` targets 0.14 by default. A 0.7 reader rejects that marker, so
  update every reader before saving or publishing an upgraded record.
- `startHistory()`, `appendRevision()` and the rest of the [legacy history API](legacy-history.md)
  accept records marked 0.4 through 0.10. They refuse 0.11 and later. Keep the
  original version on a record with an old history, or start a new trail with
  [Changes and History](changes.md).
- `validate()` accepts `event`, `changes` and `history` documents. Code that
  switches on `kind` needs a default branch.

New exports are `eventRaces`, `resultRows`, `inspectRaces`, `catalogueSnapshot`,
`refreshCatalogue`, `createChanges`, `applyChanges` and `replayHistory`, with the
additional entry points `open-race-record/tools` and `open-race-record/conformance`.

## Moving correction trails to 0.11

1. Keep existing sporting records, IDs, checksums and issued rules unchanged.
   Add support for the two [optional JSON kinds](changes.md) before writing
   them. Applications that only exchange results need no conversion.
2. Keep old ZIPs intact. Use the [legacy reader](legacy-history.md) to verify
   the ZIP and retrieve its first record and each successive record with
   `atRevision`. Preserve the old bundle when its exact hashes matter.
3. For each consecutive pair call `createChanges([previous], [next], metadata)`
   with the recorded reason, author, time and any portable evidence. Keep
   identical snapshots or absent provenance for separate review. Never
   invent attribution. Append each patch to `changes`, starting with the
   first record in `originals`. Check `replayHistory` against every known
   result. Only then switch readers. No change to the old chain is needed.
4. Use `applyChanges` for new edits. Write the actual resulting records and
   optionally record the attributed change. The old head, parents and inverse
   log have no fields in the new format. Store repository state separately.
   Recheck permissions before sharing a file containing earlier values.

## Grouping existing races

No conversion is required for a working 0.9 collection. Update readers before
sending an event. Add an [event file](events.md) referencing the exact race
IDs, use `"0.14"` for the enclosing collection, and add the new file's
path, kind, ID and SHA-256 to its manifest. A new outer collection can also
include the old collection as an intact nested directory. Recompute hashes
of changed manifests in any containing package. Verify the resulting collection.
The race files, their histories, ratings, catalogue fingerprints and prior
editions can stay byte-for-byte intact. A compact finish without an explicit
ID needs a stable ID before membership. Never infer a group from a shared date.

Treat versions as strings and compare the numeric components separately.
Decimal and alphabetical ordering both misread `"0.10"`.

## Keep an archive usable during rollout

Follow the [draft release checklist](roadmap-1.0.md#before-each-draft-release).
Upgrade readers first, including bundled validators, viewers, collection
importers and tools that negotiate a format version. Test the exact same candidate
with a legacy finish, a mixed archive and a new calculation. Keep the existing
writer format for readers that have yet to upgrade. Then switch new writes
and exports, update examples and verify each shipped distribution.

Add [sporting context](sporting-context.md) only where a source supports it.
Keep names and labels as printed. Never infer organizer roles or eligibility
from a site owner, country or filename. Existing ratings need no invented
calculation metadata. Write a new [calculated leaderboard](portable-archives.md)
for the next run. Copy verified historical members unchanged. Recompute
snapshots for deliberately upgraded documents. Retain the old versions for
existing pins. Check results, points, rating histories and public projections
against the pre-migration outputs before replacing a working copy.

## From supported records to 0.14

```js
import {read, upgrade, write} from "open-race-record/data";

const original = read(archivedText);
const converted = upgrade(original);
const newText = write(converted);
```

[The reference command](javascript.md) can write the same conversion to a new file.
For an older reader, pass a target such as `{to: "0.9"}` to `upgrade`. Choose 0.7
through 0.14, at least as recent as the input.
Upgrade preserves the available evidence and existing results. Use the new fields
as the sources provide the facts:

- Put timing and organizer IDs in [`event.ids`](orr.md#external-event-ids). Review
  duplicate warnings before linking records. Refresh a 0.9 catalogue to add these
  IDs to its snapshots.
- Cite a published count with [`field_size_evidence`](orr.md#reported-field-size).
  Record whether the count covers starters or entrants. Existing
  `evidence.participants` assessments continue to work on their own, and
  `upgrade` preserves them without inferring a basis. If a 0.8 count contradicts
  the known results, the original remains readable. Resolve ORR-097 against
  the source before upgrading. The CLI refuses to invent a larger count.
- For a published place with no published identity, add an
  [unnamed local participant](orr.md#unnamed-places) and reference it from the
  corresponding classification row. A published field total alone supplies no
  places.
- Preserve a held [classification](orr.md#classifications) with
  `comparable: false` and a `reason`. Copy the published order and marks as issued.
- Use the [racer registry](orr.md#racers-files) for preferred names and callsigns,
  dated countries, `private` and a racer's own stated `title_form`.
- Add the [source citation](orr.md#source-citations) fields `archive` and
  `archived_at` when known. Record `visibility` and `licence` where the source
  establishes them. Use `redacted-copy` only if you need to remove marked material.
- Add [the activity's status and timezone](orr.md#dates-and-status) when they
  are known. Keep local dates and supply an explicit offset on timestamps. A
  postponement can carry `postponed_to` when the replacement date is known.
- Review [the archive warnings](orr.md#checks-beyond-the-schema) for possible
  duplicates, copied tables and activities lacking results. These warnings
  preserve the records and leave any link or correction to the maintainer.

New information can change the record's fingerprint. Keep original hashes for
the original files and refresh any snapshots or manifests for the new files.

## Import a 0.2 or 0.3 archive

Use `upgrade` directly on a parsed full race or season. The ordinary reader
and validator still require 0.4 or later. Keep the original bytes with their
original checksum and save the converted copy separately.

```js
import {upgrade, write} from "open-race-record/data";

const original = JSON.parse(archivedText);
const converted = upgrade(original);
const newText = write(converted);
```

For these two drafts, the result is a validated 0.14 record. An ordered
`tiers` list becomes `division_order` and joins the class's `divisions`.
An existing age or category label gains no priority. The same session and
elimination bracket changes described below apply. A season's `series`
object becomes its `calendar`. The printed series name on a race stays intact.

An empty participant callsign is preserved as `"x-orr-legacy": {"callsign": ""}`
on that participant. A numbered suffix avoids overwriting an existing key.
The participant keeps the same local ID. No name is inferred.

Check the source if conversion throws. An unresolved reference or a
conflicting division order needs a decision. The converter leaves published
cells, orders, marks, and ties in place and never runs a scoring policy.

## From 0.6 to 0.7

The 0.7 vocabulary replaced deprecated fields in new records. The current
`upgrade(doc)` applies those mappings on the way to 0.14. Keep referenced rules,
embedded source documents and their exact editions intact.

For races and seasons, `upgrade` merges class `tiers` into `divisions` and keeps their
order in `division_order`. A session's `tier` becomes its `division`. A classification
that names the session inherits that division if it lacks one.
For races, `upgrade` maps `losers` bracket sides to `elimination`, and `drop-to-losers` and `fastest-loser`
advancement reasons to `to-elimination-bracket` and `time-qualifier`. It moves `sim`
settings and `environment: "virtual"` into `x-orr-legacy-setup` on the same object
(using a numeric suffix if needed). Review the result before saving it as a new record.
The conversion does not recalculate results or issue rulings.

## Historical: from 0.5 to 0.6

- To distinguish contests in the same class,
  set the 0.6 marker and give related orders a shared [field](orr.md#classifications).
  Leave unknown relationships unassigned.
- A [compact finish board](meet.md#one-finish-board) works for a single result.
  Keep the full race when it contains timing data, local IDs or other classifications.
- For a [season archive](javascript.md#season-zips), include each race or identify the gap
  in `missingRaces`. Include editions referenced by earlier revisions too.
- Check each replacement link. An alternative reading belongs in an
  [interpretation](orr.md#interpretation-files). It leaves the issued result intact.

## Keep existing records readable

The JavaScript `read` and `write` functions preserve the version, keys and values of
full records. Reading a [finish board](meet.md#the-full-race) expands it.
Whitespace can change when saving. The validator checks an equivalent in-memory
view of legacy fields. The full-record schemas cover that view of earlier files and
current 0.14 files. Compact finishes are supported from 0.6 onward.
Check legacy files through a reader that understands their format version.

```js
import { readFile, writeFile } from "node:fs/promises";
import { read, upgrade, write } from "open-race-record";

const original = read(await readFile("winter-04.season.orr.json"));
const next = upgrade(original);
await writeFile("winter-014.season.orr.json", write(next));
```

## When each field first appeared

The table lists fields, values and document kinds with a version rule in the reader.
The first version is the earliest marker the reader accepts for that use.
For renamed fields it is the version where the new spelling takes over.
Drafts 0.2 and 0.3 are for import only. `[]` means each item in a list.
The last column shows what happens on upgrade. Keep issued rules and rebuild collections
as described below.

<!-- versions:begin -->
| Field | First version | Older spelling | Converts to |
|---|---|---|---|
| Draft participant callsign (upgrade only) | 0.2 | `callsign: ""` | `x-orr-legacy.callsign` |
| Document `rules` | 0.4 | — | Keep the issued edition |
| Document `race` | 0.4 | — | Same kind |
| Document `interpretation` | 0.4 | — | Same kind |
| Document `season` | 0.4 | — | Same kind |
| Document `entries` | 0.4 | — | Same kind |
| Document `collection` | 0.4 | — | Rebuild the manifest |
| Document `catalogue` | 0.5 | — | Same kind |
| Document `racers` | 0.5 | — | Same kind |
| `season.calendar` | 0.5 | `series` | `calendar` |
| `season.series` | 0.5 | `x-orr-series` | `series` |
| `season.league` | 0.5 | `x-orr-league` | `league` |
| `season.stages` | 0.5 | `x-orr-stages` | `stages` |
| `season.rule_ref` | 0.5 | `x-orr-rule` | `rule_ref` |
| `season.series[].rule_ref` | 0.5 | `x-orr-rule` | `rule_ref` |
| `season.rounds[].results` | 0.5 | `x-ore-results` | `results` |
| `season.stages[].rule_ref` | 0.5 | `x-orr-rule` | `rule_ref` |
| `season.scoring.points.field_points` | 0.5 | `x-ore-field-points` | `field_points` |
| `season.scoring.points.use_position` | 0.5 | `x-ore-use-position` | `use_position` |
| `season.scoring.counting.drop_fraction` | 0.5 | `x-ore-drop-fraction` | `drop_fraction` |
| `season.series[].scoring.points.field_points` | 0.5 | `x-ore-field-points` | `field_points` |
| `season.series[].scoring.points.use_position` | 0.5 | `x-ore-use-position` | `use_position` |
| `season.series[].scoring.counting.drop_fraction` | 0.5 | `x-ore-drop-fraction` | `drop_fraction` |
| `race.stages` | 0.5 | `x-orr-stages` | `stages` |
| `race.stages[].rule_ref` | 0.5 | `x-orr-rule` | `rule_ref` |
| `race.sessions[].rule_ref` | 0.5 | `x-orr-rule` | `rule_ref` |
| `race.sessions[].heats[].entries[].attempt` | 0.5 | `x-orr-attempt` | `attempt` |
| `interpretation.orders[].rule_ref` | 0.5 | `x-orr-rule` | `rule_ref` |
| `race.rulings` | 0.5 | — | Unchanged |
| `season.rulings` | 0.5 | — | Unchanged |
| Document `leaderboard` | 0.6 | — | Same kind |
| Document `profile` | 0.6 | — | Same kind |
| Compact race `results` | 0.6 | — | Participants and finish entries |
| `race.classifications[].field` | 0.6 | — | Unchanged |
| `interpretation.orders[].field` | 0.6 | — | Unchanged |
| `collection.layout` for `meet` or `registry` | 0.6 | — | Unchanged |
| `collection.missing_races` | 0.6 | — | Unchanged |
| Race or season class | 0.7 | `tiers` | `divisions` and `division_order` |
| Race session | 0.7 | `tier` | `division` |
| Heat `side` | 0.7 | `losers` | `elimination` |
| Advancement `reason` | 0.7 | `drop-to-losers` | `to-elimination-bracket` |
| Advancement `reason` | 0.7 | `fastest-loser` | `time-qualifier` |
| Event, course or session | 0.7 | `sim` | `x-orr-legacy-setup.sim` |
| Course | 0.7 | `environment: "virtual"` | `x-orr-legacy-setup.environment` |
| `race.field_size` | 0.8 | — | Unchanged |
| `race.event.ids`, `race.event.timezone`, `race.event.status`, `race.event.postponed_to` | 0.8 | — | Unchanged |
| `race.event.sources[].archive`, `race.event.sources[].archived_at`, `race.event.sources[].visibility`, `race.event.sources[].licence` | 0.8 | — | Unchanged |
| `race.sessions[].postponed_to` | 0.8 | — | Unchanged |
| `race.classifications[].comparable`, `race.classifications[].reason`, `race.classifications[].by`, `race.classifications[].date` | 0.8 | — | Unchanged |
| `race.ratings[].source.archive`, `race.ratings[].source.archived_at`, `race.ratings[].source.visibility`, `race.ratings[].source.licence` | 0.8 | — | Unchanged |
| `season.sources[].archive`, `season.sources[].archived_at`, `season.sources[].visibility`, `season.sources[].licence` | 0.8 | — | Unchanged |
| `season.ratings[].source.archive`, `season.ratings[].source.archived_at`, `season.ratings[].source.visibility`, `season.ratings[].source.licence` | 0.8 | — | Unchanged |
| `season.series[].ratings[].source.archive`, `season.series[].ratings[].source.archived_at`, `season.series[].ratings[].source.visibility`, `season.series[].ratings[].source.licence` | 0.8 | — | Unchanged |
| `interpretation.sources[].archive`, `interpretation.sources[].archived_at`, `interpretation.sources[].visibility`, `interpretation.sources[].licence` | 0.8 | — | Unchanged |
| `interpretation.orders[].sources[].archive`, `interpretation.orders[].sources[].archived_at`, `interpretation.orders[].sources[].visibility`, `interpretation.orders[].sources[].licence` | 0.8 | — | Unchanged |
| `leaderboard.classifications[].comparable`, `leaderboard.classifications[].reason`, `leaderboard.classifications[].by`, `leaderboard.classifications[].date` | 0.8 | — | Unchanged |
| `leaderboard.ratings[].source.archive`, `leaderboard.ratings[].source.archived_at`, `leaderboard.ratings[].source.visibility`, `leaderboard.ratings[].source.licence` | 0.8 | — | Unchanged |
| `racers.racers[].name`, `racers.racers[].callsign`, `racers.racers[].private`, `racers.racers[].title_form`, `racers.racers[].title_form_source` | 0.8 | — | Unchanged |
| `racers.ratings[].source.archive`, `racers.ratings[].source.archived_at`, `racers.ratings[].source.visibility`, `racers.ratings[].source.licence` | 0.8 | — | Unchanged |
| `catalogue.races[].snapshot.ids` | 0.8 | — | Unchanged |
| `race.sessions[].status` = `practice` | 0.8 | — | Unchanged |
| `race.sessions[].status` = `exhibition` | 0.8 | — | Unchanged |
| `race.sessions[].status` = `postponed` | 0.8 | — | Unchanged |
| `race.field_size_evidence` | 0.9 | — | Unchanged |
| `race.participants[].unnamed` | 0.9 | — | Unchanged |
| `catalogue.races[].snapshot.classes` | 0.9 | — | Unchanged |
| Document `event` | 0.10 | — | Same kind |
| `collection.files[].kind` = `evidence` | 0.10 | — | Unchanged |
| `race.event.organizers`, `race.event.designations`, `race.event.venue_ref`, `race.event.track_ref`, `race.event.layout_ref` | 0.10 | — | Unchanged |
| `race.courses[].venue_ref`, `race.courses[].track_ref`, `race.courses[].layout_ref` | 0.10 | — | Unchanged |
| `race.participants[].representing_country` | 0.10 | — | Unchanged |
| `season.participants[].representing_country` | 0.10 | — | Unchanged |
| `leaderboard.participants[].representing_country` | 0.10 | — | Unchanged |
| `leaderboard.calculation` with `id` | 0.10 | — | Unchanged |
| Document `changes` | 0.11 | — | Same kind |
| Document `history` | 0.11 | — | Same kind |
| `race.event.activity`, `race.event.level`, `race.event.championship` | 0.12 | — | Unchanged |
| `race.event.start_time` | 0.13 | — | Unchanged |
| `race.sessions[].end_time` | 0.13 | — | Unchanged |
| `race.sessions[].heats[].end_time` | 0.13 | — | Unchanged |
| `race.event.date`, `race.event.date_end` (year or month) | 0.14 | — | Unchanged |
| `race.sessions[].date` (year or month) | 0.14 | — | Unchanged |
| `event.date`, `event.date_end` (year or month) | 0.14 | — | Unchanged |
| `catalogue.races[].date` (year or month) | 0.14 | — | Unchanged |
| `catalogue.races[].snapshot.date` (year or month) | 0.14 | — | Unchanged |
| `season.season.start`, `season.season.end` (year or month) | 0.14 | — | Unchanged |
| `season.rounds[].date` (year or month) | 0.14 | — | Unchanged |
| `leaderboard.rounds[].date` (year or month) | 0.14 | — | Unchanged |
| `race.sessions[].heats[].entries[].status` = `dnq` | 0.14 | — | Unchanged |
| `race.sessions[].standings[].status` = `dnq` | 0.14 | — | Unchanged |
| `race.classifications[].entries[].status` = `dnq` | 0.14 | — | Unchanged |
| `leaderboard.classifications[].entries[].status` = `dnq` | 0.14 | — | Unchanged |
| `leaderboard.standings[].entries[].status` = `dnq` | 0.14 | — | Unchanged |
| `season.standings[].entries[].status` = `dnq` | 0.14 | — | Unchanged |
| `season.series[].standings[].entries[].status` = `dnq` | 0.14 | — | Unchanged |
| `profile.results[].status` = `dnq` | 0.14 | — | Unchanged |
| `profile.contexts[].results[].status` = `dnq` | 0.14 | — | Unchanged |
| `race.sessions[].heats[].entries[].gap`, `race.sessions[].heats[].entries[].interval`, `race.sessions[].heats[].entries[].inferred` | 0.14 | — | Unchanged |
| `race.sessions[].heats[].entries[].penalties[].included` | 0.14 | — | Unchanged |
| `race.sessions[].standings[].gap`, `race.sessions[].standings[].interval`, `race.sessions[].standings[].inferred` | 0.14 | — | Unchanged |
| `race.sessions[].standings[].penalties[].included` | 0.14 | — | Unchanged |
| `race.classifications[].entries[].gap`, `race.classifications[].entries[].interval`, `race.classifications[].entries[].inferred` | 0.14 | — | Unchanged |
| `race.classifications[].entries[].penalties[].included` | 0.14 | — | Unchanged |
| `leaderboard.classifications[].entries[].gap`, `leaderboard.classifications[].entries[].interval`, `leaderboard.classifications[].entries[].inferred` | 0.14 | — | Unchanged |
| `leaderboard.classifications[].entries[].penalties[].included` | 0.14 | — | Unchanged |
| `season.scoring.points.dnq` | 0.14 | — | Unchanged |
| `season.scoring.points.use_position` includes `dnq` | 0.14 | — | Unchanged |
| `season.series[].scoring.points.dnq` | 0.14 | — | Unchanged |
| `season.series[].scoring.points.use_position` includes `dnq` | 0.14 | — | Unchanged |
| `race.event.inferred` | 0.14 | — | Unchanged |
| `event.inferred` | 0.14 | — | Unchanged |
| Compact race `date` (year or month) | 0.14 | — | Unchanged |
| `results[].status` = `dnq` on a board | 0.14 | — | Unchanged |
| `results[].gap` on a board | 0.14 | — | Unchanged |
| `results[].interval` on a board | 0.14 | — | Unchanged |
| `season.standings[].columns` | 0.15 | — | Unchanged |
| `season.standings[].entries[].cells` | 0.15 | — | Unchanged |
| `season.series[].standings[].columns` | 0.15 | — | Unchanged |
| `season.series[].standings[].entries[].cells` | 0.15 | — | Unchanged |
| `leaderboard.standings[].columns` | 0.15 | — | Unchanged |
| `leaderboard.standings[].entries[].cells` | 0.15 | — | Unchanged |
<!-- versions:end -->

Rename the calendar object before moving the series list. Use only one spelling at each
location. The reader rejects mixed spellings. A race's `event.series` remains a printed label.
Unknown extensions retain their own keys and values. See the [field map](../schema/legacy-fields.json).

## Preserve history and exact editions

- The season archive key remains the same string. Its components are now `calendar.id` and
  `season.id`. The manifest uses the newest record version in the bundle,
  with a minimum of 0.6 when it declares a missing race. Mixed records retain their individual markers.
- Follow [the correction trail migration](#moving-correction-trails-to-011) before upgrading a record with legacy history.
- Keep a referenced 0.4 rule edition intact. A 0.5 record can still reference it.
  `upgrade` refuses to rewrite a 0.4 rules file. Issuing a new edition requires a new
  edition version, updated tests and a new fingerprint from `ruleReference`.
- Verify each archive after migration. Compare the original and new round IDs, participant
  references and published points. Upgrading never recalculates a result or issues a ruling.
