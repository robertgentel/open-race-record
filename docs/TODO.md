# ORR 1.0 investigation list

[Roadmap](../spec/roadmap-1.0.md#race-presentation) · [Presentation guide](../spec/presentation.md) · [Format proposals](proposals-1.0.md)

Use fictional races. For each investigation, record the fixture, the expected
result and what two independent readers actually show. If existing fields
suffice, close the item with a test or example. Propose a format change only
when the source states a fact that both readers need and ORR cannot preserve.

## Group independently archived races into one event

A [meet](../spec/meet.md) splits one race into parts. A [catalogue](../spec/catalogue.md)
can index separate races. Neither a shared date nor a provider ID proves that
two races belong to one event.

- [ ] Save Open and Spec as independent records. Add an unrelated race on the
  same day. Try to recover the intended two-class summary from explicit
  references alone.
- [ ] Correct one class, move its file and rename the event. Check that the
  other class retains its ID and revision, old links still resolve, and the
  summary counts each class once.
- [ ] Decide whether existing references suffice or a parent event needs
  explicit links to child IDs and revisions. Preserve the original records.

## Match finish, qualifying and speed orders

[Classifications](../spec/orr.md#classifications) already distinguish class,
division, contest (`field`), scope, course and replacement history.

- [ ] Combine morning and afternoon contests with a shared final and two
  course-specific speed orders. Correct one qualifying order. Check which
  rows can show TQ, places gained, speed marks and points.
- [ ] Compare a source that explicitly pairs orders with one that leaves the
  pairing unknown. Keep ambiguous boards separate. Decide whether an explicit
  classification reference would preserve any otherwise lost pairing.

## Identify the highest heat reached

[Progressions](../spec/orr.md#progressions) describe advancement. A
[rule stage](../spec/rules.md#multiple-stages) describes a calculation.

- [ ] Compare a bump-up from B Main to A Main, an elimination bracket with
  a last-chance qualifier, and two parallel heats with no progression.
- [ ] Include a void heat, a replacement, a DNS after advancement and a
  repeated heat ID in another session. Check that each link opens the
  correct session and heat and that an unused slot never counts as a start.
- [ ] Leave unrelated appearances unordered. If readers disagree despite a
  documented order, identify the smallest missing fact about stage precedence.

## Load results before lap details

- [x] Verify the Pacific FPV Cup summary loads without session or heat files
  and opening Semifinal B reads exactly one more part. Covered by the race
  demo regression suite using [heat partitions](../spec/meet.md#one-file-per-heat).
- [ ] Measure requests, bytes and time to first results and first opened heat
  on a large synthetic meet. Compare inline sessions, separate heats and ZIP
  input. ZIP input expands in memory.
- [ ] Check that a corrected lap invalidates the right parts and that missing
  or corrupt timing never produces a false highest-heat claim.
- [ ] Consider a derived lookup only if measurements show a bottleneck.
  Keep it rebuildable from the verified meet and document the measured gain.
