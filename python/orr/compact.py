"""Expand a finish board or explicitly upgrade an old document."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

from .data import Doc, objects
from .schema import LEGACY, Report, structure


def expand(board: Doc) -> Doc:
    """Return a full race. Only accepts structurally valid finish boards."""
    report = Report()
    structure(board, "finish", report)
    report.require()
    board = deepcopy(board)
    event = {k: board[k] for k in ("name", "date", "sport", "sources", "note") if k in board}
    event["id"] = board.get("id", "local")
    people = []
    rows = []
    seen = set()
    for i, row in enumerate(board["results"], 1):
        if "ref" in row:
            if row["ref"] in seen:
                raise ValueError(f"results[{i - 1}].ref repeats {row['ref']!r}")
            seen.add(row["ref"])
        who = f"p{i}"
        people.append({"id": who, **{k: row.pop(k) for k in ("name", "callsign", "ref") if k in row}})
        rows.append({"participant": who, **row})
    table = {"id": "finish", "kind": "finish", "published": board.get("published", False), "entries": rows}
    race = {
        "orr": board["orr"],
        "kind": "race",
        "event": event,
        "participants": people,
        "classifications": [table],
    }
    evidence = board.get("evidence", {})
    if "results" in evidence:
        table["evidence"] = {"results": evidence.pop("results")}
    if evidence:
        race["evidence"] = evidence
    return race


def _rename(x: Doc, old: str, new: str) -> None:
    if old in x:
        if new in x:
            raise ValueError(f"ORR-079 both {old} and {new} supplied")
        x[new] = x.pop(old)


def _stash(obj: Doc, name: str, data: Doc) -> None:
    key = name
    n = 1
    while key in obj:
        n += 1
        key = f"{name}-{n}"
    obj[key] = data


def draft(doc: Doc) -> Doc:
    """0.2–0.4 field names expressed in the earliest full schema."""
    view = deepcopy(doc)
    kind = view.get("kind", "race")
    view["orr"] = "0.5"

    def apply(value: Any, path: list[str], fields: Doc) -> None:
        if not path:
            if isinstance(value, dict):
                for old, new in fields.items():
                    _rename(value, old, new)
        elif path[0] == "*" and isinstance(value, list):
            for item in value:
                apply(item, path[1:], fields)
        elif isinstance(value, dict) and path[0] in value:
            apply(value[path[0]], path[1:], fields)

    for path, fields in LEGACY.get(kind, {}).items():
        apply(view, path.split("/") if path else [], fields)
    return view


def modern_race(view: Doc) -> None:
    for p in view.get("participants", []):
        if p.get("callsign") == "":
            _stash(p, "x-orr-legacy", {"callsign": p.pop("callsign")})
    for c in view.get("classes", []):
        if "tiers" in c:
            _rename(c, "tiers", "division_order")
            c["divisions"] = list(dict.fromkeys(c.get("divisions", []) + c["division_order"]))
    assigned = {}
    for s in view.get("sessions", []):
        if "tier" in s:
            _rename(s, "tier", "division")
            assigned[s["id"]] = s["division"]
    for t in view.get("classifications", []):
        if t.get("session") in assigned:
            t.setdefault("division", assigned[t["session"]])
    for x in [view.get("event", {}), *view.get("sessions", []), *view.get("courses", [])]:
        setup = {
            k: x.pop(k) for k in ("sim", "environment") if k in x and (k == "sim" or x[k] == "virtual")
        }
        if setup:
            _stash(x, "x-orr-legacy-setup", setup)
    for _, x in objects(view):
        if x.get("side") == "losers":
            x["side"] = "elimination"
        if x.get("reason") == "drop-to-losers":
            x["reason"] = "to-elimination-bracket"
        if x.get("reason") == "fastest-loser":
            x["reason"] = "time-qualifier"


def upgrade(doc: Doc) -> Doc:
    from .validate import validate

    kind = doc.get("kind", "race")
    if kind == "rules":
        validate(doc).require()
        return deepcopy(doc)
    if doc.get("orr") not in {f"0.{i}" for i in range(2, 15)}:
        raise ValueError("unsupported version")
    v = int(doc["orr"].split(".")[1])
    if v < 4 and kind not in {"race", "season"}:
        raise ValueError("only draft races and seasons supported")
    if v >= 4:
        validate(doc).require()
    view = draft(doc) if v <= 4 else deepcopy(doc)
    if kind == "race" and v < 7:
        modern_race(view)
    if kind == "race" and "results" in view:
        view = expand(view)
    view["orr"] = "0.14"
    validate(view).require()
    return view
