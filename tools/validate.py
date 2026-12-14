#!/usr/bin/env python3
"""Validate Open Race Record files (spec/orr.md).

    python3 tools/validate.py FILE...                 # each file: PASS or FAIL with its errors
    python3 tools/validate.py --summary FILE...       # plus the most common problems across files

Two layers:
  1. JSON Schema (schema/race.schema.json, schema/season.schema.json): shape, names, types, required keys.
     Needs the `jsonschema` package (pip install jsonschema). Without it, this layer is skipped with a message.
  2. Built-in checks (standard library only): IDs unique, every reference points at something that exists,
     `class` given when a file has several classes. These are errors too.
Warnings (never fail a file): numbers that don't add up (lap_count vs laps, a best_N_consecutive mark vs its laps,
points vs by_heat), positions that go backwards in a classification, a racer listed twice in one order.

Exit code 0 when every file passes, 1 otherwise.
"""
import argparse
import json
import os
import re
import sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
SCHEMA_DIR = os.path.join(HERE, "..", "schema")
MAX_SHOWN = 12


# ---------------------------------------------------------------------------------------------- schema layer

# Checks beyond the schema, each with a stable code (spec/orr.md, "Checks beyond the schema"). Another validator
# can match these one by one. (code, error or warning, the labels it covers, what it checks)
CHECKS = [
    ("ORR-001", "error", r"duplicate .*id.*", "ids are unique: participants, classes, courses, sessions, classifications, ratings; heat ids within a session"),
    ("ORR-002", "warning", r"id with a space", "ids have no spaces"),
    ("ORR-003", "error", r"unknown participant.*", "every racer named anywhere is in participants (or, in a season, is a participant or a ref)"),
    ("ORR-004", "error", r"unknown class", "every class named is in classes"),
    ("ORR-005", "error", r"class missing .*", "when a file has several classes, every session says which"),
    ("ORR-006", "error", r"unknown session|bracket names an unknown session|seeding from an unknown session|cut to an unknown session|advance to an unknown session",
     "every session named (in a progression, bracket, seeding, cut or advance) is in the file"),
    ("ORR-007", "error", r"unknown heat|by_heat names an unknown heat|dropped names a heat not in by_heat", "every heat named is in its session"),
    ("ORR-008", "error", r"unknown course", "every course named is in courses"),
    ("ORR-009", "error", r"unknown bracket", "every bracket named is in brackets"),
    ("ORR-010", "error", r"unknown organization", "every organization named is in organizations"),
    ("ORR-011", "error", r"supersedes an unknown classification", "a classification supersedes one that is in the file"),
    ("ORR-012", "error", r"protest names a heat without its session", "a protest that names a heat also names its session"),
    ("ORR-013", "warning", r"participant without name or callsign", "a participant has a name or callsign when known"),
    ("ORR-020", "warning", r"team without members", "a team entry lists its members"),
    ("ORR-021", "error", r"stint member is not in the team", "each stint's racer is a member of the team"),
    ("ORR-022", "error", r"stint ends before it starts", "a stint does not end before it starts"),
    ("ORR-023", "error", r"stints overlap or are out of order", "stints do not overlap and are in lap order"),
    ("ORR-024", "warning", r"gap between stints", "stints leave no laps uncovered"),
    ("ORR-025", "error", r"stint past the last lap", "no stint runs past the entry's last lap"),
    ("ORR-026", "warning", r"stint time does not match its laps", "a stint's time matches its laps"),
    ("ORR-027", "error", r"pit stop after the last lap", "no pit stop comes after the entry's last lap"),
    ("ORR-030", "warning", r"lap_count differs from number of laps", "lap_count matches the laps listed"),
    ("ORR-031", "warning", r".* does not match the laps", "a best_N_consecutive mark matches the laps listed"),
    ("ORR-032", "warning", r"points differ from by_heat", "points add up from by_heat, less dropped heats"),
    ("ORR-033", "warning", r"racer twice in one heat", "a racer appears once in a heat"),
    ("ORR-034", "warning", r"racer twice in one standings table", "a racer appears once in a standings table"),
    ("ORR-035", "warning", r"racer twice in one classification", "a racer appears once in a classification"),
    ("ORR-036", "warning", r"positions go backwards.*", "positions in an order never go backwards"),
    ("ORR-037", "warning", r"position written as a decimal", "positions are whole numbers"),
    ("ORR-040", "error", r"rating names an unknown round", "a season rating's after_round is a round of the season"),
    ("ORR-041", "error", r"rating names an unknown class", "a rating's class is in classes"),
    ("ORR-042", "error", r"rating dimension's parent is not a dimension", "a dimension's parent is another dimension of the same rating"),
    ("ORR-043", "error", r"rating primary is not a dimension", "a rating's primary is one of its dimensions"),
    ("ORR-044", "error", r"rating field names an unknown dimension", "strength-of-field figures name a dimension of the rating"),
    ("ORR-045", "error", r"rating value for an unknown dimension", "each value is for a dimension the rating declares"),
    ("ORR-046", "error", r"rating rank is larger than its pool", "a rank is not larger than the pool it is out of"),
    ("ORR-047", "warning", r"racer twice in one rating", "a racer appears once in a rating table"),
    ("ORR-050", "error", r"after_round names an unknown round|by_round/dropped names an unknown round",
     "every round named in standings is a round of the season"),
    ("ORR-051", "warning", r"points differ from by_round minus dropped", "season points add up from by_round, less dropped rounds"),
    ("ORR-052", "error", r"invalid drop fraction", "a fractional drop is less than one"),
    ("ORR-053", "error", r"invalid result selection", "round selections cover each listed class once and do not reuse a result"),
    ("ORR-060", "error", r"racer entered twice", "a racer has one entry in an entries file"),
    ("ORR-061", "error", r"entry names a racer who is not in the race file", "with its race file: each entry is one of the race's participants"),
    ("ORR-062", "warning", r"paid_at on an entry that is not paid", "paid_at only on a paid entry"),
    ("ORR-070", "warning", r"extension .* used but not declared in extensions", "an x- key a file declares extensions for is declared"),
    ("ORR-071", "error", r"extension .* does not match its schema", "an x- value matches the schema its declaration gives"),
]
_CHECK_RX = [(code, re.compile(rx)) for code, _, rx, _ in CHECKS]


