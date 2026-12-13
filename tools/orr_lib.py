"""Write Open Race Record files the one way: checked, then saved.

    import sys; sys.path.insert(0, "tools")
    from orr_lib import write, measure
    doc["sessions"][0]["format"]["measure"] = measure("avg 3 best laps")   # -> "best_3_laps_avg", or raises
    write("races/EVENT.orr.json", doc)               # raises if the file would not validate

`write` validates the document with the schema and the built-in checks, and saves it (indent 1, UTF-8, trailing newline) only when it passes. A writer never picks
its own measure names or participant keys: `measure()` maps known aliases and refuses unknown ones.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from measures import canonical as measure, describe  # noqa: E402,F401
import validate as _v  # noqa: E402

ORR_VERSION = "0.4"
_VALIDATORS = None


class ORRError(ValueError):
    pass


def check(doc, kind=None):
    """(errors, warnings) for a document, as validate.py reports them."""
    global _VALIDATORS
    if _VALIDATORS is None:
        _VALIDATORS = _v.load_validators()[0]
    kind = kind or ("season" if doc.get("kind") == "season" else "race")
    return _v.validate_doc(doc, kind, _VALIDATORS)


def write(path, doc, kind=None):
    """Validate and save. Returns the warnings; raises ORRError (and writes nothing) on errors."""
    errors, warnings = check(doc, kind)
    if errors:
        lines = "\n  ".join(f"{label}: {detail}" for label, detail in errors[:20])
        raise ORRError(f"{path}: {len(errors)} ORR error(s), not written:\n  {lines}")
    with open(path, "w", encoding="utf-8") as f:
        f.write(json.dumps(doc, ensure_ascii=False, indent=1) + "\n")
    return warnings
