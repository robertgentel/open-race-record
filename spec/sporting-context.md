# Portable sporting context

[Format reference](orr.md) · [Event programs](events.md) · [Seasons and series](seasons.md) · [Leaderboards](leaderboards.md)

ORR 0.10 adds optional links and recorded facts about organizers, designations,
competitive representation, and locations. A race can still stand alone.

## Organizers and designations

On a full race, put `organizers` and `designations` in `event`. On an event
document, put them at the top level. In both cases put the organization
directory at the document root. Each organizer in the list must identify a
local organization and must occur once. Keep the published organizer name in
`organizer` when available. A club or federation can organize a race while
retaining its own organization `kind`. Use `organizations[].ref` to identify
the same organization in different records. Local IDs only work in the
document where they are declared.

A designation records the published `label` and the issuing organization's
local ID in `by`. Set `authority` to `organizer` when the issuer is among
the organizers of this record, and to `third-party` for any other issuer.
Use `date` for the date of the designation and `source` for a citation,
when available. For an archived citation, describe its location in `source`,
list the file in the record's existing `sources`, and include it with the
archive.

Record each documented designation separately, even when their issuers
disagree. Labels such as “National championship”, “Major”, “Qualifier” and
“Invitational” carry the issuer's meaning. A designation has no automatic
effect on entry, scoring, or rankings. Designations and organizer roles apply
to the record that carries them. Program membership does not propagate the
roles or designations to the program's races.

```json
{
  "orr": "0.10",
  "event": {
    "id": "headland-open",
    "name": "Headland Open",
    "date": "2027-05-15",
    "organizer": "Headland Racing Club",
    "organizers": [
      "headland"
    ],
    "country": "PT",
    "designations": [
      {
        "label": "National championship",
        "by": "headland",
        "authority": "organizer"
      },
      {
        "label": "Major",
        "by": "track-review",
        "authority": "third-party",
        "date": "2027-05-16",
        "source": "Track Review, Headland Open recap"
      }
    ]
  },
  "organizations": [
    {
      "id": "headland",
      "name": "Headland Racing Club",
      "kind": "club",
      "ref": "example-clubs:headland",
      "country": "PT"
    },
    {
      "id": "track-review",
      "name": "Track Review"
    }
  ],
  "participants": [
    {
      "id": "finch",
      "callsign": "Finch",
      "country": "ESP",
      "representing_country": "FR"
    }
  ],
  "classifications": [
    {
      "id": "posted",
      "kind": "finish",
      "published": true,
      "entries": [
        {
          "participant": "finch",
          "position": 1
        }
      ]
    }
  ]
}
```

## Countries and result subsets

The event `country` identifies where it took place. An organization
`country` records the organization's own country. Keep a racer's country as
published in the participant's `country`, and use [racer registries](orr.md#racers-files)
for dated `countries` with a citation or basis. On a race, season, or
leaderboard participant, optional `representing_country` is the two-letter
ISO 3166 country code the entrant represents in that competition as
explicitly recorded. Omit it when the capacity is unknown or when
representation varies across the scope described by the participant.

Use [classes and divisions](orr.md#divisions) for actual published groupings,
such as Juniors within Open. Record a separately published classification
using the same local participant IDs, and use existing
[interpretations](orr.md#interpretation-files) or derived outputs for an
independently calculated order. A ranking calculation may select entries
across several classes or apply an eligibility policy. Record the pool and
the rules or configuration with the derived output. Country and division
fields describe the underlying records and leave eligibility to the
applicable rules. Use a declared extension for structured eligibility facts
that cannot be expressed in the existing rules or divisions.

## Venues, tracks and layouts

Use optional `venue_ref`, `track_ref`, and `layout_ref` to identify a
physical venue, a physical or virtual circuit, and a particular configuration
of a circuit. These use the same namespaced string syntax as organization
references, such as `example-circuits:headland`. References are independent
and can appear in a race's `event`, in a standalone event document, or on
individual race `courses`. Event-level context describes the occasion.
Course-level context describes a specific course. No lookup, inheritance or
location directory is required. Preserve the printed venue in `venue`, the
published course label in `courses[].name`, and an available map in
`courses[].layout_url`. A session that selects a course still uses the local
course ID. A distributed qualifier can omit a single venue or host country
when the results combine starts held in different places. Identify individual
courses when the source distinguishes them.

In sim racing, use the track reference for the virtual circuit and the layout
reference for its configuration. Use a declared extension for the simulator,
its version, or other setup details. For example, a race can declare
`"x-example-simulator": {"about": "Simulator identity and version"}` under
`extensions` and put
`"x-example-simulator": {"ref": "example-sims:flight", "version": "3.2"}`
on a course alongside `"track_ref": "example-circuits:quarry"` and
`"layout_ref": "example-circuits:quarry-short"`.

## Programs and competitions

Use typed event members for a program or nested occasion. Use a season's
round references and series lists for championships that span rounds.
Independent seasons can reference the same race ID, and series can record
different subsets of rounds or classes and publish standings by division.
Keep published program names in member labels and competition names on their
own records. Use `league.operators[].org` on a season for local league
operator IDs and `organizations[].ref` to connect those organizations across
records. Use a season or series for the sporting competition itself. Keep site
ownership and application-specific league configuration outside the
sporting archive. A program or competition reference leaves the race's
timing, evidence, and published results under their original record.

A round points to the race ID, and a series points to round IDs in its
season. Use the existing [round selections](orr.md#seasons) to identify the
race classifications or sessions contributing to season classes. Keep class
IDs local to their record and use the published division labels. Use a
participant's `ref` to connect the racer to a registry while preserving the
published name or callsign. A participant's `orgs.team` points to an
organization in the same record. For a team that competed as one entry, use a
team participant and list its members with local participant IDs.

For an older full race, keep the same race ID when upgrading to 0.10.
Keep its existing organizer and venue text. Add an organization link,
location reference, competitive representation, or designation only when
there is evidence for that relationship. A compact finish board continues to
work for a bare published order. Expand to a full race if it needs this
additional context.
