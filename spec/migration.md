# Moving to ORR 0.7

[Format reference](orr.md) · [League example](seasons.md) · [Changelog](../CHANGELOG.md)

Use **`"orr": "0.7"`** for new files. The reader accepts 0.4 through 0.7 and
preserves legacy contents when reading and writing. This includes
previously valid 0.6 `tiers`, `sim` fields, `virtual` courses and `losers` bracket values.
Keep an existing file's marker unless you deliberately migrate its syntax.

## Import a 0.2 or 0.3 archive

Use `upgrade` directly on a parsed full race or season. The ordinary reader
and validator still require 0.4 or later. Keep the original bytes with their
original checksum and save the converted copy separately.

```js
import {upgrade, write} from "open-race-record/data";

const original = JSON.parse(archivedText);
const converted = upgrade(original);
const newText = write(converted);
```

For these two drafts, the result is a validated 0.7 record. An ordered
`tiers` list becomes `division_order` and joins the class's `divisions`.
An existing age or category label gains no priority. The same session and
elimination bracket changes described below apply. A season's `series`
object becomes its `calendar`. The printed series name on a race stays intact.

An empty participant callsign is preserved as `"x-orr-legacy": {"callsign": ""}`
on that participant. A numbered suffix avoids overwriting an existing key.
The participant keeps the same local ID. No name is inferred.

Check the source if conversion throws. An unresolved reference or a
conflicting division order needs a decision. The converter leaves published
cells, orders, marks, and ties in place and never runs a scoring policy.

## From 0.6 to 0.7

The 0.7 vocabulary removes deprecated fields from current records. Call `upgrade(doc)`
to map that syntax in an independent copy. The helper does not change a 0.5 or 0.6
marker; an ORR 0.4 record still upgrades to 0.5. To adopt the 0.7 vocabulary, opt in
explicitly, then validate the copy:

```js
const next = {...upgrade(doc), orr: "0.7"};
```

The copy can also keep its original marker if you only need the mapped fields. Upgrade
does not rewrite referenced rules or embedded source documents. Keep each rule edition
and embedded reference byte-for-byte intact.

For races, `upgrade` maps `classes[].tiers` and `sessions[].tier` to divisions,
`losers` bracket sides to `elimination`, and `drop-to-losers` and `fastest-loser`
advancement reasons to `to-elimination-bracket` and `time-qualifier`. It moves `sim`
settings and `environment: "virtual"` into `x-orr-legacy-setup` on the same object
(using a numeric suffix if needed). Review the result before saving it as a new record.
The conversion does not recalculate results or issue rulings.

## Historical: from 0.5 to 0.6

- Use [divisions](orr.md#divisions) for all groups within a class. `upgrade` merges
  `classes[].tiers` with the existing `divisions`, keeps the old ranked list in
  `division_order` and moves `sessions[].tier` to `division`. Results that directly
  reference one of these sessions inherit its division. Other divisions keep their
  original names and have no implied priority. Before changing the version, review
  results from several sessions and any overall orders.

- For an older bracket, call `upgrade` before changing the version marker. It maps the
  heat side `losers` to `elimination` and the reasons `drop-to-losers` and `fastest-loser`
  to `to-elimination-bracket` and `time-qualifier`. Existing names stay intact. Organizers
  can [set their own bracket labels](orr.md#brackets).

- To distinguish contests in the same class,
  set the 0.6 marker and give related orders a shared [field](orr.md#classifications).
  Leave unknown relationships unassigned.
- If an older race has `sim` on an event, course or session, or `environment: "virtual"`
  on a course, call `upgrade` before setting the 0.6 marker. It moves those values into
  `x-orr-legacy-setup` on the same object, adding a numeric suffix if that key is taken.
  The original file remains readable. Use the class names the organizer supplied.
- A [compact finish board](meet.md#one-finish-board) works for a single result.
  Keep the full race when it contains timing data, local IDs or other classifications.
- For a [season archive](javascript.md#season-zips), include each race or identify the gap
  in `missingRaces`. Include editions referenced by earlier revisions too.
- Check each replacement link. An alternative reading belongs in an
  [interpretation](orr.md#interpretation-files). It leaves the issued result intact.

## Keep existing records readable

The JavaScript `read` and `write` functions preserve the input version, keys and values.
Whitespace can change when saving. The validator checks an equivalent in-memory
view of legacy fields. The full-record schemas cover that view of 0.5 and 0.6 files and
current 0.7 files. Compact finishes are supported from 0.6 onward.
Check legacy files through a reader that understands their format version.

```js
import { readFile, writeFile } from "node:fs/promises";
import { read, upgrade, write } from "open-race-record";

const original = read(await readFile("winter-04.season.orr.json"));
const next = upgrade(original);
await writeFile("winter-05.season.orr.json", write(next));
```

`upgrade` returns an independent copy. It handles race, season, interpretation and private
entries records. Changing only the version string can silently lose the distinction between
the calendar identity and a group of rounds. Use the following mapping for other languages.

| Location | 0.4 key, including draft extensions | 0.5 key |
|---|---|---|
| Season file | `series` object | `calendar` object |
| Season file | `x-orr-series` list | `series` list |
| Season file | `x-orr-league` | `league` |
| Race or season | `x-orr-stages` | `stages` |
| Season, series, stage, eligible session or interpretation order | `x-orr-rule` | `rule_ref` |
| Heat entry | `x-orr-attempt` | `attempt` |
| Calendar round | `x-ore-results` | `results` |
| Season or series scoring points | `x-ore-field-points` and `x-ore-use-position` | `field_points` and `use_position` |
| Season or series counting | `x-ore-drop-fraction` | `drop_fraction` |

Rename the calendar object before moving the series list. Use only one spelling at each
location. The reader rejects mixed spellings. A race's `event.series` remains a printed label.
Unknown extensions retain their own keys and values. See the [field map](../schema/legacy-fields.json).

## Preserve history and exact editions

- The season archive key remains the same string. Its components are now `calendar.id` and
  `season.id`. The manifest uses the newest record version in the bundle,
  with a minimum of 0.6 when it declares a missing race. Mixed records retain their individual markers.
- For a record with history, use [appendRevision](javascript.md#optional-revision-history)
  with the upgraded record and a reason. Save the verified result as a new bundle. Changing a
  file in place breaks its digest. Preserve the old head and keep revision logs private.
- Keep a referenced 0.4 rule edition intact. A 0.5 record can still reference it.
  `upgrade` refuses to rewrite a 0.4 rules file. Issuing a new edition requires a new
  edition version, updated tests and a new fingerprint from `ruleReference`.
- Verify each archive after migration. Compare the original and new round IDs, participant
  references and published points. Upgrading never recalculates a result or issues a ruling.
