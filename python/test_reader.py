"""Independent checks for boundaries that a single happy-path vector cannot cover."""

from __future__ import annotations

import json
import unittest
from copy import deepcopy
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from orr import read, validate
from orr.changes import Conflict, apply_changes, create_changes
from orr.collection import audit, verify_collection
from orr.compact import upgrade
from orr.data import Doc, equal, fingerprint, parse
from orr.history import legacy_snapshots, replay
from orr.links import Identities, event_races, references

ROOT = Path(__file__).resolve().parents[1]
RACE = {
    "orr": "0.14",
    "event": {"id": "r"},
    "participants": [{"id": "x", "callsign": "A"}],
    "classifications": [
        {"id": "f", "kind": "finish", "published": True, "entries": [{"participant": "x", "position": 1}]}
    ],
}
BOARD = {"orr": "0.14", "results": [{"name": "A", "position": 1}, {"name": "A", "status": "dns"}]}


def patch(*operations: Doc) -> Doc:
    return {
        "orr": "0.14",
        "kind": "changes",
        "reason": "correction",
        "by": "Clerk",
        "at": "2026-06-01T01:00:00Z",
        "operations": [{"race": "r", **x} for x in operations],
    }


def archive(data: dict[str, tuple[Doc, Doc]], **metadata: object) -> dict[str, bytes]:
    files = {}
    members = []
    for path, (info, doc) in data.items():
        raw = json.dumps(doc).encode()
        files[path] = raw
        members.append(dict(info, path=path, sha256=sha256(raw).hexdigest()))
    manifest = {"orr": "0.14", "kind": "collection", "id": "r", "files": members, **metadata}
    files["collection.orr.json"] = json.dumps(manifest).encode()
    return files


class Reading(unittest.TestCase):
    def test_examples(self) -> None:
        for f in (ROOT / "examples").rglob("*.orr.json"):
            with self.subTest(f=f):
                read(f.read_bytes())

    def test_parse(self) -> None:
        for raw in (b'{"a":0,"a":1}', b'{"x":NaN}', b'["\\udfff"]', b"1e21", b"\xff"):
            with self.assertRaises(ValueError):
                parse(raw)
        for raw in (
            "[]",
            '{"orr":"0.15","event":{"id":"r"},"participants":[]}',
            '{"orr":"0.14","kind":"finish"}',
        ):
            with self.assertRaises(ValueError):
                read(raw)
        rounded = parse(json.dumps(RACE).replace('"position": 1', '"position": 1.00000000000000001'))
        self.assertEqual([x.code for x in validate(rounded).warnings], ["ORR-037"])

    def test_compact(self) -> None:
        doc = read(json.dumps(dict(BOARD, note="board", evidence={"results": {"coverage": "partial"}})))
        self.assertEqual(doc["event"], {"id": "local", "note": "board"})
        self.assertEqual([p["id"] for p in doc["participants"]], ["p1", "p2"])
        t = doc["classifications"][0]
        self.assertFalse(t["published"])
        self.assertNotIn("position", t["entries"][1])
        self.assertEqual(t["evidence"]["results"]["coverage"], "partial")
        self.assertFalse(
            validate(dict(BOARD, results=[dict(r, ref="club:1") for r in BOARD["results"]])).valid
        )

    def test_legacy(self) -> None:
        d = {
            "orr": "0.4",
            "kind": "season",
            "series": {"id": "cup", "name": "Cup"},
            "season": {"id": "one"},
            "rounds": [],
        }
        self.assertEqual(read(json.dumps(d)), d)
        self.assertEqual(upgrade(d)["calendar"], d["series"])
        self.assertFalse(validate(dict(d, calendar=d["series"])).valid)

    def test_consistency(self) -> None:
        doc = deepcopy(RACE)
        doc["classifications"][0]["entries"][0].update(laps=[10, 11], total_time=5)
        result = validate(doc)
        self.assertTrue(result.valid)
        self.assertFalse(result.consistent)
        self.assertEqual(read(json.dumps(doc)), doc)

    def test_extension(self) -> None:
        doc = dict(RACE, **{"x-extra": {"participant": "missing", "date": "impossible", "x-inside": True}})
        doc["extensions"] = {"x-extra": {"about": "opaque", "schema": {"type": "object"}}}
        self.assertTrue(validate(doc).consistent)
        self.assertEqual(read(json.dumps(doc)), doc)
        doc["extensions"]["x-extra"]["schema"] = {"$ref": "https://example.org/no-fetch"}
        self.assertEqual(validate(doc).errors[0].code, "ORR-071")

    def test_references(self) -> None:
        entry = {"orr": "0.14", "kind": "entries", "event": "r", "entries": [{"participant": "y"}]}
        self.assertEqual(references([RACE, entry]).errors[0].code, "ORR-061")
        event = {
            "orr": "0.14",
            "kind": "event",
            "id": "r",
            "name": "Event",
            "members": [{"kind": "race", "id": "r"}],
        }
        self.assertEqual(event_races([RACE, event], "r"), [RACE])
        with self.assertRaisesRegex(ValueError, "ORR-103"):
            event_races([RACE, RACE, event], "r")
        self.assertFalse(references([event]).valid)
        self.assertTrue(references([event], partial=True).valid)

    def test_alternative_inputs(self) -> None:
        r = json.loads((ROOT / "conformance/inputs/archive.orr.json").read_bytes())
        r["event"]["sources"][0]["archive"] = "https://user@example.org/path"
        self.assertEqual([x.code for x in validate(r).errors], ["ORR-094"])
        registry = json.loads((ROOT / "conformance/inputs/registry.orr.json").read_bytes())
        registry["racers"].append({"id": "fictional:three"})
        registry["splits"] = [
            {
                "from": "fictional:one",
                "into": "fictional:three",
                "reason": "loan",
                "entries": registry["racers"][0]["entries"],
            }
        ]
        self.assertEqual(Identities([r, registry]).racer(r["event"]["id"], "p1"), "fictional:three")


