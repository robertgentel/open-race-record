# Keep the evidence and the results

[Format reference](orr.md) · [Sporting context](sporting-context.md) · [Harbor Open files](../examples/harbor-archive/open.orr.json) · [Migration](migration.md)

An archive can answer two questions independently. What did the organizer
publish? What did each scoring or ranking system make of it? A reader can
display either answer offline even if the calculator no longer exists.

## Choose the smallest record

| What you know | What to keep |
|---|---|
| An upcoming race | A race with a stable ID, name, date and an empty participant list |
| Only the printed result | A [compact finish](guide.md#record-a-result) with the printed places and publication status |
| Observations and timing | Sessions, heats, laps, passes, raw printed values and sources |
| The official order and an amendment | Published classifications linked by `supersedes`, any actual ruling and the original citations |
| A second reading of the evidence | A separate [interpretation](orr.md#interpretation-files) with author, method, scope and source pins where known |
| A competition engine's result | A leaderboard with a calculated classification. Set `published` to false unless it really was published |
| Championship points or ratings | Existing season standings, dated ratings or an independent [leaderboard](leaderboards.md) per calculation |
| How an organizer or editor describes the race | Attributed [designations](sporting-context.md#organizers-and-designations) |

For a new scheduled race, the editor can assign the ID and initialize
the empty array. There is no need to create a location, series, organizer,
class, timing data or enclosing event.

```json
{
  "orr": "0.11",
  "event": {
    "id": "open",
    "name": "Harbor Open",
    "date": "2026-06-06"
  },
  "participants": []
}
```

Unknown stays absent. In particular, an empty entry list for a future race
does not assert a field size of zero. An organizer can supply only the order.

```json
{
  "orr": "0.11",
  "published": true,
  "results": [
    {
      "name": "Wren",
      "position": 1
    },
    {
      "name": "Robin",
      "position": 2
    }
  ]
}
```

Assign a stable race ID before referencing that finish in a collection.

## Save one calculation

ORR 0.10 adds optional `calculation` to the [leaderboard schema](../schema/leaderboard.schema.json).
The [saved ratings](../examples/harbor-archive/ratings.leaderboard.orr.json)
refer to this [published race](../examples/harbor-archive/open.orr.json). The
leaderboard holds the result itself. It needs a stable `id` when carrying a
calculation. Use a new ID and file for a new run, even when repeating a
system with different settings. All tables in the file share this provenance.

| Member | Meaning |
|---|---|
| `engine` | Required name or stable identifier of the producing system |
| `version` | Exact engine edition when known |
| `calculated_at` | Date and time of the run with a time offset. A table's `as_of` remains the sporting cutoff |
| `scope` | The field, competitions, classes, subsets or time period covered |
| `configuration` | Portable settings as a JSON object. Preserve unknown settings. Treat them as inert data and exclude secrets |
| `rules` | Exact [rules editions](rules.md) using existing `id`, `version`, `content` references |
| `inputs` | Required nonempty list of the records actually used, in input order |

Each input gives `kind`, `id` and `fingerprint`. The fingerprint is the
existing canonical ORR content digest, as in a [catalogue snapshot](catalogue.md).
Use the original JSON before expanding a compact finish or upgrading a version.
For a partitioned record use its assembled document. The ZIP member's SHA-256
covers bytes and can change with whitespace. It serves a different purpose.
For a [legacy revision bundle](legacy-history.md), include the selected `revision` ID alongside the fingerprint.
Include the actual race inputs even if an event provided the program.
An event reference alone tells a reader nothing about which race results were used.

A race uses `event.id`, a season uses `calendar.id/season.id`, and an event,
racers file, interpretation or leaderboard uses its own explicit string `id`.
Use one input per kind and ID. A calculation cannot consume itself. A run
may include an earlier named leaderboard. Keep the earlier file.
Use existing `about.content` and `about.revision` for an interpretation.

Keep an actual recorded subset or a second classification alongside the
overall results. For example, a junior points table can use a subset of
the original participant references and cite the full finish. Two independent
championships can reference that same race in their respective rounds. A
calculation combining Open and Spec can name both in its scope and save
the exact selection in its configuration. A declared extension can describe
a reusable eligibility list if the competition needs one. Membership alone
never awards points or changes the published order.

### Check records in a store

`auditCollection` reads a package and stops at 4,096 files or 64 MiB. For a larger archive, or one kept in a database,
`auditRecords` checks the same links between records with no such limit.

```js
import { validate } from "open-race-record/data";
import { auditRecords } from "open-race-record/tools";

const race = { orr: "0.11", event: { id: "dock" }, participants: [] };
const season = { orr: "0.11", kind: "season", calendar: { id: "cup", name: "Cup" }, season: { id: "2026" },
  rounds: [{ id: "r1", event: "dock" }, { id: "r2", event: "pier" }] };
const records = new Map([["dock.orr.json", race], ["cup.season.orr.json", season]]);
const ready = [...records.values()].every(record => validate(record).valid);
const { issues } = await auditRecords(records, { validated: ready });
console.log(issues);
```

It lists every problem it finds, including each invalid record, and leaves invalid records out of the link checks. A record
that points at one of those is then reported as missing it. Set `validated: true` only for records you have just validated.
Paths resolve links in a catalogue. Pass `evidence` with `[path, {sha256}]` pairs to check citations of local files.
A saved calculation that names an earlier revision needs `auditCollection`, because the store has no history bundle.

## Carry the source files

In a generic collection using ORR 0.10 or later, an optional manifest member of kind `evidence`
holds the original source bytes. Supply its SHA-256 and explicit `visibility`
(`private` or `public`). Use a safe path under `evidence/` relative to the
containing manifest. Reserve `.orr.json` for records. Cite this exact path
in a structured source's `file`. Its optional `sha256` must agree with the
member. Keep existing external citations where appropriate. A URL alone
does not preserve the cited page. Evidence is opaque. Readers must never
run it as code, render active content or follow links automatically.

From the repository root, try this fictional example.

```sh
node tools/orr.js collection pack examples/harbor-archive harbor-open.zip --id harbor --evidence evidence/finish.txt
node tools/orr.js collection verify harbor-open.zip
node tools/orr.js collection audit harbor-open.zip
```

Repeat `--evidence` for each file. The packer marks these members private.
The equivalent JavaScript option is `{id:"harbor", evidence:["evidence/finish.txt"]}`.
An existing manifest supplies its own complete member list.

## Check the archive offline

`verifyCollection` checks file integrity, document shapes and event membership.
Use `auditCollection(input)` from `open-race-record/tools` for a second pass.
Both operate on a directory, ZIP or map of bytes without network access.
Damaged packages throw. The CLI audit exits unsuccessfully when it finds
issues. It reports the following states for pinned inputs.

| Status | What the archive proves |
|---|---|
| `current` | Content and any specified revision match the current record |
| `historical` | A previous snapshot in verified history matches the pin |
| `unresolved` | The target exists but the exact input cannot be verified |
| `missing` or `ambiguous` | The typed ID has no target or has several |

A historical result remains valid for its recorded inputs. If a later edit
only changed a name, a stale input still says nothing about whether the
positions would change. An unresolved input cannot establish which version
came first. Preserve the saved table and ask for the missing history.

The report includes `inputs`, `issues`, `warnings` and an `evidence` inventory.
It checks current record identities, season rounds and selections, registry
entries, interpretation targets, catalogue links, pinned rules, locally cited
source files and saved calculations. Catalogue entry IDs can differ from
race IDs. A remote catalogue link needs a local match via its snapshot.
Archive gaps can be intentional. Missing optional metadata, external identity
namespaces and ordinary URL citations require no lookup. Review URL-only
sources, free text, opaque extensions and rights to distribute separately.
A clean audit establishes the checked links. It cannot prove every real-world
fact is present or that an engine reproduced the correct result.

## Edit and share safely

1. Preserve original bytes, including issued rules, evidence and unchanged
   members. Read the record with its extensions, change only the intended field
   and serialize the whole record. Never rebuild from a viewer projection.
2. Keep IDs through renames. Update path references and manifest hashes on
   moves. To share a correction trail, record applied changes and their provenance
   with [ORR History](changes.md). A published correction can also preserve both
   orders with `supersedes`.
3. Recheck the package and saved input pins. Recalculate separately when
   appropriate. Saving another system's output must leave the sources intact.
4. Build public exports in a fresh directory from an explicit allowlist.
   Keep registrations separate. If there are private marks, apply `redactedCopy` with the relevant registry
   to individual records and review extensions, settings, free text, filenames
   and every attachment. Omit private sources, histories and private identity
   links. Redaction changes fingerprints. Never claim a private calculation
   ran against redacted inputs. Share the table without sensitive provenance
   or issue a separate calculation from the public inputs. Repack and verify.

Keep [ORR Changes and History](changes.md) as standalone documents. They can
contain private prior values and evidence. The reference collection and
redacted-copy tools require ordinary sporting records for those exports.

A private archive can hold private evidence. Neither a verified package nor a
visibility label grants permission to publish it. Archive access, hosting,
website layouts, engine execution, billing and editorial policy belong to
the application.
