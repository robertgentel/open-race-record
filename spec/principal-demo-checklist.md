# Make a race the main viewer demo

[Roadmap](roadmap-1.0.md) · [Viewer guide](../viewer/README.md) · [Race format](orr.md) · [Leaderboards](leaderboards.md)

Use the gallery's first example to answer two questions. Who finished where?
How did they get there? Link to it prominently from the README and viewer guide.
Keep the file viewer available for inspecting a complete record.

## Build the example

- [ ] Choose a small fictional event with two classes, a shared heat, a final,
  published qualifying and speed orders, practice, and a pilot who qualified
  but missed the final. Use separate test cases for ties, missing names and
  incomplete timing.
- [ ] Compose the page from the viewer's existing table renderer, participant
  hooks and optional rating columns. Keep navigation and styling in the demo
  so embedding applications can arrange the same parts differently.
- [ ] Open a single-class race directly on Results. For multiple classes show
  the event name, date and a brief result for each class. Link each heading
  to that class's full Results, with a clear way back to all classes. Preserve
  any separately published overall order. Keep divisions within their class.
- [ ] Use permanent event and class identifiers for links. Keep session and
  heat fragments stable through sorting, edits to display names, regrouping
  and changes to the calendar. Verify direct links, reload and browser Back.

## Results

- [ ] Start with the official finish order. Make places bold. Show the
  pilot's callsign and name, official qualifying place and TQ, places gained,
  highest heat reached with a link to the recorded place, then finish points,
  speed position, mark with units, speed points and optional rating change.
- [ ] Label published points and any external rating contributions separately.
  An optional overlay identifies its system, event, class and participant.
  Only show an unambiguous match. Keep the original order and leave missing
  values blank. A zero is meaningful.
- [ ] Get TQ from the published qualifying order. A speed rank alone cannot
  establish TQ. Only compare places in compatible orders. Preserve ties,
  statuses, unnamed places and pilots with only qualifying results.
- [ ] Use actual appearances and recorded advancement to identify the highest
  heat. Omit the claim when the progression is unclear. Keep unrelated course
  and division results separate.
- [ ] Let readers sort the displayed rows and return to official order. Keep
  a short recap and decisions by the affected results. Link to the supporting
  rounds. Provide the same facts and links at phone widths.

## Sessions and checks

- [ ] Offer Heats, Qualifying and Practice only when there is corresponding
  evidence. Retain each session's order, marks, laps, notes and statuses.
  Preserve the selected class when following a shared heat or advancement.
- [ ] Test one and many classes, separate courses, ties, unnamed finishers,
  nonqualifiers, absent sessions and absent rating overlays. Check keyboard
  focus, accessible headers, mobile widths and links after sorting.
- [ ] Confirm the demo also works with a plain race record. The current
  format supports these inputs. Document any concrete gap found during
  implementation before proposing a new field or a required viewer option.
