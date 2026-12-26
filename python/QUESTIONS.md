# Decisions made while reading ORR 0.14

I wrote these entries in build order against 7d79472. Each heading asks the question. The paragraph gives the sources, competing readings and decision. Quoted sentences are proposed additions. The JavaScript notes are a separate, final pass after commit 57b5ea7. Source locations are relative to lib/ unless a conformance path is shown. The independent choices and code stayed frozen.

## Reading and validation

### 1. Which errors survive a failed check?

Core §6, checks.json and conformance/README require repeated codes but give no diagnostic algorithm. A schema failure could suppress semantic checks or accompany them. The two pre-0.14 partial-date vectors omit the empty-race warning even with named entrants. I stop at structural failure, then version failure, then collect independent findings.

> Finish schema and version checks before relationship checks, and skip the next phase on any error.

**JavaScript**

The compact schema comes first for a board. Expansion and version conversion come before the full schema. An exception there returns one 079. Structural failure stops the relationship checks. The order can select a different first error from Python.

*records.js:152–183*

### 2. How many schema errors does one bad field produce?

In race.schema.json, gap has an anyOf and closed properties. One top-level error for an empty gap seems natural. gap-empty expects three, apparently counting both missing alternatives and their parent. gap-unknown-member also expects three although the same branches fail and an extra property is present. I count parent, children and independent violations. These are disagreements over reporting, even when rejection agrees.

> For portability compare structural failure as one schema verdict per document, and compare semantic codes with multiplicity.

**JavaScript**

The default Ajv compiler does not turn on allErrors. It can stop after the failed anyOf, yielding the two missing alternatives and their summary without reaching the extra key. The reader also deduplicates full-schema messages by rendered text. The case therefore depends on validator traversal and formatting.

*records.js:126–140,168–172 and compiler.js:35–46*

### 3. What happens to repeated keys and unsafe numbers in ordinary input?

Core §§1, 7–8, checks 037/120 and the fingerprint vectors pull in different directions. Repeated keys violate I-JSON yet are a consistency warning. Long-number-as-text must accept a stored out-of-range integer even though new writers cannot write one. I reject duplicates at the text boundary, retain existing large integers exactly for validation and editing, and refuse unsafe numbers before hashing or using them in new operations. Fractional position tokens that round to integers get 037.

> Reject duplicate names when loading documents, keep existing integer tokens losslessly for archival reads, and refuse unsafe integers at the fingerprint and new-operation boundaries.

**JavaScript**

Ordinary JSON.parse keeps the last duplicate and converts numbers to doubles. Parsing with a warnings array reports 120 for a repeated name and 037 for a position token containing a decimal point, including 1.0 where source text is available. Strict fingerprint parsing refuses duplicates and unsafe integers. The ordinary read path passes no warnings array.

*records.js:304–316,337–339 and fingerprint.js:33–55*

### 4. Is an impossible date an error or a warning?

Core §4, ORR-107, race.schema.json and full-date-no-such-day disagree if format is annotation only. I assert schema date formats. A timestamp constrained only by a pattern can still get 107 or 108. ORR-116 says a month, which could be calendar arithmetic or a day count. I use a 31-day gap between possible date ranges.

> Enforce format assertions, use 107 only for impossible values that pass the schema, and issue 116 when the nearest possible dates differ by over 31 days.

**JavaScript**

Ajv formats checks full dates. The separate clock check can report both 107 and 108, permits second 60 and checks offset components. The event distance test uses 31 days between nearest possible boundaries.

*compiler.js:35–38 and consistency.js:11–29,105–114*

### 5. Which fields require a newer marker?

Migration and ORR-079 do not give a complete field-by-version matrix. Kind schemas accept older markers with modern fields. Migration even says both 0.11 and 0.14 for draft imports, while upgrade-02-season and upgrade-03-race demand 0.14. I use the documented introduction dates, map legacy spellings in a working copy and target 0.14 on explicit upgrade.

> Publish a table of JSON paths and their first versions, apply it even where the structural schema accepts earlier versions, and upgrade draft records to 0.14 by default.

**JavaScript**

