# Should ORR have a text patch language?

**Defer the parser.** A race director comparing two times gains very little
from learning new quoting, escaping and selector rules. A terminal can already
print the two times side by side. An editor can turn a changed result into
[executable JSON](../spec/changes.md) for another tool to check.

If hand transcription becomes common, test this small, optional notation.

```text
orr-patch 0.11
reason "Correct the timer transcription"
race "ridge"
replace ["sessions",{"id":"final"},"heats",{"id":"main"},"entries",{"participant":"a"},"laps",{"lap":1},"time"] 14.283 -> 13.892
reorder "open-finish" ["b","a"] -> ["a","b"]
```

The header fixes `orr` and `kind`. Require a JSON string reason and at least
one operation. A race line sets the race ID for following operations. Read
each operand as one complete JSON value on that line. The first operand maps
to `path` or `classification`, the next to `before` and the last to `value`.
All operations stay in one atomic document. A missing field cannot be represented
by `null`. Require a nonempty path for this subset. A lap selector matches an
explicit number, never an array offset.

A future experiment should reject unsupported fields, including extra metadata,
instead of dropping them. Require lossless JSON → text → JSON for the supported
subset, with the same value types, exact keys and operation order. Use the
ordinary validator and applicator. A display with plus and minus lines need
never be parsed. No text syntax is part of ORR 0.11.
