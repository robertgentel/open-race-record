# What belongs in a racing document?

A basic [finish order](../examples/club-sprint.orr.json) needs a version and
results. A timer can stop there. Add an explicit race ID before exchanging
corrections or referencing it from another record.

| Keep in ORR when needed | Where the remaining work belongs |
|---|---|
| Original observations, timing evidence, sessions, issued classifications, rulings and separately attributed interpretations | A racing engine computes scores, standings, ratings and awards. A reader can display an issued result without running any engine. |
| Event membership, registry links, official series structure and stable identities | An index can build and discard query tables, caches and dependency graphs. The catalogue still records genuine evidence gaps. |
| A guarded correction and an ordered, replayable trail | RaceGit can use Git for commits, branches, synchronizing copies, finding common ancestors and reconciling divergent edits. Editorial approval and access remain with the host. |
| Validation, structured conflicts and public document APIs | [ORR Viewer](viewer-extraction.md) owns rendering, visual diffs, navigation and browser components. |
| File checksums, portable evidence, explicit missing files, partitioned heats and registries | Repository objects, incremental transfers and publication pointers belong to storage tools. Partitioning remains optional for large documents. |

The 0.11 format removes the requirement for heads, parent links and stored
reverse deltas in a new correction trail. Older archive tools still verify
those structures when reading existing bundles. Keep fingerprints that can
identify an exact input independently of the software that generated it.

Before 1.0, revisit optional calculation profiles and cached catalogue fields
with independent implementers. Keep rules and provenance needed to interpret
saved results. Avoid adding new execution machinery, query plans or a second
[patch parser](patch-proposal.md) without a demonstrated interchange need.