It has path-specific version rules, including source metadata, early aliases and the 0.14 fields. It refuses 0.4 catalogues and registries. The default upgrade target is 0.14, and upgrading a collection is refused. This table is more precise than the historical prose or the Python gates.

*versions.js:8–25,102–202 and records.js:373–403*

### 6. What counts as a result?

The entries and status sections, ORR-005, 090, 092 and 096 leave bare attendance, grids and practice open to interpretation. An empty practice in archive-08 gets no warning although the exclusions in Checks beyond the schema omit practice. I count outcome fields, ignore grids, warn about an ordinary empty session with a roster, and exempt practice and exhibition from the empty warning.

> An appearance alone or a starting grid is not an outcome, and an empty practice or exhibition does not trigger 090.

**JavaScript**

Non-grid classifications contribute results to the race and every session named in session or sessions. Position, status, points, positive lap count, a time, gap, interval, holeshot or actual lap or mark data can count. A bare roster does not. Practice and exhibition do not get blanket exemptions. A postponed session with a linked result fails 092 even with no rows of its own. The frozen Python reader accepts that input. I would also add this sentence after seeing the counterexample.

> For 092, a non-grid classification containing a result counts as a result of every session it names in session or sessions.

*archive-checks.js:8–24,149–178*

### 7. How close must times be?

Entries, Measures and 026, 030–032, 038, 113–115 specify agreement without general tolerances. The qualifying profile's millisecond rule is specific to that profile. I allow half a millisecond, compare complete timed laps, break runs at invalid laps, accept a total with or without a holeshot and skip unexplained-order checks with penalties. Points use a much smaller numerical tolerance.

> Give each time check a tolerance in seconds and state which comparisons are suspended by incomplete coverage, penalties or invalid laps.

**JavaScript**

It uses 0.0015 seconds for stints, best laps, consecutive marks and order comparisons. Total slack adds 0.0005 per lap. A longer total without a holeshot can stand. Adjustments can suppress the check. Points tolerate 0.000001. Invalid laps and lap zero are excluded from the fastest-lap comparison.

*race-checks.js:26–48,92, consistency.js:57–99 and checks.js:57–62*

### 8. Where do extension checks stop?

Versions, required keys and extensions and 070–071 specify inline schemas but leave dialect, recursion into arbitrary payloads and enforcement of on unclear. I treat payloads and printed evidence as opaque, treat on as documentation, validate inline schemas under Draft 2020-12 and never retrieve a URL. A failed inline check is 071.

> Check declared inline schemas at ORR object boundaries only, without remote retrieval, and treat on as advisory.

**JavaScript**

It descends into nested payloads, skipping the root declarations, caches checks by name, ignores on and does no URL retrieval. The inline compiler uses Ajv 2020. A blocked compiler reports 121 and a bad schema or value reports 071. Python stops at the extension boundary.

*extensions.js:5–46 and compiler.js:35–50*

### 9. Which checks apply again in other kinds?

Checks 003, 034, 047, 086 and 119 overlap. leaderboard-repeated-entrant expects 086 alone and registry-rating-unknown-primary only 119. I use the kind-specific codes instead of duplicating the ordinary race findings. Interpretation-unknown-key similarly constrains the general unknown-key rule to a warning where the interpretation schema is open.

> Report a leaderboard duplicate once under 086 and a registry rating violation under 119 alone, and report extra interpretation fields admitted by the schema under 118.

**JavaScript**

Leaderboard standings suppress 034 in favor of 086. Leaderboard ratings also use 086 for repeated entrants. Registry rating checks map to 119, although an unknown rated racer can separately fail 084. Extra interpretation keys at the four inspected levels give 118.

*records.js:22–34,220–229, checks.js:84–115 and season-checks.js:24*

### 10. What is actually a conformance input?

Conformance/README, inputs and expected.json leave transformations like incorrect-issuer, event-cycle and public-copy-race implicit. Skipping them or re-creating them changes the denominator. I reconstruct the smallest plausible probes, flag them separately and keep the given expected answers. I count each named JSON case or vector once with all its assertions.

> Include the complete input, operation, parameters and expected outputs for every case in a language-neutral manifest with stable case IDs.

