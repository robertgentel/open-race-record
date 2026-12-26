"""Offline collection verification. No archive extraction or network requests."""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Mapping
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import BadZipFile, ZipFile

from .data import Doc, fingerprint, objects, parse
from .history import legacy_snapshots
from .links import Identities, duplicates, identity, references
from .schema import Report
from .validate import validate

MANIFEST = "collection.orr.json"
SECTIONS = {
    "participants",
    "classes",
    "courses",
    "sessions",
    "progressions",
    "brackets",
    "classifications",
    "protests",
    "rulings",
    "ratings",
    "organizations",
}
LIMIT = 64 * 1024 * 1024
Source = str | Path | bytes | Mapping[str, bytes]


def safe(path: str) -> bool:
    return (
        not any(c in path for c in ("\\", ":"))
        and not any(ord(c) < 32 for c in path)
        and all(piece not in ("", ".", "..") for piece in path.split("/"))
    )


def manifest(doc: Doc, out: Report) -> None:
    seen = {MANIFEST}
    subjects = set()
    files = {m.get("path"): m for m in doc["files"] if "path" in m}
    minor = int(doc["orr"].split(".")[1])
    for i, m in enumerate(doc["files"]):
        path = m.get("path", m.get("url"))
        kind = m["kind"]
        invalid = path in seen or ("path" in m and not safe(path))
        if kind == "history":
            subject = files.get(m["for"], {})
            invalid |= (
                m["for"] in subjects
                or subject.get("kind") not in {"race", "event", "racers", "season"}
                or subject.get("id") != m.get("id")
            )
            subjects.add(m["for"])
        if kind == "evidence":
            invalid |= minor < 10 or path.endswith(".orr.json")
        if kind == "part":
            invalid |= minor < 6 and doc["layout"] == "meet"
        if invalid:
            out.add(106, f"$.files[{i}]", path)
        seen.add(path)
    absent = [r["event"] for r in doc.get("missing_races", [])]
    if len(set(absent)) != len(absent) or set(absent) & {
        m.get("id") for m in doc["files"] if m["kind"] == "race"
    }:
        out.add(106, "$.missing_races")


def _read_files(source: Source) -> dict[str, bytes]:
    if isinstance(source, (str, Path)):
        path = Path(source)
        if path.is_file() and path.name != MANIFEST:
            if path.stat().st_size > LIMIT:
                raise ValueError("archive too large")
            return _read_files(path.read_bytes())
        root = (path if path.is_dir() else path.parent).resolve(strict=True)

        def get(name: str) -> bytes:
            resolved = (root / name).resolve(strict=True)
            if not resolved.is_relative_to(root) or not resolved.is_file():
                raise ValueError(f"unsafe file {name}")
            with resolved.open("rb") as f:
                return f.read(LIMIT + 1)

        header = get(MANIFEST)
        manifest_doc = _header(header)
        files = {MANIFEST: header}
        size = len(header)
        pending = [("", m) for m in manifest_doc["files"]]
        while pending:
            prefix, m = pending.pop()
            if "path" not in m:
                raise ValueError("offline verification requires local files")
            name = prefix + m["path"]
            if name in files or len(files) >= 4096:
                raise ValueError(f"overlapping or excessive members at {name}")
            files[name] = get(name)
            if m["kind"] == "collection" and name.endswith("/" + MANIFEST):
                child = _header(files[name])
                pending.extend((name[: -len(MANIFEST)], row) for row in child["files"])
            size += len(files[name])
            if size > LIMIT:
                raise ValueError("collection too large")
        return files
    if isinstance(source, bytes):
        with ZipFile(BytesIO(source)) as archive:
            entries = [x for x in archive.infolist() if not x.is_dir()]
            if len(entries) > 4096 or sum(x.file_size for x in entries) > LIMIT:
                raise ValueError("ZIP exceeds collection limits")
            if len({x.filename for x in entries}) != len(entries) or any(
                not safe(x.filename) for x in entries
            ):
                raise ValueError("duplicate or unsafe ZIP member")
            return {x.filename: archive.read(x) for x in entries}
    if len(source) > 4096 or sum(map(len, source.values())) > LIMIT:
        raise ValueError("collection exceeds limits")
    return dict(source)


def _header(raw: bytes) -> Doc:
    if len(raw) > LIMIT:
        raise ValueError("manifest too large")
    doc = parse(raw)
    if not isinstance(doc, dict) or doc.get("kind") != "collection":
        raise ValueError("expected a collection manifest")
    validate(doc).require()
    if len(doc["files"]) > 4095:
        raise ValueError("too many members")
    return doc


