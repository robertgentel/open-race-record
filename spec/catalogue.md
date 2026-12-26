# Race catalogues

A club newsletter mentions two races. You have a timing export for one and a date range
for the other. Put both in a catalogue. When the second result turns up, add its location
to the same entry. You can still find the newsletter that led you there.

[Open the example](https://robertgentel.github.io/open-race-record/demo/?src=../examples/valley.catalogue.orr.json) · [Read its JSON](../examples/valley.catalogue.orr.json) · [Schema](../schema/catalogue.schema.json)

A catalogue is an optional, standalone JSON file. It can span organizations, seasons and
formats. A [season](seasons.md) says which rounds count together. A [collection manifest](orr.md#collections-many-files-as-one)
lists the files inside one package and their checksums. Each works independently.

## Start with a missing race

```json
{
  "orr": "0.14",
  "kind": "catalogue",
  "races": [
    {
      "id": "spring",
      "name": "Spring Sprint",
      "when": "May 2026",
      "source": "Club newsletter, June issue",
      "evidence": {
        "results": {
          "coverage": "missing"
        }
      }
    }
  ]
}
```

Save the file as `valley.catalogue.orr.json`. Use `"orr": "0.14"` for new catalogues.
Readers released before catalogue support can still read the individual races.

- Give each row a unique, stable `id` within this list and at least one of `name` or
  `record`. The local key can stay the same when a file moves or a race gets its first event ID.
  Two seasons may reuse an event ID. Never join races by name or date alone.
- Use `date` for a day, month or year ([partial dates](orr.md#partial-dates) need ORR 0.14) or `when` for a description
  such as “before May”.
  Leave both out if unknown. Use `source` for a citation and `note` for a note or list of notes.
- The catalogue itself can have an `id`, `name`, `scope`, `note` and `coverage`.
  Coverage here describes the list within its stated scope. Use `complete`, `partial` or
  `unknown`. A complete list can contain races with no results.

## Link a record

Use one of the following forms for `record`. Each location can occur only once.

| Location | Example |
|---|---|
| Beside the catalogue | `{"path":"spring.orr.json"}` |
| Inside a local season ZIP | `{"path":"2026.orr.zip","member":"races/2.orr.json"}` |
| Published elsewhere | `{"url":"https://example.org/spring.orr.json"}` |

A `path` is relative to the catalogue. A `member` is relative to the root of the ZIP
identified by `path` or `url`. Both use forward slashes without empty segments, drive letters,
`.` or `..`. URLs use HTTP or HTTPS without credentials or fragments. The viewer and validator
never follow these locations. A link alone says nothing about whether the file was checked.

## Describe the evidence

Use `evidence` on a catalogue entry. For evidence that should travel with a race, put
`evidence` on the race, session, heat, heat entry or individual classification. A season
can also carry evidence on each standings table. The standard `evidence` field needs
no extension declaration. Each assessment applies only where it appears.
For example, one heat can have a complete finish order and only some lap times.

```json
{
  "evidence": {
    "finish": {
      "coverage": "complete",
      "origin": "transcribed",
      "source": "Signed finish board"
    },
    "laps": {
      "coverage": "partial",
      "note": "The timing log ends during lap four."
    }
  }
}
```

Use any of `participants`, `qualifying`, `finish`, `results` (the overall results),
`laps`, `standings` (points tables) or `original` (the source record before corrections).
Each claim requires `coverage`. Optional `origin` describes how the evidence was obtained
or prepared. Choose `recorded`, `transcribed`, `corrected`, `reconstructed` or `mixed`.
Use `source` and `note` to explain the assessment.

| Coverage | Meaning |
|---|---|
| `complete` | All expected evidence survives for this part |
| `partial` | Only some survives |
| `missing` | Expected evidence has yet to be found |
| `lost` | A source confirms the evidence cannot be recovered |
| `unknown` or omitted | No assessment is available |
| `not-applicable` | The race did not use this part |

An empty lap list proves neither a timing failure nor permanent loss. A recorded finish
can be useful even when there is no way to recalculate it.

## When one entrant loses timing

If one receiver stops working, put the assessment on that entrant in `heat.entries`.
Here the finish sheet confirms four laps and second place. Only three times survive.

```json
{
  "participant": "p2",
  "position": 2,
  "lap_count": 4,
  "laps": [
    {
      "lap": 1,
      "time": 12.5
    },
    {
      "lap": 3,
      "time": 12.7
    },
    {
      "lap": 4,
      "time": 12.4
    }
  ],
  "evidence": {
    "finish": {
      "coverage": "complete",
      "source": "Signed finish sheet"
    },
    "laps": {
      "coverage": "partial",
      "note": "The receiver missed lap two."
    }
  }
}
```

Keep original lap numbers across a gap. Laps three and four form a consecutive pair.
Laps one and three do not. Use `lost` if all the times for that entry are known to
be unrecoverable, or `missing` if they may still turn up. Leave other entries alone.
A missing time says nothing about whether the entrant finished. Use `results` for
coverage of independently recorded marks on the entry.

`inspect` warns when recorded times contradict a claim of lost timing, a complete
sequence has numbered gaps, or the recorded laps establish a faster consecutive run.
A partial record can prove a faster run survived. It cannot rule out a faster missing run.
When a stint spans a gap, its time cannot be checked from the surviving laps alone.

## When only part of a table survives

Suppose the organizer published the full result, but you have only a photo of the podium.
Keep `published` true. Put the following field on that classification and retain the
original positions, including any gaps.

```json
{
  "evidence": {
    "results": {
      "coverage": "partial",
      "source": "Podium photo",
      "note": "Only the first three places are visible."
    }
  }
}
```

Use `results` for the entries of one classification and `standings` for the rows in
a session or season standings table. An absent row in a partial table tells you nothing
about whether that entrant raced. Compare the places you can see. A points calculation
that needs the entire field should wait for a complete order or an explicit decision.
Coverage on a race describes the race as a whole. It does not override individual tables.

## Refresh the index

An optional `snapshot` summarizes one linked record. It holds the `event` ID, available
`name` and `date`, the canonical content fingerprint and, when supplied, the
verified [legacy history](legacy-history.md) head in `revision`. Snapshots from ORR 0.8 onward copy known
`event.ids` into `snapshot.ids`. An ORR 0.9 or later catalogue also copies declared classes
into `snapshot.classes` as an array of unique strings. Use each class's `name`
when present and its `id` otherwise. Omit the field if the race declares no
classes. Count `participants`, `sessions`, `heats`,
`lap_times` (every timed lap entry, including invalid laps) and
`classifications`. The participant count reflects stored records. A sourced
`field_size` stays on the race record. Copy explicit race-level evidence to
`snapshot.evidence`. Leave session, heat and classification claims at their
original scope. Keep the catalogue author's evidence separate even when the
two accounts differ. [Format reference](orr.md#collections-many-files-as-one)

A full refresh replaces generated snapshots and removes those without a supplied record.
A partial refresh changes only the rows supplied. Both preserve research, links and local keys.
A reader can inspect a snapshot offline. To verify it against a file, read the file and recompute it.
ORR-088 warns when two snapshots share a fingerprint. A shared ID in the same
timing or organizer system also warns when the snapshots have any class in
common or either snapshot lacks class information. Compare class strings
exactly and compare system IDs as text. Use the warning to review the records
before linking them. [Catalogue with a deliberate duplicate warning](../examples/mistwood.catalogue.orr.json)

A separate audit may attach a summary in `snapshot.audit`. Give it a `run` ID, `policy`
identifier or version, counts of checks `checked` and `unavailable`, and a count of `findings`.
Repeat the snapshot `fingerprint` and its `revision` when present. Discard the summary if either changes.
For identity checks, include the registry fingerprint in `identities` and the selected registry
head in `identity_revision` when available. Discard the summary if the registry selection
changes. Zero findings tells you only about the checks that ran. Keep full audit reports separately
so a new run never requires editing a race or discarding earlier reports.

Review notes, private locations and source references before sharing a catalogue.

### Refresh from JavaScript

Pass the catalogue and an iterable of keyed records to the data library. Your
application opens each source. The library never fetches a URL.

```js
const {catalogueSnapshot, refreshCatalogue} = require("open-race-record/data");
const snapshot = await catalogueSnapshot(springRace);
const updated = await refreshCatalogue(catalogue, [
  ["spring", {record: springRace}]
], {partial: true});
```

Omit `partial` to refresh the entire catalogue. Each key must identify one
linked entry. A verified legacy history head can accompany a record as `revision`.
The fingerprint covers the supplied record, including its original version.
Counts come from its normalized form. The input catalogue is left intact.

Use `orr catalogue refresh INPUT OUTPUT` to refresh local linked records from
the command line. [Reference tools](javascript.md#reference-tools)
