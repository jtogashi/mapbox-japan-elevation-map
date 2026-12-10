#!/bin/zsh
# Build regional 2-band GeoTIFFs (band 1 = DEM5A, band 2 = DEM10B) on a common 0.2" grid.
# Usage: build_islands_2band.sh WORK_DIR   (WORK_DIR contains asc5a/ and asc10b/)
set -euo pipefail
cd "$1"
mkdir -p tif

typeset -A GROUPS
GROUPS=(
  yaeyama   "3622 3623 3624"
  miyako    "3724 3725 3823 3824"
  okinawa   "3926 3927 3928 4027 4028"
  amami     "4128 4129 4229 4230"
  ogasawara "3942 4042"
)

for g in ${(k)GROUPS}; do
  f5=(); f10=()
  for m in ${=GROUPS[$g]}; do
    f5+=(asc5a/FG-GML-${m}-*(N))
    f10+=(asc10b/FG-GML-${m}-*(N))
  done
  echo "== $g: 5A ${#f5} grids, 10B ${#f10} grids"

  # Union extent of both products, snapped to the 0.2" grid.
  gdalbuildvrt -q -a_srs EPSG:6668 tif/${g}_all.vrt $f5 $f10
  te=($(gdalinfo -json tif/${g}_all.vrt | python3 -I -c '
import json, sys
c = json.load(sys.stdin)["cornerCoordinates"]
r = 1 / 18000
xmin, ymin = round(c["lowerLeft"][0] / r) * r, round(c["lowerLeft"][1] / r) * r
xmax, ymax = round(c["upperRight"][0] / r) * r, round(c["upperRight"][1] / r) * r
print(f"{xmin:.10f} {ymin:.10f} {xmax:.10f} {ymax:.10f} {round((xmax - xmin) / r)} {round((ymax - ymin) / r)}")'))

  for t in 5a 10b; do
    if [[ $t == 5a ]]; then files=($f5); else files=($f10); fi
    out=tif/${g}_${t}.tif
    rm -f $out
    if (( ${#files} )); then
      gdalbuildvrt -q -a_srs EPSG:6668 tif/${g}_${t}.vrt $files
      gdalwarp -q -overwrite -t_srs EPSG:6668 -r near -te $te[1,4] -ts $te[5] $te[6] \
        -ot Float32 -srcnodata -9999 -dstnodata -9999 \
        -co TILED=YES -co COMPRESS=DEFLATE -co SPARSE_OK=YES \
        tif/${g}_${t}.vrt $out
    else
      # Product absent in this region: an all-nodata band on the same grid.
      gdal_create -q -of GTiff -ot Float32 -a_srs EPSG:6668 -a_nodata -9999 -burn -9999 \
        -a_ullr $te[1] $te[4] $te[3] $te[2] \
        -outsize $te[5] $te[6] \
        -co TILED=YES -co COMPRESS=DEFLATE -co SPARSE_OK=YES $out
    fi
  done

  # Stack and tag each band with DEM_TYPE so MTS source_rules can name the bands.
  gdalbuildvrt -q -separate tif/${g}_stack.vrt tif/${g}_5a.tif tif/${g}_10b.tif
  perl -0pi -e 's|(<VRTRasterBand [^>]*band="1"[^>]*>)|$1\n    <Description>dem5a</Description>\n    <Metadata><MDI key="DEM_TYPE">dem5a</MDI></Metadata>|; s|(<VRTRasterBand [^>]*band="2"[^>]*>)|$1\n    <Description>dem10b</Description>\n    <Metadata><MDI key="DEM_TYPE">dem10b</MDI></Metadata>|' tif/${g}_stack.vrt
  gdal_translate -q tif/${g}_stack.vrt tif/islands_${g}.tif \
    -co TILED=YES -co COMPRESS=DEFLATE -co PREDICTOR=3 -co SPARSE_OK=YES -co BIGTIFF=IF_SAFER
done
ls -l tif/islands_*.tif
