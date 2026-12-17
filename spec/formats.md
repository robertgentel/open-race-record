# Session formats

[Race reference](orr.md) · [JavaScript](javascript.md#session-formats) · [Standard settings](../schema/format-presets.json)

Two clubs run Chase the Ace. Both award first place to the first racer with two wins.
One awards second place to whoever won more heats. The other rewards the lowest sum of finishing places.

| Heat | First | Second | Third | Fourth |
|---|---|---|---|---|
| 1 | A | C | D | B |
| 2 | B | C | D | A |
| 3 | A | C | D | B |

A wins either way. **B takes second on wins** with one win. **C takes second on the sum of places**
with a total of six, ahead of B and D on nine each. If the last heat breaks that tie,
D finishes ahead of B.

The same heat orders support both results. Save the settings that governed the race with the
session. For another interpretation of the same results, keep the organizer's order and add a
[separate interpretation](orr.md#interpretation-files).

## Choose a starting point

Each preset supplies settings for **one session**. Pick as many sessions as the meet needs.
For example, start with knockout qualifying, add a final and connect the qualifying cut to that final.
The event decides the class, participants, heat assignments and actual advancement.

| Preset | Starting settings in version 1 |
|---|---|
| Chase the Ace | First to two wins, no heat limit. Rank the rest by wins, then the last heat. |
| Triple A-Main | Three mains. Sum each racer's two best places, then compare the last main. |
| Three-heat final | Sum all three places. Tied racers share the place. |
| Fastest lap | Best valid lap. |
| Best three consecutive laps | Fastest uninterrupted three-lap sequence in a run. |
| Best three laps | Sum the fastest three valid laps in a run, even when separated. |
| Two-run average | Average the best lap from each of the two strongest runs. |
| Knockout qualifying | Fastest lap, top eight advance. Set the destination session in the race. |
| First to three laps | Race to three laps in crossing order. |
| Most laps, then time | Highest lap count, then shorter elapsed time. |
| Team relay | Three legs of three laps. Compare elapsed times for teams that complete the distance. |
| Team endurance | Most laps, then shortest elapsed time. Keep the stints for each team. |
| Single elimination | Head to head. One racer advances from each heat. |
| Double elimination | Head to head. A second loss eliminates a racer. Reset the final if the undefeated racer loses. |
| Four-racer double elimination | Two advance from heats of up to four. One grand final decides the top places. |
| Ladder mains | Up to eight racers per main. The top two move up. |
| Last chance qualifier | Six direct seeds and two qualifiers fill an eight-racer final. |
| Multi-stage elimination | Groups of up to four send their top two to a final of up to four. |
| Round robin | Every pair meets once. Count wins. |
| Seeded heats | One round, up to four racers per heat, using snake seeding. |

## Record a draw

A draw describes how the starting field is divided into heats and how results feed later heats.
A session can also describe one team race. Keep four things separate.

1. **Settings.** Save the whole recipe in `session.rules.draw`. Use one draw, one repeat rule
   or one pinned `rule_ref` per session. A format label such as `bracket-double` alone supplies no rules.
2. **Seeds.** Put the participant IDs in `session.seeds`, highest seed first. List each once.
   The list can also document seeding without a draw. Omit it while the order is unknown.
   Resolve a tied qualifying cut or missing seed before generating the affected field.
   The order of the race's `participants` array has no seeding meaning.
3. **Heats.** Keep each actual lineup and finish in `session.heats`. A bye advances a racer without
   creating a result. A missing finish leaves dependent slots unresolved. Never award a win to an
   entrant just because the other slot is unknown.
4. **Advancement.** Record actual moves in the race's [progressions](orr.md#progressions).
   Preserve the source session, heat and place, destination and reason. A confirmed result may
   differ from the original draw. Keep the evidence and any organizer decision together.

### Example · a bump-up into the A-Main

Six racers enter. The A-Main holds four, with one place reserved for the winner of the B-Main.
These are the settings and starting field on the session.

```json
{
  "id": "mains",
  "kind": "main",
  "seeds": [
    "a",
    "b",
    "c",
    "d",
    "e",
    "f"
  ],
  "rules": {
    "draw": {
      "type": "mains",
      "size": 4,
      "lower_size": 3,
      "advance": 1
    }
  }
}
```

The B-Main starts D, E and F. If E wins, the A-Main starts A, B, C and E.
With heat IDs `b-main` and `a-main`, this is E's entry in `progressions`.

```json
{
  "participant": "e",
  "from": {
    "session": "mains",
    "heat": "b-main",
    "position": 1
  },
  "to": {
    "session": "mains",
    "heat": "a-main"
  },
  "reason": "bump-up"
}
```

Count E once in the combined finish, using E's A-Main place. Place D and F after the
A-Main finishers in their B-Main order. When each main has its own sessions or repeat rules,
use a [bracket linking the sessions](orr.md#brackets) as in the [mains example](../examples/rc-mains-bump-ups.orr.json).

## Draw settings

The following table lists the fields to set alongside `type` inside `rules.draw`. Counts are
positive integers. Sizes are at least two. The advancing count must be smaller than the
corresponding heat size. Keep the draw fields specific to the selected type.

| Type | Settings | How to use them |
|---|---|---|
| `heats` | `size`, `rounds`, `seeding` | Split the field into the fewest groups that fit. Choose `snake` or `groups`. Rotate the starting order within each group one place per round. This schedules heats without awarding places. |
| `round-robin` | `cycles` | Each pair races once per cycle. For an odd field one entrant sits out each round. After all heats, rank by total wins. Equal totals share a place. |
| `single-elimination` | `size`, `advance` | Advance the specified number from each heat until the survivors fit in one final. The final sets their places. Racers eliminated in the same round share a place. |
| `double-elimination` | `reset` | Head to head. A first loss sends the racer to the elimination bracket. If `reset` is true and the racer from that bracket wins the grand final, run a decider. With `false`, the first final stands. |
| `double-elimination` | `size: 4`, `advance: 2`, `reset: false` | This exact combination selects the four-racer draw. The top two advance. The grand final runs once. |
| `mains` | `size`, `advance`, optional `lower_size` | Fill the A-Main first, reserving places for bump-ups when another main is needed. Repeat for each lower main, using `lower_size` if supplied. Race from the lowest main up. |
| `last-chance` | `size`, `advance` | Reserve `advance` places in the final. All entrants outside the direct seeds race one qualifier. If the field already fits, run just the final. |
| `stages` | `stages`, `final_size` | List one or more stages, each with `size` and `advance`. Seed each stage in snake order using the surviving racers' original seed order. Start the final as soon as the field fits. |
| `relay` | No extra draw fields | Set `format.legs` and `format.laps_per_leg` on the session. Each completed leg hands over to another member, except the last. |
| `endurance` | No extra draw fields | Record team stints and compare lap totals, then elapsed times. |

### Seeding and progression

With eight ranked seeds and two heats, **snake** distributes the racers back and forth.
The heats are 1, 4, 5, 8 and 2, 3, 6, 7. **Groups** keeps neighboring seeds together in
balanced groups, here 1, 2, 3, 4 and 5, 6, 7, 8.

For a round robin, arrange the seeds in order and add an empty slot at the end for an odd
field. Pair first with last, second with second last and so on, skipping the empty slot.
Keep the first seed fixed and move the last slot into second position after each round.
With N slots, one cycle lasts N − 1 rounds.

In a staged draw, a group with no more racers than places advancing needs no heat.
Resolve every other group before reseeding. If the last stage leaves too many racers for
the final, add a stage or change the cut. Equal places in parallel heats share the
corresponding rank among racers eliminated at that stage.

For head-to-head elimination, build a bracket of the next power of two, folding the seeds
to keep 1 and 2 apart. Start with 1, 2. Each time the bracket doubles to size N, follow each
seed S with N + 1 − S. For eight slots this gives 1, 8, 4, 5, 2, 7, 3, 6. Missing seeds give
byes to the highest seeds. With five racers, 4 races 5 for the chance to face 1, while 2 meets 3.

For larger single-elimination heats, divide the field in snake order so at least one racer
is eliminated per heat. If there are too few racers to do that in every heat, give the
highest seeds byes. Seed the next round with the byes first, then all winners, then all
runners-up who advanced and so on, in heat order within each place.

In double elimination, use **Winners bracket** and **Elimination bracket**. A racer moving
from the first to the second is still in contention. Record `to-elimination-bracket` on that
progression. A club can [choose different labels](orr.md#brackets) without changing the draw.

The four-racer draw with **16 seeds** uses the [14-heat table and placing rules](competition.md#double-elimination-16-v1).
Two to four entrants go directly to the grand final. For all other four-racer fields,
take the smallest power of two G that holds the field in groups of four. When there
are fewer than 3 × G racers, give two top seeds a bye for each racer short of that
threshold. Pair those byes from highest to lowest seed, distribute the remaining seeds
in snake order across the other groups and fold the group numbers as above.

Except in the fixed 16-racer draw, cross neighboring branches of the elimination
bracket when racers arrive from the winners bracket. This delays rematches. Racers
eliminated in the same round share a place.

A single draw can describe an entire bracket in one session. A meet that uses its own
feeder order can record [explicit slots](competition.md#draw-v1) or supply the actual
[brackets and progressions](../examples/drone-qualifying-double-elim.orr.json).

### Team races

Use team participant IDs for seeds and entries. For each team, record [member stints](orr.md#teams-legs-and-stints)
with contiguous lap ranges. The [relay example](../examples/fpv-team-relay.orr.json) shows handovers.
The [endurance example](../examples/sim-endurance.orr.json) also records pit stops.

For a single timed team heat, count the start segment (`holeshot` or lap zero) once, then use the
complete lap log or the timed stints. Count pit time already included in the race clock only once.
If timing is partial, stints overlap or a published time disagrees with the lap log,
preserve the reported result for review.
Equal distances and elapsed times share a place.

## Save a club variation

Here is the second club's final. The template identifies its starting point. The actual
stopping rule and ordered tie-breaks are in the session.

```json
{
  "id": "f",
  "name": "Friday final",
  "kind": "final",
  "template": "chase-the-ace@1",
  "format": {
    "type": "chase-the-ace"
  },
  "rules": {
    "repeat": {
      "profile": "repeated-heats-v1",
      "until": {
        "wins": 2
      },
      "rank": [
        "position-sum",
        "last"
      ]
    }
  }
}
```

`template` is optional. Changing its text cannot change a result. A saved race stays readable
even if the club later changes or removes its preset. A record with only a name or a
`format.type` has no implied win target or tie-breaks. Preserve missing rules as unknown.

To save a reusable club choice, give it a name and copy the session kind, format settings
and any [draw](#draw-settings) or [repeated-heat rule](competition.md#repeated-heats-v1). Portable settings can include
the measure, distance, time limit, leg counts, runs to combine and number advancing.
Leave race IDs, seed lists, entrants, qualification decisions, destinations and results with their race.

A preset is data. The ORR library validates it and the viewer describes it. A scoring engine
can use the recorded rules and confirmed results to calculate an order. For rules shared by
many races, use a [versioned rules file](rules.md) with examples and a pinned reference.
