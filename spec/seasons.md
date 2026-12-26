# Organizations, leagues, seasons and series

[Start here](guide.md) · [Season reference](orr.md#seasons) · [Harbor season JSON](../examples/harbor.season.orr.json) · [Open the example in the demo](https://robertgentel.github.io/open-race-record/demo/?src=../examples/harbor.season.orr.json)

**An organization is the club, association or other entity that runs a league.**
The **league** is the competition it operates. The two can share a name.
A club can run two leagues. Two clubs can run one league together. If another club takes
over in January, the league and the season can both continue.

Try **Overlapping series** in the demo. The example uses ORR 0.5. For existing 0.4 files, see the [migration guide](migration.md).

## Which thing am I describing?

| Question | Concept | Harbor example |
|---|---|---|
| Who ran it? | **Organization** | East Pier Club until December, West Pier Club from January |
| What did they operate? | **League** | Harbor League, which continues through the handover |
| Which schedule repeats? | **Calendar** | Harbor Nights, the league's evening races |
| Which edition of the calendar? | **Season** | Winter 2026–27, from December to February |
| Which rounds belong together? | **Series** | Pier Cup uses rounds 1 and 2. New Year Series uses 2 and 3. |
| Where does an event fit on the calendar? | **Round** | Round 2 counts twice in the Pier Cup and once in the season |
| What happened that day? | **Race** | Kite won the Dock Sprint on 9 January |

A **championship** awards a title. A practice series or a set of qualifiers may never
award one. Add a champion only when the title is established. A **class** describes
who competes together. Two series can use the same Open class and score it differently.

To share just the standings, use a [standalone leaderboard](leaderboards.md).
The same entries preserve dropped scores, point adjustments and ties. To preserve every printed cell, use the [published standings columns](orr.md#published-standings-columns).

## Follow one finish

In the [Dock Sprint race](guide.md#record-a-result), Kite finished first. Find
`harbor-jan` in the [season file](../examples/harbor.season.orr.json). It identifies
the race for round `r2`. Both series point to that round. Nobody has to copy the race.

| Competition | Opener | Dock Sprint | Invitational | Kite's total |
|---|---:|---:|---:|---:|
| Harbor Nights season | 1 | 3 | 1 | **5** |
| Pier Cup | 6 | 10 × 2 | Outside the cup | **26** |
| New Year Series | Outside the series | Open to all | Top two from Pier Cup | No points table |

Finch takes the season 7–5. Kite takes the cup 26–22. Both tables are official.
The cup's double points apply only to the cup. The New Year Series uses the cup result
to decide invitations. No points carry over.

The race calls Kite `p2`. The season calls Kite `b`. In this fictional example the club
confirmed the match. A real importer needs that evidence or a common verified participant
reference. Matching event IDs alone tells you nothing about participant identity.

## Start small

This is a complete calendar for a club that has announced one date. The race can get
its event ID later. The season can end when the club announces a final.

```json
{
  "orr": "0.11",
  "kind": "season",
  "calendar": {
    "id": "club-nights",
    "name": "Club Nights"
  },
  "season": {
    "id": "autumn",
    "start": "2026-10-01"
  },
  "rounds": [
    {
      "id": "opener",
      "date": "2026-10-03",
      "status": "planned"
    }
  ]
}
```

Every 0.7 season file needs a **`calendar`** object to identify the recurring schedule. Its ID and
`season.id` form the stable archive key, here `club-nights/autumn`. Keep them stable
when the operator changes. **`series`** is an optional list of named series
*inside* this season. The current reader can also open earlier files. A league with just one calendar
can use the same name for the league and calendar.

A season's `start` and `end` and a round's `date` can be [a year or a month alone](orr.md#partial-dates) from ORR 0.14.

| Situation | What to record |
|---|---|
| One standalone race | A race file. No league, season or series is required. |
| Six weeks of races with one table | A season with rounds and standings. Leave out the optional series list. |
| A rolling schedule with no known end | Give the calendar an edition ID and omit `end`. An absent date makes no claim about a reset. |
| Two overlapping seasons | Separate files with distinct identities. Both can point to the same race. |
| Two clubs with one public name | Preserve the printed name. Use distinct organization IDs only when you know they are different entities. |
| Two leagues sharing an event | Reference its event ID from each league's season file. Each keeps its own scoring. |
| A trophy for one division | Set `class` and `division` on the standings and champion. A season can also have an overall table for that class. |

Dates describe the period. There is no January reset, required duration or rating decay
implied by a season boundary. An undated operator has unknown dates. An omitted operator
means the record makes no claim about who ran the league.

## Write the relationships

The following rules define the optional fields on a season file. The
[season schema](../schema/season.schema.json) defines their JSON shapes.

### League operators

- Put each known entity once in `organizations`. Use its local ID in `league.operators[].org`.
  An organization can keep its actual kind, such as `club` or `federation`, while acting as an operator.
- `league` needs an `id` and `name`. Reuse a stable league ID across editions of the same league.
  Its optional `operators` list can record successive or joint operators. Each interval uses optional
  inclusive dates `from` and `until`. The last day cannot precede the first. Overlap is allowed.
- `scoring.eligibility` records who the published rules let count: `min_rounds` started,
  `members_only`, `residents_only` (the region belongs in `note`) and a required `licence`.
  It describes the rule. No reader removes a racer from a published table because of it.
- `calendar.organizer` can retain the original printed credit. A label alone does not establish a
  relationship to an organization. The host of one event can differ from the league operator.

### Series within the season

- Each item in `series` needs a unique local `id`, a `name` and a `rounds` list.
  Each member names a calendar round by `round`. Use the **round ID**, even for a planned
  round without an event. A round can appear once per series and in any number of series.
  An empty list means no rounds are listed. It never selects the entire calendar.
- Membership order is the series order. The calendar supplies dates, status and the race
  reference. Optional membership `weight` and `must_count` apply only here. For ordinary
  scoring their defaults are 1 and false. Season-wide multipliers and required rounds do
  not carry into a series. A cancelled round stays visible on the calendar.
- Optional `classes` selects IDs from the season's class list. With no filter, use the
  classes available at each round. A filter cannot create a result for a class that did
  not race. Series tables must stay within the selected classes and rounds, including
  `after_round`, `by_round` and `dropped`.
- A series may have its own `scoring`, [rule reference](rules.md#checking-references),
  `standings`, `ratings` and `champions`, using the same shapes and participant IDs as the
  season. Nothing is inherited from the season's tables or scoring. Missing scoring can
  mean the rules were lost. Preserve any surviving results.
- Optional `uses` lists IDs of **earlier series in the array** whose results are inputs.
  This prevents circular dependencies. Explain the purpose in `note`. Record the rule and
  evidence for any actual selection or carryover separately. A link alone awards no
  invitation or points. Use [stages](rules.md#multiple-stages) to describe calculation steps.

### Common mistakes

| Symptom | Check |
|---|---|
| A cup references an unknown round | Use `r2`, the calendar key, in place of `harbor-jan`, the event key. |
| A double win is worth 40 instead of 20 | `by_round` already holds the awarded points. Do not multiply it again. |
| A cup contains a dropped round from the full season | Check each table against its own membership list. |
| A reader shows one table instead of two | Check support for `series` before claiming a complete replay. |
| A result differs from a calculation | Keep both and [check the evidence](guide.md#when-the-record-changes) before assigning a reason. |
