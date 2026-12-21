# Open Race Record 1.0 roadmap

[Format reference](orr.md) · [Migration guide](migration.md) · [Conformance](../conformance/)

## Freeze the core

ORR 1.0 will freeze the core record shapes, identifiers, units, date and time
conventions, source citations, result semantics and relationships between records.
The JSON Schemas and conformance fixtures will define what a 1.0 reader accepts.
Each expected result and diagnostic in the conformance suite should be
reproducible without a live data source.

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
These four questions concern what independent readers can recover from the data.

| Question | ORR 0.9 today | Before 1.0 |
| --- | --- | --- |
| Can several files represent one event? | One race supports multiple classes. A [meet](meet.md) partitions one race. A [catalogue](catalogue.md) indexes independent records and a collection packages them. Neither grouping by date nor a shared provider ID proves a common parent. | Test an explicit parent event with independently revised child races and persistent child IDs. Consider an optional relationship only if existing references cannot preserve grouping and provenance. |
| Which orders belong together? | [Classifications](orr.md#classifications) carry class, division, field, scope, course, session references and correction links. These cover separate contests and course-specific orders. | Exercise two independent finishes and several course orders. Evaluate an explicit order reference only where the source states a pairing that remains ambiguous. |
| How far did a racer advance? | [Sessions](orr.md#sessions), brackets, entries and progressions describe appearances. A [rule stage](rules.md#multiple-stages) describes a calculation. | Compare bump-ups, parallel heats and elimination brackets across readers. Leave unrelated appearances unordered. Investigate stage precedence only if a documented order cannot be recovered. |
| Can results load before laps? | The heat partition and a byte loader support selective verified reads. ZIP input expands in memory. | Keep the selective-read regression test. No new format field is needed. Evaluate a derived lookup for large archives only if measured access costs warrant it. |
