# Conformance and missing coverage

Run against ORR 0.14 at 7d79472f8860e8c4b6064f85022b1108b89b06a5. Python 3.11.18 and 3.12.14 produced identical output with jsonschema 4.26.0 and referencing 0.37.0. The reader aims at the **valid** level and also exposes **consistent**. The mismatches below preclude a blanket conformance claim under Core §6.5.

| JSON source | Passed | Compared | Unit |
|---|---:|---:|---|
| inputs/checks.json | 131 | 132 | named record and its complete code lists |
| inputs/changes.json | 26 | 26 | named case, with input preservation and undo on successful applications |
| inputs/fingerprints.json | 70 | 70 | 9 values, 13 texts, 11 refusals, 5 files, 2 rule checks, 1 base, 11 same, 15 different, 3 further refusals |
| expected.json with identifiable inputs and steps | 12 | 12 | event order, 3 upgrades, archive, podiums, held marks, partial field, registry, timezone, 2 standings |
| **Direct subtotal** | **239** | **240** | |
| expected.json with reconstructed inputs or steps | 34 | 38 | named outputs, using explicit probes in conformance.py |
| **All comparisons** | **273** | **278** | independent counting convention |

Every key in expected.json ran through the independent adapter. A text vector checks the canonical string, digest and strict outcome together. Raw IEEE number examples can require a canonical answer even when the strict file boundary must reject the text. The rules object is one comparison and the repeated rule in without_names another. This inventory is defined by the JSON data. Changing the grouping changes the denominator. See [every outcome](results.txt) and [the runner](conformance.py). The public-copy probes compare only the specified projections. They do not establish that a file is safe to publish.

## All discrepancies in the independent run

| Case | Expected | Obtained | Reason |
|---|---|---|---|
| gap-unknown-member | 3 schema | 4 schema | The empty alternatives each fail, their parent fails, and interval is an unknown key inside gap. Same rejection. |
| system-id-key † | 2 schema | 1 schema | One bad provider key gives a pattern failure. Python reports no separate propertyNames wrapper. Same rejection. |
| empty-unassigned-session-09 † | 096 | 090 and 096 | I used an empty final in a race with named participants and two classes. It triggers both the no-result and unassigned warnings. Same acceptance. |
| invalid-archive-url † | 094 | schema | The FTP probe fails the required HTTP(S) prefix first. A separate credentialed HTTPS probe produces 094. Same rejection. |
| racers-merge-and-split † | redirect and reassigned p1 | identity conflict | Moving p1 to the only other supplied racer would give that racer p1 and p2. The expected projection omits the destination. A separate fresh-destination probe succeeds. |

† Reconstructed. These four are observations about the probes, with less evidential weight than the fully specified gap case. The independent count retains the original choices. No comparison was dropped.

## What the final JavaScript comparison changed

The reader, runner, decision log and results were committed first as `57b5ea7`. This section answers question 10 using the case construction in `conformance/run.js` and the untouched Python reader. No Python code or recorded result changed.

**The reference runner defines 271 cases.** It counts the 50 named outcomes, 132 checks, 26 Changes cases and 63 fingerprint vectors. My inventory adds five example file hashes and two rule-name checks, all passing. Restricting my original run to the same case names gives **266/271**. That is a count of independent probes, including 38 reconstructed inputs or steps. It is not a run of the JavaScript harness. The runner also validates normalized standings input, applies the generated patch, uses a 0.11 replay envelope and checks the original patch for mutation. The independent runner uses its own adapters, including a 0.14 replay envelope.

**One original pass concealed an acceptance error.** For `postponed-session-with-results` I added standings to a postponed session. The reference case instead sets `classifications[0].session` to `"postponed"` in `archive.orr.json`. The frozen reader accepts this exact input, missing ORR-092. The reference traces results through both session and sessions. See question 6. This is the most consequential case difference.

I checked the disputed inputs again against the frozen implementation. Two original differences disappear. The actual `empty-unassigned-session-09` is an empty practice with no roster and returns only 096. The actual `invalid-archive-url` is an HTTPS URL with a username and returns 094. The single mixed-case provider key still produces one schema message instead of two. The gap still produces four instead of three. For `racers-merge-and-split` the actual helper records the same destination I chose, but only lists the directives. My probe additionally resolves them and detects two places for one racer. The reference Changes path also has stronger checks than the standalone registry helper. See questions 33–36.

