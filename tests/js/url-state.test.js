// Tests for js/url-state.js. Run: node --test tests/js/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const US = require('../../js/url-state.js');

const SCHEMA = {
  mode: { type: 'enum', values: ['below', 'depth', 'bands'] },
  h: { type: 'number', min: -10, max: 100 },
  breaks: { type: 'numbers' },
  opacity: { type: 'number', min: 0, max: 1 },
  boundaries: { type: 'bool' }
};
const DEFAULTS = { mode: 'below', h: 3, breaks: [-1, 0, 1], opacity: 0.7, boundaries: true };

test('parse keeps valid values and drops invalid or unknown ones', () => {
  assert.deepEqual(US.parse('?mode=depth&h=-2.5&breaks=-1,0,5&opacity=0.4&boundaries=0&region=japan', SCHEMA),
    { mode: 'depth', h: -2.5, breaks: [-1, 0, 5], opacity: 0.4, boundaries: false });
  assert.deepEqual(US.parse('?mode=sea&h=abc&breaks=1,x&opacity=2&boundaries=maybe', SCHEMA), {});
  assert.deepEqual(US.parse('?h=&breaks=', SCHEMA), {});
  assert.deepEqual(US.parse('', SCHEMA), {});
});

test('parse accepts encoded commas and the words true/false', () => {
  assert.deepEqual(US.parse('?breaks=-1%2C0%2C2&boundaries=true', SCHEMA), { breaks: [-1, 0, 2], boundaries: true });
});

test('serialize writes only values that differ from the defaults', () => {
  assert.equal(US.serialize(DEFAULTS, DEFAULTS, SCHEMA, ''), '');
  assert.equal(US.serialize({ ...DEFAULTS, h: 5, boundaries: false }, DEFAULTS, SCHEMA, ''), '?h=5&boundaries=0');
  assert.equal(US.serialize({ ...DEFAULTS, breaks: [-1, 0, 2.5] }, DEFAULTS, SCHEMA, ''), '?breaks=-1,0,2.5');
});

test('serialize keeps unknown parameters and removes ones set back to the default', () => {
  assert.equal(US.serialize(DEFAULTS, DEFAULTS, SCHEMA, '?region=nansei&h=5'), '?region=nansei');
  assert.equal(US.serialize({ ...DEFAULTS, mode: 'bands' }, DEFAULTS, SCHEMA, '?region=nansei'), '?region=nansei&mode=bands');
});

test('serialize then parse gives the state back', () => {
  const state = { mode: 'depth', h: -1.25, breaks: [-2, 0, 10], opacity: 0.35, boundaries: false };
  assert.deepEqual({ ...DEFAULTS, ...US.parse(US.serialize(state, DEFAULTS, SCHEMA, ''), SCHEMA) }, state);
});
