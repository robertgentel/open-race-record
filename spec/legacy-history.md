# Legacy ORR revision bundles

This compatibility reference describes inverse revision sidecars used in ORR 0.4
through 0.10. Use [ORR Changes and History](changes.md) for new correction
trails. The [JavaScript API](javascript.md#optional-revision-history) can read
and verify legacy bundles.

## Optional revision bundles

A race, event, season or racer registry can travel alone. To include prior versions, package its **current** JSON file once
in a collection and list a second file of kind `history`. This profile is optional. The current
record still uses its original format. A reader that does not support histories can read that file
directly. An older ZIP reader may reject the extra member.

A one-record archive contains `collection.orr.json`, `race.orr.json` (or `event.orr.json`, `season.orr.json` or `racers.orr.json`) and
`history.orr.json`. In a season collection, put each history beside its subject, for example
`races/1.history.orr.json` beside `races/1.orr.json`. A history row in the manifest has the same
`id` as its subject, `for` equal to the subject's path, the latest revision fingerprint in `head`,
and the usual `path`, `kind` and file `sha256`. At most one history per subject. Do not copy
the race into its history. Unedited records need no history. Private registration files are excluded.

### History version 1

A history is a JSON object with `orr` set to the original record version (`"0.4"` through `"0.10"`), `kind: "history"`, `version: 1`, `base` (original
record fingerprint) and `revisions` in append order. This is a linear history. The parent is the
preceding revision ID, or `base` for the first change. The head of an empty history is its base.
Order comes from the array, even if the clocks of two operators disagree.

Each revision contains `id`, `by` (public author or role), `at` (UTC timestamp ending in Z),
`action`, `reason` and a nonempty `changes` array. Optionally include `source` (text evidence
reference) and a lap `target` with session, heat and participant IDs and zero-based lap array
`index`. For reassignment include destination `to` and `toIndex`. An `undo` action also names the
earlier revision in `undo`. Reverting is a new revision. It preserves the previous history.
A correction can change several fields atomically. A split of one interval into two might store
this single inverse change:

```json
{
  "path": [
    "sessions",
    0,
    "heats",
    0,
    "entries",
    0,
    "laps"
  ],
  "at": 1,
  "remove": 2,
  "restore": [
    36.84
  ]
}
```

Starting at the current record, walk revisions newest to oldest. Apply each revision's inverse
changes in array order. A path is a nonempty array of literal object keys and zero-based numeric
array indexes. Only follow the document's own properties. No expression evaluation or implicit
object creation. Paths refer to this exact revision, never another copy or a reordered list.

- With `at`, the path selects an array. Replace `remove` elements starting at `at` with the items
  in `restore`. Both numbers are nonnegative integers. No out-of-bounds access.
- Otherwise `restore: [value]` restores the member or existing array slot. `restore: []` removes
  a newly added object member. A missing member and a null value are distinct.
- Record kind and stable event, registry or calendar/season identity must remain the same. An undo may conflict
  with later changes. Resolve such conflicts before appending a correction.

### Integrity and publication

For JSON fingerprints, use SHA-256 of compact UTF-8 JSON with ECMAScript primitive serialization,
recursively sorted object keys in UTF-16 code unit order and unchanged array order. Use interoperable
JSON values, unique object keys and lowercase hexadecimal digests. The base fingerprint covers the
original record. Each revision ID is the fingerprint of
`{"parent": previousID, "content": fingerprint(resultingRecord), "entry": revisionWithoutId}`.
File checksums in the collection still cover the exact file bytes.

Verify the manifest, file checksums and head, verify each revision against its resulting document
before applying its inverse changes, then verify the base. Check that the recovered original
record has the version named in the history, even if later revisions upgraded the format. A missing or damaged link invalidates
the history. A trusted external head is needed to detect replacement with a different valid chain.
Fingerprints do not authenticate authors. Publishing the current record and publishing the full
history are separate decisions. Review displaced values, evidence and author labels for privacy.

A revision describes an edit to a record. A heat rerun still uses the race control model.
A revised published classification still uses `supersedes` where the source gives both orders.
Keep a different reading of unchanged evidence in an interpretation. A later correction does
not retroactively change which competitors actually started a heat.
