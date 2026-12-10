// Tests for js/raster-viewer.js. Run: node --test tests/js/
const test = require('node:test');
const assert = require('node:assert/strict');
const RV = require('../../js/raster-viewer.js');

const NATION = {
  name: '全国',
  parts: [
    { tileset: 'u.tsunami-dem5a-jp-p1-kyushu', bounds: [[127.625, 26.0], [133.0, 35.0]] },
    { tileset: 'u.tsunami-dem5a-jp-p5-hokkaido', bounds: [[139.375, 40.0], [145.875, 45.5833333]] }
  ],
  aboveValue: 51
};
const NANSEI = { name: '南西諸島', tileset: 'u.tsunami-dem10b-raster', bounds: [[122.875, 24.0], [128.375, 27.1666667]] };

// Pairs of [stop, colour] after the default colour of a step expression
const stops = (expr) => {
  const out = [];
  for (let i = 3; i < expr.length; i += 2) out.push([expr[i], expr[i + 1]]);
  return out;
};

test('fmt drops trailing zeros and rounds to centimetres', () => {
  assert.equal(RV.fmt(3), '3m');
  assert.equal(RV.fmt(-2.5), '-2.5m');
  assert.equal(RV.fmt(1.005), '1m');
  assert.equal(RV.fmt(7.256), '7.26m');
});

test('pickRegion uses ?region= when it names a region, else the first', () => {
  const regions = { japan: NATION, nansei: NANSEI };
  assert.equal(RV.pickRegion(regions, '?region=nansei').key, 'nansei');
  assert.equal(RV.pickRegion(regions, '').key, 'japan');
  assert.equal(RV.pickRegion(regions, '?region=mars').key, 'japan');
  // Inherited object properties are not regions
  assert.equal(RV.pickRegion(regions, '?region=constructor').key, 'japan');
});

test('normalizeParts gives single-tileset regions one part, with dem-<i> ids', () => {
  assert.deepEqual(RV.normalizeParts(NANSEI),
    [{ tileset: NANSEI.tileset, bounds: NANSEI.bounds, id: 'dem-0' }]);
  assert.deepEqual(RV.normalizeParts(NATION).map((p) => p.id), ['dem-0', 'dem-1']);
});

test('unionBounds and extentLines cover every part', () => {
  const parts = RV.normalizeParts(NATION);
  assert.deepEqual(RV.unionBounds(parts), [[127.625, 26.0], [145.875, 45.5833333]]);
  const lines = RV.extentLines(parts);
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0], [[127.625, 26], [133, 26], [133, 35], [127.625, 35], [127.625, 26]]);
});

test('inBounds includes the edges', () => {
  const b = [[0, 0], [10, 5]];
  assert.ok(RV.inBounds(b, { lng: 5, lat: 2 }));
  assert.ok(RV.inBounds(b, { lng: 10, lat: 0 }));
  assert.ok(!RV.inBounds(b, { lng: 10.01, lat: 2 }));
  assert.ok(!RV.inBounds(b, { lng: 5, lat: -0.01 }));
});

test('tilesetLabel collapses the p1..pN set', () => {
  assert.equal(RV.tilesetLabel(RV.normalizeParts(NANSEI)), 'u.tsunami-dem10b-raster');
  assert.equal(RV.tilesetLabel(RV.normalizeParts(NATION)), 'u.tsunami-dem5a-jp-p*（2 本を重ねる）');
});

test('bandColors starts and ends on the palette ends', () => {
  assert.deepEqual(RV.bandColors(1), ['rgb(29,63,143)']);
  assert.deepEqual(RV.bandColors(2), ['rgb(29,63,143)', 'rgb(116,71,42)']);
  // With as many bands as palette stops, each band is one stop
  assert.deepEqual(RV.bandColors(7), ['rgb(29,63,143)', 'rgb(134,175,227)', 'rgb(246,239,184)',
    'rgb(198,214,121)', 'rgb(87,157,91)', 'rgb(142,128,72)', 'rgb(116,71,42)']);
  assert.equal(new Set(RV.bandColors(20)).size, 20);
});

test('below mode paints values under H and clears the rest', () => {
  const s = RV.buildBaseStyle({ mode: 'below', h: 3 });
  assert.deepEqual(s.color, ['step', ['raster-value'], RV.BELOW_COLOR, 3, RV.CLEAR]);
  // The range ends just above H so H falls inside the colour table
  assert.deepEqual(s.range, [RV.RANGE_MIN, 3.5]);
  assert.deepEqual(s.legend, [[RV.BELOW_COLOR, '標高 3m 未満']]);
  // A range never collapses when H is at or below RANGE_MIN
  assert.deepEqual(RV.buildBaseStyle({ mode: 'below', h: -10 }).range, [-10, -8.5]);
});

test('depth mode steps from deepest to shallowest class', () => {
  const s = RV.buildBaseStyle({ mode: 'depth', h: 3 });
  assert.equal(s.color[2], '#7b1d3a');
  assert.deepEqual(stops(s.color).map(([v]) => v), [-7, -2, 1, 2, 2.7, 3]);
  assert.equal(s.color[s.color.length - 1], RV.CLEAR);
  // Stops must rise, or GL JS rejects the step expression
  const values = stops(s.color).map(([v]) => v);
  assert.deepEqual(values, [...values].sort((a, b) => a - b));
  assert.equal(s.legend.length, RV.DEPTH_CLASSES.length);
  assert.equal(s.legend.at(-1)[1], '浸水深 10m 以上（標高 -7m 以下）');
});

