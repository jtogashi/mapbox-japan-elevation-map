// Pure logic shared by dem5a-raster.html and dem10b-raster.html (no DOM, no map).
// Loaded as a classic <script> it defines window.RasterViewer; under Node it is a CommonJS module.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RasterViewer = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Lowest value the colour ramp covers. The data goes below this in a few places (harbours; -150 m in a
  // limestone quarry near Hachinohe); values below this are clamped to the first colour, which is the
  // right colour in every mode as long as H >= RANGE_MIN, so a deeper range would only cost
  // colour-boundary precision.
  const RANGE_MIN = -10;
  // GL JS bakes raster-color into a lookup table of this many steps over raster-color-range
  const LUT_STEPS = 1024;  // COLOR_RAMP_RES, raised from 256 to 1024 in GL JS v3.18.1
  // Cells cut at tiling time (> 50 m) carry region.aboveValue; everything at or above this is drawn as one class
  const ABOVE_THRESHOLD = 50.5;
  const ABOVE_COLOR = '#aeb7c1';
  const ABOVE_LABEL = '50m 超（タイル作成時に除外）';
  const CLEAR = 'rgba(0, 0, 0, 0)';
  // Depth classes (H - elevation), shallow to deep
  const DEPTH_CLASSES = [
    [0, 0.3, '#fbe7a1'], [0.3, 1, '#f9c46b'], [1, 2, '#f39a4c'],
    [2, 5, '#e2603a'], [5, 10, '#c0392b'], [10, Infinity, '#7b1d3a']
  ];
  const BELOW_COLOR = '#d7301f';
  const BAND_STOPS = ['#1d3f8f', '#86afe3', '#f6efb8', '#c6d679', '#579d5b', '#8e8048', '#74472a'];
  const EARTH_CIRCUMFERENCE = 40075016.686;

  const fmt = (v) => `${Number(v.toFixed(2))}m`;

  // ---- Regions and tileset parts ----

  // Pick the region named by ?region=<key>, or the first one
  function pickRegion(regions, search) {
    const wanted = new URLSearchParams(search || '').get('region');
    const key = Object.prototype.hasOwnProperty.call(regions, wanted) ? wanted : Object.keys(regions)[0];
    return { key, region: regions[key] };
  }

  // Normalise single-tileset regions to one part; each part gets its own source and layer "dem-<i>"
  function normalizeParts(region) {
    return (region.parts || [{ tileset: region.tileset, bounds: region.bounds }])
      .map((part, i) => ({ ...part, id: `dem-${i}` }));
  }

  // Union of all parts' bounds
  function unionBounds(parts) {
    return [
      [Math.min(...parts.map((q) => q.bounds[0][0])), Math.min(...parts.map((q) => q.bounds[0][1]))],
      [Math.max(...parts.map((q) => q.bounds[1][0])), Math.max(...parts.map((q) => q.bounds[1][1]))]
    ];
  }

  // Edges count as inside
  const inBounds = (b, ll) => ll.lng >= b[0][0] && ll.lng <= b[1][0] && ll.lat >= b[0][1] && ll.lat <= b[1][1];

  // Outline of each part's bounds, for the data extent layer
  function extentLines(parts) {
    return parts.map(({ bounds: b }) => [
      [b[0][0], b[0][1]], [b[1][0], b[0][1]], [b[1][0], b[1][1]], [b[0][0], b[1][1]], [b[0][0], b[0][1]]
    ]);
  }

  // "a.b.c" for one part, "a.b-p*（N 本を重ねる）" for the nationwide p1..p5 set
  function tilesetLabel(parts) {
    return parts.length === 1
      ? parts[0].tileset : `${parts[0].tileset.replace(/-p1-.*$/, '-p*')}（${parts.length} 本を重ねる）`;
  }

  // ---- Colours and styles ----

  // Interpolate a sequential palette for an arbitrary number of bands
  function bandColors(n) {
    const stops = BAND_STOPS;
    const toRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1);
      const p = t * (stops.length - 1);
      const k = Math.min(Math.floor(p), stops.length - 2);
      const a = toRgb(stops[k]); const b = toRgb(stops[k + 1]);
      const f = p - k;
      out.push(`rgb(${a.map((c, j) => Math.round(c + (b[j] - c) * f)).join(',')})`);
    }
    return out;
  }

  // raster-color, raster-color-range and legend rows for state { mode, h, breaks }
  function buildBaseStyle(state) {
    if (state.mode === 'below') {
      const h = state.h;
      return {
        color: ['step', ['raster-value'], BELOW_COLOR, h, CLEAR],
        range: [RANGE_MIN, Math.max(h, RANGE_MIN + 1) + 0.5],
        legend: [[BELOW_COLOR, `標高 ${fmt(h)} 未満`]]
      };
    }
    if (state.mode === 'depth') {
      const h = state.h;
      // Steps in elevation: deepest class first (lowest elevation)
      const deepToShallow = [...DEPTH_CLASSES].reverse();
      const expr = ['step', ['raster-value'], deepToShallow[0][2]];
      deepToShallow.slice(1).forEach(([, max, c]) => { expr.push(h - max, c); });
      expr.push(h, CLEAR);
      return {
        color: expr,
        range: [RANGE_MIN, Math.max(h, RANGE_MIN + 1) + 0.5],
        legend: DEPTH_CLASSES.map(([min, max, c]) => [c,
          max === Infinity ? `浸水深 ${min}m 以上（標高 ${fmt(h - min)} 以下）` : `浸水深 ${min}〜${max}m`])
      };
    }
    // Bands: every class is painted, including the one above the last break
    const b = state.breaks;
    const colors = bandColors(b.length + 1);
    const expr = ['step', ['raster-value'], colors[0]];
    b.forEach((v, i) => { expr.push(v, colors[i + 1]); });
    const legend = [[colors[0], `${fmt(b[0])} 未満`]];
    for (let i = 0; i < b.length - 1; i++) legend.push([colors[i + 1], `${fmt(b[i])} 〜 ${fmt(b[i + 1])}`]);
    legend.push([colors[b.length], `${fmt(b[b.length - 1])} 以上`]);
    return {
      color: expr,
      range: [Math.min(RANGE_MIN, b[0] - 1), b[b.length - 1] + 1],
      legend
    };
  }

  // buildBaseStyle plus, when the region has an aboveValue, one grey class for the cut cells
  function buildStyle(state, region) {
    const s = buildBaseStyle(state);
    if (region.aboveValue === undefined) return s;
    // Drop stops at or above the threshold, then paint the marker value in its own colour.
    const expr = s.color.slice(0, 3);
    for (let i = 3; i < s.color.length; i += 2) {
      if (s.color[i] < ABOVE_THRESHOLD) expr.push(s.color[i], s.color[i + 1]);
    }
    expr.push(ABOVE_THRESHOLD, ABOVE_COLOR);
    return {
      color: expr,
      range: [s.range[0], Math.max(s.range[1], region.aboveValue + 1)],
      legend: [...s.legend, [ABOVE_COLOR, ABOVE_LABEL]]
    };
  }

  // Width in metres of one colour-table step over a raster-color-range
  const colorStep = (range, steps = LUT_STEPS) => (range[1] - range[0]) / (steps - 1);

  function precisionText(range, steps = LUT_STEPS) {
    return `色の境目の精度：約 ${(colorStep(range, steps) * 100).toFixed(1)}cm` +
      `（raster-color-range ${range[0]}〜${range[1]}m を ${steps} 段階で塗るため）`;
  }

  // ---- Info box ----

  function metersPerPixel(z, lat, tileSize) {
    return EARTH_CIRCUMFERENCE * Math.cos(lat * Math.PI / 180) / (tileSize * Math.pow(2, z));
  }

  // Which tile zoom is drawn at map zoom z, for a tileset covering tileMin..tileMax
  function tileLabel(z, tileMin, tileMax) {
    const rz = Math.round(z);
    if (rz < tileMin) return 'タイルなし';
    if (rz > tileMax) return `z${tileMax} を拡大表示`;
    return `z${rz}`;
  }

  // queryRasterValue returns {layer: {band: [v]}} (or a bare value / array in other versions)
  function unwrapRasterValue(res) {
    let v = res && typeof res === 'object' && !Array.isArray(res) ? Object.values(res)[0] : res;
    if (Array.isArray(v)) v = v[0];
    if (v && typeof v === 'object') v = Object.values(v)[0];
    if (Array.isArray(v)) v = v[0];
    return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  }

  // Text for the cursor elevation; noDataText depends on the page
  function elevationText(v, region, noDataText) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return noDataText;
    if (region.aboveValue !== undefined && v >= ABOVE_THRESHOLD) return '50m 超';
    return `${v.toFixed(2)}m`;
  }

  // ---- Controls ----

  // H is kept to centimetres
  const roundH = (v) => Math.round(v * 100) / 100;

  // "1, 0、 -1  5" -> { breaks: [-1, 0, 1, 5] } (sorted, unique) or { error }
  function parseBreaks(text) {
    const vals = text.split(/[,、\s]+/).filter((s) => s !== '').map(Number);
    if (!vals.length || vals.some((v) => !Number.isFinite(v))) return { error: '数値をカンマ区切りで入力してください' };
    return { breaks: [...new Set(vals)].sort((a, b) => a - b) };
  }

  return {
    RANGE_MIN, LUT_STEPS, ABOVE_THRESHOLD, ABOVE_COLOR, CLEAR, DEPTH_CLASSES, BELOW_COLOR,
    fmt, pickRegion, normalizeParts, unionBounds, inBounds, extentLines, tilesetLabel,
    bandColors, buildBaseStyle, buildStyle, colorStep, precisionText,
    metersPerPixel, tileLabel, unwrapRasterValue, elevationText, roundH, parseBreaks
  };
});
