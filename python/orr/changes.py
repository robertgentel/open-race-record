"""Atomic, guarded corrections. Work only on private copies and raise on conflict."""

from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass
from typing import Any

from .data import Doc, check_value, equal
from .links import Identities, Key, identity, references
from .schema import SCHEMAS
from .validate import validate

EDITABLE = set(SCHEMAS["changes"]["$defs"]["record"]["properties"]["kind"]["enum"])
ABSENT = object()


class Conflict(ValueError):
    def __init__(self, code: str, message: str, operation: int | None = None):
        self.code = code
        self.operation = operation
        where = "" if operation is None else f"operations[{operation}] "
        self.detail = message
        super().__init__(f"{where}{code} {message}")


@dataclass
class Applied:
    records: list[Doc]
    inverse: Doc


def _target(op: Doc) -> Key:
    if "record" in op:
        return op["record"]["kind"], op["record"]["id"]
    return ("race", op["race"]) if "race" in op else ("racers", op["racers"])


def _key(doc: Doc) -> Key:
    if not isinstance(doc, dict) or doc.get("kind", "race") not in EDITABLE:
        raise Conflict("invalid", "expected an editable sporting document")
    try:
        return identity(doc)
    except (ValueError, KeyError, TypeError) as exc:
        raise Conflict("identity", "no stable record identity") from exc


def _matches(row: Any, selector: Doc) -> bool:
    return isinstance(row, dict) and all(k in row and equal(row[k], v) for k, v in selector.items())


def check_patch(patch: Doc) -> None:
    """Beyond the patch schema. Stored operations may contain archival numbers."""
    if all(op["op"] == "test" for op in patch["operations"]):
        raise Conflict("invalid", "only tests")
    for i, op in enumerate(patch["operations"]):
        action = op["op"]
        if action == "reorder":
            if set(op["before"]) != set(op["value"]):
                raise Conflict("invalid", "not a permutation", i)
        elif action in {"merge", "split"}:
            if op["from"] == op["into"]:
                raise Conflict("identity", "same endpoints", i)
        elif not op.get("path"):
            for field in ("before", "value"):
                if field in op:
                    doc = op[field]
                    target = _target(op)
                    if _key(doc) != target and not _alias(doc, target):
                        raise Conflict("identity", "wrong whole-document ID", i)
                    validate(doc).require()
        elif action == "add":
            last = op["path"][-1]
            if isinstance(last, dict) and not _matches(op["value"], last):
                raise Conflict("invalid", "added row does not match selector", i)
            if "insert_before" in op and not isinstance(last, dict):
                raise Conflict("invalid", "only rows can have anchors", i)


def _alias(doc: Doc, target: Key) -> bool:
    return (
        target[0] == "interpretation"
        and doc.get("kind") == "interpretation"
        and doc.get("about", {}).get("race") == target[1]
    )


def _index(records: list[Doc]) -> dict[Key, Doc]:
    pool = {}
    for doc in records:
        validate(doc).require()
        key = _key(doc)
        if key in pool:
            raise Conflict("ambiguous", str(key))
        pool[key] = doc
    return pool


def _unique(hits: list[Any], what: Any) -> Any:
    if len(hits) > 1:
        raise Conflict("ambiguous", repr(what))
    return hits[0] if hits else ABSENT


def _lookup(node: Any, step: Any) -> Any:
    if isinstance(node, dict) and isinstance(step, str):
        return step if step in node else ABSENT
    if isinstance(node, list) and isinstance(step, dict):
        return _unique([i for i, row in enumerate(node) if _matches(row, step)], step)
    raise Conflict("invalid", f"wrong container or selector at {step!r}")


def _guard(old: Any, op: Doc) -> None:
    action = op["op"]
    if old is ABSENT:
        if action != "add":
            raise Conflict("missing", "absent target")
        return
    if "value" in op and equal(old, op["value"]):
        raise Conflict("already-applied", "target has requested value")
    if action == "add" or not equal(old, op["before"]):
        raise Conflict("stale", "target exists or differs from before")


