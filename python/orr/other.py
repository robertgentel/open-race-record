"""Directories, registration, rules and interpretation checks."""

from __future__ import annotations

from .data import Doc, objects
from .results import duplicate, index, ratings
from .schema import SCHEMAS, Report, web


def link(entry: Doc) -> tuple[str, str]:
    return entry["race"], entry["participant"]


def terminal(redirect: dict[str, str], key: str) -> str:
    seen = set()
    while key in redirect:
        if key in seen:
            raise ValueError(f"merge cycle at {key}")
        seen.add(key)
        key = redirect[key]
    return key


def registry(doc: Doc, out: Report) -> None:
    racers = index(doc["racers"], "$.racers", out, 84)
    ratings(doc, "$", out, racers, set(), registry=True)
    merges = doc.get("merges", [])
    redirect = {m["from"]: m["into"] for m in merges}
    if len(redirect) != len(merges):
        out.add(84, "$.merges", "repeated source")
    for source in redirect:
        try:
            if terminal(redirect, source) not in racers:
                out.add(84, "$.merges", source)
        except ValueError as exc:
            out.add(84, "$.merges", str(exc))
            return
    links = {}
    for i, r in enumerate(doc["racers"]):
        for field in ("countries", "transponders", "names", "callsigns"):
            for entry in r.get(field, []):
                if "from" in entry and "to" in entry and entry["from"] > entry["to"]:
                    out.add(84, f"$.racers[{i}].{field}", "reversed dates")
        for entry in r.get("entries", []):
            if link(entry) in links:
                out.add(84, f"$.racers[{i}].entries", "repeated link")
            links[link(entry)] = terminal(redirect, r["id"])
    moved = set()
    for i, s in enumerate(doc.get("splits", [])):
        a, b = (terminal(redirect, s[k]) for k in ("from", "into"))
        if a == b or a not in racers or b not in racers:
            out.add(84, f"$.splits[{i}]", "invalid endpoints")
        for e in s["entries"]:
            pair = link(e)
            if pair in moved or links.get(pair, a) != a:
                out.add(84, f"$.splits[{i}]", str(pair))
            moved.add(pair)


def rules(doc: Doc, out: Report) -> None:
    if duplicate([x["name"] for x in doc["tests"]]):
        out.add(81, "$.tests", "duplicate test name")
    params = doc["parameters"]
    if doc["profile"] == "repeated-heats-v1" and params.get("max_heats", float("inf")) < params[
        "until"
    ].get("wins", 0):
        out.add(82, "$.parameters.max_heats")
    for i, t in enumerate(doc["tests"]):
        p = f"$.tests[{i}]"
        src = t["input"]
        answer = t["expected"]
        if doc["profile"] == "season-points-v1":
            field = {k for r in src["rounds"] for k in r["order"]}
            expected = [e["participant"] for e in answer["standings"]]
            if (
                set(expected) != field
                or duplicate(expected)
                or any(duplicate(r["order"]) for r in src["rounds"])
            ):
                out.add(81, p)
        if doc["profile"] == "qualifying-attempts-v1":
            attempts = src["attempts"]
            eligible = []
            used = 0
            for a in attempts:
                if a["status"] in {"flown", "forfeit", "forfeited"}:
                    used += 1
                if a["status"] == "flown" and used <= params["limit"]:
                    eligible.append(a["id"])
            if duplicate([a["id"] for a in attempts]) or (
                "attempt" in answer and answer["attempt"] not in eligible
            ):
                out.add(81, p)


def interpretation(doc: Doc, out: Report) -> None:
    def extras(x: Doc, schema: Doc, path: str) -> None:
        for k in x.keys() - schema["properties"].keys():
            if not k.startswith("x-"):
                out.add(118, path + "." + k)

    schema = SCHEMAS["interpretation"]
    extras(doc, schema, "$")
    extras(doc["about"], schema["properties"]["about"], "$.about")
    table = schema["properties"]["orders"]["items"]
    for i, t in enumerate(doc["orders"]):
        p = f"$.orders[{i}]"
        extras(t, table, p)
        for k in ("racer", "participant"):
            if duplicate([e[k] for e in t["entries"] if k in e]):
                out.add(16, p, k)
        for j, r in enumerate(t["entries"]):
            extras(r, table["properties"]["entries"]["items"], f"{p}.entries[{j}]")


def auxiliary(doc: Doc, kind: str, out: Report) -> None:
    if kind == "entries":
        if duplicate([(e["participant"], e.get("class")) for e in doc["entries"]]):
            out.add(60, "$.entries")
        for i, e in enumerate(doc["entries"]):
            if "paid_at" in e and not e.get("paid"):
                out.add(62, f"$.entries[{i}].paid_at")
    if kind == "profile":
        index(doc.get("contexts", []), "$.contexts", out)
        for p, x in objects(doc):
            for k in ("url", "photo"):
                if k in x and not web(x[k], k == "photo"):
                    out.add(87, p + "." + k)
    if kind == "catalogue":
        index(doc["races"], "$.races", out, 83)
        locations = set()
        for i, r in enumerate(doc["races"]):
            if "record" in r:
                rec = r["record"]
                key = (rec.get("path"), rec.get("url"), rec.get("member"))
                if key in locations:
                    out.add(83, f"$.races[{i}].record", "duplicate location")
                locations.add(key)
            snap = r.get("snapshot", {})
            if "audit" in snap and any(
                snap["audit"].get(k) != snap.get(k) for k in ("fingerprint", "revision")
            ):
                out.add(83, f"$.races[{i}].snapshot.audit")
