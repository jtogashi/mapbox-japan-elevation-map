// Pure logic for mapbox-terrain-dem-raster.html (no DOM, no map).
// Loaded as a classic <script> it defines window.TerrainDem; under Node it is a CommonJS module.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TerrainDem = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_LAT = 85.0511;

  function demTileUrl(z, x, y, token) {
    return `https://api.mapbox.com/v4/mapbox.mapbox-terrain-dem-v1/${z}/${x}/${y}.pngraw?access_token=${token}`;
  }

  // Terrain-RGB: h = -10000 + (R * 65536 + G * 256 + B) * 0.1, from RGBA bytes
  function decodeTerrainRgb(rgba) {
    const elev = new Float32Array(rgba.length / 4);
    for (let i = 0; i < elev.length; i++) {
      elev[i] = -10000 + (rgba[i * 4] * 65536 + rgba[i * 4 + 1] * 256 + rgba[i * 4 + 2]) * 0.1;
    }
    return elev;
  }

  // RGBA bytes with pixels at or below the threshold painted opaque rgb; the rest stays transparent
  function colorizeBelow(elev, threshold, rgb, out = new Uint8ClampedArray(elev.length * 4)) {
    for (let i = 0; i < elev.length; i++) {
      if (elev[i] <= threshold) {
        out[i * 4] = rgb[0];
        out[i * 4 + 1] = rgb[1];
        out[i * 4 + 2] = rgb[2];
        out[i * 4 + 3] = 255;
      }
    }
    return out;
  }

  // Web Mercator: tile (x, y) and the pixel (col, row) inside it that hold lngLat at zoom z
  function tilePixel(lngLat, z, tileSize) {
    const scale = 2 ** z * tileSize;
    const lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, lngLat.lat));
    const sinLat = Math.sin(lat * Math.PI / 180);
    const px = (lngLat.lng + 180) / 360 * scale;
    const py = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
    const x = Math.floor(px / tileSize);
    const y = Math.floor(py / tileSize);
    return {
      x, y,
      col: Math.min(tileSize - 1, Math.floor(px - x * tileSize)),
      row: Math.min(tileSize - 1, Math.floor(py - y * tileSize))
    };
  }

  return { MAX_LAT, demTileUrl, decodeTerrainRgb, colorizeBelow, tilePixel };
});
