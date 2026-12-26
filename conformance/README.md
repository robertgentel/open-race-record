# ORR conformance

Run `npm run conformance` from the ORR checkout or run
`node node_modules/open-race-record/conformance/run.js` from a project with ORR installed.
`inputs/` contains fictional archives and normalized calculation inputs, plus two public
World Games podiums from the FPVRank archive. The podium files retain only public names,
places, event details and the organizer’s source URLs.

[inputs/cases.json](inputs/cases.json) gives the operation, complete input and parameters
for each name in [expected.json](expected.json). Match the two files by name. Use the
input as written. No edits or other files are needed.

Compare a validation verdict by acceptance (`valid`) and the set of ORR check numbers
in each of `errors` and `warnings`. A `schema` label has no check number. Compare other
answers as JSON values, preserving array order. Use the following operations.

| Operation | Answer |
|---|---|
| `inspect` | Validate the input and report the verdict. |
| `inspectRaces` | Check the list of [label, race] pairs together. Return the sorted warning codes. |
| `refreshCatalogue` | Refresh the input catalogue from the [ID, race] pairs in `records`. Return its sorted warning codes. If `direct` is true, return those as `catalogue`, its verdict as `catalogueValid` and the `inspectRaces` answer for the pairs as `direct`. |
| `eventRaces` | Start at `event` in the input program. Return race IDs in program order or the error code in a list. |
| `upgrade` | Return the full [0.14 conversion](../spec/migration.md), including board expansion. |
| `upgradeDate` | Upgrade and return the event's `date` and `timezone`. |
| `upgradeMarks` | Upgrade and select the table by `classification` ID. Return its `published`, `comparable` and entry marks in order, the participant count and the race's `field_size` as `fieldSize`. |
| `upgradePodiums` | Upgrade each race. Return its event ID, version, first table's results coverage and [place, participant name] pairs in entry order. |
| `redactedCopy` | [Redact](../spec/javascript.md) with the supplied `registry` if present. For racers keep only `id`, `name`, `callsign`, `countries` and `title_form`. For a race return participant IDs, first table positions, event source URLs, first source licence, archive and archive time, and whether `withheld` occurs anywhere in the copy. |
| `mergeAndSplit` | Apply `merge` then `split` to the registry. Return the resulting merges as `redirects` and first split's entries as `reassigned`. |
| `packAndVerify` | Take the [path, text] pairs in order. Encode each text as UTF-8. Pack a collection with the given `id` and verify it. Return the manifest ID, record paths in manifest order and sorted warning codes. |
| `calculateStandings` | Validate the input for `profile` and score it with `parameters`. Check position order and sort ties by participant ID for comparison. |

The event fixture places a two-weekend cup and a relay under one parent.
A separate race on the same day stays outside the program. The `eventRaces`
adapter also checks cycles, missing children and multiple paths to one result.

To run the same cases through an application’s import, validation or scoring adapter,
pass overrides for the functions the application implements. Other cases use the ORR
reference tools. The runner returns each case result and includes the expected and actual
output on a mismatch, or the error when a function throws.

```js
import { runConformance } from "open-race-record/conformance";

const results = await runConformance({
  upgrade: record => app.importOrrRecord(record),
  calculateStandings: (profile, parameters, input) => app.calculate(profile, parameters, input)
});
const failures = results.filter(result => !result.ok);
if (failures.length) throw Error(JSON.stringify(failures, null, 2));
```

The standings cases exercise the normalized `season-points-v1` calculation with a weighted
round, points beyond the table, a missing appearance, a zero-weight round and shared
positions. The bundled calculation is a fixture runner. A consuming application supplies
its own calculation to check its standings against the same expected outputs.

## Validation vectors

`inputs/checks.json` holds one small record for each check a single document can
trigger, with `errors` and `warnings`. An empty `errors` list means acceptance. Compare
verdicts as above. A few valid records
sit alongside them. Three checks need files on disk. ORR-037 and ORR-120 depend on
the text itself and ORR-061 compares a registration file with its race.
ORR-121 needs
an environment that forbids generated code. Other cases in `expected.json` cover checks that compare several records.

### Two levels

A **valid** record passes the schema and every check marked `error`. A **consistent** record also
has none of the warnings marked `"level": "consistent"` in `schema/checks.json`. Those find facts
that contradict each other, such as a total time shorter than its own laps.
A pattern that real timing exports produce for good reasons, such as one racer
in two start slots or rows listed in start order, stays a plain warning. Say which level your reader applies. Published results can be wrong, so an archive should accept valid
records and show the contradictions. An application that writes new records should reach the consistent level.

## Fingerprint vectors

`inputs/fingerprints.json` is for any implementation of the
[content fingerprint](../spec/orr.md#canonical-content-fingerprints), in any language. Every record in it is fictional.

- `values` are plain JSON values with the `canonical` text that is hashed and the resulting `fingerprint`. They cover
  member names that look like numbers, names and text outside ASCII, the two Unicode forms of one letter,
  number forms and escapes.
- `texts` are the exact text of a file, as a JSON string, with the same two answers. They cover what `values` can't
  show: spacing, trailing zeros, exponent spellings, negative zero, escapes and the sample from RFC 8785. `strict` says
  whether a strict reader accepts the text; where it is `false` the text holds an integer beyond 9007199254740991.
- `refused` are texts a reader MUST refuse before fingerprinting: a repeated member name, half of a surrogate pair,
  an integer beyond 9007199254740991 and text that is not JSON.
- `rules` gives the name of each rule.
- `files` are fingerprints of whole example files in this repository.
- `without_names` is for the [fingerprint without names](../spec/orr.md#fingerprint-without-names). `base` holds a
  record, the copy the rule `covered`, its canonical text and its fingerprint. Each record under `same` is the base with
  one change that must give the base's fingerprint. Each record under `different` must give another, which is listed.

  `refused` lists race texts the rule must refuse.

The runner checks them through `canonical`, `fingerprint`, `fingerprintWithoutNames` and `parseStrict`, which an
application can override.

## Changes and History vectors

`inputs/changes.json` contains complete fictional records, patch documents and expected
outcomes. Each case references documents by key so implementations in other languages can
consume the same vectors without loading the JavaScript runner.

- `validate` selects a patch to validate and `valid` gives the expected verdict.
- `generate` selects the original records and `records` selects the corrected records.
  Pass the reason from the named `patch` to the generator and expect that patch.
- `input` selects the starting records for application of the named `patch`.
  Expect the full output in `records` or the conflict codes in `conflicts`.
  If `reverse` is true, apply the returned inverse before comparing with `records`.
- `input` and `history` select the originals and ordered Changes documents for a
  History replay. Compare the result with `records`.

Keep number literals exact when loading the vectors. `rounded-guard` holds 9007199254740993
beside a stored 9007199254740992. A reader with big integers sees two values, a JavaScript
reader sees one, and both must refuse the patch.

The runner also checks that application leaves its input documents intact and a
failed batch returns only its failure. The Changes adapters are `validate`,
`createChanges` and `applyChanges`. History uses `replayHistory`.
