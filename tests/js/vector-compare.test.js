// Tests for js/vector-compare.js. Run: node --test tests/js/
const test = require('node:test');
const assert = require('node:assert/strict');
const VC = require('../../js/vector-compare.js');

test('bands are contiguous and rise', () => {
  for (let i = 1; i < VC.BANDS.length; i++) {
    assert.equal(VC.BANDS[i][0], VC.BANDS[i - 1][1], `band ${i} starts where band ${i - 1} ends`);
    assert.ok(VC.BANDS[i][1] > VC.BANDS[i][0]);
  }
});

test('bandLabel opens the outer bands', () => {
  assert.equal(VC.bandLabel(-10, -2), '-2m 未満');
  assert.equal(VC.bandLabel(20, 40), '20m 以上');
  assert.equal(VC.bandLabel(0, 1), '0 〜 1m');
});

test('bandColorExpr steps on elev_min with one colour per band', () => {
  const expr = VC.bandColorExpr();
  assert.deepEqual(expr.slice(0, 3), ['step', ['get', 'elev_min'], VC.BANDS[0][2]]);
  assert.equal((expr.length - 3) / 2, VC.BANDS.length - 1);
  assert.deepEqual(expr.slice(3, 5), [VC.BANDS[1][0], VC.BANDS[1][2]]);
  assert.deepEqual(VC.bandColorExpr([[0, 1, '#a'], [1, 2, '#b']]), ['step', ['get', 'elev_min'], '#a', 1, '#b']);
});

test('flood expressions split full, partial and dry bands', () => {
  // Evaluate the case expressions for one band
  const evalCase = (expr, band) => {
    const get = (k) => (k === 'elev_min' ? band[0] : band[1]);
    for (let i = 1; i < expr.length - 1; i += 2) {
      const [op, [, key], h] = expr[i];
      const v = get(key);
      if (op === '<=' ? v <= h : v < h) return expr[i + 1];
    }
    return expr[expr.length - 1];
  };
  const h = 3;
  const color = VC.floodColorExpr(h);
  const opacity = VC.floodOpacityExpr(h, 0.7);
  assert.equal(evalCase(color, [2, 3]), VC.FULL_COLOR);      // top of band == H
  assert.equal(evalCase(color, [2.5, 4]), VC.PARTIAL_COLOR); // straddles H
  assert.equal(evalCase(opacity, [2.5, 4]), 0.7);
  assert.equal(evalCase(opacity, [3, 4]), 0);                 // starts at H: dry
});

test('tileStatus', () => {
  assert.deepEqual(VC.tileStatus(8.9, 9, 16), { text: 'タイルなし （タイル z9〜16）', cls: 'none' });
  assert.deepEqual(VC.tileStatus(9, 9, 16), { text: 'z9 タイルを表示 （タイル z9〜16）', cls: '' });
  assert.deepEqual(VC.tileStatus(16.99, 9, 16), { text: 'z16 タイルを表示 （タイル z9〜16）', cls: '' });
  assert.deepEqual(VC.tileStatus(17, 9, 16), { text: 'z16 タイルを拡大表示 （タイル z9〜16）', cls: 'over' });
});

test('bandsDiffer only when both bands are known', () => {
  assert.equal(VC.bandsDiffer([0, 1], [0, 1]), false);
  assert.equal(VC.bandsDiffer([0, 1], [1, 2]), true);
  assert.equal(VC.bandsDiffer(null, [1, 2]), false);
  assert.equal(VC.bandsDiffer([0, 1], null), false);
});
