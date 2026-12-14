// Mapbox access token for every page: entered in a dialog and kept in this browser (localStorage),
// with config.js (window.MAPBOX_ACCESS_TOKEN) as the fallback.
// Loaded as a classic <script> it defines window.MapboxToken; under Node it is a CommonJS module
// (only the pure functions are usable there).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MapboxToken = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // localStorage is per origin, so every page served from the same host:port shares the token
  const STORAGE_KEY = 'mapboxAccessToken';
  // Public tokens are "pk." + base64url payload + "." + signature
  const PUBLIC_TOKEN_RE = /^pk\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

  // ---- Pure logic ----

  // Text from the input -> { token } or { error }
  function checkToken(text) {
    const t = String(text ?? '').trim();
    if (t === '') return { error: 'トークンを入力してください' };
    if (/^sk\./.test(t)) {
      return { error: '秘密トークン（sk.）はブラウザに置かないでください。公開トークン（pk.）を使います' };
    }
    if (/^tk\./.test(t)) return { error: '一時トークン（tk.）ではなく、公開トークン（pk.）を入れてください' };
    if (!PUBLIC_TOKEN_RE.test(t)) return { error: '公開トークンは「pk.」で始まり、途中に「.」がもう 1 つある文字列です' };
    return { token: t };
  }

  const isUsable = (t) => typeof t === 'string' && checkToken(t).token !== undefined;

  // The token saved in this browser wins over config.js, so it can be changed without editing files
  function resolveToken(stored, configured) {
    if (isUsable(stored)) return { token: stored.trim(), source: 'browser' };
    if (isUsable(configured)) return { token: configured.trim(), source: 'config' };
    return { token: null, source: null };
  }

  // "pk.eyJ1Ij…Wxyz": enough to tell tokens apart without showing all of it
  function maskToken(t) {
    if (typeof t !== 'string' || t.length <= 16) return t || '';
    return `${t.slice(0, 10)}…${t.slice(-4)}`;
  }

  // HTTP status of a GL JS 'error' event that means the token was refused
  function isAuthError(ev) {
    const status = ev && ev.error && ev.error.status;
    return status === 401 || status === 403;
  }

  // ---- Browser UI ----

  function readStored() {
    try { return localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
  }
  function writeStored(t) {
    try {
      if (t === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, t);
      return true;
    } catch (e) {
      return false;
    }
  }
  const current = () => resolveToken(readStored(), window.MAPBOX_ACCESS_TOKEN);

  const CSS = `
    #mbt-button {
      position: fixed; top: 10px; left: 50%; transform: translateX(-50%); z-index: 20;
      border: 1px solid #d9dee3; background: rgba(255, 255, 255, 0.96); border-radius: 14px;
      padding: 3px 10px; font: 12px system-ui, -apple-system, "Hiragino Sans", sans-serif; color: #1f2933;
      cursor: pointer; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
    }
    #mbt-button.missing { border-color: #b42318; color: #b42318; font-weight: 600; }
    #mbt-overlay {
      position: fixed; inset: 0; z-index: 30; background: rgba(15, 23, 31, 0.45);
      display: flex; align-items: center; justify-content: center;
      font: 13px/1.6 system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif; color: #1f2933;
    }
    #mbt-dialog {
      width: min(460px, calc(100% - 32px)); background: #fff; border-radius: 10px; padding: 18px 20px;
      box-shadow: 0 8px 30px rgba(0, 0, 0, 0.3);
    }
    #mbt-dialog h2 { font-size: 16px; margin: 0 0 8px; }
    #mbt-dialog p { margin: 6px 0; }
    #mbt-dialog .mbt-note { font-size: 12px; color: #616e7c; }
    #mbt-dialog .mbt-alert { color: #b42318; font-weight: 600; }
    #mbt-dialog input {
      width: 100%; box-sizing: border-box; margin-top: 8px; padding: 6px 8px;
      font: 12px ui-monospace, Menlo, monospace; border: 1px solid #d9dee3; border-radius: 4px;
    }
    #mbt-dialog .mbt-err { color: #b42318; font-size: 12px; min-height: 18px; }
    #mbt-dialog .mbt-actions { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; margin-top: 8px; }
    #mbt-dialog button {
      border: 1px solid #d9dee3; background: #fff; border-radius: 6px; padding: 5px 12px; font: inherit; cursor: pointer;
    }
    #mbt-dialog button.primary { background: #1f6feb; border-color: #1f6feb; color: #fff; }
    #mbt-dialog a { color: #1f6feb; }
  `;

  function el(tag, attrs, children) {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    });
    (children || []).forEach((c) => e.appendChild(c));
    return e;
  }

  function ensureStyle() {
    if (document.getElementById('mbt-style')) return;
    document.head.appendChild(el('style', { id: 'mbt-style', text: CSS }));
  }

  function mountButton() {
    ensureStyle();
    let b = document.getElementById('mbt-button');
    if (!b) {
      b = el('button', { id: 'mbt-button', type: 'button', onclick: () => openDialog() });
      document.body.appendChild(b);
    }
    const { token } = current();
    b.textContent = token ? 'Mapbox トークン' : 'Mapbox トークン未設定';
    b.classList.toggle('missing', !token);
  }

  // message: shown in red at the top (e.g. why the dialog opened)
  function openDialog({ message } = {}) {
    ensureStyle();
    const old = document.getElementById('mbt-overlay');
    if (old) old.remove();
    const { token, source } = current();
    const stored = readStored() !== null;
    const close = () => overlay.remove();

    const sourceText = source === 'browser' ? 'このブラウザに保存したもの'
      : source === 'config' ? 'config.js のもの' : null;
    const input = el('input', {
      type: 'text', placeholder: 'pk.eyJ1Ijoi…', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Mapbox 公開トークン'
    });
    const err = el('div', { class: 'mbt-err' });

    function save() {
      const r = checkToken(input.value);
      if (r.error) { err.textContent = r.error; input.focus(); return; }
      if (!writeStored(r.token)) { err.textContent = 'このブラウザに保存できませんでした（プライベートブラウズなど）'; return; }
      location.reload();
    }
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });

    const buttons = [];
    if (stored) {
      buttons.push(el('button', {
        type: 'button', text: '保存したトークンを消す',
        onclick: () => { writeStored(null); location.reload(); }
      }));
    }
    // Without a usable token the page cannot run, so the dialog cannot be dismissed
    if (token) buttons.push(el('button', { type: 'button', text: '閉じる', onclick: close }));
    buttons.push(el('button', { type: 'button', class: 'primary', text: '保存して読み直す', onclick: save }));

    const body = [el('h2', { text: 'Mapbox アクセストークン' })];
    if (message) body.push(el('p', { class: 'mbt-alert', text: message }));
    body.push(
      el('p', { text: '地図の表示に使う Mapbox の公開トークン（pk. で始まるもの）を入れてください。' }),
      el('p', {
        class: 'mbt-note',
        text: token ? `今のトークン: ${maskToken(token)}（${sourceText}）` : '今のトークン: なし'
      }),
      input,
      err,
      el('p', {
        class: 'mbt-note',
        text: `このブラウザ（localStorage）にだけ保存し、${location.origin} のほかのページでも使います。` +
          'config.js より優先します。トークンに URL 制限をかけている場合は、このアドレスを許可してください。'
      }),
      el('p', { class: 'mbt-note' }, [
        document.createTextNode('トークンは '),
        el('a', { href: 'https://console.mapbox.com/account/access-tokens/', target: '_blank', rel: 'noopener', text: 'Mapbox のアクセストークンのページ' }),
        document.createTextNode(' で作れます。')
      ]),
      el('div', { class: 'mbt-actions' }, buttons)
    );
    const overlay = el('div', { id: 'mbt-overlay' }, [el('div', { id: 'mbt-dialog', role: 'dialog', 'aria-modal': 'true' }, body)]);
    if (token) {
      overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
      overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    }
    document.body.appendChild(overlay);
    input.focus();
  }

  // Called at the top of each page script. Returns the token; without one it opens the dialog and
  // throws, which stops the rest of the page script (the page reloads once a token is saved).
  function ensureToken() {
    mountButton();
    const { token } = current();
    if (!token) {
      openDialog();
      throw new Error('Mapbox access token is not set; enter one in the dialog');
    }
    return token;
  }

  // Reopen the dialog when Mapbox refuses the token (wrong token, or a URL restriction)
  function watch(map) {
    let shown = false;
    map.on('error', (ev) => {
      if (shown || !isAuthError(ev)) return;
      shown = true;
      openDialog({
        message: `Mapbox が地図の読み込みを断りました（HTTP ${ev.error.status}）。` +
          'トークンが正しいか、URL 制限でこのアドレスが許可されているかを確かめてください。'
      });
    });
  }

  return { STORAGE_KEY, checkToken, resolveToken, maskToken, isAuthError, ensureToken, watch, openDialog };
});
