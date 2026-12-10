"""Tests for scripts/fgd_zip_to_tif.py (needs numpy and the GDAL Python bindings)."""
import io
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr

from fixtures import SCRIPTS_DIR, make_gml, make_zip

try:
  import numpy as np
  from osgeo import gdal, osr
  import fgd_zip_to_tif as m
except ImportError as e:  # pragma: no cover - depends on the interpreter
  raise unittest.SkipTest(f"numpy / GDAL not available: {e}")

SCRIPT = os.path.join(SCRIPTS_DIR, "fgd_zip_to_tif.py")
NODATA = m.NODATA

# Mesh 362300: south 24.0, west 123.0, 7.5' x 5'.
MESH = "FG-GML-362300-DEM5A-20250101.zip"
W, S = 123.0, 24.0
E, N = W + 7.5 / 60, S + 5 / 60


def quarter_tiles(mesh=MESH):
  """Two 3 x 2 GML tiles: the NW and SE quarters of a mesh, giving a 6 x 4 mesh grid."""
  w, s, e, n = m.zip_extent(mesh)
  mid_lon, mid_lat = (w + e) / 2, (s + n) / 2
  nw = make_gml((mid_lat, w), (n, mid_lon), 3, 2, [1, 2, 3, 4, 5, -9999])
  se = make_gml((s, mid_lon), (mid_lat, e), 3, 2, [60, 70, 80, 90, 100, 110])
  return {"a/nw.xml": nw, "a/se.xml": se, "a/readme.txt": "not a grid"}


class MeshNameTest(unittest.TestCase):
  def test_mesh_extent_matches_the_mesh_code_rule(self):
    # 533945: lat 53 / 1.5 + 4 * 5', lon 139 + 5 * 7.5'.
    w, s, e, n = m.mesh_extent("5339", 4, 5)
    self.assertAlmostEqual(s, 35 + 40 / 60)
    self.assertAlmostEqual(w, 139.625)
    self.assertAlmostEqual(e - w, 0.125)
    self.assertAlmostEqual(n - s, 5 / 60)

  def test_parse_mesh_name_accepts_paths(self):
    self.assertEqual(m.parse_mesh_name("/x/FG-GML-533945-DEM5A-20250101.zip"), ("5339", 4, 5))

  def test_parse_mesh_name_rejects_other_names(self):
    with self.assertRaisesRegex(ValueError, "not an FG-GML"):
      m.parse_mesh_name("dem.zip")

  def test_zip_extent(self):
    self.assertEqual(m.zip_extent(MESH), m.mesh_extent("3623", 0, 0))


class BboxTest(unittest.TestCase):
  def test_intersects(self):
    box = (0, 0, 10, 10)
    self.assertTrue(m.intersects((5, 5, 15, 15), box))
    self.assertTrue(m.intersects((-1, -1, 11, 11), box))
    self.assertFalse(m.intersects((20, 20, 30, 30), box))
    # Sharing only an edge is not an intersection.
    self.assertFalse(m.intersects((10, 0, 20, 10), box))

  def test_select_by_bbox(self):
    zips = ["FG-GML-533945-DEM5A-x.zip", "FG-GML-362300-DEM5A-x.zip"]
    self.assertEqual(m.select_by_bbox(zips, None), zips)
    self.assertEqual(m.select_by_bbox(zips, (139.7, 35.7, 139.71, 35.71)), zips[:1])
    self.assertEqual(m.select_by_bbox(zips, (0, 0, 1, 1)), [])


class ParseGmlTest(unittest.TestCase):
  def test_parses_bytes_and_nodata_tuples(self):
    data = make_gml((24.0, 123.0), (24.1, 123.3), 3, 2, [1.25, -9999, 3], start=(1, 0)).encode()
    lower, upper, ncols, nrows, offset, values = m.parse_gml(data)
    self.assertEqual((lower, upper, ncols, nrows, offset), ([24.0, 123.0], [24.1, 123.3], 3, 2, 1))
    self.assertEqual(values.tolist(), [1.25, -9999.0, 3.0])


