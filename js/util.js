'use strict';
/* Shared small helpers. No DOM-heavy logic here. */
SGW.util = (() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function debounce(fn, ms = 250) {
    let t;
    const wrapped = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
    wrapped.cancel = () => clearTimeout(t);
    return wrapped;
  }

  const uid = (p = 'id') => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const num = (v, d = null) => {
    const n = typeof v === 'number' ? v : parseFloat(v);
    return Number.isFinite(n) ? n : d;
  };

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function parseDate(iso) {
    if (!iso || typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
    const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function fmtDate(iso, opts) {
    const d = parseDate(iso);
    if (!d) return 'TBA';
    return d.toLocaleDateString('en-US', opts || { year: 'numeric', month: 'short', day: 'numeric' });
  }

  const yearOf = (g) => (g && g.released ? String(g.released).slice(0, 4) : 'TBA');

  function scoreOf(g) {
    if (!g) return null;
    if (g.metacritic) return g.metacritic;
    if (g.rating) return Math.round(g.rating * 20);
    return null;
  }

  const safeHttp = (u) => (typeof u === 'string' && /^https?:\/\//i.test(u)) ? u : '';
  const safeImg = (u) => (typeof u === 'string' && (/^https:\/\//i.test(u) || /^data:image\//i.test(u))) ? u : '';

  function initials(name, fallback = 'G') {
    const s = String(name || '').trim();
    if (!s) return fallback;
    const parts = s.split(/\s+/).filter(Boolean);
    if (!parts.length) return fallback;
    return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  function download(filename, text, type = 'application/json') {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = el('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  /* Resize and compress an image file to a JPEG data URL so local storage stays small. */
  function compressImage(file, maxDim = 1280, quality = 0.82) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//i.test(file.type || '')) { reject(new Error('Please choose an image file.')); return; }
      if (file.size > 15 * 1024 * 1024) { reject(new Error('Image is too large. Choose one under 15 MB.')); return; }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#10141a';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = c.toDataURL('image/jpeg', quality);
          URL.revokeObjectURL(url);
          resolve({ dataUrl, width: w, height: h });
        } catch (e) {
          URL.revokeObjectURL(url);
          reject(new Error('Could not process this image.'));
        }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read this image.')); };
      img.src = url;
    });
  }

  const dataUrlBytes = (s) => Math.round(Math.max(0, String(s || '').length - 22) * 0.75);
  function fmtBytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1048576) return `${Math.round(n / 1024)} KB`;
    return `${(n / 1048576).toFixed(1)} MB`;
  }

  const monthKey = (d) => {
    const x = d instanceof Date ? d : new Date(d);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
  };
  function monthName(key, short = true) {
    const [y, m] = String(key).split('-').map(Number);
    const d = new Date(y, (m || 1) - 1, 1);
    return d.toLocaleDateString('en-US', short ? { month: 'short' } : { month: 'long', year: 'numeric' });
  }
  function monthLong(key) {
    const [y, m] = String(key).split('-').map(Number);
    return new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }

  function isTyping(e) {
    const t = e.target;
    return !!(t && (/^(input|textarea|select)$/i.test(t.tagName) || t.isContentEditable));
  }

  function dataUrlToFile(dataUrl, name = 'image.jpg') {
    try {
      const [head, body] = String(dataUrl).split(',');
      const mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
      const bin = atob(body || '');
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return new File([arr], name, { type: mime });
    } catch { return null; }
  }

  return {
    $, $$, el, debounce, uid, clamp, num, todayISO, parseDate, fmtDate, yearOf, scoreOf,
    safeHttp, safeImg, initials, download, compressImage, dataUrlBytes, fmtBytes,
    monthKey, monthName, monthLong, isTyping, dataUrlToFile,
  };
})();
