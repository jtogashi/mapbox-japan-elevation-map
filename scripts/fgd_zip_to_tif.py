#!/opt/homebrew/opt/python@3.13/bin/python3.13
"""Convert GSI FGD DEM zips (one 2nd-order mesh each) straight into GeoTIFFs.

Reads the GML files inside each zip in memory (nothing is extracted to disk),
assembles one grid per 2nd-order mesh, optionally downsamples it, masks cells
above a height, and writes a tiled, compressed, sparse GeoTIFF (EPSG:6668).
Meshes with no cell left after masking produce no file.

Masked cells become nodata, or --above-value V to keep them distinguishable
from cells that never had data (sea, unsurveyed land): they get the constant V.

Usage:
  fgd_zip_to_tif.py OUT_DIR ZIP [ZIP ...]
    [--max-elev 50 [--above-value 51]] [--factor 2] [--bbox W S E N] [--jobs 8]

  --factor N   average N x N cells into one (nodata ignored). 1 keeps the
               native grid (0.2" for 5A, 0.4" for 10B).
  --bbox       keep only meshes whose extent intersects this box.
"""
import argparse
import os
import re
import sys
import zipfile
from multiprocessing import Pool

import numpy as np
from osgeo import gdal, osr

gdal.UseExceptions()

NODATA = -9999.0
NAME_RE = re.compile(r"FG-GML-(\d{4})(\d)(\d)-")
TUPLE_VALUE_RE = re.compile(rb",(-?\d+(?:\.\d+)?)")


def mesh_extent(code1, r, c):
  """Return (west, south, east, north) of a 2nd-order mesh."""
  south = int(code1[:2]) / 1.5 + r * 5 / 60
  west = int(code1[2:]) + 100 + c * 7.5 / 60
  return west, south, west + 7.5 / 60, south + 5 / 60


def parse_mesh_name(filename):
  """Return (code1, r, c) from a name like FG-GML-533946-DEM5A-....zip."""
  m = NAME_RE.search(os.path.basename(filename))
  if m is None:
    raise ValueError(f"not an FG-GML 2nd-order mesh name: {filename}")
  return m.group(1), int(m.group(2)), int(m.group(3))


def zip_extent(zip_path):
  """Return (west, south, east, north) of the mesh a zip covers, from its name."""
  return mesh_extent(*parse_mesh_name(zip_path))


def intersects(extent, bbox):
  """True when two (west, south, east, north) boxes overlap (touching is not enough)."""
  w, s, e, n = extent
  bw, bs, be, bn = bbox
  return w < be and e > bw and s < bn and n > bs


def select_by_bbox(zips, bbox):
  """Keep the zips whose mesh intersects bbox; keep all when bbox is None."""
  if bbox is None:
    return list(zips)
  return [z for z in zips if intersects(zip_extent(z), bbox)]


def parse_gml(data):
  """Return (lower, upper, ncols, nrows, start_index, values) from one GML."""
  lower = [float(v) for v in re.search(rb"<gml:lowerCorner>([^<]+)<", data).group(1).split()]
  upper = [float(v) for v in re.search(rb"<gml:upperCorner>([^<]+)<", data).group(1).split()]
  high = [int(v) for v in re.search(rb"<gml:high>([^<]+)<", data).group(1).split()]
  start = [int(v) for v in re.search(rb"<gml:startPoint>([^<]+)<", data).group(1).split()]
  body = re.search(rb"<gml:tupleList>(.*?)</gml:tupleList>", data, re.S).group(1)
  values = np.array(TUPLE_VALUE_RE.findall(body), dtype=np.float64)
  ncols, nrows = high[0] + 1, high[1] + 1
  return lower, upper, ncols, nrows, start[1] * ncols + start[0], values


def build_mesh(zip_path):
  """Assemble the full 2nd-order mesh grid at its native resolution."""
  west, south, east, north = zip_extent(zip_path)
  grid = None
  with zipfile.ZipFile(zip_path) as zf:
    for name in zf.namelist():
      if not name.endswith(".xml"):
        continue
      lower, upper, ncols, nrows, offset, values = parse_gml(zf.read(name))
      # lowerCorner / upperCorner are "lat lon".
      dx = (upper[1] - lower[1]) / ncols
      dy = (upper[0] - lower[0]) / nrows
      if grid is None:
        width = round((east - west) / dx)
        height = round((north - south) / dy)
        grid = np.full((height, width), NODATA, dtype=np.float32)
      tile = np.full(ncols * nrows, NODATA, dtype=np.float32)
      n = max(0, min(len(values), tile.size - offset))
      # Sequence rule "+x-y": row-major from the north-west corner.
      tile[offset:offset + n] = values[:n]
      tile[tile < -9998] = NODATA
      col = round((lower[1] - west) / dx)
      row = round((north - upper[0]) / dy)
      grid[row:row + nrows, col:col + ncols] = tile.reshape(nrows, ncols)
  return grid, (west, south, east, north)


