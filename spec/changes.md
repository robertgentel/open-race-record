# ORR Changes and History

A timer sends a corrected finish sheet. Keep three documents separate.

1. [Original race](../examples/ridge-original.orr.json) with the original time and source.
2. [Changes](../examples/ridge.changes.orr.json) with the requested edits and evidence.
3. [Result](../examples/ridge-result.orr.json) after the checks pass.

The optional [History example](../examples/ridge-trail.orr.json) includes the
original race and registry, those edits and a second set of corrections.
It works offline. Any of the sporting records still works alone.

## Try a correction

This is a complete patch against the original race.

```json
{
  "orr": "0.11",
  "kind": "changes",
  "reason": "Check the callsign against the entry sheet",
  "operations": [
    {
      "race": "ridge",
      "op": "replace",
      "path": [
        "participants",
        {
          "id": "a"
        },
        "callsign"
      ],
      "before": "Wrne",
      "value": "Wren"
    }
  ]
}
```

A [Changes document](../schema/changes.schema.json) has a nonblank `reason`
and a nonempty `operations` list. Optional `id`, `by`, `at` (RFC 3339 with
offset) and `sources` describe the whole correction. Sources use the race
source format. Keep the original evidence in place. A director issuing
a new decision can record a ruling or a superseding classification. A
transcription fix can cite that decision without inventing a new ruling.

**One document is one atomic group.** Apply its operations in order to a
private working copy, including changes to multiple records. Check each
precondition against the state at that step. At the first failure discard
the entire group. No prefix may be accepted separately. Send separate
Changes documents for independently acceptable groups. Reject unknown
operations, unexpected operation fields and a group consisting only of
tests. A group must produce a net change. Top-level `x-` fields carry
optional metadata and cannot change execution.

## Targets

A base is a set of explicit, uniquely identified, valid sporting documents.
Use the actual JSON representation, including its original version. Use
`race` for a race ID or `racers` for a registry ID. The general spelling
`"record":{"kind":"event","id":"festival"}` works for any supported kind.
Supply exactly one target per operation. The same ID may occur in different
kinds. File names, URLs, names and ordering never identify a record.

| Kind | Identifier |
|---|---|
| race | `event.id`, or explicit `id` in the compact form |
| racers, catalogue, event, leaderboard | `id` |
| season | JSON stringification of the pair `[calendar.id,season.id]` without whitespace, using the legacy series ID where applicable |
| profile | `participant.ref`, otherwise `participant.id` |
| entries | `event`, kept private |
| interpretation | `id`, or `about.race` for a file without one |

An older group can name an interpretation by `about.race` although the file has an
`id`. It still applies when one such file about that race is in scope, and is
`ambiguous` when there are several. Give each reading an `id` to correct them separately.

Leave anonymous documents out. Select a unique scope before editing multiple
profiles of the same subject. Issue a new immutable rule
edition separately. A change of record identity needs explicit removal and
addition. A patch cannot target itself or another patch.

An omitted or empty `path` targets the whole document. A string step names
an **own** JSON object member. An object step selects the unique array row
having all its listed fields, with exact scalar values. A selector must have
at least one field. Reject absent and ambiguous matches, with the one
exception of an absent final step for addition. A string such as `"0"`
is never an array index. Never traverse inherited fields. Preserve unknown
extensions, literal punctuation in keys, and all values outside the edit.

## Edit operations

| Operation | Required state | Effect |
|---|---|---|
| `test` | Target exists and equals `before` | Check a dependency without changing it |
| `add` | Target absent, containing objects present | Write `value`. An array row must match its final selector. Append or give a unique `insert_before` row selector in that array. |
| `remove` | Target exists and equals `before` | Delete that field, row or record |
| `replace` | Target exists and equals `before` | Replace exactly that value with `value` |

