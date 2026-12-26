"""The public validation boundary. All semantic checks see schema-checked data."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from . import other, sport
from .data import Doc, check_value, parse
from .schema import KINDS, Report, common, structure, versions


def validate(doc: Any) -> Report:
    out = Report()
    try:
        check_value(doc, False)
        if not isinstance(doc, dict):
            raise ValueError("expected one JSON object")
        kind = doc.get("kind", "race")
        if not isinstance(kind, str) or kind not in KINDS:
            raise ValueError(f"unknown kind {kind!r}")
        view = doc
        if doc.get("orr") == "0.4" and kind != "collection":
            from .compact import draft

            view = draft(doc)
        if kind == "race" and doc.get("orr") in {"0.4", "0.5", "0.6"} and "results" not in doc:
            from copy import deepcopy

            from .compact import modern_race

            view = deepcopy(view)
            modern_race(view)
        compact = kind == "race" and "results" in view
        structure(view, "finish" if compact else kind, out)
        if out.valid:
            versions(view, kind, int(doc["orr"].split(".")[1]), out)
        if not out.valid:
            return out
        if compact:
            from .compact import expand

            view = expand(doc)
            structure(view, kind, out)
            if not out.valid:
                return out
        common(view, out)
        if kind in {"race", "event", "season", "leaderboard"}:
            sport.context(view, out)
            sport.rulings(view, out)
        if kind == "race":
            sport.race(view, out)
        elif kind in {"season", "leaderboard"}:
            sport.season_or_board(view, out)
        elif kind == "racers":
            other.registry(view, out)
        elif kind == "rules":
            other.rules(view, out)
        elif kind == "interpretation":
            other.interpretation(view, out)
        elif kind == "changes":
            from .changes import check_patch

            check_patch(view)
        elif kind == "history":
            from .history import replay

            replay(view)
        elif kind == "collection":
            from .collection import manifest

            manifest(view, out)
        else:
            other.auxiliary(view, kind, out)
    except (
        ValueError,
        RecursionError,
        OverflowError,
        TypeError,
        AttributeError,
        KeyError,
        IndexError,
    ) as exc:
        out.add("invalid", "$", str(exc))
    return out


def read(text: str | bytes) -> Doc:
    """Validate and normalize a document, preserving the original version."""
    doc = parse(text, strict=False)
    validate(doc).require()
    if doc.get("kind", "race") == "race" and "results" in doc:
        from .compact import expand

        return expand(doc)
    return doc


def load(path: str | Path) -> Doc:
    return read(Path(path).read_bytes())