test('bands mode has one more class than breaks, and a legend row for each', () => {
  const s = RV.buildBaseStyle({ mode: 'bands', h: 0, breaks: [0, 5, 10] });
  assert.deepEqual(stops(s.color).map(([v]) => v), [0, 5, 10]);
  assert.deepEqual(s.legend.map(([, t]) => t), ['0m 未満', '0m 〜 5m', '5m 〜 10m', '10m 以上']);
  assert.deepEqual(s.range, [-10, 11]);
  // A break below RANGE_MIN widens the range so its class stays visible
  assert.deepEqual(RV.buildBaseStyle({ mode: 'bands', breaks: [-20, 0] }).range, [-21, 1]);
});

test('buildStyle leaves regions without aboveValue untouched', () => {
  const state = { mode: 'below', h: 3 };
  assert.deepEqual(RV.buildStyle(state, NANSEI), RV.buildBaseStyle(state));
});

test('buildStyle adds the grey class for cut cells and drops stops at or above it', () => {
  const s = RV.buildStyle({ mode: 'bands', breaks: [10, 50.5, 60] }, NATION);
  assert.deepEqual(stops(s.color).map(([v]) => v), [10, RV.ABOVE_THRESHOLD]);
  assert.equal(s.color.at(-1), RV.ABOVE_COLOR);
  // The marker value 51 must fall inside the colour range
  assert.ok(s.range[1] >= NATION.aboveValue + 1);
  assert.equal(s.legend.at(-1)[0], RV.ABOVE_COLOR);
});

test('the marker value is painted grey in every mode', () => {
  // Evaluate a step expression the way GL JS does, after clamping to the range
  const paint = (s, v) => {
    const x = Math.min(Math.max(v, s.range[0]), s.range[1]);
    let c = s.color[2];
    for (const [stop, colour] of stops(s.color)) if (x >= stop) c = colour;
    return c;
  };
  for (const mode of ['below', 'depth', 'bands']) {
    for (const h of [0, 3, 20, 49.9]) {
      const s = RV.buildStyle({ mode, h, breaks: [-1, 0, 1, 2, 3, 5, 10, 20] }, NATION);
      assert.equal(paint(s, NATION.aboveValue), RV.ABOVE_COLOR, `${mode} h=${h}`);
      assert.notEqual(paint(s, 49), RV.ABOVE_COLOR, `${mode} h=${h}`);
    }
  }
});

test('colour-table precision', () => {
  assert.equal(RV.colorStep([0, 1023]), 1);
  assert.equal(RV.precisionText([-10, 52]),
    '色の境目の精度：約 6.1cm（raster-color-range -10〜52m を 1024 段階で塗るため）');
});

test('metersPerPixel halves with each zoom and shrinks with latitude', () => {
  const z0 = RV.metersPerPixel(0, 0, 512);
  assert.ok(Math.abs(z0 - 40075016.686 / 512) < 1e-6);
  assert.ok(Math.abs(RV.metersPerPixel(1, 0, 512) - z0 / 2) < 1e-6);
  assert.ok(Math.abs(RV.metersPerPixel(0, 60, 512) - z0 / 2) < 1e-6);
});

test('tileLabel', () => {
  assert.equal(RV.tileLabel(4.49, 5, 12), 'タイルなし');
  assert.equal(RV.tileLabel(4.5, 5, 12), 'z5');
  assert.equal(RV.tileLabel(12.49, 5, 12), 'z12');
  assert.equal(RV.tileLabel(12.5, 5, 12), 'z12 を拡大表示');
});

test('unwrapRasterValue accepts the shapes queryRasterValue returns', () => {
  assert.equal(RV.unwrapRasterValue({ elevation: { 'band-1': [3.25] } }), 3.25);
  assert.equal(RV.unwrapRasterValue({ elevation: [4] }), 4);
  assert.equal(RV.unwrapRasterValue([5]), 5);
  assert.equal(RV.unwrapRasterValue(6), 6);
  assert.equal(RV.unwrapRasterValue(0), 0);
  for (const none of [null, undefined, {}, [], { elevation: {} }, { elevation: { 'band-1': [] } }, NaN, 'x']) {
    assert.equal(RV.unwrapRasterValue(none), undefined, JSON.stringify(none));
  }
});

test('elevationText', () => {
  assert.equal(RV.elevationText(undefined, NATION, 'なし'), 'なし');
  assert.equal(RV.elevationText(3.456, NATION, 'なし'), '3.46m');
  assert.equal(RV.elevationText(51, NATION, 'なし'), '50m 超');
  assert.equal(RV.elevationText(50.4, NATION, 'なし'), '50.40m');
  // Without a marker value, 51 is a real height
  assert.equal(RV.elevationText(51, NANSEI, 'なし'), '51.00m');
});

test('roundH keeps centimetres', () => {
  assert.equal(RV.roundH(3.14159), 3.14);
  assert.equal(RV.roundH(-0.005), -0);
});

test('parseBreaks sorts, removes duplicates and accepts Japanese commas', () => {
  assert.deepEqual(RV.parseBreaks('10, 0、5  5\n-1'), { breaks: [-1, 0, 5, 10] });
  assert.deepEqual(RV.parseBreaks(' 3 '), { breaks: [3] });
  assert.ok(RV.parseBreaks('').error);
  assert.ok(RV.parseBreaks('1, x').error);
  assert.ok(RV.parseBreaks('1, Infinity').error);
});