def _edit(pool: dict[Key, Doc], key: Key, op: Doc) -> None:
    path = op.get("path", [])
    action = op["op"]
    node: Any = pool
    slot: Any = key if key in pool else ABSENT
    if path:
        if slot is ABSENT:
            raise Conflict("missing", str(key))
        node = pool[key]
        for step in path[:-1]:
            index = _lookup(node, step)
            if index is ABSENT:
                raise Conflict("missing", repr(step))
            node = node[index]
        slot = _lookup(node, path[-1])
    _guard(ABSENT if slot is ABSENT else node[slot], op)
    if action == "test":
        return
    if action == "remove":
        del node[slot]
    elif action == "add" and isinstance(node, list):
        anchor = len(node)
        if "insert_before" in op:
            anchor = _lookup(node, op["insert_before"])
            if anchor is ABSENT:
                raise Conflict("missing", "insertion anchor")
        node.insert(anchor, deepcopy(op["value"]))
    else:
        node[(path[-1] if path else key) if slot is ABSENT else slot] = deepcopy(op["value"])
    if key in pool and _key(pool[key]) != key:
        raise Conflict("identity", "record ID changed")


def _reorder(doc: Doc, op: Doc) -> None:
    tables = doc.get("classifications", [])
    idx = _lookup(tables, {"id": op["classification"]})
    if idx is ABSENT:
        raise Conflict("missing", "classification")
    t = tables[idx]
    rows = t["entries"]
    blocked = {p["id"] for p in doc["participants"] if p.get("unnamed")}
    if t.get("scope", "participant") != "participant" or any(e.get("participant") in blocked for e in rows):
        raise Conflict("invalid", "reorder requires named participant rows")
    current = [e.get("participant") for e in rows]
    _guard(current, op)
    lookup = dict(zip(current, rows))
    result = []
    for row, who in zip(rows, op["value"]):
        if "position" not in row and who != row["participant"]:
            raise Conflict("invalid", "unplaced row must stay in its slot")
        moved = lookup[who].copy()
        if "position" in row:
            moved["position"] = row["position"]
        result.append(moved)
    t["entries"] = result


def _decision(doc: Doc, op: Doc, patch: Doc) -> None:
    active = {p["id"] for p in doc["racers"]} - {m["from"] for m in doc.get("merges", [])}
    if not {op["from"], op["into"]} <= active:
        raise Conflict("identity", "inactive or unknown racer")
    entry = {k: deepcopy(op[k]) for k in ("from", "into", "entries") if k in op}
    entry["reason"] = patch["reason"]
    if "by" in patch:
        entry["by"] = patch["by"]
    if "at" in patch:
        entry["date"] = patch["at"][:10]
    field = op["op"] + "s"
    if field == "splits":
        moved = {(e["race"], e["participant"]) for s in doc.get(field, []) for e in s["entries"]}
        if any((e["race"], e["participant"]) in moved for e in entry["entries"]):
            raise Conflict("identity", "overlapping decisions")
    doc.setdefault(field, []).append(entry)


def _execute(pool: dict[Key, Doc], patch: Doc) -> None:
    for i, op in enumerate(patch["operations"]):
        key = _target(op)
        try:
            if (
                key not in pool
                and key[0] == "interpretation"
                and not (op["op"] == "add" and not op.get("path"))
            ):
                match = _unique([k for k, v in pool.items() if _alias(v, key)], key)
                if match is not ABSENT:
                    key = match
            if op["op"] in {"merge", "split", "reorder"}:
                if key not in pool:
                    raise Conflict("missing", str(key))
                if op["op"] == "reorder":
                    _reorder(pool[key], op)
                else:
                    _decision(pool[key], op, patch)
            else:
                _edit(pool, key, op)
        except Conflict as exc:
            raise Conflict(exc.code, f"{key} {op.get('path', [])} {exc.detail}", i) from exc
        except (TypeError, KeyError, IndexError, AttributeError) as exc:
            raise Conflict("invalid", f"{key} malformed intermediate data", i) from exc


def _safe(patch: Doc) -> None:
    for i, op in enumerate(patch["operations"]):
        for k in ("path", "before", "value", "insert_before"):
            try:
                check_value(op.get(k))
            except ValueError as exc:
                raise Conflict("invalid", str(exc), i) from exc


