# Changelog

Open Race Record versions, newest first.

## 0.4.2 (draft)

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
