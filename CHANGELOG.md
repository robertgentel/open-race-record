# Changelog

Open Race Record versions, newest first.

## 0.6.0

- Record one finish board without managing local IDs. Read it through the same API as a full race.
- Pair qualifying, speed and finish orders using a contest key within an event and class.
- Keep correction chains within a single contest. Protect reassigned entries during undo.
- Verify historical rules and race dependencies in season archives. Record missing races with reasons.
- Preserve collection IDs, attribution and licence when copying season archives. Recompute the file list and checksums.
- Select revisions from compact and full season inputs using the same event IDs.
- Keep partial results on compact boards and check numbered laps across timing gaps.
- Load one session at a time from a [meet directory](spec/meet.md) and share the entire meet in a ZIP.
- Import the data API separately through `open-race-record/data`.
- [Race catalogues](spec/catalogue.md) can list missing races alongside local files,
  archive members and links. Snapshots can identify the record and audit version.
- Record evidence coverage for a race, session, heat, individual heat entry, classification or standings
  table. The viewer shows partial results alongside the available places.
- Keep racer identities, merges and scoped splits in a separate, versioned registry.
- Open a populated race from the README and reach the repository from the docs navigation.

## 0.5.0

- Write new files with `"orr": "0.5"`. Read and preserve 0.4 files. The optional JavaScript
  `upgrade` helper creates a separate 0.5 record. See [migration](spec/migration.md).
- Identify a recurring calendar with `calendar`. Record a league and its operators separately.
  Overlapping series share rounds and can keep independent rules, standings, ratings and titles.
- Record attributed rulings with explicit scope. Keep original observations and published
  results alongside alternative interpretations and reversible revision histories.
- Reference rule editions by ID, version and fingerprint. Include the exact editions in season ZIPs.
  The 31 documented profiles include worked tests. Scoring runs in the consuming application.
- Switch between a rendered preview and formatted JSON in the demo and standalone viewer.
  Use two-space indentation in examples, documentation and the JSON files inside new archives.
- Use JavaScript for the validator, file writer, measure lookup and repository checks.
  The `orr-validate` command ships with the package. `inspect` reports warnings.
  Invalid dates and broken local references now fail validation.
- Add guides, checks for cross-references and a clean package installation test.

## 0.4.2

- Prepare the first npm package with the viewer, schemas, JSON helpers, extension declarations
  and checked season ZIPs. Files still use `"orr": "0.4"`.

- Race events and participants now require only their IDs. The validator warns about unnamed participants
  (ORR-013), and the viewer labels them by ID. Omit missing names and callsigns when converting results.

## 0.4.1 (draft)

Fixes before anyone builds on 0.4. Files still say `"orr": "0.4"`.

- Registration moves out of the race file into a new private `entries` file: status, paid (yes or no), check-in,
  checks and contact. A race file never holds them, so publishing it cannot leak them. Entry terms (fees,
  requirements) stay public, on the event.
- The measure list is now one data file, `schema/measures.json`, read by every tool: names, meanings, the words a
  page shows and the aliases. The viewer had drifted (`laps_and_time` for `laps_then_time`); a test now keeps it
  exact.
- Every check the validator makes beyond the schema has a code (`ORR-001` ...), listed in the spec, so other
  validators can match it.
- One package, `open-race-record`: the schemas, the measure list and the viewer.

## 0.4 (draft)

The first public draft.

- Kinds of file: `race`, `season`, `racers`, `interpretation` and `collection`.
- JSON Schema for race and season files, including `url`, `transponder` and `passes`.
- Teams as entries (`type: "team"` with `members`), and relay legs and driver or tyre stints in one list, `stints`.
- Pit stops, and race control: safety car, virtual safety car, full-course yellow, red flag, false start, restart, rerun,
  shortened and abandoned races.
- Knockout qualifying (`format.cut`), qualifying and starting-grid orders, and grid penalties.
- Stages added up, head to head with reaction times and dial-ins, elimination and points races, and handicaps with
  corrected time.
- Sim racing: `sim` on the event, course and session; `virtual` courses.
- Entering and registration: entry fees, requirements and contact on the event or class, and each racer's
  registration, check-in, payment and checks.
- Ratings: what a named rating system said about the racers, with as many dimensions as it has, before or after a
  race, over a season, or as a racer's history. ORR records ratings; it never computes them.
- Sessions can be grouped (`group`), for example Q1 to Q3 as Qualifying.
- The viewer draws all of these, and a demo page shows five example races.
- Not done yet: JSON Schema and validator support for `racers`, `interpretation` and `collection` files.
