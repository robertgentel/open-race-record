"""History is atomic across all groups, including a failure in the last one."""

from __future__ import annotations

from copy import deepcopy

from .changes import Conflict, _apply
from .data import Doc, check_value
from .schema import Report, structure


def replay(history: Doc) -> list[Doc]:
    report = Report()
    check_value(history, False)
    structure(history, "history", report)
    report.require()
    current = deepcopy(history["originals"])
    ids = set()
    for i, group in enumerate(history["changes"]):
        if "id" in group:
            if group["id"] in ids:
                raise ValueError(f"changes[{i}] duplicate group ID {group['id']}")
            ids.add(group["id"])
        try:
            current = _apply(current, group, stored=True).records
        except Conflict as exc:
            raise Conflict(exc.code, f"changes[{i}] {exc}") from exc
    return current


def legacy_snapshots(record: Doc, trail: Doc, head: str) -> dict[str, Doc]:
    """Verify optional legacy inverse sidecars from the current record back to base."""
    from .data import fingerprint
    from .links import identity
    from .validate import validate

    if (
        trail.get("kind") != "history"
        or trail.get("version") != 1
        or trail.get("orr") not in {f"0.{n}" for n in range(4, 11)}
    ):
        raise ValueError("expected a legacy history v1 sidecar")
    current = deepcopy(record)
    revisions = trail["revisions"]
    snapshots = {head: current}
    if not isinstance(revisions, list):
        raise ValueError("invalid revisions")
    for i in reversed(range(len(revisions))):
        row = revisions[i]
        parent = revisions[i - 1]["id"] if i else trail["base"]
        meta = {k: v for k, v in row.items() if k != "id"}
        if not all(meta.get(k) for k in ("by", "at", "action", "reason", "changes")) or not meta[
            "at"
        ].endswith("Z"):
            raise ValueError("incomplete revision")
        if (
            row["id"] != head
            or fingerprint({"parent": parent, "entry": meta, "content": fingerprint(current)}) != head
        ):
            raise ValueError("legacy revision mismatch")
        current = deepcopy(current)
        for edit in row["changes"]:
            path = edit["path"]
            node = current
            if not isinstance(path, list) or not path:
                raise ValueError("empty legacy path")
            for k in path:
                if not (
                    (isinstance(node, list) and type(k) is int and 0 <= k < len(node))
                    or (isinstance(node, dict) and isinstance(k, str))
                ):
                    raise ValueError("bad legacy path")
                container = node
                if "at" in edit or k in node or isinstance(node, list):
                    node = node[k]
                else:
                    node = None
            restore = edit["restore"]
            if not isinstance(restore, list):
                raise ValueError("invalid restore list")
            if "at" in edit:
                a, n = edit["at"], edit["remove"]
                if (
                    not isinstance(node, list)
                    or type(a) != int
                    or type(n) != int
                    or min(a, n) < 0
                    or a + n > len(node)
                ):
                    raise ValueError("legacy splice out of range")
                node[a : a + n] = restore
            elif len(restore) == 1:
                container[k] = restore[0]
            elif not restore and isinstance(container, dict):
                del container[k]
            else:
                raise ValueError("invalid legacy restore")
        if identity(current) != identity(record):
            raise ValueError("legacy identity changed")
        validate(current).require()
        head = parent
        snapshots[head] = current
    if trail["base"] != head or fingerprint(current) != head or current["orr"] != trail["orr"]:
        raise ValueError("legacy base mismatch")
    return snapshots
