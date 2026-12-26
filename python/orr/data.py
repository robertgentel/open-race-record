"""ORR text boundaries and the two named content fingerprint rules."""

from __future__ import annotations

import hashlib
import json
import math
import unicodedata
from collections.abc import Iterator
from decimal import Decimal, InvalidOperation
from typing import Any

Doc = dict[str, Any]
MAX_INT = 2**53 - 1
WHOLE_RULE = "orr-whole-1"
WITHOUT_NAMES_RULE = "orr-without-names-1"


def check_value(value: Any, safe: bool = True) -> None:
    if isinstance(value, dict):
        for key, child in value.items():
            if not isinstance(key, str):
                raise ValueError("JSON member names must be strings")
            check_value(key)
            check_value(child, safe)
    elif isinstance(value, list):
        for child in value:
            check_value(child, safe)
    elif isinstance(value, str):
        value.encode("utf-8")
    elif isinstance(value, (float, int)):
        if isinstance(value, float) and not math.isfinite(value):
            raise ValueError("non-finite JSON number")
        if safe and abs(value) > MAX_INT:
            raise ValueError("unsafe integer, use a string")
    elif value is not None:
        raise ValueError("not a JSON value")


def _unique(items: list[tuple[str, Any]]) -> Doc:
    obj: Doc = {}
    for key, value in items:
        if key in obj:
            raise ValueError(f"ORR-120 repeated key {key!r}")
        obj[key] = value
    return obj


class _Rounded(float):
    """A non-integer token that binary64 rounded to an integer."""


def _number(text: str) -> int | float:
    try:
        value = Decimal(text)
    except InvalidOperation as exc:
        raise ValueError("invalid number") from exc
    if not math.isfinite(float(value)):
        raise ValueError("non-finite JSON number")
    if value == value.to_integral_value():
        return int(value)
    return _Rounded(text) if float(value).is_integer() else float(value)


def parse(text: str | bytes, *, strict: bool = True) -> Any:
    """Load UTF-8 JSON. Use strict=False only to keep archival integers."""
    if isinstance(text, bytes):
        text = text.decode("utf-8")
    result = json.loads(text, object_pairs_hook=_unique, parse_float=_number)
    check_value(result, strict)
    return result


def objects(value: Any, path: str = "$") -> Iterator[tuple[str, Doc]]:
    """Visit ORR data, skipping opaque subtrees and separately validated records."""
    if isinstance(value, dict):
        if path.endswith((".ids", ".by_heat", ".by_session", ".by_round", ".orgs", ".class_divisions")):
            return
        yield path, value
        for k, v in value.items():
            if k.startswith("x-") or k in {
                "as_published",
                "extensions",
                "configuration",
                "originals",
                "changes",
                "operations",
                "parameters",
                "tests",
            }:
                continue
            yield from objects(v, f"{path}.{k}")
    elif isinstance(value, list):
        for i, v in enumerate(value):
            yield from objects(v, f"{path}[{i}]")


def _encode(v: Any) -> str:
    if isinstance(v, dict):
        keys = sorted(v, key=lambda k: k.encode("utf-16-be"))
        return "{" + ",".join(_encode(k) + ":" + _encode(v[k]) for k in keys) + "}"
    if isinstance(v, list):
        return "[" + ",".join(map(_encode, v)) + "]"
    if type(v) is int or isinstance(v, float):
        # Python's shortest round-trip digits with ECMAScript's notation cutoffs.
        f = float(v)
        if not f:
            return "0"
        digits = repr(f)
        if 1e-6 <= abs(f) < 1e21:
            return format(Decimal(digits), "f").removesuffix(".0")
        mantissa, exp = digits.split("e")
        return f"{mantissa}e{int(exp):+d}"
    return json.dumps(v, ensure_ascii=False, allow_nan=False)


def canonical(value: Any, *, strict: bool = True) -> str:
    """Use strict=False for the standalone RFC number vectors only."""
    check_value(value, strict)
    return _encode(value)


def fingerprint(value: Any) -> str:
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def _nfc(v: Any) -> Any:
    if isinstance(v, str):
        return unicodedata.normalize("NFC", v)
    if isinstance(v, dict):
        return _unique([(_nfc(k), _nfc(child)) for k, child in v.items()])
    if isinstance(v, list):
        return [_nfc(child) for child in v]
    return v


def without_names(race: Doc) -> Doc:
    check_value(race)
    if race.get("kind", "race") != "race":
        raise ValueError("expected race")
    result = {k: v for k, v in race.items() if k != "orr" and not k.startswith("x-")}
    keep = {"id", "type", "members", "divisions", "class_divisions", "handicap"}
    if "participants" in race:
        result["participants"] = [{k: v for k, v in p.items() if k in keep} for p in race["participants"]]
    return _nfc(result)


def equal(a: Any, b: Any) -> bool:
    """JSON equality. In Python True == 1, including inside lists."""
    if isinstance(a, bool) or isinstance(b, bool):
        return a is b
    if isinstance(a, dict):
        return isinstance(b, dict) and a.keys() == b.keys() and all(equal(a[k], b[k]) for k in a)
    if isinstance(a, list):
        return isinstance(b, list) and len(a) == len(b) and all(equal(x, y) for x, y in zip(a, b))
    return a == b
