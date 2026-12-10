// Tests for js/terrain-dem.js. Run: node --test tests/js/
const test = require('node:test');
const assert = require('node:assert/strict');
const TD = require('../../js/terrain-dem.js');

// RGBA bytes that decode to height h (h is a multiple of 0.1 m)
const encode = (h) => {
  const n = Math.round((h + 10000) * 10);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
};

test('demTileUrl', () => {
  assert.equal(TD.demTileUrl(14, 1, 2, 'pk.x'),
    'https://api.mapbox.com/v4/mapbox.mapbox-terrain-dem-v1/14/1/2.pngraw?access_token=pk.x');
});

test('decodeTerrainRgb follows the Terrain-RGB formula', () => {
  const heights = [-10000, -5.5, 0, 3, 3776.2];
  const elev = TD.decodeTerrainRgb(Uint8ClampedArray.from(heights.flatMap(encode)));
  assert.equal(elev.length, heights.length);
  heights.forEach((h, i) => assert.ok(Math.abs(elev[i] - h) < 1e-3, `${elev[i]} vs ${h}`));
  // Alpha is ignored
  assert.equal(TD.decodeTerrainRgb(Uint8ClampedArray.from([0, 0, 0, 0]))[0], -10000);
});

test('colorizeBelow paints cells at or below the threshold only', () => {
  const out = TD.colorizeBelow(Float32Array.from([2.9, 3, 3.1]), 3, [30, 100, 255]);
  assert.deepEqual(Array.from(out), [30, 100, 255, 255, 30, 100, 255, 255, 0, 0, 0, 0]);
  // Writes into a caller's buffer (an ImageData's data in the page)
  const buf = new Uint8ClampedArray(4);
  assert.equal(TD.colorizeBelow(Float32Array.from([0]), 3, [1, 2, 3], buf), buf);
  assert.deepEqual(Array.from(buf), [1, 2, 3, 255]);
});

test('tilePixel matches the slippy-map tile scheme', () => {
  assert.deepEqual(TD.tilePixel({ lng: 0, lat: 0 }, 1, 256), { x: 1, y: 1, col: 0, row: 0 });
  assert.deepEqual(TD.tilePixel({ lng: -180, lat: 85 }, 0, 256).x, 0);
  // Tokyo Station at z14: tile 14552 / 6451
  const p = TD.tilePixel({ lng: 139.7671, lat: 35.6812 }, 14, 256);
  assert.deepEqual([p.x, p.y], [14552, 6451]);
  assert.ok(p.col >= 0 && p.col < 256 && p.row >= 0 && p.row < 256);
});

test('tilePixel clamps the poles and the east edge into the tile grid', () => {
  const n = TD.tilePixel({ lng: 179.9999999, lat: 90 }, 2, 256);
  assert.deepEqual([n.x, n.y, n.row], [3, 0, 0]);
  const s = TD.tilePixel({ lng: 0, lat: -90 }, 2, 256);
  assert.equal(s.y, 3);
  assert.equal(s.row, 255);
});
