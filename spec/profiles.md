# Racer profiles

A profile is a publishable ORR 0.7 snapshot for one racer or team. It can include a
public name, race results, series standings, rating history, awards and head-to-head
records. The author supplies these values. The viewer displays them as recorded.

[Open the Riverside example](https://robertgentel.github.io/open-race-record/demo/?src=../examples/riverside.profile.orr.json) ·
[Example JSON](../examples/riverside.profile.orr.json) ·
[Embed a profile](../viewer/README.md#racer-profiles) ·
[JSON Schema](../schema/profile.schema.json)

## A small profile

Save this as `finch.profile.orr.json` and open it in the standalone viewer. The
result belongs to Finch’s Open Sport context. The profile needs only `orr`, `kind`
and a `participant` with a public name or callsign.

```json
{
  "orr": "0.7",
  "kind": "profile",
  "participant": {
    "callsign": "Finch"
  },
  "contexts": [
    {
      "id": "open-sport",
      "name": "Open Sport",
      "season": "2026",
      "class": "Open",
      "division": "Sport",
      "results": [
        {
          "date": "2026-06-13",
          "event": "Riverside Club Race",
          "position": 2,
          "of": 8
        }
      ]
    }
  ]
}
```

Use root sections for information you want to show at the profile level. Use
`contexts` to group information that applies to one series, season, class,
division or other competition scope. Give each context a unique `id` and a
display `name`. `series`, `season`, `class` and `division` describe that context
when applicable. Each context carries its own sections. A race can appear in
more than one context when it contributes to separate records.

## What to include

| Field | What it holds |
|---|---|
| `participant` | Public name or callsign, with optional identity details such as a club or country. For a team, use `type: "team"` and give `members` as display names when available. |
| `bio`, `links`, `photo`, `as_of` | Optional biography, labeled web links, HTTPS photo and snapshot date. |
| `stats` | A recorded `label` and `value`, with a `unit` when needed. A value can be a number or text. |
| `ratings` | A named `system`, its `primary` dimension and recorded `values` keyed by dimension. Include `dimensions`, `as_of` and `history` when available. |
| `results` | An `event` and `date`, with the recorded finish, qualifying place, status, points or rating when available. |
| `standings` | A recorded place or points total for a `series`, with its `season` where known. |
| `awards` | The published award `name`, with its year, event or place where known. |
| `head_to_head` | A public `opponent` and the recorded wins, losses and optional ties. |

Use ISO dates such as `2026-06-13`. Rating history contains dated sets of values
and can name the event for each observation. Several observations can share a
date. Use empty `values` on the rating when its observations are available only in
`history`. The `season` can be a year or a label such as `Winter 2026`.

Keep finish place (`position`), qualifying place (`qualifying`), speed place
(`speed_position`) and rating rank (`rank`) separate. Use `speed` for the time in
seconds. Add `of`, `qualifying_of` or `speed_of` when you know the size of that
order. Set `practice` on a result when the source identifies a practice result.

Leave out sections and fields you do not have. Keep a supplied zero as zero.
Link to source results or awards with their public HTTP or HTTPS URLs. Review the
JSON before sharing it and keep registration details in the organizer’s private
[entries file](orr.md#entering-and-registration).

For a full event record, use a [race file](orr.md#the-race-file). For standings
across entrants, use a [leaderboard](leaderboards.md). For linking identities
across several files, use a [racer registry](orr.md#racers-files).
