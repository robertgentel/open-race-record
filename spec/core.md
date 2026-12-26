# ORR Core requirements (draft)

[Format reference](orr.md) · [Changes reference](changes.md) · [Roadmap](roadmap-1.0.md)

This page states what software has to do to exchange race records. The other guides teach and
give examples. Where a guide and this page disagree, this page is right and the guide has a bug.

It covers only what is settled. [Open decisions](roadmap-1.0.md#needs-a-decision) are named where they matter.

The key words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT** and **MAY** are to be interpreted as
described in [BCP 14](https://www.rfc-editor.org/info/bcp14) (RFC 2119 and RFC 8174) when, and only when, they appear in capitals.

## 1. Documents

1. A document MUST be one JSON object ([RFC 8259](https://www.rfc-editor.org/rfc/rfc8259)) encoded in UTF-8.
2. A document MUST meet [I-JSON](https://www.rfc-editor.org/rfc/rfc7493) requirements. Object keys are unique and numbers
   are finite.
3. A writer MUST NOT write an integer beyond 9007199254740991 in either direction. A longer ID MUST be a string.
4. A document MUST carry `orr`, a string with its format version. Readers MUST compare the parts of a version as
   numbers. Version 0.10 follows 0.9.
5. A document other than a race MUST carry `kind`. A race MAY omit it.
6. A reader MUST refuse a version or kind it doesn't support. It MUST NOT guess the meaning.
7. A tool that rewrites a document MUST keep every `x-` member it doesn't understand, unchanged.

How a 1.0 reader treats a later version is an open decision.

## 2. Missing and printed values

1. A writer MUST omit a value that is unknown. It MUST NOT write `null`, zero, an empty string or a guess in its place.
2. A reader MUST NOT treat an absent member as zero, false or not applicable.
3. When a clean value differs from what the source printed, a writer SHOULD keep the printed text in `as_published`.
4. `as_published` records evidence. A reader MUST NOT calculate from it.

## 3. Identity

1. IDs of participants, sessions, classes and classifications MUST be unique within a race. Heat IDs MUST be unique
   within their session.
2. Those IDs are local. A reader MUST NOT match racers in different records by local ID or by name.
3. `ref` identifies a racer outside the record. No two participants in one race SHOULD share one.
4. `event.id` identifies a race within the set of records being exchanged. It is not known to be globally unique.
   Whoever issues it SHOULD NOT use one ID for two races. A reader that combines archives SHOULD keep the issuer with each ID.

## 4. Values

1. Durations are seconds, written as JSON numbers.
2. A calendar date MUST be `YYYY-MM-DD`, MUST exist, and is local to the event. From ORR 0.14 the dates of events,
   sessions and rounds can be `YYYY` or `YYYY-MM` ([partial dates](orr.md#partial-dates)). A writer MUST NOT add a
   day or month the source doesn't give.
3. A timestamp SHOULD carry `Z` or a UTC offset. A reader MUST NOT assume an offset that is missing.
4. A position is an integer from 1. Entries that tie share it, and the next position is not renumbered.

## 5. Results

1. A `classification` with `published: true` is an order the organizer issued. A reader MUST NOT reorder, renumber
   or correct it, even when it disagrees with the recorded laps.
2. An order worked out by anyone else MUST carry `published: false` or be a separate interpretation.
3. A correction by the organizer SHOULD be a new classification whose `supersedes` names the old one. The old one stays.
   An order with `published: false` SHOULD NOT name a published one in `supersedes`. List it beside the published order.
4. A `supersedes` link MUST stay within one contest and MUST NOT form a cycle.
5. A reader showing one result SHOULD show the one that nothing supersedes.

## 6. Conformance levels

1. A record is **valid** when it passes the [schema](../schema/race.schema.json) for its kind and every check marked `error` in
   [checks.json](../schema/checks.json).
2. A record is **consistent** when it is valid and none of the warnings marked `"level": "consistent"` applies.
3. A reader MUST accept every valid record it supports. It SHOULD report contradictions and MUST NOT repair them.
4. A writer creating a new record SHOULD produce a consistent one. A writer transcribing a published result MUST
   keep a contradiction that the source contains.
5. Software claiming conformance MUST name its level and format versions, and MUST pass the matching
   [conformance cases](../conformance/README.md).

A check code keeps its meaning. New warnings may be added in any release. A record that is valid under one format version MUST
stay valid under every later reader. A stricter rule starts as a warning, and becomes an error only in a new format version.

## 7. Fingerprints

1. A content fingerprint is the SHA-256 of the record serialized by the
   [JSON Canonicalization Scheme](https://www.rfc-editor.org/rfc/rfc8785) (RFC 8785), written as 64 lowercase
   hexadecimal characters. This rule is named `orr-whole-1`.
2. A file checksum in a collection covers the exact bytes of the file. The two MUST NOT be interchanged.
3. An implementation that computes content fingerprints MUST reproduce the
   [fingerprint vectors](../conformance/README.md#fingerprint-vectors).
4. Before fingerprinting a file, an implementation MUST refuse a repeated member name, an integer beyond
   9007199254740991 in either direction and a string or member name holding half of a surrogate pair.
5. A stored fingerprint SHOULD be kept with the name of its rule. A released rule MUST NOT change; a different rule
   MUST have a different name.
6. A [fingerprint without names](orr.md#fingerprint-without-names) is optional. It MUST be labelled with its rule,
   `orr-without-names-1`, wherever it is stored, and MUST NOT be presented as the content fingerprint.

## 8. Changes

1. A Changes document is one group. An implementation MUST apply every operation in order or none of them.
2. `replace`, `remove` and `test` MUST compare the current value with `before` and stop when they differ.
3. Comparison is by JSON value. Object member order is ignored. Array order, type and a missing member are significant.
4. A row selector MUST match exactly one row. An implementation MUST NOT select a row by index.
5. A group with an integer outside the range in 1.3 in a path, `before` or `value` MUST be refused as `invalid` when it is
   created or applied. A history that already holds one still replays.
6. The group MUST be refused if any resulting record is not valid.
7. A refused group MUST leave every record as it was and MUST report a code from this table.

| Code | Reported when |
|---|---|
| `stale` | A value differs from `before`, or the target of an `add` exists with another value |
| `already-applied` | The target already has the proposed value |
| `missing` | A record, row, member or anchor is absent |
| `ambiguous` | A selector or record ID matches more than once |
| `identity` | A record ID would change, or an identity decision conflicts with another |
| `invalid` | The group, a supplied record or a result breaks the format |
| `unchanged` | The group has no net effect |

8. Messages are for people and MAY differ between implementations. Codes MUST NOT.

## 9. History

1. A History document holds original records and the groups applied to them. An implementation MUST replay the groups in array
   order and MUST NOT sort them by time.
2. If any group fails, the whole history is invalid.
3. A history proves only that its parts fit together. It doesn't prove who made a change.
4. A history keeps removed values. A publisher MUST check it for personal details before sharing it.

A way to redact a history is an open decision.

## 10. Personal details

1. A registration (`entries`) document MUST NOT be published or included in a collection.
2. A writer SHOULD leave out birth date, age, gender, hometown and licence numbers unless the organizer publishes them
   and the race needs them.
3. A publisher SHOULD take particular care with records of minors, and SHOULD prefer an age group to an age or birth date.

Normally you publish the ordinary race file. Whoever publishes it is responsible for what they share.
ORR lets you mark a racer with `private: true` or a source with `visibility: "private"`.
In the rare case that a file includes private material, make a redacted copy. Unmarked personal details stay in the file.
