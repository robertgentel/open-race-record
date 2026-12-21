# Reusable competition rules

Open Race Record 0.7 · [Main specification](orr.md) · [Schema](../schema/rules.schema.json)

A club can publish one points table for a whole series. Each season supplies its own calendar and round weights.
A qualifying rule can be shared by several sessions. The sessions supply the attempts and timing evidence.
A reader can check its calculations against the examples shipped with the rule.

Existing records can keep all their rules inline. A surviving result needs neither a rule file nor an explanation of how it was calculated.

## A complete file

Save a rules edition as `NAME.rules.orr.json`. This example has one test.

```json
{
  "orr": "0.5",
  "kind": "rules",
  "id": "lake-cup",
  "version": "2026.1",
  "name": "Lake Cup points",
  "source": {
    "status": "proposal",
    "reference": "Lake Club draft handbook, section 4"
  },
  "profile": "season-points-v1",
  "parameters": {
    "points": {
      "from": "finish",
      "by_position": [
        10,
        6
      ],
      "beyond": 1
    }
  },
  "tests": [
    {
      "name": "Last round counts twice",
      "input": {
        "rounds": [
          {
            "order": [
              "a",
              "b"
            ]
          },
          {
            "order": [
              "b",
              "a"
            ],
            "weight": 2
          }
        ]
      },
      "expected": {
        "standings": [
          {
            "participant": "b",
            "position": 1,
            "points": 26
          },
          {
            "participant": "a",
            "position": 2,
            "points": 22
          }
        ]
      }
    }
  ]
}
```

The organizer can change the points table by issuing a new edition. The same calculation still applies.
Changing how ties are decided would require a profile that specifies that behavior.

## Identity and evidence

All fields above are required. The three versions have independent meanings.

| Field | Meaning |
|---|---|
| `orr` | File format version. New files use `"0.10"`. The worked edition above retains its original `"0.5"` marker. |
| `id` and `version` | A stable family ID and an exact edition chosen by its author. Both are case-sensitive strings without whitespace. Compare by equality only. |
| `profile` | The calculation and its input and output contracts, including the version of those contracts. |
| `name` | Human-readable title. |
| `source.reference` | A citation to a rulebook, section, briefing, proposal or other evidence. Pin the edition or date of a changing source. |
| `source.status` | `published` for an issued rule, `proposal` for a proposed one, `interpretation` for a reading of a source, or `reconstruction` for an inferred historical rule. |
| `parameters` | Complete settings for this profile. |
| `tests` | At least one named example with `input` and `expected`. Names are unique within an edition. Use fictional or anonymous examples. |

Optional `url` identifies the file's official location. Optional `note` adds human context. Top-level `x-` metadata cannot change the calculation.
Any change to an issued file's canonical content, including evidence or tests, requires a new version.
Do not silently substitute a later edition. A matching result cannot establish which rule an organizer used.

## Using a rule

Put an `rule_ref` reference directly on the object it governs. It contains `id`, `version` and `content`.
The digest below identifies the complete [Hillside example](../examples/hillside.rules.orr.json).

```json
{
  "orr": "0.5",
  "kind": "season",
  "calendar": {
    "id": "hillside",
    "name": "Hillside Cup"
  },
  "season": {
    "id": "2026"
  },
  "rounds": [],
  "rule_ref": {
    "id": "hillside-cup",
    "version": "2026.1",
    "content": "bc28d0e3428af47c33ae31f2f65b545fea1b61b5c7688b545a933f7d6eb8e069"
  }
}
```

The table gives the allowed standard profile families. Each currently ends in `-v1`.
[Competition profiles](competition.md) defines the calculations beyond the two introductory profiles below.

