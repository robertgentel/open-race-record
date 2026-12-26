# A guide to Open Race Record

**[Explore the viewer gallery](https://robertgentel.github.io/open-race-record/viewer/components.html)** · [Format reference](orr.md) · [JavaScript API](javascript.md)

A club has a photo of a finish board. A timekeeper has every lap. A league has a points table
that covers six weekends. Each can make a useful Open Race Record (ORR) file with the evidence
they have. Start with the smallest record that answers your question.

[Which field should I use?](which-field.md) gives eight short examples, from a printed result to a correction.

For independent competitions on the same program, [group races into an event](events.md).

Start with the [Pacific FPV Cup](https://robertgentel.github.io/open-race-record/demo/).
Open a class, then follow a result to a heat. See [Presenting a race](presentation.md) for the recommended layout. Compare the [team relay](https://robertgentel.github.io/open-race-record/viewer/components.html#race),
[season standings](https://robertgentel.github.io/open-race-record/viewer/components.html#standings)
and [racer profile](https://robertgentel.github.io/open-race-record/viewer/components.html#profile).
Select **View code** in the gallery to inspect the JSON or copy an example.

| What do you have? | Start here | What you can show |
|---|---|---|
| A finish board, including one from years ago | [A race](#record-a-result) | The published order |
| A familiar race format or a local variation | [Session formats](formats.md) | The exact settings that applied that day |
| Timing and advancement data | [Sessions and heats](#follow-a-racer) | How each entrant reached the final |
| A large race with many laps | [One file per heat](meet.md#one-file-per-heat) | How to load a single heat and preserve the rest of the race |
| A calendar, a points table or several cups | [A season](seasons.md) | Which races count for each title |
| An official result and a calculated ranking | [Portable archives](portable-archives.md) | Which source revisions produced the ranking |
| Several organizers, championships or labels | [Sporting context](sporting-context.md) | Who issued each designation |
| An archive with gaps | [A race catalogue](catalogue.md) | Which races have records and what is missing |
| A racer or team with results to share | [A public profile](profiles.md) | Their recorded results, ratings and awards across competitions |
| A large racer directory | [Read one racer](javascript.md#read-one-racer) | How to load one identity or share the whole registry |
| One racer using several accounts | [A racer registry](orr.md#racers-files) | How race entries and identity corrections are linked |
| A handbook | [A rules edition](rules.md) | The calculation, its source and worked tests |
| A disagreement or a correction | [Decisions and history](#when-the-record-changes) | What was published, who changed it and why |
| A list of sign-ups or payments | [Private entries](orr.md#entering-and-registration) | Registration status for the organizer |

## Record a result

For a single finish board, try the [compact form](meet.md#one-finish-board).
The longer example below shows how each position links to a participant and a source.

On 9 January, Kite wins the Dock Sprint. Finch finishes second. The organizer posts the order
but the timing computer fails. Save this as `dock.orr.json` and open it in the
[viewer](https://robertgentel.github.io/open-race-record/viewer/viewer.html). Both places are known. No lap time is known.

```json
{
  "orr": "0.14",
  "kind": "race",
  "event": {
    "id": "harbor-jan",
    "name": "Dock Sprint",
    "date": "2027-01-09",
    "sources": [
      {
        "file": "dock-finish.jpg",
        "title": "Organizer's finish board"
      }
    ]
  },
  "participants": [
    {
      "id": "p1",
      "callsign": "Finch"
    },
    {
      "id": "p2",
      "callsign": "Kite"
    }
  ],
  "classifications": [
    {
      "id": "result",
      "kind": "finish",
      "published": true,
      "entries": [
        {
          "participant": "p2",
          "position": 1
        },
        {
          "participant": "p1",
          "position": 2
        }
      ]
    }
  ]
}
```

Read it from the bottom up. The first result points to `p2`. The participant list tells us
`p2` is Kite. The event tells us where that result came from. The order of the participant
list has no bearing on finish places.

- **Unknown** — Omit lost times. Zero seconds would assert a measurement. A missing result
  alone cannot tell you whether someone failed to start.
- **Unnamed** — If the board identifies only car 12, use a local ID such as `car12`.
  Leave the driver's name out. A local key lets two entries refer to the same car in this file.
- **Partial** — If all you have is a witness's recollection of the podium, use an
  [interpretation](orr.md#interpretation-files) with `complete: false` and a source.
  Mark an order as published only when the organizer actually issued it.

The [Harbor season](seasons.md#follow-one-finish) uses this race in two different points tables.
The event ID links the round to the race. Match entrants separately. Local IDs can change
between files and two people may share a callsign. Use verified [external references](orr.md#racers-files)
when available. Hold uncertain matches for review.

## Follow a racer

A **class** identifies a competition, such as Open or Stock. A **division** groups racers
within a class. In [Riverside](../examples/class-divisions.orr.json), Finch enters Pro in
Open and Sport in Stock. Open runs one final and awards both overall and division places.
Stock runs two finals and awards a winner in each division.

A **session** describes a part of the
event, such as qualifying. A **heat** is one run in that session. An **entry** in the heat
records what one participant did on that run. A **classification** records an order, such as
the finish or fastest times. The fastest qualifier can still lose the final.

Open the [Valley Open](../examples/valley-open.orr.json) and follow participant `a` through
qualifying. River flew three heats. The director refunded the first attempt after a timing
fault. Its three recorded laps of nine seconds remain in the file. The attempt status and
reason tell a scorer why it does not consume one of the allowed attempts. Deleting the
laps would make it impossible to audit that call.

| Question | Look in | Example |
|---|---|---|
| What did the timer detect? | [Passes](orr.md#transponders-and-timing-readings) | A crossing can be disputed |
| Which laps did the source record? | [Heat entries](orr.md#entries) | A start crossing may be a holeshot |
| Who advances and why? | [Progressions](orr.md#progressions) and [brackets](orr.md#brackets) | [Bump up from a lower main](../examples/rc-mains-bump-ups.orr.json) |
| Who gets the result when drivers change? | [Team, legs and stints](orr.md#teams-legs-and-stints) | [A shared car](../examples/sim-endurance.orr.json) |
| What counted for the event? | [Classifications](orr.md#classifications) | [Qualifying and elimination](../examples/drone-qualifying-double-elim.orr.json) |
| How strong was a racer estimated to be? | [Ratings](orr.md#ratings) | [Before and after one race](../examples/kart-sprint-ratings.orr.json) |

A **round** needs context. Qualifying round two is part of one race. Round two of a season
is a calendar entry that may point to that entire race. Keep heat details in the race file.

To share one racer’s results across races, put them in a [standalone profile](profiles.md).
The Riverside example pairs Switch’s season record with a separate context for
Slipstream Works. [Example profile](../examples/riverside.profile.orr.json)

## When the record changes

Suppose the handbook says a win is worth ten points and the published table awards eight.
Keep the eight in the published standings. Record the ten in a separate calculation, identify
the rule edition used and explain the difference. A mismatch alone is no evidence of a ruling.

| What happened? | What to keep |
|---|---|
| A calculation gives a different answer | A separate table with `published: false` or an attributed interpretation. Preserve the issued table. |
| The director explicitly grants an exception | An attributed [ruling](orr.md#rulings) with its scope, reason and evidence. Use the relevant attempt, penalty or [protest](orr.md#protests) fields where applicable. |
| A transcription error is confirmed | Correct the record. Keep the previous value and reason with [ORR Changes and History](changes.md) when an audit trail is needed. |
| The organizer changes the points system for future races | A new [rules edition](rules.md#identity-and-evidence). Preserve the earlier edition for earlier results. |

An ORR Changes document answers **what changed in these records?** An interpretation answers **how did someone
read the evidence?** The same race can have multiple interpretations. A change
can correct a spelling error without changing a single result.

## Check and share a file

1. Open the JSON in the [viewer](https://robertgentel.github.io/open-race-record/viewer/viewer.html). Check the names, places and units
   against the source. A page that looks right can still contain a broken reference.
2. In a checkout, run `npm ci` once. Then run
   `npm run validate -- --warnings dock.orr.json`. Follow the reported path and
   [check code](orr.md#checks-beyond-the-schema) back to the offending field.
   For instance, a result for `p3` in the example above refers to a missing participant.
3. For a JavaScript importer, use [read and write](javascript.md#records-and-extensions).
   A rules reference also needs its exact edition for verification. The viewer displays the
   reference, while [resolveRules](rules.md#checking-references) checks the supplied documents.
4. Share the current JSON or a [season bundle](javascript.md#season-zips) with the races
   and rule editions the recipient needs. Keep registration records and revision logs private
   by default. A removed value can still be recovered from a log. Inspect notes, source links
   and the current file for personal information before publishing.

[Apply a correction or replay a trail](changes.md). New files use `"orr": "0.14"`. [Migration guide](migration.md) · [File kinds and tools](../README.md#kinds-of-file)
