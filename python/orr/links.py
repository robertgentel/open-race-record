"""Typed references. Local names and participant IDs never identify racers across races."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable

from .compact import expand
from .data import Doc, canonical, fingerprint
from .other import link, terminal
from .schema import Report

Key = tuple[str, str]
Occurrence = tuple[str, str]


def identity(doc: Doc, *, manifest: bool = False) -> Key:
    kind = doc.get("kind", "race")
    key = doc.get("id")
    if kind == "race":
        key = doc.get("event", {}).get("id", key)
    elif kind == "entries":
        key = doc["event"]
    elif kind == "profile":
        key = doc["participant"].get("ref") or doc["participant"].get("id")
    elif kind == "season":
        parts = [(doc.get("calendar") or doc["series"])["id"], doc["season"]["id"]]
        key = "/".join(parts) if manifest else canonical(parts)
    elif kind == "interpretation" and not manifest:
        key = key or doc["about"].get("race")
    if not isinstance(key, str) or not key.strip():
        raise ValueError(f"{kind} has no explicit identity")
    return kind, key


def full(race: Doc) -> Doc:
    return expand(race) if "results" in race else race


def event_races(records: Iterable[Doc], root: str, *, partial: bool = False) -> list[Doc]:
    """Resolve exactly one event. Return original race documents in program order."""
    pool: dict[Key, list[Doc]] = defaultdict(list)
    for doc in records:
        if doc.get("kind", "race") in {"event", "race"}:
            pool[identity(doc)].append(doc)
    seen = set()
    active = set()
    result = []
    # Leave markers keep paths separate without a Python recursion limit.
    stack = [(("event", root), False)]
    while stack:
        key, leave = stack.pop()
        if leave:
            active.remove(key)
        elif key in active:
            raise ValueError(f"ORR-101 event cycle at {key}")
        elif key in seen:
            raise ValueError(f"ORR-102 repeated member {key}")
        else:
            seen.add(key)
            if not pool[key] and partial and key != ("event", root):
                continue
            if len(pool[key]) != 1:
                raise ValueError(f"ORR-103 {key} has {len(pool[key])} targets")
            doc = pool[key][0]
            if key[0] == "race":
                result.append(doc)
            else:
                active.add(key)
                stack.append((key, True))
                stack.extend(((m["kind"], m["id"]), False) for m in reversed(doc.get("members", [])))
    return result


class Identities:
    """Index merges, original links and occurrence-specific reassignments."""

    def __init__(self, records: Iterable[Doc]):
        self.redirects: dict[str, str] = {}
        self.links: dict[Occurrence, set[str]] = defaultdict(set)
        self.splits: dict[Occurrence, tuple[str, str]] = {}
        self.conflicts: set[tuple] = set()
        for doc in records:
            if doc.get("kind", "race") == "race":
                event = identity(doc)[1]
                for p in full(doc)["participants"]:
                    if "ref" in p:
                        self.links[event, p["id"]].add(p["ref"])
            if doc.get("kind") != "racers":
                continue
            for m in doc.get("merges", []):
                if self.redirects.setdefault(m["from"], m["into"]) != m["into"]:
                    self.conflicts.add(("redirect", m["from"], m["into"]))
            for r in doc["racers"]:
                for e in r.get("entries", []):
                    self.links[link(e)].add(r["id"])
            for s in doc.get("splits", []):
                for e in s["entries"]:
                    move = s["from"], s["into"]
                    if self.splits.setdefault(link(e), move) != move:
                        self.conflicts.add(("split", link(e), move))
        for key in self.redirects:
            terminal(self.redirects, key)
        owners: dict[Key, str] = {}
        self.resolved: dict[Occurrence, str] = {}
        self.unconfirmed = set()
        for pair in sorted(self.links.keys() | self.splits.keys()):
            sources = {terminal(self.redirects, k) for k in self.links[pair]}
            if len(sources) > 1:
                self.conflicts.add(("links", pair, tuple(sorted(sources))))
            if pair in self.splits:
                a, b = (terminal(self.redirects, k) for k in self.splits[pair])
                if a not in sources:
                    self.unconfirmed.add((pair, a, b))
                    if sources:
                        self.conflicts.add(("source", pair, a, tuple(sorted(sources))))
                if a == b:
                    self.conflicts.add(("collapsed split", pair, a))
                owner = b
            elif len(sources) == 1:
                owner = next(iter(sources))
            else:
                continue
            self.resolved[pair] = owner
            race, participant = pair
            other = owners.setdefault((race, owner), participant)
            if other != participant:
                self.conflicts.add(("collision", race, owner, other, participant))

    def racer(self, race: str, participant: str) -> str | None:
        if self.conflicts:
            raise ValueError(f"identity conflict {next(iter(self.conflicts))}")
        return self.resolved.get((race, participant))


def duplicates(records: Iterable[Doc]) -> Report:
    """Accept full or compact races and catalogue snapshots."""
    out = Report()
    prior = []
    for i, r in enumerate(records):
        if "fingerprint" in r:
            digest, ids, labels = r["fingerprint"], r.get("ids", {}), set(r.get("classes", []))
        else:
            digest = fingerprint(r)
            ids = r.get("event", {}).get("ids", {})
            labels = {c.get("name", c["id"]) for c in r.get("classes", [])}
        for j, (other, old, classes) in enumerate(prior):
            overlap = not labels or not classes or labels & classes
            if digest == other or (
                overlap and any(str(old[k]) == str(ids[k]) for k in old.keys() & ids.keys())
            ):
                out.add(88, f"$[{i}]", f"also record {j}")
        prior.append((digest, ids, labels))
    return out


def references(records: list[Doc], *, partial: bool = False) -> Report:
    out = Report()
    races = defaultdict(list)
    for r in records:
        if r.get("kind", "race") == "race":
            races[identity(r)[1]].append(full(r))
    for i, r in enumerate(records):
        if r.get("kind") == "event":
            try:
                event_races(records, r["id"], partial=partial)
            except ValueError as exc:
                code, _, message = str(exc).partition(" ")
                out.add(code, f"$[{i}]", message)
        if r.get("kind") == "entries":
            targets = races[r["event"]]
            if not targets and partial:
                continue
            people = {p["id"] for race in targets for p in race["participants"]}
            for j, e in enumerate(r["entries"]):
                if len(targets) != 1 or e["participant"] not in people:
                    out.add(61, f"$[{i}].entries[{j}]", e["participant"])
        if r.get("kind") == "racers" and not partial:
            for person in r["racers"] + r.get("splits", []):
                for e in person.get("entries", []):
                    targets = races[e["race"]]
                    if len(targets) != 1 or not any(
                        x["id"] == e["participant"] for x in targets[0]["participants"]
                    ):
                        out.add(84, f"$[{i}]", str(link(e)))
    return out
