#!/usr/bin/env python3
"""Convert GSI FGD (基盤地図情報) DEM GML files into ESRI ASCII grids.

Usage: fgd_dem_to_asc.py OUT_DIR IN.xml [IN.xml ...]
Cells without a value (-9999, e.g. inland water) are written as nodata.
"""
import os
import re
import sys

NODATA = -9999.0


def convert(path, out_dir):
  with open(path, encoding="utf-8") as f:
    text = f.read()
  lower = [float(v) for v in re.search(r"<gml:lowerCorner>([^<]+)<", text).group(1).split()]
  upper = [float(v) for v in re.search(r"<gml:upperCorner>([^<]+)<", text).group(1).split()]
  high = [int(v) for v in re.search(r"<gml:high>([^<]+)<", text).group(1).split()]
  start = [int(v) for v in re.search(r"<gml:startPoint>([^<]+)<", text).group(1).split()]
  tuples = re.search(r"<gml:tupleList>(.*?)</gml:tupleList>", text, re.S).group(1)
  values = [float(line.split(",")[1]) for line in tuples.strip().splitlines() if "," in line]

  ncols, nrows = high[0] + 1, high[1] + 1
  grid = [NODATA] * (ncols * nrows)
  # Sequence rule "+x-y": row-major starting at the north-west corner.
  offset = start[1] * ncols + start[0]
  for i, v in enumerate(values):
    if offset + i < len(grid):
      grid[offset + i] = v if v > -9998 else NODATA

  lat0, lon0 = lower
  lat1, lon1 = upper
  dx = (lon1 - lon0) / ncols
  dy = (lat1 - lat0) / nrows
  name = os.path.splitext(os.path.basename(path))[0] + ".asc"
  with open(os.path.join(out_dir, name), "w") as out:
    out.write(f"ncols {ncols}\nnrows {nrows}\nxllcorner {lon0:.10f}\nyllcorner {lat0:.10f}\n")
    out.write(f"dx {dx:.12f}\ndy {dy:.12f}\nNODATA_value {NODATA}\n")
    for r in range(nrows):
      out.write(" ".join(f"{v:g}" for v in grid[r * ncols:(r + 1) * ncols]) + "\n")


def main():
  out_dir = sys.argv[1]
  os.makedirs(out_dir, exist_ok=True)
  for path in sys.argv[2:]:
    convert(path, out_dir)


if __name__ == "__main__":
  main()
