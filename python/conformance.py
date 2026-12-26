"""Run the repository's JSON conformance data without the reference runner."""

from __future__ import annotations

import json
from collections import Counter
from collections.abc import Callable
from copy import deepcopy
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from typing import Any
from zipfile import ZipFile

from orr import read, validate
from orr.changes import Conflict, apply_changes, create_changes
from orr.collection import verify_collection
from orr.compact import upgrade
from orr.data import (
    WHOLE_RULE,
    WITHOUT_NAMES_RULE,
    Doc,
    canonical,
    equal,
    fingerprint,
    parse,
    without_names,
)
from orr.history import replay
from orr.links import Identities, duplicates, event_races, identity
from orr.schema import CHECKS, Report

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "conformance/inputs"


def fixture(name: str) -> Any:
    return json.loads((INPUT / (name + ".json")).read_bytes())


def codes(report: Report, full: bool = True) -> Doc:
    result = {
        "errors": sorted(e.code for e in report.errors),
        "warnings": sorted(e.code for e in report.warnings),
    }
    if full:
        result["valid"] = report.valid
    return result


def changes_case(data: Doc, case: Doc) -> Any:
    def records(key: str) -> list[Doc]:
        return deepcopy([data["records"][k] for k in case.get(key, [])])

    if "validate" in case:
        return validate(data["patches"][case["validate"]]).valid
    if "generate" in case:
        patch = data["patches"][case["patch"]]
        return create_changes(
            records("generate"), records("records"), patch["reason"], version=patch["orr"]
        )
    base = records("input")
    try:
        if "history" in case:
            return replay(
                {
                    "kind": "history",
                    "orr": "0.14",
                    "originals": base,
                    "changes": [data["patches"][k] for k in case["history"]],
                }
            )
        try:
            result = apply_changes(base, data["patches"][case["patch"]])
        except Conflict as exc:
            if hasattr(exc, "records"):
                raise AssertionError("failed group exposed records")
            return [exc.code]
        restored = apply_changes(result.records, result.inverse).records
        if not equal(sorted(restored, key=identity), sorted(base, key=identity)):
            raise AssertionError("inverse did not restore base")
        return restored if case.get("reverse") else result.records
    finally:
        if not equal(base, records("input")):
            raise AssertionError("input mutated")


def _refused(text: str, anonymous: bool = False) -> bool:
    try:
        value = parse(text)
        if anonymous:
            without_names(value)
    except ValueError:
        return True
    return False


def fingerprint_case(kind: str, v: Doc) -> Any:
    if kind == "files":
        return fingerprint(parse((ROOT / v["file"]).read_bytes()))
    if kind in ("refused", "without/refused"):
        return _refused(v["text"], kind.startswith("without"))
    if kind.startswith("without"):
        copy = without_names(v["record"])
        if kind == "without/base":
            return [copy, canonical(copy), fingerprint(copy)]
        return fingerprint(copy)
    raw = v["value"] if kind == "values" else json.loads(v["text"])
    text = canonical(raw, strict=False)
    data = [text, sha256(text.encode()).hexdigest()]
    if kind == "texts":
        data.append(not _refused(v["text"]))
    return data


def standings(settings: Doc, data: Doc) -> Doc:
    totals: Counter[str] = Counter()
    points = settings["points"]
    for r in data["rounds"]:
        for i, k in enumerate(r["order"]):
            score = points["by_position"][i] if i < len(points["by_position"]) else points["beyond"]
            totals[k] += score * r.get("weight", 1)
    return {
        "standings": [
            {
                "participant": k,
                "points": totals[k],
                "position": 1 + sum(value > totals[k] for value in totals.values()),
            }
            for k in sorted(totals, key=lambda k: (-totals[k], k))
        ]
    }


def archive_pair(races: list[Doc]) -> Doc:
    snapshots = []
    rows = []
    for i, r in enumerate(races):
        snap = {
            "event": r["event"]["id"],
            "fingerprint": fingerprint(r),
            "ids": r["event"].get("ids", {}),
            "participants": len(r["participants"]),
            "sessions": len(r.get("sessions", [])),
            "heats": sum(len(s.get("heats", [])) for s in r.get("sessions", [])),
            "lap_times": 0,
            "classifications": len(r["classifications"]),
        }
        if r.get("classes"):
            snap["classes"] = [c.get("name", c["id"]) for c in r["classes"]]
        snapshots.append(snap)
        rows.append({"id": str(i), "record": {"path": f"{i}.orr.json"}, "snapshot": snap})
    catalogue = {"orr": "0.9", "kind": "catalogue", "races": rows}
    return {
        "direct": codes(duplicates(races))["warnings"],
        "catalogue": codes(duplicates(snapshots))["warnings"],
        "catalogueValid": validate(catalogue).valid,
    }