**JavaScript**

The runner builds many records in functions. It counts 50 named outcomes, 132 checks, 26 Changes and 63 fingerprint cases, or 271. It omits the five file digests and two rule-name comparisons in my 278. It also applies the generated patch and uses a 0.11 history envelope. See the case report for the impact of comparing the actual inputs.

*conformance/run.js:71–247 and conformance/changes.js:24–52*

### 11. Does a split need proof inside the registry itself?

Racers files requires distinct terminal IDs and at most one original link. Changes permits a positive source link in a race instead. Requiring it inside a standalone registry could reject valid extracts. I allow absent evidence there, reject contradictory evidence and demand positive evidence for a newly applied split.

> A standalone registry may omit the original link, but applying a new split requires an agreeing link in the supplied registry or race.

**JavaScript**

Standalone validation checks the original owner if known and permits an absent link. A new split needs a matching owner and rejects competing sources. The two validation contexts really do differ.

*racers.js:39–48 and change-sports.js:151–153,205–236*

### 12. How much calculation belongs in validation?

Rules, Competition and 081–082 describe both input validity and calculated outcomes. Validating all expected answers would require every scoring engine, including private profiles. I check structures, field membership, attempts, names and explicit cross-field constraints, and run the supplied season-points calculations separately.

> Distinguish structural and relational errors in a rules edition from an engine failing to reproduce its expected scores, and enumerate the required relational tests per profile.

**JavaScript**

Validation checks selected profile relationships, including counts, draw slots and feeders, repeated heats, rank-merge field coverage, season rows and qualifying eligibility. It does not execute every scoring engine. Python covers a smaller subset.

*rule-checks.js:38–179*

### 13. Can a cycle make a recorded result disappear?

The first run of supersedes-itself produced 014 and 090. I had reused the current-only rule for field size when checking for any result. The vector expects only 014. On rereading Reported field size, the current-only exclusion is specific to counting people. I now let a recorded outcome prevent 090 even in a broken chain. The gap-unknown-member count in question 2 also reproduced as predicted. I kept all four messages.

> Count only current tables for 097, but consider evidence in any recorded table before reporting 090.

**JavaScript**

The evidence check sees all non-grid orders with results, even superseded ones. The field count uses current orders. This agrees with the separate tests in the independent reader.

*archive-checks.js:45–55,149–155*

## Compact races

### 14. Where do the note and evidence go?

Meet says coverage travels with the classification. The finish schema points note at event.note and evidence at the full evidence object, while both the root and classification admit evidence. Upgrade-07-compact lacks both. I put the board note on the event, row notes on entries, results evidence on the classification and the rest at the root. I copy gap and interval from the schema despite the shorter prose list.

> Map board note to event.note, row note to entry.note, evidence.results to classifications[0].evidence.results and all remaining evidence to the race root.

**JavaScript**

It puts the board note at the race root and sends the entire evidence object to the finish classification. Row notes, gap and interval stay on entries. The first two choices differ from Python and can change the expanded record's fingerprint.

*compact.js:14–34*

### 15. Is a repeated compact ref an error?

Meet explicitly says error. Core §3 and 109 make the expanded equivalent a warning and two-participants-one-ref confirms that for full races. The compact schema cannot express this constraint. I reject repeated compact refs and keep 109 for full records.

> Before expansion reject any repeated ref on the board as a compact-form error, even though the full form only warns.

**JavaScript**

A repeated board ref throws during expansion, which the validator reports as 079. Full-race duplicates produce warning 109. Python agrees on rejection but reports a general expansion error.

*compact.js:15–25 and records.js:162–167*

## Following records

### 16. Which event fault wins when paths overlap?

Events and 101–103 define cycles, repeats and failed resolution. A back edge is also a second visit, and a repeated missing child could fit two codes. I report cycles before repeats, and a single missing or ambiguous target per first unresolved edge. Each root gets a fresh traversal. In partial sets I allow absence only.

> For each root visit in member order, diagnose an active ancestor as 101, an already visited member as 102 and a missing or ambiguous target as 103, stopping that edge.

**JavaScript**