def check_code(label):
    """The ORR-NNN code of a check's label, or "" for a schema error."""
    for code, rx in _CHECK_RX:
        if rx.fullmatch(label):
            return code
    return ""


def checks_markdown():
    rows = ["| Code | Kind | Check |", "|---|---|---|"]
    rows += [f"| {code} | {sev} | {text} |" for code, sev, _, text in CHECKS]
    return "\n".join(rows)


def load_validators():
    """Return {kind: validator} or a message saying why schema validation is off."""
    try:
        import jsonschema  # noqa: F401
        from jsonschema import Draft202012Validator
    except ImportError:
        return None, ("jsonschema is not installed: schema checks skipped, built-in checks only. "
                      "Install it with: pip install jsonschema")
    schemas = {}
    for kind in ("race", "season", "entries", "interpretation"):
        with open(os.path.join(SCHEMA_DIR, f"{kind}.schema.json"), encoding="utf-8") as f:
            schemas[kind] = json.load(f)
    try:
        from referencing import Registry, Resource
        registry = Registry().with_resources(
            [(s["$id"], Resource.from_contents(s)) for s in schemas.values()])
        validators = {k: Draft202012Validator(s, registry=registry) for k, s in schemas.items()}
    except ImportError:  # jsonschema < 4.18
        from jsonschema import RefResolver
        store = {s["$id"]: s for s in schemas.values()}
        validators = {k: Draft202012Validator(s, resolver=RefResolver.from_schema(s, store=store))
                      for k, s in schemas.items()}
    return validators, None


def path_str(path):
    out = "$"
    for p in path:
        out += f"[{p}]" if isinstance(p, int) else f".{p}"
    return out


def general_path(path):
    return re.sub(r"\[\d+\]", "[]", path_str(path))


def best_error(err):
    """For oneOf/anyOf failures, show the most specific sub-error."""
    if err.context:
        deepest = max(err.context, key=lambda e: len(e.absolute_path))
        if len(deepest.absolute_path) > len(err.absolute_path):
            return best_error(deepest)
    return err


