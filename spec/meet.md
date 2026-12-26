# One race, three ways to work with it

[Guide](guide.md) · [Full record](orr.md) · [JavaScript](javascript.md)

## One finish board

A club has the order on the noticeboard and no lap data. Save this as
`dock.orr.json` and open it in the [viewer](../viewer/viewer.html).

```json
{
  "orr": "0.14",
  "name": "Dock Sprint",
  "date": "2026-12-12",
  "published": true,
  "results": [
    {
      "position": 1,
      "callsign": "Kite"
    },
    {
      "position": 2,
      "callsign": "Finch"
    }
  ]
}
```

The [compact schema](../schema/finish.schema.json) requires `orr` and a nonempty `results` array. Optional keys are `kind`
(`race`), `id`, `name`, `date`, `sport`, `sources`, `note`, `evidence` and `published` (default false).
Mark a result published only when you know an organizer issued it.
If the only photo shows places three to five, retain those places and add
`"evidence": {"results": {"coverage": "partial"}}` alongside `results`.
This [coverage](catalogue.md#when-only-part-of-a-table-survives) travels with the finish classification.

Each row needs a name, callsign or stable `ref`, and a `position` or `status`. It may also
include `lap_count`, `total_time` in seconds, `points` and `note`. From 0.14 a row can
also include `gap` and `interval`. Equal places are ties.
A missing position stays missing. The full record defines the same values and statuses.

## The full race

`read` and `normalize` expand each row to one participant and one entry in the
`finish` classification. See [where notes and evidence go](orr.md#versions-required-keys-and-extensions).
Participant IDs are `p1`, `p2` and so on in file order.
Equal names stay separate. A repeated racer reference is an error. An omitted event ID
becomes `local` for this file. Assign an explicit event ID before combining races.
`write` preserves the form passed to it. Use the expanded form when adding
sessions, classes, official decisions, extensions or revisions. Never mix both forms.

## A meet directory or ZIP

Keep the full race as one file until separate sessions are useful. In the meet
layout a collection manifest describes one race. The same files work in a folder
and a ZIP. Each piece is ordinary UTF-8 JSON.

```text
collection.orr.json
event.orr.json
participants/1.orr.json
classes/1.orr.json
sessions/1.orr.json
sessions/2.orr.json
classifications/1.orr.json
```

The manifest uses the race’s `orr` version (0.6 through 0.14), `kind` collection, `layout` meet and the event ID
as `id`. Each member of `files` gives a `path`, `kind` part, `section` and lowercase
`sha256` of the exact bytes. The two required sections are the event header
and participants. The header contains the full race's remaining properties including
`orr` and `event`. Array sections hold arrays, even for one item.

Sections are participants, classes, courses, sessions, progressions, brackets,
classifications, protests, rulings, ratings and organizations. The event header
is `event.orr.json`. Each array section uses `section/1.orr.json`. Sessions can
span multiple parts, numbered consecutively from 1 in manifest order. Members
are fragments and can reference other parts of the same race.

By default, each session contains its heats inline. The manifest can omit
`partition` or set it to `"session"`. Use `chunkSize` to group several sessions
in a file. The default is one session per file.

## One file per heat

Use `{ partition: "heat" }` when a reader needs one heat or a timekeeper
regularly corrects individual laps. A correction to a single lap changes the
bytes of just that heat and the manifest, provided all other data stays the
same. A change to an official order also changes the part holding that order.

For example, a qualifying session with two heats and a final with one heat
could have these files.

```text
collection.orr.json
event.orr.json
participants/1.orr.json
sessions/1.orr.json
sessions/1/heats/1.orr.json
sessions/1/heats/2.orr.json
sessions/2.orr.json
sessions/2/heats/1.orr.json
```

The manifest declares `"partition": "heat"`. A session fragment replaces
`heats` with the heat IDs in their original order. For example, the first
session file could contain this array.

```json
[
  {
    "id": "q",
    "kind": "qualifying",
    "heat_ids": [
      "q-r1h1",
      "q-r1h2"
    ]
  }
]
```

- Omit `heat_ids` if the source session omitted `heats`. Preserve an empty
  `heats` array as `"heat_ids": []`. Inline heats and separate heat files
  cannot be mixed. An assembled race always uses the normal session format.
- Each heat file holds **one heat object**. Its manifest entry has the usual
  `path`, `kind: "part"` and `sha256`, plus `section: "heats"`, `session`
  (session ID) and `heat` (heat ID). The pair uniquely identifies the heat.
  Different sessions may each have a heat called `h1`.
- Use `sessions/N/heats/H.orr.json`. Count `N` from 1 across **all sessions**,
  including those without heats, regardless of `chunkSize`. Count `H` from 1
  within the session. IDs never form part of the path. Reordering sessions
  or heats can change their paths.
- List heat parts in session order, then heat order. Every ID in `heat_ids`
  must match exactly one listed heat in the same order, with the same ID
  inside the file. Missing, duplicate or unreferenced heats are errors.

## Read a heat or assemble the race

```js
import { read, splitMeet, openMeet, writeMeet } from "open-race-record/data";
import { readFile } from "node:fs/promises";

const root = import.meta.resolve("open-race-record/package.json");
const file = new URL("examples/drone-qualifying-double-elim.orr.json", root);
const race = read(await readFile(file));
const files = await splitMeet(race, { partition: "heat" });
const meet = await openMeet(path => files.get(path));
const heat = await meet.heat("q", "q-r1h1");
console.log(heat.name, heat.entries.length);
const complete = await meet.assemble();
const bytes = await writeMeet(complete, { partition: "heat", chunkSize: 4 });
```

`meet.heat(sessionId, heatId)` works in both layouts. With separate heats,
the loader reads just the manifest and the requested heat. With inline heats
it searches the session files. An unknown pair rejects the request.
`meet.part(path)` returns a copy of the stored fragment, so a session file
can contain `heat_ids`. Call `meet.assemble()` for the complete record.

For incremental storage, split the corrected record with the same options
and compare the two manifests by path and digest. Store changed parts first,
then switch to the new manifest together. Keep prior versions of parts needed
by older manifests. The library returns bytes to the caller. It does not
write to disk or synchronize them. Use a ZIP to transfer the whole meet.

Pass a map of file bytes, a loader returning bytes, or ZIP bytes to `openMeet`.
A loader reads just the manifest and requested parts. ZIP input expands in memory.
All forms limit the collection to 4,096 files including the manifest and 64 MiB
expanded. If the heat count would exceed the file limit, keep heats inline.
The loader
verifies each part before returning a copy. Assembly validates the complete race,
including references across files. The offline viewer checks parts and displays the
assembled record. Use the library for full validation. Checksums detect changes
relative to the supplied manifest. They cannot establish who wrote it.

Keep [correction trails](changes.md) and original timer
exports in private storage. A meet contains the selected record only.
