# Independent ORR 0.14 reader

[One-page assessment](FINDINGS.md) · [Questions and proposed wording](QUESTIONS.md) · [Conformance and gaps](CONFORMANCE.md)

Python 3.11 or newer. Install from the repository root with the sibling schema directory present. The wheel bundles the frozen 0.14 schemas and two data tables. The two direct dependencies are jsonschema and its registry library referencing. Timezone checks use the system IANA database.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install ./python
orr validate examples/club-sprint.orr.json
orr validate --consistent examples/ridge-result.orr.json
orr verify path/to/collection.zip
```

Validation accepts the **valid** level by default. Diagnostics include a code, a location and a reason. Warnings leave the supplied evidence in place. Exit 0 means the requested level passed, 1 indicates a failed check or unreadable file. Validating a manifest checks its contents alone. Use verify for the actual directory, collection.orr.json or ZIP.

```python
from pathlib import Path
import orr

root = Path("examples")
race = orr.load(root / "ridge-original.orr.json")
patch = orr.load(root / "ridge.changes.orr.json")
result = orr.apply_changes([race], patch)
assert orr.apply_changes(result.records, result.inverse).records == [race]
trail = orr.load(root / "ridge-trail.orr.json")
current = orr.replay(trail)
print(orr.validate(current[0]).consistent)
```

- `parse(text)` reads strict UTF-8 JSON. Keep the original object for fingerprinting, editing and cross-file references. `parse(text, strict=False)` preserves legacy large integers. Both refuse repeated keys. `fingerprint(doc)` and `fingerprint(without_names(doc))` cover JSON content. The latter still includes names outside participant rows.
- `validate(doc)` returns a report with errors, warnings, valid, consistent and require(). `read(text)` and `load(path)` validate and expand compact boards. `expand(board)` does structural expansion. `upgrade(doc)` explicitly converts supported older inputs, including draft race and season imports.
- `event_races(records, event_id)` follows typed members in program order. `Identities(records).racer(race_id, participant_id)` returns a stable ID or None and refuses conflicts. `references(records)` checks events, registrations and registry links. `duplicates(races)` checks fingerprints and provider IDs.
- `create_changes(before, after, reason)` builds a patch. `apply_changes(records, patch)` returns copies and an inverse or raises `Conflict` with code and, where known, operation. `replay(history)` returns the final documents in memory. Keep registration and history data private.
- `verify_collection(source)` returns original records by path and a report, or raises ValueError. A map of member names to bytes also works. `audit(records, missing=(), evidence=None)` checks additional current links. Supply declared missing race IDs and a path-to-digest map for local citations.

## Reproduce the experiment

```sh
cd python
python -m unittest -q
python conformance.py
```

The second command after changing directories prints each outcome and returns 1 on any mismatch. See [the recorded run](results.txt). This implementation targets 0.14 and reports consistency findings without claiming full conformance. Older field gates and specialized sporting checks are best efforts. The audit checks current pins and does not classify every historical input. The two public-view projections and the normalized season-points calculation are fixture adapters only. No general publication, scoring or archive writing tool is included.
