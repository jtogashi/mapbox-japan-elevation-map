// Tests for the pure part of js/page-nav.js. Run: node --test tests/js/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const PN = require('../../js/page-nav.js');

const ROOT = path.join(__dirname, '..', '..');

test('every listed page exists and every viewer page is listed', () => {
  const listed = PN.PAGES.map((p) => p.href).sort();
  const onDisk = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).sort();
  assert.deepEqual(listed, onDisk);
});

test('every page loads the switcher, the URL settings and the shared stylesheet, and has a #panel', () => {
  for (const { href } of PN.PAGES) {
    const html = fs.readFileSync(path.join(ROOT, href), 'utf8');
    assert.match(html, /<script src="js\/page-nav\.js"><\/script>/, href);
    // Settings are shared through the URL on every page (js/url-state.js)
    assert.match(html, /<script src="js\/url-state\.js"><\/script>/, href);
    assert.match(html, /UrlState\.bind\(/, href);
    assert.match(html, /<link href="css\/common\.css" rel="stylesheet">/, href);
    assert.match(html, /<div id="panel">/, href);
  }
});

test('fileName takes the last path segment', () => {
  assert.equal(PN.fileName('/dem5a-raster.html'), 'dem5a-raster.html');
  assert.equal(PN.fileName('/sub/dir/dem10b-raster.html'), 'dem10b-raster.html');
  assert.equal(PN.fileName('/'), '');
  assert.equal(PN.fileName('/a%20b.html'), 'a b.html');
});

test('pagesFor marks only the current page', () => {
  const pages = PN.pagesFor('/dem10b-raster.html');
  assert.equal(pages.length, PN.PAGES.length);
  assert.deepEqual(pages.filter((p) => p.current).map((p) => p.href), ['dem10b-raster.html']);
  assert.equal(PN.pagesFor('/').some((p) => p.current), false);
});