class Editing(unittest.TestCase):
    def test_guards(self) -> None:
        self.assertFalse(equal([{"a": True}], [{"a": 1}]))
        self.assertTrue(equal({"a": 1, "b": []}, {"b": [], "a": 1.0}))
        d = {**RACE, "x-data": {"0": None, "__proto__": True}}
        p = patch(
            {"op": "test", "path": ["x-data", "0"], "before": None},
            {"op": "replace", "path": ["x-data", "__proto__"], "before": True, "value": False},
        )
        result = apply_changes([d], p)
        self.assertEqual(apply_changes(result.records, result.inverse).records, [d])
        p["operations"][0]["path"] = ["participants", "0"]
        with self.assertRaisesRegex(Conflict, "invalid"):
            apply_changes([d], p)

    def test_rollback(self) -> None:
        d = deepcopy(RACE)
        add = {"op": "add", "path": ["note"], "value": "corrected"}
        for op, code in [
            ({"op": "remove", "path": ["missing"], "before": None}, "missing"),
            ({"op": "remove", "path": ["note"], "before": "corrected"}, "unchanged"),
            ({"op": "remove", "path": ["participants"], "before": d["participants"]}, "invalid"),
            ({"op": "replace", "path": ["event", "id"], "before": "r", "value": "other"}, "identity"),
            ({"op": "test", "path": ["note"], "before": "old"}, "stale"),
            (add, "already-applied"),
        ]:
            with self.assertRaises(Conflict) as caught:
                apply_changes([d], patch(add, op))
            self.assertEqual(caught.exception.code, code)
            self.assertEqual(d, RACE)

    def test_inverse_keeps_later_edit(self) -> None:
        updated = deepcopy(RACE)
        updated["participants"][0]["callsign"] = "B"
        applied = apply_changes([RACE], create_changes([RACE], [updated], "correct"))
        applied.records[0]["x-elsewhere"] = "keep"
        self.assertEqual(
            apply_changes(applied.records, applied.inverse).records, [dict(RACE, **{"x-elsewhere": "keep"})]
        )

    def test_reorder(self) -> None:
        d = read(
            json.dumps(
                dict(BOARD, id="r", results=[{"name": n, "position": p} for n, p in zip("ABC", [1, 1, 4])])
            )
        )
        op = {
            "op": "reorder",
            "classification": "finish",
            "before": ["p1", "p2", "p3"],
            "value": ["p3", "p1", "p2"],
        }
        result = apply_changes([d], patch(op))
        rows = result.records[0]["classifications"][0]["entries"]
        self.assertEqual([r["position"] for r in rows], [1, 1, 4])
        self.assertEqual([r["participant"] for r in rows], op["value"])
        self.assertEqual(apply_changes(result.records, result.inverse).records, [d])

    def test_history(self) -> None:
        a = patch({"op": "add", "path": ["note"], "value": "first"})
        b = patch({"op": "replace", "path": ["note"], "before": "first", "value": "last"})
        b["at"] = "2020-01-01T00:00:00Z"
        h = {"orr": "0.14", "kind": "history", "originals": [RACE], "changes": [a, b]}
        self.assertEqual(replay(h)[0]["note"], "last")
        a["id"] = b["id"] = "repeat"
        self.assertFalse(validate(h).valid)
        del b["id"]
        b["operations"][0]["before"] = "stale"
        self.assertFalse(validate(h).valid)
        self.assertNotIn("note", h["originals"][0])

    def test_archival_number(self) -> None:
        n = 2**53 + 1
        d = {**RACE, "x-num": n}
        p = patch({"op": "replace", "path": ["x-num"], "before": n, "value": 0})
        with self.assertRaisesRegex(Conflict, "invalid"):
            apply_changes([d], p)
        h = {"orr": "0.14", "kind": "history", "originals": [d], "changes": [p]}
        self.assertEqual(replay(h)[0]["x-num"], 0)
        p["operations"][0]["before"] -= 1
        self.assertFalse(validate(h).valid)


