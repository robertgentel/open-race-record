"""Checks on result rows. Never change the published order or measurements."""

from __future__ import annotations

import itertools
import re
from datetime import date
from typing import Any

from .data import Doc, equal
from .schema import Report, period


def index(rows: list[Doc], path: str, out: Report, code: int = 1) -> dict[str, Doc]:
    result = {}
    for i, row in enumerate(rows):
        if "id" not in row:
            continue
        key = row["id"]
        if key in result:
            out.add(code, f"{path}[{i}].id", key)
        if re.search(r"\s", key):
            out.add(2, f"{path}[{i}].id", key)
        result[key] = row
    return result


def duplicate(values: list[Any]) -> bool:
    return len(set(values)) != len(values)


def people(doc: Doc, out: Report) -> dict[str, Doc]:
    participants = index(doc.get("participants", []), "$.participants", out)
    refs = set()
    for i, row in enumerate(doc.get("participants", [])):
        p = f"$.participants[{i}]"
        if not any(row.get(k) for k in ("name", "callsign", "ref", "unnamed")):
            out.add(13, p)
        if "ref" in row:
            if row["ref"] in refs:
                out.add(109, p + ".ref", row["ref"])
            refs.add(row["ref"])
        members = row.get("members", [])
        if row.get("type") == "team" and not members:
            out.add(20, p)
        if row["id"] in members or duplicate(members):
            out.add(110, p + ".members")
        for member in members:
            if member not in participants:
                out.add(3, p + ".members", member)
        if "birth_date" in row and "age" in row:
            when = row.get("age_date", doc.get("event", {}).get("date"))
            if when:
                try:
                    birth = date.fromisoformat(row["birth_date"])
                    bounds = [
                        d.year - birth.year - ((d.month, d.day) < (birth.month, birth.day))
                        for d in period(when)
                    ]
                    if not bounds[0] <= row["age"] <= bounds[1]:
                        out.add(111, p + ".age")
                except ValueError:
                    pass  # reported separately under 107
    return participants


def _diff(a: float, b: float) -> bool:
    return abs(a - b) > 0.0005


def timing(row: Doc, person: Doc, path: str, out: Report, coverage: str | None) -> None:
    laps = [x if isinstance(x, dict) else {"time": x} for x in row.get("laps", [])]
    times = [x["time"] for x in laps]
    nums = [x.get("lap", i + 1) for i, x in enumerate(laps)]
    count = row.get("lap_count")
    coverage = row.get("evidence", {}).get("laps", {}).get("coverage", coverage)
    complete = coverage in (None, "complete")
    valid = [x["time"] for x in laps if x.get("valid", True)]
    if (
        row.get("status") in {"dns", "dq"}
        and row.get("position") == 1
        or row.get("status") == "dns"
        and (laps or count or "total_time" in row)
    ):
        out.add(112, path)
    if count is not None and laps and complete and count != len(laps):
        out.add(30, path + ".lap_count")
    if (
        any(a >= b or (complete and b != a + 1) for a, b in itertools.pairwise(nums))
        or (laps and coverage in {"lost", "missing"})
        or (count and not laps and coverage == "complete")
        or (count is not None and nums and max(nums) > count and not complete)
    ):
        out.add(38, path + ".laps")
    if times and complete and "total_time" in row and not row.get("penalties"):
        total = row["total_time"]
        if _diff(sum(times), total) and _diff(sum(times) + row.get("holeshot", 0), total):
            out.add(114, path + ".total_time")
    for name, mark in row.get("marks", {}).items():
        if not isinstance(mark, (int, float)):
            continue
        where = f"{path}.marks.{name}"
        if name == "best_lap" and valid and (complete or mark > min(valid)) and _diff(mark, min(valid)):
            out.add(113, where)
        match = re.fullmatch(r"best_(\d+)_consecutive(_avg)?", name)
        if match and len(match[1]) < 10:
            n = int(match[1])
            if not 0 < n <= len(laps):
                continue
            windows = [
                sum(times[i : i + n])
                for i in range(len(laps) - n + 1)
                if nums[i + n - 1] - nums[i] == n - 1 and all(x.get("valid", True) for x in laps[i : i + n])
            ]
            if windows:
                best = min(windows) / (n if match[2] else 1)
                if (complete or mark > best) and _diff(best, mark):
                    out.add(31, where)
    last = count if count is not None else (len(times) if times and complete else None)
    prev = 0
    for i, s in enumerate(row.get("stints", [])):
        start, end = s.get("lap_from"), s.get("lap_to")
        p = f"{path}.stints[{i}]"
        if "member" in s and s["member"] not in person.get("members", []):
            out.add(21, p)
        if start is None or end is None:
            continue
        if end < start:
            out.add(22, p)
        if start <= prev:
            out.add(23, p)
        if start > prev + 1:
            out.add(24, p)
        if last is not None and end > last:
            out.add(25, p)
        if (
            complete
            and "time" in s
            and 1 <= start <= end <= len(times)
            and _diff(s["time"], sum(times[int(start) - 1 : int(end)]))
        ):
            out.add(26, p + ".time")
        prev = end
    if prev and last is not None and prev < last:
        out.add(24, path + ".stints")
    for i, stop in enumerate(row.get("pit_stops", [])):
        if last is not None and stop.get("lap", 0) > last:
            out.add(27, f"{path}.pit_stops[{i}]")