def public_projection(race: Doc, reg: Doc, kind: str) -> Any:
    # Only the two conformance projections. Never publish this output.
    public = [r for r in reg["racers"] if not r.get("private")]
    if kind == "racers":
        keep = {"id", "name", "callsign", "title_form", "countries"}
        return [{k: v for k, v in r.items() if k in keep} for r in public]
    ids = Identities([race, reg])
    blocked = {r["id"] for r in reg["racers"] if r.get("private")}
    people = [
        p["id"] for p in race["participants"] if ids.racer(race["event"]["id"], p["id"]) not in blocked
    ]
    sources = race["event"]["sources"]
    public_sources = [s for s in sources if s.get("visibility") != "private"]
    withheld = {s.get("file") for s in sources if s.get("visibility") == "private"}
    race["event"]["sources"] = public_sources
    for t in race["classifications"]:
        if t.get("source") in withheld:
            t.pop("source", None)
        t["entries"] = [e for e in t["entries"] if e["participant"] in people]
    source = public_sources[0]
    return {
        "people": people,
        "positions": [e["position"] for e in race["classifications"][0]["entries"]],
        "sources": [s["url"] for s in public_sources],
        "archive": source["archive"],
        "archivedAt": source["archived_at"],
        "publicLicence": source["licence"],
        "hasWithheldCitation": any(f and f in json.dumps(race) for f in withheld),
    }


def pack(race: Doc, reg: Doc) -> Doc:
    header = {"orr": "0.14", "kind": "collection", "id": "fictional-collection", "files": []}
    buf = BytesIO()
    with ZipFile(buf, "w") as z:
        for name, d in (("race", race), ("registry", reg)):
            key = name + ".orr.json"
            data = json.dumps(d).encode()
            kind, id_ = identity(d)
            header["files"].append(
                {"path": key, "kind": kind, "id": id_, "sha256": sha256(data).hexdigest()}
            )
            z.writestr(key, data)
        z.writestr("collection.orr.json", json.dumps(header))
    records, report = verify_collection(buf.getvalue())
    report.require()
    return {"id": header["id"], "recordPaths": sorted(records), "warnings": codes(report)["warnings"]}


DIRECT = {
    "event-weekends",
    "upgrade-02-season",
    "upgrade-03-race",
    "upgrade-07-compact",
    "archive-08",
    "public-podiums-07-to-011",
    "held-speed-keeps-entries",
    "partial-field-09",
    "registry-08",
    "timezone-preserves-local-date",
    "standings-weighted",
    "standings-shared-with-zero-weight",
}


