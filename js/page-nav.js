// Links between the viewer pages, shown at the top of each page's #panel.
// Loaded as a classic <script> it defines window.PageNav and mounts itself once the DOM is ready
// (so the links work even when the page script stops, e.g. without a token);
// under Node it is a CommonJS module.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.PageNav = api;
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => api.mount());
      else api.mount();
    }
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Every viewer page, in the order shown. Add a new page here and it appears on all pages.
  const PAGES = [
    { href: 'dem5a-raster.html', label: '全国 5A', kind: '標高しきい値' },
    { href: 'dem10b-raster.html', label: '南西諸島 10B', kind: '標高しきい値' },
    { href: 'dem5a-vs-dem1a-vector.html', label: '5m / 1m 比較', kind: '東京東部・標高帯' },
    { href: 'mapbox-terrain-dem-raster.html', label: 'Terrain-DEM', kind: 'Mapbox 標準の標高' }
  ];

  // File name of the page a pathname points at; "/" and "/dir/" count as no page
  function fileName(pathname) {
    const last = String(pathname || '').split('/').pop();
    return decodeURIComponent(last);
  }

  // PAGES with current: true on the page at pathname
  function pagesFor(pathname, pages = PAGES) {
    const name = fileName(pathname);
    return pages.map((p) => ({ ...p, current: p.href === name }));
  }

  function mount(container) {
    const panel = container || document.getElementById('panel');
    if (!panel || document.getElementById('page-nav')) return;
    const nav = document.createElement('nav');
    nav.id = 'page-nav';
    nav.setAttribute('aria-label', 'ページの切り替え');
    const title = document.createElement('div');
    title.className = 'nav-title';
    title.textContent = 'ページ';
    const list = document.createElement('div');
    list.className = 'nav-list';
    pagesFor(location.pathname).forEach((p) => {
      const a = document.createElement('a');
      a.href = p.href;
      a.textContent = p.label;
      const kind = document.createElement('span');
      kind.className = 'nav-kind';
      kind.textContent = p.kind;
      a.appendChild(kind);
      if (p.current) {
        a.setAttribute('aria-current', 'page');
        a.addEventListener('click', (e) => e.preventDefault());
      }
      list.appendChild(a);
    });
    nav.append(title, list);
    panel.prepend(nav);
  }

  return { PAGES, fileName, pagesFor, mount };
});