def _diff(old: dict[Key, Doc], new: dict[Key, Doc], reason: str, version: str) -> Doc:
    ops = []

    def visit(a: Any, b: Any, path: list[Any]) -> None:
        if equal(a, b):
            return
        if isinstance(a, dict) and isinstance(b, dict):
            for k in sorted(a.keys() | b.keys()):
                visit(a.get(k, ABSENT), b.get(k, ABSENT), path + [k])
            return
        if isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
            for field in ("id", "participant", "lap", "ref"):
                if not all(isinstance(r, dict) and type(r.get(field)) in (int, str) for r in a + b):
                    continue
                ids = [r[field] for r in a]
                if len(set(ids)) == len(ids) and ids == [r[field] for r in b]:
                    for x, y in zip(a, b):
                        visit(x, y, path + [{field: x[field]}])
                    return
        action = "add" if a is ABSENT else "remove" if b is ABSENT else "replace"
        op = {"op": action, **target}
        if path:
            op["path"] = path
        if a is not ABSENT:
            op["before"] = a
        if b is not ABSENT:
            op["value"] = b
        ops.append(op)

    for kind, key in dict.fromkeys([*old, *new]):
        target = {kind: key} if kind in ("race", "racers") else {"record": {"kind": kind, "id": key}}
        start = len(ops)
        original = old.get((kind, key), ABSENT)
        visit(original, new.get((kind, key), ABSENT), [])
        if kind == "race" and original is not ABSENT:
            affected = {
                step["participant"]
                for op in ops[start:]
                if op.get("path", [])[:1] in (["sessions"], ["classifications"])
                for step in op["path"]
                if isinstance(step, dict) and "participant" in step
            }
            ops[start:start] = [
                {"op": "test", **target, "path": ["participants", {"id": p["id"]}], "before": p}
                for p in original.get("participants", [])
                if p["id"] in affected
            ]
    if not ops:
        raise Conflict("unchanged", "no net effect")
    return deepcopy({"orr": version, "kind": "changes", "reason": reason, "operations": ops})


def _relations(before: list[Doc], after: list[Doc]) -> None:
    references(after, partial=True).require()
    try:
        a, b = Identities(before), Identities(after)
    except ValueError as exc:
        raise Conflict("identity", str(exc)) from exc
    if a.conflicts != b.conflicts or a.unconfirmed != b.unconfirmed:
        raise Conflict("identity", "changed disagreement or unconfirmed split")


def create_changes(before: list[Doc], after: list[Doc], reason: str, *, version: str = "0.14") -> Doc:
    try:
        patch = _diff(_index(before), _index(after), reason, version)
        _safe(patch)
        validate(patch).require()
        _relations(before, after)
        return patch
    except Conflict:
        raise
    except ValueError as exc:
        raise Conflict("invalid", str(exc)) from exc


def _apply(records: list[Doc], patch: Doc, *, stored: bool) -> Applied:
    try:
        if not isinstance(patch, dict) or patch.get("kind") != "changes":
            raise Conflict("invalid", "expected Changes")
        validate(patch).require()
        if not stored:
            _safe(patch)
        original = _index(records)
        working = deepcopy(original)
        _execute(working, patch)
        result = list(working.values())
        for doc in result:
            report = validate(doc)
            if any(e.code == "ORR-084" for e in report.errors):
                raise Conflict("identity", str(report.errors[0]))
            report.require()
        _relations(records, result)
        references(records, partial=True).require()
        inverse = _diff(working, original, "Undo " + patch["reason"], patch["orr"])
        if not stored:
            _safe(inverse)
            validate(inverse).require()
            restored = deepcopy(working)
            _execute(restored, inverse)
            if not equal(restored, original):
                raise Conflict("invalid", "inverse did not restore inputs")
        return Applied(result, inverse)
    except Conflict:
        raise
    except (ValueError, RecursionError, OverflowError) as exc:
        raise Conflict("invalid", str(exc)) from exc


def apply_changes(records: list[Doc], patch: Doc) -> Applied:
    return _apply(records, patch, stored=False)
