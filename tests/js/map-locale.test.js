// Tests for js/map-locale.js. Run: node --test tests/js/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ML = require('../../js/map-locale.js');
const PN = require('../../js/page-nav.js');

const ROOT = path.join(__dirname, '..', '..');
const WV_US = ['match', ['get', 'worldview'], ['all', 'US'], true, false];

test('mapOptions asks for Japanese labels and the Japanese worldview', () => {
  assert.deepEqual(ML.mapOptions(), { language: 'ja', worldview: 'JP' });
});

test('rewriteWorldviewFilter points nested worldview matches at JP', () => {
  // admin-0-boundary in light-v11
  const filter = ['all', ['==', ['get', 'admin_level'], 0], ['==', ['get', 'disputed'], 'false'], WV_US];
  const out = ML.rewriteWorldviewFilter(filter);
  assert.deepEqual(out, ['all', ['==', ['get', 'admin_level'], 0], ['==', ['get', 'disputed'], 'false'],
    ['match', ['get', 'worldview'], ['all', 'JP'], true, false]]);
  // The input is left alone
  assert.deepEqual(filter[3], WV_US);
});

test('rewriteWorldviewFilter returns the same object when nothing changes', () => {
  const plain = ['==', ['get', 'class'], 'river'];
  assert.equal(ML.rewriteWorldviewFilter(plain), plain);
  const jp = ['all', ['match', ['get', 'worldview'], ['all', 'JP'], true, false]];
  assert.equal(ML.rewriteWorldviewFilter(jp), jp);
  assert.equal(ML.rewriteWorldviewFilter(undefined), undefined);
  // Other properties matched against a list are not touched
  const cls = ['match', ['get', 'class'], ['all', 'US'], true, false];
  assert.equal(ML.rewriteWorldviewFilter(cls), cls);
});

test('rewriteWorldviewFilter takes another worldview', () => {
  assert.deepEqual(ML.rewriteWorldviewFilter(WV_US, 'IN'), ['match', ['get', 'worldview'], ['all', 'IN'], true, false]);
});

test('setWorldviewFilters calls setFilter only on layers that change', () => {
  const layers = [
    { id: 'admin-0-boundary', filter: ['all', WV_US] },
    { id: 'water' },
    { id: 'road', filter: ['==', ['get', 'class'], 'primary'] },
    { id: 'country-label', filter: WV_US }
  ];
  const calls = [];
  const map = { getStyle: () => ({ layers }), setFilter: (id, f) => calls.push([id, f]) };
  assert.deepEqual(ML.setWorldviewFilters(map), ['admin-0-boundary', 'country-label']);
  assert.deepEqual(calls.map(([id]) => id), ['admin-0-boundary', 'country-label']);
  assert.deepEqual(calls[1][1], ['match', ['get', 'worldview'], ['all', 'JP'], true, false]);
});

test('every page loads js/map-locale.js and passes its options to the map', () => {
  for (const { href } of PN.PAGES) {
    const html = fs.readFileSync(path.join(ROOT, href), 'utf8');
    assert.match(html, /<script src="js\/map-locale\.js"><\/script>/, href);
    assert.match(html, /\.\.\.MapLocale\.mapOptions\(\)/, href);
    assert.match(html, /MapLocale\.apply\(map\)/, href);
  }
});
