"""Shared helpers: synthetic FGD GML / zip inputs for the script tests."""
import os
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPTS_DIR = os.path.join(ROOT, "scripts")
if SCRIPTS_DIR not in sys.path:
  sys.path.insert(0, SCRIPTS_DIR)

GML_TEMPLATE = """<?xml version='1.0' encoding='UTF-8'?>
<Dataset xmlns:gml="http://www.opengis.net/gml/3.2" xmlns="http://fgd.gsi.go.jp/spec/2008/FGD_GMLSchema">
<DEM gml:id="DEM001">
 <type>5mメッシュ（標高）</type>
 <coverage gml:id="DEM001-3">
  <gml:boundedBy>
   <gml:Envelope srsName="fguuid:jgd2024.bl">
    <gml:lowerCorner>{lat0} {lon0}</gml:lowerCorner>
    <gml:upperCorner>{lat1} {lon1}</gml:upperCorner>
   </gml:Envelope>
  </gml:boundedBy>
  <gml:gridDomain>
   <gml:Grid dimension="2" gml:id="DEM001-4">
    <gml:limits>
     <gml:GridEnvelope>
      <gml:low>0 0</gml:low>
      <gml:high>{hx} {hy}</gml:high>
     </gml:GridEnvelope>
    </gml:limits>
   </gml:Grid>
  </gml:gridDomain>
  <gml:rangeSet>
   <gml:DataBlock>
<gml:tupleList>
{tuples}
</gml:tupleList>
   </gml:DataBlock>
  </gml:rangeSet>
  <gml:coverageFunction>
   <gml:GridFunction>
    <gml:sequenceRule order="+x-y">Linear</gml:sequenceRule>
    <gml:startPoint>{sx} {sy}</gml:startPoint>
   </gml:GridFunction>
  </gml:coverageFunction>
 </coverage>
</DEM>
</Dataset>
"""


def tuple_line(v):
  """Format one tupleList line the way GSI does (nodata as "-9999.")."""
  if v <= -9998:
    return "海水面,-9999."
  return f"地表面,{v:.2f}"


def make_gml(lower, upper, ncols, nrows, values, start=(0, 0)):
  """Return GML text. lower / upper are (lat, lon) like the real files."""
  return GML_TEMPLATE.format(
    lat0=lower[0], lon0=lower[1], lat1=upper[0], lon1=upper[1],
    hx=ncols - 1, hy=nrows - 1, sx=start[0], sy=start[1],
    tuples="\n".join(tuple_line(v) for v in values))


def make_zip(path, members):
  """Write a zip whose members are {name: text}."""
  with zipfile.ZipFile(path, "w") as zf:
    for name, text in members.items():
      zf.writestr(name, text.encode("utf-8"))
  return path

