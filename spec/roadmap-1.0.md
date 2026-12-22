# Open Race Record 1.0 roadmap

[Format reference](orr.md) · [Migration guide](migration.md) · [Conformance](../conformance/) ·
[Needed](#needed-for-10) · [Decisions](#needs-a-decision)

## Freeze the core

ORR 1.0 will freeze the core record shapes, identifiers, units, date and time
conventions, source citations, result semantics and relationships between records.
The JSON Schemas and conformance fixtures will define what a 1.0 reader accepts.
Each expected result and diagnostic in the conformance suite should be
reproducible without a live data source.

Every change after 1.0 must be fully backward compatible. Existing 1.0 records
must retain their meaning, and additions must remain usable with unmodified
1.0 readers. Retain the 1.0 suite as a permanent compatibility check.

After 1.0, additions belong in [declared extensions](orr.md#versions-required-keys-and-extensions).
An extension declares its key, meaning, scope and version and can provide a schema.
Readers can use extensions they understand and preserve unfamiliar extension
values when rewriting a file. Authors should keep core results independently
usable.

## Keep earlier records readable

Every later ORR reader will read records from every earlier ORR version. Use the
published conversion for early drafts and preserve archived source records,
issued rule editions and original fingerprints. A conversion should keep
published rows, ties and timing evidence intact. Keep any interpretation or
adjustment separately attributed.

Before freezing 1.0, the reference reader will test legacy examples alongside
new records. The same fixtures should help readers in other languages verify
their handling of upgraded records, expected diagnostics, collection contents
and recomputed standings.

## Before each draft release

Use one candidate revision across the ecosystem. Keep a rollout checklist
with each consumer's reading and writing versions, tested revision,
distributed version and any remaining action. Keep private inventory and
archive findings in the consuming projects.

1. Run schema, example, conformance, packed-package and offline viewer checks.
   Include a simple finish, a grouped event, a corrected result, a historical
   calculation and a record with unfamiliar extensions.
2. Test every reader with the candidate and existing archives. Include
   importers, engines, site generators, API clients and packaged applications.
   Record compatibility results even for tools needing no code change.
3. Update writers and round-trip their output through the other readers.
   Check lockfiles, embedded schemas, browser assets and version negotiation.
4. Follow the [migration guide](migration.md) on working copies. Compare
   identities, results, standings and ratings. Treat an unexplained change
   as a release blocker. Check public output for private information.
5. Verify the actual released packages, applications and sites. Keep a
   recovery copy and record any old readers still requiring an earlier format.

After 1.0, keep running the compatibility tests. A compatible addition must
never require a coordinated archive rewrite.

## Versioning and compatibility

Two numbers move separately.

| Number | Where | Rule |
|---|---|---|
| Format version | `"orr"` in each file | Names the vocabulary the file uses. It never changes because a tool changed. Compare its parts as numbers, because 0.10 follows 0.9. |
| Package version | `package.json` | Semantic versioning for the JavaScript library, schemas and viewer. Before 1.0 a minor release may break an API and the changelog says so. A patch never does. |

- A reader accepts every earlier format version and keeps the version it read.
  Only `upgrade()` changes the marker.
- A record that is valid today stays valid. A stricter check starts as a warning that an
  application can choose to refuse. It becomes an error only in a new format version.
- An error code such as `ORR-003` keeps its meaning. A retired code is never reused.
- A new warning can appear in any release. Warnings never make a record invalid.

What changed in each version and how to convert:

| From | To | Notes |
|---|---|---|
| 0.2, 0.3 | 0.11 | [Early archives](migration.md#import-a-02-or-03-archive), through `upgrade()` only |
| 0.4 | 0.5 | [Field map](migration.md#keep-existing-records-readable) for calendar, series and rules |
| 0.5 | 0.6 | [Divisions, contests and compact results](migration.md#historical-from-05-to-06) |
| 0.6 | 0.7 | [Bracket and division terms](migration.md#from-06-to-07) |
| 0.7 to 0.10 | 0.11 | [Additions only](migration.md#from-supported-records-to-011), no renamed fields |
| Revision bundles | Changes and History | [Correction trails](migration.md#moving-correction-trails-to-011) |

## Needed for 1.0

Done in 0.11:

- [x] A schema and checks for collection manifests.
- [x] Unknown keys in an interpretation are reported. They stay warnings, because readers have always accepted them.
- [x] A portable case for every validation code, including seven nothing had exercised.
- [x] Registry ratings, uncovered final laps, repeated JSON keys and extreme nesting are checked.
- [x] Two [conformance levels](core.md#6-conformance-levels). A valid record can still contradict itself, and the
  consistent level finds that. Every example and fixture reaches both.
- [x] A first [normative text](core.md) for the parts nobody disputes.
- [x] The compatibility policy above and conversion notes between every pair of versions.
- [x] A worked example for every kind of file, in `examples/` or the format reference.

Still to do, with no decision needed:

- [ ] Extend the [core requirements](core.md) to every core field, then trim repeated rules from the guides.
- [ ] Work through the [presentation investigations](../docs/TODO.md). Each one ends as a fixture
  or a named gap.
- [ ] Have a second implementation, in another language, pass the conformance suite.
  This is the main remaining risk. One reader can't show that the specification is clear.
- [ ] Grow the legacy fixtures when a draft syntax or historical edge case is missing,
  with the evidence and the intended conversion.

## Needs a decision

Each has a recommendation. Robert decides. The first eight shape what 1.0 is.

### Decide first

**What belongs in 1.0?** ORR has 13 kinds of document. Freezing all of them together is a large promise.
*Recommended:* freeze a core of race, event, collection, changes and history. Seasons, leaderboards, profiles,
racer registries, catalogues, rules, interpretations and registrations become modules with their own versions,
each stable once a second implementation uses it. Nothing has to move or be renamed.

**What does a later file look like to a 1.0 reader?** The roadmap promises additions that unmodified readers can use, but
readers refuse unknown versions and keys. The reference also says a popular `x-` key joins the core.
*Recommended:* a reader accepts any `1.x`, ignores keys it doesn't know and keeps them when rewriting. A validator still
refuses an unknown key when the file's version is one it knows, so typing mistakes are caught. New values in
closed lists, such as a status, are read as unknown.

**Must a conforming reader support 0.4 to 0.11?** *Recommended:* no. Core conformance starts at 1.0. Reading and
upgrading drafts stays a promise of the reference tools, with its own conformance cases.

**Who runs the format, and where do its schemas live?** Schema IDs point at the `main` branch, which changes.
*Recommended:* give each release a permanent address on a domain the project controls, and never edit a
published schema. Keep the lists of measures, statuses and formats as registries in this repository, changed by pull request
with a named editor.

**How are personal details handled by default?** Birth date, age, gender, hometown and licence numbers are allowed in a public race.
*Recommended:* public copies leave them out unless asked, and always for a racer marked as a minor. Add a record-level
data licence.

**How can a history forget a name?** A history keeps every removed value, which conflicts with a request to be forgotten.
*Recommended:* a redaction that rewrites the trail. It replaces the value everywhere in the originals and
changes with one placeholder, and records who redacted what kind of field, when and why, but never the old value or a hash of
it, since a name is easy to guess from a hash. The trail still replays. Earlier fingerprints stop matching, which is the point.

**Do records need globally unique IDs?** Two organizers can both use `spring-open`. *Recommended:* keep local IDs, and
recommend a publisher prefix such as `example-club:spring-open-2026` for anything shared beyond one archive.

**Does 1.0 wait for a second implementation?** *Recommended:* yes. A small validator and Changes engine in another language,
written from the [core requirements](core.md) and vectors alone, would show whether the specification is clear.

### Format questions

**How precise is a time?** Seconds are floating-point numbers with no stated resolution. *Recommended:* keep them, state a
resolution of one microsecond and compare after rounding to it. Whole milliseconds would lose detail from some timers, and
strings would change every file.

**More statuses and measures?** `dnq`, `retired`, an exclusion after the finish and a gap to the leader have no exact place.
*Recommended:* add `dnq` and `excluded`, keep `retired` as `dnf` with the printed word, and add gap and laps-down measures.

**Partial dates?** A birth date can be a year but an event can't be `1998-07`. *Recommended:* accept a year or a year and month
for event dates.

**Time penalties after the finish?** Nothing links a penalty to the classification it changed, or keeps the time before it.
*Recommended:* add the time as crossed beside the final time, and let a ruling name the classification it produced.

**Names in several scripts?** *Recommended:* allow alternate names with a language tag, and compare names after Unicode
normalization (NFC). Never match people by name alone.

**A planned race with no participants yet?** `participants` is required, so it needs an empty list.
*Recommended:* keep it. An [event](events.md) already announces a program.

**Tamper evidence in a history?** *Recommended:* allow each change to name the fingerprint of the records it was applied to. It
stays optional.

**Should `seeds`, `win` and `advance` in session rules stay open?** They accept any key, unlike the rest of the format.
*Recommended:* treat them like every other object from 1.0.

**Crossing IDs and alternate timing views?** No two providers agree on their scope. *Recommended:* leave both to extensions.

**Shared class definitions across races and seasons?** *Recommended:* leave out of 1.0. Repeating a class keeps every file
readable alone.

**A shared pilot correction record?** *Recommended:* close the [proposal](../docs/proposals-1.0.md). Changes can edit a registry with
evidence, author and date.

**A media type and live results?** *Recommended:* register `application/orr+json` after 1.0. Leave streaming to a separate profile.

### Package and project

**Validators without generated code?** Ajv builds its validators with `new Function`. A page with a strict content security policy,
or a worker that forbids `eval`, can import the library but can't call `validate()`. Prebuilt validators fix that and
add about 2.3 MB of source (245 KB compressed). *Recommended:* add them as a separate entry point if a consuming application needs it.

**When do the 0.7 compatibility exports go?** The legacy history API and the viewer functions on the package root are candidates.
*Recommended:* read old bundles for good, stop documenting the writers at 1.0, and move the viewer to
[its own package](../docs/viewer-extraction.md) then. Until that happens `open-race-record/data` never loads the viewer, though the
download includes it.

**Fixtures from real events?** Three early-format fixtures in `test/fixtures/early` keep real lap and result values with changed names,
and two conformance files hold public World Games podiums. *Recommended:* replace the first three with invented values and keep the podiums.

**Links to one site?** The README and viewer guide present FPVRank as a live example. *Recommended:* keep one link in the README.

## Nice to have

- A `description` on every schema property. About 800 lack one, though the format reference covers most.
- Warnings for a repeated season standings table, champion, leaderboard snapshot or profile row.
- An error from `read()` for a repeated JSON key. Today only the file checks report it.
- A reference database schema for SQLite and PostgreSQL with a tested round trip.
- An example from an independent organizer or timing system for each supported format.
- A portable profile for stacking divisions and one for bracket placement.

## Race presentation

The [Pacific FPV Cup](https://robertgentel.github.io/open-race-record/demo/)
uses the existing format and viewer helpers. See the [demo checklist](principal-demo-checklist.md)
for the cases to keep working.

The [presentation guide](presentation.md) describes recommended reader behavior.
See [events](events.md) for grouping and the [remaining investigations](../docs/TODO.md) on
matching result orders, advancement and loading results before laps.
