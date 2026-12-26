# Competition profiles

ORR 0.14 · [Rules files and stages](rules.md) · [Input and result schemas](../schema/competition.schema.json)

A rule edition answers one question. In a two-track series, first calculate each track's board independently.
Then merge places. A club using one track can stop after the first board. If it changes formats next year,
keep the original editions with this year's records.

## Find a calculation

Start with the question you need to answer. A single race can need several calculations.
For example, a track time, a position on a combined board and an invitation are three different results.

| I need to… | Profiles to examine |
|---|---|
| Decide which laps count | [Start calls](#start-calls-v1), [crossing review](#crossing-review-v1), [lap window](#lap-window-v1), [finish at distance](#distance-finish-v1) |
| Compare qualifying runs | [Attempts](rules.md#qualifying-attempts-v1), [timed run](#timed-run-v1), [common rounds](#common-rounds-v1), [cut](#qualifying-cut-v1) |
| Combine tracks or issue invitations | [Layout board](#layout-board-v1), [rank merge](#rank-merge-v1), [attendance](#attendance-points-v1), [invitations](#invitation-v1) |
| Build or resolve a bracket | [Draw](#draw-v1), [double elimination](#double-elimination-16-v1), [match series](#match-series-v1) |
| Decide a heat, final or class | [Heat order](#heat-order-v1), [race clock](#race-clock-v1), [category final](#category-final-v1), [final series](#final-series-v1) |
| Combine multiple races or legs | [Repeated heats](#repeated-heats-v1), [round sum](#round-sum-v1), [wins](#win-series-v1), [carried win](#carried-win-v1), [leg points](#leg-points-v1), [round points](#round-points-v1), [group points](#group-points-v1) |
| Score teams | [Team average](#team-average-v1), [team places](#team-places-v1) |
| Award points and decide a season | [Fixed points](rules.md#season-points-v1), [field points](#field-points-v1), [cup awards](#cup-awards-v1), [cup standings](#cup-standings-v1) |

**Series has two uses here.** A [series in a season](seasons.md) groups calendar rounds.
A profile such as `win-series-v1` decides a sequence of races within a contest.
Choose the profile by the question it answers, even when the organizer uses a different name.

## Replay contract

Use the [rules file](rules.md) for authorship, source status, settings and tests. Follow its
[conformance requirements](rules.md#conformance-and-extensions). See also
[fixed points](rules.md#season-points-v1) and [timed qualifying attempts](rules.md#qualifying-attempts-v1).
Each link below opens a complete fictional edition with inputs and expected answers.

- Select the event, class, division, course, current heats and revisions explicitly. Only combine compatible evidence.
  Record which result or ruling supplied each input. A rerun choice can differ per participant. Keep both runs and
  document exclusions. Use neither arrival order nor the faster time to decide which attempt stands.
- An ID is local to its collection. Use distinct IDs for events, rounds, runs, calls, legs, boards and entrants.
  A cross-event `ref` has a namespace and value such as `club:41`. Map people explicitly across events.
  The short participant IDs in season tests stand for identities already resolved across rounds.
  An [unnamed place](orr.md#unnamed-places) identifies one local result row and supplies no cross-event identity.
- Supply arrays in execution order unless the profile specifies a sort. An `order` lists distinct finishers
  from first place with no gaps or ties. An explicit `position` is one-based and preserves its source place.
  In calculated standings equal rows share a position and consume places (1, 1, 3). Ignore serialization order
  within ties. Array order otherwise matters except for sets named below.
- Use seconds. Counts and integer arithmetic must stay within the safe JSON integer range.
  Unsupported precision, missing inputs, contradictory fields or unresolvable ties stop the affected operation.
  Preserve the original record and report the reason. A review request never authorizes a timing edit.
  Do not treat an omitted field as a verified zero.

## Timing and qualifying

### lap-window-v1

[Worked runs](../examples/rules/lap-window.rules.orr.json). Supply one participant's chronological `runs` with
lap durations after removing holeshots. An `excluded` reason disqualifies a whole run. A lap is a positive number
or an object with `time` and optional `valid`. An explicit `{"time":0,"valid":false}` represents a known invalid
slot. A gap whose extent or disposition is unknown requires review. Use exact integer nanoseconds.

Choose the smallest sum of `laps` eligible durations. In `consecutive` mode a run boundary or invalid lap breaks
the window. In `best-in-run` take the shortest valid laps within one run. In `best-in-session` take the shortest
valid laps across the supplied runs. For shortest-lap selection sort by duration then occurrence. Return
`mark` and `sources` (run ID and one-based lap index in selection order). Retain the earliest selection on equal
sums. Return `status: "no-mark"` if the verified input has no complete selection.

### common-rounds-v1

[Interruption](../examples/rules/common-rounds.rules.orr.json). Include every pilot, even one with zero
completed rounds. Supply chronological completed round IDs per pilot. Return the smallest length as `count`.
Below `minimum`, return `postpone`. Otherwise return `review` and consider only each person's first
`count` rounds. The organizer still decides whether these results stand.

### start-calls-v1

[Confirmed calls](../examples/rules/start-calls.rules.orr.json). Return one action per call, in order.
For qualifying, `continued` before the start signal gives `exclude-first-lap`, otherwise `no-penalty`.
For a bracket or match, count separately by kind, scope and participant. First call gives `warning`, subsequent
calls give `heat-dq`. Reuse the bracket scope across its heats. Use a fresh scope per match and grand final.
An appeal, a shared last place and the resulting progression require separate decisions.

### distance-finish-v1

[Finish crossings](../examples/rules/distance-finish.rules.orr.json). Give strictly increasing cumulative
crossing times from the same start, excluding holeshots. The earliest `distance`-th crossing wins. Simultaneous
winning crossings need adjudication. For each other racer use their first crossing after that time.
A simultaneous nonwinning crossing or no subsequent crossing puts that racer in `review`.
Return the winner, confirmed lap counts and total times, and review IDs in input order. If nobody reaches
distance, omit the winner and review everyone. A missing finish alone cannot establish last place.

### crossing-review-v1

[Suspected missed detection](../examples/rules/crossing-review.rules.orr.json). `lap` selects a valid interval
by one-based index. For `estimates`, add half the interval to the preceding pair and then the following pair.
For `whole`, add the entire interval to the preceding and then following single neighbor. Skip candidates using
absent or invalid neighbors. Round candidate sums to nine decimal places. Return `review` as `yes` if any
candidate beats the supplied `best`, `no` otherwise, or `unknown` without a baseline or any candidate.
Keep estimates separate from measurements. Adopting a correction requires evidence and an attributed ruling.

## Boards and invitations

### layout-board-v1

[One layout](../examples/rules/layout-board.rules.orr.json). Require the specified layout and measure on
every approved event. Each dated event supplies at most one mark with a heat ID, or one explicit exclusion,
per ref. Use each ref's lowest mark. Return the board in ascending mark order with all event IDs attaining
that mark in input order. Preserve tied ranks. Retain the event and heat evidence when deriving a board.

### rank-merge-v1

[Two layouts](../examples/rules/rank-merge.rules.orr.json). Supply exactly the boards listed in `priority`.
Within a board require unique refs and unique resolved places. Visit all entries by ascending original place,
breaking equal places across boards by board priority. Append each ref only on its first visit. Never close
gaps in the source boards or compare raw marks from different layouts. Output the relative `order` of supplied
refs. Missing source rows prevent a claim of complete absolute places.

### attendance-points-v1

[Field size and scoring subset](../examples/rules/attendance-points.rules.orr.json). Supply the confirmed
`size` for each event and only eligible scoring refs with distinct original positions up to that size.
Award `max(1, min(size, cap) - position + 1)`. Without a cap use size. Sum the highest `best` event scores per
ref, or all if omitted. Retain earlier scores when equal. Higher points rank first. Eligibility can exclude
entrants without shrinking the denominator.

### invitation-v1

[Pass-down and a tied cut](../examples/rules/invitation.rules.orr.json). Start with distinct `prior` holders
within `capacity`. Consider approved events in award order. Skip events below the confirmed `minimum`
eligible count. For other events require resolved places at least through the lesser of `depth` and
`eligible_count`. No order may exceed that count. Award at most one new place per event, to the first
uninvited ref within depth. Stop with an error if automatic awards exceed capacity.

Fill remaining places by ascending board position, skipping existing holders. If a tie straddles the cut,
hold the whole tied group in `pending` until a ruling supplies a resolved board. Return newly `invited` refs
in award order, the pending set and the number of places still `open`. Tied refs admitted together have equal
priority and retain input order for display. An invitation establishes neither a purchase nor attendance.

## Season titles

### field-points-v1

[Club standings](../examples/rules/field-points.rules.orr.json). Supply completed rounds in calendar order.
Use the full finish order, including excluded visitors. Count every lower finisher as beaten. A
[reported field size](orr.md#reported-field-size) gives a headcount and cannot supply the full finish order.
Excluded IDs must be present and earn no score. For each remaining participant calculate

```
(participation + per_beaten × beaten + podium[position - 1] + speed award) × weight
```

The podium array starts with the winner. Missing bonuses are zero. Weight defaults to one. With a positive
`fastest_bonus`, supply either all eligible fastest IDs (each receives the full bonus) or a `no_award` reason.
With no bonus omit both. A missing round appearance contributes no score.

For N rounds, these counting modes give the shared `keep` limit, at most N.

| Mode | Limit |
|---|---|
| all | N |
| best | count |
| half-plus-one | lesser of cap and floor(N / 2) + 1 |
| half-attendance | Let M be the most appearances by any scorer. Take min(M, max(minimum, ceil(M / 2))). |
| drop-worst | N minus count |
| drop-fraction | N minus N × numerator / denominator rounded by floor, ceil or round (nearest with halves up) |

Drop fractions are positive and below one. Both drop modes keep at least one round and, when
`keep_at_least_half` is true, at least ceil(N / 2). Per scorer, discard lowest weighted scores first,
later rounds first on equal scores, until within the limit or only required scores remain. Never discard
`must_count` rounds. Return `dropped` round IDs in discard order and rank by decreasing retained total.

With `shared` keep ties. With `countback-ten`, refine tied groups by most firsts, most seconds and so on
through tenth across all scored rounds, including discards. For groups now of two, compare the number of
shared rounds each won on weighted points. Finally compare discarded scores highest first, treating missing
values as zero. Preserve remaining ties.

## Finals

### repeated-heats-v1

[Worked final](../examples/rules/repeated-heats.rules.orr.json). Use this profile when the same field races
several times and each heat already has a confirmed finish order. Resolve voids and replacements first.
Supply at least one leg in `input.legs`, in running order. Each leg has a distinct heat `id` and an `order`
listing every participant once from first to last. Require the same two or more participants throughout,
including any extra legs after the decision.

Choose one stopping rule. All counts are positive integers.

- With `until.wins`, the first participant to reach that many wins takes first place. An optional
  `max_heats` must be at least the win target. If nobody reaches the target by that limit, rank everyone.
  A win that reaches the target on the last permitted heat still decides first place.
- With `count`, run exactly that many heats and rank everyone. The optional `best` applies only to
  `position-sum` and cannot exceed `count`.

With a target of at least two wins, `opening_win` may be true. In that case supply `input.eligible` as
either a participant in the field with a nonblank `reason` or `null` confirming nobody qualifies.
If that participant wins the first counted heat, they win the contest immediately. An opening loss
ends the privilege. Omit `eligible` when `opening_win` is false or absent.

For every place still to decide, compare the nonempty `rank` list in order, using each criterion at
most once. Apply the next criterion only within ties.

| Criterion | Better result |
|---|---|
| `wins` | More counted heat wins |
| `position-sum` | Lower sum of counted places. With `best`, sum that many lowest places per participant. |
| `last` | Lower place in the last counted heat, even when that place falls outside `best` |

Keep unresolved ties as shared places. A tie for second consumes places 2 and 3 if two racers share it.
Return `counted` heat IDs through the decision and `uncounted` IDs for all later legs, each in input order.
With `status` set to `complete`, return `standings` as one `participant` and `position` per racer.
If the supplied legs end before a decision, return `pending`, count all supplied legs and leave
`uncounted` and `standings` empty.

A main, final or bracket-round session can declare this profile inline instead of using a `rule_ref`.
Put the profile name and parameters together in `session.rules.repeat`. For example, this final counts
the two best places out of three heats, breaking ties with the last finish.

```json
{
  "id": "f",
  "kind": "final",
  "rules": {
    "repeat": {
      "profile": "repeated-heats-v1",
      "count": 3,
      "best": 2,
      "rank": [
        "position-sum",
        "last"
      ]
    }
  }
}
```

Only an inline rule with `opening_win` true can use `session.opening_eligibility` to supply `input.eligible`.
Use `null` or an object with the race participant ID in `participant` and the decision in `reason`.
If the decision is missing, preserve the session and wait for evidence before calculating.
When a race ID contains whitespace, map it to a distinct token in the calculation input.
Map the eligibility decision the same way and use the original IDs when recording the result.
Existing descriptive repeats and free-text `rules.rank` lists never select this profile.

### round-sum-v1

[Repeated mains](../examples/rules/round-sum.rules.orr.json). Each leg must have the same complete field.
Sum each participant's lowest `best` positions. Require at least that many legs. Lowest sum wins.
For `last`, break ties by the final leg even if discarded. For `shared`, preserve ties.

### win-series-v1

[First to two](../examples/rules/win-series.rules.orr.json). Supply the same field and confirmed `lap_counts`
in finish order in every leg. A leg in which nobody reaches `distance` is void. Record its ID in `voids`.
Otherwise the winner must have completed the distance. The first to `wins` wins the series. With two wins
required and `opening_win` enabled, an explicitly confirmed unbeaten top seed (`eligible` with reason)
can take the series by winning the opening leg. Any opening loss or void cancels this privilege.
Reject an undecided series or legs after the decision. Place the champion first. For all racers report
the sum of positions across nonvoid legs as points. Rank the rest by lowest sum then last nonvoid finish.

### carried-win-v1

[Win carried from a feeder heat](../examples/rules/carried-win.rules.orr.json). The recorded winner of
the identified feeder heat begins with one win. Require a complete, resolved and unchanged field for all
legs. Count each leg winner, regardless of who won the preceding leg. Stop at the first participant to
reach `wins`. Report later leg IDs as `uncounted` and leave those legs in the record. An undecided series
has no final result. Place the champion first, then rank by lowest sum of counted positions and last
counted finish. Points are sums of counted positions. The credit affects only the win count.

### leg-points-v1

[Points for completing distance](../examples/rules/leg-points.rules.orr.json). Supply the same complete
field and aligned lap counts for each leg. The points table must cover the full field exactly.
Each racer reaching `distance` receives the table value for their position. Others earn zero.
Rank by descending total, then more wins at distance, then better final-leg place. Use only confirmed
leg orders and completions. A shared format label alone cannot select between these finals rules.

### double-elimination-16-v1

[Bracket progression](../examples/rules/double-elimination-16.rules.orr.json). Start with 16 distinct seeds.
Supply complete four-person heat orders consecutively. Each field must match the draw.
In the table, T takes places 1 and 2, B takes places 3 and 4. Numbers after T or B identify earlier heats.

| Heat | Field | Heat | Field |
|---|---|---|---|
| 1 | seeds 3, 6, 11, 14 | 8 | T3 T4 |
| 2 | seeds 2, 7, 10, 15 | 9 | T5 B6 |
| 3 | seeds 4, 5, 12, 13 | 10 | T7 B8 |
| 4 | seeds 1, 8, 9, 16 | 11 | T6 T8 |
| 5 | B1 B2 | 12 | T9 T10 |
| 6 | T1 T2 | 13 | T12 B11 |
| 7 | B3 B4 | 14 | T11 T13 |

Return the next heat number and field in draw order until the final series order is supplied separately
as `final`. It gives places 1–4. B13 and B12 give 5–6 and 7–8 respectively. For 9–12 take those eliminated
in heats 9 and 10, thirds before fourths, better original seed first within each pair. Repeat for heats
5 and 7 to give 13–16. Byes and substitute fields require a different progression.

### match-series-v1

[Three matches](../examples/rules/match-series.rules.orr.json). Seed 16 into heats (1,8,9,16),
(2,7,10,15), (3,6,11,14), (4,5,12,13). Each match supplies four complete heat orders,
a final for exactly the heat winners, and lap counts and total times for exactly the 12 others.
The final determines places 1–4. Order the others by more laps then less time. Resolve any remaining
tie before seeding. Award the supplied 16 points values by position. Seed each following match using
the previous match's order.

After three matches take each distinct match winner once. Fill to four by decreasing cumulative points
among the rest. At a tie across the cut return the affected set in `race_off`, leaving those places
`open`. Only a complete race-off order for exactly that set resolves it. Reject an unnecessary race-off.
The `qualified` set gives membership. Starting order and the grand final are separate decisions.

## Additional competition formats

The [replay contract](#replay-contract) also applies to these profiles. A worked example demonstrates
one choice of parameters. A missing result, an adjudicated nonfinish and a confirmed absence of
crossings are different inputs. An unresolved selection never grants a place automatically.

### timed-run-v1

[Holeshot and grace period](../examples/rules/timed-run.rules.orr.json). Supply one entrant's confirmed,
strictly increasing crossing times from the common start. Use exact integer nanoseconds for clock arithmetic.

| Start | Race clock starts | First crossing |
|---|---|---|
| first-lap | Common signal | Completes lap one |
| holeshot | Common signal | Starts lap one |
| staggered | First crossing | Starts lap one |

The deadline is the clock origin plus `duration`. For `hard-stop` accept completions through that instant.
For `finish-lap` finish a lap begun strictly before the deadline. An optional `grace` limits completion
to that many seconds after expiry and is valid only for this mode. No later lap can start.
Return each lap duration, `lap_count` and `elapsed` from the clock origin to the last accepted completion,
or zero elapsed with no completion. Retain the original crossings, including excluded ones.

### qualifying-cut-v1

[Last qualifying place](../examples/rules/qualifying-cut.rules.orr.json). Supply each entrant's verified
runs, including empty runs when no time was earned. Apply clock, validity and reflight decisions first.
Use integer nanoseconds. Always rank more completed laps (up to the target) ahead of fewer.

- `flight` compares complete or partial flights, up to `laps` durations per run. Rank flights by more laps,
  then lower total time. Use the best flight. At a cut tie compare the next best flight and continue
  through `compare_runs` flights including the first. Never splice partial flights.
- `average` takes the shortest `laps` individual lap times across all runs. Compare the exact arithmetic
  means within each lap-count tier. If `compare_extra` is true, compare the next shortest unused lap,
  repeating as necessary at the cut.

Refine only the group straddling the last available place. Stop when any member lacks the next comparison.
Return `standings`, the `qualified` set, the `pending` set and `open` places. Hold all entrants still tied
across the cut and any no-time entrants reaching the cut. A fly-off or supplementary flight needs fresh evidence.

### heat-order-v1

[Progress before a crash](../examples/rules/heat-order.rules.orr.json). A finisher has exactly `distance`
laps and a positive total time. Order finishers by lower time. For other entrants compare more laps first.
In `time` mode then compare less cumulative time, omitting time for zero laps. In `progress` mode compare
the highest confirmed gate number within the unfinished lap. If everyone tied there has an adjudicated
`progress` place, compare lower place first. Never estimate distance from a long interval. A `dq` reason
places the entrant last, including behind zero laps. An excess lap count needs a ruling.

Keep remaining ties with `shared`. With `qualifying`, use a supplied complete qualifying order restricted
to this field. With `cut`, use that order only for ties straddling `places`. Disqualifications stay tied.
Resolve eligibility before using the order to advance entrants.

### race-clock-v1

[Team overtime](../examples/rules/race-clock.rules.orr.json). Supply one group per competitor, or one
per team including every member. Members must be unique across groups. Merge their confirmed, strictly
increasing per-member lap completion times on a common clock. Individual starts and holeshots must already
be accounted for. A single group also supports cooperative totals.

| Mode | Calculation |
|---|---|
| laps | Count completions through `duration` inclusive. More laps wins. |
| elapsed | Same count, then earlier last counted crossing. |
| overtime | Freeze counts at expiry. Among tied leaders only, first subsequent completion wins. Other tied leaders remain tied. |
| target | Stop at the earliest group to complete `laps`. Compare counts at that instant capped at the target. |

Report counts and positions. Overtime does not add to the frozen counts. For a simultaneous winning
crossing or outstanding overtime, return the unresolved contenders in `pending`. If no group reaches
the target, all groups remain pending and positions show progress only. Use `distance-finish-v1` when
the remaining racers should finish their current lap after the winner.

### team-average-v1

[Unequal team sizes](../examples/rules/team-average.rules.orr.json). Supply every member with a mark
for exactly the declared number of laps, or a confirmed null mark. No member may appear twice.
List any team containing a null mark in `incomplete` in input order. Rank the others by ascending
exact mean of members' marks. Compare integer nanosecond sums divided by actual roster size without rounding.

### team-places-v1

[Team places](../examples/rules/team-places.rules.orr.json). Supply only confirmed team members with
their original individual positions. Exclude ineligible individuals before this step. Take up to `best`
lowest places per team. Teams with more counted members rank first. Then compare lower position sum
(reported as points), then best individual placing. Preserve any remaining tie.

### category-final-v1

[Separate category](../examples/rules/category-final.rules.orr.json). Supply a complete `overall` order,
the actual `finalists` and each eligible category entrant with a verified origin. Both lists must be subsets
of the overall field. Below `min_origins`, return `insufficient-origins` and an empty order. When more than
`max_overlap` eligible entrants reached the main final, return the restricted overall order with status
`overall`. Otherwise return the first `places` eligible entrants in overall order as `ready`. Require a full
field. A supplied category final must order exactly that field. Append remaining eligible entrants in overall
order and return `complete`. This calculation does not confer a title.

### final-series-v1

[Speed as a tiebreak](../examples/rules/final-series.rules.orr.json). Use already adjudicated leg
orders for an unchanged field. The first participant to reach `wins` takes the title. Require a decided
series ending on that leg. Report sums of positions for everyone. Place the champion first and order
the rest by lower sum. Ties use the last leg, a lower qualifying mark for the same measure and layout,
or shared places, as declared. With `qualifying-mark` supply exactly one mark for each finalist.
No automatic voids, opening privilege or carried wins apply here.

### round-points-v1

[Shortened qualifying](../examples/rules/round-points.rules.orr.json). Each entrant supplies a result for
each completed round, aligned with the round IDs. Use official positions, including shared positions.
Resolve disallowed times and any resulting promotions before scoring. First place scores `first` (0 or 1).
Other positions score their number. An explicit `penalty` with reason gives the entire round score.
With `sit_out` in a three-round contest a winner of both opening rounds must supply null in the third.
No other null results are allowed.

Index `count_by_rounds` starting at one completed round. Zero means void. Reject lengths beyond the
table or counts above the number run. Retain each entrant's lowest scores up to that count. An optional
`counted` list must identify a valid choice of those scores. Rank by lower sum, then lower best score.
If `second_score` is enabled and one of two rounds counts, use the second score instead of the best
score for this tiebreak.

For continuing ties, compare only counted runs by more laps then less time. With `fastest-counted`
compare the fastest of those runs. With `in-score-order` compare the run with the best score, then
the second best if counted. Within equal scores use the faster run first. If equal scores straddle
the discard boundary without a confirmed selection, or required timing is absent, hold the tied
group. Return all remaining tied entrants in `pending`. Never use a discarded time.

### group-points-v1

[Round-robin points](../examples/rules/group-points.rules.orr.json). Across the supplied heats, require
equal numbers of results per participant. The fields may vary. Supply contiguous, unique finishing
positions and explicit DNS, DNF or DQ statuses for everyone else. Award by the `points` table or the
declared status value. Sum all scores and compare in the declared direction. With `wins-time` compare
more wins, then the shortest winning time when every tied participant has a win and all winning times
are known. With `qualifying` use a complete qualifying order of this field. With `shared` keep equal totals tied.

### cup-awards-v1

[Shared points](../examples/rules/cup-awards.rules.orr.json). Supply the entire eligible field with stable refs,
origins and competition ranks. Below `min_origins` different verified origins return `ineligible`.
Let N be field size. Place P earns `max(1, min(N, base_cap) - P + 1)` plus the bonus for that place.
Each listed bonus is `ceil(N / divisor)` limited by its cap. Later places earn no bonus. Tied entrants
share the sum of all occupied place awards equally, rounded up per person. Return awards in input order.

### cup-standings-v1

[Geographic limits](../examples/rules/cup-standings.rules.orr.json). Use confirmed awards. Supply an
explicit grouping key per event, for example an approved host region. Keep the highest score per
participant per group. Sum the highest `best` remaining scores. For tied positions through `tie_places`,
compare unused group scores highest first, treating absent scores as zero. For continuing ties still
in scope compare the greater sum of each counted award multiplied by its event's actual field size.
If any required size is unknown or equal-score choices could alter this comparison, keep the group
tied. The size may be omitted and must never be smaller than the number of supplied awards.
No location or rule edition is inferred from the event name.

### draw-v1

[Semifinals and consolation](../examples/rules/draw.rules.orr.json). Define an ordered list of heats.
Each slot identifies either an initial seed or an earlier heat and its resolved position. Consume each
source slot at most once. An entrant can return through another heat. Each supplied result must order
exactly the resolved field. Reject duplicate entrants, unknown seeds, forward references and downstream
results with missing feeders. Return unplayed heats with fully resolved fields in declaration order as
`ready`. Set `complete` only when every heat has a result. The draw specifies progression. Use separate
rules for seeding, shared places, byes, reruns and final classification.