The original tallies are kept separate from these observations. Counting a different probe as a pass after seeing the implementation would hide where the specification left a choice.

## Which rules lack a case?

I compared the expected code lists in checks.json and expected.json with all 96 keys of schema/checks.json. **92 appear, four never appear as expected codes.** A code appearing once does not mean every clause is tested.

| Code | Missing assertion |
|---|---|
| ORR-037 | Detect a fractional position token that becomes an integer on reading. |
| ORR-061 | Compare a registration with the participants in its race. |
| ORR-120 | Diagnose repeated names in ordinary document validation. Strict fingerprint refusal is covered separately. |
| ORR-121 | Report skipped inline schema validation when code generation is forbidden. Python evaluates inline schemas without generating code. |

These are additional uncovered requirements or branches found by reading the supplied vectors against Core and the linked references. Coverage here means an observable expected assertion, not a field merely present in a fixture. Writer duties and real-world claims cannot all be tested by a reader.

| Source | No dedicated assertion found |
|---|---|
| Core §§1–2 | Reject a future version and an unknown kind, invalid UTF-8 bytes, preserve all unknown extensions through every rewrite, avoid calculating from printed evidence, distinguish missing from false and zero in general. |
| Core §§3–5 | Issuer collisions, no name-based joins, local heat-ID reuse across sessions, multi-hop supersession cycles, selecting the current result, partial-date sorting and avoiding an invented day, preserving published ties and gaps through reorder. |
| Core §6 | Agreement of the two aggregate levels, warning-only compatibility across releases and the promise that later readers keep reading every earlier valid record. |
| Core §7 | Compact-board treatment without names, NFC collisions in discarded data and pinning an unexpanded compact input. Canonicalization of ordinary JSON is well covered. |
| Core §8 and Changes | Successful test operations, tests alone, failed late operations spanning multiple existing records beyond the supplied addition, net-zero edits, missing anchors, ambiguous record IDs, literal punctuation and null selectors, changed document identity, interpretation fallback, tied or unplaced reorder slots, a conflicting later edit before undo, disagreement restored by an inverse. No expected missing or unchanged conflict. |
| Core §9 | Out-of-order timestamps, failed later groups, duplicate group IDs, missing attribution, empty originals, mixed markers, archival large-number comparison. The supplied replay is a successful two-group trail. |
| Core §10 | Registration exclusion at release, personal details of minors and history disclosure review. These require writer or publisher checks as well. |
| Meet and Events | Board defaults, repeated refs, notes and coverage placement, anonymous boards in a set, ambiguous child IDs, disjoint independent programs, nested collection closure and both partition layouts including address errors. |
| Racers, Seasons, Rules | Multi-hop redirects, cycles and overlapping decisions, conflicting registries, series and stage dependency order, rule edition or fingerprint mismatch, most profile-specific parameter and eligibility checks, and all scoring engines beyond the two normalized season-points cases. |
| Results and evidence | Exact tolerances, timing gaps versus invalid laps, eligibility of zero laps, coverage inheritance, multiple simultaneous warnings, every combination of replaced tables, grids, unnamed places and DNS in field counts. |
| Collections and portable archives | Tampered file bytes, duplicate ZIP names, unsafe paths, evidence digest mismatch, stale or historical pins, missing_races reconciliation, legacy inverse chains, registry buckets, manifest/member version disagreement and byte limits. |
| Versioning and extensions | All introduction dates by field, mixed legacy spellings, declaration placement, nested opaque payloads and unreachable remote schemas. |

The separate [independent tests](test_reader.py) exercise 20 groups including these boundaries and reading the 71 example files. All passed on both Python versions. They are excluded from the conformance totals. The implementation covers structural validation for every 0.14 kind. Earlier version gates, specialized sporting checks, competition profile semantics, multi-registry conflicts, URL handling and the historical scope of archive audits are areas where it can still differ.
