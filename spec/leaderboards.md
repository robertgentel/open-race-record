# Leaderboards

[Open the example](../examples/league.leaderboard.orr.json) · [Season standings](seasons.md) · [Viewer components](../viewer/README.md#leaderboards) · [JSON Schema](../schema/leaderboard.schema.json)

A club can share the current points table with its members even when the race files
stay with the organizer. The same standings work inside a season, inside one series
or in a standalone leaderboard.

| What you want to share | Where to put it |
|---|---|
| A year of races and their points | `standings` on the season |
| A cup that counts only selected rounds | `standings` on that series |
| A qualifying order or best times | `classifications` with `kind` set to `qualifying` or `speed` |
| Skill ratings at a particular date | `ratings` with a system, date and entries |
| Just the tables, without a race or season file | A `leaderboard` file containing one or more of the above |

For saved engine output, use [a separate leaderboard per calculation](portable-archives.md#save-one-calculation).
The file can identify its inputs and settings while remaining readable without the engine.

## A points table

Save this as `club.leaderboard.orr.json`. Both racers share first place. Rook
dropped a five-point result. Switch earned 22 points, then received a two-point
penalty. The published totals already include both decisions.

```json
{
  "orr": "0.11",
  "kind": "leaderboard",
  "name": "Evening Cup",
  "participants": [
    {
      "id": "a",
      "callsign": "Rook"
    },
    {
      "id": "b",
      "callsign": "Switch"
    }
  ],
  "rounds": [
    {
      "id": "r1",
      "name": "Opener"
    },
    {
      "id": "r2",
      "name": "Final"
    }
  ],
  "standings": [
    {
      "published": true,
      "after_round": "r2",
      "entries": [
        {
          "participant": "a",
          "position": 1,
          "points": 20,
          "by_round": {
            "r1": 5,
            "r2": 20
          },
          "dropped": [
            "r1"
          ]
        },
        {
          "participant": "b",
          "position": 1,
          "points": 20,
          "by_round": {
            "r1": 12,
            "r2": 10
          },
          "adjustments": [
            {
              "points": -2,
              "reason": "Course penalty",
              "round": "r2"
            }
          ]
        }
      ]
    }
  ]
}
```

## File structure

Supply `orr`, `kind`, `name`, `participants` and at least one table in `standings`,
`ratings` or `classifications`. The file may have an `id` and a `note`. The
[standalone schema](../schema/leaderboard.schema.json) references the existing
season standings and ratings and the existing race classifications.

- Use local IDs for participants, organizations, classes and rounds. Include
  the directories you reference. Each round needs an `id` and may have a `name`
  and `date`, which can be [a year or a month alone](orr.md#partial-dates). The order of `rounds` is the competition order.
- An entrant appears once per table. Tied entrants keep the same place. Record
  any gaps in the positions as supplied by the organizer.
- A team that races as a unit can be a participant with members. For a table
  of organizations, set the table's `scope` to the appropriate grouping, such
  as `team`, and use `org` on its rows. Optional `members` identify contributors.
- Use `class` and `division` on each separate order. Two divisions can each have
  a first place. A combined order is a separate table.
- Include only the fields intended for the recipient. A standalone file is
  self-contained. A reference to a session in a separate race file will fail
  validation.

## How to read a standing

A table names an optional `name`, a `published` flag and an array of `entries`.
Each `points` value is the reported total at that snapshot. A zero is a known
score. Omit a missing score. Do not fill in a missed round with zero unless that
is how the competition records it.

`by_round` contains the individual round scores, including any weighting already
applied. `dropped` names excluded round IDs. Each `adjustments` item has a signed
`points` amount, a `reason` and an optional `round` for context. Record a change
once. If it is already included in the round score, explain it in a note instead
of adding a second adjustment.

When a breakdown is available, inspection compares the sum of counted round
scores plus the adjustments with the total. A discrepancy produces a warning.
The supplied total and position are preserved.

## Keep the history

Add a snapshot with `after_round` for each round you want readers to revisit.
Keep the same table name and scope across rounds. Record `previous_position`
when known. Moving from third place to first displays as +2. Sorting a table
by points or a round changes only the displayed order.

For [ratings](orr.md#ratings), use `as_of` or `after_round`. Each system can
define several dimensions with names, units, ranges and a preferred direction.
A dimension value may carry `rank`, `previous_rank`, `change`, `percentile`,
`uncertainty` and other details. A positive `change` means the numeric value
increased. Rank movement is calculated separately as previous rank minus
current rank. A percentile must be supplied by the producer.

The [Riverside example](../examples/league.leaderboard.orr.json) combines four
rounds of pilot standings, team points, a fastest-lap order and two dated
rating snapshots. No rating system is needed for the points tables.