def schema_errors(validator, doc):
    out = []
    for err in validator.iter_errors(doc):
        e = best_error(err)
        msg = e.message
        if len(msg) > 160:
            msg = msg[:157] + "..."
        # A short, stable label for the summary.
        if e.validator in ("additionalProperties", "unevaluatedProperties"):
            m = [k for k in re.findall(r"'([^']+)'", e.message) if k != "^x-"]
            label = f"unknown key {', '.join(m[:3])} at {general_path(e.absolute_path)}"
            if "registration" in m:
                msg = "registration goes in a separate entries file, never in the race file (see Entering and registration)"
        elif list(e.absolute_path)[:1] == ["extensions"] and "propertyNames" in e.absolute_schema_path:
            label = "extension name must start with x- at extensions"
        elif "propertyNames" in err.absolute_schema_path or "propertyNames" in e.absolute_schema_path:
            label = f"unknown measure name {e.instance!r} at {general_path(e.absolute_path)}"
            msg = f"{e.instance!r} is not a measure name (see Measures)"
            try:
                from measures import alias, suggest
                fix = alias(e.instance) or ", ".join(suggest(e.instance))
                if fix:
                    msg += f"; use {fix} (measures.canonical)"
            except Exception:
                pass
        elif e.validator == "enum":
            label = f"value {e.instance!r} not allowed at {general_path(e.absolute_path)}"
        elif e.validator == "required":
            label = f"{e.message} at {general_path(e.absolute_path)}"
        else:
            label = f"{e.validator} at {general_path(e.absolute_path)}"
        out.append((label, f"{path_str(e.absolute_path)}: {msg}"))
    return out


# ---------------------------------------------------------------------------------------------- built-in layer

def is_ref(key):
    return isinstance(key, str) and ":" in key


def rating_checks(ratings, check_participant, classes, rounds, err, warn):
    """Ratings blocks, the same in race, season and racers files."""
    for i, rt in enumerate(ratings or []):
        if not isinstance(rt, dict):
            continue
        where = f"rating {rt.get('id', rt.get('system', i))}"
        if rounds is not None and rt.get("after_round") is not None and rt["after_round"] not in rounds:
            err("rating names an unknown round", f"{where}: {rt['after_round']!r}")
        dims = {d.get("key") for d in rt.get("dimensions", []) or [] if isinstance(d, dict)}
        if rt.get("class") is not None and rt["class"] not in classes:
            err("rating names an unknown class", f"{where}: {rt['class']!r}")
        for d in rt.get("dimensions", []) or []:
            if isinstance(d, dict) and d.get("parent") is not None and d["parent"] not in dims:
                err("rating dimension's parent is not a dimension", f"{where}: {d.get('key')} -> {d['parent']!r}")
        if dims and rt.get("primary") is not None and rt["primary"] not in dims:
            err("rating primary is not a dimension", f"{where}: {rt['primary']!r}")
        for f in rt.get("field", []) or []:
            if isinstance(f, dict) and dims and f.get("dimension") is not None and f["dimension"] not in dims:
                err("rating field names an unknown dimension", f"{where}: {f['dimension']!r}")
        seen = set()
        for e in rt.get("entries", []) or []:
            if not isinstance(e, dict):
                continue
            pid = e.get("participant")
            check_participant(pid, where)
            if pid in seen:
                warn("racer twice in one rating", f"{where}: {pid}")
            seen.add(pid)
            for k, v in (e.get("values") or {}).items():
                if dims and k not in dims:
                    err("rating value for an unknown dimension", f"{where}: {pid} {k!r}")
                if isinstance(v, dict) and isinstance(v.get("rank"), int) and isinstance(v.get("of"), int) and v["rank"] > v["of"]:
                    err("rating rank is larger than its pool", f"{where}: {pid} {k} rank {v['rank']} of {v['of']}")