def order(
    rows: list[Doc],
    path: str,
    out: Report,
    code: int,
    people: dict[str, Doc],
    *,
    season: bool = False,
    scope: str = "participant",
    heats: set[str] | None = None,
    rounds: set[str] | None = None,
    coverage: str | None = None,
) -> None:
    seen = set()
    previous = 0
    best: dict[int, tuple[int, float]] = {}
    for i, r in enumerate(rows):
        p = f"{path}[{i}]"
        who = r.get("participant")
        if code == 86 and (
            ("participant" in r) != (scope == "participant") or ("org" in r) == (scope == "participant")
        ):
            out.add(86, p)
        if who is not None and who not in people and not (season and ":" in who):
            out.add(3, p + ".participant", who)
        key = (who, r.get("org"))
        if key in seen:
            out.add(code, p)
        seen.add(key)
        pos = r.get("position")
        if pos is not None:
            if pos < previous:
                out.add(36, p + ".position")
            previous = pos
        if (
            pos
            and "lap_count" in r
            and "total_time" in r
            and not (r.get("penalties") or r.get("status", "finished") != "finished")
        ):
            n = r["lap_count"]
            if n in best and best[n][0] < pos and best[n][1] > r["total_time"] + 0.0005:
                out.add(115, p)
            best[n] = (pos, r["total_time"])
        timing(r, people.get(who, {}), p, out, coverage)
        for field, allowed, ref_code, sum_code in (("by_heat", heats, 7, 32), ("by_round", rounds, 50, 51)):
            if allowed is None:
                continue
            points = r.get(field, {})
            drops = r.get("dropped", [])
            adj = r.get("adjustments", [])
            for ref in (set(points) | set(drops) | {x["round"] for x in adj if "round" in x}) - allowed:
                out.add(ref_code, p, ref)
            if field in r and "points" in r:
                total = sum(v for k, v in points.items() if k not in drops) + sum(x["points"] for x in adj)
                if abs(total - r["points"]) > 1e-9:
                    out.add(sum_code, p + ".points")


def ratings(
    doc: Doc,
    path: str,
    out: Report,
    people: dict[str, Doc],
    classes: set[str],
    rounds: set[str] | None = None,
    *,
    registry: bool = False,
    season: bool = False,
) -> None:
    index(doc.get("ratings", []), path + ".ratings", out, 119 if registry else 1)
    for i, t in enumerate(doc.get("ratings", [])):
        p = f"{path}.ratings[{i}]"

        def warn(code: int, key: str, p: str = p) -> None:
            out.add(119 if registry else code, p + "." + key)

        if rounds is not None and "after_round" in t and t["after_round"] not in rounds:
            warn(40, "after_round")
        if not registry and "class" in t and t["class"] not in classes:
            warn(41, "class")
        dims = {d["key"] for d in t.get("dimensions", [])}
        for d in t.get("dimensions", []):
            if "parent" in d and (d["parent"] == d["key"] or d["parent"] not in dims):
                warn(42, "dimensions")
        if dims and "primary" in t and t["primary"] not in dims:
            warn(43, "primary")
        for f in t.get("field", []):
            if dims and f.get("dimension") not in dims:
                warn(44, "field")
        seen = set()
        for j, r in enumerate(t["entries"]):
            key = f"entries[{j}]"
            who = r["participant"]
            if who not in people and not (season and ":" in who):
                warn(3, key)
            if who in seen:
                warn(47, key)
            seen.add(who)
            for name, v in r["values"].items():
                if dims and name not in dims:
                    warn(45, key)
                if isinstance(v, dict) and "of" in v and v.get("rank", 0) > v["of"]:
                    warn(46, key)


def replacements(tables: list[Doc], out: Report) -> set[str]:
    lookup = index(tables, "$.classifications", out)
    replaced = set()
    done = set()
    for i, t in enumerate(tables):
        p = f"$.classifications[{i}]"
        for prev in tables[:i]:
            if (
                prev.get("class")
                and t.get("class")
                and prev["class"] != t["class"]
                and all(t.get(k) == prev.get(k) for k in ("kind", "measure"))
                and t.get("scope", "participant") == prev.get("scope", "participant")
                and t["entries"]
                and equal(t["entries"], prev["entries"])
            ):
                out.add(89, p)
        if "supersedes" not in t:
            continue
        key = t["supersedes"]
        if key not in lookup:
            out.add(11, p, key)
            continue
        old = lookup[key]
        if (
            key in replaced
            or any(t.get(k) != old.get(k) for k in ("class", "division", "field", "kind"))
            or t.get("scope", "participant") != old.get("scope", "participant")
        ):
            out.add(15, p, key)
        if "course" in t and "course" in old and t["course"] != old["course"]:
            out.add(99, p)
        if old["published"] and not t["published"]:
            out.add(123, p)
        replaced.add(key)
        chain = set()
        current = t["id"]
        while current in lookup and current not in done:
            if current in chain:
                out.add(14, p, current)
                break
            chain.add(current)
            current = lookup[current].get("supersedes")
        done.update(chain)
    return replaced
