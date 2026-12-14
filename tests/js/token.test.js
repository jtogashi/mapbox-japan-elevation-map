// Tests for the pure part of js/token.js. Run: node --test tests/js/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const MT = require('../../js/token.js');

// Shape of a public token; not a real one
const PK = 'pk.eyJ1IjoiZXhhbXBsZSIsImEiOiJ0ZXN0In0.AbCd-Ef_Gh12';

test('checkToken accepts a public token and trims it', () => {
  assert.deepEqual(MT.checkToken(`  ${PK}\n`), { token: PK });
});

test('checkToken rejects empty, secret, temporary and malformed tokens', () => {
  for (const t of ['', '   ', null, undefined]) assert.ok(MT.checkToken(t).error, String(t));
  assert.match(MT.checkToken('sk.abc.def').error, /秘密トークン/);
  assert.match(MT.checkToken('tk.abc.def').error, /一時トークン/);
  // The placeholder in config.example.js has no signature part
  assert.ok(MT.checkToken('pk.YOUR_PUBLIC_TOKEN').error);
  assert.ok(MT.checkToken('pk.abc.def ghi').error);
  assert.ok(MT.checkToken('eyJ1.abc').error);
});

test('resolveToken prefers the browser, then config.js', () => {
  const other = 'pk.b3RoZXI.sig';
  assert.deepEqual(MT.resolveToken(PK, other), { token: PK, source: 'browser' });
  assert.deepEqual(MT.resolveToken(null, other), { token: other, source: 'config' });
  // A broken stored value or the placeholder does not count
  assert.deepEqual(MT.resolveToken('garbage', other), { token: other, source: 'config' });
  assert.deepEqual(MT.resolveToken(null, 'pk.YOUR_PUBLIC_TOKEN'), { token: null, source: null });
  assert.deepEqual(MT.resolveToken(null, undefined), { token: null, source: null });
});

test('maskToken keeps the head and tail only', () => {
  assert.equal(MT.maskToken(PK), 'pk.eyJ1Ijo…Gh12');
  assert.equal(MT.maskToken('pk.short'), 'pk.short');
  assert.equal(MT.maskToken(null), '');
});

test('isAuthError matches 401 and 403 only', () => {
  assert.equal(MT.isAuthError({ error: { status: 401 } }), true);
  assert.equal(MT.isAuthError({ error: { status: 403 } }), true);
  assert.equal(MT.isAuthError({ error: { status: 404 } }), false);
  assert.equal(MT.isAuthError({ error: new Error('x') }), false);
  assert.equal(MT.isAuthError(undefined), false);
});