def race_checks(doc):
    errors, warnings = [], []

    def err(label, detail):
        errors.append((label, detail))

    def warn(label, detail):
        warnings.append((label, detail))

    def unique(items, what):
        seen = set()
        for i, x in enumerate(items):
            if not isinstance(x, dict) or "id" not in x:
                continue
            if isinstance(x["id"], str) and re.search(r"\s", x["id"]):
                warn("id with a space", f"{what} id {x['id']!r}")
            if x["id"] in seen:
                err(f"duplicate {what} id", f"{what} id {x['id']!r} used twice")
            seen.add(x["id"])
        return seen

    participants = unique(doc.get("participants", []), "participant")
    classes = unique(doc.get("classes", []), "class")
    courses = unique(doc.get("courses", []), "course")
    brackets = unique(doc.get("brackets", []), "bracket")
    sessions = {}
    for s in doc.get("sessions", []):
        if isinstance(s, dict) and "id" in s:
            if s["id"] in sessions:
                err("duplicate session id", f"session id {s['id']!r} used twice")
            sessions[s["id"]] = s
    classifications = unique(doc.get("classifications", []), "classification")
    orgs = unique(doc.get("organizations", []), "organization")
    several_classes = len(classes) > 1

    def check_org(oid, where):
        if oid not in orgs:
            err("unknown organization", f"{where}: organization {oid!r} is not in organizations")

    def check_equipment(eq, where):
        if isinstance(eq, dict):
            for part, v in eq.items():
                if isinstance(v, dict) and "org" in v:
                    check_org(v["org"], f"{where} equipment.{part}")

    for o in doc.get("organizations", []) or []:
        if isinstance(o, dict) and "parent" in o:
            check_org(o["parent"], f"organization {o.get('id')} parent")
    for p in doc.get("participants", []) or []:
        if not isinstance(p, dict):
            continue
        for role, v in (p.get("orgs") or {}).items():
            for oid in (v if isinstance(v, list) else [v]):
                check_org(oid, f"participant {p.get('id')} orgs.{role}")
        check_equipment(p.get("equipment"), f"participant {p.get('id')}")
    for c in doc.get("classifications", []) or []:
        if isinstance(c, dict) and c.get("supersedes") is not None and c["supersedes"] not in classifications:
            err("supersedes an unknown classification", f"classification {c.get('id')}: {c['supersedes']!r}")

    members_of = {}
    for p in doc.get("participants", []):
        for m in p.get("members", []) or []:
            if m not in participants:
                err("unknown participant in members", f"team {p.get('id')} member {m!r}")
        if p.get("members"):
            members_of[p.get("id")] = set(p["members"])
        if p.get("type") == "team" and not p.get("members"):
            warn("team without members", f"participant {p.get('id')}")

    def check_participant(pid, where):
        if pid not in participants:
            err("unknown participant", f"{where}: participant {pid!r} is not in participants")

    def check_class(obj, where):
        c = obj.get("class")
        if c is not None and classes and c not in classes:
            err("unknown class", f"{where}: class {c!r}")
        if c is None and several_classes:
            err("class missing (file has several classes)", where)

    def check_entry(e, where, heat_ids=None):
        if not isinstance(e, dict):
            return
        if "participant" in e or "org" not in e:
            check_participant(e.get("participant"), where)
        if "org" in e:
            check_org(e["org"], where)
        for m in e.get("members", []) or []:
            check_participant(m, where + " members")
        if "class" in e and classes and e["class"] not in classes:
            err("unknown class", f"{where}: entry class {e['class']!r}")
        check_equipment(e.get("equipment"), where)
        laps = e.get("laps")
        times = None
        if isinstance(laps, list):
            times = [x if isinstance(x, (int, float)) else (x.get("time") if isinstance(x, dict) else None)
                     for x in laps]
            valid = [not (isinstance(x, dict) and x.get("valid") is False) for x in laps]
            if isinstance(e.get("lap_count"), int) and e["lap_count"] != len(laps) and all(valid):
                warn("lap_count differs from number of laps",
                     f"{where} {e.get('participant')}: lap_count {e['lap_count']} vs {len(laps)} laps")
        marks = e.get("marks") if isinstance(e.get("marks"), dict) else {}
        for k, v in marks.items():
            m = re.fullmatch(r"best_(\d+)_consecutive", k)
            if m and times and isinstance(v, (int, float)) and None not in times:
                n = int(m.group(1))
                sums = [sum(times[i:i + n]) for i in range(len(times) - n + 1)] if len(times) >= n else []
                if sums and abs(min(sums) - v) > 0.0015 and all(abs(s - v) > 0.0015 for s in sums):
                    warn(f"{k} does not match the laps",
                         f"{where} {e.get('participant')}: {k} {v} vs best from laps {round(min(sums), 3)}")
        if isinstance(e.get("by_heat"), dict):
            if heat_ids is not None:
                for h in e["by_heat"]:
                    if h not in heat_ids:
                        err("by_heat names an unknown heat", f"{where} {e.get('participant')}: {h!r}")
            if isinstance(e.get("points"), (int, float)):
                dropped = set(e.get("dropped") or [])
                total = sum(v for h, v in e["by_heat"].items() if h not in dropped)
                if abs(total - e["points"]) > 1e-6:
                    warn("points differ from by_heat",
                         f"{where} {e.get('participant')}: points {e['points']} vs by_heat {total}")
        n_laps = e.get("lap_count") if isinstance(e.get("lap_count"), int) else (len(laps) if isinstance(laps, list) else None)
        team = members_of.get(e.get("participant"))
        last_to = 0
        for i, st in enumerate(e.get("stints") or []):
            if not isinstance(st, dict):
                continue
            sw = f"{where} {e.get('participant')} stint {i + 1}"
            if "member" in st:
                check_participant(st["member"], sw)
                if team is not None and st["member"] not in team:
                    err("stint member is not in the team", f"{sw}: {st['member']!r}")
            check_equipment(st.get("equipment"), sw)
            a, b = st.get("lap_from"), st.get("lap_to")
            if isinstance(a, int) and isinstance(b, int):
                if b < a:
                    err("stint ends before it starts", f"{sw}: laps {a} to {b}")
                if a <= last_to:
                    err("stints overlap or are out of order", f"{sw}: starts at lap {a} after a stint ending at {last_to}")
                elif a != last_to + 1:
                    warn("gap between stints", f"{sw}: starts at lap {a} after a stint ending at {last_to}")
                if n_laps is not None and b > n_laps:
                    err("stint past the last lap", f"{sw}: lap {b} of {n_laps}")
                last_to = b
                if times and None not in times[a - 1:b] and isinstance(st.get("time"), (int, float)) and b <= len(times):
                    if abs(sum(times[a - 1:b]) - st["time"]) > 0.0015:
                        warn("stint time does not match its laps",
                             f"{sw}: {st['time']} vs {round(sum(times[a - 1:b]), 3)}")
        for ps in e.get("pit_stops") or []:
            if isinstance(ps, dict) and n_laps is not None and isinstance(ps.get("lap"), int) and ps["lap"] > n_laps:
                err("pit stop after the last lap", f"{where} {e.get('participant')}: lap {ps['lap']} of {n_laps}")
        for d in e.get("dropped") or []:
            if isinstance(e.get("by_heat"), dict) and d not in e["by_heat"]:
                err("dropped names a heat not in by_heat", f"{where} {e.get('participant')}: {d!r}")

    def check_point(pt, where):
        if not isinstance(pt, dict):
            return
        s = pt.get("session")
        if s not in sessions:
            err("unknown session", f"{where}: session {s!r}")
            return
        h = pt.get("heat")
        if h is not None and h not in {x.get("id") for x in sessions[s].get("heats", []) or []}:
            err("unknown heat", f"{where}: heat {h!r} in session {s!r}")

    for b in doc.get("brackets", []) or []:
        check_class(b, f"bracket {b.get('id')}") if b.get("class") else None
        for sid in b.get("sessions", []) or []:
            if sid not in sessions:
                err("bracket names an unknown session", f"bracket {b.get('id')}: {sid!r}")
        frm = (b.get("seeding") or {}).get("from")
        if isinstance(frm, str) and frm not in sessions:
            err("seeding from an unknown session", f"bracket {b.get('id')}: {frm!r}")

    for sid, s in sessions.items():
        where = f"session {sid}"
        check_class(s, where)
        if s.get("course") is not None and s["course"] not in courses:
            err("unknown course", f"{where}: course {s['course']!r}")
        if s.get("bracket") is not None and s["bracket"] not in brackets:
            err("unknown bracket", f"{where}: bracket {s['bracket']!r}")
        rules = s.get("rules") if isinstance(s.get("rules"), dict) else {}
        frm = (rules.get("seeding") or {}).get("from") if isinstance(rules.get("seeding"), dict) else None
        if isinstance(frm, str) and frm not in sessions:
            err("seeding from an unknown session", f"{where}: {frm!r}")
        cut = (s.get("format") or {}).get("cut") if isinstance(s.get("format"), dict) else None
        if isinstance(cut, dict) and isinstance(cut.get("to"), str) and cut["to"] not in sessions:
            err("cut to an unknown session", f"{where}: {cut['to']!r}")
        for a in rules.get("advance", []) or []:
            if isinstance(a, dict) and isinstance(a.get("to"), str) and a["to"] not in sessions:
                err("advance to an unknown session", f"{where}: {a['to']!r}")
        heat_ids = set()
        for h in s.get("heats", []) or []:
            if not isinstance(h, dict):
                continue
            if isinstance(h.get("id"), str) and re.search(r"\s", h["id"]):
                warn("id with a space", f"{where}: heat {h['id']!r}")
            if h.get("id") in heat_ids:
                err("duplicate heat id in a session", f"{where}: heat {h.get('id')!r}")
            heat_ids.add(h.get("id"))
            if h.get("bracket") is not None and h["bracket"] not in brackets:
                err("unknown bracket", f"{where} heat {h.get('id')}: bracket {h['bracket']!r}")
            seen = set()
            for e in h.get("entries", []) or []:
                check_entry(e, f"{where} heat {h.get('id')}")
                pid = e.get("participant") if isinstance(e, dict) else None
                if pid in seen:
                    warn("racer twice in one heat", f"{where} heat {h.get('id')}: {pid}")
                seen.add(pid)
        seen = set()
        for e in s.get("standings", []) or []:
            check_entry(e, f"{where} standings", heat_ids)
            pid = e.get("participant") if isinstance(e, dict) else None
            if pid in seen:
                warn("racer twice in one standings table", f"{where}: {pid}")
            seen.add(pid)

    for i, pr in enumerate(doc.get("progressions", []) or []):
        where = f"progression {i}"
        check_participant(pr.get("participant"), where)
        if "from" in pr:
            check_point(pr["from"], where + " from")
        if "to" in pr:
            check_point(pr["to"], where + " to")

    for c in doc.get("classifications", []) or []:
        where = f"classification {c.get('id')}"
        check_class(c, where)
        if c.get("course") is not None and c["course"] not in courses:
            err("unknown course", f"{where}: course {c['course']!r}")
        if c.get("session") is not None and c["session"] not in sessions:
            err("unknown session", f"{where}: session {c['session']!r}")
        last, seen = 0, set()
        for e in c.get("entries", []) or []:
            check_entry(e, where)
            if not isinstance(e, dict):
                continue
            pid = e.get("participant", e.get("org"))
            if pid in seen:
                warn("racer twice in one classification", f"{where}: {pid}")
            seen.add(pid)
            pos = e.get("position")
            if isinstance(pos, (int, float)):
                if pos < last:
                    warn("positions go backwards in a classification", f"{where}: {pid} at {pos} after {last}")
                last = pos
                if isinstance(pos, float):
                    warn("position written as a decimal", f"{where}: {pid} {pos}")
    for i, pr in enumerate(doc.get("protests", []) or []):
        where = f"protest {pr.get('id', i)}"
        for k in ("by", "against"):
            if k in pr:
                check_participant(pr[k], where)
        if "session" in pr:
            check_point({"session": pr["session"], **({"heat": pr["heat"]} if "heat" in pr else {})}, where)
        elif "heat" in pr:
            err("protest names a heat without its session", where)

    def check_videos(obj, where):
        for v in obj.get("videos", []) or []:
            if isinstance(v, dict) and "participant" in v:
                check_participant(v["participant"], where + " video")

    check_videos(doc.get("event", {}) or {}, "event")
    for sid, s in sessions.items():
        check_videos(s, f"session {sid}")
        for h in s.get("heats", []) or []:
            if isinstance(h, dict):
                check_videos(h, f"session {sid} heat {h.get('id')}")
    unique(doc.get("ratings", []) or [], "rating")
    rating_checks(doc.get("ratings", []), check_participant, classes, None, err, warn)
    for c in doc.get("courses", []) or []:
        rec = c.get("record") if isinstance(c, dict) else None
        if isinstance(rec, dict) and "participant" in rec:
            check_participant(rec["participant"], f"course {c.get('id')} record")
    return errors, warnings