class BuildMeshTest(unittest.TestCase):
  def setUp(self):
    self.tmp = tempfile.TemporaryDirectory()
    self.addCleanup(self.tmp.cleanup)

  def test_tiles_land_in_their_quarter(self):
    path = make_zip(os.path.join(self.tmp.name, MESH), quarter_tiles())
    grid, extent = m.build_mesh(path)
    self.assertEqual(extent, (W, S, E, N))
    X = NODATA
    self.assertEqual(grid.tolist(), [
      [1, 2, 3, X, X, X],
      [4, 5, X, X, X, X],
      [X, X, X, 60, 70, 80],
      [X, X, X, 90, 100, 110],
    ])
    self.assertEqual(grid.dtype, np.float32)

  def test_start_point_and_short_tuple_list(self):
    mid_lon, mid_lat = (W + E) / 2, (S + N) / 2
    tile = make_gml((mid_lat, W), (N, mid_lon), 3, 2, [7, 8], start=(2, 0))
    path = make_zip(os.path.join(self.tmp.name, MESH), {"t.xml": tile})
    grid, _ = m.build_mesh(path)
    self.assertEqual(grid[0, :3].tolist(), [NODATA, NODATA, 7])
    self.assertEqual(grid[1, :3].tolist(), [8, NODATA, NODATA])

  def test_start_point_past_the_tile_is_ignored(self):
    # startPoint beyond the 3 x 2 tile: nothing to place, and no crash.
    mid_lon, mid_lat = (W + E) / 2, (S + N) / 2
    tile = make_gml((mid_lat, W), (N, mid_lon), 3, 2, [7, 8], start=(0, 5))
    path = make_zip(os.path.join(self.tmp.name, MESH), {"t.xml": tile})
    grid, _ = m.build_mesh(path)
    self.assertTrue((grid == NODATA).all())

  def test_zip_without_gml_gives_no_grid(self):
    path = make_zip(os.path.join(self.tmp.name, MESH), {"readme.txt": "x"})
    grid, extent = m.build_mesh(path)
    self.assertIsNone(grid)
    self.assertEqual(extent, (W, S, E, N))


class DownsampleTest(unittest.TestCase):
  def test_factor_one_is_identity(self):
    g = np.arange(4, dtype=np.float32).reshape(2, 2)
    self.assertIs(m.downsample(g, 1), g)

  def test_averages_blocks_ignoring_nodata(self):
    g = np.array([
      [1, 3, NODATA, NODATA],
      [5, 7, NODATA, 10],
    ], dtype=np.float32)
    self.assertEqual(m.downsample(g, 2).tolist(), [[4, 10]])

  def test_all_nodata_block_stays_nodata(self):
    g = np.full((2, 2), NODATA, dtype=np.float32)
    self.assertEqual(m.downsample(g, 2).tolist(), [[NODATA]])

  def test_factor_that_does_not_divide_the_grid_is_rejected(self):
    # A 10B mesh is 1125 x 750, so --factor 2 cannot apply to it.
    with self.assertRaisesRegex(ValueError, "does not divide a 1125 x 750"):
      m.downsample(np.zeros((750, 1125), dtype=np.float32), 2)


class MaskAboveTest(unittest.TestCase):
  def grid(self):
    return np.array([[49, 50, 50.5], [NODATA, -3, 100]], dtype=np.float32)

  def test_none_leaves_grid_unchanged(self):
    self.assertEqual(m.mask_above(self.grid(), None).tolist(), self.grid().tolist())

  def test_cells_above_become_nodata_and_the_limit_itself_stays(self):
    self.assertEqual(m.mask_above(self.grid(), 50).tolist(),
                     [[49, 50, NODATA], [NODATA, -3, NODATA]])

  def test_above_value_replaces_only_data_cells(self):
    self.assertEqual(m.mask_above(self.grid(), 50, 51).tolist(),
                     [[49, 50, 51], [NODATA, -3, 51]])


class ProcessTest(unittest.TestCase):
  def setUp(self):
    self.tmp = tempfile.TemporaryDirectory()
    self.addCleanup(self.tmp.cleanup)
    self.zip = make_zip(os.path.join(self.tmp.name, MESH), quarter_tiles())

  def test_writes_georeferenced_geotiff(self):
    _, kept = m.process((self.zip, self.tmp.name, None, None, 1))
    self.assertEqual(kept, 11)
    ds = gdal.Open(os.path.join(self.tmp.name, MESH.replace(".zip", ".tif")))
    self.assertEqual((ds.RasterXSize, ds.RasterYSize, ds.RasterCount), (6, 4, 1))
    x0, dx, rx, y0, ry, dy = ds.GetGeoTransform()
    self.assertAlmostEqual(x0, W)
    self.assertAlmostEqual(y0, N)
    self.assertAlmostEqual(dx, (E - W) / 6)
    self.assertAlmostEqual(dy, -(N - S) / 4)
    self.assertEqual((rx, ry), (0, 0))
    srs = osr.SpatialReference(wkt=ds.GetProjection())
    self.assertEqual(srs.GetAuthorityCode(None), "6668")
    band = ds.GetRasterBand(1)
    self.assertEqual(band.DataType, gdal.GDT_Float32)
    self.assertEqual(band.GetNoDataValue(), NODATA)
    self.assertEqual(band.ReadAsArray()[0].tolist(), [1, 2, 3, NODATA, NODATA, NODATA])

  def test_downsample_runs_before_mask(self):
    # Blocks average to 3, 3 (only one valid cell), 75 (60, 90) and 90 (70, 80, 100, 110).
    # Masking at 79 sees the averages, so 75 survives although 90 alone would not.
    _, kept = m.process((self.zip, self.tmp.name, 79, None, 2))
    ds = gdal.Open(os.path.join(self.tmp.name, MESH.replace(".zip", ".tif")))
    a = ds.GetRasterBand(1).ReadAsArray()
    self.assertEqual(a.shape, (2, 3))
    self.assertEqual(a[0].tolist(), [3, 3, NODATA])
    self.assertEqual(a[1].tolist(), [NODATA, 75, NODATA])
    self.assertEqual(kept, 3)

  def test_mesh_fully_masked_writes_nothing(self):
    _, kept = m.process((self.zip, self.tmp.name, -100, None, 1))
    self.assertEqual(kept, 0)
    self.assertFalse(any(f.endswith(".tif") for f in os.listdir(self.tmp.name)))


