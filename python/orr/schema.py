"""Offline schema dispatch, diagnostic collection and version boundaries."""

from __future__ import annotations

import json
import re
from calendar import monthrange
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from jsonschema import Draft202012Validator, FormatChecker, ValidationError
from jsonschema.exceptions import SchemaError
from referencing import Registry, Resource
from referencing.exceptions import Unresolvable

from .data import Doc, _Rounded, objects

ROOT = Path(__file__).parent / "schema"
if not ROOT.exists():
    ROOT = Path(__file__).resolve().parents[2] / "schema"
PUBLISHED = ROOT / "0.14" if (ROOT / "0.14").exists() else ROOT
CHECKS = json.loads((ROOT / "checks.json").read_bytes())
LEGACY = json.loads((ROOT / "legacy-fields.json").read_bytes())
SCHEMAS = {p.name.split(".")[0]: json.loads(p.read_bytes()) for p in PUBLISHED.glob("*.schema.json")}
KINDS = set(SCHEMAS) - {"orr", "competition", "evidence", "finish"}
REGISTRY = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in SCHEMAS.values())
FORMATS = FormatChecker(formats=["date"])


@FORMATS.checks("date-time", raises=ValueError)
def _timestamp(s: Any) -> bool:
    return not isinstance(s, str) or bool(
        re.fullmatch(r"\d{4}-\d\d-\d\d[Tt]\d\d:\d\d:\d\d(\.\d+)?([zZ]|[+-]\d\d:\d\d)", s)
        and datetime.fromisoformat(s.upper()).tzinfo
    )


@FORMATS.checks("uri", raises=ValueError)
def _uri(s: Any) -> bool:
    return not isinstance(s, str) or bool(urlsplit(s).scheme and not re.search(r"\s", s))


def web(url: str, photo: bool = False) -> bool:
    try:
        u = urlsplit(url)
        return bool(
            _uri(url)
            and u.hostname
            and u.username is None
            and u.port != 0
            and u.scheme in ({"https"} if photo else {"http", "https"})
        )
    except ValueError:
        return False


@dataclass(frozen=True)
class Issue:
    code: str
    path: str
    message: str

    def __str__(self) -> str:
        return f"{self.path} {self.code} {self.message}"


@dataclass
class Report:
    errors: list[Issue] = field(default_factory=list)
    warnings: list[Issue] = field(default_factory=list)

    def add(self, number: int | str, path: str, detail: str = "") -> None:
        code = f"ORR-{number:03}" if isinstance(number, int) else number
        check = CHECKS.get(code, {})
        message = check.get("description", "")
        target = self.warnings if check.get("kind") == "warning" else self.errors
        target.append(Issue(code, path, " — ".join(filter(None, (message, detail)))))

    @property
    def valid(self) -> bool:
        return not self.errors

    @property
    def consistent(self) -> bool:
        return self.valid and not any(CHECKS[w.code].get("level") == "consistent" for w in self.warnings)

    def require(self) -> None:
        if self.errors:
            raise ValueError("\n".join(map(str, self.errors)))


def _flatten(error: ValidationError) -> Iterator[ValidationError]:
    yield error
    for child in error.context:
        yield from _flatten(child)


def structure(doc: Doc, schema: str, out: Report) -> None:
    validator = Draft202012Validator(SCHEMAS[schema], registry=REGISTRY, format_checker=FORMATS)
    for error in validator.iter_errors(doc):
        for e in _flatten(error):
            out.add("schema", e.json_path, e.message[:300])