def season_checks(doc):
    errors, warnings = [], []
    rounds = {r.get("id") for r in doc.get("rounds", []) if isinstance(r, dict)}
    classes = {c.get("id") for c in doc.get("classes", []) or [] if isinstance(c, dict)}
    people = {p.get("id") for p in doc.get("participants", []) or [] if isinstance(p, dict)}
    orgs = {o.get("id") for o in doc.get("organizations", []) or [] if isinstance(o, dict)}

    def entity(e, where):
        if "org" in e and "participant" not in e:
            if e["org"] not in orgs:
                errors.append(("unknown organization", f"{where}: {e['org']!r}"))
        else:
            who(e.get("participant"), where)
        for m in e.get("members", []) or []:
            who(m, where + " members")
    if len(rounds) != len(doc.get("rounds", [])):
        errors.append(("duplicate round id", "two rounds share an id"))

    def who(pid, where):
        if not is_ref(pid) and pid not in people:
            errors.append(("unknown participant", f"{where}: {pid!r} is neither a participant id nor a ref"))

    rating_checks(doc.get("ratings", []), lambda pid, where: who(pid, where), classes, rounds,
                  lambda l, d: errors.append((l, d)), lambda l, d: warnings.append((l, d)))
    scoring = doc.get("scoring")
    counting = scoring.get("counting") if isinstance(scoring, dict) else None
    fraction = counting.get("x-ore-drop-fraction") if isinstance(counting, dict) else None
    if isinstance(fraction, dict):
        n, d = fraction.get("numerator"), fraction.get("denominator")
        if isinstance(n, (int, float)) and isinstance(d, (int, float)) and n >= d:
            errors.append(("invalid drop fraction", "numerator must be less than denominator"))
    sources = set()
    for r in doc.get("rounds", []):
        selections = r.get("x-ore-results")
        if isinstance(selections, list):
            targets = set()
            expected = r.get("classes") or []
            for item in selections:
                if not isinstance(item, dict) or not isinstance(item.get("class"), str):
                    continue
                key = item["class"]
                if key in targets or (classes and key not in classes) or (expected and key not in expected):
                    errors.append(("invalid result selection", f"round {r.get('id')}: invalid or repeated class {key}"))
                targets.add(key)
                if not r.get("event") or r.get("status") in ("planned", "cancelled", "moved"):
                    continue
                source = (r["event"], item.get("session"), item.get("classification"))
                if not all(x is None or isinstance(x, str) for x in source):
                    continue
                if source in sources:
                    errors.append(("invalid result selection", f"round {r.get('id')}: repeated source"))
                sources.add(source)
            if any(key not in targets for key in expected):
                errors.append(("invalid result selection", f"round {r.get('id')}: missing class"))
        for c in r.get("classes", []) or []:
            if classes and c not in classes:
                errors.append(("unknown class", f"round {r.get('id')}: {c!r}"))
    for st in doc.get("standings", []) or []:
        where = f"standings {st.get('class')}/{st.get('after_round')}"
        if st.get("class") is not None and classes and st["class"] not in classes:
            errors.append(("unknown class", where))
        if st.get("after_round") is not None and st["after_round"] not in rounds:
            errors.append(("after_round names an unknown round", where))
        last = 0
        for e in st.get("entries", []) or []:
            entity(e, where)
            br = e.get("by_round") if isinstance(e.get("by_round"), dict) else {}
            for rid in list(br) + list(e.get("dropped") or []):
                if rid not in rounds:
                    errors.append(("by_round/dropped names an unknown round", f"{where}: {rid!r}"))
            if br and isinstance(e.get("points"), (int, float)):
                dropped = set(e.get("dropped") or [])
                total = sum(v for k, v in br.items() if k not in dropped)
                if abs(total - e["points"]) > 1e-6:
                    warnings.append(("points differ from by_round minus dropped",
                                     f"{where} {e.get('participant')}: {e['points']} vs {total}"))
            pos = e.get("position")
            if isinstance(pos, (int, float)):
                if pos < last:
                    warnings.append(("positions go backwards", f"{where}: {e.get('participant')}"))
                last = pos
    for ch in doc.get("champions", []) or []:
        entity(ch, "champions")
    return errors, warnings