def _meet(header: Doc, parts: dict[str, Doc]) -> Doc:
    race = parts["event.orr.json"]
    if set(race) & SECTIONS:
        raise ValueError("array section in header")
    count: Counter[str] = Counter()
    heats = []
    split = header.get("partition") == "heat"
    for m in header["files"]:
        name, section = m["path"], m["section"]
        value = parts[name]
        count[section] += 1
        if section == "event" and name == "event.orr.json":
            continue
        if section == "heats" and split:
            heats.append((name, m["session"], m["heat"]))
            continue
        if (
            section not in SECTIONS
            or name != f"{section}/{count[section]}.orr.json"
            or not isinstance(value, list)
            or (section != "sessions" and count[section] > 1)
        ):
            raise ValueError(f"invalid meet part {name}")
        race.setdefault(section, []).extend(value)
    if count["event"] != 1 or count["participants"] != 1:
        raise ValueError("missing required meet sections")
    expected = []
    if split:
        for i, s in enumerate(race.get("sessions", []), 1):
            if "heats" in s:
                raise ValueError("inline heats in heat partition")
            if "heat_ids" not in s:
                continue
            s["heats"] = []
            for j, key in enumerate(s.pop("heat_ids"), 1):
                name = f"sessions/{i}/heats/{j}.orr.json"
                expected.append((name, s["id"], key))
                heat = parts[name]
                if heat["id"] != key:
                    raise ValueError(f"wrong heat at {name}")
                s["heats"].append(heat)
    if expected != heats:
        raise ValueError("missing, unordered or extra heat parts")
    return race


def _registry(header: Doc, parts: dict[str, Doc]) -> Doc:
    doc = parts["registry.orr.json"]
    if set(doc) & {"racers", "merges", "splits", "ratings"}:
        raise ValueError("array section in registry header")
    sections = doc.pop("sections")
    ids = doc.pop("racer_ids")
    rows = {}
    actual = []
    for m in header["files"]:
        name, section = m["path"], m["section"]
        value = parts[name]
        if section == "registry" and name == "registry.orr.json":
            continue
        if section in {"merges", "splits", "ratings"} and name == section + ".orr.json":
            doc[section] = value
            actual.append(section)
            continue
        if section != "racers":
            raise ValueError(f"unknown registry part {name}")
        bucket = header["partition"] == "bucket"
        racers = value if bucket else [value]
        keys = [r["id"] for r in racers]
        if not keys or keys != sorted(keys, key=lambda k: k.encode("utf-16-be")):
            raise ValueError(f"bad bucket order {name}")
        for r in racers:
            digest = fingerprint(r["id"])[: 2 if bucket else 64]
            if name != f"racers/{digest}.orr.json" or r["id"] in rows:
                raise ValueError(f"bad racer address {name}")
            rows[r["id"]] = r
    if sorted(actual) != sorted(sections) or sorted(ids) != sorted(rows):
        raise ValueError("registry section or ID mismatch")
    doc["racers"] = [rows[k] for k in ids]
    return doc


def _verify(source: Source, depth: int, budget: list[int]) -> tuple[dict[str, Doc], Report]:
    if depth > 16:
        raise ValueError("excessive collection nesting")
    files = _read_files(source)
    budget[0] -= sum(map(len, files.values()))
    if budget[0] < 0:
        raise ValueError("nested collections exceed byte limit")
    head = _header(files[MANIFEST])
    records = {}
    out = Report()
    histories = []
    for m in head["files"]:
        if "path" not in m:
            raise ValueError("offline verification requires local files")
        path = m["path"]
        raw = files[path]
        if sha256(raw).hexdigest() != m["sha256"]:
            raise ValueError(f"{path} SHA-256 mismatch")
        if m["kind"] == "evidence":
            continue
        if m["kind"] == "collection":
            child: Source = raw
            if path.endswith("/" + MANIFEST):
                prefix = path[: -len(MANIFEST)]
                child = {k[len(prefix) :]: v for k, v in files.items() if k.startswith(prefix)}
                budget[0] += sum(map(len, child.values()))
            if m.get("id") and _header(_read_files(child)[MANIFEST]).get("id") != m["id"]:
                raise ValueError(f"{path} wrong nested collection")
            nested, findings = _verify(child, depth + 1, budget)
            findings.require()
            records.update({f"{path}/{k}": v for k, v in nested.items()})
            continue
        doc = parse(raw)
        if m["kind"] == "history":
            histories.append((m, doc))
            continue
        if m["kind"] != "part":
            try:
                validate(doc).require()
                if doc.get("kind", "race") != m["kind"] or (
                    "id" in m and identity(doc, manifest=True)[1] != m["id"]
                ):
                    raise ValueError("wrong kind or ID")
                if m["kind"] == "rules" and doc["version"] != m["version"]:
                    raise ValueError("wrong rules edition")
                if int(doc["orr"].split(".")[1]) > int(head["orr"].split(".")[1]):
                    raise ValueError("member newer than collection")
            except ValueError as exc:
                raise ValueError(f"{path} {exc}") from exc
        records[path] = doc
    if "layout" in head:
        meet = head["layout"] == "meet"
        doc = (_meet if meet else _registry)(head, records)
        validate(doc).require()
        if (
            doc["orr"] != head["orr"]
            or (doc["event"]["id"] if meet else doc.get("id")) != head.get("id")
            or doc.get("kind", "race") != ("race" if meet else "racers")
        ):
            raise ValueError("assembled identity or version mismatch")
        records = {MANIFEST: doc}
    for m, trail in histories:
        legacy_snapshots(records[m["for"]], trail, m["head"])
    docs = list(records.values())
    for doc in docs:
        if doc.get("kind") == "event":
            from .links import event_races

            event_races(docs, doc["id"])
    out.warnings.extend(duplicates(d for d in docs if d.get("kind", "race") == "race").warnings)
    return records, out


