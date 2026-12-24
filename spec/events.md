# Group races into an event

[Format reference](orr.md) · [Schema](../schema/event.schema.json) · [Harbor Festival files](../examples/harbor-festival/festival.event.orr.json) · [Migration](migration.md)

An event is an occasion with its own identity. Announce it before the program
exists, group races as they become known, or describe a festival spread across
several weekends. A single race can always stand alone.

## Choose the record

| Situation | Record |
|---|---|
| Qualifying one weekend and finals the next, with one result | One race with dated sessions |
| Open and Spec share heats or a timing record | One race with classes |
| Open and Spec were archived independently | An event referring to both races |
| Two independent Open races on Saturday and Sunday | An event referring to both races |
| A festival includes a cup with its own program and a separate relay | A parent event referring to the cup event and the relay race |
| Points accumulate across rounds | A [season and its series](seasons.md) |
| Some results are still missing | Track gaps in a [catalogue](catalogue.md) |
| Send several files together | A [collection](orr.md#collections-many-files-as-one) |

A [meet](meet.md) can partition a single race. Keep existing race files,
including their class and division structure, when grouping them. A day heading
can come from dates. Create a child event when the occasion has its own identity.

## Harbor Festival

The cup runs on June 6 and 13. The relay runs on June 20. The outer program
lists the cup first. Each child retains its own organizer's results.

```json
{
  "orr": "0.11",
  "kind": "event",
  "id": "festival",
  "name": "Harbor Festival",
  "date": "2026-06-06",
  "date_end": "2026-06-20",
  "members": [
    {
      "kind": "event",
      "id": "cup",
      "name": "Harbor Cup"
    },
    {
      "kind": "race",
      "id": "relay",
      "name": "Team Relay"
    }
  ]
}
```

Follow [Harbor Cup](../examples/harbor-festival/cup.event.orr.json) to
[Open Sprint](../examples/harbor-festival/sprint.orr.json) and
[Open Final](../examples/harbor-festival/final.orr.json), then return to
[Team Relay](../examples/harbor-festival/relay.orr.json).

## Record rules

- Require a supported `orr` version of 0.10 or later, `kind` set to `"event"`, a stable `id` and
  a display `name`. Both strings must contain a non-whitespace character.
  Omit `members` or use an empty array for an event with no known races.
- Optional `date` and `date_end` are the first and last local calendar dates.
  From ORR 0.14 each can be [a year or a month alone](orr.md#partial-dates).
  An end requires a start and must be on or after it. No maximum span or
  continuity requirement applies. A start alone asserts no end. Use an IANA
  `timezone` when known. Child dates stand independently. Never silently
  assign dates to children or reject a rescheduled race outside the original span.
- Optional `description`, `sport`, `organizer`, `venue`, `city`, `country`,
  `url`, `sources`, `videos`, `entry` (public entry information) and `note`
  describe the occasion. Keep private sign-ups separate. Event-wide
  [rulings](orr.md#rulings) must use `scope.whole: true`. File rulings about
  a specific result in the race. Extensions follow the usual declaration rules.
- Each member gives `kind` (`race` or `event`) and `id`. Optional `name` is
  the program label. The target retains its own name. Resolve by exact kind
  and ID within the supplied set. A race uses its existing `event.id` (the
  explicit `id` on a compact finish). An event uses its top-level `id`.
  The two namespaces are independent. Never join by date, title, external
  timing ID, filename or URL. Existing references in seasons, registries
  and entries keep targeting races.
- Follow members in array order, expanding each nested event in place.
  An event must never reach itself or reach the same race or child event
  twice, even by different paths. Independent programs can refer to the same
  race. Counting results across programs requires deduplication by race ID.
  Membership creates no points, extra start, combined order or rating.
- A standalone file describes references without requiring their targets.
  When checking loose files together, check the links available locally.
  A complete collection must resolve each reference exactly once. Include
  child documents in the same package or in a self-contained nested collection.
  A nested collection has to verify independently. [ORR History](changes.md) can preserve corrections to an event separately.
  A catalogue entry without a race file cannot satisfy a race reference.
- The manifest's path, kind, ID and SHA-256 bind each included file. Keep one
  current record per referenced identity. Use correction trails to recover earlier versions.
  Moving a file changes its manifest path. Correcting it changes its digest.
  Neither operation requires editing its parent or its siblings.

## Try it

From a checkout with dependencies installed, run the following commands.

```sh
node tools/orr.js collection pack examples/harbor-festival harbor.zip --id harbor
node tools/orr.js collection verify harbor.zip
node tools/orr.js event races festival harbor.zip
```

The last command prints `["sprint", "final", "relay"]`. Open that ZIP in the
[viewer](../viewer/viewer.html) to follow the program offline. For a flat
presentation, use the same order from JavaScript.

```js
import {verifyCollection, eventRaces} from "open-race-record/tools";

const {records} = await verifyCollection("harbor.zip");
const races = eventRaces("festival", records.values());
console.log(races.map(race => race.event.id));
```

The reference reader checks the complete set and returns normalized race
records. Unknown or ambiguous targets, cycles and repeated paths are errors.
Use the original bytes when copying a verified file into another package.