# ---------------------------------------------------------------------------------------------- driver

def entries_checks(doc, race=None):
    """An entries file on its own; with its race file, every entry must name one of the race's participants."""
    errors, warnings = [], []
    seen = set()
    people = {p.get("id") for p in (race or {}).get("participants", []) or [] if isinstance(p, dict)}
    for i, e in enumerate(doc.get("entries", []) or []):
        if not isinstance(e, dict):
            continue
        pid = e.get("participant")
        if pid in seen:
            errors.append(("racer entered twice", f"entry {i}: {pid!r}"))
        seen.add(pid)
        if race is not None and pid not in people:
            errors.append(("entry names a racer who is not in the race file", f"entry {i}: {pid!r}"))
        if e.get("paid") is False and e.get("paid_at"):
            warnings.append(("paid_at on an entry that is not paid", f"entry {i}: {pid!r}"))
    return errors, warnings


def interpretation_checks(doc):
    errors = []
    for key in ("by", "date", "about", "orders"):
        if not doc.get(key):
            errors.append(("missing interpretation field", key))
    return errors, []


def file_kind(path, doc):
    if doc.get("kind") == "interpretation":
        return "interpretation"
    if doc.get("kind") == "season" or path.endswith(".season.orr.json"):
        return "season"
    if doc.get("kind") == "entries" or path.endswith(".entries.orr.json"):
        return "entries"
    return "race"