class ParseArgsTest(unittest.TestCase):
  def parse_error(self, argv):
    with redirect_stderr(io.StringIO()) as err, self.assertRaises(SystemExit):
      m.parse_args(argv)
    return err.getvalue()

  def test_defaults(self):
    a = m.parse_args(["out", MESH])
    self.assertEqual((a.max_elev, a.above_value, a.factor, a.bbox), (None, None, 1, None))

  def test_above_value_must_exceed_max_elev(self):
    self.assertIn("--above-value must be greater",
                  self.parse_error(["out", MESH, "--max-elev", "50", "--above-value", "50"]))

  def test_factor_and_jobs_must_be_positive(self):
    self.assertIn("--factor", self.parse_error(["out", MESH, "--factor", "0"]))
    self.assertIn("--jobs", self.parse_error(["out", MESH, "--jobs", "0"]))

  def test_bbox_needs_four_numbers(self):
    self.assertIn("--bbox", self.parse_error(["out", MESH, "--bbox", "1", "2", "3"]))
    a = m.parse_args(["out", MESH, "--bbox", "1", "2", "3", "4"])
    self.assertEqual(a.bbox, [1, 2, 3, 4])

  def test_bad_zip_name_is_rejected_up_front(self):
    self.assertIn("not an FG-GML", self.parse_error(["out", "dem.zip"]))


class CliTest(unittest.TestCase):
  def setUp(self):
    self.tmp = tempfile.TemporaryDirectory()
    self.addCleanup(self.tmp.cleanup)

  def run_cli(self, *args):
    return subprocess.run([sys.executable, "-I", SCRIPT, *args], capture_output=True, text=True)

  def test_bbox_selects_meshes_and_reports_progress(self):
    inside = make_zip(os.path.join(self.tmp.name, MESH), quarter_tiles())
    other = "FG-GML-533945-DEM5A-20250101.zip"
    outside = make_zip(os.path.join(self.tmp.name, other), quarter_tiles(other))
    out = os.path.join(self.tmp.name, "out")
    r = self.run_cli(out, inside, outside, "--bbox", "122.9", "23.9", "123.2", "24.2",
                     "--jobs", "1")
    self.assertEqual(r.returncode, 0, r.stderr)
    self.assertIn("1 meshes", r.stderr)
    self.assertIn("1/1 done, 1 written", r.stderr)
    self.assertEqual(os.listdir(out), [MESH.replace(".zip", ".tif")])

  def test_parallel_jobs_write_every_mesh(self):
    names = [MESH, "FG-GML-362301-DEM5A-20250101.zip", "FG-GML-362310-DEM5A-20250101.zip"]
    zips = [make_zip(os.path.join(self.tmp.name, n), quarter_tiles(n)) for n in names]
    out = os.path.join(self.tmp.name, "out")
    r = self.run_cli(out, *zips, "--jobs", "2")
    self.assertEqual(r.returncode, 0, r.stderr)
    self.assertIn("3/3 done, 3 written", r.stderr)
    self.assertEqual(sorted(os.listdir(out)), sorted(n.replace(".zip", ".tif") for n in names))

  def test_invalid_options_fail_before_creating_out_dir(self):
    out = os.path.join(self.tmp.name, "out")
    r = self.run_cli(out, MESH, "--max-elev", "50", "--above-value", "10")
    self.assertEqual(r.returncode, 2)
    self.assertFalse(os.path.exists(out))


if __name__ == "__main__":
  unittest.main()
