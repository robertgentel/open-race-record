"""Local references and consistency checks for sporting documents."""

from __future__ import annotations

from .data import Doc, objects
from .results import duplicate, index, order, people, ratings, replacements
from .schema import Report, period


def context(doc: Doc, out: Report) -> None:
    orgs = index(doc.get("organizations", []), "$.organizations", out)
    for i, org in enumerate(doc.get("organizations", [])):
        if "parent" in org and org["parent"] not in orgs:
            out.add(10, f"$.organizations[{i}].parent", org["parent"])
    event = doc.get("event", doc)
    organizers = event.get("organizers", [])
    if duplicate(organizers) or set(organizers) - orgs.keys():
        out.add(104, "$.organizers")
    for i, d in enumerate(event.get("designations", [])):
        if d["by"] not in orgs or (d["authority"] == "organizer") != (d["by"] in organizers):
            out.add(104, f"$.designations[{i}]")
    if "date" in event and "date_end" in event and period(event["date_end"])[1] < period(event["date"])[0]:
        out.add(100, "$.date_end")
    if (
        event.get("status") in {"practice", "exhibition"}
        and event.get("activity", event["status"]) != event["status"]
    ):
        out.add(122, "$.event.activity")
    for path, x in objects(doc):
        if ".rulings[" in path or ".operators[" in path:
            continue
        ids = [x["org"]] if "org" in x else []
        for v in x.get("orgs", {}).values():
            ids.extend(v if isinstance(v, list) else [v])
        for key in ids:
            if key not in orgs:
                out.add(10, path, key)
    stages = set()
    for i, s in enumerate(doc.get("stages", [])):
        if s["id"] in stages or set(s.get("uses", [])) - stages or duplicate(s.get("uses", [])):
            out.add(80, f"$.stages[{i}]")
        stages.add(s["id"])


def divisions(doc: Doc, out: Report) -> dict[str, Doc]:
    classes = index(doc.get("classes", []), "$.classes", out)
    sessions = {s["id"]: s for s in doc.get("sessions", [])}
    for path, x in objects(doc):
        if ".rulings[" in path or ".results[" in path:
            continue
        if path.endswith((".scope", ".values", ".marks")):
            continue
        if (
            "class" in x
            and isinstance(x["class"], str)
            and x["class"] not in classes
            and ".ratings[" not in path
        ):
            out.add(4, path + ".class", x["class"])
        if "divisions" in x and (duplicate(x["divisions"]) or any(k != k.strip() for k in x["divisions"])):
            out.add(85, path + ".divisions")
        if "division_order" in x and set(x["division_order"]) - set(x.get("divisions", [])):
            out.add(85, path + ".division_order")
        names = dict(x.get("class_divisions", {}))
        if "division" in x:
            key = x.get("class", next(iter(classes)) if len(classes) == 1 else None)
            if key is None and len(classes) > 1:
                out.add(85, path)
            elif key:
                names[key] = [x["division"]]
        for key, labels in names.items():
            if key not in classes or (
                "divisions" in classes[key] and set(labels) - set(classes[key]["divisions"])
            ):
                out.add(85, path, str(key))
        if ".classifications[" in path and "session" in x:
            s = sessions.get(x["session"], {})
            if "division" in s and s["division"] != x.get("division"):
                out.add(85, path)
    return classes


def rulings(doc: Doc, out: Report) -> None:
    seen = set()
    used = set()
    refs = {
        name: {x["id"]: x for x in doc.get(name, [])}
        for name in ("classes", "sessions", "classifications", "rounds", "series", "participants")
    }
    for i, r in enumerate(doc.get("rulings", [])):
        s = r["scope"]
        bad = r["id"] in seen
        if "supersedes" in r:
            old = r["supersedes"]
            bad |= old not in seen or old in used
            used.add(old)
        seen.add(r["id"])
        for field, group in (
            ("class", "classes"),
            ("session", "sessions"),
            ("classification", "classifications"),
            ("round", "rounds"),
            ("series", "series"),
            ("participant", "participants"),
        ):
            if field not in s:
                continue
            if field == "participant" and doc.get("kind") == "season" and ":" in s[field]:
                continue
            row = refs[group].get(s[field])
            if row is None:
                bad = True
                continue
            if "class" in s:
                bad |= row.get("class", s["class"]) != s["class"] or s["class"] not in row.get(
                    "classes", [s["class"]]
                )
            if field == "series" and "round" in s:
                bad |= s["round"] not in {x["round"] for x in row["rounds"]}
        if "heat" in s:
            session = refs["sessions"].get(s.get("session"), {})
            heat = next((h for h in session.get("heats", []) if h["id"] == s["heat"]), None)
            bad |= not heat or (
                "participant" in s
                and s["participant"] not in {e.get("participant") for e in heat["entries"]}
            )
        if bad:
            out.add(78, f"$.rulings[{i}]")


OUTCOME = {
    "position",
    "status",
    "lap_count",
    "laps",
    "total_time",
    "marks",
    "mark",
    "points",
    "by_heat",
    "by_session",
    "heat_position",
    "best_laps",
    "speed",
    "reaction_s",
}