def extension_checks(doc):
    """ORR 0.4 extensions: each declared x- key's values against its inline JSON Schema; a warning for an x- key used
    but not declared (only in files that declare any, so older files stay quiet)."""
    errors, warnings = [], []
    decl = doc.get("extensions")
    if not isinstance(decl, dict) or not decl:
        return errors, warnings
    used = {}
    def walk(o, path):
        if isinstance(o, dict):
            for k, v in o.items():
                if k.startswith("x-") and path != ["extensions"]:
                    used.setdefault(k, []).append((path + [k], v))
                walk(v, path + [k])
        elif isinstance(o, list):
            for i, v in enumerate(o):
                walk(v, path + [i])
    walk({k: v for k, v in doc.items() if k != "extensions"}, [])
    try:
        from jsonschema import Draft202012Validator
    except ImportError:
        Draft202012Validator = None
    for name, places in sorted(used.items()):
        d = decl.get(name)
        if d is None:
            warnings.append((f"extension {name} used but not declared in extensions", path_str(places[0][0])))
            continue
        sch = d.get("schema") if isinstance(d, dict) else None
        if isinstance(sch, (dict, bool)) and Draft202012Validator:
            v = Draft202012Validator(sch)
            for path, val in places:
                for err in v.iter_errors(val):
                    errors.append((f"extension {name} does not match its schema", f"{path_str(path)}: {err.message[:160]}"))
    return errors, warnings