def expected_case(name: str) -> Any:
    """Reconstructed mutations are explicit here. No expected output is read by this function."""

    def verdict(d: Doc) -> Doc:
        return codes(validate(d))

    if name in ("organizer-and-editor", "incorrect-issuer", "saved-calculation", "repeated-input"):
        file = "open" if name in ("organizer-and-editor", "incorrect-issuer") else "ratings.leaderboard"
        d = json.loads((ROOT / "examples/harbor-archive" / (file + ".orr.json")).read_bytes())
        if name == "incorrect-issuer":
            d["event"]["designations"][1]["authority"] = "organizer"
        if name == "repeated-input":
            d["calculation"]["inputs"] *= 2
        return verdict(d)
    if name.startswith("event-"):
        docs = fixture("event-program")
        root = docs[0]
        if name == "event-empty":
            root["members"] = []
            return verdict(root)
        if name == "event-backward":
            root["date_end"] = "2025-01-01"
            return verdict(root)
        if name == "event-cycle":
            docs[1]["members"].append({"kind": "event", "id": root["id"]})
        if name == "event-repeat":
            root["members"].append({"kind": "race", "id": "sprint"})
        if name == "event-missing":
            docs.pop(2)
        if name == "event-weekends":
            return [identity(r)[1] for r in event_races(docs, root["id"])]
        try:
            event_races(docs, root["id"])
        except ValueError as error:
            return [str(error).split()[0]]
        return []
    if name.startswith("upgrade-"):
        return upgrade(
            fixture(
                {
                    "upgrade-02-season": "early-season",
                    "upgrade-03-race": "early-race",
                    "upgrade-07-compact": "compact-race",
                }[name]
                + ".orr"
            )
        )
    if name.startswith("public-podiums"):
        result = []
        for year in (2022, 2025):
            d = upgrade(fixture(f"world-games-{year}-podium.orr"))
            t = d["classifications"][0]
            people = {p["id"]: p["name"] for p in d["participants"]}
            result.append(
                {
                    "id": identity(d)[1],
                    "orr": d["orr"],
                    "coverage": t["evidence"]["results"]["coverage"],
                    "results": [[e["position"], people[e["participant"]]] for e in t["entries"]],
                }
            )
        return result
    if name.startswith("standings-"):
        d = fixture("season-points")
        return standings(d["parameters"], d["weighted" if name.endswith("weighted") else "shared"])
    race = fixture("archive.orr")
    e = race["event"]
    tables = race["classifications"]
    speed = tables[1]
    sources = e["sources"]
    reg = fixture("registry.orr")
    field = fixture("partial-field-09.orr")
    classes = [{"id": "open", "name": "Open"}, {"id": "pro", "name": "Pro"}]
    if name == "collection-pack-verify":
        return pack(race, reg)
    if name.startswith("public-copy"):
        return public_projection(race, reg, name.split("-")[-1])
    if name == "racers-merge-and-split":
        reg["merges"] = [
            {"from": "fictional:old", "into": reg["racers"][0]["id"], "reason": "Same fictional account"}
        ]
        reg["splits"] = [
            {
                "from": reg["racers"][0]["id"],
                "into": reg["racers"][1]["id"],
                "entries": reg["racers"][0]["entries"],
                "reason": "Temporary loan",
            }
        ]
        validate(reg).require()
        ids = Identities([reg])
        return {
            "redirects": [m for m in reg["merges"] if ids.redirects[m["from"]] == m["into"]],
            "reassigned": [
                {"race": r, "participant": p}
                for (r, p), (_, b) in ids.splits.items()
                if ids.racer(r, p) == b
            ],
        }
    if name.startswith("registry-"):
        if name == "registry-reversed-country":
            reg["racers"][0]["countries"][0]["to"] = "2020-01-01"
        if name == "registry-unknown-title-form":
            reg["racers"][0]["title_form"] = "unknown"
        return verdict(reg)
    if name.startswith("provider-id-"):
        other = deepcopy(field)
        other["event"]["id"] = "second"
        field["classes"] = classes[:1]
        if "absent" not in name:
            other["classes"] = classes[1:] if "disjoint" in name else classes
        return archive_pair([field, other])
    if name in {"system-id-repeat", "race-fingerprint-repeat", "catalogue-system-id-repeat"}:
        other = deepcopy(race)
        if name != "race-fingerprint-repeat":
            other["event"]["id"] = "second"
            other["event"]["ids"] = {"livefpv": e["ids"]["livefpv"]}
        return archive_pair([race, other])["catalogue" if name.startswith("catalogue") else "direct"]
    if name.endswith("-09"):
        if name == "empty-unassigned-session-09":
            field.update(classes=classes, sessions=[{"kind": "final", "id": "q", "heats": []}])
        elif name == "field-size-smaller-than-placed-09":
            field["field_size"] = 2
        elif name == "unnamed-participant-with-name-09":
            field["participants"][1]["name"] = "Kite"
        elif name == "supersedes-different-course-09":
            field["courses"] = [{"id": "a", "name": "A"}, {"id": "b", "name": "B"}]
            t = field["classifications"][0]
            t["course"] = "a"
            field["classifications"].append(dict(t, id="revised", course="b", supersedes=t["id"]))
        elif name != "partial-field-09":
            raise KeyError(name)
        return verdict(field)
    if name == "archive-08":
        return verdict(race)
    if name == "held-speed-keeps-entries":
        r = read(json.dumps(race))
        t = r["classifications"][1]
        return {
            "published": t["published"],
            "comparable": t["comparable"],
            "participants": len(r["participants"]),
            "fieldSize": r["field_size"],
            "marks": [row["mark"] for row in t["entries"]],
        }
    if name == "timezone-preserves-local-date":
        ev = read(json.dumps(race))["event"]
        return {k: ev[k] for k in ("date", "timezone")}
    if name == "system-id-key":
        e["ids"]["Bad-Key"] = "7"
    elif name == "field-size-without-evidence":
        del race["evidence"]
    elif name == "held-speed-without-reason":
        del speed["reason"]
    elif name == "invalid-archive-url":
        sources[0]["archive"] = "ftp://example.org/results"
    elif name == "archived-at-needs-url":
        del sources[0]["archive"]
    elif name == "unknown-source-visibility":
        sources[0]["visibility"] = "unknown"
    elif name == "cancelled-with-results":
        e["status"] = "cancelled"
    elif name == "postponed-with-date":
        e.update(status="postponed", postponed_to="2026-03-22")
        race["classifications"] = []
    elif name == "postponed-session-with-results":
        race["sessions"][1]["standings"] = tables[0]["entries"]
    elif name == "exhibition-with-evidence":
        e["status"] = "exhibition"
    elif name == "copied-classification":
        race["classes"] = classes
        tables[0]["class"] = "open"
        tables.append(dict(tables[0], id="copy", **{"class": "pro"}))
        del race["sessions"]
    elif name == "empty-race-and-session":
        race.update(classifications=[], sessions=[{"id": "empty", "kind": "race"}])
    elif name == "timezone-iana-name":
        e["timezone"] = "No/Such_Zone"
    else:
        raise KeyError(name)
    return verdict(race)