class Collection(unittest.TestCase):
    def test_archive(self) -> None:
        data = archive({"r.orr.json": ({"kind": "race", "id": "r"}, RACE)})
        self.assertEqual(list(verify_collection(data)[0].values()), [RACE])
        data["r.orr.json"] += b" "
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            verify_collection(data)
        for name in ("../r", "/root", "a//b", "a\\b", "C:/file"):
            with self.assertRaises(ValueError):
                verify_collection(archive({name: ({"kind": "race"}, RACE)}))
        with self.assertRaises(ValueError):
            verify_collection(archive({"x": ({"kind": "entries"}, RACE)}))
        with self.assertRaises(ValueError):
            verify_collection(archive({"x": ({"kind": "race", "id": "other"}, RACE)}))

    def test_nested(self) -> None:
        child = archive({"r.orr.json": ({"kind": "race", "id": "r"}, RACE)})
        event = {
            "orr": "0.14",
            "kind": "event",
            "id": "cup",
            "name": "Cup",
            "members": [{"kind": "race", "id": "r"}],
        }
        data = archive(
            {
                "folder/collection.orr.json": (
                    {"kind": "collection", "id": "r"},
                    parse(child["collection.orr.json"]),
                ),
                "event.orr.json": ({"kind": "event"}, event),
            }
        )
        data["folder/r.orr.json"] = child["r.orr.json"]
        buf = BytesIO()
        with ZipFile(buf, "w") as z:
            for name, raw in data.items():
                z.writestr(name, raw)
        self.assertEqual(len(verify_collection(buf.getvalue())[0]), 2)
        with self.assertRaisesRegex(ValueError, "103"):
            verify_collection(archive({"event.orr.json": ({"kind": "event"}, event)}))

    def test_meet(self) -> None:
        def part(name: str) -> Doc:
            return {"kind": "part", "section": name}

        data = archive(
            {
                "event.orr.json": (part("event"), {"orr": "0.14", "event": RACE["event"]}),
                "participants/1.orr.json": (part("participants"), RACE["participants"]),
                "sessions/1.orr.json": (part("sessions"), [{"id": "s", "kind": "race", "heat_ids": ["h"]}]),
                "sessions/1/heats/1.orr.json": (
                    dict(part("heats"), session="s", heat="h"),
                    {"id": "h", "entries": [{"participant": "x", "position": 1}]},
                ),
            },
            layout="meet",
            partition="heat",
        )
        records, _ = verify_collection(data)
        self.assertEqual(records["collection.orr.json"]["sessions"][0]["heats"][0]["id"], "h")

    def test_registry(self) -> None:
        header = {"orr": "0.14", "kind": "racers", "id": "r", "racer_ids": ["club:1"], "sections": []}
        data = archive(
            {
                "registry.orr.json": ({"kind": "part", "section": "registry"}, header),
                "racers/00.orr.json": ({"kind": "part", "section": "racers"}, [{"id": "club:1"}]),
            },
            layout="registry",
            partition="bucket",
        )
        self.assertEqual(verify_collection(data)[0]["collection.orr.json"]["racers"], [{"id": "club:1"}])

    def test_pins(self) -> None:
        docs = {p.name: read(p.read_bytes()) for p in (ROOT / "examples/harbor-archive").glob("*.orr.json")}
        self.assertTrue(audit(docs).valid)
        docs["open.orr.json"]["note"] = "amendment"
        self.assertFalse(audit(docs).valid)

    def test_legacy_chain(self) -> None:
        base = dict(RACE, orr="0.10")
        result = dict(base, note="later")
        entry = {
            "by": "clerk",
            "reason": "note",
            "action": "add",
            "at": "2020-01-01T00:00:00Z",
            "changes": [{"path": ["note"], "restore": []}],
        }
        head = fingerprint({"parent": fingerprint(base), "entry": entry, "content": fingerprint(result)})
        trail = {
            "kind": "history",
            "orr": "0.10",
            "version": 1,
            "base": fingerprint(base),
            "revisions": [dict(entry, id=head)],
        }
        self.assertEqual(legacy_snapshots(result, trail, head)[fingerprint(base)], base)
        with self.assertRaises(ValueError):
            legacy_snapshots(result, trail, "0" * 64)


if __name__ == "__main__":
    unittest.main()