def downsample(grid, factor):
  """Average factor x factor blocks, ignoring nodata."""
  if factor == 1:
    return grid
  h, w = grid.shape
  if h % factor or w % factor:
    raise ValueError(f"--factor {factor} does not divide a {w} x {h} grid")
  blocks = grid.reshape(h // factor, factor, w // factor, factor)
  valid = blocks != NODATA
  count = valid.sum(axis=(1, 3))
  total = np.where(valid, blocks, 0).sum(axis=(1, 3), dtype=np.float64)
  out = np.full(count.shape, NODATA, dtype=np.float32)
  np.divide(total, count, out=out, where=count > 0, casting="unsafe")
  return out


def write_tif(path, grid, extent):
  west, south, east, north = extent
  h, w = grid.shape
  ds = gdal.GetDriverByName("GTiff").Create(
    path, w, h, 1, gdal.GDT_Float32,
    options=["TILED=YES", "COMPRESS=DEFLATE", "PREDICTOR=3", "SPARSE_OK=YES"])
  ds.SetGeoTransform((west, (east - west) / w, 0, north, 0, -(north - south) / h))
  srs = osr.SpatialReference()
  srs.ImportFromEPSG(6668)
  ds.SetProjection(srs.ExportToWkt())
  band = ds.GetRasterBand(1)
  band.SetNoDataValue(NODATA)
  band.WriteArray(grid)
  ds = None


def mask_above(grid, max_elev, above_value=None):
  """Replace cells above max_elev (in place) with nodata or above_value."""
  if max_elev is not None:
    grid[(grid > max_elev) & (grid != NODATA)] = NODATA if above_value is None else above_value
  return grid


def process(job):
  zip_path, out_dir, max_elev, above_value, factor = job
  grid, extent = build_mesh(zip_path)
  if grid is None:
    return zip_path, 0
  grid = mask_above(downsample(grid, factor), max_elev, above_value)
  kept = int((grid != NODATA).sum())
  if kept:
    name = os.path.basename(zip_path).replace(".zip", ".tif")
    write_tif(os.path.join(out_dir, name), grid, extent)
  return zip_path, kept


def parse_args(argv=None):
  ap = argparse.ArgumentParser()
  ap.add_argument("out_dir")
  ap.add_argument("zips", nargs="+")
  ap.add_argument("--max-elev", type=float, default=None)
  ap.add_argument("--above-value", type=float, default=None,
                  help="value for cells above --max-elev (default: nodata)")
  ap.add_argument("--factor", type=int, default=1)
  ap.add_argument("--bbox", type=float, nargs=4, metavar=("W", "S", "E", "N"))
  ap.add_argument("--jobs", type=int, default=os.cpu_count())
  args = ap.parse_args(argv)
  if args.above_value is not None and args.max_elev is not None and args.above_value <= args.max_elev:
    ap.error("--above-value must be greater than --max-elev")
  if args.factor < 1:
    ap.error("--factor must be 1 or more")
  if args.jobs < 1:
    ap.error("--jobs must be 1 or more")
  for z in args.zips:
    try:
      parse_mesh_name(z)
    except ValueError as e:
      ap.error(str(e))
  return args


def main(argv=None):
  args = parse_args(argv)
  zips = select_by_bbox(args.zips, args.bbox)
  os.makedirs(args.out_dir, exist_ok=True)
  print(f"{len(zips)} meshes", file=sys.stderr)

  jobs = [(z, args.out_dir, args.max_elev, args.above_value, args.factor) for z in zips]
  written = 0
  with Pool(args.jobs) as pool:
    for i, (z, kept) in enumerate(pool.imap_unordered(process, jobs), 1):
      written += kept > 0
      if i % 25 == 0 or i == len(jobs):
        print(f"  {i}/{len(jobs)} done, {written} written", file=sys.stderr)
  return written


if __name__ == "__main__":
  main()