Compare JSON values structurally, ignoring object member order and respecting
array order, value types and number values. Missing differs from `null`.
A path, `before` or `value` holding a number beyond 9007199254740991 in either direction can't
be created or applied. Some readers would round it and accept a guard for a different number, so store long
IDs as text. A stored patch or history that already holds one stays valid. Untouched parts of a record can hold such a number. This follows the interoperable
range in [RFC 7493](https://www.rfc-editor.org/rfc/rfc7493).
Keep the precision of the supplied times. Do not round for display while
applying. Never infer a match from a similar name, time or nearby position.

To correct a lap, follow the session and heat IDs, participant, explicit lap
number and `time` field as in the [worked patch](../examples/ridge.changes.orr.json).
For insertion or removal end the path at `{"lap":3}` and give the entire lap
object. To reassign it, remove the original row and add it to the new entry
in the same group. Carry its timing evidence across, specify the destination
number and adjust any affected counts or recorded summaries explicitly. If
the timer records bare seconds or omits lap numbers, guard and replace the
complete lap list. Repeated times and offsets cannot safely identify a lap.

## Sporting operations

- **Reorder** takes `race`, `classification`, and two full lists of unique
  participant IDs in `before` and `value`. The published row sequence must
  match the first list. The second must be a permutation. Each row carries
  its marks, status, evidence and extensions with its participant. Position
  numbers stay with slots, preserving ties and gaps. A row without a position
  must stay in place. Use explicit guarded edits for changed ties, unnamed
  places, other scopes or a new set of participants. No points are recomputed.
- **Merge** takes `racers`, `from` and `into`. Append a registry merge from
  the first identity to the second. Retain the original racer rows and links.
- **Split** takes the same fields and an explicit nonempty `entries` list of
  `{race,participant}` pairs. Append a registry split assigning exactly those
  links to the second racer. Require a positive source link from the registry
  or race. Add a new racer first in the same patch if necessary. A split
  assigns occurrences. To retract an entire mistaken merge, remove that
  exact guarded merge directive before making any other decisions.

Both identity commands require distinct, known, active racer IDs. Copy the
reason and optional author and calendar date from the patch to the decision.
Reject conflicting links, overlapping splits, cycles and merges that would
collapse two competitors in a supplied race. Use all relevant races and
registries when applying. A partial input cannot reveal conflicts elsewhere.
See the [two decisions and race addition](../examples/ridge-trail.orr.json).

## Validation, reversal and history

Validate the [schema](../schema/changes.schema.json), target identities,
permutations and whole-document values first. Checking a patch alone cannot
prove that its targets exist. Validate each resulting record and its local
references after the group, then check supplied event relationships and
identity collisions. A new split needs a positive source link in the resulting
records, including when ordinary edits add the directive or change its links.
An existing identity disagreement can stay in scope if the group leaves it
intact. Reject a change if its inverse would newly introduce an identity
disagreement in the supplied records. Missing external event members are
allowed for a partial set. Verify the full collection separately before
distributing it.

For independent edits use narrow selectors and `test` any other fact the
decision depends on. For instance, check the participant row before awarding
a place if a local ID could have been reassigned. The reference generator
adds those tests for affected session and classification entries. It compares
object fields and stable rows keyed by ID, participant, lap or reference.
When membership or order changes or keys are unreliable it can guard the
whole array. Different generators may produce equivalent patches.

Success returns the new records and an ordinary inverse Changes document
calculated from the actual before and after values. It has its own
preconditions. Apply it to the result to restore the original record set.
Record-set order has no significance. A later conflicting edit requires
review. A failed application returns conflicts without output records.
The reference API reports the first conflict with its code, message and
zero-based operation, target and path where applicable. `already-applied`
means that operation already has its requested effect. Never silently skip it
or infer that the rest succeeded. A missing target for removal can also mean
the wrong base was supplied.

### Why not JSON Patch

[RFC 6902](https://www.rfc-editor.org/rfc/rfc6902) (JSON Patch) and
[RFC 7386](https://www.rfc-editor.org/rfc/rfc7386) (JSON Merge Patch) edit any JSON document.
ORR Changes borrows operation names from the first but is a separate format.

| | JSON Patch | JSON Merge Patch | ORR Changes |
|---|---|---|---|
| Finds an array row by | Index, which moves when a row is added | Can't, it replaces the array | Its ID or other fields |
| Checks the old value | Only with a separate `test` | Never | Always, when replacing or removing |
| Covers several documents | No | No | Yes, all or none |
| Can be undone | Only with the original | Only with the original | An inverse comes with the result |
| `null` | A value | Deletes the member | A value |

### What to rely on

These properties hold for every accepted group. The reference tests check them
against hundreds of generated corrections, and another implementation should too.

| Question | Answer |
|---|---|
| Can a group be sent twice? | Yes. The second attempt fails with `already-applied`, `missing`, `stale` or `identity` and changes nothing. A sender can retry after a lost reply. |
| Does the inverse always work? | Yes, against the exact result. After a later edit to the same value it fails and needs review. |
| Does the order of two groups matter? | Two edits to different values reach the same records in either order. Edits to the same value conflict, so the second one fails. Merges and splits depend on earlier decisions. Keep their order. |
| Do timestamps change the replay? | Never. A history applies in array order. |
| What about values JSON can't hold? | The JavaScript API reads its input as a file would hold it. An undefined member counts as absent and a date becomes text. `NaN` or an infinity is an `invalid` error, because JSON would write it as `null`. |

| Conflict code | Meaning | What to do |
|---|---|---|
| `stale` | The target exists with a value other than `before` | Show both values and ask |
| `already-applied` | The target already has the proposed value | Usually nothing. Check the rest of the group. |
| `missing` | The record, row or field isn't there | Check that the right records were supplied |
| `ambiguous` | A selector or ID matches more than once | Use a narrower selector or fix the duplicate |
| `identity` | The edit would change a record ID or give one racer two places in a race | Review the racer registry |
| `invalid` | The patch, a supplied record or the result breaks the format | Fix the message's cause. The group as written can't apply. |
| `unchanged` | The group has no net effect | Nothing to record |

[History](../schema/history.schema.json) contains `orr`, `kind: "history"`,
optional `id`, an `originals` array (possibly empty) and a nonempty `changes`
array. Each element is a full Changes document with `by` and `at` required.
Supplied change IDs must be unique within the trail. Start with the originals
and apply each group in array order, regardless of timestamps. A failure
invalidates the trail. To record a reversal, append a new attributed
correction. Nothing requires a parent pointer, a head or a stored inverse.
Authorship is a claim. For independent integrity checks use an externally
trusted digest of the complete file.

Keep these companions separate from public collections. A removed field
can remain visible forever in a prior value or original. Check sources,
private registrations and identities before sharing any trail.

## Reference tools

Run from a checkout with dependencies installed. The first two arguments
to `create` are records or arrays of records. Apply and replay print an
array. Reverse prints a guarded patch to apply to the corrected records.

```sh
node tools/orr.js changes create examples/ridge-original.orr.json examples/ridge-result.orr.json --reason "Timing sheet"
node tools/orr.js changes apply examples/ridge-original.orr.json examples/ridge.changes.orr.json
node tools/orr.js changes reverse examples/ridge-original.orr.json examples/ridge.changes.orr.json
node tools/orr.js history replay examples/ridge-trail.orr.json
```

Add `--by`, `--at` and `--id` to `create` for a patch that will join a history,
which requires an author and a time.

[JavaScript API](javascript.md#changes-and-history) · [Portable cases](../conformance/README.md) · [Migration](migration.md) · [Text syntax proposal](../docs/patch-proposal.md)
