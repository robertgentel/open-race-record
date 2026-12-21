# Presenting a race

[Try the Pacific FPV Cup](https://robertgentel.github.io/open-race-record/demo/) · [Example code](https://robertgentel.github.io/open-race-record/viewer/components.html#pacific-cup) · [Format reference](orr.md)

These are recommended defaults for presenting ORR races. They add no required
fields or validation rules. A website, timing display or printed report can use
the same results with its own layout, navigation, language and URLs.

## Start with the result

For a single class, open **Results**. For multiple classes, start with the event
name, date and a short summary of each class. Link the class heading to its
results and provide a way back to all classes. Include a separately published
overall order when one exists. Preserve ties at the edge of a podium.

Keep [divisions](orr.md#divisions) inside their class. A shared final can show
division labels on its rows. When divisions race separately, show each order
under its own heading. A combined result needs its own published order or a
clearly attributed [interpretation](orr.md#interpretation-files).

## One finish table

Use the current organizer’s order as the default. Preserve row order, printed
places, ties, penalties, status and gaps. Make finish places prominent. Let
readers sort the display and restore the original order without renumbering it.

| Column | What to show |
| --- | --- |
| Finish and racer | Place or status, callsign and name where available. An unnamed place stays in order as **Unknown pilot**, without a profile link. |
| Qualifying | Published place and [TQ](orr.md#top-qualifier-tq). Keep all eligible tied winners. A grid or speed result cannot establish TQ. |
| Places gained | Qualifying place minus finish place, only for comparable, placed results. A positive number means the racer moved up. |
| Highest heat | The furthest supported appearance, linked to the actual heat. Leave it blank if advancement is unclear. |
| Finish points | Points on the finish entry, including zero. |
| Speed | Speed position, the measured value with units, and speed points in distinct columns. |
| Rating change | Optional change from one matching after-race snapshot, labelled with its system. |

Show a published qualifier who missed the cut after the finishers, with their
qualifying place and a blank finish. Omit columns with no evidence. Preserve
missing values distinctly from zero. Keep the same information and links at
phone widths, using labelled rows if needed.

In [Open](https://robertgentel.github.io/open-race-record/demo/#pacific-cup/open),
Latch qualified fourth and won, so the gain is +3. Aster earned TQ. Mako flew
the fastest three laps. Pip qualified ninth and has no finish. The example
reads the published points directly from the [record](../examples/pacific-cup.orr.json).

## Match orders safely

1. Resolve each [classification](orr.md#classifications) replacement chain
   before considering publication. An unpublished correction can retire a
   published result. Keep the earlier record available in history.
2. Within the event, match class, division, contest (`field`) and scope.
   Omitted scope means participant. An omitted field cannot match a named one.
   Join participants by local ID. A team racing as one entry keeps that ID.
3. Require one compatible order for a comparison. Keep distinct courses
   separate. When a single finish spans several course-specific speed orders,
   show each speed order with its course. Keep an order marked
   `comparable: false` visible with its reason, outside comparisons.
4. Respect source coverage, reconstruction, withheld fields and statuses.
   Never promote a surviving row into a missing place. The JavaScript
   [official qualifying helper](javascript.md#official-qualifying) resolves
   ambiguous or unavailable TQ evidence.
5. Add rating changes only when the event, class, division, system and
   participant are unambiguous. A rating snapshot’s `field` describes rating
   values for the field of competitors. It cannot identify a contest.

## Follow a result

Include sections only when there is evidence to show. Keep the selected class
when following a link, including through a shared heat.

- **Heats** follows the recorded rounds, mains and finals. Use a
  [bracket](orr.md#brackets) where available. Show heat positions, marks,
  laps, statuses and recorded [advancement](orr.md#progressions).
- **Qualifying** shows the official order and the runs behind it. An order
  alone is useful when timing is missing.
- **Practice** shows recorded practice runs separately.

An advancement slot alone does not prove that a racer started. Check the actual
heat entries. Exclude void, cancelled and replaced runs from highest-heat
claims. Preserve those runs for inspection. Use the recorded path through
rounds, never the alphabetical order of heat names. Put a short recap and
[rulings](orr.md#rulings) next to the affected result or heat.

## Links and loading

Use persistent event and class IDs. Identify a heat by **session ID and heat
ID** together. Keep titles, dates, sort order and file paths out of identity.
For example, [Semifinal B](https://robertgentel.github.io/open-race-record/demo/#pacific-cup/open/heats/open-semis/semi-b)
can be reopened directly. A host can use its own URL scheme.

The reference demo embeds one race for offline use. Large sites can load
the event, classes, participants and classifications from a
[partitioned meet](meet.md#read-a-heat-or-assemble-the-race) first. Fetch a
heat when the reader opens it. Defer any claim that needs unread entries.
The [roadmap](roadmap-1.0.md#race-presentation) records the remaining
interoperability questions.
