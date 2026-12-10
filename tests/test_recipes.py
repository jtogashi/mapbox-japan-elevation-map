"""Validate every recipe in recipes/ with the Mapbox tilesets CLI.

`tilesets validate-recipe` asks the Tilesets API, so this needs the CLI, a token in
MAPBOX_ACCESS_TOKEN (or MapboxAccessToken) and network access. It is skipped otherwise.
The CLI exits 0 even for an invalid recipe, so the test reads its JSON output.
"""
import glob
import json
import os
import shutil
import subprocess
import unittest

from fixtures import ROOT

RECIPES = sorted(glob.glob(os.path.join(ROOT, "recipes", "*.json")))
HAS_TOKEN = bool(os.environ.get("MAPBOX_ACCESS_TOKEN") or os.environ.get("MapboxAccessToken"))


@unittest.skipUnless(shutil.which("tilesets") and HAS_TOKEN,
                     "needs the tilesets CLI and a Mapbox access token")
class ValidateRecipeTest(unittest.TestCase):
  def test_recipes_exist(self):
    self.assertTrue(RECIPES, "no recipes/*.json found")

  def test_every_recipe_is_valid(self):
    for path in RECIPES:
      with self.subTest(recipe=os.path.basename(path)):
        r = subprocess.run(["tilesets", "validate-recipe", path],
                           capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        result = json.loads(r.stdout)
        self.assertTrue(result.get("valid"), result.get("errors"))


if __name__ == "__main__":
  unittest.main()