def race(doc: Doc, out: Report) -> None:
    event = doc["event"]
    participants = people(doc, out)
    classes = divisions(doc, out)
    sessions = index(doc.get("sessions", []), "$.sessions", out)
    courses = index(doc.get("courses", []), "$.courses", out)
    brackets = index(doc.get("brackets", []), "$.brackets", out)
    heatsets = {
        s["id"]: set(index(s.get("heats", []), f"$.sessions[{i}].heats", out))
        for i, s in enumerate(doc.get("sessions", []))
    }
    tables = doc.get("classifications", [])
    replaced = replacements(tables, out)
    ratings(doc, "$", out, participants, set(classes))
    holders = set()
    entrants = doc.get("field_size_evidence", {}).get("basis") == "entrants"

    def results(rows: list[Doc]) -> bool:
        active = False
        for row in rows:
            if not OUTCOME.intersection(row):
                continue
            active = True
            if "participant" in row and (
                entrants or row.get("status") != "dns" or OUTCOME.intersection(row) - {"status"}
            ):
                holders.add(row["participant"])
        return active

    def activity(x: Doc, p: str, active: bool) -> None:
        status = x.get("status")
        if ("postponed_to" in x and status != "postponed") or (
            active and status in {"cancelled", "postponed"}
        ):
            out.add(92, p)
        if (
            participants
            and not active
            and status not in {"cancelled", "postponed", "planned", "practice", "exhibition"}
            and x.get("kind") != "practice"
        ):
            out.add(90, p)

    def participant(ref: str, p: str) -> None:
        if ref not in participants:
            out.add(3, p, ref)

    for path, x in objects(doc):
        if ".rulings[" in path:
            continue
        if "course" in x and x["course"] not in courses:
            out.add(8, path + ".course", x["course"])
        if "bracket" in x and x["bracket"] not in brackets:
            out.add(9, path + ".bracket", x["bracket"])
        linked = set(x.get("by_session", {}))
        if "sessions" in x and path != "$":
            linked.update(x["sessions"])
        for k in ("session", "seed_from"):
            if isinstance(x.get(k), str):
                linked.add(x[k])
        if (".advance[" in path or path.endswith(".cut")) and isinstance(x.get("to"), str):
            linked.add(x["to"])
        if (path.endswith((".seeding", ".seeds"))) and isinstance(x.get("from"), str):
            linked.add(x["from"])
        for key in linked - sessions.keys():
            out.add(6, path, key)
        if "heat" in x and x.get("session") in heatsets and x["heat"] not in heatsets[x["session"]]:
            out.add(7, path, x["heat"])
        if "participant" in x and any(
            token in path for token in (".progressions[", ".passes[", ".eliminations[")
        ):
            participant(x["participant"], path)
        for k in ("seeds", "order", "participants", "members"):
            if (
                path != "$"
                and isinstance(x.get(k), list)
                and not (k == "members" and path.startswith("$.participants["))
            ):
                for who in x[k]:
                    if isinstance(who, str):
                        participant(who, path)
    for i, x in enumerate(doc.get("progressions", [])):
        if (
            "from" in x
            and "to" in x
            and all(x["from"].get(k) == x["to"].get(k) for k in ("session", "heat"))
        ):
            out.add(117, f"$.progressions[{i}]")
    for i, x in enumerate(doc.get("protests", [])):
        p = f"$.protests[{i}]"
        for k in ("by", "against"):
            if k in x:
                participant(x[k], p)
        if "heat" in x and "session" not in x:
            out.add(12, p)
    any_results = False
    for i, s in enumerate(doc.get("sessions", [])):
        p = f"$.sessions[{i}]"
        if "rule_ref" in s and s["kind"] not in {"qualifying", "main", "final", "bracket-round"}:
            out.add(80, p + ".rule_ref")
        if "date" in s and "date" in event:
            lo, hi = period(s["date"])
            if (
                max(
                    (period(event["date"])[0] - hi).days,
                    (lo - period(event.get("date_end", event["date"]))[1]).days,
                )
                > 31
            ):
                out.add(116, p + ".date")
        active = results(s.get("standings", []))
        order(s.get("standings", []), p + ".standings", out, 34, participants, heats=heatsets[s["id"]])
        for j, h in enumerate(s.get("heats", [])):
            hp = f"{p}.heats[{j}]"
            active |= results(h["entries"])
            if s["kind"] != "qualifying" and any("attempt" in row for row in h["entries"]):
                out.add(80, hp + ".entries", "attempt outside qualifying")
            if "replaces" in h and h["replaces"] not in heatsets[s["id"]]:
                out.add(7, hp + ".replaces")
            coverage = h.get("evidence", {}).get("laps", {}).get("coverage")
            order(h["entries"], hp + ".entries", out, 33, participants, coverage=coverage)
        if len(classes) > 1 and "class" not in s:
            linked = (
                any(s.get(k) for k in ("seeds", "standings", "bracket"))
                or any(h["entries"] for h in s.get("heats", []))
                or any(s["id"] in b["sessions"] for b in brackets.values())
            )
            out.add(5 if active or linked else 96, p)
        activity(s, p, active)
        any_results |= active
    used = {m for r in participants.values() for m in r.get("members", [])}
    used.update(row["participant"] for t in doc.get("ratings", []) for row in t["entries"])
    for i, t in enumerate(tables):
        p = f"$.classifications[{i}]"
        order(t["entries"], p + ".entries", out, 35, participants, scope=t.get("scope", "participant"))
        if t["kind"] != "grid":
            if t["id"] in replaced:
                any_results |= any(bool(OUTCOME.intersection(r)) for r in t["entries"])
            else:
                any_results |= results(t["entries"])
    activity(event, "$.event", any_results)
    for key, r in participants.items():
        if not r.get("unnamed"):
            continue
        matches = [(t, e) for t in tables for e in t["entries"] if e.get("participant") == key]
        ids = {t["id"] for t, e in matches}
        if (
            set(r) - {"id", "unnamed"}
            or key in used
            or not any("position" in e for t, e in matches)
            or len(matches) != len(ids)
            or sum(t.get("supersedes") not in ids for t, e in matches) > 1
        ):
            out.add(98, "$.participants", key)
    size = doc.get("field_size")
    evidence = doc.get("field_size_evidence")
    if size is not None and not evidence and "participants" not in doc.get("evidence", {}):
        out.add(91, "$.field_size")
    value = (evidence or {}).get("value")
    if int(doc["orr"].split(".")[1]) >= 9 and (
        (size is not None and len(holders) > size)
        or (evidence and (size is None or isinstance(value, (int, float)) and value != size))
    ):
        out.add(97, "$.field_size")


