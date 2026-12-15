# Open Race Record (ORR)

Open Race Record is an open JSON format for sharing and archiving race results. A single file
can hold just the published finish order or every heat, lap and decision behind it. A season
can link those races and show how they count toward different competitions.

You can read and write ORR in any language. This repository includes the specification,
JSON schemas, a browser viewer and a JavaScript library with a command-line validator.

**[Read the guide](https://robertgentel.github.io/open-race-record/spec/guide.html)** ·
**[Open the race demo](https://robertgentel.github.io/open-race-record/demo/?src=../examples/valley-open.orr.json)** ·
[Format reference](https://robertgentel.github.io/open-race-record/spec/orr.html) ·
[JavaScript API](https://robertgentel.github.io/open-race-record/spec/javascript.html) ·
[JSON schemas](https://github.com/robertgentel/open-race-record/tree/main/schema) ·
[GitHub repository](https://github.com/robertgentel/open-race-record)

## Try a race

In the Valley Open demo, River flew three qualifying runs. The [rules](https://robertgentel.github.io/open-race-record/demo/?src=../examples/valley.rules.orr.json)
allow two attempts. Why was there a third run?

1. Expand **Timed qualifying**. In heat `h1`, the timer recorded three nine-second laps for River.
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

You can also [open your own file](https://robertgentel.github.io/open-race-record/viewer/viewer.html).
Local files stay in your browser. For offline use, open `demo/index.html` from a checkout
and follow the [local guide](spec/guide.md).

## One board or an entire weekend

A [simple finish board](https://robertgentel.github.io/open-race-record/demo/?src=../examples/club-sprint.orr.json)
needs just the results and the information you have about the event. Keep a large meeting
in [separate files](spec/meet.md) if you want to load sessions individually. Both forms
produce the same race structure for analysis.

## What can I record?

| Starting point | Example |
|---|---|
| Only the finish board survived | [Record two finishers](spec/guide.md#record-a-result) and leave the lost lap times out. |
| A race has several stages | Follow a racer through [qualifying and elimination](https://robertgentel.github.io/open-race-record/demo/?src=../examples/drone-qualifying-double-elim.orr.json) or [a promotion to a higher main](https://robertgentel.github.io/open-race-record/demo/?src=../examples/rc-mains-bump-ups.orr.json). |
| Teammates take turns | Track [relay legs](https://robertgentel.github.io/open-race-record/demo/?src=../examples/fpv-team-relay.orr.json) or [driver changes and pit stops](https://robertgentel.github.io/open-race-record/demo/?src=../examples/sim-endurance.orr.json). |
| Two tracks feed one leaderboard | See [how to merge results when the same racer wins on both tracks](https://robertgentel.github.io/open-race-record/demo/?src=../examples/rules/rank-merge.rules.orr.json). |
| A calculation disagrees with the official result | [Keep both orders](spec/guide.md#when-the-record-changes) and identify who produced each one. |
| Someone corrects a transcription error | [Save the original and the correction](spec/javascript.md#optional-revision-history) in a private revision history. |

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

## JavaScript quick start

Package 0.6.0 supports [compact finish boards](examples/club-sprint.orr.json) and
[modular meet files](spec/meet.md). Use `"orr": "0.6"` for new records.
Older records and rule editions keep their original version markers.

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
[Embed the viewer](viewer/README.md#embed-a-race) ·
[Validate a batch](spec/javascript.md#check-files) ·
[Read and write season ZIPs](spec/javascript.md#season-zips)

## Kinds of file

| Kind | What it holds | Tool support |
|---|---|---|
| [race](spec/orr.md#the-race-file) | One event, from the plan to the results | Schema, readers and viewer |
| [season](spec/seasons.md) | Rounds, series and their standings | Schema, readers and viewer |
| [catalogue](spec/catalogue.md) | A race index with sources, evidence and gaps | Schema, readers and viewer |
| [rules](spec/rules.md) | A rule edition with sources and worked tests | Schema, readers and viewer |
| [interpretation](spec/orr.md#interpretation-files) | An attributed reading of a race or season | Schema, readers and viewer |
| [entries](spec/orr.md#entering-and-registration) | Private registration, payment and check-in records | Schema and readers. Keep private. |
| [collection](spec/orr.md#collections-many-files-as-one) | A manifest of related files | Season, meet and history ZIP helpers |
| [racers](spec/orr.md#racers-files) | Racer identities, merges and splits | Schema, readers and revision history |

## Contributing

If a real race is hard to describe, [open an issue](https://github.com/robertgentel/open-race-record/issues)
with the smallest example that shows the problem. Include the result you expected and any
validation messages. Remove private registration details and unpublished history before sharing.

### Working on ORR

- Run `npm ci` and `npm test`. Use `npm run check:package` to test the installed package, CLI and documentation examples.
- Edit [the demo template](https://github.com/robertgentel/open-race-record/blob/main/tools/demo.html.in) and run `npm run demo` after changes to examples, viewer assets or history support.
- After changing [measures](schema/measures.json) or [validation checks](schema/checks.json), run `npm run sync` followed by `npm run demo`.
- Edit [the profile definitions](https://github.com/robertgentel/open-race-record/blob/main/tools/build-profiles.js) and run `node tools/build-profiles.js` to rebuild the competition schema.
- See the [changelog](CHANGELOG.md) for release details.

### Road to 1.0

- Add schema validation for standalone collection manifests.
- Test the [rules specification](spec/rules.md) against more formats and independent implementations.
- Let races and seasons reference shared class definitions.
- Build converters for timing systems and results pages in separate repositories.
- Cover every supported format with an example, including files from independent organizers or timing systems.

## Licence

The [Apache License 2.0](LICENSE) covers the specification, schemas, tools and viewer.
Race files written in ORR belong to whoever writes them.

---

<sub>Created by [Robert Gentel](https://github.com/robertgentel) with the support of [MadLab](https://madlab.com),
for [RaceRank](https://github.com/MadLab/RaceRank) and [RaceRank Lab](https://github.com/MadLab/RaceRank-Lab).</sub>