def versions(doc: Doc, kind: str, minor: int, out: Report) -> None:
    def gate(v: int, path: str, keys: set[str]) -> None:
        if minor < v:
            for k in sorted(keys):
                out.add(79, f"{path}.{k}", f"requires 0.{v} or later")

    if minor >= 14:
        return
    for p, x in objects(doc):
        if p.endswith(
            (
                ".ids",
                ".marks",
                ".class_divisions",
                ".by_heat",
                ".by_round",
                ".by_session",
                ".orgs",
                ".values",
                ".scope",
            )
        ):
            continue
        if kind in ("changes", "history", "rules"):
            break
        gate(14, p, x.keys() & {"gap", "interval", "inferred", "dnq"})
        if x.get("status") == "dnq" or (
            isinstance(x.get("use_position"), list) and "dnq" in x["use_position"]
        ):
            gate(14, p, {"status"})
        if "time_s" in x:
            gate(14, p, x.keys() & {"included"})
        dates = ("start", "end") if p == "$.season" else ("date", "date_end")
        gate(
            14, p, {k for k in dates if isinstance(x.get(k), str) and re.fullmatch(r"\d{4}(-\d{2})?", x[k])}
        )
        if p == "$.event" and kind == "race":
            gate(13, p, x.keys() & {"start_time"})
            gate(12, p, x.keys() & {"activity", "level", "championship"})
        if kind == "race" and p.startswith("$.sessions["):
            gate(13, p, x.keys() & {"end_time"})
        gate(
            10,
            p,
            x.keys()
            & {
                "organizers",
                "designations",
                "venue_ref",
                "track_ref",
                "layout_ref",
                "representing_country",
                "calculation",
            },
        )
        gate(9, p, x.keys() & {"unnamed", "field_size_evidence"})
        if p.endswith(".snapshot"):
            gate(9, p, x.keys() & {"classes"})
            gate(8, p, x.keys() & {"ids"})
        if p == "$.event" or re.fullmatch(r"\$\.sessions\[\d+\]", p):
            if p == "$.event":
                gate(8, p, x.keys() & {"ids"})
            if x.get("status") in {"practice", "exhibition", "postponed", "cancelled"}:
                gate(8, p, {"status"})
        if re.fullmatch(r"\$\.racers\[\d+\]", p):
            gate(8, p, x.keys() & {"name", "callsign", "countries", "private"})
        gate(
            8,
            p,
            x.keys()
            & {
                "timezone",
                "postponed_to",
                "archived_at",
                "archive",
                "visibility",
                "title_form",
                "title_form_source",
                "field_size",
                "comparable",
            },
        )
    if kind == "collection":
        gate(6, "$", doc.keys() & {"missing_races"})


def period(value: str) -> tuple[date, date]:
    parts = list(map(int, value.split("-")))
    y = parts[0]
    first = date(*parts, *([1] * (3 - len(parts))))
    last = (
        date(y, 12, 31)
        if len(parts) == 1
        else date(y, parts[1], monthrange(*parts)[1])
        if len(parts) == 2
        else first
    )
    return first, last


def common(doc: Doc, out: Report) -> None:
    ext = doc.get("extensions")
    for p, x in objects(doc):
        for k, v in x.items():
            path = f"{p}.{k}"
            if k.startswith("x-") and isinstance(ext, dict):
                if k not in ext:
                    out.add(70, path)
                schema = ext.get(k, {}).get("schema")
                if isinstance(schema, dict):
                    try:
                        Draft202012Validator.check_schema(schema)
                        validator = Draft202012Validator(schema, registry=Registry())
                        error = next(validator.iter_errors(v), None)
                        if error:
                            out.add(71, path, error.message)
                    except (
                        ValueError,
                        TypeError,
                        SchemaError,
                        RecursionError,
                        Unresolvable,
                        re.error,
                    ) as exc:
                        out.add(71, path, str(exc))
            if k == "position" and isinstance(v, _Rounded):
                out.add(37, path)
            if not isinstance(v, str):
                continue
            if k == "timezone" and ".inferred" not in p:
                try:
                    ZoneInfo(v)
                except (ValueError, KeyError):
                    out.add(95, path, v)
            if k == "archive" and not web(v):
                out.add(94, path, v)
            if (
                k
                in {
                    "start_time",
                    "end_time",
                    "at",
                    "time",
                    "archived_at",
                    "retrieved",
                    "as_of",
                    "date",
                    "birth_date",
                    "updated",
                    "paid_at",
                    "registered_at",
                    "checked_in_at",
                }
                and re.match(r"^\d{4}-\d\d-\d\d(T|$)", v)
                and ".inferred" not in p
            ):
                try:
                    dt = datetime.fromisoformat(v)
                    if "T" in v and dt.tzinfo is None:
                        out.add(108, path, v)
                except ValueError:
                    out.add(107, path, v)
