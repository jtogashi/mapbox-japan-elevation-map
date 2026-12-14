// Display settings <-> URL query parameters, so a URL can be shared with its settings.
// Each page describes its settings with a schema: { key: field }, where a field is one of
//   { type: 'number', min, max }     a finite number in [min, max]
//   { type: 'enum', values: [...] }  one of the listed strings
//   { type: 'bool' }                 '1' / '0' in the URL
//   { type: 'numbers' }              comma-separated finite numbers ("-1,0,1")
// Only values that differ from the page's defaults are written, and parameters the schema does not
// know (such as ?region=) are kept. The camera position lives in the hash (GL JS `hash: true`).
// Loaded as a classic <script> it defines window.UrlState; under Node it is a CommonJS module.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.UrlState = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // One URL value -> the setting, or undefined when it is missing or invalid
  function parseValue(text, field) {
    if (text === null || text === undefined) return undefined;
    const s = String(text).trim();
    switch (field.type) {
      case 'number': {
        if (s === '') return undefined;
        const v = Number(s);
        if (!Number.isFinite(v)) return undefined;
        if (field.min !== undefined && v < field.min) return undefined;
        if (field.max !== undefined && v > field.max) return undefined;
        return v;
      }
      case 'enum':
        return field.values.includes(s) ? s : undefined;
      case 'bool':
        if (s === '1' || s === 'true') return true;
        if (s === '0' || s === 'false') return false;
        return undefined;
      case 'numbers': {
        const vals = s.split(',').filter((x) => x.trim() !== '').map(Number);
        if (!vals.length || vals.some((v) => !Number.isFinite(v))) return undefined;
        return vals;
      }
      default:
        throw new Error(`Unknown field type: ${field.type}`);
    }
  }

  // One setting -> its URL text
  function formatValue(value, field) {
    switch (field.type) {
      case 'bool': return value ? '1' : '0';
      case 'numbers': return value.map(String).join(',');
      default: return String(value);
    }
  }

  function sameValue(a, b, field) {
    if (field.type === 'numbers') return Array.isArray(a) && Array.isArray(b) && formatValue(a, field) === formatValue(b, field);
    return a === b;
  }

  // Settings found in the query string; invalid or missing ones are left out
  function parse(search, schema) {
    const params = new URLSearchParams(search || '');
    const out = {};
    Object.entries(schema).forEach(([key, field]) => {
      const v = parseValue(params.get(key), field);
      if (v !== undefined) out[key] = v;
    });
    return out;
  }

  // Query string ("?..." or "") for state: keeps unknown parameters of baseSearch, drops defaults
  function serialize(state, defaults, schema, baseSearch) {
    const params = new URLSearchParams(baseSearch || '');
    Object.entries(schema).forEach(([key, field]) => {
      if (!has(state, key) || (has(defaults, key) && sameValue(state[key], defaults[key], field))) {
        params.delete(key);
      } else {
        params.set(key, formatValue(state[key], field));
      }
    });
    // Commas are allowed in a query; keep "-1,0,1" readable instead of "-1%2C0%2C1"
    const qs = params.toString().replace(/%2C/gi, ',');
    return qs ? `?${qs}` : '';
  }

  // Browser only: returns update(), which writes state to the address bar (debounced, no new history
  // entry). The hash is read at write time so GL JS's camera hash is kept.
  function bind(state, defaults, schema, { delay = 250 } = {}) {
    let timer = null;
    const write = () => {
      timer = null;
      const search = serialize(state, defaults, schema, location.search);
      if (search === location.search) return;
      history.replaceState(history.state, '', `${location.pathname}${search}${location.hash}`);
    };
    return function update() {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(write, delay);
    };
  }

  return { parseValue, formatValue, parse, serialize, bind };
});
