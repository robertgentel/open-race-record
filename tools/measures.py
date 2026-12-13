"""ORR measure vocabulary: the one list of measure names (spec/orr.md, "Measures").

Every writer and the validator use this module, so a measure has exactly one spelling everywhere.
A writer calls `canonical(name)`: it returns the ORR name, maps a known alias, or raises with a suggestion. New
measures are added here (and to the spec) once, never invented in a script.

    >>> canonical("avg_3_best_laps")
    'best_3_laps_avg'
    >>> describe("best_3_consecutive")
    {'name': 'best_3_consecutive', 'value': 'seconds', 'laps': 3, 'consecutive': True, 'aggregate': 'sum'}
"""
import difflib
import json
import re
from pathlib import Path

# The list itself lives in schema/measures.json, so every language reads the same names. This module only loads it.
_DATA = json.loads((Path(__file__).resolve().parent.parent / "schema" / "measures.json").read_text(encoding="utf-8"))


def _rx(name):
    return re.escape(name).replace(re.escape("{n}"), "(?P<n>[0-9]+)")


# name pattern -> (value type, meaning). N is a whole number written in the name.
VOCABULARY = [(_rx(m["name"]), m["value"], m["means"]) for m in _DATA["measures"]]
_COMPILED = [(re.compile("^" + p + "$"), v, m) for p, v, m in VOCABULARY]
MEASURE_RE = re.compile("^(" + "|".join(p.replace("(?P<n>", "(") for p, _, _ in VOCABULARY) + ")$")
TIME_MEASURE_RE = re.compile(
    "^(" + "|".join(_rx(m["name"]).replace("(?P<n>", "(") for m in _DATA["measures"] if m["time"]) + ")$")
LABELS = [(re.compile("^" + _rx(m["name"]) + "$"), m["label"]) for m in _DATA["measures"]]

# Spellings seen in older files whose meaning is certain -> the ORR name.
ALIASES = dict(_DATA["aliases"])
_ALIAS_PATTERNS = [(re.compile(a["match"]), a["to"]) for a in _DATA["alias_patterns"]]
# Keys that only say "the published result": they take the session's measure when that is a time measure, else
# published_time. Never a writer's choice: use the real measure or published_time.
GENERIC = set(_DATA["generic"])

ALL_EXAMPLES = list(_DATA["examples"])


def label(name):
    """The words a page shows for a measure ("best 3 consecutive laps"), or None."""
    for rx, text in LABELS:
        m = rx.match(name or "")
        if m:
            return text.replace("{n}", m.groupdict().get("n") or "")
    return None


def is_measure(name):
    return isinstance(name, str) and bool(MEASURE_RE.match(name))


def alias(name):
    """The ORR name for a known alias, or None. Hyphens and spaces count as underscores."""
    if is_measure(name):
        return name
    if name in ALIASES:
        return ALIASES[name]
    under = re.sub(r"[-\s]+", "_", str(name).strip().lower())
    if is_measure(under):
        return under
    if under in ALIASES:
        return ALIASES[under]
    for rx, to in _ALIAS_PATTERNS:
        m = rx.fullmatch(under)
        if m:
            return to.replace("{1}", m.group(1))
    return None


def suggest(name):
    under = re.sub(r"[-\s]+", "_", str(name).strip().lower())
    return difflib.get_close_matches(under, ALL_EXAMPLES + list(ALIASES), n=3, cutoff=0.5)


def canonical(name):
    """The ORR measure name for `name`; raises ValueError for an unknown one (with suggestions)."""
    a = alias(name)
    if a:
        return a
    hint = ", ".join(alias(s) or s for s in suggest(name)) or "published_time (and say what it was in as_published)"
    raise ValueError(f"unknown ORR measure {name!r}; use one of the vocabulary names, e.g. {hint}")


def describe(name):
    """Structured meaning of a measure name: value type, number of laps, consecutive or not, sum or average."""
    for rx, value, _ in _COMPILED:
        m = rx.match(name)
        if m:
            n = m.groupdict().get("n")
            d = {"name": name, "value": value}
            if n:
                d["laps"] = int(n)
            if "consecutive" in name:
                d["consecutive"] = True
            if name.startswith("best_") and name != "best_lap":
                d["aggregate"] = "avg" if name.endswith("_avg") else "sum"
            return d
    raise ValueError(f"not an ORR measure: {name!r}")
