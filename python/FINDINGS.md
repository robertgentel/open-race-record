# Could someone build ORR from the specification?

**Yes.** I could read all 13 document kinds, expand a finish board, find races and racers, correct and undo results, replay a history and check a collection using the specification, schemas, examples and JSON cases. All 71 examples loaded. All 26 correction cases passed. The order of operations, guarded edits and history replay were especially clear.

**Two independent readers can still disagree.** Of 240 comparisons I could run directly, 239 matched. The one difference was how many errors to print for an invalid gap. Another 38 named results needed inputs or steps I had to reconstruct. Four of those reconstructions differed. I would fix these five things first.

1. **Supply the input for every case.** A name like “invalid archive URL” leaves out the URL. An FTP address fails the schema. An HTTPS address with a username reaches a different check. Both are wrong, and each gives a different answer. Ship the exact inputs, steps and expected answers together as data.
2. **Say what counts as one error.** An empty time gap can produce a summary plus one message for each missing alternative. An extra key can produce a fourth. Agree on acceptance first. If message counts matter, specify when to stop and which messages count.
3. **Give each field a first version.** An older marker can pass the structural schema with a newer field. The migration guide gives different target versions for the same early import. Publish one table of first versions, legacy spellings and conversion targets.
4. **Settle conflicts about people.** A recorded racer ID, a registry link and a later reassignment can point in different directions. A decision can even give one person two places. Show the exact decision process, including what happens if undo would bring a disagreement back.
5. **Define what counts as a result.** My reader rejected a postponed session with its own scores. It accepted the same session when a separate finish table pointed to it. The JavaScript rejected both. Say which links count, whether attendance alone counts and what rounding is allowed when checking times.

The first change I’d make is to supply every case as data. It would have exposed the missed postponement rule before the final JavaScript comparison. The [decision log](QUESTIONS.md) includes suggested wording for all 40 questions. The [case report](CONFORMANCE.md) separates the failures from the untested rules.