def validate_doc(doc, kind, validators):
    errors, warnings = [], []
    if not isinstance(doc, dict):
        return [("not a JSON object", "")], []
    if validators:
        errors += schema_errors(validators[kind], doc)
    e2, w2 = {"interpretation": interpretation_checks, "season": season_checks, "entries": entries_checks}.get(kind, race_checks)(doc)
    if kind in ("race", "season"):
        for person in doc.get("participants") or []:
            if isinstance(person, dict) and person.get("id") and not (person.get("name") or person.get("callsign")):
                warnings.append(("participant without name or callsign", f"participant {person['id']}"))
    e3, w3 = extension_checks(doc)
    return errors + e2 + e3, warnings + w2 + w3


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="*")
    ap.add_argument("--list-checks", action="store_true", help="print the checks beyond the schema, with their codes")
    ap.add_argument("--summary", action="store_true", help="also print the most common problems across files")
    ap.add_argument("--warnings", action="store_true", help="list each warning, not just the count")
    ap.add_argument("--quiet", action="store_true", help="one line per file")
    ap.add_argument("--max", type=int, default=MAX_SHOWN, help=f"errors shown per file (default {MAX_SHOWN})")
    args = ap.parse_args(argv)
    if args.list_checks:
        print(checks_markdown())
        return 0
    if not args.files:
        ap.error("give one or more files")

    validators, why = load_validators()
    if why:
        print(why, file=sys.stderr)

    err_files, warn_files = Counter(), Counter()
    err_total = Counter()
    passed = 0
    loaded, ok_paths = [], set()
    for path in args.files:
        try:
            with open(path, encoding="utf-8") as f:
                doc = json.load(f)
        except (OSError, json.JSONDecodeError) as ex:
            print(f"FAIL {path}: cannot read: {ex}")
            err_files["unreadable"] += 1
            continue
        loaded.append((path, doc))
        kind = file_kind(path, doc)
        errors, warnings = validate_doc(doc, kind, validators)
        for label in {lbl for lbl, _ in errors}:
            err_files[label] += 1
        for label, _ in errors:
            err_total[label] += 1
        for label in {lbl for lbl, _ in warnings}:
            warn_files[label] += 1
        status = "PASS" if not errors else "FAIL"
        passed += not errors
        if not errors:
            ok_paths.add(path)
        extra = f", {len(warnings)} warnings" if warnings else ""
        print(f"{status} {path} ({kind}): {len(errors)} errors{extra}")
        if args.quiet:
            continue
        for label, detail in errors[:args.max]:
            code = check_code(label)
            print(f"    error{' ' + code if code else ''}: {detail if label in detail else label + ': ' + detail}")
        if len(errors) > args.max:
            print(f"    ... {len(errors) - args.max} more errors")
        if args.warnings:
            for label, detail in warnings[:args.max]:
                code = check_code(label)
                print(f"    warning{' ' + code if code else ''}: {detail if label in detail else label + ': ' + detail}")
            if len(warnings) > args.max:
                print(f"    ... {len(warnings) - args.max} more warnings")

    # an entries file checked together with its race file: every entry must be one of the race's racers
    for epath, edoc in [(p, d) for p, d in loaded if file_kind(p, d) == "entries"]:
        races = [d for p, d in loaded if file_kind(p, d) == "race" and (d.get("event") or {}).get("id") == edoc.get("event")]
        if races:
            errs, _ = entries_checks(edoc, races[0])
            errs = [x for x in errs if x[0].startswith("entry names")]
            if errs:
                print(f"FAIL {epath} (entries, with its race file): {len(errs)} errors")
                for label, detail in errs[:args.max]:
                    print(f"    error {check_code(label)}: {label}: {detail}")
                if epath in ok_paths:
                    ok_paths.discard(epath)
                    passed -= 1
    n = len(args.files)
    print(f"\n{passed} of {n} files pass")
    if args.summary and (err_files or warn_files):
        print("\nErrors (files affected, occurrences):")
        for label, k in err_files.most_common(40):
            print(f"  {k:4d} {err_total[label]:7d}  {label}")
        if warn_files:
            print("\nWarnings (files affected):")
            for label, k in warn_files.most_common(20):
                print(f"  {k:4d}  {label}")
    return 0 if passed == n else 1


if __name__ == "__main__":
    sys.exit(main())
