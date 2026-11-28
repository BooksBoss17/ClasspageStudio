import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from deck import blank, element, validate, valid_path
from motion import CATALOG, playback_catalog, templates
from studio import agent_call


class MotionTests(unittest.TestCase):
    def test_wps_paths_and_invalid_commands(self):
        paths = [s["path"] for s in CATALOG["effects"].values() if "path" in s and "native" in s]
        self.assertEqual(len(paths), 64)
        self.assertTrue(all(valid_path(p) for p in paths))
        for invalid in ("M", "M 0 0 L 1", "M 0 0 C 1 2 3", "M 0 0 E L 1 1", "M inf 0"):
            self.assertFalse(valid_path(invalid))

    def test_authoring_and_legacy_playback_catalogs(self):
        choices = agent_call(None, "catalog", {"section": "effects"})
        self.assertEqual(len(choices), 31)
        self.assertNotIn("path-PathHeart", choices)
        self.assertNotIn("in-Crawl", choices)
        self.assertIn("component", choices)
        for key, entry in choices.items():
            if key.startswith("trace-"):
                self.assertEqual(entry["group"], "path")
                self.assertTrue(valid_path(CATALOG["effects"][key]["path"]))

        step = {"effect": "path-PathHeart", "path": "M 0 0 L .2 .1"}
        slide = {"transition": "page-MorphByObject", "steps": [step, {"effect": "trace-arc"}]}
        deck = {"slides": {"p1": slide}}
        data = playback_catalog(deck)
        self.assertEqual(set(data["effects"]), {"path-PathHeart", "trace-arc"})
        self.assertEqual(set(data["transitions"]), {"page-MorphByObject"})
        self.assertNotIn("path", data["effects"]["path-PathHeart"])
        self.assertIn("path", data["effects"]["trace-arc"])
        # A second occurrence can require the default, regardless of order.
        slide["steps"].append({"effect": "path-PathHeart"})
        for ordering in (slide["steps"], list(reversed(slide["steps"]))):
            slide["steps"] = ordering
            self.assertEqual(playback_catalog(deck)["effects"]["path-PathHeart"]["path"],
                             CATALOG["effects"]["path-PathHeart"]["path"])

    def test_component_action_must_exist(self):
        d = blank("test")
        p = d["slides"]["p1"]
        t = templates()[0]
        p["elements"]["lab"] = element(t.pop("type"), **t)
        p["order"].append("lab")
        p["steps"].append(dict(target="lab", effect="component", action="play", trigger="click", duration=0, delay=0))
        validate(d)
        p["steps"][0]["action"] = "unknown"
        with self.assertRaises(ValueError):
            validate(d)
