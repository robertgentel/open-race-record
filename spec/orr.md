# Open Race Record · format reference

ORR 0.15 · [Compact races and meet files](meet.md) · [Changelog](../CHANGELOG.md)

For your first file, [record a finish order](guide.md#record-a-result) and [open it in the viewer](../viewer/README.md).
For an importer, start with the [JavaScript guide](javascript.md).

| Task | Relevant fields and checks |
|---|---|
| Identify a file | [Required keys](#versions-required-keys-and-extensions), [extensions](#versions-required-keys-and-extensions), [validation codes](#checks-beyond-the-schema) |
| Preserve an archive | [Calculated results and offline checks](portable-archives.md), [organizers, designations and places](sporting-context.md) |
| Group races | [Events across dates and nested programs](events.md) |
| Record a race | [Race details](#event), [participants](#participants), [classes](#classes-and-courses), [divisions](#divisions), [registration](#entering-and-registration) |
| Follow a run | [Sessions](#sessions), [heat entries](#entries), [measures](#measures), [timer readings](#transponders-and-timing-readings) |
| Explain the result | [Progressions](#progressions), [brackets](#brackets), [classifications](#classifications), [protests](#protests), [rulings](#rulings) |
| Display a race | [Recommended presentation](presentation.md) |
| Track a competition | [Organizations](#gear-teams-and-manufacturers), [seasons](#seasons), [leaderboards](leaderboards.md), [ratings](#ratings), [racer identities](#racers-files) |
| Share one racer or team’s record | [Public profiles](profiles.md) |
| Preserve evidence | [Printed values](#keeping-the-source-as-published), [interpretations](#interpretation-files), [Changes and History](changes.md) |

A race records one competition. An optional [event](events.md) groups independent races. A season references races. A rule describes a calculation.
An interpretation records someone's reading of the evidence. A collection lists files that travel together.
Keep private registration information in a separate entries file.

## Rules of the format

- **Record what was published, as published.** Names, positions, times, ties, penalties and statuses exactly as the
  source shows them. Never fill a gap by guessing; leave the field out.
- **Raw first, derived last.** Sessions, heats and progressions are what happened; classifications are orders built
  from them, and each says how.
- **Cite the evidence.** Use `event.sources` for a race, `sources` for a season and local `source` fields where supported.
- **Link the official copy.** Use `url` where supported, including on the event, a
  participant, class, session, heat, classification, bracket, season round, racer, rules file or collection, the page
  or file where that thing is published by whoever owns it ("the official results of this race are here"). `source`
  says where a fact was read from; `url` says where the thing itself lives. Optional.
- **The cell as printed has one place:** `as_published` (see "Keeping the source as published"). Fields hold the
  clean value (seconds, integers, codes); `as_published` holds the text it came from when they differ or are odd.
- **IDs are local to the file**, short, stable and without spaces (`p12`, `q1`, `q1h3`). Participant, session,
  bracket and classification IDs are unique in the file; heat IDs are unique within their session (unique in the
  file is better). A participant's identity outside the file goes in `ref` (for a ranking, its racer ID).
- **Units and types:** times are seconds as numbers (`41.23`, never `"0:41.23"`). Dates are ISO (`2026-06-13`), and
  some can be [a year or a month alone](#partial-dates).
  Positions are whole numbers from 1; tied racers share a position.
- **Unknown means absent.** Keep every known fact even when other details are lost. Omit unknown values.
  Keep recorded zeroes and `false`. Never substitute an empty string, `null` or an invented label for missing data.
  For example, keep the finish order even if the event date and all lap times are lost.
- **Spelling:** keys are `snake_case`; enumerated values are `kebab-case` (`bracket-double`, `to-elimination-bracket`),
  except measure names, which are `snake_case` because they are also keys in `marks` (see Measures).
- **Notes:** A supported `note` field is plain English for a human: a string, or a list of strings. Facts a program
  should read go in fields, not notes.

## Versions, required keys and extensions

Use `"orr": "0.15"` and one of the following values for `kind` in new records.
The [core requirements](core.md) say what software has to do.
See the [field versions](migration.md#when-each-field-first-appeared) for earlier records and the [1.0 roadmap](roadmap-1.0.md) for compatibility plans.

| Kind | Record |
|---|---|
| `race` | [One competition](#the-race-file), including its plan or results |
| `event` | [A program of independently recorded races and events](events.md) |
| `leaderboard` | [Standalone standings, orders and ratings](leaderboards.md) |
| `profile` | [A standalone record](profiles.md) for one racer or team |
| `season` | [Rounds and series](#seasons) on one calendar |
| `rules` | [A specific edition of a rule](#reusable-rules-files) |
| `interpretation` | [An attributed reading](#interpretation-files) of the evidence |
| `entries` | [Private sign-ups](#entering-and-registration) |
| `racers` | [Identities across events](#racers-files) |
| `collection` | [A manifest](#collections-many-files-as-one) listing related files |
| `changes` | [One atomic group of edits](changes.md) |
| `history` | [Originals and ordered corrections](changes.md#validation-reversal-and-history) |
| `catalogue` | [An index](catalogue.md) of known races, including those without files |

The `orr` marker uses the major and minor numbers of the format. Patch releases keep
the same marker. The default `kind` is `race`. A [compact race](meet.md) expands into a
full race before reference checks. For boards through 0.14, keep the board's `note` on
the race and put the entire `evidence` object on the finish classification. This
preserves the expanded records and their fingerprints.

From 0.15, the board's `note` goes to `event.note`. Move `evidence.results` to the
finish classification's `evidence.results`. Keep other evidence on the race and
omit empty evidence objects. In both versions each row's `note` stays on its finish
entry.
Use the full form for extensions, multiple classes or timing.

**Required keys in the full race form**

| Object | Required keys |
|---|---|
| file | `orr`, `event`, `participants` |
| event | `id` |
| participant | `id` |
| session | `id`, `kind` (and `class` for a session with entries or competition links when the file has more than one class) |
| heat | `id`, `entries` |
| entry (heat, standings, classification) | `participant` |
| bracket | `id`, `sessions` |
| progression | `participant`, `reason`, and `to` (with `session`) unless the reason is `eliminated` or `withdrew` |
| classification | `id`, `kind`, `published`, `entries` (and `class` when more than one class) |

In a season file: `orr`, `kind: "season"`, `calendar` (`id`, `name`), `season` (`id`), `rounds` (each with `id`).

**Extending:** any object may carry keys that start with `x-` (`"x-acme-basis": "..."`, `"x-acme-timer":
{...}`). Tools ignore `x-` keys they don't know and must keep them when they rewrite a file. Any other key not in
this document is an error. When the same `x-` key turns up in several files, it becomes a proper key in the next
version. Use an `x-` key only for something that is not a published fact about the race; a cell the source printed
that has no field goes in `as_published`.

**Declaring an extension.** A file that uses `x-` keys may say what each one is in a top-level `extensions`
object, so anyone can add their own category with its own structure and others can read and check it:

```json
{
  "extensions": {
    "x-acme-timer": {
      "about": "Timer export fields kept as received: node, frequency, pass records",
      "by": "acme-timing",
      "version": "4.1",
      "on": [
        "participant",
        "heat",
        "entry"
      ],
      "schema": {
        "type": "object",
        "properties": {
          "node": {
            "type": "integer"
          },
          "frequency": {
            "type": "integer"
          }
        }
      }
    },
    "x-acme-weather": {
      "about": "Conditions on race day",
      "by": "acme",
      "version": "1",
      "on": [
        "event"
      ],
      "schema": "https://example.org/weather.schema.json"
    }
  }
}
```

- The key is the extension's name and must start with `x-`; use your organization in it (`x-<org>-<thing>`) so two
  people's extensions never collide.
- `about` (required) says what it holds; `by`, `version`, `url` are optional.
- `on` (optional) lists the objects it may appear on (`file`, `event`, `participant`, `organization`, `class`,
  `session`, `heat`, `entry`, `classification`, `round`, ...).
- `schema` (optional) is a JSON Schema for the value, inline or by URL. The validator checks every value of a declared
  extension against an inline schema, and warns about an `x-` key used in the file but not declared there.
- Undeclared `x-` keys stay valid, and tools still keep extensions they don't know when they
  rewrite a file. An extension that many files use becomes a proper key in the next version.

**Extension examples.** The core keeps what most races have; anything particular to a league, a timer or a sport
goes in an extension like these.

```json
{
  "extensions": {
    "x-acme-paddock": {
      "about": "The paddock area assigned to this entry",
      "by": "acme-league",
      "on": [
        "participant"
      ],
      "schema": {
        "enum": [
          "north",
          "south",
          "annex"
        ]
      }
    },
    "x-acme-class-eligibility": {
      "about": "Who may enter a class",
      "by": "acme-league",
      "on": [
        "class"
      ],
      "schema": {
        "type": "object",
        "properties": {
          "min_age": {
            "type": "integer"
          },
          "max_age": {
            "type": "integer"
          },
          "licence": {
            "type": "string"
          }
        }
      }
    },
    "x-acme-timer-node": {
      "about": "Timer node, frequency and calibration for the racer in a heat",
      "by": "acme-timing",
      "on": [
        "entry"
      ],
      "schema": {
        "type": "object",
        "properties": {
          "node": {
            "type": "integer"
          },
          "frequency_mhz": {
            "type": "integer"
          },
          "enter_at": {
            "type": "integer"
          },
          "exit_at": {
            "type": "integer"
          }
        }
      }
    }
  },
  "participants": [
    {
      "id": "p1",
      "callsign": "JBerg",
      "x-acme-paddock": "north"
    }
  ],
  "classes": [
    {
      "id": "junior",
      "name": "Junior",
      "x-acme-class-eligibility": {
        "max_age": 16
      }
    }
  ]
}
```

Use the declared timer extension on an entry inside a heat.

```json
{
  "entries": [
    {
      "participant": "p1",
      "x-acme-timer-node": {
        "node": 1,
        "frequency_mhz": 5658,
        "enter_at": 96
      }
    }
  ]
}
```

## The race file

This complete race records one published finish place. The [first race guide](guide.md#record-a-result)
shows how to cite the result and record more racers.

```json
{
  "orr": "0.14",
  "kind": "race",
  "event": {
    "id": "dock-sprint"
  },
  "participants": [
    {
      "id": "car12",
      "callsign": "Finch"
    }
  ],
  "classifications": [
    {
      "id": "finish",
      "kind": "finish",
      "published": true,
      "entries": [
        {
          "participant": "car12",
          "position": 1
        }
      ]
    }
  ]
}
```

Add `sessions` and their `heats` for individual runs. Use `progressions` to show who
advanced and `classifications` for results. The [worked example](#example-shortened)
links a qualifying session, a final and a finish order.

The following JSON snippets show individual objects or fields to place in a record.
A complete file includes `orr` at the top level.

### Schema addresses

From ORR 0.14 the schemas of each version have a permanent address, which is their `$id`:

```
https://robertgentel.github.io/open-race-record/schema/0.14/race.schema.json
```

- **A published address never changes.** Once a version is released, the files under its number are not edited, moved
  or removed. A correction goes into a new version.
- Point a tool that must keep giving the same answer at a numbered address.
- The files at `schema/` in the repository follow `main` and change with it. Their old addresses keep working.

### event

Inside a race, `event.id` identifies **the race**. The separate [event
document](events.md) introduced in 0.10 has its own ID. Existing season
rounds and entries continue to reference the race.

`id`, `name`, `date` (first day), `date_end`, `sport` (`fpv-drone`, `rc-car`, `karting`, `athletics`, …),
`organizer`, `series`, `venue`, `city`, `country` (ISO 3166 alpha-2; the printed form, if different, in
`as_published.country`) and [`sources`](#source-citations). Optional, when the source gives them:

```json
{
  "timing": {
    "system": "Acme Timer",
    "version": "4.1.0",
    "note": "8-node timer, minimum lap 5 s"
  },
  "officials": [
    {
      "role": "race director",
      "name": "Ana Ruiz"
    },
    {
      "role": "jury president",
      "name": "Jonas Berg"
    }
  ],
  "conditions": {
    "weather": "sunny",
    "temperature_c": 24,
    "wind": "light, gusting 6 m/s"
  },
  "videos": [
    {
      "url": "https://video.example.org/live-day-1",
      "title": "Livestream, day 1"
    }
  ]
}
```

- `timing`: the timing system actually used (`system`, `version`, `note`). The timing *rule* (minimum lap time) is
  `rules.timing`.
- `officials`: race director, jury, timekeepers, marshals: `{role, name, note}`, roles as printed.
- `conditions` (also on a session or heat, for the day or the moment): `weather`, `temperature_c`, `wind`,
  `surface` (the state of the track on the day: "wet", "dusty"), `light` ("night", "floodlit"), `note`; text as
  printed, numbers in the units named.
- `videos` (also on a session or heat): `{url, title, participant, note}`; `participant` marks a racer's own onboard
  or DVR video.

#### External event IDs

`event.ids` maps each known timing or organizer system to its identifier. Use the
same syntax as participant IDs by system. Keep strings when the source uses leading
zeroes or an alphanumeric code. The local `event.id` still identifies the race within
its file and in references to that race.

```json
{
  "ids": {
    "livefpv": "001234",
    "multigp": 4321
  }
}
```

An identical content fingerprint always triggers ORR-088. A shared provider
event ID triggers it when the records share a class or either record lacks
class information. Compare exact class names, falling back to the local ID
for a class with no name. Refresh a 0.9 catalogue to include those labels. IDs in the same system are compared as text, so the number
`12` and the string `"12"` match. Catalogue snapshots from ORR 0.8 onward carry known IDs
in `races[].snapshot.ids` so the check works offline. Review the records before
linking them. Each warning leaves the records intact.

**Race IDs.** An `event.id` only has to be unique within whoever issues it: an organizer, a club, a website or anyone else.
They can make it however they like, such as `1042` or `spring-open-2026`. Two issuers can therefore have the same ID for
different races, so when you combine archives, keep the issuer with each ID. The same race can also have a different ID
from each issuer. Match those by a shared `event.ids` value from the timing system, never by name or date alone.

#### Dates and status

`event.date`, `event.date_end`, session dates and replacement dates are local
calendar dates. Omit a date when it is unknown. Set `event.timezone` to a known
IANA name such as `Europe/Madrid`. It supplies the event's local time zone for
interpreting and displaying timestamps. Timestamp fields such as `start_time`
still carry an explicit UTC offset or `Z` when it is known.

Set `status` on an event or a session when the source identifies one of these
activities. A session can also use its existing `planned`, `run` and `changed`
statuses. Omit a status when none was supplied.

| Status | Results and calendar |
|---|---|
| `practice` | Preserve recorded runs for reference. Exclude the activity from ratings and standings. |
| `exhibition` | Preserve display results or runs. Exclude the activity from ratings and standings. |
| `cancelled` | Keep the calendar entry. It has no [results](#what-counts-as-a-result). |
| `postponed` | Keep the original calendar date and add `postponed_to` when the new date is known. The postponed activity has no [results](#what-counts-as-a-result). |

#### Partial dates

From ORR 0.14 some dates can be a year or a month alone: `1998`, `1998-07` or `1998-07-14`. These are:

- a race's `event.date` and `event.date_end`, and a session's `date`
- an [event file's](events.md) `date` and `date_end`, and the `date` of a compact finish board
- a [catalogue](catalogue.md) entry's `date` and `snapshot.date`
- a season's `season.start`, `season.end` and round `date`, and a leaderboard round's `date`

Every other date, such as `postponed_to` or `retrieved`, is still a full day.

- **A date is as exact as the source.** Never fill in a missing day or month. When the source gives only the year,
  write the year.
- Rough extra knowledge, such as "probably in spring", goes in `note`.
- **Don't use `date` and `date_end` to express doubt.** Together they say the event lasted from one to the other.
- A check reports a contradiction between dates only when no day they could mean would fit.

When a reader puts events in order:

- If the two periods don't overlap, it SHOULD order by them: `1998-07` comes before `1998-09-02`.
- If they overlap, as `1998` and `1998-07-14` do, it SHOULD use other evidence, such as a round number.
- Without other evidence it SHOULD place each by the last day it could mean, for sorting only. It MUST NOT show or
  store that day as the date.

[`dateRange()`](javascript.md#dates) gives the first and last day a date could mean.

#### Worked out, not stated

From ORR 0.14 `inferred` marks a fact that the publisher of the record worked out, because the source doesn't state
it. It sits next to the fact. Each key is the name of a member of the same object and each value is the reason.

```json
{
  "id": "spring-sprint",
  "date": "2026-04-11",
  "country": "US",
  "inferred": {
    "country": "organizer's current address on the timing site"
  }
}
```

A result's `status` works the same way. A racer below a known cut in a complete qualifying order did not qualify, even if
the source never says so. A racer who is only missing from the final may have left early, so that alone is no reason:

```json
{
  "participant": "p24",
  "position": 24,
  "status": "dnq",
  "inferred": {
    "status": "24th in qualifying, top 16 advanced"
  }
}
```

| On | Keys |
|---|---|
| a race's `event` | `date`, `date_end`, `start_time`, `timezone`, `venue`, `city`, `country` |
| an event file | `date`, `date_end`, `timezone`, `venue`, `city`, `country` |
| a heat entry, standings row or classification entry | `status` |

- **The mark is for a well-founded conclusion, not a guess.** Without a good reason, leave the fact out.
- A key whose member is absent is an error.
- A reader SHOULD show the difference between a marked fact and a stated one, or keep it when it passes the fact on.
- This is about facts copied into the record by its publisher. A third party's reading of someone else's record stays
  an [interpretation file](#interpretation-files).

#### Start and finish times

| Member | On | Meaning |
|---|---|---|
| `start_time` | event, session, heat | When it started. |
| `end_time` | session, heat | When it finished. |

- **A start can be a recorded one or the announced one.** Use what the source gives. A reader MUST NOT treat `start_time`
  as a measurement to the second.
- **Keep a finish as a finish.** When a source gives only the time a heat was completed, write `end_time` and omit
  `start_time`. Do not work one out from the other.
- Give the time as precisely as the source does: `2026-06-13T14:05+02:00` is enough.
- When only the day is known, use `date` and omit both.
- When the source names no time zone and it is not otherwise known, omit the offset. Do not guess one. The time is then
  local to the event, ORR-108 points it out, and it can only be compared with others from the same place.
- An event's `start_time` and any `end_time` need ORR 0.13. Sessions and heats have had `start_time` since before.

```json
{
  "id": "h3",
  "name": "Heat 3",
  "end_time": "2026-06-13T14:16",
  "entries": []
}
```

#### What kind of event it was

From ORR 0.12 an event can say three more things about itself. Each is optional and each is a short fixed list.

| Member | Values | Meaning |
|---|---|---|
| `activity` | `race`, `practice`, `exhibition`, `test` | What the event was. A `test` is not a real event: a dry run, a timing check or sample data. A fun day with no competition is an `exhibition`. |
| `level` | `local`, `regional`, `national`, `continental`, `world` | How wide a field the event was for. |
| `championship` | `none`, `round`, `final` | Whether it was part of a championship: one `round` of it, or the `final` that decided it. `none` says it was not. Name the championship in `series`. |

```json
{
  "orr": "0.12",
  "event": {
    "id": "quarry-nationals-2031",
    "name": "Quarry Nationals",
    "date": "2031-08-09",
    "series": "National Drone Series",
    "activity": "race",
    "level": "national",
    "championship": "final"
  },
  "participants": []
}
```

[The same event with results](../examples/quarry-nationals.orr.json).

- **These are the publisher's own statement.** They say what the organizer or the archive calls the event. A reader MAY
  hold another view, for example that a "world" event had a local field, and record it in an
  [interpretation](#interpretation-files) or a ranking's own rules without changing the record.
- **An absent member says nothing.** It does not mean `race` or `none`. A reader that needs a decision can treat an
  event with no `activity` and no practice or exhibition `status` as a race, as before 0.12. A reader SHOULD NOT count a
  `test` in a ranking, a standing or a statistic.
- **`activity` and `status` say different things.** `activity` is what the event was. `status` is what happened to it:
  `cancelled` or `postponed`. A cancelled practice has `"activity": "practice", "status": "cancelled"`.
- **`practice` and `exhibition` in `status` remain valid** and mean what they always did. In a new record, prefer
  `activity`. When a record has both, `activity` decides, and ORR-122 warns if they disagree.
- A session keeps its own `kind` and `status`. These three members are for the event only.
- All three are covered by both [fingerprints](#canonical-content-fingerprints). Adding one to a record changes its
  fingerprints. A record without them keeps the fingerprints it had.

For a postponed session, put `postponed_to` on that session. A replacement date
belongs to a postponement and cannot precede the original date. Use the completed
activity's actual date and results when recording the run that eventually takes place.
See the [postponed event](../examples/mistwood-postponed.orr.json).

### participants

Who took part, once each.

#### Reported field size

When a source gives the size of the field, put the nonnegative whole number in
`field_size` at the race root. Use `field_size_evidence` to cite the count and
record whether it covers `starters` or `entrants`. Put the source’s wording in
`value`, or use a number equal to `field_size`.

```json
{
  "field_size": 24,
  "field_size_evidence": {
    "basis": "starters",
    "source": {
      "url": "https://example.org/results",
      "file": "example.html"
    },
    "value": "24 started"
  }
}
```

From ORR 0.9, a field total can carry `field_size_evidence`,
`evidence.participants` or both. Use `evidence.participants` to describe the
coverage of the available participant records. ORR 0.8 uses
`evidence.participants` to document a stated field size.

ORR-097 checks that the 0.9 total covers all distinct participants with
[recorded results](#what-counts-as-a-result), including unnamed places. A single `mark` also
qualifies for this count. Count each participant once across current classifications,
session standings and heats. Exclude grids and replaced tables. A `dns` alone counts only for a known entrants total.
A field total alone supplies no finishing places. Keep only participant records
supported by the evidence.

#### Unnamed places

If a source gives a finishing place and leaves the racer identity unknown,
use a dedicated local participant with just an `id` and `unnamed: true`.
Reference it from the corresponding classification entry and keep the
published position, including a shared position. Assign a different local ID
to each unnamed row. Revisions of that row in one `supersedes` chain can reuse
its ID. Keep at least one positioned classification entry for each unnamed
participant. ORR-098 catches an unnamed participant with identity data, no
positioned classification entry, or use in multiple rows outside one revision
chain. Retain the place in the order. Exclude it from profiles, honours,
racer directories and leaderboards. A local place ID cannot identify a racer,
receive a rating or serve as a team member. A ranking system decides how to
use the order and any difference between known results and the reported field.

```json
{
  "participants": [
    {
      "id": "u2",
      "unnamed": true
    }
  ],
  "classifications": [
    {
      "id": "finish",
      "kind": "finish",
      "published": true,
      "entries": [
        {
          "participant": "u2",
          "position": 2
        }
      ],
      "evidence": {
        "results": {
          "coverage": "partial"
        }
      }
    }
  ]
}
```

#### Participant details

```json
{
  "id": "p1",
  "ref": "example:valley:100001",
  "name": "Berg Jonas",
  "callsign": "JBerg",
  "country": "ESP",
  "team": "Team Spain",
  "number": "49",
  "vehicle": "5-inch",
  "licence": "111244",
  "national_licence": "ES-0091",
  "ids": {
    "valley_league": "12345",
    "acme_timing": "jberg-7",
    "wikidata": "Q00000001"
  },
  "divisions": [
    "Junior"
  ],
  "gender": "m",
  "birth_date": "2009",
  "age": 17,
  "age_date": "2026-06-13",
  "hometown": "Sevilla",
  "club": "Drone Club Sevilla",
  "sponsors": [
    "Example Motors"
  ],
  "equipment": {
    "frame": "Kestrel 5",
    "motors": "2207 1950KV",
    "battery": "6S 1100 mAh",
    "vtx": "analog 25 mW",
    "radio": "2.4 GHz",
    "goggles": "digital"
  },
  "aliases": [
    {
      "name": "Jonas Berg",
      "where": "lap sheet"
    },
    {
      "callsign": "J-BERG",
      "where": "heat 3 card"
    }
  ],
  "as_published": {
    "flag": "esp.png",
    "Sex": "M"
  }
}
```

- `name`, `callsign`, `country`, `team`, `number`: as the source writes them (`country` as printed: `ESP`, `DE`,
  `Germany`; never filled in from where the race was held or from the name).
- `licence`: the licence number from the sport's international body, as the results print it.
  `national_licence`: the licence number from a national body. Both strings, as printed.
- `ids`: every identifier the sources give the racer, by system, as printed. One place for all of them, so a racer
  can be matched across races without guessing. The writer names each system: lower-case, with `_` between words
  (`valley_league`, `acme_timing`), the same name every time. Public registries use their own name (`wikidata`).
  `ref` stays the one identity a ranking uses. Another system's identifier for the racer, and an ID that a match with
  another archive turned up, belong here and never in `ref`.

#### IDs that say nothing

A participant has three kinds of identifier, and each has one job.

- `id` tells participants apart inside this record. It SHOULD stay the same in every later version of the record.
- `ref` is the racer's lasting identity with the publisher of the record: a prefix the publisher chose, a colon and
  an ID. The publisher makes it once, stores it and uses it in every record for that racer. It MUST NOT be worked out
  again from the name or any other detail of the person, because those details change and the identity must not.
- `ids` holds what other systems call the racer.

An `id` or `ref` SHOULD NOT be made from the racer's name or callsign. A name can be misspelt, changed or withheld, and
an ID made from it then has to change everywhere it is used, or goes on spelling a name that was meant to be left out.
Finding that two refs are the same person is recorded as a link between them, such as a merge in a
[racers file](#racers-files), and changes neither ref.

`newId()` returns 20 random characters for this purpose, so a ref can be `"example:" + newId()`. Short local IDs such as
`p1` are just as good inside one record. `idsFromNames(record)` lists the participants and racers whose `id` or `ref` spells
their own name or callsign. It is not part of validation: no record becomes invalid and `inspect()` reports nothing new.
- `divisions` lists the participant's event-wide memberships. `class_divisions` adds memberships
  specific to a class. Use the organizer's [division names](#divisions) as printed.
- `gender`: `f`, `m` or `x` (another category the source prints), as the source publishes it: a gender or sex
  column, or the racer's entry in a women's class. Never inferred from a name or a photo. When the printed cell is not
  exactly the code (`"Male"`, `"Fem"`, `"W"`), keep it in `as_published`. ORR records it because organizers run
  women's and open classes.
- `birth_date`: ISO date (`2009-04-17`), or only the year (`2009`) when only the year is printed. `age`: a whole
  number, with `age_date`, the day it applies to (normally the event date; the event's `date` when left out).
  Both as published. An age group ("Junior", "U16") is a division, not an age.
- Optional, recorded only when the source publishes them: `hometown`, `club`, `sponsors` (list), `orgs` and
  `equipment` (see "Gear, teams and manufacturers"). `vehicle` stays the one-line summary. Personal data (`gender`, `birth_date`, `age`, `hometown`) is optional everywhere and never required by a
  tool.
- `aliases`: other spellings of this racer's `name` or `callsign` in the same source (another page, a lap sheet, a
  local-script name), each with `where`. The participant's own `name` is the one from the main results table.
- **Unnamed participants.** Give each distinct entrant a local ID, for example `{"id":"p47"}`. Use that ID
  for their results just as for a named entrant. A missing name and callsign trigger a warning even when a
  number or external reference survives. A reference to an undeclared participant is still an error.
- **Callsign-only sources** (most timing software): give `callsign` and no `name`. **Flag-only
  countries**: `country` is the code the flag image stands for, and `as_published.flag` the image name, so the
  reader knows it was read from a flag.
- **Teams as entries:** when several people are classified as one entry (a relay team, an endurance crew, a shared
  car), the entry is a participant with `type: "team"` and `members` (the participant IDs of its people, each listed
  once as a racer). See "Teams, legs and stints".
- A racer's registration, payment and check-in are not in the race file: they go in a separate entries file. See
  "Entering and registration".

### classes and courses

Each **class** is a competition such as Open or Stock. Give it an `id` and, when known, a
`name`. It can also have `divisions`, `division_order`, `rules` and a `note`.
A spec class's limits (frame size, motor, battery, VTX power) go in its
`rules.vehicle`, as text or an object by part (`{"battery": "6S, max 1300 mAh", "vtx_power_mw": 25}`).

Use the organizer's class names. In the [endurance example](../examples/sim-endurance.orr.json),
both qualifying and the race belong to the “Sim GT3” class. A class name carries no scoring or
eligibility rule. If the organizer ran a single field without a class, omit `classes` and the
`class` references.

Each entry in `courses` has an `id` and can include a `name`, `length_m` and `note`. Optional
details include `environment` (`indoor` or `outdoor`), `surface` (such as grass, carpet or clay),
`gates` (number of gates) and `layout_url` (a map or image of the layout). If the source names a
track record, use `record` (for example, `{"measure": "best_lap", "value": 12.84, "participant": "p3"}`).
Two layouts are two courses.

### Divisions

A **division** is an optional group within a class. Organizers can group racers by
experience (Pro, Sport), age (Junior, Masters) or another eligibility rule. A racer
or team can belong to several divisions. A Main and B Main are stages reached through
race progression. Record them as sessions.

In the [Riverside race](../examples/class-divisions.orr.json), Finch competes in two
classes. The same participant ID appears in both.

```json
{
  "id": "a",
  "callsign": "Finch",
  "class_divisions": {
    "open": [
      "Pro"
    ],
    "stock": [
      "Sport"
    ]
  }
}
```

| What the organizer runs | What to record |
|---|---|
| A single field without divisions | Omit the division fields. |
| Shared heats and one overall result | Record the heats and result once. Put division memberships on participants. |
| Shared heats with separate awards | Add one classification per awarded division. Keep the overall order if issued. |
| Separate finals or brackets | Set `division` on each separate session, bracket and classification. Both winners keep first place. |
| A different combined order for a ranking | Record a separate [interpretation](#interpretation-files) with its method. Keep the organizer's places. |

**Membership.** Use `participants[].divisions` for labels that apply across the event.
Add `class_divisions` for the named classes only. Each key must be a declared class ID.
Take the union of both lists without duplicates. A race-wide label alone says nothing
about which classes the racer entered. Leave unknown memberships out. Do not infer them
from age, speed, seeding, mains or the names of sessions.

**Names and ordering.** The optional `classes[].divisions` directory lists the division
names used in that class. When present, class-specific references must match it exactly.
Use unique, nonblank names without leading or trailing spaces. A partial record can omit
the directory. Its order has no sporting meaning. Use `division_order` only when the
organizer explicitly ranks divisions, highest first. It may list a subset of the declared
names. Unlisted divisions have no priority. This field alone never creates a combined result.

**Results.** A single `division` names the group covered by a session, bracket, result,
rating, ruling or season table. With several classes, give the class ID too. Omit
`division` for shared racing and overall results. When `classification.session` points
directly at a division-specific session, include that same division on the classification.
Use `sessions` for a result based on several sessions. A shared session can support several
division tables. Keep a separate `field` for each independent contest within the same
class and division.

### sessions

One block of racing: practice, a qualifying round, an elimination round, a main, a final.

In a multi-class race, a session with participants or linked competition
structure needs a `class`. An empty session without those links can omit
`class` when its assignment is unknown. ORR-096 flags it for review.

```json
{
  "id": "r16",
  "name": "Round of 16",
  "kind": "bracket-round",
  "class": "open",
  "division": "Pro",
  "course": "c1",
  "date": "2026-06-13",
  "bracket": "main",
  "status": "run",
  "format": {
    "type": "bracket-double",
    "measure": "first_to_laps",
    "laps": 3,
    "time_limit_s": 120,
    "note": "top 2 of each heat advance"
  }
}
```

- `kind`: `practice`, `qualifying`, `heat-round`, `bracket-round`, `main`, `final`, `race` (the one race that decides
  the event: a Grand Prix, a feature race, an endurance race), `stage` (a timed stage added up with others).
- `group`: sessions that belong together, as printed: "Qualifying" for Q1, Q2 and Q3; "Leg 1" for a rally day of
  stages; "Round 3".
- `seeds` lists the starting participant IDs in order, highest seed first. Keep it separate from the results.
- `rules.draw` describes a [standard draw or team race](formats.md#record-a-draw). Store actual advancement as progressions.
- `template` identifies an optional [starting format](formats.md). Readers use the settings stored on the session.
- `format.type`: `timed` (best time counts), `heats` (heats ranked by place or points), `bracket-single`,
  `bracket-double`, `ladder` (racers enter at a round set by their seed; winners move up), `mains` (A, B, C… mains
  with bump-ups), `points`, `chase-the-ace`, `knockout` (a qualifying part that cuts the slowest), `stages` (times
  added up), `elimination-race`, `points-race`.
- `format.measure`: what ranks racers in this session, from the measure list below. `laps`: race distance in laps.
  `time_limit_s`: heat time limit.
- `format.combine`: how a racer's runs in the session make one mark: `{"how": "best"}` (default: best single run),
  `{"how": "sum", "count": 5}` (sum of the best 5 runs), `{"how": "avg", "count": 2}`.
- `format.cut` (knockout), `format.legs` and `format.laps_per_leg` (relays): see the sections below.
- `status`: `planned`, `run`, `changed`, `practice`, `exhibition`, `cancelled`, `postponed`.
  See [dates and status](#dates-and-status) for `postponed_to` and inclusion in standings.
- `bracket`: the bracket, ladder or mains ladder the session belongs to (see brackets).
- Optional: `start_time` and `end_time` (ISO date-time with offset, `2026-06-13T14:05:00+02:00`, see
  [start and finish times](#start-and-finish-times)), `conditions`, `videos`.

**heats**: `id`, `name` (as published, e.g. "Heat 3", "Race 12"), `side` (`winners` or `elimination` in double
elimination; `final` for the grand final where both sides meet), `bracket` (when one session holds heats of two
brackets or ladders), `run` (1, 2, 3… when the same heat is run again: a final raced three times, Chase the Ace),
`status` (also `void`: run, but replaced and not counted), `replaces` (the heat ID this one was run instead of),
`start_time`, `end_time`, `conditions`, `videos` (the heat's video, and racers' own onboard videos with `participant`),
`race_control`, `sprints` and `eliminations` (see below), `source`, `note`, and `entries`.

### entries

In a heat, put `evidence` on the affected entry when timing coverage differs
between entrants. A racer can have a confirmed finish and only some lap times.
See [evidence for one entrant](catalogue.md#when-one-entrant-loses-timing).

One shape for a racer's result, used in heat `entries`, session `standings` and classification `entries`:

```json
{
  "participant": "p1",
  "position": 1,
  "status": "finished",
  "start": 2,
  "seed": 3,
  "channel": "R1",
  "frequency_mhz": 5658,
  "lap_count": 3,
  "laps": [
    13.62,
    13.71,
    13.58
  ],
  "holeshot": 1.92,
  "total_time": 43.13,
  "marks": {
    "best_lap": 13.58,
    "best_3_consecutive": 40.91
  },
  "points": 10,
  "penalties": [
    {
      "what": "missed gate 4",
      "effect": "+1 lap",
      "count": 1,
      "rule": "section 5.3",
      "by": "race director"
    }
  ],
  "as_published": {
    "Laps/Time": "3/43.130"
  },
  "note": "..."
}
```

- `position`: the place as published. `status`: `finished`, `dnf` (started, did not finish), `dns` (entered or
  listed, did not start), `dnq` (did not qualify), `dq` (disqualified), `nc` (listed without a place). A position with `status: "dns"` means
  the source placed a racer who did not race (see "Listed but did not start").
- `dnq` (from ORR 0.14): the racer took part in qualifying and did not make the cut for the later part. It can carry
  a `position` when the source places those racers too. A `dns` never started. An `nc` is listed without a place.
- `gap` (from ORR 0.14): behind the leader, and `interval`: behind the racer ahead. See [gap and interval](#gap-and-interval).
- `inferred`: marks a `status` the source doesn't state (see [worked out, not stated](#worked-out-not-stated)).
- `start`: start position, grid slot or lane. `seed`: the seed number as printed (what it refers to goes in the
  session's `rules.seeding`). `channel`: video channel or band as printed (`R1`, `Raceband 1`);
  `frequency_mhz`: the frequency as a number, when printed.
- `laps`: lap times in order, numbers; or objects `{"lap": 1, "time": 33.17, "valid": false, "note": "cut gate 4"}`
  when lap numbers or invalid laps matter. `holeshot`: start to first crossing, when timed separately.
  `lap_count`: laps completed. `total_time`: the run's time as published.
- `best_laps`: a racer's fastest laps as a source lists them (fastest first), when it gives the best laps and not
  the sequence (a lap sheet with each round's three fastest laps). Never put these in `laps`.
- `marks`: published or computed values keyed by measure name (below).
- `points`: points scored. In standings of a session run several times, `by_heat` gives points per heat ID and
  `dropped` the heat IDs that don't count (`{"points": 18, "by_heat": {"a1": 10, "a2": 8, "a3": 2}, "dropped":
  ["a3"]}`).
- **Standings only:** `heat_position`: the racer's place in their own race of this session when the source gives
  the place but not the race (a sheet that prints "1st in its race" without naming the race). A standings entry with no position
  and no marks says only that the racer was in this session (a sheet that marks "X: selected for this round").
- **Classifications only:** `mark`: the value in the classification's `measure`.
- `penalties`: `what` (the offence or reason, as published), `effect` ("+1 lap", "+3 s", "disqualified from the
  heat"), `count`, `time_s` (seconds added), `included` (see below), `rule` (the rule cited), `by` (who gave it),
  `note`.
- `stints` and `pit_stops`: see "Teams, legs and stints". `reaction_s`, `dial_in_s` and `speed`: see "Head to head
  and reaction times". `handicap`: see "Handicaps". `by_session`: see "Stages added up". `laps_gained`: see
  "Elimination and points races".
- `as_published`, `withheld`, `note`, `source`: see "Keeping the source as published".

#### Gap and interval

Timing sheets often print how far behind a racer was, with or without the racer's own time. There are two different
numbers, and many sheets print both. From ORR 0.14 each has its own member.

| Member | Behind whom |
|---|---|
| `gap` | the first-placed entry of the same list |
| `interval` | the entry one place ahead in the same list |

```json
{
  "participant": "p4",
  "position": 4,
  "gap": {
    "laps": 1
  },
  "interval": {
    "time": 3.2
  }
}
```

- `time` is in seconds and `laps` is in whole laps, at least 1. Give one or both, as printed.
- **It belongs to its own list, in what that list measures.** The same racer can have one gap in a heat's finishing
  times, another in the qualifying order and another in the speed order. In a classification with the `measure`
  `best_3_consecutive`, a `gap.time` of 0.4 means that the racer's best three consecutive laps took 0.4 seconds longer
  than the leader's. Put each gap on the entry of the order it was printed in.
- Heat entries, session standings, classification entries and compact finish board rows can have both.
- If the source doesn't make clear which of the two it prints, keep the number in `as_published`.
- Write them when the source prints them. A reader with both times can work out a gap, so don't store one you
  computed. It would be wrong as soon as a time is corrected.
- A reader MAY work out a missing time from a gap to show or compare it. It MUST NOT write that time into the record
  as `total_time` or `mark`.

#### Is the penalty in the time?

From ORR 0.14 a penalty with `time_s` can say whether the published time already includes those seconds. Take a
run of 60 s with a 3 s penalty.

| `included` | Published `total_time` | Meaning |
|---|---|---|
| `true` | 63 | The time already includes the 3 s. |
| `false` | 60 | The time doesn't include the 3 s. |
| absent | as printed | Not known. |

```json
{
  "participant": "p2",
  "position": 2,
  "total_time": 63,
  "penalties": [
    {
      "what": "missed gate 4",
      "time_s": 3,
      "included": true
    }
  ]
}
```

When `included` is absent, a reader MUST NOT add the seconds to the time or subtract them from it.

### standings

The session's own published table, when there is one (a qualifying ranking, a mains points table, a round
ranking): a list of entries, best first. A table we built ourselves is a classification, not standings.

### brackets

A bracket groups sessions that decide a set of places. An event might have a main bracket
and a second bracket for places 17–32, two independent ladders, or a series of mains.

**Double elimination** uses three standard sides.

| Heat `side` | Default label | Meaning |
|---|---|---|
| `winners` | Winners bracket | Racers on this side have yet to lose a heat. |
| `elimination` | Elimination bracket | Racers can still reach the final. Another loss ends their run. |
| `final` | Final | The two sides meet here. |

Moving to the elimination bracket is a progression with reason `to-elimination-bracket`.
Use `eliminated` when the racer is out. For example, a racer who places third in a
four-racer winners heat can move to the elimination bracket and still win the race.

Use the default labels unless the organizer chooses different wording. A bracket or
session may supply a `side_labels` object containing one or more nonblank labels keyed
by the standard sides. This example changes just one label.

```json
{
  "side_labels": {
    "elimination": "Second chance"
  }
}
```

Resolve each label independently. Use the session's label first, then the bracket's,
then the standard label. Use the heat's bracket reference before the session's reference.
If neither is given, use a bracket only when it uniquely contains the session.
Keep explicit session and heat names as written. Labels never change seeds, movement
or scoring. Use `side` and [progression reasons](#progressions) for those decisions.

Here is a bracket that decides places 17–32.

```json
{
  "id": "b17",
  "name": "Ranking 17th to 32nd places",
  "class": "open",
  "type": "bracket-double",
  "places": [
    17,
    32
  ],
  "sessions": [
    "s9",
    "s10",
    "s11"
  ],
  "seeding": {
    "from": "s1",
    "method": "racers knocked out of the 1st elimination round"
  },
  "note": "printed inside the main bracket sheet; its race numbers restart at 1"
}
```

`type` uses the `format.type` values. `places`: the overall places it decides. `sessions`: its sessions in run
order (each also says `"bracket": "b17"`). `seeding` and `rules` as in the plan. Race numbers that restart inside a
second bracket stay in heat `name`; heat IDs stay unique.

### progressions

Who moved from where to where, and why. This is what makes brackets, mains ladders and bump-ups rebuildable.

```json
{
  "participant": "p7",
  "from": {
    "session": "b-main",
    "heat": "bh1",
    "position": 1
  },
  "to": {
    "session": "a-main",
    "heat": "ah1",
    "seed": 9,
    "start": 9
  },
  "reason": "bump-up"
}
```

`reason`: `advance` (made the cut), `bump-up` (from a lower main into a higher one), `lcq` (won a last-chance
qualifier), `repechage`, `wildcard`, `bye`, `seed` (placed by qualifying or ranking), `reseed`, `to-elimination-bracket`
(continues in the elimination bracket), `time-qualifier` (advances on time across heats), `eliminated`, `withdrew`. `from` may be a session's standings (`{"session": "q", "position":
12}`) or left out (a wildcard). `to` can carry the `seed`, `start` or `channel` the racer got there.

### classifications

The optional `field` is a nonempty string that identifies a single contest within an
event and class. A class may run two independent races on the same day. Give the morning
qualifying and finish orders `field: "morning"` and the afternoon orders `field: "afternoon"`.
Keep a separate classification ID for each order. A consumer must not pair orders from
different fields or guess which of several unlabelled orders belong together.

To correct an order, give the replacement its own ID and set `supersedes` to the
earlier ID. Keep the same kind, class, division, field and scope. Omitted scope means
`participant`. Each order may have one direct replacement. Keep both in the file.
ORR-099 flags a replacement whose course differs from the earlier order.
Use a separate classification for an independent result from a different course.
A ranking that combines classes can record a separate [interpretation](#interpretation-files)
and preserve both class winners in the race.

Orders built from the above, each saying what it is and how it was built.

```json
{
  "id": "speed",
  "class": "open",
  "kind": "speed",
  "measure": "best_3_consecutive",
  "course": "c1",
  "method": "best 3 consecutive laps in one run, any session (the ranking's own rule)",
  "published": false,
  "entries": [
    {
      "participant": "p1",
      "position": 1,
      "mark": 40.91
    }
  ]
}
```

`kind`: `official` (the organizer's overall order), `finish`, `speed`, `points`, `qualifying` (the organizer's
qualifying result), `grid` (the start order of the session named in `session`, penalties applied). `published: true` means the
organizer published this order; `false` means it was built from the sessions. `measure` says what `mark` is. A ranking may
use the `finish` and `speed` classifications as the race's finish order and speed order. A points order
(the organizer's overall results by points) puts each racer's total in `points`.

Publication and completeness are independent. If only some rows survive, mark
`evidence.results.coverage` as `partial` on that classification. Keep the
original places. See [partial tables](catalogue.md#when-only-part-of-a-table-survives).

Set `comparable: false` and give a `reason` when a published or derived
classification should be kept and excluded from comparisons. Add `by` and
`date` if the decision maker and decision date are known. Preserve the printed
positions, marks and publication status. Use this for a speed order affected by
timing, format or course differences. A reader can show the order and its reason
while leaving it out of ratings and other comparisons.

```json
{
  "comparable": false,
  "reason": "The timing loop moved between qualifying groups.",
  "by": "Example timing committee",
  "date": "2026-04-11"
}
```

#### Top Qualifier (TQ)

The **Top Qualifier** is the racer or team placed first in the organizer’s final qualifying
classification for that contest. Use `kind: "qualifying"`, `published: true` and the original
`position`. A correction to that order also corrects TQ. There is no second flag to keep in sync.

A racer can qualify first, start third after a grid penalty and finish sixth. Another racer
can set the fastest time in the final. Only the first racer earned TQ. A speed order, seed,
starting grid, individual heat, round or reconstructed order cannot establish TQ.

If a results sheet names only the Top Qualifier, this is enough to record it.

```json
{
  "id": "qualifying-open",
  "class": "open",
  "kind": "qualifying",
  "published": true,
  "evidence": {
    "results": {
      "coverage": "partial",
      "note": "The results sheet lists only the Top Qualifier."
    }
  },
  "entries": [
    {
      "participant": "p7",
      "position": 1
    }
  ]
}
```

Use the current participant classification for the same event, class, division and `field`.
Overall qualifying and division qualifying award separate titles. A team racing
as one entry earns TQ as a team. If the organizer publishes a shared first place, keep every
first-place entry. If first place is missing, withheld or ineligible, leave TQ unknown.
Never promote the first surviving row. If multiple current published qualifying orders compete
for the same contest, resolve their scope or revision history before assigning TQ.

For examples, see the [team relay](../examples/fpv-team-relay.orr.json) and the
[JavaScript API](javascript.md#official-qualifying).

### protests

Protests and appeals, and what came of them, when the source publishes them:

```json
{
  "id": "pr1",
  "by": "p4",
  "against": "p2",
  "session": "wb2",
  "heat": "wb2h1",
  "about": "cut gate 3 on lap 2",
  "outcome": "upheld",
  "decision": "p2 given +1 lap; heat order changed",
  "decided_by": "jury",
  "date": "2026-06-14"
}
```

`outcome`: `upheld`, `rejected`, `withdrawn`, `pending`. `by` and `against` are participant IDs (`against` may be left
out for a protest about the timing or the course). A decision that changes an order is reflected in the heat and
the classifications; the protest says why.

## Gear, teams and manufacturers

Record who built what each participant raced and which organizations they raced for when the source publishes
that information. This supports constructors' championships, manufacturer cups and team or national standings.
It also lets readers count equipment across races.

An **organization** is an entity such as a club, maker or team. A **league** is a competition an
organization operates. One club can operate a league and field a team in the same event.
Use its ID for each role. A change of [league operator](seasons.md#league-operators) can leave
the league, calendar and event identities intact.

List each entity once in top-level `organizations` in each race or season file that needs it.

```json
{
  "organizations": [
    {
      "id": "o1",
      "name": "AMC",
      "kind": "manufacturer",
      "country": "US",
      "aliases": [
        "Acme Motor Company"
      ]
    },
    {
      "id": "o2",
      "name": "Kestrel Racing",
      "kind": "team"
    },
    {
      "id": "o3",
      "name": "Team Spain",
      "kind": "nation",
      "country": "ES"
    },
    {
      "id": "o4",
      "name": "Example Electrics",
      "kind": "manufacturer",
      "ids": {
        "wikidata": "Q00000002"
      }
    }
  ]
}
```

`kind`: `manufacturer`, `team`, `club`, `nation`, `sponsor`, `federation`, `school`, `organizer`, `other`. Also
`ref` (an identity outside the file, like a participant's), `ids`, `url`, `parent` (another organization: a works
team's maker), `aliases`, `as_published`, `source`, `note`. `name` is as the source prints it.

**`orgs`** on a participant: role → organization ID (or a list).

```json
{
  "id": "p4",
  "name": "Ana Ruiz",
  "team": "Kestrel Racing",
  "orgs": {
    "team": "o2",
    "nation": "o3",
    "constructor": "o1",
    "sponsor": [
      "o1"
    ]
  }
}
```

Roles include `team` (the team they raced for), `entrant` (who entered them, if distinct from the team),
`constructor` (who built the vehicle as a whole), `engine` (engine or power unit supplier), `club`,
`nation` (a national team), `sponsor` and `school`. The printed `team` text stays.

**`equipment`**: what was raced, by part. Each part is the text as printed, or an object:

```json
{
  "equipment": {
    "frame": {
      "brand": "Kestrel",
      "model": "Kestrel 5"
    },
    "motors": {
      "brand": "AMC",
      "model": "AM2207",
      "spec": "1950KV",
      "org": "o1"
    },
    "video": {
      "brand": "Example Digital",
      "model": "V3"
    },
    "battery": "6S 1100 mAh",
    "radio": "2.4 GHz"
  }
}
```

Part object keys: `brand` (the maker as printed), `model`, `spec` (size, KV, cell count, compound), `org` (the maker
in `organizations`, when the file lists makers), `serial` (chassis or frame number), `as_published`,
`note`. Part names, lower-case: drones `frame`, `motors`, `esc`, `fc`, `props`, `battery`, `camera`, `vtx`,
`video` (the video system: analog or digital), `antenna`, `receiver`, `radio`, `goggles`; cars and
karts `chassis`, `engine`, `motor`, `esc`, `transmission`, `tyres`, `body`, `wing`, `servo`, `transponder`,
`radio`; anything else in the same style. `equipment` may also sit on a heat entry when a participant raced
something else in that heat (a spare drone, a second chassis); the participant's is the default.

**Orders for teams and makers:** a classification (or a season's standings) with `scope`: `team`,
`manufacturer`, `nation` or `club` (default `participant`). Its entries name `org` instead of `participant`, and
may list the `members` whose results made the score:

```json
{
  "id": "makers",
  "kind": "points",
  "scope": "manufacturer",
  "published": true,
  "method": "best two cars per maker in each A-main, 10-8-6-5-4-3-2-1",
  "entries": [
    {
      "org": "o4",
      "position": 1,
      "points": 46,
      "members": [
        "p1",
        "p7"
      ]
    }
  ]
}
```

A season's `champions` entry may also name an `org` (constructors' champion).

## Other fields

- **Splits:** a lap object may carry `splits`, the seconds for each gate-to-gate segment in order (drone gate
  crossings, RC sector times). Their sum is the lap time when every segment is there.
- **Staggered and handicap starts:** `start_offset_s` on a heat entry (seconds after the start signal; negative
  for a head start).
- **Several classes in one heat:** `class` on a heat entry; then one classification per class.
- **Orders changed after the race.** Keep both the provisional and final tables. Put the earlier
  classification's ID in `supersedes` on its replacement. Use `as_of` for the date or timestamp
  and `note` for the reason. The referenced table must exist in the file. A table cannot
  replace itself, even through other tables. Array order does not determine which table is current.
- **Advancing on time across heats** uses the progression reason `time-qualifier`.
- **The organizer's name for a measure:** `measure_label` on a session's `format` or a classification, as printed
  ("Best 3 Consecutive", "Q-Time"). The measure itself is still a vocabulary name.

## Teams, legs and stints

A **stint** records who raced one part of an entry's run, which laps they completed and what equipment they used.
A relay leg, an endurance driver's turn at the wheel and a car's run on one set of tyres are all stints.
One list holds them all, with a new stint at each handover or pit stop.

One relay entry with three drivers

```json
{
  "participant": "t1",
  "position": 1,
  "lap_count": 6,
  "laps": [
    22.05,
    20.5,
    21.9,
    20.29,
    21.74,
    20.33
  ],
  "stints": [
    {
      "member": "p3",
      "name": "Leg 1",
      "lap_from": 1,
      "lap_to": 2,
      "time": 42.55
    },
    {
      "member": "p2",
      "name": "Leg 2",
      "lap_from": 3,
      "lap_to": 4,
      "time": 42.19
    },
    {
      "member": "p1",
      "name": "Leg 3",
      "lap_from": 5,
      "lap_to": 6,
      "time": 42.07
    }
  ]
}
```

One driver with a tyre change after lap seven

```json
{
  "participant": "p1",
  "lap_count": 18,
  "stints": [
    {
      "lap_from": 1,
      "lap_to": 7,
      "equipment": {
        "tyres": "medium"
      }
    },
    {
      "lap_from": 8,
      "lap_to": 18,
      "equipment": {
        "tyres": "hard"
      }
    }
  ],
  "pit_stops": [
    {
      "lap": 7,
      "time_s": 2.4,
      "lane_s": 21.8,
      "what": "tyres",
      "note": "under the safety car"
    }
  ]
}
```

- The entry's `participant` is a team (`type: "team"`, with `members`) when several people share it, or a racer.
- `stints`: in order. `member` (who raced it, one of the team's members), `name` as printed ("Leg 2", "Stint 3"),
  `lap_from` and `lap_to` (the entry's own lap numbers, both included), `time` (seconds for the stint), `equipment`
  (as in "Gear, teams and manufacturers": tyres, a car, a spare drone), `note`. Lap times stay in the entry's `laps`;
  a stint points at them by number.
- `pit_stops`: `lap` (the lap the racer came in on), `time_s` (stationary time), `lane_s` (time in the pit lane),
  `what` as printed ("tyres", "fuel, tyres, driver change", "drive-through penalty"), `note`.
- A relay session says `format.legs` (legs per team in each heat) and `format.laps_per_leg`.
- Team members who raced in a heat without stints go in the entry's `members`.
- Each member's own result (fastest lap in a leg, laps driven) is a classification whose entries name the member as
  `participant`.

## Race control

What stopped, slowed or restarted a heat, in `race_control` on the heat:

```json
{
  "race_control": [
    {
      "kind": "safety-car",
      "lap_from": 7,
      "lap_to": 9,
      "participants": [
        "p9"
      ],
      "what": "car stopped at turn 4"
    },
    {
      "kind": "restart",
      "lap_from": 10
    }
  ]
}
```

`kind`: `safety-car`, `virtual-safety-car`, `full-course-yellow`, `yellow`, `red-flag`, `false-start`, `restart`,
`rerun`, `shortened`, `abandoned`, `other`. `lap_from` and `lap_to` (the leader's laps), or `t` (seconds from the
start) or `time` (date-time); `participants` involved; `what` as published. A heat run again is a new heat with
`replaces` (the old heat's ID); the old heat keeps its results with `status: "void"`.

The file records what happened, not the rule that caused it. A heat rerun because of a crash before the first gate
is a void heat, a new heat that `replaces` it, and `{"kind": "rerun", "participants": ["p4"], "what": "crash before
the first gate"}`. A false start is `{"kind": "false-start", "participants": ["p7"]}`, with a `restart` if the
heat was started again, and a `penalties` entry on the racer's result if one was given. The rule itself (when a
heat is rerun, what a false start costs) goes in `rules`.

For a partial rerun, keep both heats. Use a race control entry to identify who reran and why.
Reserve `replaces` and a whole-heat `void` for replacement of the entire heat. Preserve the published
classification or progression for the affected places. If the source leaves the choice of which attempt
counts unresolved, record any reconstruction separately in an interpretation file.

## Knockout qualifying

Each part is a session (`Q1`, `Q2`, `Q3`) with the same `group` and `format.type: "knockout"`:

```json
{
  "id": "q1",
  "name": "Q1",
  "group": "Qualifying",
  "kind": "qualifying",
  "format": {
    "type": "knockout",
    "measure": "best_lap",
    "cut": {
      "advance": 15,
      "to": "q2"
    }
  }
}
```

`format.cut`: the best `advance` go on to the session `to` (each with a progression, reason `advance`); the rest
are out and placed after them in this part's order. The organizer's result is a `qualifying` classification; the
start order, with grid penalties, a `grid` classification (`"session": "race"`).

## Stages added up

Rally stages, two-run slalom and downhill, multi-day races decided on total time: each stage or run is a session
(`kind: "stage"`, a `group` for each day or leg of stages), and the result is a classification that adds them up:

```json
{
  "id": "overall",
  "kind": "official",
  "published": true,
  "measure": "total_time",
  "sessions": [
    "ss1",
    "ss2",
    "ss3"
  ],
  "entries": [
    {
      "participant": "p2",
      "position": 1,
      "mark": 1432.8,
      "by_session": {
        "ss1": 471.2,
        "ss2": 488.0,
        "ss3": 473.6
      }
    }
  ]
}
```

`sessions`: the sessions added up. `by_session`: each one's value. Time penalties go in each stage entry's
`penalties` (`time_s`); a missed stage is that stage entry's `status`.

## Head to head and reaction times

Drag racing, sprints, side-by-side pairs: each pairing is a heat of two in a bracket. Per entry:

- `reaction_s`: start signal to moving off. A false start ("red light") is a `penalties` entry.
- `total_time`: the elapsed time. `speed`: `{"value": 312.4, "unit": "km/h", "where": "trap"}`.
- `dial_in_s`: the time the racer predicted, in bracket racing; a run quicker than it ("breakout") is a `penalties`
  entry. A handicap start is `start_offset_s`.

## Elimination and points races

On the heat:

- `eliminations`: `[{"lap": 3, "participant": "p9"}, ...]`, who went out on which lap (elimination races; the
  measure is `elimination`, last out first).
- `sprints`: `[{"lap": 10, "order": ["p3", "p1", "p7", "p2"], "points": [5, 3, 2, 1]}, ...]`, the order at each
  sprint lap and the points it gave (points races). `laps_gained` on an entry: laps gained (+) or lost (−) on the
  field. The entry's `points` is the total.

## Handicaps

`handicap` on an entry or a participant: `{"system": "valley_rating", "value": 1.023, "applies": "multiply"}`.
`applies`: `multiply` (a time correction factor: sailing ratings), `add_s` (seconds added), `start_offset_s` (a
staggered start), `laps` (laps given). The result after it is the measure `corrected_time`. Discards within an event
(the worst races of a regatta dropped) use `by_heat` and `dropped`, as in standings.

## Entering and registration

Entry terms are public and go in the race file, on the event (and on a class, for class-specific terms):

```json
{
  "entry": {
    "opens": "2026-03-01",
    "closes": "2026-05-15",
    "max_entries": 64,
    "fees": [
      {
        "amount": 30,
        "currency": "EUR",
        "note": "per team"
      },
      {
        "amount": 20,
        "currency": "EUR",
        "class": "junior"
      }
    ],
    "requirements": [
      {
        "what": "racing licence number",
        "required": true
      },
      {
        "what": "minimum age",
        "value": 14
      }
    ],
    "contact": "races@example.org",
    "url": "https://example.org/enter"
  }
}
```

Each racer's own entry is private and goes in a separate **entries file**, `EVENT.entries.orr.json`, kept by the
organizer and never published with the race file. A race file never holds registration, payment or contact
details, so publishing it can never leak them.

```json
{
  "orr": "0.11",
  "kind": "entries",
  "event": "example-valley-open-2026",
  "updated": "2026-05-14T18:00:00Z",
  "entries": [
    {
      "participant": "p1",
      "status": "confirmed",
      "registered_at": "2026-04-02",
      "paid": true,
      "paid_at": "2026-04-02",
      "checked_in": true,
      "checked_in_at": "2026-06-13T08:30:00Z",
      "checks": [
        {
          "what": "tech inspection",
          "passed": true,
          "by": "race director"
        },
        {
          "what": "licence",
          "passed": true
        }
      ],
      "contact": {
        "email": "racer@example.org"
      }
    }
  ]
}
```

- `event`: the race file's event `id`. `participant`: the participant `id` in that race file.
- A participant can register once per class. Set `class` on each registration and
  list any `divisions` entered in that class. Keep one participant ID across all classes.
- `status`: `registered`, `waitlist`, `confirmed`, `withdrawn`, `cancelled`. `paid` is yes or no only (with
  `paid_at`): never amounts, payment details or card data. `checks`: what was checked, whether it `passed`, `by`
  whom, `at` what time.
- A club site keeps both files: it publishes the race file and keeps the entries file to itself. A racer who
  entered and did not start is `status: "dns"` in the heats they were listed in (see "Listed but did not start").

## Ratings

What a named rating system said about the racers, at a date. ORR never computes a rating: it records one, like a
published result. The same `ratings` block can appear in several records.

- A [leaderboard](leaderboards.md) can hold a rating table on its own or alongside standings.
  Each dimension may record a `previous_rank` for comparison with its current `rank`.

- a **race file**: the ratings as the racers entered (`when: "before"`, for seeding and strength of field), or once
  the race was counted (`when: "after"`);
- a **season file**: rating tables over the season, each at a date or `after_round` (next to the `standings`);
- a **racers file**: a racer's rating history, from many blocks at different dates.

A [profile](profiles.md) carries one racer’s recorded rating observations in a form
that can be shared on its own.

A file can hold several systems, the same system at several dates, and one block per class, region or discipline
(`scope`), so a racer's record can show each rating apart.

```json
{
  "ratings": [
    {
      "id": "pre",
      "system": "Example Rating",
      "version": "2",
      "as_of": "2026-05-08",
      "when": "before",
      "scope": {
        "region": "world",
        "discipline": "5-inch racing"
      },
      "dimensions": [
        {
          "key": "overall",
          "name": "Overall",
          "unit": "points",
          "higher_is_better": true
        },
        {
          "key": "speed",
          "name": "Speed",
          "parent": "overall"
        },
        {
          "key": "racecraft",
          "name": "Racecraft",
          "parent": "overall"
        },
        {
          "key": "safety",
          "name": "Safety",
          "unit": "licence and rating"
        }
      ],
      "primary": "overall",
      "field": [
        {
          "dimension": "overall",
          "value": 1812,
          "method": "mean of the top 4"
        }
      ],
      "entries": [
        {
          "participant": "p1",
          "values": {
            "overall": {
              "value": 1843,
              "rank": 12,
              "of": 2380,
              "uncertainty": 45,
              "count": 18
            },
            "speed": 1902,
            "racecraft": 1790,
            "safety": {
              "value": 3.87,
              "grade": "A"
            }
          }
        }
      ]
    }
  ]
}
```

- `system` (required), `version`, `as_of` (the date or time the ratings stood at), `when`: `before` (as the racers
  entered) or `after` (once this race was counted), `class`, `scope` (the pool: region, discipline, class ...),
  `method`, `url`, `source`, `note`.
- `dimensions`: what the system measures, as many as it has: `key` (required), `name`, `unit`, `higher_is_better`,
  `min`, `max`, `about`, and `parent` (the key of the dimension it is part of, for a breakdown). `primary` is the
  key that orders racers.
- `entries`: one per racer, `participant` and `values`, keyed by dimension. A value is a number (or text), or an
  object with `value` and any of: `rank` and `of` (place in the pool and its size), `percentile`, `uncertainty`,
  `change` (since the last rating), `grade` (a licence or rating grade), `provisional`, `count` (results it rests on),
  `as_published`.
- `field`: the system's own figures for the whole field (strength of field), each with its `dimension`, `value`
  and `method`.

A rating system's results for the race itself (points earned, the race's weight) belong to that system. Put them in
`ratings` with `when: "after"` only as published, at a date, so the file stays true when the system changes.

## Measures

One vocabulary for every time, count and score, used in `format.measure`, as keys in `marks`, in a
classification's `measure` and in `rules.win.type`. `N` is a whole number written in the name (`best_3_consecutive`,
`best_2_consecutive`, `time_17_laps`).

| Measure | Value | Meaning |
|---|---|---|
| `best_lap` | seconds | fastest single valid lap |
| `best_N_consecutive` | seconds | fastest N consecutive valid laps within one run, summed |
| `best_N_consecutive_avg` | seconds | the same, divided by N |
| `best_N_laps` | seconds | the N fastest laps, not necessarily consecutive, summed |
| `best_N_laps_avg` | seconds | the same, divided by N ("average of the 3 best laps") |
| `time_N_laps` | seconds | from the start signal to the end of lap N in one run, holeshot included ("best 3-lap race time"; a full-distance time when N is the race distance) |
| `total_time` | seconds | the run's total time as published, laps not stated |
| `avg_lap` | seconds | average of all laps in the run |
| `laps` | count | laps completed |
| `laps_then_time` | `{"laps": 17, "time": 290.64}` | most laps, then the time taken to do them ("17L-04:50.64") |
| `first_to_laps` | position | order across the line in a race to N laps (`format.laps`) |
| `points` | number | points |
| `published_time` | seconds | a time the source prints without saying what it measures |
| `corrected_time` | seconds | the time after a handicap (see Handicaps) |
| `elimination` | position | order of elimination in an elimination race, last out first |

[The measure list](../schema/measures.json) defines names, value types, meanings, display
labels and recognized aliases. In JavaScript, `measure("avg 3 best laps")` returns
`best_3_laps_avg`. Unknown names raise an error. Use `published_time` when the source
prints a time without identifying its meaning. Preserve the original label in `measure_label`.
A three-lap race timed from the start uses `time_3_laps`. The fastest three consecutive
laps within a run use `best_3_consecutive`.

Which runs count (one run, best of the session, any session of the event) is said by `format.combine` for a
session and by `method` for a classification.

## Keeping the source as published

### Source citations

A source object carries at least one of `url` or `file`. It may also carry
`sha256`, `retrieved`, `title` and `note`. Use `archive` for the HTTP or HTTPS
URL of an archived copy and `archived_at` for its capture date or date-time if
known. Preserve the original `url`. Readers can offer `archive` as a fallback
when the original is unavailable. `retrieved` records when the source was read.

Use `visibility: "public"` or `visibility: "private"` when the status is known.
Public views omit sources marked `private`. Use `licence` for the terms shown
by the source, such as `CC BY 4.0`, and omit it if the terms are unknown. Accessibility
and permission to reuse are separate decisions.

Read a [race with archived citations and incomplete results](../examples/mistwood-archive.orr.json).

### Printed values

- `as_published`: an object on the event or any participant, entry, heat or session, keyed by the source's column label (or a
  short plain label such as `cell`, `flag`, `status`), with the text exactly as printed. Use it whenever the clean
  value differs from the cell: a time printed as `1:09.670` or as a fraction of a day, a place printed `=5` or `5*`,
  a typo, a status in words ("Did not complete laps", "no corrió", "OUT"), a mark "X", a flag image. Fix nothing
  inside it. One object per thing, not `KEY_as_published` keys (`result_as_published` → `as_published.result`).

  ```json
  {
    "participant": "p3",
    "position": 5,
    "status": "dnf",
    "as_published": {
      "Result": "Did not complete laps",
      "Place": "5*"
    }
  }
  ```

- **Typos and odd cells:** keep the cell in `as_published`; put the corrected value in the field only when the
  source itself shows the right one (another page, its own total). Otherwise leave the field out.
- **Places and times that disagree** (a 3rd place with a faster time than the winner's): keep what the rules use,
  normally the place, leave the contradicting value out, list the field in `withheld` and say why in `note`:

  ```json
  {
    "participant": "p8",
    "position": 3,
    "withheld": [
      "total_time"
    ],
    "as_published": {
      "Time": "0:52.10"
    },
    "note": "time faster than the winner's; place kept, time left out"
  }
  ```

- **Racer details that differ between pages** go in the participant's `aliases`.
- **Seeding from an unnamed or unpublished feeder:** entries keep `seed` as printed; the session's
  `rules.seeding` says where the seeds came from, or `{"note": "seed numbers are places in feeder heats that were
  not published"}`.

## Listed but did not start

A racer the source lists in a heat, final or main they did not start (left early, sat out, registered and never
showed): in the heat, `{"participant": "p9", "position": 4, "status": "dns"}` with the evidence in `note` or
`as_published`; in the organizer's classification, the published place with `status: "dns"`. The record keeps what
was published. What a consumer does with such a racer (a season table's points, a rating) is its own rule, not the
format's.

## Before the race: the plan

The same file can describe a race before it is run: its classes, sessions, heat sizes, how racers are seeded and
advance, how each heat is won, how ties break and how the final order is decided. Timing software can run the event
from it, racers can read it, and afterwards the results fill in the same file, so the record says what was planned
next to what happened (a cancelled round, an extra heat).

A planned session has `status: "planned"` (later `"run"`, `"cancelled"`, `"changed"`) and a `rules` block. The same
`rules` block also records, after the race, how a session was actually seeded and run.

```json
{
  "id": "r16",
  "class": "open",
  "kind": "bracket-round",
  "name": "Round of 16",
  "status": "planned",
  "rules": {
    "heat_size": 4,
    "heats": 4,
    "seeding": {
      "from": "q",
      "method": "standard bracket: 1 v 16 v 17 v 32, ..."
    },
    "win": {
      "type": "first_to_laps",
      "laps": 3,
      "time_limit_s": 120
    },
    "advance": [
      {
        "positions": [
          1,
          2
        ],
        "to": "qf",
        "reason": "advance"
      },
      {
        "positions": [
          3,
          4
        ],
        "to": "lb-r1",
        "reason": "to-elimination-bracket"
      }
    ],
    "tie_break": [
      "total time",
      "best lap",
      "qualifying position"
    ],
    "dnf": "placed below finishers, by laps completed then time"
  }
}
```

`seeding.from` is a session ID (or `{"session": "q1", "heat": "q1h2"}`); `seeding.method` and `seeding.note` say
how. File-level `rules` holds what applies everywhere: `classification` (how the final order is built, e.g.
"final, then by round reached, then qualifying"), `speed` (e.g. "best 3 consecutive laps, any session"),
`penalties` (missed gate, false start), `vehicle` (class limits), `timing` (system, minimum lap time). A class can
have its own `rules`. Each rule can say where it comes from (`source`: the rulebook URL and section).

**Repeated heats** (Chase the Ace, best of 3, sudden death, a final run three times): one session runs the same
racers again until a condition is met or a count is reached. Each run is a heat with its `run` number (`f1` run 1,
`f2` run 2…) and its own order; the session's `standings` hold the result over all runs (with `points`, `by_heat`
and `dropped` when it is scored). `repeat` says when it stops and `rank` how racers are ordered at the end:

```json
{
  "id": "f",
  "class": "open",
  "kind": "final",
  "name": "Final (Chase the Ace)",
  "format": {
    "type": "chase-the-ace",
    "measure": "first_to_laps",
    "laps": 3
  },
  "rules": {
    "heat_size": 4,
    "repeat": {
      "profile": "repeated-heats-v1",
      "until": {
        "wins": 2
      },
      "max_heats": 5,
      "rank": [
        "wins",
        "last"
      ]
    }
  }
}
```

Here the first racer to win twice wins the final. After five heats without a winner, compare wins, then the
last heat. See [repeated heats](competition.md#repeated-heats-v1) for fixed counts, dropped results, opening
eligibility and shared places. Omit `repeat` for a single final. A descriptive repeat without a named profile
can still document a local points rule or a historical result whose exact rule is unknown.

**Mains and bump-ups.** Use a [mains draw](formats.md#record-a-draw) for a ladder with one heat per main in a
single session. If the organizer runs separate sessions, for example a lower main followed by a triple A-Main,
put those sessions in a `bracket` of type `mains`. Its `rules` describe how the mains are filled. Each main's
`advance` identifies the places that move up.

```json
{
  "brackets": [
    {
      "id": "mains",
      "type": "mains",
      "sessions": [
        "c-main",
        "b-main",
        "a-main"
      ],
      "rules": {
        "run_order": "lowest first",
        "seed_from": "q",
        "main_size": 10,
        "fill": "best seeds in the A-main, leaving room for the bump-ups"
      }
    }
  ],
  "sessions": [
    {
      "id": "c-main",
      "kind": "main",
      "name": "C-Main",
      "bracket": "mains",
      "rules": {
        "seeds": {
          "from": "q",
          "positions": [
            19,
            26
          ]
        },
        "advance": [
          {
            "positions": [
              1,
              2
            ],
            "to": "b-main",
            "reason": "bump-up",
            "start": "back of the grid"
          }
        ]
      }
    },
    {
      "id": "a-main",
      "kind": "main",
      "name": "A-Main",
      "bracket": "mains",
      "rules": {
        "seeds": {
          "from": "q",
          "positions": [
            1,
            8
          ]
        },
        "repeat": {
          "count": 3,
          "score": {
            "points": [
              10,
              8,
              6,
              5,
              4,
              3,
              2,
              1
            ],
            "best_of": 2
          }
        },
        "rank": [
          "points",
          "best single result",
          "qualifying position"
        ]
      }
    }
  ]
}
```

The common variants are all settings of the same pieces:

- **How many move up:** `positions` in `advance` (top 1, top 2, top 4); a bumped racer can climb again from the main
  they land in (C → B → A), since each main has its own `advance`.
- **Where they start:** `start` ("back of the grid", "by their time in the lower main", "drawn").
- **How the ladder is filled:** `seeds` per main (`positions` is a `[first, last]` range of the seeding table), with
  the room left for bump-ups, or `fill` as a rule.
- **Mains run more than once** (triple A-main, IFMAR style): `repeat` with a fixed `count` and a `score` (points per
  position, best 2 of 3 count, or total time).
- **Last-chance qualifier:** a main whose `advance` has `reason: "lcq"`.
- **The final order:** the event's `classification` rule, usually "A-main order, then B-main, then C…, a bumped racer
  placed by their result in the higher main".

In the record, a racer's bump-up is a `progression` (`from` the C-main position, `to` the B-main, `reason:
"bump-up"`), so their path through the ladder can always be read back.

Common formats can be named and reused as templates (`"template": "double-elim-32"` on a bracket, session or
`rules`). Save the full settings used for the race. A template name alone never selects scoring rules.
See [session formats](formats.md) for standard starting values and club variations.

## Seasons

For the meaning of `previous_position`, round scores, dropped rounds and point
adjustments, see [how to read a standing](leaderboards.md#how-to-read-a-standing).

A season file (`SERIES-SEASON.season.orr.json`) links events to a calendar. Each race file
keeps its own result. The season file can start with planned dates and acquire standings as
events run. A season may span weeks or years, overlap another season, or have no known end.
Only its ID is required inside `season`. When present, `end` must be on or after `start`.

The required top-level `calendar` identifies the recurring calendar. The pair
`calendar.id/season.id` identifies the season in archives. Keep these keys stable across edits.

**League and series.** Use `league` to name the ongoing competition and
reference the organizations that operate it. Use `series` for parallel or overlapping
groups of rounds with independent scoring. See [field definitions and constraints](seasons.md#write-the-relationships)
and the [Harbor example](../examples/harbor.season.orr.json). A season with one table can
omit both fields.

```json
{
  "orr": "0.11",
  "kind": "season",
  "calendar": {
    "id": "valley",
    "name": "Valley League",
    "organizer": "Valley FPV Club",
    "country": "ES"
  },
  "season": {
    "id": "2021",
    "name": "2021 season",
    "start": "2021-02-07",
    "end": "2021-12-12"
  },
  "classes": [
    {
      "id": "open",
      "name": "Open"
    },
    {
      "id": "tw",
      "name": "Tiny Whoop"
    }
  ],
  "participants": [
    {
      "id": "ana",
      "ref": "example:r-2041",
      "name": "Ana Ruiz"
    }
  ],
  "rounds": [
    {
      "id": "r1",
      "date": "2021-02-07",
      "event": "valley-2021-02-07-open",
      "classes": [
        "open",
        "tw"
      ],
      "status": "run",
      "weight": 1,
      "must_count": false
    },
    {
      "id": "r2",
      "date": "2021-03-14",
      "event": "valley-2021-03-14-open",
      "classes": [
        "open"
      ],
      "status": "run"
    },
    {
      "id": "final",
      "date": "2021-12-12",
      "event": "valley-2021-12-12-final",
      "weight": 2,
      "must_count": true
    }
  ],
  "scoring": {
    "points": {
      "by_position": [
        25,
        20,
        16,
        13,
        11,
        10,
        9,
        8,
        7,
        6
      ],
      "beyond": 1,
      "dnf": 0,
      "dns": 0,
      "from": "finish"
    },
    "bonus": [
      {
        "for": "fastest lap",
        "points": 1
      }
    ],
    "counting": {
      "best": 2,
      "of": "rounds run",
      "note": "Count two results including the double points final."
    },
    "tie_break": [
      "most wins",
      "most seconds",
      "head to head",
      "best result in the final",
      "last round"
    ],
    "eligibility": {
      "min_rounds": 3,
      "members_only": true
    },
    "published_rule": "https://example.org/valley/2021/points"
  },
  "standings": [
    {
      "class": "open",
      "after_round": "final",
      "published": true,
      "entries": [
        {
          "participant": "ana",
          "position": 1,
          "points": 75,
          "by_round": {
            "r1": 25,
            "r2": 20,
            "final": 50
          },
          "dropped": [
            "r2"
          ]
        }
      ]
    }
  ],
  "champions": [
    {
      "class": "open",
      "participant": "ana",
      "source": "club champions page"
    }
  ]
}
```

- **Rounds:** `status` is `run`, `planned`, `cancelled` or `moved`; `event` is the race file's event ID. The
  season's own `sources` (the organizer's standings page) go in a top-level `sources` list, as in a race file.
- **Points:** `by_position` from 1st down; everyone past the table gets `beyond`; `dnf`, `dns`, `dq` and, from ORR 0.14, `dnq` give their own
  points when the rule says so. `from` is `finish` (the race's finish order), `official`, `session:ID` (one
  session's order, e.g. `session:final`) or `each-heat` (points per heat, summed).
- **Drops** (`counting`): `best` N of the rounds, or `drop_worst` K, optionally only once `drops_after` N rounds
  have been run; `must_count` rounds (often the final) can never be dropped; `weight` multiplies a round's points
  (2 = double, 0 = does not count for the title). Each standings entry says which rounds it `dropped`, so the table
  can be checked line by line.
- **Participants:** a standings `participant` is an ID from the season's own `participants` list, or a `ref`
  (`example:…`, anything with a colon) when the file has no list.
- **Standings after each round** are allowed (`after_round`), so a page can show how the title race went.
- **Ratings**: rating tables over the season go in `ratings` (see Ratings), each at a date or `after_round`.
- **Published vs built**: as with race orders, `published: true` is the organizer's table; a table we computed from
  the rounds and the rule says `published: false`. Where they disagree, the published one is the record and the
  difference goes in a `note`.
- **Champion** comes from the organizer when they named one; otherwise from the final published standings.
- Other season shapes fit the same pieces: a single championship race (one round, `best` 1), a series final that
  decides on its own (`must_count` and all other rounds `weight` 0), points carried into a final (`seeding` of the
  final from the standings, in the race file), team championships (`participant` is a team).

### Scoring options

These optional fields describe scoring within a season or series.
### Published standings columns

ORR 0.15 standings can use `columns` on the table and `cells` on each entry.
This applies to season and series standings and standalone leaderboards.
[Published points example](../examples/published-points.season.orr.json).

- A column has a string `label` and may have a `role` of `participant` or `points`. Each role can occur at most once.
- Every entry has exactly one string cell per column. Cells require columns. Empty strings and duplicate headings are valid.
- The column and entry arrays give the published order. Display every label and cell verbatim. `position` does not reorder the display.
- Record `participant`, `position` and numeric `points` wherever known. A published row can have only cells if no racer is known.
- The printed total and the numeric total are independent. Warn when a plain decimal printed total disagrees with `points`.
  Keep ambiguous values such as `27*` and `1,234` verbatim and omit `points` unless the numeric total is known independently.
- `as_published` remains valid on earlier and new records. Writers should use one representation. When both are present, display `cells`.
- `redactedCopy()` replaces a hidden racer's designated participant cell with an anonymous label and clears the link.
  It drops explicitly removed racers' rows. Without a participant column, if any associated racer is hidden or
  removed, it omits the table's columns and cells, and keeps the remaining structured rows.
  For a team with a private member, keep the participant cell only if it exactly equals the team's own
  recorded name. Replace other cells that exactly match a recorded private name. Names in longer text
  or without a recorded identity cannot be found reliably. Review that text before publishing.


A reader can always display the published table. A calculator that cannot apply a scoring option
should report that limitation before presenting a recalculation as equivalent.

A round can score an overall class result and a division result independently. Here the
Open standings use the overall order and the Sport standings use their own final.

```json
{
  "id": "r1",
  "event": "spring",
  "classes": [
    "open"
  ],
  "results": [
    {
      "class": "open",
      "classification": "overall-open"
    },
    {
      "class": "open",
      "division": "Sport",
      "session": "sport-final"
    }
  ]
}
```

Each selector gives the destination season class and exactly one source ID in that race. Use a current
participant `finish` or `official` classification, or the standings of a named session. The race class
must match the destination unless `source_class` names it explicitly. These selections replace
`points.from` for the whole round. Give each listed class at least one source, with at most
one selection per class and division, plus one overall. The source must match the selected
division. Keep the same `division` on related standings, champions and ratings. Do not count
the same source twice. One event can serve multiple rounds when their explicit class lists are disjoint.
Use the ordinary `from: "session:ID"` form when the same session supplies every round.

Example `scoring` for one point per participant beaten, one point for participating, and podium bonuses:

```json
{
  "points": {
    "from": "finish",
    "field_points": {
      "per_beaten": 1,
      "participation": 1,
      "podium": [
        5,
        3,
        1
      ]
    },
    "use_position": [
      "dns"
    ]
  },
  "counting": {
    "of": "rounds run",
    "drop_fraction": {
      "numerator": 1,
      "denominator": 3,
      "rounding": "floor"
    }
  }
}
```

- `field_points` replaces `by_position` and `beyond`. Count strictly lower placed entrants in the
  same field. Add the participation amount and the bonus at the printed position, with zero bonus beyond
  the list. Tied racers do not beat one another. For places 1, 2, 2, 4 the example awards 9, 5, 5, 1.
  A gap unexplained by ties needs review. A partial order cannot establish field size.
- `use_position` scores a listed status (`dns`, `dnf`, `dq`, `dnq`) by an explicit position. Never infer a
  missing place. A status cannot also have a fixed points value. Fixed-status rows are outside the
  placed field. Awarding a place to a nonstarter does not make that result a start.
- `drop_fraction` replaces `best` and `drop_worst`. Multiply the number of rounds run in the class
  by the fraction, then round the drop count down (`floor`), up (`ceil`) or to nearest with halves up
  (`round`). The numerator must be smaller than the denominator. Apply `drops_after` and protect
  `must_count` rounds. Absences use up drops before recorded results. With five rounds and the example
  fraction, drop one and count four. With one absence all four recorded results count.

## Transponders and timing readings

How the timing knew who crossed the line. Not gear: a field of its own.

```json
{
  "participants": [
    {
      "id": "p1",
      "callsign": "JBerg",
      "transponder": {
        "system": "acme",
        "id": "1234567"
      }
    }
  ]
}
```

A heat can record the transponder used for that run.

```json
{
  "entries": [
    {
      "participant": "p1",
      "channel": "R1",
      "frequency_mhz": 5658,
      "transponder": {
        "system": "valley_timer",
        "id": "node 1"
      }
    }
  ]
}
```

- `transponder`: `system` (the timing system's name, lower-case, named by the writer the way `ids` systems are) and
  `id` as the timer knows it: a tag number, a timer node, a lane. A list when a racer used several.
- On a participant: what the racer used for the event. On a heat entry: what the timer used for that racer in that
  heat; it overrides the participant's, as with `equipment`. A video channel goes in `channel` and `frequency_mhz`.
- How long a tag or channel stays with a racer (a heat, an event, years) is up to the organiser; the format records
  what was used. Anything more a timing system wants to keep goes in an extension (see "Extension examples").

### passes: the individual readings

A heat can keep every crossing the timer recorded, before or apart from how they were credited. Laps on an entry are
the result; passes are the evidence. Both can be present, and a file may have passes and no laps.

```json
{
  "passes": [
    {
      "t": 3.412,
      "gate": "finish",
      "transponder": "node 1",
      "participant": "p1",
      "lap": 0,
      "signal": 142
    },
    {
      "t": 17.03,
      "gate": "finish",
      "transponder": "node 1",
      "participant": "p1",
      "lap": 1
    },
    {
      "t": 17.41,
      "gate": "finish",
      "transponder": "node 1",
      "status": "deleted",
      "note": "double count"
    },
    {
      "t": 30.66,
      "gate": "finish",
      "transponder": "1234999",
      "status": "unassigned"
    },
    {
      "t": 31.1,
      "gate": "finish",
      "participant": "p2",
      "entered": "manual",
      "note": "added by the race director"
    }
  ]
}
```

- `t`: seconds from the heat's start (or `time`, a clock time as recorded, when there is no start). `gate`: `finish`
  unless the timing has split gates.
- `transponder`: the `id` the timer read. `participant`: who it was credited to, when known. `lap`: which lap it
  counted as (0 for the first crossing after the start).
- `status`: `counted` (the default), `deleted` (removed by an official or the software), `unassigned` (a tag nobody
  in the heat was registered with, such as a timer's "UNKNOWN"). `entered`: `timer` (the default) or `manual`.
- `signal`: the reading's strength as the timer recorded it (peak RSSI, hit count), in the timer's own units.
- `note`: the reason for a deletion or a manual pass, as published.

This is what settles a lap credited to the wrong racer, and it lets a reader rebuild the laps under different rules
(minimum lap time, a different count of laps).

## Racers files

A race file knows who raced that race (`ids`, `ref`, `licence`, `aliases`, `transponder`). A racers file ties
participants across many race files into people, so two rankings can share one, or a timing site that knows its racers
can publish one. It records links and their evidence, never the rule that decided them: how a tool matches entries to
racers is that tool's own rule, as with any use of the data.

```json
{
  "orr": "0.11",
  "kind": "racers",
  "by": "example-ranking",
  "date": "2026-12-13",
  "racers": [
    {
      "id": "example:racer:p-0001",
      "name": "Rook Vale",
      "callsign": "Clock-Tern",
      "names": [
        {
          "name": "Rook Vale",
          "from": "2017-10-13"
        }
      ],
      "callsigns": [
        {
          "callsign": "CLOCKTERN",
          "from": "2017-10-13"
        }
      ],
      "countries": [
        {
          "country": "ES",
          "from": "2017-10-13",
          "source": "Example club results archive, autumn 2017"
        }
      ],
      "ids": {
        "valley_league": "clock-tern"
      },
      "transponders": [
        {
          "system": "acme",
          "id": "1234567",
          "from": "2019-03-01"
        }
      ],
      "entries": [
        {
          "race": "example-valley-open-2017",
          "participant": "p5",
          "basis": "same callsign and country"
        }
      ]
    }
  ],
  "merges": [
    {
      "into": "example:racer:p-0001",
      "from": "timer:ES:CLOCKTERN",
      "date": "2026-12-13",
      "reason": "the same racer under a timing handle"
    }
  ],
  "splits": []
}
```

- `racers[].id`: stable, never reused. `name` and `callsign` give the preferred
  real name and callsign spelling. Preserve earlier spellings and when they were
  used in `names` and `callsigns`. Use `countries` for dated country records.
  Each country record may carry `from`, `to`, `source` and `basis`. Keep an
  open boundary absent when the source leaves it unknown. `ids` uses the same
  syntax as on a participant.
  `transponders`: identifiers the racer used over time, with `from` and `to`.
- `private: true` tells public readers to withhold the racer record. A shared
  copy should also withhold linked results as needed to keep the racer private.
- Set `title_form` to `feminine` or `masculine` only when the racer supplies
  that choice. Use `title_form_source` to cite the racer's statement when it
  can be cited. Leave it absent when no statement is available.
- `ratings`: rating tables, the same blocks as in a race file (see Ratings), with `participant` set to a racer `id`.
  A racer's history in one system is every block of that system, by `as_of`.
- `entries`: which race participants are this racer: the race file's event `id` and the participant `id`, with the
  `basis` for the link. `merges` and `splits` keep the history when two racers turn out to be one, or one two.
- Personal data follows the participant rules: optional everywhere, published only as the sources published it.

### Merging accounts and splitting results

[Example registry](../examples/valley.racers.orr.json) · [Preferred and private records](../examples/mistwood.racers.orr.json) · [Registry schema](../schema/racers.schema.json)

Save the file as `club.racers.orr.json`. Only `orr`, `kind` and `racers` are required at
the root. Give the registry a stable `id` to target it with [ORR Changes](changes.md).
Use `by`, `date` and `note` for the maintainer, edition date and context.

- A merge redirects `from` to `into`. Each source has one target. A chain must end at a
  listed racer and cannot loop. Both IDs may remain listed to preserve earlier information.
- A split moves only the listed `entries` from one identity to another. Give each entry a
  `race` event ID and a local `participant` ID. In the example, a shared timing account usually
  belongs to `club:1`. Only participant `p4` at `spring` belongs to `club:2` instead.
  Both endpoints must resolve to distinct listed racers. Each entry can have one original
  link and one split from that link. Keep superseded decisions in the correction trail.
- Include a `reason` with each merge or split. Add `by`, `date`, `source` or `note` where known.
  Dates document decisions. Replay the [correction trail](changes.md) to recover an earlier mapping.
- Use one event ID per race within a registry. Keep separate registries for archives whose
  event IDs overlap. A race's participant IDs and recorded positions stay intact.
- A shared callsign, account or transponder can be evidence of a possible match. The file
  does not prescribe automatic matching. Keep unresolved entries separate for review.

For example, an organizer who finds that a timing account was lent out for one race can add
a split, record the correction and recalculate the relevant standings. The original
race and earlier registry remain available for comparison. Keep identity evidence and history
private unless explicitly cleared for sharing.

### Partitioned racer registries

A single racers file works for most clubs. When a registry grows, a directory or ZIP
can hold the same record in parts. A reader can look up a racer by ID without
loading every name and race entry. Correcting a callsign changes one data file and
the manifest. [Try a lookup in JavaScript](javascript.md#read-one-racer).

The root `collection.orr.json` uses the registry's `orr` version, `kind` set to `"collection"`,
`layout` to `"registry"` and `partition` to `"racer"` or `"bucket"`. Copy the registry
`id` if present. Its `files` array lists each part once with `kind` set to `"part"`,
its `section`, its exact relative `path` and the lowercase hexadecimal `sha256` of
its stored bytes. Use UTF-8 JSON. Omit unlisted files.

| Section | Path | Contents |
|---|---|---|
| `registry` | `registry.orr.json` | Registry metadata, ordered `racer_ids` and a `sections` list |
| `racers` | `racers/<hash>.orr.json` | One racer object in the `racer` layout |
| `racers` | `racers/<prefix>.orr.json` | One nonempty array in the `bucket` layout |
| `merges`, `splits`, `ratings` | `merges.orr.json`, `splits.orr.json`, `ratings.orr.json` | Original array for each present section |

The header keeps all original root fields except `racers`, `merges`, `splits` and
`ratings`. Replace `racers` with its IDs in the same order under `racer_ids`. List
each present optional array once in `sections`, including empty arrays. Use `[]`
when none are present. An empty registry has no racer parts.

To locate a racer, take the SHA-256 of the UTF-8 bytes of the JSON string for its
exact ID, including the quotes, using ECMAScript `JSON.stringify(id)` with no
trailing newline. Use all 64 lowercase hex digits for `hash` or the first two for
`prefix`. For example, `club:1` and `club:341` both go in `racers/00.orr.json` in
the bucket layout. Sort each bucket by ascending ID in UTF-16 code unit order.
The path stays the same across name changes, insertions and reordering within a
layout. These hashes provide stable paths. Anyone with a bucket can read every
identity in it.

Verify a part's checksum and address before using it. To assemble the registry, check
the header ID against the manifest, require exactly the listed sections, and match
every racer once to `racer_ids`. Restore the original array order and remove the two
header lists. Validate the entire racers record, including links, redirects, splits,
ratings and extensions. The [content fingerprint](#canonical-content-fingerprints) covers the
assembled record. Changing only the layout preserves that fingerprint.

## Interpretation files

[Example](../examples/valley-recount.interpretation.orr.json). Someone's own reading of a race or a season, done their way: a finish order rebuilt by hand, a podium remembered from
a forum post, a season table recounted under other rules. It need not follow anyone else's rules, and it needs no race
file, so it is also how old races with only a partial record get in. A ranking chooses which interpretations it uses.

```json
{
  "orr": "0.11",
  "kind": "interpretation",
  "by": "Jonas Berg",
  "date": "2026-12-13",
  "about": {
    "race": "valley-2016-10-15-open",
    "name": "Valley Open, 15 Oct 2016",
    "date": "2016-10-15"
  },
  "orders": [
    {
      "kind": "finish",
      "class": "open",
      "method": "the club's printed final, read from the photo of the board",
      "complete": false,
      "entries": [
        {
          "position": 1,
          "racer": "example:racer:p-1",
          "name": "Ana Ruiz"
        },
        {
          "position": 2,
          "name": "Kestrel"
        }
      ]
    }
  ],
  "sources": [
    {
      "url": "https://example.org/post",
      "note": "results photo"
    }
  ],
  "note": "..."
}
```

- `about`: what it interprets: `race` (a race file's event `id`), or `season` (a season file's `calendar` and
  `season` ids), or, when there is no file, `name`, `date` and where (`venue`, `country`).
  Any object can carry a `note` or an `x-` extension. Any other key is ignored and
  reported as a warning.
- `orders`: each with `kind` (`finish`, `speed`, `qualifying`, `standings` for a season table), `class`, `method`
  (how it was read or decided, in words), `complete` (false when only part of the field is known) and `entries`
  (`position`, and `racer` from a racers file or `participant` from the race file or just a `name`; `mark` and
  `points` when given).
- `by` identifies the author. `date` records when they made the interpretation.
  `sources` can identify the documents behind the reading.
- `id` is an optional stable ID. Give one to each of several readings of the same race. [Changes](changes.md)
  identify a file without one by the race ID in `about.race`. A collection can list that file under the
  same race ID or with no `id`.
- For a division order, include the original `division` as well as the class.
- If the same class ran more than one contest, use the original `field` on each
  applicable order. Each `participant` or `racer` ID may occur once per order. Names
  can repeat. Use only one identity type per row, optionally alongside a display name.
- When the exact source matters, add its `content` fingerprint to `about`. The `revision`
  field can also pin a [legacy revision](legacy-history.md). An interpretation can never
  claim `published: true` as an organizer result.

## Rulings

A ruling records an actual decision by an authority. Use it when a race director grants a
rerun, a jury applies a penalty or a league makes a one-off exception to its points system.
An unexplained difference between the handbook and a published award stays an unexplained
difference. Preserve the published result and document the calculation separately.

A race, season or [event](events.md) can have a top-level `rulings` array. This entry from the
[Valley Open](../examples/valley-open.orr.json) refers to one attempt.

```json
{
  "id": "refund-1",
  "scope": {
    "session": "q",
    "heat": "h1",
    "participant": "a"
  },
  "by": "Race director",
  "date": "2026-06-10",
  "decision": "Refund the first attempt.",
  "reason": "A timing fault affected this run.",
  "source": "Qualifying log, decision 1"
}
```

| Field | Meaning |
|---|---|
| `id` | Required, unique within this record's rulings. |
| `by` | Required. The person or body that issued the ruling. An official role is enough. |
| `scope` | Required. Identify the affected record or subset as described below. |
| `decision`, `reason` | Required text. State what the authority decided and why. |
| `date`, `source` | Date of the decision and a citation to the evidence, when known. |
| `supersedes` | ID of an earlier ruling in this array that this one replaces. Each earlier ruling may be replaced once. Keep it in the record. |

Use `{"whole":true}` alone for a decision applying to the entire record. Otherwise give
one or more local references. A race allows `class`, `division`, `participant`, `session`, `heat` and
`classification`. A heat requires its session. A named participant must have an entry in
that heat. A season allows `class`, `division`, `participant`, `series` and `round`. The participant may
also be an external reference. When both series and round are specified, the round must
belong to that series. A specified class must be eligible for the series and round. The class must agree with any named session or classification that identifies a class.

A ruling documents authority. Its text never runs as a scoring instruction. Store the effect
on the affected record, such as a [refunded attempt](rules.md#connecting-attempts-to-a-race)
or published points. Keep the original laps and rule edition. Use [ORR History](changes.md)
to preserve a change to the record. An [interpretation](#interpretation-files) can explain
an alternative calculation without changing the organizer's decision.

## Reusable rules files

A [rules file](rules.md) defines one version of a competition rule and supplies examples with expected results.
Use `rule_ref` on a season, series, stage, eligible session or interpretation order to identify its
exact edition and content. Ordinary race `rules`, season `scoring` and published results remain usable independently.
A race or season can list [multiple stages](rules.md#multiple-stages) in `stages`.
See [season points](rules.md#season-points-v1), [qualifying attempts](rules.md#qualifying-attempts-v1) and
[competition profiles](competition.md) for timing reviews, boards, invitations, brackets and finals. The [schema](../schema/rules.schema.json)
describes the file and reference.

## Collections: many files as one

An [event program](events.md) requires a collection at version 0.10 or later. Leave older members
at their original version. Resolve the program by typed IDs after checking
the manifest and member hashes. Packaging races together implies no membership.

See the [meet layout](meet.md#a-meet-directory-or-zip) for a single competition split
across files, optionally with [one file per heat](meet.md#one-file-per-heat).
A [partitioned racer registry](#partitioned-racer-registries) uses the same collection
structure to store identities by ID or in groups.

Race, event, season, racers, interpretation and rules files are separate files that point at each other by id. A collection
hands a set of them over as one: a season with its races, a whole archive, a benchmark dataset. It is a folder (or the
same folder as a `.zip`) with a manifest, `collection.orr.json`, at its top:

```json
{
  "orr": "0.11",
  "kind": "collection",
  "id": "valley-2021",
  "name": "Valley League 2021, all races",
  "by": "valley-fpv-club",
  "date": "2026-12-13",
  "licence": "CC-BY-4.0",
  "url": "https://example.org/valley-2021.zip",
  "files": [
    {
      "path": "valley-2021.season.orr.json",
      "kind": "season",
      "id": "valley/2021",
      "sha256": "a09b8f1cf4ceaed203deb839dd205d7c6e5fe4b9dfc9d5f7dd8f597e094e55fc"
    },
    {
      "path": "races/valley-2021-02-07-open.orr.json",
      "kind": "race",
      "id": "valley-2021-02-07-open",
      "sha256": "228b48a56dbc2ecf10393227ac9c9dc943881fd7a55452e12a09107476bef2b2"
    },
    {
      "path": "racers.orr.json",
      "kind": "racers",
      "sha256": "5fb1679e08674059b72e271d8902c11a127bb5301b055dc77fa03932ada56a56"
    },
    {
      "path": "rules/valley.rules.orr.json",
      "kind": "rules",
      "id": "valley",
      "version": "1",
      "sha256": "caeba612263ca03e34528e7f142933623fc42c0ac65790ba09e1a4e37aad15c1"
    }
  ],
  "note": "..."
}
```

- `files`: every file in the set, with its `path` inside the folder, `kind`, `id` (the race's event id, the season's
  `calendar.id/season.id`, or the rules ID with a separate `version`), and `sha256` so a reader can tell a file was not changed. A file kept elsewhere has a `url`
  instead of a path inside the folder.
- `validate()` and `orr validate collection.orr.json` check a manifest against its
  [schema](../schema/collection.schema.json). Use `orr collection verify` to compare it with the files it lists.
- `by`, `date`, `licence` (an SPDX id, or the terms in words), `url` (where the official copy of the collection is),
  `note`. A collection can list another collection as a file, so a big archive can be made of seasons.
- A single file is enough to share one race.
- The [portable archive rules](portable-archives.md#carry-the-source-files) define
  local evidence members for generic collections using ORR 0.10 or later. Offline verification
  requires local members. The reference tools never download external URLs.
- In a season ZIP, use a nonempty collection `id` and a format version at least as
  recent as every current member. A collection with `missing_races` requires ORR 0.6 or later.
  Keep the original version markers on older members.
- The [JavaScript season ZIP profile](javascript.md#season-zips) can preserve a gap
  using `missing_races` in the manifest, an array of objects with the absent `event`
  ID and a nonempty `reason`. Each declaration applies to one event, even if several
  rounds or versions refer to it. Omit it once the file is included. A missing race
  remains distinct from an included race whose lap or result evidence is partial.

## Canonical content fingerprints

This is the [JSON Canonicalization Scheme](https://www.rfc-editor.org/rfc/rfc8785) (RFC 8785).
Compute a content fingerprint as lowercase hexadecimal SHA-256 of compact UTF-8
JSON. Sort object keys recursively in UTF-16 code unit order, keep array order
and use ECMAScript primitive serialization. Use interoperable JSON values and
unique object keys. A collection's file checksum covers the exact file bytes.

The text that is hashed is the **canonical form**. In full:

- **Objects.** `{`, the members in order of their names, `}`. Names are compared by UTF-16 code unit, so `"10"` comes
  before `"2"`, `"Z"` before `"a"`, and a name written with a surrogate pair before one starting at U+E000 or above.
  A member is `"name":value`. Members are separated by `,`. There is no space or line break anywhere.
- **Arrays.** `[`, the items in their own order separated by `,`, `]`.
- **Numbers.** As ECMAScript writes them: `1.0` is `1`, `-0` is `0`, `1e21` is `1e+21`, `0.0000001` is `1e-7`.
  A file is read as IEEE 754 double precision first, so write no number that a double can't hold exactly.
- **Strings and names.** Between `"` marks. Only `"`, `\` and the control characters below U+0020 are escaped:
  `\"`, `\\`, `\b`, `\t`, `\n`, `\f`, `\r`, and `\u` with four lowercase hexadecimal digits for the rest.
  Every other character is written as itself in UTF-8, including `/`, U+007F and all text outside ASCII.
  Text is not normalized. The same letters in another Unicode form give another fingerprint.
- **`true`, `false` and `null`** as written.
- **Nothing is left out.** The fingerprint covers every member of the value, including the `orr` version, names and `x-` members.
- **Refused.** A value JSON can't hold, such as `NaN`, an infinity or a missing value.
- **The result** is the SHA-256 of that text as UTF-8, written as 64 lowercase hexadecimal characters.

For every value RFC 8785 accepts, this text is the text RFC 8785 gives, so any tested implementation of that standard
can be used. The standard leaves three things to the reader of the file, and they decide whether two files
that differ can share a fingerprint:

- **A repeated member name.** A JSON reader usually keeps the last one without saying so. A file with a repeated name
  MUST be refused before fingerprinting.
- **Numbers.** A number is the IEEE 754 double nearest to what is written, as RFC 8785 requires. `95.412`, `95.4120` and
  `9.5412e1` are one number and give one fingerprint. A decimal of up to 15 significant digits always comes back as
  written, which covers every lap time. An integer beyond 9007199254740991 in either direction is not exact and MUST
  be refused; write a longer ID as a string.
- **Half of a surrogate pair** in a string or member name is not Unicode and has no UTF-8 form. RFC 8785 refuses it and
  so MUST an implementation.

`parseStrict(text)` reads JSON text or UTF-8 bytes and refuses all three. `fingerprint(value)` takes a value that has
already been read. It does not see a repeated name, and it writes half of a surrogate pair as an escape where
RFC 8785 refuses, so read a file with `parseStrict` first.

**The rule has a name, `orr-whole-1`**, exported as `WHOLE_RULE`. Store the name beside a fingerprint wherever one is
kept. A released rule never changes. A different rule gets a different name, and software MUST go on computing the old
one for as long as fingerprints made with it are in use. The fingerprint is taken of the record as it stands. It is not
upgraded first, and it covers the `orr` member, so [upgrading](migration.md) a record to a later format version gives it
a new fingerprint.

`canonical(value)` returns that text and `fingerprint(value)` its SHA-256. Both are also in
`open-race-record/fingerprint`, a file that loads nothing else. The
[fingerprint vectors](../conformance/README.md#fingerprint-vectors) give values and file texts, their canonical text and
their fingerprints, and texts that must be refused, for an implementation in any language to check itself against.

### Fingerprint without names

**New and optional.** The content fingerprint above is unchanged and remains the fingerprint wherever this
specification says "fingerprint" without saying more.

A content fingerprint changes when anything changes, including the spelling of a racer's name. The fingerprint
without names covers what happened in a race and leaves out who the people are. It stays the same when a
participant's name is corrected, removed or added. It changes when a position, time, lap, status, penalty, date,
class or division changes, and when a result moves to another participant. It is defined for race records only.
The rule is named `orr-without-names-1`. Keep that name beside a stored fingerprint, so a later rule can be told apart.

Take the race record and make this copy of it:

1. **Leave out the `orr` member and every member of the record itself whose name starts with `x-`.**
   The version number and extension members on the record aren't part of the result.
2. **Reduce each item of `participants` to these members, where present:** `id`, `type`, `members`,
   `divisions`, `class_divisions` and `handicap`. These are its ID in this record and what decides where it races. Every other
   member is left out, including any `x-` member and any member a later version adds.
3. **Put every string and member name in Unicode Normalization Form C (NFC).** If two member names of one object
   become the same text, refuse the record. Refuse it too if any string or member name holds half of a surrogate pair.
4. **Change nothing else.** Array order is kept, and the order of `participants` counts.

The fingerprint without names is the content fingerprint of that copy.

What step 2 leaves out of a participant in this version: `ref`, `name`, `callsign`, `aliases`, `unnamed`, `team`, `club`,
`sponsors`, `orgs`, `country`, `representing_country`, `hometown`, `gender`, `birth_date`, `age`, `age_date`, `licence`,
`national_licence`, `ids`, `number`, `transponder`, `vehicle`, `equipment`, `url`, `as_published`, `source` and `note`.

A participant is told apart only by its `id` in this record, which every race record must have. `ref`, the identity
that links a participant to the same racer in other records, is left out, so nothing the fingerprint covers
connects one race to another. So:

- **It does not say who a participant is.** If a participant is pointed at a different person and every position stays
  the same, this fingerprint stays the same. The content fingerprint changes. Use the content fingerprint, or a
  separate statement, where that matters.
- **An ID MUST stay the same from one version of a record to the next** if the fingerprint is to be compared between
  them. A writer that numbers participants afresh on each export, or after removing an entrant, produces a new
  fingerprint with no result changed.
- **An ID SHOULD NOT be made from a name.** If the ID is `tomas-lindqvist`, leaving the name out hides nothing,
  and correcting the spelling in the ID changes the fingerprint. Use IDs that say nothing, such as `p1`.
- **Text outside the participant list still counts.** A note, a printed cell in `as_published`, a title or a web address that
  spells a racer's name is covered like any other member. Refer to a participant by ID in such text if the fingerprint
  must survive a change to the name.

The record is taken as it stands and is not upgraded first. Because step 1 leaves `orr` out, an
[upgrade](migration.md) that changes nothing else keeps this fingerprint, and one that rewrites any other member changes it.
The rule's name is exported as `WITHOUT_NAMES_RULE`. As with `orr-whole-1`, the rule never changes once released.

`withoutNames(record)` returns the copy and `fingerprintWithoutNames(record)` its fingerprint.

```js
import {fingerprint, fingerprintWithoutNames} from "open-race-record/fingerprint";

const before = {orr:"0.11", kind:"race", event:{id:"quarry-sprint-2031", date:"2031-05-17"},
  participants:[{id:"p1", name:"Tomas Lindqvist"}],
  classifications:[{id:"overall", kind:"official", published:true, entries:[{participant:"p1", position:1}]}]};
const corrected = structuredClone(before);
corrected.participants[0].name = "Tomas Lindquist";

await fingerprint(before) === await fingerprint(corrected);                            // false
await fingerprintWithoutNames(before) === await fingerprintWithoutNames(corrected);    // true
```

## Changes and History

[ORR Changes](changes.md) describes edits to one or more records as a separate JSON
document. [ORR History](changes.md) preserves applied Changes in order with provenance
and the original records needed to replay them. A race, season, event or registry can
still travel alone. The [legacy revision bundle reference](legacy-history.md) covers
inverse sidecars from ORR 0.4 through 0.10.

## Example (shortened)

This is a complete race file with one qualifying result and one final. See [more examples](https://github.com/robertgentel/open-race-record/tree/main/examples).

```json
{
  "orr": "0.11",
  "kind": "race",
  "event": {
    "id": "example-valley-open-2026",
    "name": "Example Valley Open 2026",
    "date": "2026-06-13",
    "sport": "fpv-drone",
    "organizer": "Valley FPV Club",
    "country": "ES",
    "sources": [
      {
        "url": "https://results.example.org/valley-open-2026",
        "file": "sources/valley-open-2026.html"
      }
    ]
  },
  "participants": [
    {
      "id": "p1",
      "ref": "example:valley:100002",
      "name": "Luca Moretti",
      "callsign": "LMoretti"
    }
  ],
  "classes": [
    {
      "id": "open",
      "name": "Open 5-inch"
    }
  ],
  "sessions": [
    {
      "id": "q",
      "class": "open",
      "kind": "qualifying",
      "name": "Qualifying",
      "format": {
        "type": "timed",
        "measure": "best_3_consecutive"
      },
      "standings": [
        {
          "participant": "p1",
          "position": 1,
          "marks": {
            "best_3_consecutive": 40.91
          }
        }
      ]
    },
    {
      "id": "f",
      "class": "open",
      "kind": "final",
      "name": "Final",
      "heats": [
        {
          "id": "f1",
          "entries": [
            {
              "participant": "p1",
              "position": 1,
              "lap_count": 3,
              "total_time": 42.1
            }
          ]
        }
      ]
    }
  ],
  "progressions": [
    {
      "participant": "p1",
      "from": {
        "session": "q",
        "position": 1
      },
      "to": {
        "session": "f",
        "heat": "f1"
      },
      "reason": "seed"
    }
  ],
  "classifications": [
    {
      "id": "finish",
      "class": "open",
      "kind": "finish",
      "published": false,
      "method": "final, then by round reached",
      "entries": [
        {
          "participant": "p1",
          "position": 1
        }
      ]
    }
  ]
}
```

## Checks beyond the schema

JSON Schema checks the structure of each file. The [validator](javascript.md#check-files)
also checks relationships such as which participant a result names. Errors fail validation.
Warnings flag a possible discrepancy for review. They leave the supplied evidence intact.

ORR-088 flags repeated canonical race fingerprints or matching external event IDs
from the same provider when classes overlap or class information is missing. It
compares class names where available and local class IDs otherwise. ORR-089 flags identical
result rows in classifications in different classes with the same kind, measure
and scope. ORR-090 flags an event or session with listed participants and no
recorded results. Planned, cancelled and postponed activities are excluded from
the no-results warning. See the [race archive review examples](../examples/mistwood.catalogue.orr.json).

### What counts as a result

A heat entry, session standing or classification row has a result if it has
`position`, `status`, `points`, `total_time`, `gap`, `interval` or `holeshot` (even zero),
a positive `lap_count`, or nonempty `laps`, `best_laps`, `marks`, `by_heat` or `by_session`.
Being on the entry list or a starting grid is never a result. A finish table or other
non-grid classification with a result counts for the race and **every** session
it names in `session` or `sessions`. Refuse it if any of those sessions is cancelled or postponed.

### Check numbers

<!-- checks:begin (made by tools/sync.js from schema/checks.json) -->
| Code | Kind | Level | Check |
|---|---|---|---|
| ORR-001 | error | valid | ids are unique: participants, classes, courses, sessions, classifications, ratings; heat ids within a session |
| ORR-002 | warning |  | ids have no spaces |
| ORR-003 | error | valid | every racer named anywhere is in participants (or, in a season, is a participant or a ref) |
| ORR-004 | error | valid | every class named is in classes |
| ORR-005 | error | valid | when a race has several classes, a session with results must specify its class |
| ORR-006 | error | valid | every session named (in a progression, bracket, seeding, cut or advance) is in the file |
| ORR-007 | error | valid | every heat named is in its session |
| ORR-008 | error | valid | every course named is in courses |
| ORR-009 | error | valid | every bracket named is in brackets |
| ORR-010 | error | valid | every organization named is in organizations |
| ORR-011 | error | valid | a classification supersedes one that is in the file |
| ORR-012 | error | valid | a protest that names a heat also names its session |
| ORR-013 | warning |  | a participant has a name, callsign or reference when known |
| ORR-014 | error | valid | a classification cannot replace itself, directly or through other classifications |
| ORR-015 | error | valid | a classification has at most one direct replacement, in the same class, division, field, kind and scope |
| ORR-016 | error | valid | each participant or racer ID occurs at most once in an interpretation order |
| ORR-020 | warning |  | a team entry lists its members |
| ORR-021 | error | valid | each stint's racer is a member of the team |
| ORR-022 | error | valid | a stint does not end before it starts |
| ORR-023 | error | valid | stints do not overlap and are in lap order |
| ORR-024 | warning |  | stints leave no laps uncovered |
| ORR-025 | error | valid | no stint runs past the entry's last lap |
| ORR-026 | warning | consistent | a stint's time matches its laps |
| ORR-027 | error | valid | no pit stop comes after the entry's last lap |
| ORR-030 | warning | consistent | lap_count matches the laps listed |
| ORR-031 | warning | consistent | a best_N_consecutive mark matches the laps listed |
| ORR-032 | warning | consistent | points add up from by_heat, less dropped heats |
| ORR-033 | warning |  | a racer appears once in a heat |
| ORR-034 | warning | consistent | a racer appears once in a standings table |
| ORR-035 | warning | consistent | a racer appears once in a classification |
| ORR-036 | warning |  | positions in an order never go backwards |
| ORR-037 | warning | consistent | positions are whole numbers |
| ORR-038 | warning | consistent | recorded laps and their numbers agree with the declared coverage |
| ORR-040 | error | valid | a season or leaderboard rating's after_round is a round in scope |
| ORR-041 | error | valid | a rating's class is in classes |
| ORR-042 | error | valid | a dimension's parent is another dimension of the same rating |
| ORR-043 | error | valid | a rating's primary is one of its dimensions |
| ORR-044 | error | valid | strength-of-field figures name a dimension of the rating |
| ORR-045 | error | valid | each value is for a dimension the rating declares |
| ORR-046 | error | valid | a rank is not larger than the pool it is out of |
| ORR-047 | warning | consistent | a racer appears once in a rating table |
| ORR-050 | error | valid | every round named in standings is a round in scope |
| ORR-051 | warning | consistent | standings points add up from by_round, less dropped rounds, plus signed adjustments |
| ORR-052 | error | valid | a fractional drop is less than one |
| ORR-053 | error | valid | round selections cover every listed class and do not repeat a class and division pair or reuse a result |
| ORR-054 | error | valid | season and operator dates are ordered, operators are known and each series selects calendar rounds, classes and earlier series |
| ORR-060 | error | valid | a racer has at most one registration per class in an entries file |
| ORR-061 | error | valid | with its race file: each entry is one of the race's participants |
| ORR-062 | warning | consistent | paid_at only on a paid entry |
| ORR-070 | warning |  | an x- key a file declares extensions for is declared |
| ORR-071 | error | valid | an x- value matches the schema its declaration gives |
| ORR-078 | error | valid | a ruling identifies the decision, authority, reason, scope and any earlier ruling it replaces |
| ORR-079 | error | valid | field names match the declared ORR version |
| ORR-080 | error | valid | rule references and stages are unambiguous and appear only where they apply |
| ORR-081 | error | valid | test names and attempt IDs are unique in scope, expected rows cover the field and expected attempts are eligible |
| ORR-082 | error | valid | a rules file identifies its edition, source, profile and tests |
| ORR-083 | error | valid | catalogue keys and record locations are unique, and each audit matches the indexed content and revision |
| ORR-084 | error | valid | racer IDs and entry links are unambiguous, redirects terminate and split decisions identify specific entries |
| ORR-085 | error | valid | a division belongs to the specified class and agrees with its declared divisions and direct session references |
| ORR-086 | error | valid | standalone leaderboard entries are unique in each table and match its participant or organization scope |
| ORR-087 | error | valid | profile links are usable absolute web URLs without credentials, and profile photos use HTTPS |
| ORR-088 | warning |  | canonical race fingerprints repeat, or a provider event ID repeats with overlapping or unspecified classes |
| ORR-089 | warning |  | a classification's result rows are identical to a classification in a different class ([results](#what-counts-as-a-result)) |
| ORR-090 | warning |  | a race or session lists participants but no recorded results ([results](#what-counts-as-a-result)) |
| ORR-091 | error | valid | a stated field size has participant evidence or a field size citation |
| ORR-092 | error | valid | a replacement date belongs to a postponement, and a cancelled or postponed activity has no results ([results](#what-counts-as-a-result)) |
| ORR-094 | error | valid | an archived source URL uses HTTP or HTTPS without credentials |
| ORR-095 | error | valid | an event timezone is an IANA name |
| ORR-096 | warning |  | an empty session has no assigned class in a race with several classes |
| ORR-097 | error | valid | a reported field covers all known result holders and has consistent evidence ([results](#what-counts-as-a-result)) |
| ORR-098 | error | valid | each unnamed place has a distinct local participant without a racer identity |
| ORR-099 | warning |  | a replacement classification and its predecessor specify different courses |
| ORR-100 | error | valid | an event ends on or after its first day |
| ORR-101 | error | valid | event membership has no cycles |
| ORR-102 | error | valid | each member occurs only once under an event, including nested paths |
| ORR-103 | error | valid | each event reference resolves to a unique record of its kind in a collection |
| ORR-104 | error | valid | sporting context uses valid organizations and attribution |
| ORR-105 | error | valid | a calculation lists unique typed inputs and never cites itself |
| ORR-106 | error | valid | a collection manifest lists safe, unique paths and consistent histories, evidence and missing races |
| ORR-107 | warning | consistent | dates and times exist on the calendar and clock |
| ORR-108 | warning | consistent | a timestamp carries Z or a UTC offset |
| ORR-109 | warning | consistent | no two participants share a ref |
| ORR-110 | warning | consistent | a team lists other participants once each |
| ORR-111 | warning | consistent | an age fits the birth date |
| ORR-112 | warning | consistent | a non-starter has no laps or time, and no DNS or DQ is placed first |
| ORR-113 | warning | consistent | a best lap matches the recorded laps |
| ORR-114 | warning | consistent | a total time matches its recorded laps |
| ORR-115 | warning |  | with equal recorded lap counts, places follow total times unless a reason is recorded |
| ORR-116 | warning | consistent | session dates are within a month of the event |
| ORR-117 | warning | consistent | a progression leads to a different session or heat |
| ORR-118 | warning | consistent | an interpretation has only the keys the format defines, and x- extensions |
| ORR-119 | warning | consistent | a rating in a racer registry follows the rules for every other rating table |
| ORR-120 | warning | consistent | a JSON object never repeats a key |
| ORR-121 | warning |  | an inline extension schema was applied, which needs generated code |
| ORR-122 | warning | consistent | an event's activity agrees with a practice or exhibition status |
| ORR-123 | warning | consistent | a calculated order doesn't replace a published one |
| ORR-124 | error | valid | a published standings row has one cell per column |
| ORR-125 | warning | consistent | a numeric printed total agrees with structured standings points |
<!-- checks:end -->

## Coverage: racing formats and whether ORR holds them

Start with the structure of a result. The event's name rarely tells you which evidence to keep.
Check the actual rule edition before calculating a result from the record.

| Format | What to preserve | Where to start |
|---|---|---|
| Timed qualifying, time trials, first to N laps | Each attempt, start convention, laps and published measure | [Measures](#measures) and [attempts](rules.md#connecting-attempts-to-a-race) |
| Single or double elimination, ladders, last chances, repechage | Heat results and who moved to which next heat, including the reason | [Brackets](#brackets), [progressions](#progressions), [draw replay](competition.md#draw-v1) |
| Heats, semis and finals | Places, time qualifiers and any unrecorded heats | [Sessions](#sessions) and [classifications](#classifications) |
| Repeated finals and points rounds | Each start, individual leg scores, drops and tiebreaks | [Finals](competition.md#finals) and [round points](competition.md#round-points-v1) |
| Two layouts or tracks | Separate track results and the method used to combine them | [Boards and invitations](competition.md#boards-and-invitations) |
| Staggered starts and corrected times | Start offsets, raw times and the published adjustment | [Handicaps](#handicaps) |
| Rally, slalom and downhill | Individual stage results and the combined time | [Stages](#stages-added-up) |
| Drag racing and duels | Opponent, reaction time, dial-in and breakout | [Head to head](#head-to-head-and-reaction-times) |
| Track cycling | Sprints, eliminations and points within a race | [Elimination and points races](#elimination-and-points-races) |
| Teams, relay and endurance | Team result, individual legs, driver changes, pit stops and penalties | [Stints](#teams-legs-and-stints) and [race control](#race-control) |
| Season or cup | Calendar, recorded awards, counted rounds and any published title | [Seasons](#seasons) and [overlapping series](seasons.md) |

[Session draws](formats.md#draw-settings) start from a recorded seed order. The separate draw profile
describes routing through a known bracket. Record a partly reversed grid in its actual order.
The general rule for deriving that order remains open.

## Open questions

- Which additional scoring profiles have independent implementations and shared test cases?
