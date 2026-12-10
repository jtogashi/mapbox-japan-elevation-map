"""Tests for scripts/fgd_dem_to_asc.py (stdlib only)."""
import os
import subprocess
import sys
import tempfile
import unittest

from fixtures import SCRIPTS_DIR, make_gml

import fgd_dem_to_asc as m

SCRIPT = os.path.join(SCRIPTS_DIR, "fgd_dem_to_asc.py")
NODATA = m.NODATA


class ParseGmlTest(unittest.TestCase):
  def test_reads_envelope_grid_size_and_values(self):
    text = make_gml((35.0, 139.0), (35.1, 139.3), 3, 2, [1.5, -9999, 2.25, 3, 4, 5])
    g = m.parse_gml(text)
    self.assertEqual(g["lower"], [35.0, 139.0])
    self.assertEqual(g["upper"], [35.1, 139.3])
    self.assertEqual((g["ncols"], g["nrows"]), (3, 2))
    self.assertEqual(g["offset"], 0)
    self.assertEqual(g["values"], [1.5, -9999.0, 2.25, 3.0, 4.0, 5.0])

  def test_start_point_becomes_row_major_offset(self):
    # startPoint "x y" = (2, 1) on a 4-wide grid -> 1 * 4 + 2.
    g = m.parse_gml(make_gml((0, 0), (1, 1), 4, 3, [7], start=(2, 1)))
    self.assertEqual(g["offset"], 6)

  def test_missing_element_raises_value_error(self):
    text = make_gml((0, 0), (1, 1), 1, 1, [1]).replace("gml:startPoint", "gml:other")
    with self.assertRaisesRegex(ValueError, "startPoint"):
      m.parse_gml(text)


class BuildGridTest(unittest.TestCase):
  def test_values_fill_from_offset_and_rest_is_nodata(self):
    grid = m.build_grid(3, 2, 2, [10, 11])
    self.assertEqual(grid, [NODATA, NODATA, 10, 11, NODATA, NODATA])

  def test_minus_9999_becomes_nodata(self):
    self.assertEqual(m.build_grid(2, 1, 0, [-9999.0, 0.0]), [NODATA, 0.0])

  def test_values_past_the_grid_are_dropped(self):
    self.assertEqual(m.build_grid(2, 1, 1, [1, 2, 3]), [NODATA, 1])

  def test_negative_heights_above_nodata_are_kept(self):
    # Below-sea-level land (e.g. -2.5 m) must not be confused with nodata.
    self.assertEqual(m.build_grid(1, 1, 0, [-2.5]), [-2.5])


class FormatAscTest(unittest.TestCase):
  def test_header_and_rows(self):
    grid = [1, 2.5, NODATA, 4, 5, 6]
    text = m.format_asc(grid, 3, 2, (35.0, 139.0), (35.1, 139.3))
    lines = text.splitlines()
    self.assertEqual(lines[0], "ncols 3")
    self.assertEqual(lines[1], "nrows 2")
    self.assertEqual(lines[2], "xllcorner 139.0000000000")
    self.assertEqual(lines[3], "yllcorner 35.0000000000")
    self.assertAlmostEqual(float(lines[4].split()[1]), 0.1, places=12)
    self.assertAlmostEqual(float(lines[5].split()[1]), 0.05, places=12)
    self.assertEqual(lines[6], "NODATA_value -9999.0")
    self.assertEqual(lines[7:], ["1 2.5 -9999", "4 5 6"])


class ConvertTest(unittest.TestCase):
  def setUp(self):
    self.tmp = tempfile.TemporaryDirectory()
    self.addCleanup(self.tmp.cleanup)

  def write_gml(self, name, text):
    path = os.path.join(self.tmp.name, name)
    with open(path, "w", encoding="utf-8") as f:
      f.write(text)
    return path

  def test_convert_writes_asc_named_after_input(self):
    src = self.write_gml("FG-GML-5339-45-00-DEM5A-20250101.xml",
                         make_gml((35.0, 139.0), (35.1, 139.3), 3, 2, [1, 2, 3, 4, 5, 6]))
    out_dir = os.path.join(self.tmp.name, "out")
    os.makedirs(out_dir)
    out = m.convert(src, out_dir)
    self.assertEqual(out, os.path.join(out_dir, "FG-GML-5339-45-00-DEM5A-20250101.asc"))
    with open(out) as f:
      self.assertTrue(f.read().endswith("1 2 3\n4 5 6\n"))

  def test_cli_creates_out_dir_and_converts_every_input(self):
    a = self.write_gml("a.xml", make_gml((0, 0), (1, 1), 1, 1, [1]))
    b = self.write_gml("b.xml", make_gml((0, 0), (1, 1), 1, 1, [2]))
    out_dir = os.path.join(self.tmp.name, "nested", "out")
    subprocess.run([sys.executable, "-I", SCRIPT, out_dir, a, b], check=True)
    self.assertEqual(sorted(os.listdir(out_dir)), ["a.asc", "b.asc"])

  def test_cli_without_inputs_fails_with_usage(self):
    r = subprocess.run([sys.executable, "-I", SCRIPT, self.tmp.name],
                       capture_output=True, text=True)
    self.assertNotEqual(r.returncode, 0)
    self.assertIn("usage", r.stderr)


try:
  from osgeo import gdal
except ImportError:
  gdal = None


@unittest.skipIf(gdal is None, "GDAL Python bindings not available")
class GdalReadsAscTest(unittest.TestCase):
  """The .asc is consumed by gdalbuildvrt later, so GDAL must georeference it as intended."""

  def test_gdal_geotransform_and_values(self):
    with tempfile.TemporaryDirectory() as tmp:
      src = os.path.join(tmp, "t.xml")
      with open(src, "w", encoding="utf-8") as f:
        f.write(make_gml((24.0, 123.0), (24.002, 123.003), 3, 2, [1, -9999, 3, 4, 5, 6]))
      ds = gdal.Open(m.convert(src, tmp))
      x0, dx, _, y0, _, dy = ds.GetGeoTransform()
      self.assertAlmostEqual(x0, 123.0, places=9)
      self.assertAlmostEqual(y0, 24.002, places=9)
      self.assertAlmostEqual(dx, 0.001, places=12)
      self.assertAlmostEqual(dy, -0.001, places=12)
      band = ds.GetRasterBand(1)
      self.assertEqual(band.GetNoDataValue(), -9999)
      self.assertEqual(band.ReadAsArray().tolist(), [[1, -9999, 3], [4, 5, 6]])


if __name__ == "__main__":
  unittest.main()
