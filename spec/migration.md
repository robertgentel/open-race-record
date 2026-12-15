# Moving to ORR 0.6

[Format reference](orr.md) · [League example](seasons.md) · [Changelog](../CHANGELOG.md)

Use **`"orr": "0.6"`** for new files. The current reader also accepts 0.4 and 0.5.
Keep earlier files in their original format until a change is needed.

## From 0.5 to 0.6

- For a full race, retain the existing fields. To distinguish contests in the same class,
  set the 0.6 marker and give related orders a shared [field](orr.md#classifications).
  Leave unknown relationships unassigned.
- A [compact finish board](meet.md#one-finish-board) works for a single result.
  Keep the full race when it contains timing data, local IDs or other classifications.
- For a [season archive](javascript.md#season-zips), include each race or identify the gap
  in `missingRaces`. Include editions referenced by earlier revisions too.
- Check each replacement link. An alternative reading belongs in an
  [interpretation](orr.md#interpretation-files). It leaves the issued result intact.

## Keep existing records readable

The JavaScript `read` and `write` functions preserve the input version, keys and values.
Whitespace can change when saving. The validator checks an equivalent in-memory
view of legacy fields. The full-record schemas cover 0.5 and 0.6. The compact form requires 0.6.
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
  or 0.6 when it declares a missing race. Mixed records retain their individual markers.
- For a record with history, use [appendRevision](javascript.md#optional-revision-history)
  with the upgraded record and a reason. Save the verified result as a new bundle. Changing a
  file in place breaks its digest. Preserve the old head and keep revision logs private.
- Keep a referenced 0.4 rule edition intact. A 0.5 record can still reference it.
  `upgrade` refuses to rewrite a 0.4 rules file. Issuing a new edition requires a new
  edition version, updated tests and a new fingerprint from `ruleReference`.
- Verify each archive after migration. Compare the original and new round IDs, participant
  references and published points. Upgrading never recalculates a result or issues a ruling.
