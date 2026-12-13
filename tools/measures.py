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
import re

# name pattern -> (value type, meaning). N is a whole number written in the name.
VOCABULARY = [
    (r"best_lap", "seconds", "fastest single valid lap"),
    (r"best_(?P<n>[0-9]+)_consecutive", "seconds", "fastest N consecutive valid laps within one run, summed"),
    (r"best_(?P<n>[0-9]+)_consecutive_avg", "seconds", "fastest N consecutive valid laps within one run, divided by N"),
    (r"best_(?P<n>[0-9]+)_laps", "seconds", "the N fastest laps, not necessarily consecutive, summed"),
    (r"best_(?P<n>[0-9]+)_laps_avg", "seconds", "the N fastest laps, not necessarily consecutive, divided by N"),
    (r"time_(?P<n>[0-9]+)_laps", "seconds", "start signal to the end of lap N in one run, holeshot included"),
    (r"total_time", "seconds", "the run's total time as published, laps not stated"),
    (r"avg_lap", "seconds", "average of all laps in the run"),
    (r"laps", "count", "laps completed"),
    (r"laps_then_time", "laps+time", "most laps, then the time taken to do them"),
    (r"first_to_laps", "position", "order across the line in a race to N laps"),
    (r"points", "number", "points"),
    (r"published_time", "seconds", "a time the source prints without saying what it measures"),
    (r"corrected_time", "seconds", "the time after a handicap (rating, seconds added)"),
    (r"elimination", "position", "order of elimination in an elimination race: last out first"),
]
_COMPILED = [(re.compile("^" + p + "$"), v, m) for p, v, m in VOCABULARY]
MEASURE_RE = re.compile("^(" + "|".join(p.replace("(?P<n>", "(") for p, _, _ in VOCABULARY) + ")$")
TIME_MEASURE_RE = re.compile(
    r"^(best_lap|best_[0-9]+_consecutive(_avg)?|best_[0-9]+_laps(_avg)?|time_[0-9]+_laps|total_time|avg_lap"
    r"|published_time|corrected_time)$")

# Spellings seen in older files whose meaning is certain -> the ORR name.
ALIASES = {
    "best-lap": "best_lap", "fastest_lap": "best_lap", "best_single_lap": "best_lap",
    "best-3-consecutive": "best_3_consecutive", "best-2-consecutive": "best_2_consecutive",
    "fastest_3_consecutive": "best_3_consecutive", "fastest_2_consecutive": "best_2_consecutive",
    "best_3_consecutive_laps": "best_3_consecutive", "best_2_consecutive_laps": "best_2_consecutive",
    "avg-3-best-laps": "best_3_laps_avg", "avg_3_best_laps": "best_3_laps_avg", "average_best_3_laps": "best_3_laps_avg",
    "average_of_best_3_laps": "best_3_laps_avg", "average_of_3_best_laps": "best_3_laps_avg",
    "sum_best_3_laps": "best_3_laps",
    "3-lap run time": "time_3_laps", "best_3_lap_run": "time_3_laps", "best_3_laps_run": "time_3_laps",
    "best_3_lap_race_time": "time_3_laps",
    "race_time": "total_time", "run_time": "total_time",
    "laps-then-time": "laps_then_time", "first-to-laps": "first_to_laps",
    "avg-lap": "avg_lap", "average_lap": "avg_lap", "average-lap": "avg_lap",
    "lap_count": "laps", "published-time": "published_time",
}
# Keys that only say "the published result": they take the session's measure when that is a time measure, else
# published_time. Never a writer's choice: use the real measure or published_time.
GENERIC = {"result", "result_time", "qualification_result", "qualifying_result", "time", "qualification_stage_result",
           "minimum_time"}

ALL_EXAMPLES = ["best_lap", "best_3_consecutive", "best_2_consecutive", "best_3_consecutive_avg", "best_3_laps",
                "best_3_laps_avg", "time_3_laps", "total_time", "avg_lap", "laps", "laps_then_time",
                "first_to_laps", "points", "published_time", "corrected_time", "elimination"]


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
    m = re.fullmatch(r"(?:best|fastest)_(\d+)_consecutive(?:_laps)?", under)
    if m:
        return f"best_{m.group(1)}_consecutive"
    m = re.fullmatch(r"(?:avg|average)_(?:of_)?(?:best_)?(\d+)_(?:best_)?laps", under)
    if m:
        return f"best_{m.group(1)}_laps_avg"
    m = re.fullmatch(r"(?:best_)?(\d+)_lap_(?:race_|run_)?time", under)
    if m:
        return f"time_{m.group(1)}_laps"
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