def verify_collection(source: Source) -> tuple[dict[str, Doc], Report]:
    """Raise ValueError for a broken package. Return originals and nonfatal findings."""
    try:
        return _verify(source, 0, [LIMIT])
    except (KeyError, IndexError, TypeError, AttributeError, BadZipFile, RuntimeError, OSError) as exc:
        raise ValueError(f"bad collection member or missing field {exc}") from exc


def audit(
    records: Mapping[str, Doc], *, missing: tuple[str, ...] = (), evidence: Mapping[str, str] | None = None
) -> Report:
    """Additional checks on verified current documents, independent of byte integrity."""
    docs = list(records.values())
    out = references(docs)
    for issue in Identities(docs).conflicts:
        out.add("identity", "$", str(issue))
    pool = defaultdict(list)
    for doc in docs:
        try:
            kind, key = identity(doc, manifest=True)
        except ValueError:
            continue
        if kind == "rules":
            key = (key, doc["version"])
        pool[kind, key].append(doc)
        if len(pool[kind, key]) > 1:
            out.add("ambiguous", "$", str((kind, key)))

    def pin(kind: str, key: object, path: str, digest: str | None = None) -> Doc | None:
        targets = pool[kind, key]
        if not targets:
            out.add("missing", path, str((kind, key)))
        elif len(targets) == 1:
            if digest and fingerprint(targets[0]) != digest:
                out.add("unresolved", path, "content fingerprint differs")
            return targets[0]
        return None

    for file, doc in records.items():
        for x in doc.get("calculation", {}).get("inputs", []):
            pin(x["kind"], x["id"], file, x["fingerprint"])
        for x in doc.get("calculation", {}).get("rules", []):
            pin("rules", (x["id"], x["version"]), file, x["content"])
        for path, x in objects(doc):
            if isinstance(x.get("rule_ref"), dict):
                rule = x["rule_ref"]
                pin("rules", (rule["id"], rule["version"]), file + path, rule["content"])
            if evidence is not None and isinstance(x.get("file"), str):
                name = x["file"]
                if name not in evidence or ("sha256" in x and x["sha256"] != evidence[name]):
                    out.add("unresolved", file + path, name)
        if doc.get("kind") == "season":
            for r in doc["rounds"]:
                if "event" not in r or r["event"] in missing:
                    continue
                race = pin("race", r["event"], file)
                if race:
                    for select in r.get("results", []):
                        for k in ("session", "classification"):
                            if k not in select:
                                continue
                            rows = race.get(k + "s", [])
                            target = next((s for s in rows if s["id"] == select[k]), None)
                            if not target:
                                out.add("missing", file, select[k])
                            elif (
                                target.get("division") != select.get("division")
                                or (
                                    "class" in target
                                    and target["class"] != select.get("source_class", select["class"])
                                )
                                or (
                                    k == "classification"
                                    and (
                                        target["kind"] not in {"finish", "official"}
                                        or target.get("scope", "participant") != "participant"
                                        or any(s.get("supersedes") == target["id"] for s in rows)
                                    )
                                )
                                or (k == "session" and not target.get("standings"))
                            ):
                                out.add("unresolved", file, select[k])
        if doc.get("kind") == "interpretation" and "race" in doc["about"]:
            pin("race", doc["about"]["race"], file, doc["about"].get("content"))
        if doc.get("kind") == "catalogue":
            for r in doc["races"]:
                rec = r.get("record", {})
                snap = r.get("snapshot", {})
                if "path" in rec:
                    target = records.get(rec["path"])
                    if not target or target.get("kind", "race") != "race":
                        out.add("missing", file, rec["path"])
                    elif snap and (
                        identity(target)[1] != snap["event"] or fingerprint(target) != snap["fingerprint"]
                    ):
                        out.add("unresolved", file, rec["path"])
                elif snap:
                    pin("race", snap["event"], file, snap["fingerprint"])
    return out