| Location | Scope | Profile families |
|---|---|---|
| Season root | Each class scored independently | season-points, field-points, attendance-points, cup-standings |
| [Series within a season](seasons.md#series-within-the-season) | Only that series and its selected rounds | Same as season root |
| Race qualifying session | That session | qualifying-attempts, lap-window, qualifying-cut, round-points |
| Race main, final or bracket-round session | That session | [repeated-heats](competition.md#repeated-heats-v1), round-sum, win-series, carried-win, leg-points, double-elimination-16, heat-order, final-series, round-points, group-points, race-clock, team-average, team-places |
| Interpretation standings order | That order | Same as season root |
| Interpretation qualifying or speed order | That order | Same as a qualifying session, plus layout-board and rank-merge |
| Interpretation finish order | That order | Same as a final session |
| Race or season stage | Named operation in a plan | Any |

Each target has at most one reference. There is no inheritance. The existing race `rules` object continues to describe the event.
A season or series with a reference may repeat the rule's parameters in `scoring` only when canonically equal.
For independent calculations use stages. Keep any disagreement with a recorded result visible.

### Multiple stages

A race or season may carry a nonempty `stages` array. Each stage requires a unique local `id` and a
`rule_ref` pin. Optional `uses` lists distinct earlier stage IDs in this document. Optional `note` explains
scope or required evidence. The [regional example](../examples/rules/valley.season.orr.json) awards invitations
using a points table, prior invitations and approved event orders.

Dependencies document provenance. They imply no automatic conversion of units, selection of classes, or
choice between competing orders. Replaying a stage requires its own verified inputs, including any required
upstream results and decisions. Missing evidence blocks affected calculations. Independent stages can still run.
A recorded order may be used as an explicitly cited source even when its own calculation cannot be recovered.
Do not claim an end-to-end replay in that case.

### Checking references

Compute `content` with the [revision fingerprint](orr.md#optional-revision-bundles) over the **entire rules object**.
Use lowercase hexadecimal SHA-256 over compact UTF-8 JSON, sorting object keys recursively in UTF-16 code unit order,
preserving array order and using ECMAScript primitive serialization. Whitespace outside strings and object key order do not affect it.
The digest checks equality with a trusted reference. It does not prove who wrote or approved a rule.

A loose record may arrive without its rule. It remains readable. To resolve a reference, find exactly one edition with that
ID and version, verify its content digest and check its scope. Missing files, duplicate editions, digest mismatches and conflicts
prevent recalculation. Report the specific reason. Never infer the rule from filenames, results or the current date.

### Bundles and revisions

A self-contained season ZIP includes all editions referenced by the current records. List each once in `collection.orr.json`
with `kind: "rules"`, `id`, `version`, local `path` and `sha256`. That last digest covers the **actual file bytes**.
Different versions can coexist. Keep prior editions needed by historical revisions in the same bundle when sharing that history.
An archive can be read without replaying every historical rule. On revision selection resolve the references in the selected records again.
If an older edition is absent, the original record can still be viewed and its calculation remains unavailable.

Treat rules as immutable documents. Change a record's reference in a new record revision when adopting another edition.
Changing the reference does not recalculate, invalidate or replace published results.
Some earlier readers reject ZIPs with additional file kinds. Offer the ordinary current records separately when needed.

### Decisions and exceptions

A published win earns eight points where the handbook specifies ten. Preserve both values and
their sources. The two numbers alone cannot tell you whether someone made a mistake or issued a
ruling. Record an exception only with supporting evidence. A decision limited to this event
leaves the rule edition intact. See [when the record changes](guide.md#when-the-record-changes).

Keep the organizer's result as published. Record a timing correction as a change to the evidence. Use a separate
[interpretation](orr.md#interpretation-files) for an alternative calculation. Cite its exact rule on the affected order,
identify the source record and revision where available, and state the method, author, date and any departure from the rule.
For a [one-off ruling](orr.md#rulings), identify the affected round, session or participant, the decision and its evidence.
For example, if a referee refunds an attempt after timing fails, record the refund and reason on the attempt input.
The general limit stays the same. If a ruling changes a calculation beyond the named profile, describe it explicitly
as a manual decision or supply a different edition and suitable profile. Never label that result as an unmodified replay.

## Calculation profiles

A profile defines a small, deterministic calculation. Its test inputs isolate that calculation from participant matching,
eligibility decisions and source selection. They are local to a test and do not require a race archive.
Only use a profile when the record and attributed decisions supply the required inputs. Unknown and contradictory data
must remain visible. Report why the affected calculation was skipped. Missing timing is different from a verified attempt with no mark.

### season-points-v1

[Example with a weighted final and tied totals](../examples/hillside.rules.orr.json)

1. Supply `parameters.points` with `from` (`finish` or `official`), a nonempty `by_position` array and `beyond`.
   Points and round weights are nonnegative integers. Use exact arithmetic within the JSON safe integer range.
2. In calendar order take completed rounds of the class. Skip planned, cancelled and moved rounds.
   Each needs one unambiguous current order of the specified kind with distinct participants and consecutive places
   starting at 1. Resolve identities across races using stable references. A missing order, unresolved tie in a round,
   unplaced entrant or status requiring special scoring needs a ruling or another profile. Never substitute qualifying.
3. A test supplies `input.rounds`. Each `order` lists those participant IDs from first to last, once each.
   `weight` comes from the round and defaults to 1. Zero is meaningful.
4. For position P take item P of the table, starting at 1, or `beyond` past its end. Multiply by the round weight.
   Add every round. A participant who did not enter a round earns nothing for it. Keep every participant appearing at least once.
5. Return `expected.standings` with one `participant`, `points` and `position` per row. Sort by decreasing total.
   Position is one plus the number of strictly higher totals. Equal totals share a place (1, 1, 3). Ignore row order inside a tie.

This profile has no drops, bonuses or additional tie breakers. Those remain available in inline season scoring.

### qualifying-attempts-v1

[Example with deadlines, refunds, invalid laps and a tie](../examples/valley.rules.orr.json)

1. Supply positive integers `limit` and `laps` and a positive `duration` in seconds.
   The calculation covers **one participant on one course in one session**. Use seconds with millisecond precision
   for this profile. Calculate in integer milliseconds. If conversion would need rounding or exceed safe integers, report unsupported precision.
2. Supply `input.attempts` in adjudicated order. Each has a unique `id` and explicit `status`.
   `scheduled`, `practice`, `refunded` and `void` do not use a slot. The latter two require a nonblank `reason`.
   `forfeit` consumes a slot with no mark. `flown` consumes a slot and carries `entry`. Ignore attempts beyond the limit.
   An appearance on a start list alone cannot establish a flight or a forfeit.
3. For each eligible flight start the clock at the tone. `entry.holeshot` is the nonnegative elapsed time to the first crossing.
   It is separate from `entry.laps`, the complete chronological sequence of timed laps after that crossing.
   A lap is a positive duration or an object with positive `time` and optional `valid` (default true).
   Preserve invalid laps and their elapsed time. An unresolved gap or missing first crossing prevents a reliable calculation.
4. Count a lap if it **starts strictly before** the deadline. It may finish after it. An invalid lap consumes time and breaks
   the run. Find the lowest sum of exactly `laps` consecutive valid laps in any one eligible flight. Never join flights.
5. Return `{"attempt":"a","mark":30.6}` for a winning attempt and its time in seconds. For equal times keep the earlier attempt.
   If complete evidence yields no eligible run, return `{"status":"no-mark"}`. For a qualifying order, sort marks ascending.
   Equal marks share a position and the next position skips the tied places. Keep unmarked participants unplaced.
   Do not use an incidental input order to decide advancement.

### Connecting attempts to a race

The [Valley Open race](../examples/valley-open.orr.json) uses the [qualifying edition](../examples/valley.rules.orr.json).
A refund for one participant is recorded on the affected heat entry. Keep every crossing, even when a ruling excludes the attempt.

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
    "reason": "Timing fault"
  }
}
```

The optional `attempt` carries a positive integer `sequence`, the attempt `status` and any `reason`.
The sequence orders decisions separately per participant within a qualifying session, starting at 1 and including
excluded attempts. The heat ID is the test input's attempt ID. Use at most one entry per participant per heat.
A refund or void requires a reason. The ordinary entry status still describes what the racer did.

For replay, collect each participant's decisions in sequence order. For `flown` use that entry's `holeshot`
and chronological `laps`. Preserve validity flags. Verify any explicit lap numbering before projecting to times.
Other decisions carry no timing into the calculation. Do not infer decisions from presence, DNS, an empty lap
list or a heat marked void. A missing decision, gap, repeated number, inconsistent status or incomplete timing
leaves that participant's result unresolved until supported by evidence. Partial records remain valid.

River's 27-second attempt was refunded. The next two marks are 36 and 31 seconds, so the result is 31 seconds.
Finch recorded 32 seconds before forfeiting a slot. These are calculated marks. No published order was supplied.

## Conformance and extensions

- A **reader** validates the file shape and preserves the source, settings and tests. It may display an unsupported profile.
- A **resolver** also checks the exact editions, digests, scopes and inline scoring. Resolution alone makes no claim about the calculations.
- A **calculator** declares the profile versions it implements. It must reproduce every supplied test for that edition
  before claiming conformance. On a failed test report its name and the disagreement. Never adjust parameters to force a match.
  Published results remain readable even when calculation fails.

For a new calculation use a namespaced profile such as `x-club-ladder-v1`, with object-valued parameters, test inputs and expected outputs.
Document its scope and semantics separately. A reader without that implementation must decline the calculation.
Treat every file as data. Never execute embedded expressions, load modules by profile name or fetch links automatically.
A rule cannot grant editing permissions or control publication. Skill ratings, ranking inactivity and display policies remain outside these profiles.
