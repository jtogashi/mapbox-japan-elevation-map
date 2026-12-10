#!/usr/bin/env python3
"""Convert GSI FGD (基盤地図情報) DEM GML files into ESRI ASCII grids.

Usage: fgd_dem_to_asc.py OUT_DIR IN.xml [IN.xml ...]
Cells without a value (-9999, e.g. inland water) are written as nodata.
"""
import os
import re
import sys

NODATA = -9999.0


def _find(pattern, text, what):
  m = re.search(pattern, text, re.S)
  if m is None:
    raise ValueError(f"GML has no {what}")
  return m.group(1)


def parse_gml(text):
  """Return a dict with lower, upper ("lat lon"), ncols, nrows, offset and values."""
  lower = [float(v) for v in _find(r"<gml:lowerCorner>([^<]+)<", text, "lowerCorner").split()]
  upper = [float(v) for v in _find(r"<gml:upperCorner>([^<]+)<", text, "upperCorner").split()]
  high = [int(v) for v in _find(r"<gml:high>([^<]+)<", text, "high").split()]
  start = [int(v) for v in _find(r"<gml:startPoint>([^<]+)<", text, "startPoint").split()]
  tuples = _find(r"<gml:tupleList>(.*?)</gml:tupleList>", text, "tupleList")
  values = [float(line.split(",")[1]) for line in tuples.strip().splitlines() if "," in line]
  ncols, nrows = high[0] + 1, high[1] + 1
  return {
    "lower": lower,
    "upper": upper,
    "ncols": ncols,
    "nrows": nrows,
    # Sequence rule "+x-y": row-major starting at the north-west corner.
    "offset": start[1] * ncols + start[0],
    "values": values,
  }


def build_grid(ncols, nrows, offset, values):
  """Lay values out row-major from offset; missing and -9999 cells become NODATA."""
  grid = [NODATA] * (ncols * nrows)
  for i, v in enumerate(values):
    if offset + i < len(grid):
      grid[offset + i] = v if v > -9998 else NODATA
  return grid


def format_asc(grid, ncols, nrows, lower, upper):
  """Render a grid as ESRI ASCII text. lower / upper are "lat lon"."""
  lat0, lon0 = lower
  lat1, lon1 = upper
  dx = (lon1 - lon0) / ncols
  dy = (lat1 - lat0) / nrows
  lines = [
    f"ncols {ncols}\nnrows {nrows}\nxllcorner {lon0:.10f}\nyllcorner {lat0:.10f}\n",
    f"dx {dx:.12f}\ndy {dy:.12f}\nNODATA_value {NODATA}\n",
  ]
  for r in range(nrows):
    lines.append(" ".join(f"{v:g}" for v in grid[r * ncols:(r + 1) * ncols]) + "\n")
  return "".join(lines)


def convert(path, out_dir):
  """Convert one GML file; return the path of the .asc written."""
  with open(path, encoding="utf-8") as f:
    g = parse_gml(f.read())
  grid = build_grid(g["ncols"], g["nrows"], g["offset"], g["values"])
  name = os.path.splitext(os.path.basename(path))[0] + ".asc"
  out_path = os.path.join(out_dir, name)
  with open(out_path, "w") as out:
    out.write(format_asc(grid, g["ncols"], g["nrows"], g["lower"], g["upper"]))
  return out_path


def main(argv=None):
  argv = sys.argv[1:] if argv is None else argv
  if len(argv) < 2:
    sys.exit("usage: fgd_dem_to_asc.py OUT_DIR IN.xml [IN.xml ...]")
  out_dir = argv[0]
  os.makedirs(out_dir, exist_ok=True)
  for path in argv[1:]:
    convert(path, out_dir)


if __name__ == "__main__":
  main()