It checks duplicate event IDs while indexing the whole set. During traversal the order is active ancestor, repeated member, then resolution. Partial mode allows absence only. It checks all components, including rootless cycles. A standalone event also gets direct self-reference and duplicate-member checks.

*events.js:7–16,22–68*

### 17. Which racer wins when the file and registry disagree?

Identity, Racers files and Changes describe ref, entry links, redirects and splits without a complete precedence rule across registries. One could treat a registry as authoritative or always trust ref. I follow redirects on both, require agreement for an ordinary lookup, and apply a documented split to that occurrence. I flag conflicting registries and compare disagreements before and after edits.

> Resolve ref and entry links through all supplied redirects, report incompatible endpoints, then apply a matching split only to its listed race and participant.

**JavaScript**

Changes examines each registry separately with the supplied races. It resolves merge endpoints on recorded owners, checks a split's source, then assigns its destination. Unresolved competing owners are not treated as a single owner for collision counting. Python combines registries and refuses a conflicted lookup more broadly.

*change-sports.js:116–153,205–262*

### 18. How many duplicate warnings are there?

External event IDs, 088 and expected.json show isolated pairs. Identical records can also share multiple provider IDs. A finding per reason, per pair or per later record would give different counts. I use one per pair, exact class labels and the original compact bytes interpreted as JSON for content fingerprints.

> Report 088 once per unordered pair satisfying any duplicate condition, regardless of how many identifiers match.

**JavaScript**

Each new record is compared to the first earlier fingerprint match and first qualifying match per provider, deduplicating earlier labels. Three identical records can give two findings rather than all three pairs. Direct comparisons hash the submitted record.

*race-identity.js:9–48*

### 19. Which fields survive a public copy?

Core §10 leaves defaults open. Source citations and Racers files require withholding private evidence and people. The public-copy-racers outcome omits callsign history and title_form_source but retains countries with source text. I implement only the fixture projections, filtering linked private rows and exact private citations. They are not a general publication policy.

> Define a versioned allowlist for each public view, including transitive identity links and citations, and require manual review of remaining text and attachments.

**JavaScript**

The public copy removes private identities, related links, dependent rows and exact withheld citations. It can drop a field total when evidence disappears. The runner then projects five registry fields. Omission of callsign history from the expected projection says nothing about its removal from the actual public copy.

*reference-tools.js:284–368 and conformance/run.js:177–186*

## Changes

### 20. Which code wins for competing preconditions?

Core §8 and the Changes conflict table overlap for replacement with a stale guard but a value already present, deletion of a missing member and a no-op replacement. The stale and already-applied vectors separate the first two states only for a simple correction. I check for absence first, then an existing proposed value, then stale guards. A test compares only its guard. Unchanged means a net-zero batch.

> Return missing for absent removals, already-applied when an existing target equals the proposal even if before differs, and unchanged only after all operations succeed with no net edit.

**JavaScript**

An absent removal is missing. A matching before succeeds first, even if the replacement is identical. Only after that does a match to the proposal give already-applied. A sole identical replacement thus reaches unchanged. A selector applied to the wrong container gives missing, where Python reports invalid.

*changes.js:142–148,153–161,223–242*

### 21. Can a selector stop matching after replacement?

Targets and Edit operations require an added row to match its selector. They do not say whether replacing a field that identifies a row is forbidden like changing a record ID. I let local keys change if the final record validates, and compute the inverse from the new data.

> A selector describes the pre-edit row except for add, and only record identities must survive every non-removal operation.

**JavaScript**

An added row must match its final selector. It does not recheck that selector after a replacement. Record addresses are checked after editing, with a special case for an interpretation addressed by its old alias.

*changes.js:111–131,152–178,188–208*

### 22. How is a conflict preserved across undo?

Validation, reversal and history permits an existing disagreement to stay, but rejects a change whose inverse would newly introduce one. Comparing only counts would miss swaps. I compare sets of conflicting occurrence IDs and endpoints in both directions. I also compare unconfirmed splits so an inverse cannot silently lose its proof.

> Compare the actual conflicting race, participant and resolved racer tuples both ways, and verify that the inverse can restore each old split with the required evidence.

