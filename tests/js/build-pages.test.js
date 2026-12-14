// Tests for scripts/build_pages.js. Run: node --test tests/js/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildSite, configJs } = require('../../scripts/build_pages.js');
const { PAGES } = require('../../js/page-nav.js');

// Shape of a public token; not a real one
const PK = 'pk.eyJ1IjoiZXhhbXBsZSIsImEiOiJ0ZXN0In0.AbCd-Ef_Gh12';
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pages-')), 'site');

test('buildSite publishes the pages, js/, css/, config.js and index.html only', () => {
  const out = tmp();
  const files = buildSite({ outDir: out, token: PK });
  assert.ok(files.includes('config.js'));
  assert.ok(files.includes('index.html'));
  PAGES.forEach((p) => assert.ok(files.includes(p.href), p.href));
  assert.ok(files.includes('js/token.js'));
  assert.ok(files.includes('css/common.css'));
  // Nothing outside the served set
  files.forEach((f) => assert.match(f, /^(js\/[^/]+\.js|css\/[^/]+\.css|[^/]+\.html|config\.js)$/, f));
  assert.deepEqual(fs.readdirSync(out).sort(), ['config.js', 'css', 'index.html', 'js', ...PAGES.map((p) => p.href)].sort());
});

test('config.js sets the token the pages read', () => {
  const out = tmp();
  buildSite({ outDir: out, token: `  ${PK}\n` });
  const window = {};
  new Function('window', fs.readFileSync(path.join(out, 'config.js'), 'utf8'))(window);
  assert.equal(window.MAPBOX_ACCESS_TOKEN, PK);
});

test('configJs escapes the token as a string literal', () => {
  assert.match(configJs(PK), new RegExp(`window\\.MAPBOX_ACCESS_TOKEN = "${PK.replace(/\./g, '\\.')}";`));
});

test('index.html sends the site root to the first page', () => {
  const out = tmp();
  buildSite({ outDir: out, token: PK });
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(html, new RegExp(`content="0; url=${PAGES[0].href}"`));
});

test('without a token no config.js is written', () => {
  const out = tmp();
  for (const token of [undefined, '', '  ']) {
    fs.rmSync(out, { recursive: true, force: true });
    const files = buildSite({ outDir: out, token });
    assert.ok(!files.includes('config.js'));
    assert.ok(!fs.existsSync(path.join(out, 'config.js')));
  }
});

test('secret, temporary and malformed tokens stop the build without echoing them', () => {
  for (const token of ['sk.c2VjcmV0.sig', 'tk.dGVtcA.sig', 'pk.YOUR_PUBLIC_TOKEN']) {
    const out = tmp();
    assert.throws(() => buildSite({ outDir: out, token }), (e) => {
      assert.match(e.message, /MAPBOX_PUBLIC_TOKEN が使えません/);
      assert.ok(!e.message.includes(token), 'the message must not contain the token');
      return true;
    });
    assert.ok(!fs.existsSync(out), 'nothing is written');
  }
});

test('a non-empty output folder is refused', () => {
  const out = tmp();
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'keep.txt'), 'x');
  assert.throws(() => buildSite({ outDir: out, token: PK }), /空ではありません/);
  assert.deepEqual(fs.readdirSync(out), ['keep.txt']);
});
