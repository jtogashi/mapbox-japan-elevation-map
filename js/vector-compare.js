// Pure logic for dem5a-vs-dem1a-vector.html (no DOM, no map).
// Loaded as a classic <script> it defines window.VectorCompare; under Node it is a CommonJS module.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VectorCompare = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FULL_COLOR = '#d7301f';
  const PARTIAL_COLOR = '#fc9272';

  // Elevation bands used when building the tilesets: [elev_min, elev_max, color].
  // The first and last bands are open-ended in the legend (below -2 m, 20 m and above).
  const BANDS = [
    [-10, -2, '#1d3f8f'], [-2, -1, '#3a6fc4'], [-1, 0, '#86afe3'],
    [0, 1, '#f6efb8'], [1, 2, '#e6df8c'], [2, 3, '#c6d679'], [3, 4, '#9fc66b'],
    [4, 5, '#79b463'], [5, 7, '#579d5b'], [7, 10, '#3d8350'],
    [10, 15, '#8e8048'], [15, 20, '#a0673a'], [20, 40, '#74472a']
  ];

  function bandLabel(min, max) {
    if (min <= -10) return `${max}m 未満`;
    if (max >= 40) return `${min}m 以上`;
    return `${min} 〜 ${max}m`;
  }

  // fill-color by the band's elev_min
  function bandColorExpr(bands = BANDS) {
    const expr = ['step', ['get', 'elev_min'], bands[0][2]];
    for (let i = 1; i < bands.length; i++) expr.push(bands[i][0], bands[i][2]);
    return expr;
  }

  // Fully below H: strong red. Partly below H (band straddles H): light red.
  function floodColorExpr(h) {
    return ['case',
      ['<=', ['get', 'elev_max'], h], FULL_COLOR,
      ['<', ['get', 'elev_min'], h], PARTIAL_COLOR,
      '#ffffff'];
  }

  // Bands entirely at or above H are hidden
  function floodOpacityExpr(h, op) {
    return ['case', ['<', ['get', 'elev_min'], h], op, 0];
  }

  // Which tile zoom a source covering minzoom..maxzoom draws at map zoom z
  function tileStatus(z, minzoom, maxzoom) {
    const tz = Math.floor(z);
    const range = `（タイル z${minzoom}〜${maxzoom}）`;
    if (tz < minzoom) return { text: `タイルなし ${range}`, cls: 'none' };
    if (tz > maxzoom) return { text: `z${maxzoom} タイルを拡大表示 ${range}`, cls: 'over' };
    return { text: `z${tz} タイルを表示 ${range}`, cls: '' };
  }

  // Bands are [elev_min, elev_max] or null; only two found bands can differ
  const bandsDiffer = (a, b) => !!(a && b && (a[0] !== b[0] || a[1] !== b[1]));

  return { BANDS, FULL_COLOR, PARTIAL_COLOR, bandLabel, bandColorExpr, floodColorExpr, floodOpacityExpr, tileStatus, bandsDiffer };
});
