#!/usr/bin/env python3
"""Keeps the two copied lists exact: the measure labels in viewer/orr-view.js (from schema/measures.json) and the
table of checks in spec/orr.md (from tools/validate.py).

The viewer is one plain script that needs no loading step, so it carries its own copy of the labels; the spec shows
the checks for people. Run this after changing either source. `--check` only reports whether the copies are current.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BEGIN, END = "/* measures:begin (made by tools/sync.py from schema/measures.json) */", "/* measures:end */"
SPEC_BEGIN, SPEC_END = "<!-- checks:begin (made by tools/sync.py from tools/validate.py) -->", "<!-- checks:end -->"


def block():
    data = json.loads((ROOT / "schema" / "measures.json").read_text(encoding="utf-8"))
    rows = ",\n    ".join(json.dumps([m["name"], m["label"]]) for m in data["measures"])
    return f"{BEGIN}\n  var MEASURES = [\n    {rows}];\n  {END}"


def replace_between(text, begin, end, body, what):
    m = re.search(re.escape(begin) + r".*?" + re.escape(end), text, re.S)
    if not m:
        sys.exit(f"{what} has no {begin!r} marker")
    return text[:m.start()] + body + text[m.end():]


def main(argv):
    sys.path.insert(0, str(ROOT / "tools"))
    from validate import checks_markdown
    jobs = [(ROOT / "viewer" / "orr-view.js", BEGIN, END, block()),
            (ROOT / "spec" / "orr.md", SPEC_BEGIN, SPEC_END, f"{SPEC_BEGIN}\n{checks_markdown()}\n{SPEC_END}")]
    stale = []
    for path, begin, end, body in jobs:
        old = path.read_text(encoding="utf-8")
        new = replace_between(old, begin, end, body, path.name)
        if new != old:
            stale.append(path.relative_to(ROOT))
            if "--check" not in argv:
                path.write_text(new, encoding="utf-8")
    if "--check" in argv:
        if stale:
            sys.exit("out of date: " + ", ".join(map(str, stale)) + " (run tools/sync.py)")
        print("viewer measure labels and spec checks table are current")
    else:
        print("updated: " + (", ".join(map(str, stale)) or "nothing"))


if __name__ == "__main__":
    main(sys.argv[1:])
