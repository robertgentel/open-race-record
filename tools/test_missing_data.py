"""Run with python3 -m unittest discover -s tools (requires jsonschema)."""
import unittest

import validate


class MissingDataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.validators, message = validate.load_validators()
        if not cls.validators:
            raise RuntimeError(message)

    def setUp(self):
        self.doc = {
            "orr": "0.4", "event": {"id": "race1"},
            "participants": [{"id": "p47"}],
            "classifications": [{"id": "final", "kind": "official", "published": False,
                                 "entries": [{"participant": "p47", "position": 1}]}],
        }

    def check(self):
        return validate.validate_doc(self.doc, "race", self.validators)

    def test_surviving_order(self):
        errors, warnings = self.check()
        self.assertEqual(errors, [])
        self.assertEqual([validate.check_code(label) for label, _ in warnings], ["ORR-013"])
        self.assertIn("p47", warnings[0][1])
        self.doc["participants"][0]["callsign"] = "Sky"
        self.assertEqual(self.check(), ([], []))

    def test_empty_callsign(self):
        self.doc["participants"][0]["callsign"] = ""
        self.assertTrue(self.check()[0])

    def test_missing_reference(self):
        self.doc["participants"][0]["id"] = "other"
        self.assertIn("ORR-003", [validate.check_code(label) for label, _ in self.check()[0]])
