# Open Race Record 1.0 roadmap

[Format reference](orr.md) · [Migration guide](migration.md) · [Conformance](../conformance/)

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

## Still open

- Identify scoring profiles with independent implementations and add fixtures
  that demonstrate equivalent standings.
- Grow the legacy fixture set when a draft syntax or historical edge case is
  missing. Record the evidence and the intended conversion with each fixture.
- Exercise declared extensions and public-copy behavior in independent readers.
  Document any ambiguous field or reference before freezing its semantics.

## Race presentation

The [Pacific FPV Cup](https://robertgentel.github.io/open-race-record/demo/)
uses the existing format and viewer helpers. See the [demo checklist](principal-demo-checklist.md)
for the cases to keep working.

The [presentation guide](presentation.md) describes recommended reader behavior.
See [events](events.md) for grouping and the [remaining investigations](../docs/TODO.md) on
matching result orders, advancement and loading results before laps.
