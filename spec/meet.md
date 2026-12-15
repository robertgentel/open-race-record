# One race, three ways to work with it

[Guide](guide.md) · [Full record](orr.md) · [JavaScript](javascript.md)

## One finish board

A club has the order on the noticeboard and no lap data. Save this as
`dock.orr.json` and open it in the [viewer](../viewer/viewer.html).

```json
{
  "orr": "0.6",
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
include `lap_count`, `total_time` in seconds, `points` and `note`. Equal places are ties.
A missing position stays missing. The full record defines the same values and statuses.

## The full race

`read` and `normalize` expand each row to one participant and one entry in the
`finish` classification. Participant IDs are `p1`, `p2` and so on in file order.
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

The manifest declares `orr` 0.6, `kind` collection, `layout` meet and the event ID
as `id`. Each member of `files` gives a `path`, `kind` part, `section` and lowercase
`sha256` of the exact bytes. The two required sections are the event header
and participants. The header contains the full race's remaining properties including
`orr` and `event`. Array sections hold arrays, even for one item.

Sections are participants, classes, courses, sessions, progressions, brackets,
classifications, protests, rulings, ratings and organizations. Only sessions can
span multiple parts. Files use contiguous indices starting at 1 in manifest order.
Load the header from `event.orr.json`. A section uses `section/index.orr.json`.
Members are fragments and can reference other parts of the same race.

```js
import { read, splitMeet, openMeet, writeMeet } from "open-race-record/data";
import { readFile } from "node:fs/promises";

const root = import.meta.resolve("open-race-record/package.json");
const file = new URL("examples/drone-qualifying-double-elim.orr.json", root);
const original = read(await readFile(file));
const race = { ...original, orr: "0.6" };
const files = await splitMeet(race);
const meet = await openMeet(path => files.get(path));
const [firstSession] = await meet.part("sessions/1.orr.json");
console.log(firstSession.id);
const complete = await meet.assemble();
const bytes = await writeMeet(complete, { chunkSize: 4 });
```

The example makes a 0.6 copy of a bundled 0.5 race. It leaves the original file untouched.
With a 0.6 file of your own, use the result of `read` directly.

Pass a map of file bytes, a loader returning bytes, or ZIP bytes to `openMeet`.
A loader reads just the manifest and requested parts. ZIP input expands in memory.
Both forms limit the collection to 4,096 files and 64 MiB expanded. The loader
verifies each part before returning a copy. Assembly validates the complete race,
including references across files. The offline viewer checks parts and displays the
assembled record. Use the library for full validation. Checksums detect changes
relative to the supplied manifest. They cannot establish who wrote it.

Keep [revision histories](orr.md#optional-revision-bundles) and original timer
exports in private storage. A meet contains the selected record only.
