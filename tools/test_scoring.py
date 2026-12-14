import json
from pathlib import Path
import unittest

import validate


class ScoringTests(unittest.TestCase):
    def setUp(self):
        example = Path(__file__).resolve().parents[1] / "examples/example-league-2026.season.orr.json"
        self.doc = json.loads(example.read_text())
        self.doc["rounds"][0]["x-ore-results"] = [{"class":"open", "session":"final"}]

    def test_scores(self):
        self.assertEqual(validate.season_checks(self.doc)[0], [])
        self.doc["scoring"]["counting"] = {"x-ore-drop-fraction":{"numerator":3,"denominator":3,"rounding":"floor"}}
        self.assertIn("invalid drop fraction", [e[0] for e in validate.season_checks(self.doc)[0]])

    def test_reused_source(self):
        r = self.doc["rounds"][0]
        self.doc["rounds"].append({**r,"id":"another","status":"run"})
        self.assertIn("invalid result selection", [e[0] for e in validate.season_checks(self.doc)[0]])
