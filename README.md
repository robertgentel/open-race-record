# Open Race Record (ORR)

Open Race Record is an open JSON format for sharing and archiving races. A record can
hold a finish order or every heat, lap and ruling from a race weekend. The viewer
turns that same file into a page you can explore, embed or save offline.

**[See ORR in action on FPVRank](https://fpvrank.com/)** · [Browse drone races](https://fpvrank.com/races/) and follow a pilot from a race result to their history and world ranking.

## [Open the race demo](https://robertgentel.github.io/open-race-record/demo/?src=../examples/pacific-cup.orr.json) · [Explore the viewer gallery](https://robertgentel.github.io/open-race-record/viewer/components.html) · [Read the documentation](https://robertgentel.github.io/open-race-record/spec/guide.html)

[Which field should I use?](spec/which-field.md)

Who won, who qualified first and who flew the fastest three laps? At the fictional
**Pacific FPV Cup**, three different pilots did. Choose Open, sort by speed or
follow a finish back to the heat and its lap times. Switch to Spec to see two
divisions share a final. [How to present a race](spec/presentation.md)

[![Pacific FPV Cup Open results with qualifying, highest heat, finish points and speed in one table](assets/race-demo.png)](https://robertgentel.github.io/open-race-record/demo/#pacific-cup/open)

Follow an [FPV team relay](https://robertgentel.github.io/open-race-record/viewer/components.html#race),
explore a [racer profile](https://robertgentel.github.io/open-race-record/viewer/components.html#profile)
or trace a [rating over time](https://robertgentel.github.io/open-race-record/viewer/components.html#history).
Each example includes the data, code and a working HTML download.

**[Open your own file](https://robertgentel.github.io/open-race-record/demo/)** ·
[Format reference](https://robertgentel.github.io/open-race-record/spec/orr.html) ·
[Core requirements](https://robertgentel.github.io/open-race-record/spec/core.html) ·
[JavaScript API](https://robertgentel.github.io/open-race-record/spec/javascript.html) ·
[JSON schemas](https://github.com/robertgentel/open-race-record/tree/main/schema) ·
[GitHub repository](https://github.com/robertgentel/open-race-record)

## Try a race

[Open the Valley Open example](https://robertgentel.github.io/open-race-record/demo/?src=../examples/valley-open.orr.json) and follow River through qualifying at the Valley Open. River flew three runs. The [rules](https://robertgentel.github.io/open-race-record/demo/?src=../examples/valley.rules.orr.json)
allow two attempts. Why was there a third run?

1. Find **Timed qualifying**. In heat `h1`, the timer recorded three nine-second laps for River.
2. Choose **JSON** and find `"status": "refunded"`. After a timing fault, the director ruled
   that the first run would not count toward the limit. The file preserves both the laps and the ruling.
3. Choose **Download JSON**, change River’s callsign and drop the file back into the viewer.
   The heat still points to the same participant by ID.

Here is River’s entry in the first heat. The `participant` field points to River’s ID in the
[race file](examples/valley-open.orr.json). Times are in seconds. The `holeshot` is the time from
the start signal to the first crossing, recorded separately from the laps.

```json
{
  "participant": "a",
  "holeshot": 1,
  "laps": [
    9,
    9,
    9
  ],
  "attempt": {
    "sequence": 1,
    "status": "refunded",
    "reason": "Director voided this run after a timing fault"
  }
}
```

Local files stay in your browser. For offline use, open `demo/index.html` from a checkout
and follow the [local guide](spec/guide.md).

## One board or an entire weekend

A [simple finish board](https://robertgentel.github.io/open-race-record/demo/?src=../examples/club-sprint.orr.json)
needs just the results and the information you have about the event. Keep a large meeting
in [separate files](spec/meet.md#one-file-per-heat) to load one session or heat at a time. Both forms
produce the same race structure for analysis.

## What can I record?

| Starting point | Example |
|---|---|
| Only the finish board survived | [Record two finishers](spec/guide.md#record-a-result) and leave the lost lap times out. |
| Pro and Sport share a final in Open and race separately in Stock | [See both formats in one race](https://robertgentel.github.io/open-race-record/demo/?src=../examples/class-divisions.orr.json) and [record divisions](spec/orr.md#divisions). |
| Your club runs its own version of Chase the Ace | [Start from a standard format](spec/formats.md) and record your own win target and tie-breaks. |
| A race has several stages | Follow a racer through [qualifying and elimination](https://robertgentel.github.io/open-race-record/demo/?src=../examples/drone-qualifying-double-elim.orr.json) or [a promotion to a higher main](https://robertgentel.github.io/open-race-record/demo/?src=../examples/rc-mains-bump-ups.orr.json). |
| Teammates take turns | Track [relay legs](https://robertgentel.github.io/open-race-record/demo/?src=../examples/fpv-team-relay.orr.json) or [driver changes and pit stops](https://robertgentel.github.io/open-race-record/demo/?src=../examples/sim-endurance.orr.json). |
| Two tracks feed one leaderboard | See [how to merge results when the same racer wins on both tracks](https://robertgentel.github.io/open-race-record/demo/?src=../examples/rules/rank-merge.rules.orr.json). |
| A racer or team wants to share their results | Open [the Riverside profile](https://robertgentel.github.io/open-race-record/demo/?src=../examples/riverside.profile.orr.json) or [write a profile](spec/profiles.md). |
| A calculation disagrees with the official result | [Keep both orders](spec/guide.md#when-the-record-changes) and identify who produced each one. |
| Someone corrects a transcription error | [Send a guarded correction](spec/changes.md) or keep a replayable trail. |

All [example files](https://github.com/robertgentel/open-race-record/tree/main/examples) are fictional.
See [format coverage](spec/orr.md#coverage-racing-formats-and-whether-orr-holds-them) for more racing formats.

## How races fit into a season

In the [Harbor League example](https://robertgentel.github.io/open-race-record/demo/?src=../examples/harbor.season.orr.json),
Finch wins the season 7–5. Kite wins the Pier Cup 26–22. Both results are official.
The cup uses just the first two rounds and awards double points for the second.

An **organization** is the club or association in charge. A **league** is the competition
it operates. In Harbor, a different club takes over in January. The league continues.

A **season** is one edition of a calendar. Harbor’s winter season runs from December to
February. A **series** groups rounds within a season. Several series can share a round
and score it differently. A standalone race needs none of this structure.

[Follow one finish through both points tables](https://robertgentel.github.io/open-race-record/spec/seasons.html#follow-one-finish) ·
[Describe a scoring rule](https://robertgentel.github.io/open-race-record/spec/rules.html) ·
[Browse the calculations](https://robertgentel.github.io/open-race-record/spec/competition.html)

[Group races into an event](spec/events.md) without rewriting
their results. In the [Harbor Festival example](examples/harbor-festival/festival.event.orr.json),
a two-weekend cup and a team relay share one program. Each race still opens on its own.
[Keep the original results and calculated rankings together](spec/portable-archives.md)
and check which race revisions each ranking used, even offline.

## JavaScript quick start

The package supports [compact finish boards](examples/club-sprint.orr.json),
[modular meet files](spec/meet.md), [leaderboards](spec/leaderboards.md) and
[racer profiles](spec/profiles.md). Use `"orr": "0.15"` for new records.
The reader supports sporting records from 0.4 through 0.15. The upgrade helper also
reads 0.2 and 0.3 race and season records. Issued rule editions retain their
version markers. [Migration guide](spec/migration.md) · [Reference tools](spec/javascript.md#reference-tools)

With Node.js 22.12 or newer, install the package in your project.

```sh
npm install open-race-record
npx orr-validate --warnings node_modules/open-race-record/examples/valley-open.orr.json
```

If you cloned this repository, run these commands in its root instead.

```sh
npm ci
npm run validate -- --warnings examples/valley-open.orr.json
```

Expect `1 of 1 files pass`. The validator checks the schema and [references such as participant IDs](spec/orr.md#checks-beyond-the-schema).
Errors fail validation. Warnings flag details to review. The validator leaves the file unchanged.

Save this as `race.mjs` in the same directory and run `node race.mjs`.

```js
import { readFile } from "node:fs/promises";
import { read } from "open-race-record";

const root = import.meta.resolve("open-race-record/package.json");
const file = new URL("examples/valley-open.orr.json", root);
const race = read(await readFile(file));
const firstRun = race.sessions[0].heats[0].entries[0];
const racer = race.participants.find(p => p.id === firstRun.participant);

console.log(racer.callsign, firstRun.attempt.status, firstRun.laps.join(", "));
```

The output is `River refunded 9, 9, 9`. The reader validates the record. Your application
decides how to score it.

Check your own files with `npx orr-validate --warnings my-race.orr.json` in a project with
the package installed. In a checkout use `npm run validate -- --warnings my-race.orr.json`.

[Build a results page](spec/javascript.md#build-a-results-page) ·
[Embed a leaderboard](viewer/README.md#leaderboards) ·
[Embed a racer profile](viewer/README.md#racer-profiles) ·
[Embed the viewer](viewer/README.md#embed-a-race) ·
[Validate a batch](spec/javascript.md#check-files) ·
[Read and write season ZIPs](spec/javascript.md#season-zips)

## Write files by hand

Editors that support JSON Schema, such as VS Code and the JetBrains IDEs, can suggest field names
and underline mistakes in `.orr.json` files. The [combined schema](schema/orr.schema.json) covers
every kind of file and picks the right rules from `kind`.

In VS Code, add this to `settings.json`:

```json
{
  "json.schemas": [
    {
      "fileMatch": [
        "*.orr.json"
      ],
      "url": "https://raw.githubusercontent.com/robertgentel/open-race-record/main/schema/orr.schema.json"
    }
  ]
}
```

In a JetBrains IDE, add the same address and file pattern under
Settings > Languages & Frameworks > Schemas and DTDs > JSON Schema Mappings.

The editor checks the schema only. Run `orr-validate` as well to check
[references such as participant IDs](spec/orr.md#checks-beyond-the-schema). Set the schema in the editor,
not in the file: a `$schema` line is not an ORR field, so validation rejects it.

## Send a correction

A timer finds a typo and a lap transcribed incorrectly. Compare the
[original race](examples/ridge-original.orr.json), [the patch](examples/ridge.changes.orr.json)
and [the corrected result](examples/ridge-result.orr.json). The patch checks the
old values before changing anything. A race file needs no history of its own.

[Apply a correction or reverse it](spec/changes.md) · [Replay the complete trail](examples/ridge-trail.orr.json)

## Kinds of file

| Kind | What it holds | Tool support |
|---|---|---|
| [race](spec/orr.md#the-race-file) | One competition, from the plan to the results | Schema, readers and viewer |
| [event](spec/events.md) | Optional groups of independent races or nested events | Schema, readers and viewer |
| [leaderboard](spec/leaderboards.md) | Points standings, qualifying orders and skill ratings | Schema, readers and viewer |
| [profile](spec/profiles.md) | A publishable snapshot of one racer or team | Schema, readers and viewer |
| [season](spec/seasons.md) | Rounds, series and their standings | Schema, readers and viewer |
| [catalogue](spec/catalogue.md) | A race index with sources, evidence and gaps | Schema, readers and viewer |
| [rules](spec/rules.md) | A rule edition with sources and worked tests | Schema, readers and viewer |
| [interpretation](spec/orr.md#interpretation-files) | An attributed reading of a race or season | Schema, readers and viewer |
| [entries](spec/orr.md#entering-and-registration) | Private registration, payment and check-in records | Schema and readers. Keep private. |
| [collection](spec/orr.md#collections-many-files-as-one) | A manifest of related files | Schema, readers and season, meet and collection ZIP helpers |
| [racers](spec/orr.md#racers-files) | Racer identities, merges and splits | Schema, readers and identity checks |
| [changes](spec/changes.md) | One atomic correction across records | Generate, validate, apply and reverse |
| [history](spec/changes.md#validation-reversal-and-history) | Original records and applied changes | Validate and replay offline |

## Contributing

If a real race is hard to describe, [open an issue](https://github.com/robertgentel/open-race-record/issues)
with the smallest example that shows the problem. Include the result you expected and any
validation messages. Remove private registration details and unpublished history before sharing.

### Working on ORR

- Run `npm ci` and `npm test`. Use `npm run check:package` to test the installed package, CLI and documentation examples.
- Edit the templates in `tools/` or the component sources in `viewer/`. Run `npm run demo` to refresh the gallery, file viewer and browser assets.
- After changing [measures](schema/measures.json) or [validation checks](schema/checks.json), run `npm run sync` followed by `npm run demo`.
- Edit [the profile definitions](https://github.com/robertgentel/open-race-record/blob/main/tools/build-profiles.js) and run `node tools/build-profiles.js` to rebuild the competition schema.
- After changing any file ending in `.schema.json`, run `node tools/build-schema.js` to rebuild the [combined schema](schema/orr.schema.json).
- See the [changelog](CHANGELOG.md) for release details and the [release steps](https://github.com/robertgentel/open-race-record/blob/main/docs/releasing.md) to publish one.

### Road to 1.0

The [1.0 roadmap](spec/roadmap-1.0.md) lists what is done, what is still needed and which
decisions are open. Converters for timing systems and results pages belong in separate
repositories, such as [CSV to ORR](https://github.com/robertgentel/csv-to-orr).

## Licence

The [Apache License 2.0](LICENSE) covers the specification, schemas, tools and viewer.
Race files written in ORR belong to whoever writes them.

<!-- repository-footer -->

---

Created by [Robert Gentel](https://madlab.com/is/robertgentel) with support from [MadLab](https://madlab.com).

**Related projects** · [CSV to ORR](https://robertgentel.github.io/csv-to-orr/) · [RaceRank Lab](https://madlab.github.io/RaceRank-Lab/) · [RaceRank](https://github.com/MadLab/RaceRank)