**JavaScript**

It compares transitions in both directions per registry, including split problems and groups of entries sharing a redirected owner. A pre-existing group can cover a subset. This differs from exact equality of conflict tuples and does not globally reject every pre-existing disagreement.

*change-sports.js:205–263*

### 23. Which time zone supplies a decision date?

Sporting operations says to copy the calendar date, while at has an offset and the registry date has none. Midnight UTC can be the preceding local day. I retain the written date prefix.

> Copy the first ten characters of at to the decision date without conversion to UTC.

**JavaScript**

It takes the first ten characters of the written timestamp with no timezone conversion.

*change-sports.js:80–84*

### 24. How narrow must the inverse be?

Changes permits different generators but generate expects an exact patch. Guarding an entire race would also restore the base while blocking unrelated corrections. I emit guarded field edits and stable selectors when possible, test the participant for affected race entries, and replace an array when keys or order change. I carry the incoming patch version for the inverse.

> Require the inverse to restore JSON values and preserve disjoint subsequent edits at independently addressed fields, and test generator equivalence by application rather than literal patch equality.

**JavaScript**

It tries id, participant, lap and ref selectors, guards affected participants and replaces whole arrays when keys differ. A representation or version switch replaces the whole record. Generated groups and inverses use 0.11, even for a later input marker. Python defaults new groups to 0.14 and retains the input version for inverses.

*changes.js:245–345*

### 25. Does the old interpretation alias compete with an explicit ID?

Targets allows an older about.race key when a reading now has an ID. It does not settle an alias identical to a different document's explicit ID. I prefer a unique exact ID, falling back only when there is no such ID, and reject multiple fallback candidates.

> Resolve a literal interpretation ID first and try about.race only if no literal match exists.

**JavaScript**

Literal ID wins. It falls back to about.race and rejects multiple matches. A whole-record restoration with no match can use the restored document's own ID.

*changes.js:54–65,188–208*

## History

### 26. What does replay do with an unsafe guard?

Core §8.5 exempts stored history, but comparison is still by JSON value. A double reader might replay a guard rounded onto a different value. I waive only the numerical range check during replay and compare stored integers exactly. I never use the exemption for a fresh application.

> During replay compare stored integer tokens exactly, including exponent forms, even outside the safe range, and reject a history if exact comparison is unavailable.

**JavaScript**

Fresh application checks path, insert_before, before and value. Replay bypasses the range check and uses already parsed numbers. Two distinct large integer tokens can therefore become equal before replay compares them. Python preserves those integers.

*changes.js:28–36,101–109,333–371*

### 27. Which version binds nested records?

History schema permits mixed markers and requires attribution even though the Changes schema doesn't. Migration says the format is unchanged. The season ZIP version rule might suggest a ceiling for groups, too. I validate each marker independently and require unique group IDs when present.

> The history marker governs the envelope only, and groups and originals use their own supported versions without an upper bound imposed by the envelope.

**JavaScript**

The history schema checks the envelope and attributed groups. Replay validates originals, rejects repeated group IDs and applies groups in array order. It makes no comparison of the outer version to each inner version.

*records.js:173–182 and changes.js:354–371*

## Collections

### 28. Which files belong to a collection, and what is a safe path?

Collections, Meet, Catalogue record paths and 106 mention safe unique paths and omitting unlisted files. There is no single portable definition for aliases, symlinks, ZIP duplicates and extra members. I check exact, case-sensitive relative names, forbid empty and dot segments, backslashes, colons, controls, duplicate ZIP names and symlink escapes. I ignore ordinary unlisted files and never fetch a URL.

> Use slash-separated relative names without empty, dot or dot-dot components, drives, backslashes or control characters, reject duplicate names and escapes from the root, and read only listed files.

**JavaScript**

It rejects empty and dot segments, backslashes, colons and NUL, rejects non-file directory entries such as symlinks and duplicate ZIP paths, counts decompressed bytes, and rejects unlisted files. Python ignores unlisted files and permits links that stay inside the root.

*collection.js:5–30, reference-tools.js:16–57,95–122 and zip.js:14–34*

### 29. Can 0.14 use the meet layout?