def season_or_board(doc: Doc, out: Report) -> None:
    season = doc["kind"] == "season"
    classes = set(divisions(doc, out))
    persons = people(doc, out)
    calendar = index(doc.get("rounds", []), "$.rounds", out)
    s = doc.get("season", {})
    if "start" in s and "end" in s and period(s["start"])[0] > period(s["end"])[1]:
        out.add(54, "$.season")
    orgs = {o["id"] for o in doc.get("organizations", [])}
    for op in doc.get("league", {}).get("operators", []):
        if op["org"] not in orgs or ("from" in op and "until" in op and op["from"] > op["until"]):
            out.add(54, "$.league.operators")
    for i, r in enumerate(doc["rounds"] if season else []):
        selected = r.get("results", [])
        if not selected:
            continue
        pairs = [(x["class"], x.get("division")) for x in selected]
        sources = [(x.get("session"), x.get("classification")) for x in selected]
        if (
            duplicate(pairs)
            or duplicate(sources)
            or ("classes" in r and {c for c, _ in pairs} != set(r["classes"]))
        ):
            out.add(53, f"$.rounds[{i}].results")
    prior = set()
    for i, group in enumerate([doc, *doc.get("series", [])]):
        p = "$" if i == 0 else f"$.series[{i - 1}]"
        rounds = set(calendar)
        selected_classes = classes
        if i:
            ids = [r["round"] for r in group["rounds"]]
            rounds = set(ids)
            selected_classes = set(group.get("classes", classes))
            if (
                duplicate(ids)
                or rounds - calendar.keys()
                or selected_classes - classes
                or group["id"] in prior
                or set(group.get("uses", [])) - prior
            ):
                out.add(54, p)
            prior.add(group["id"])
        drop = group.get("scoring", {}).get("counting", {}).get("drop_fraction")
        if drop and drop["numerator"] >= drop["denominator"]:
            out.add(52, p + ".scoring.counting.drop_fraction")
        ratings(group, p, out, persons, selected_classes, rounds, season=season)
        for j, t in enumerate(group.get("standings", [])):
            path = f"{p}.standings[{j}]"
            if "after_round" in t and t["after_round"] not in rounds:
                out.add(50, path)
            if i and t.get("class") in classes - selected_classes:
                out.add(54, path)
            order(
                t["entries"],
                path + ".entries",
                out,
                34 if season else 86,
                persons,
                season=season,
                rounds=rounds,
                scope=t.get("scope", "participant"),
            )
        for t in group.get("champions", []):
            if "participant" in t and t["participant"] not in persons and ":" not in t["participant"]:
                out.add(3, p + ".champions", t["participant"])
    if not season:
        tables = doc.get("classifications", [])
        replacements(tables, out)
        for i, t in enumerate(tables):
            if t.get("session") or t.get("sessions"):
                out.add(6, f"$.classifications[{i}]")
            order(
                t["entries"],
                f"$.classifications[{i}].entries",
                out,
                86,
                persons,
                scope=t.get("scope", "participant"),
            )
        if "calculation" in doc:
            ids = [(x["kind"], x["id"]) for x in doc["calculation"]["inputs"]]
            if "id" not in doc or duplicate(ids) or ("leaderboard", doc["id"]) in ids:
                out.add(105, "$.calculation.inputs")