def run() -> int:
    counts = Counter()
    failures = []
    seen = set()

    def check(group: str, key: str, expected: Any, execute: Callable[[], Any]) -> None:
        try:
            value = execute()
            ok = equal(value, expected)
            if not ok:
                failures.append((group, key, f"expected {expected!r}, got {value!r}"))
        except Exception as exc:  # noqa: BLE001 - continue after any failed case
            ok = False
            failures.append((group, key, f"{type(exc).__name__} {exc}"))
        counts[group, ok] += 1
        print("PASS" if ok else "FAIL", group, key)

    def record(x: Any) -> None:
        if isinstance(x, dict):
            for v in x.values():
                record(v)
        elif isinstance(x, list):
            for v in x:
                record(v)
        elif isinstance(x, str) and x in CHECKS:
            seen.add(x)

    for k, v in fixture("checks")["cases"].items():
        want = {s: v[s] for s in ("errors", "warnings")}
        record(want)
        check("checks", k, want, lambda v=v: codes(validate(v["record"]), False))
    data = fixture("changes")
    for k, v in data["cases"].items():
        if "generate" in v:
            want = data["patches"][v["patch"]]
        elif "validate" in v:
            want = v["valid"]
        else:
            want = v.get("conflicts", [data["records"][r] for r in v.get("records", [])])
        check("changes", k, want, lambda v=v, data=data: changes_case(data, v))
    data = fixture("fingerprints")
    anon = data["without_names"]
    check(
        "fingerprints",
        "rules",
        data["rules"],
        lambda: {"whole": WHOLE_RULE, "without_names": WITHOUT_NAMES_RULE},
    )
    check("fingerprints", "without/rule", anon["rule"], lambda: WITHOUT_NAMES_RULE)
    for group in (
        "values",
        "texts",
        "refused",
        "files",
        "without/base",
        "without/same",
        "without/different",
        "without/refused",
    ):
        rows = (
            [anon["base"]]
            if group == "without/base"
            else anon[group.split("/")[1]]
            if group.startswith("without/")
            else data[group]
        )
        for row in rows:
            if group.endswith("refused"):
                want = True
            elif group in ("values", "texts", "without/base"):
                want = [row[k] for k in ("covered", "canonical", "fingerprint", "strict") if k in row]
            else:
                want = row["fingerprint"]
            key = group + "/" + row.get("name", row.get("file", "base"))
            check("fingerprints", key, want, lambda group=group, row=row: fingerprint_case(group, row))
    for name, want in json.loads((ROOT / "conformance/expected.json").read_bytes()).items():
        record(want)
        check(
            "direct" if name in DIRECT else "reconstructed",
            name,
            want,
            lambda name=name: expected_case(name),
        )
    for group in sorted({g for g, _ in counts}):
        print(group, counts[group, True], "/", counts[group, True] + counts[group, False])
    total = sum(counts.values())
    print(f"Total {total - len(failures)}/{total}")
    print("No expected code:", *sorted(CHECKS.keys() - seen))
    for group, k, detail in failures:
        print(group, k, detail)
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(run())