Meet says 0.6 through 0.11, whereas the collection schema includes 0.14 and Migration promises continuity. Rejecting newer markers prevents packaging new finish fields. I allow 0.6 through 0.14 and require the assembled marker and identity to agree with the manifest.

> A meet uses the race's format marker, from 0.6 through the latest supported race version.

**JavaScript**

It accepts 0.6 through the current latest, 0.14, and checks the header version and event ID. The meet guide's ceiling is stale.

*meet.js:23–28,108 and version-numbers.js:3–4*

### 30. What does a successful collection check establish?

Portable archives separates verification and audit. Events requires closure inside a nested collection. Collections mentions a season version ceiling and missing races. It is unclear if a dangling citation or stale saved input invalidates the whole package. I require integrity, valid records, correct declared IDs and event closure for verification. I expose further relationship and content checks as a separate audit.

> Verification checks local bytes, member identity, structure and event closure independently at each nesting level, while a separate audit reports unresolved season, identity, citation, rules and calculation links.

**JavaScript**

Verification checks local digests, member identities and versions, event closure, special season gaps and legacy chains. Some older manifest problems are returned as warnings. A two-file legacy history can have partial event links. Audit additionally distinguishes historical pins from missing, ambiguous and unresolved inputs. Python checks current pins only.

*reference-tools.js:84–201 and archive-audit.js:67–101*

### 31. Which History can be a member?

Changes says to keep companions separate, yet collection.schema.json admits history with for and head. Legacy history assigns those fields only to inverse sidecars. I allow only those older sidecars with their subject and verify the chain back to the original. Modern replay is independent.

> A history member in a collection always denotes the optional 0.4–0.10 inverse sidecar, never a Changes trail.

**JavaScript**

It refuses modern Changes and History as ordinary members. For legacy sidecars it checks the subject, ID, unique association, head and inverse history. This agrees on the intended document family.

*reference-tools.js:63–80,142–169*

### 32. Which season key and which source document should be hashed?

Changes uses a serialized pair while Collections and Portable archives use a slash key. Slashes in components make distinct pairs collide. I keep the two encodings separate, reject ambiguous lookups, hash unexpanded inputs, and retain original compact documents during collection checking.

> Use the JSON pair for Changes and the slash form for manifests and calculation pins, rejecting a set with colliding slash keys rather than splitting on a guessed delimiter.

**JavaScript**

Changes uses JSON.stringify on the pair. Archive IDs join with a slash and the audit flags duplicate keys. The audit hashes supplied JSON for compact records and assembled JSON for partitions.

*changes.js:38–49, reference-tools.js:69–78, offline-links.js:10–18,97–107 and archive-audit.js:73–82*

## First complete run

I kept the original probe inputs and comparisons after this run. Five differed. The fully supplied gap-unknown-member result is in question 2. These four depend on reconstructing inputs. They do not establish four reference-reader bugs.

### 33. Does a bad provider key give one or two errors?

For system-id-key I added Bad-Key to archive.orr.json's event.ids. The system_ids propertyNames pattern fails. One schema failure is visible in Python. The expected two could count the wrapper too, or reflect a second bad key. Both reject. I retain the single violation.

> Count a property name that fails its pattern as one structural issue regardless of the schema engine's wrapper diagnostics.

**JavaScript**

The input is one mixed-case key, LiveFPV. The two expected messages come from the failed pattern and the propertyNames wrapper. Running this exact key through the frozen reader still gives one. There was no second invalid key.

*conformance/run.js:93 and records.js:126–140,168–171*

### 34. Does an empty unassigned session also have no results?

For empty-unassigned-session-09 I added two classes and an empty final to partial-field-09. I get 090 and 096, the expected answer only 096. The roster is on the race, not the session. A planned session could also explain the difference. Sessions requires class for participants or linked structure while 005 says results. I keep both warnings for the unplanned empty final and enforce class on actual participation or competition links.

> Define the session roster test for 090, specify whether 096 suppresses it, and require a class for any seeded, bracket-linked or populated session in a multi-class race.

**JavaScript**

