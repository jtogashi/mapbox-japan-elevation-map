// Japanese labels and the Japanese worldview for every page's basemap.
// Loaded as a classic <script> it defines window.MapLocale; under Node it is a CommonJS module
// (only the pure functions are usable there).
//
// The worldview map option alone is not enough with the classic styles (light-v11): GL JS then asks for
// tiles with worldview=JP, which carry boundaries and labels tagged "JP" (plus "all"), but the style's
// filters still keep only ["all", "US"], so the national borders disappear. setWorldviewFilters() points
// those filters at the same worldview.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MapLocale = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LANGUAGE = 'ja';
  const WORLDVIEW = 'JP';

  // Spread into new mapboxgl.Map({...})
  const mapOptions = () => ({ language: LANGUAGE, worldview: WORLDVIEW });

  const isWorldviewGet = (e) => Array.isArray(e) && e.length === 2 && e[0] === 'get' && e[1] === 'worldview';

  // Copy of a filter expression where every ["match", ["get", "worldview"], [labels], ...] keeps
  // ["all", worldview] instead. Returns the same object when there is nothing to change.
  function rewriteWorldviewFilter(expr, worldview = WORLDVIEW) {
    if (!Array.isArray(expr)) return expr;
    let changed = false;
    const out = expr.map((e) => {
      const r = rewriteWorldviewFilter(e, worldview);
      if (r !== e) changed = true;
      return r;
    });
    if (out[0] === 'match' && isWorldviewGet(out[1]) && Array.isArray(out[2])) {
      const labels = ['all', worldview];
      if (out[2].length !== 2 || out[2][0] !== 'all' || out[2][1] !== worldview) {
        out[2] = labels;
        changed = true;
      }
    }
    return changed ? out : expr;
  }

  // Point the style's worldview filters at WORLDVIEW; returns the ids of the layers changed
  function setWorldviewFilters(map, worldview = WORLDVIEW) {
    const changed = [];
    (map.getStyle().layers || []).forEach((layer) => {
      if (!layer.filter) return;
      const f = rewriteWorldviewFilter(layer.filter, worldview);
      if (f !== layer.filter) {
        map.setFilter(layer.id, f);
        changed.push(layer.id);
      }
    });
    return changed;
  }

  // Call right after creating the map: rewrites the filters each time a style loads
  function apply(map) {
    const run = () => setWorldviewFilters(map);
    map.on('style.load', run);
    if (map.isStyleLoaded && map.isStyleLoaded()) run();
  }

  return { LANGUAGE, WORLDVIEW, mapOptions, rewriteWorldviewFilter, setWorldviewFilters, apply };
});
