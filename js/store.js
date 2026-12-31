'use strict';
/* Central local data layer: versioned localStorage + IndexedDB journal + import/export. */
SGW.store = (() => {
  const U = SGW.util;
  const CFG = SGW.config;
  const KEY = CFG.storage.key;
  const IDB_NAME = 'sgw_journal';
  const IDB_STORE = 'entries';
  const STATUS_IDS = CFG.statuses.map((s) => s.id);
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const IMG_RE = /^https:\/\//i;

  let data = null;
  let journal = [];
  let journalMode = 'idb';
  const listeners = new Set();
  let idbPromise = null;

  const nowISO = () => new Date().toISOString();
  const emit = (type, payload) => listeners.forEach((fn) => { try { fn({ type, payload }); } catch (e) { console.error(e); } });
  const on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
  const safeStr = (v) => (typeof v === 'string' ? v.trim() : '');

  /* ---------------- cleaning helpers ---------------- */
  function cleanStr(v, max = 200) { return String(v === undefined || v === null ? '' : v).slice(0, max); }
  function cleanId(v) {
    const s = String(v === undefined || v === null ? '' : v).trim();
    return /^[\w-]{1,48}$/.test(s) ? s : null;
  }
  function cleanDate(v) {
    if (typeof v !== 'string') return null;
    const s = v.slice(0, 10);
    if (!DATE_RE.test(s)) return null;
    const d = U.parseDate(s);
    return d ? s : null;
  }
  function cleanISO(v) {
    if (typeof v !== 'string') return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  function cleanNamed(arr, max = 12) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    const seen = new Set();
    for (const x of arr) {
      if (!x || x.name === undefined || x.name === null) continue;
      const name = cleanStr(x.name, 90).trim();
      if (!name) continue;
      const id = cleanId(x.id);
      const slug = cleanStr(x.slug || '', 90);
      const key = id || slug || name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id: id || slug || name.toLowerCase(), name, slug: slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-') });
      if (out.length >= max) break;
    }
    return out;
  }
  function cleanPlatforms(arr, max = 12) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    const seen = new Set();
    for (const x of arr) {
      const p = x && (x.platform || x);
      if (!p || p.name === undefined) continue;
      const id = cleanId(p.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({ platform: { id, name: cleanStr(p.name, 80), slug: cleanStr(p.slug || '', 80) } });
      if (out.length >= max) break;
    }
    return out;
  }

  function mini(g) {
    if (!g || typeof g !== 'object') return null;
    const id = cleanId(g.id);
    if (!id) return null;
    return {
      id, slug: cleanStr(g.slug || '', 120),
      name: cleanStr(g.name, 160).trim() || 'Untitled',
      background_image: U.safeImg(g.background_image),
      released: cleanDate(g.released),
      tba: !!g.tba,
      metacritic: g.metacritic != null ? U.clamp(Math.round(U.num(g.metacritic, 0)), 0, 100) : null,
      rating: g.rating != null ? U.clamp(U.num(g.rating, 0), 0, 5) : null,
      ratings_count: Math.max(0, Math.round(U.num(g.ratings_count, 0) || 0)),
      added: Math.max(0, Math.round(U.num(g.added, 0) || 0)),
      playtime: g.playtime != null ? Math.max(0, Math.round(U.num(g.playtime, 0) || 0)) : null,
      genres: cleanNamed(g.genres, 6),
      tags: cleanNamed(g.tags, 20),
      parent_platforms: cleanPlatforms(g.parent_platforms, 6),
      platforms: cleanPlatforms(g.platforms, 12),
      developers: cleanNamed(g.developers, 6),
      publishers: cleanNamed(g.publishers, 6),
    };
  }

  function compact(g) {
    if (!g || typeof g !== 'object') return null;
    const id = cleanId(g.id);
    if (!id) return null;
    return {
      id,
      name: cleanStr(g.name, 160).trim() || 'Untitled',
      background_image: U.safeImg(g.background_image),
      released: cleanDate(g.released),
      rating: g.rating != null ? U.clamp(U.num(g.rating, 0), 0, 5) : null,
      metacritic: g.metacritic != null ? U.clamp(Math.round(U.num(g.metacritic, 0)), 0, 100) : null,
    };
  }
  function compactFromAnything(g) {
    if (typeof g === 'string' || typeof g === 'number') return compact({ id: g, name: 'Game' });
    return compact(g);
  }

  const allowedPlatformIds = (id) => (Array.isArray(id) ? id.map(cleanId).filter(Boolean) : []);

  function makeLibraryItem(game, status) {
    const m = mini(game);
    if (!m) return null;
    const st = STATUS_IDS.includes(status) ? status : 'want';
    const now = nowISO();
    return {
      ...m,
      status: st,
      favorite: false,
      personalRating: null,
      hoursPlayed: 0,
      progress: 0,
      startedAt: null,
      completedAt: null,
      lastPlayedAt: null,
      notes: '',
      addedAt: now,
      statusHistory: [{ status: st, at: now }],
    };
  }

  function sanitizeItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const base = mini(raw);
    if (!base) return null;
    const status = STATUS_IDS.includes(raw.status) ? raw.status : 'want';
    const item = {
      ...base,
      status,
      favorite: !!raw.favorite,
      personalRating: raw.personalRating != null ? U.clamp(Math.round(U.num(raw.personalRating, 0)), 1, 10) : null,
      hoursPlayed: U.clamp(Math.round((U.num(raw.hoursPlayed, 0) || 0) * 10) / 10, 0, 100000),
      progress: U.clamp(Math.round(U.num(raw.progress, 0) || 0), 0, 100),
      startedAt: cleanDate(raw.startedAt),
      completedAt: cleanDate(raw.completedAt),
      lastPlayedAt: cleanDate(raw.lastPlayedAt),
      notes: cleanStr(raw.notes, 5000),
      addedAt: cleanISO(raw.addedAt) || nowISO(),
      statusHistory: [],
    };
    if (Array.isArray(raw.statusHistory)) {
      const seen = new Set();
      raw.statusHistory.forEach((h) => {
        if (!h || !STATUS_IDS.includes(h.status)) return;
        const at = cleanISO(h.at);
        if (!at) return;
        const sig = `${h.status}@${at}`;
        if (seen.has(sig)) return;
        seen.add(sig);
        item.statusHistory.push({ status: h.status, at });
      });
      item.statusHistory.sort((a, b) => a.at.localeCompare(b.at));
      item.statusHistory = item.statusHistory.slice(-80);
    }
    if (!item.statusHistory.length) item.statusHistory.push({ status, at: item.addedAt });
    return item;
  }

  function sanitizeCollection(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = cleanStr(raw.name, 80).trim();
    if (!name) return null;
    const seen = new Set();
    const games = [];
    if (Array.isArray(raw.games)) {
      for (const g of raw.games) {
        const c = compactFromAnything(g);
        if (!c || seen.has(c.id)) continue;
        if (!c.name || c.name === 'Game') {
          const lib = data && data.library.find((x) => x.id === c.id);
          if (lib) { c.name = lib.name; c.background_image = lib.background_image; c.released = lib.released; c.rating = lib.rating; c.metacritic = lib.metacritic; }
        }
        seen.add(c.id);
        games.push(c);
        if (games.length >= 500) break;
      }
    }
    return {
      id: cleanId(raw.id) || U.uid('c'),
      name,
      description: cleanStr(raw.description, 500),
      games,
      createdAt: cleanISO(raw.createdAt) || nowISO(),
      updatedAt: cleanISO(raw.updatedAt) || nowISO(),
    };
  }

  function sanitizeJournal(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const image = (typeof raw.image === 'string' && /^data:image\/(jpeg|png|webp);base64,/i.test(raw.image)) ? raw.image : null;
    const ratingNum = raw.rating === null || raw.rating === undefined || raw.rating === '' ? null : U.num(raw.rating, null);
    const entry = {
      id: cleanId(raw.id) || U.uid('j'),
      title: cleanStr(raw.title, 120).trim() || 'Untitled entry',
      gameId: raw.gameId ? cleanId(raw.gameId) : null,
      gameName: cleanStr(raw.gameName, 160),
      gameCover: U.safeImg(raw.gameCover),
      body: cleanStr(raw.body, 20000),
      rating: ratingNum === null ? null : U.clamp(Math.round(ratingNum), 1, 10),
      sessionDate: cleanDate(raw.sessionDate) || U.todayISO(),
      createdAt: cleanISO(raw.createdAt) || nowISO(),
      updatedAt: cleanISO(raw.updatedAt) || nowISO(),
      image,
    };
    return entry;
  }

  function defaults() {
    return {
      version: 2,
      profile: { name: '', avatar: '', title: '', bio: '', favoriteGenres: [], preferredPlatforms: [], favoriteGames: [] },
      settings: { theme: 'dark', accent: CFG.defaultAccent || 'amber', animations: true, reduceMotion: false },
      library: [],
      collections: [],
      achievements: {},
      viewed: [],
      dismissed: [],
      meta: { createdAt: nowISO(), migratedFrom: null, migratedAt: null },
    };
  }

  function sanitizeData(raw) {
    const base = defaults();
    if (!raw || typeof raw !== 'object') return base;
    const out = base;

    const p = raw.profile && typeof raw.profile === 'object' ? raw.profile : {};
    out.profile = {
      name: cleanStr(p.name, 40).trim(),
      avatar: (typeof p.avatar === 'string' && /^data:image\/(jpeg|png|webp);base64,/i.test(p.avatar) && p.avatar.length < 600000) ? p.avatar : '',
      title: cleanStr(p.title, 40).trim(),
      bio: cleanStr(p.bio, 300),
      favoriteGenres: cleanNamed(p.favoriteGenres, 8),
      preferredPlatforms: cleanPlatforms(p.preferredPlatforms, 8).map((x) => x.platform),
      favoriteGames: Array.isArray(p.favoriteGames) ? [...new Set(p.favoriteGames.map(cleanId).filter(Boolean))].slice(0, 8) : [],
    };

    const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    out.settings = {
      theme: s.theme === 'light' ? 'light' : 'dark',
      accent: CFG.accents.includes(s.accent) ? s.accent : (CFG.defaultAccent || 'amber'),
      animations: s.animations !== false,
      reduceMotion: s.reduceMotion === true,
    };

    const seen = new Set();
    if (Array.isArray(raw.library)) {
      for (const x of raw.library) {
        const item = sanitizeItem(x);
        if (!item || seen.has(item.id)) continue;
        seen.add(item.id);
        out.library.push(item);
      }
    }
    out.profile.favoriteGames = out.profile.favoriteGames.filter((id) => seen.has(id));
    out.library.sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt)));

    if (Array.isArray(raw.collections)) {
      const cseen = new Set();
      for (const c of raw.collections) {
        const cc = sanitizeCollection(c);
        if (!cc || cseen.has(cc.id)) continue;
        cseen.add(cc.id);
        out.collections.push(cc);
      }
    }

    if (raw.achievements && typeof raw.achievements === 'object') {
      const known = new Set(CFG.achievements.map((a) => a.id));
      Object.keys(raw.achievements).forEach((id) => {
        const at = cleanISO(raw.achievements[id]);
        if (known.has(id) && at) out.achievements[id] = at;
      });
    }

    if (Array.isArray(raw.viewed)) {
      const vseen = new Set();
      for (const g of raw.viewed) {
        const m = mini(g);
        if (!m || vseen.has(m.id)) continue;
        vseen.add(m.id);
        out.viewed.push(m);
        if (out.viewed.length >= 16) break;
      }
    }

    if (Array.isArray(raw.dismissed)) {
      out.dismissed = [...new Set(raw.dismissed.map(cleanId).filter(Boolean))].slice(-400);
    }

    const legacyAt = cleanISO(raw.meta && raw.meta.migratedAt);
    out.meta.createdAt = cleanISO(raw.meta && raw.meta.createdAt) || nowISO();
    out.meta.migratedFrom = raw.meta && raw.meta.migratedFrom ? cleanStr(raw.meta.migratedFrom, 40) : null;
    out.meta.migratedAt = legacyAt;
    return out;
  }

  /* ---------------- theme ---------------- */
  function applySettings() {
    if (!data) return;
    const root = document.documentElement;
    const s = data.settings;
    root.dataset.mode = s.theme === 'light' ? 'light' : 'dark';
    root.dataset.theme = s.accent || CFG.defaultAccent || 'amber';
    root.dataset.anim = s.animations === false ? 'off' : 'on';
    root.dataset.motion = s.reduceMotion ? 'reduce' : '';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', s.theme === 'light' ? '#f3eee5' : '#0b0a09');
  }

  /* ---------------- persistence ---------------- */
  let saveWarned = false;
  function save() {
    if (!data) return false;
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      if (!saveWarned) {
        saveWarned = true;
        if (SGW.ui && SGW.ui.toast) SGW.ui.toast('Browser storage is full. Export a backup, then remove some data.', 'warn');
      }
      return false;
    }
  }

  function parseArray(raw) {
    try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
  }

  function migrateLegacy() {
    let oldWatch, oldPlayed, oldViewed, oldTheme;
    try {
      oldWatch = parseArray(localStorage.getItem('gov_vault_watch'));
      oldPlayed = parseArray(localStorage.getItem('gov_vault_played'));
      oldViewed = parseArray(localStorage.getItem('gov_viewed'));
      oldTheme = localStorage.getItem('gov_theme');
    } catch { return null; }
    if (!oldWatch.length && !oldPlayed.length) return null;
    const d = defaults();
    const seen = new Set();
    const add = (g, status) => {
      const item = makeLibraryItem(g, status);
      if (!item || seen.has(item.id)) return;
      seen.add(item.id);
      d.library.push(item);
    };
    oldPlayed.forEach((g) => add(g, 'completed'));
    oldWatch.forEach((g) => add(g, 'want'));
    d.library.sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt)));
    d.viewed = oldViewed.map(mini).filter(Boolean).slice(0, 16);
    if (CFG.accents.includes(oldTheme)) d.settings.accent = oldTheme;
    d.meta.migratedFrom = 'gameovault-v1';
    d.meta.migratedAt = nowISO();
    return d;
  }

  async function init() {
    let corrupt = false;
    let migrated = false;
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch { raw = null; }
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') data = sanitizeData(parsed);
        else throw new Error('bad shape');
      } catch {
        corrupt = true;
        try { localStorage.setItem(`sgw_data_corrupt_${Date.now()}`, raw); } catch { /* ignore */ }
        data = null;
      }
    }
    if (!data) {
      const legacy = raw ? null : migrateLegacy();
      if (legacy) migrated = true;
      data = legacy || defaults();
    }
    save();
    applySettings();
    await loadJournal();
    return { migrated, corrupt };
  }

  /* ---------------- IndexedDB journal ---------------- */
  function openIdb() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise((resolve, reject) => {
      let settled = false;
      const fail = () => { if (!settled) { settled = true; reject(new Error('IndexedDB unavailable')); } };
      const timer = setTimeout(fail, 4000);
      try {
        if (!('indexedDB' in window)) { clearTimeout(timer); fail(); return; }
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        };
        req.onsuccess = () => { if (settled) { req.result.close(); return; } settled = true; clearTimeout(timer); resolve(req.result); };
        req.onerror = () => { clearTimeout(timer); fail(); };
        req.onblocked = () => { clearTimeout(timer); fail(); };
      } catch { clearTimeout(timer); fail(); }
    });
    return idbPromise;
  }

  function idbTx(mode, fn) {
    return openIdb().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, mode);
      const store = tx.objectStore(IDB_STORE);
      let result;
      try { result = fn(store); } catch (e) { reject(e); return; }
      tx.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
      tx.onerror = () => reject(tx.error || new Error('Journal save failed'));
      tx.onabort = () => reject(tx.error || new Error('Journal save failed'));
    }));
  }

  function loadJournalFallback() {
    try { return parseArray(localStorage.getItem(CFG.storage.journalFallback)).map(sanitizeJournal).filter(Boolean); } catch { return []; }
  }
  function saveJournalFallback() {
    try { localStorage.setItem(CFG.storage.journalFallback, JSON.stringify(journal)); } catch { /* ignore */ }
  }

  async function loadJournal() {
    try {
      const res = await idbTx('readonly', (s) => s.getAll());
      journal = (Array.isArray(res) ? res : []).map(sanitizeJournal).filter(Boolean);
      journalMode = 'idb';
    } catch {
      journalMode = 'local';
      journal = loadJournalFallback();
    }
    journal.sort((a, b) => String(b.sessionDate).localeCompare(String(a.sessionDate)) || String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  async function journalPersist(entry, removeId) {
    if (journalMode === 'idb') {
      try {
        await idbTx('readwrite', (s) => { if (removeId) s.delete(removeId); else s.put(entry); });
        return true;
      } catch {
        journalMode = 'local';
        saveJournalFallback();
        return false;
      }
    }
    if (removeId) journal = journal.filter((j) => j.id !== removeId);
    else {
      const i = journal.findIndex((j) => j.id === entry.id);
      if (i >= 0) journal[i] = entry; else journal.unshift(entry);
    }
    journal.sort((a, b) => String(b.sessionDate).localeCompare(String(a.sessionDate)) || String(b.createdAt).localeCompare(String(a.createdAt)));
    saveJournalFallback();
    if (journalMode === 'local' && SGW.ui && SGW.ui.toast) SGW.ui.toast('Journal saved in local storage (IndexedDB is not available).', 'warn');
    return true;
  }

  async function journalPut(input) {
    const entry = sanitizeJournal(input);
    if (!entry) throw new Error('Journal entry is not valid.');
    entry.updatedAt = nowISO();
    const exists = journal.some((j) => j.id === entry.id);
    if (!exists) entry.createdAt = entry.createdAt || nowISO();
    await journalPersist(entry);
    if (journalMode === 'idb') {
      journal = journal.filter((j) => j.id !== entry.id).concat(entry)
        .sort((a, b) => String(b.sessionDate).localeCompare(String(a.sessionDate)) || String(b.createdAt).localeCompare(String(a.createdAt)));
    }
    emit('change');
    const unlocked = checkAchievements(false);
    return { entry, unlocked };
  }

  async function journalDelete(id) {
    const target = journal.find((j) => j.id === id);
    if (!target) return false;
    if (journalMode === 'idb') {
      try { await idbTx('readwrite', (s) => s.delete(id)); journal = journal.filter((j) => j.id !== id); }
      catch { journalMode = 'local'; saveJournalFallback(); journal = journal.filter((j) => j.id !== id); }
    } else {
      journal = journal.filter((j) => j.id !== id);
      saveJournalFallback();
    }
    emit('change');
    return true;
  }

  async function journalReplaceAll(entries) {
    const clean = (Array.isArray(entries) ? entries : []).map(sanitizeJournal).filter(Boolean);
    if (journalMode === 'idb') {
      try {
        await idbTx('readwrite', (s) => { s.clear(); clean.forEach((e) => s.put(e)); });
        journal = clean;
        journal.sort((a, b) => String(b.sessionDate).localeCompare(String(a.sessionDate)) || String(b.createdAt).localeCompare(String(a.createdAt)));
        return;
      } catch {
        journalMode = 'local';
      }
    }
    journal = clean;
    journal.sort((a, b) => String(b.sessionDate).localeCompare(String(a.sessionDate)) || String(b.createdAt).localeCompare(String(a.createdAt)));
    saveJournalFallback();
  }

  async function journalClear() {
    journal = [];
    if (journalMode === 'idb') {
      try { await idbTx('readwrite', (s) => s.clear()); } catch { journalMode = 'local'; }
    }
    try { localStorage.removeItem(CFG.storage.journalFallback); } catch { /* ignore */ }
  }

  /* ---------------- library ---------------- */
  const getItem = (id) => data.library.find((x) => x.id === String(id)) || null;

  function applyStatusChange(item, status, at) {
    if (!STATUS_IDS.includes(status) || item.status === status) return false;
    const when = at || nowISO();
    const today = U.todayISO();
    item.statusHistory = (item.statusHistory || []).concat({ status, at: when }).slice(-80);
    const prev = item.status;
    item.status = status;
    if (status === 'playing') {
      if (!item.startedAt) item.startedAt = today;
      item.lastPlayedAt = today;
    } else if (status === 'completed') {
      if (!item.startedAt) item.startedAt = today;
      if (!item.completedAt) item.completedAt = today;
      item.lastPlayedAt = today;
      if (item.progress < 100) item.progress = 100;
    } else if (status === 'dropped') {
      if (!item.lastPlayedAt) item.lastPlayedAt = today;
    }
    if (prev === 'completed' && status !== 'completed') item.completedAt = null;
    return true;
  }

  function upsertFromGame(game, status = 'want') {
    if (!game || game.id === undefined) return { item: null, created: false, changed: false };
    const id = String(game.id);
    let item = getItem(id);
    if (item) {
      const changed = applyStatusChange(item, status);
      if (changed) { save(); emit('change'); checkAchievements(false); }
      return { item, created: false, changed };
    }
    item = makeLibraryItem(game, status);
    if (!item) return { item: null, created: false, changed: false };
    if (status === 'playing' || status === 'completed') {
      const today = U.todayISO();
      if (!item.startedAt) item.startedAt = today;
      if (status === 'completed') { item.completedAt = today; item.progress = 100; }
      item.lastPlayedAt = today;
    }
    data.library.unshift(item);
    save();
    emit('change');
    checkAchievements(false);
    return { item, created: true, changed: true };
  }

  const setStatus = (game, status) => upsertFromGame(game, status);

  function updateItem(id, patch) {
    const item = getItem(id);
    if (!item) return { item: null, unlocked: [], changed: false };
    let changed = false;
    if (patch.status !== undefined) changed = applyStatusChange(item, patch.status) || changed;
    if (patch.favorite !== undefined) {
      const v = !!patch.favorite;
      if (item.favorite !== v) { item.favorite = v; changed = true; }
    }
    if (patch.personalRating !== undefined) {
      const v = patch.personalRating === null || patch.personalRating === '' ? null : U.clamp(Math.round(U.num(patch.personalRating, 0)), 1, 10);
      if (item.personalRating !== v) { item.personalRating = v; changed = true; }
    }
    if (patch.hoursPlayed !== undefined) {
      const v = U.clamp(Math.round((U.num(patch.hoursPlayed, 0) || 0) * 10) / 10, 0, 100000);
      if (item.hoursPlayed !== v) { item.hoursPlayed = v; changed = true; }
    }
    if (patch.progress !== undefined) {
      const v = U.clamp(Math.round(U.num(patch.progress, 0) || 0), 0, 100);
      if (item.progress !== v) { item.progress = v; changed = true; }
    }
    ['startedAt', 'completedAt', 'lastPlayedAt'].forEach((k) => {
      if (patch[k] !== undefined) {
        const v = patch[k] ? cleanDate(patch[k]) : null;
        if (item[k] !== v) { item[k] = v; changed = true; }
      }
    });
    if (patch.notes !== undefined) {
      const v = cleanStr(patch.notes, 5000);
      if (item.notes !== v) { item.notes = v; changed = true; }
    }
    if (changed) {
      save();
      emit('change');
      const unlocked = checkAchievements(false);
      return { item, unlocked, changed: true };
    }
    return { item, unlocked: [], changed: false };
  }

  function removeItem(id) {
    const sid = String(id);
    const before = data.library.length;
    data.library = data.library.filter((x) => x.id !== sid);
    if (data.library.length === before) return false;
    data.profile.favoriteGames = data.profile.favoriteGames.filter((x) => x !== sid);
    save();
    emit('change');
    return true;
  }

  function toggleFavorite(id) {
    const item = getItem(id);
    if (!item) return null;
    const res = updateItem(id, { favorite: !item.favorite });
    return res.item;
  }

  function noteViewed(game) {
    const m = mini(game);
    if (!m) return;
    data.viewed = [m, ...data.viewed.filter((x) => x.id !== m.id)].slice(0, 16);
    save();
  }
  function clearViewed() { data.viewed = []; save(); emit('change'); }

  /* ---------------- collections ---------------- */
  const getCollection = (id) => data.collections.find((c) => c.id === id) || null;
  const touch = (c) => { c.updatedAt = nowISO(); };

  function createCollection(name, description = '') {
    const n = cleanStr(name, 80).trim();
    if (!n) throw new Error('Collection needs a name.');
    if (data.collections.some((c) => c.name.toLowerCase() === n.toLowerCase())) throw new Error('A collection with that name already exists.');
    const c = { id: U.uid('c'), name: n, description: cleanStr(description, 500), games: [], createdAt: nowISO(), updatedAt: nowISO() };
    data.collections.unshift(c);
    save();
    emit('change');
    checkAchievements(false);
    return c;
  }

  function updateCollection(id, patch) {
    const c = getCollection(id);
    if (!c) return null;
    if (patch.name !== undefined) {
      const n = cleanStr(patch.name, 80).trim();
      if (!n) throw new Error('Collection needs a name.');
      if (data.collections.some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) throw new Error('A collection with that name already exists.');
      c.name = n;
    }
    if (patch.description !== undefined) c.description = cleanStr(patch.description, 500);
    touch(c);
    save();
    emit('change');
    return c;
  }

  function deleteCollection(id) {
    const before = data.collections.length;
    data.collections = data.collections.filter((c) => c.id !== id);
    if (data.collections.length === before) return false;
    save();
    emit('change');
    return true;
  }

  function addToCollection(cid, game) {
    const c = getCollection(cid);
    const g = compact(game);
    if (!c || !g) return { added: false, reason: 'Collection or game not found.' };
    if (c.games.some((x) => x.id === g.id)) return { added: false, reason: 'Already in this collection.', existing: true };
    c.games.push(g);
    touch(c);
    save();
    emit('change');
    checkAchievements(false);
    return { added: true };
  }

  function removeFromCollection(cid, gameId) {
    const c = getCollection(cid);
    const sid = String(gameId);
    if (!c) return false;
    const before = c.games.length;
    c.games = c.games.filter((g) => g.id !== sid);
    if (c.games.length === before) return false;
    touch(c);
    save();
    emit('change');
    return true;
  }

  function moveInCollection(cid, gameId, dir) {
    const c = getCollection(cid);
    if (!c) return false;
    const i = c.games.findIndex((g) => g.id === String(gameId));
    const j = i + (dir === 'up' ? -1 : 1);
    if (i < 0 || j < 0 || j >= c.games.length) return false;
    [c.games[i], c.games[j]] = [c.games[j], c.games[i]];
    touch(c);
    save();
    emit('change');
    return true;
  }

  /* Resolve a collection snapshot to the freshest known game record. */
  function resolveCollectionGame(snap) {
    const item = getItem(snap.id);
    if (item) return item;
    return snap;
  }

  /* ---------------- recommendations ---------------- */
  function dismissRec(id) {
    const sid = String(id);
    data.dismissed = [...new Set([...data.dismissed, sid])].slice(-400);
    save();
    emit('change');
  }
  function clearDismissed() { data.dismissed = []; save(); emit('change'); }

  /* ---------------- profile & settings ---------------- */
  function updateProfile(patch) {
    const p = data.profile;
    if (patch.name !== undefined) p.name = cleanStr(patch.name, 40).trim();
    if (patch.title !== undefined) p.title = cleanStr(patch.title, 40).trim();
    if (patch.bio !== undefined) p.bio = cleanStr(patch.bio, 300);
    if (patch.avatar !== undefined) {
      p.avatar = (typeof patch.avatar === 'string' && /^data:image\/(jpeg|png|webp);base64,/i.test(patch.avatar) && patch.avatar.length < 600000) ? patch.avatar : '';
    }
    if (patch.favoriteGenres !== undefined) p.favoriteGenres = cleanNamed(patch.favoriteGenres, 8);
    if (patch.preferredPlatforms !== undefined) {
      p.preferredPlatforms = Array.isArray(patch.preferredPlatforms)
        ? [...new Map(patch.preferredPlatforms.filter((x) => x && x.name).map((x) => {
            const id = cleanId(x.id) || cleanId(x.platform && x.platform.id);
            const name = cleanStr(x.name || (x.platform && x.platform.name), 80);
            const slug = cleanStr(x.slug || (x.platform && x.platform.slug) || '', 80);
            return [id || name, { id: id || name, name, slug }];
          })).values()].slice(0, 8)
        : [];
    }
    if (patch.favoriteGames !== undefined) p.favoriteGames = [...new Set((Array.isArray(patch.favoriteGames) ? patch.favoriteGames : []).map(cleanId).filter(Boolean))].slice(0, 8);
    save();
    emit('change');
    return p;
  }

  function setSetting(patch) {
    const s = data.settings;
    if (patch.theme !== undefined) s.theme = patch.theme === 'light' ? 'light' : 'dark';
    if (patch.accent !== undefined && CFG.accents.includes(patch.accent)) s.accent = patch.accent;
    if (patch.animations !== undefined) s.animations = !!patch.animations;
    if (patch.reduceMotion !== undefined) s.reduceMotion = !!patch.reduceMotion;
    save();
    applySettings();
    emit('change');
    emit('settings', { ...s });
    return s;
  }

  /* ---------------- achievements ---------------- */
  function checkAchievements(silent = true) {
    if (!data || !SGW.engine) return [];
    let ctx;
    try { ctx = SGW.engine.context(); } catch { return []; }
    const unlocked = [];
    CFG.achievements.forEach((a) => {
      const p = Math.max(0, Number(a.progress(ctx)) || 0);
      if (p >= a.target && !data.achievements[a.id]) {
        data.achievements[a.id] = nowISO();
        unlocked.push(a);
      }
    });
    if (unlocked.length) {
      save();
      if (!silent) emit('achievements', unlocked);
    }
    return unlocked;
  }

  /* ---------------- export / import / backup ---------------- */
  function exportData() {
    /* Deep copy so the payload never shares references with live state. */
    const payload = {
      format: CFG.storage.exportFormat,
      version: CFG.storage.exportVersion,
      app: CFG.brand.name,
      exportedAt: nowISO(),
      data: JSON.parse(JSON.stringify({ ...data, journal: journal.map((j) => ({ ...j })) })),
    };
    return payload;
  }

  function validateImport(obj) {
    const errors = [];
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['The file is not valid JSON data.'] };
    if (obj.format !== CFG.storage.exportFormat) errors.push(`This file is not a ${CFG.brand.name} export.`);
    const rawData = obj.data;
    if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
      errors.push('The export has no data section.');
      return { ok: false, errors };
    }
    const v = Number(obj.version || rawData.version || 0);
    if (!Number.isFinite(v) || v < 1) errors.push('The export has no valid version.');
    if (v > CFG.storage.exportVersion) errors.push('This export comes from a newer app version. Update the app before importing.');
    if (!Array.isArray(rawData.library) && !Array.isArray(rawData.collections) && !Array.isArray(rawData.journal)) {
      errors.push('The data section looks damaged (no library, collections or journal found).');
    }
    if (errors.length) return { ok: false, errors };
    let clean, journalEntries;
    try {
      clean = sanitizeData(JSON.parse(JSON.stringify(rawData)));
      journalEntries = (Array.isArray(rawData.journal) ? rawData.journal : []).map(sanitizeJournal).filter(Boolean);
    } catch {
      return { ok: false, errors: ['The export could not be read.'] };
    }
    return {
      ok: true, errors: [],
      data: clean, journal: journalEntries,
      summary: {
        library: clean.library.length,
        collections: clean.collections.length,
        journal: journalEntries.length,
        achievements: Object.keys(clean.achievements).length,
        viewed: clean.viewed.length,
      },
    };
  }

  function backupList() {
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(CFG.storage.backupPrefix)) continue;
        try {
          const v = JSON.parse(localStorage.getItem(k));
          out.push({
            key: k, at: (v && v.exportedAt) || cleanISO(k.slice(CFG.storage.backupPrefix.length)) || nowISO(),
            library: v && v.data && Array.isArray(v.data.library) ? v.data.library.length : 0,
            collections: v && v.data && Array.isArray(v.data.collections) ? v.data.collections.length : 0,
            journal: v && v.data && Array.isArray(v.data.journal) ? v.data.journal.length : 0,
          });
        } catch { /* skip broken backup */ }
      }
    } catch { /* ignore */ }
    out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return out;
  }

  function pruneBackups(keep = 3) {
    backupList().slice(keep).forEach((b) => { try { localStorage.removeItem(b.key); } catch { /* ignore */ } });
  }

  function backupNow() {
    try {
      const key = CFG.storage.backupPrefix + Date.now();
      localStorage.setItem(key, JSON.stringify(exportData()));
      pruneBackups(3);
      return key;
    } catch { return null; }
  }

  async function importData(validated) {
    if (!validated || !validated.ok) throw new Error('Import data is not valid.');
    const backupKey = backupNow();
    data = sanitizeData(JSON.parse(JSON.stringify(validated.data)));
    save();
    await journalReplaceAll(validated.journal || []);
    applySettings();
    checkAchievements(true);
    save();
    emit('change');
    return { backupKey };
  }

  async function restoreBackup(key) {
    let payload;
    try { payload = JSON.parse(localStorage.getItem(key)); } catch { throw new Error('Backup could not be read.'); }
    const v = validateImport(payload);
    if (!v.ok) throw new Error(v.errors.join(' '));
    data = v.data;
    save();
    await journalReplaceAll(v.journal || []);
    applySettings();
    emit('change');
  }

  async function clearAll() {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    await journalClear();
    data = defaults();
    save();
    applySettings();
    emit('change');
  }

  function storageInfo() {
    let bytes = 0;
    try { bytes += (localStorage.getItem(KEY) || '').length; } catch { /* ignore */ }
    try { bytes += (localStorage.getItem(CFG.storage.journalFallback) || '').length; } catch { /* ignore */ }
    const journalBytes = journal.reduce((s, j) => s + String(j.body || '').length + String(j.image || '').length, 0);
    return { library: data.library.length, collections: data.collections.length, journal: journal.length, viewed: data.viewed.length, bytes: bytes + journalBytes, journalMode };
  }

  const api = {
    init, on, save, applySettings,
    updateProfile, setSetting,
    getItem, upsertFromGame, setStatus, updateItem, removeItem, toggleFavorite, noteViewed, clearViewed,
    getCollection, createCollection, updateCollection, deleteCollection, addToCollection, removeFromCollection, moveInCollection, resolveCollectionGame,
    dismissRec, clearDismissed,
    journalPut, journalDelete, journalReplaceAll, journalClear, loadJournal,
    checkAchievements,
    exportData, validateImport, importData, backupNow, backupList, restoreBackup, clearAll, storageInfo,
    allowedPlatformIds,
  };
  Object.defineProperty(api, 'data', { get: () => data });
  Object.defineProperty(api, 'journal', { get: () => journal });
  Object.defineProperty(api, 'journalMode', { get: () => journalMode });
  return api;
})();