The fixture is practice with an empty race roster, so the original guess was wrong. The exact input gets only 096 in Python too. JavaScript requires seeds or rows in the session for 090 and checks incoming and outgoing competition links before allowing an unassigned session.

*conformance/run.js:127–131, race-checks.js:102–131,174–176 and archive-checks.js:163–178*

### 35. Which bad archive URL triggers 094?

For invalid-archive-url I used ftp://example.org/results. The source schema already requires the HTTP(S) prefix, so I get schema instead of the expected 094. An HTTPS URL with credentials passes that pattern and reaches 094. I retain the structural failure and test the credential case separately.

> A non-HTTP(S) prefix fails the schema first, while an otherwise well-shaped HTTP(S) archive URL containing credentials fails 094.

**JavaScript**

The input is https://reader@example.org/invalid. The username is disallowed after structural checks. The frozen reader returns 094 on this exact input. FTP was a different probe.

*conformance/run.js:151 and archive-checks.js:119–127*

### 36. Where did the split go?

For racers-merge-and-split I redirected fictional:old to fictional:one and reassigned p1 from one to two, the only other racer in registry.orr.json. That assigns both p1 and p2 to fictional:two in the same race. The expected result lists p1 but no destination. A third racer or a report listing decisions without resolving them could explain it. I report an identity collision and separately test a fresh destination.

> Supply the complete registry and both split endpoints, and distinguish listing reassigned links from resolving a race with two entrants now pointing at one person.

**JavaScript**

It does move p1 to fictional:two. The helper appends the directive, validates the registry alone and returns its stored lists. It never resolves the two competing appearances. Changes has stronger collision checks. My probe required a resolved owner, so it asked more than this case.

*conformance/run.js:187–197 and reference-tools.js:269–281*

### 37. Can a compact race be fingerprinted without names?

Fingerprint without names says to reduce participants and otherwise change nothing, without upgrading. A compact race instead carries identifying fields inside results. Expanding it or deleting result names would change the prescribed covered copy. I follow the literal rule, leaving result names covered, and do not treat this digest as anonymization.

> Specify that compact result names remain covered under orr-without-names-1, or limit the rule explicitly to full races.

**JavaScript**

It removes root extensions and the marker, then reduces participants only if present. Compact results keep their names, so correcting one can change this digest. The function does not expand the board.

*fingerprint.js:77–96*

### 38. How is a nested collection addressed?

Migration mentions an intact nested directory and hashing changed manifests. Collections says another collection is a file. I support a path to a nested collection.orr.json binding that manifest's bytes, or to a ZIP binding the ZIP bytes. Children resolve relative to their own manifest. Only explicit members participate.

> A nested collection path names either a ZIP or a child collection.orr.json file, and its SHA-256 covers the named file while child paths resolve relative to the child's root.

**JavaScript**

It accepts a child path ending in /collection.orr.json, checks the child directory recursively and verifies the ID and version. It rejects a nested ZIP member. Python permits that additional representation.

*collection.js:21 and reference-tools.js:104–121*

### 39. What if existing evidence prevents undo?

Core §8 and Changes allow untouched large integers, but a generated inverse guarding an entire array can capture an unrelated one. A narrower selector might avoid it. I use narrow selectors where stable and refuse a new group if its generated inverse is not safe to apply. Stored histories need no new inverse to replay.

> Before accepting a new group verify that each inverse precondition is representable in a new Changes document, avoiding guards over unrelated archival values where possible.

**JavaScript**

The public generator checks numbers. Application checks the incoming patch but calls the internal generator directly for the inverse without a second number check. A broad inverse can therefore be returned without establishing that a fresh application will accept its numbers.

*changes.js:138–140,301–345*

### 40. Which code applies to repeated profile contexts?

Profiles asks for a unique ID per context. The schema describes an array and 001 names race directories, while 087 is about URLs. I extend 001 to the duplicate ID because the alternative silently accepts a repeated context key.

> Include profile context IDs in 001, scoped to the enclosing profile.

**JavaScript**

The shared ID index reports 001 on repeated profile contexts and 002 on whitespace. The Python choice agrees.

*profile-checks.js:5–6 and checks.js:19–26*
