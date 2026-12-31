'use strict';
/* Release Radar: upcoming RAWG releases plus your wishlist, as a list or a calendar. */
SGW.views = SGW.views || {};
SGW.views.radar = async function radar(root, route, my) {
  const U = SGW.util;
  const UI = SGW.ui;
  const S = SGW.store;
  const API = SGW.api;
  const { el } = U;
  const cur = () => SGW.app.isCurrent(my);

  const state = {
    platform: route.query.platform || '',
    genre: route.query.genre || '',
    view: route.query.view === 'calendar' ? 'calendar' : 'list',
    month: null, // {y, m}
    games: [],
    loading: true,
    error: null,
  };
  const today = U.parseDate(U.todayISO());
  today.setHours(0, 0, 0, 0);
  state.month = { y: today.getFullYear(), m: today.getMonth() };

  const page = el('div', 'page radar-page');
  const head = el('div', 'view-head');
  head.appendChild(el('p', 'overline', 'Release Radar'));
  head.appendChild(el('h1', '', 'Release Radar'));
  head.appendChild(el('p', 'hint', 'Upcoming games from RAWG for the next 12 months, plus upcoming games from your Want to Play list. Release dates come from RAWG and can change.'));
  page.appendChild(head);
  root.replaceChildren(page);

  const controls = el('div', 'explore-filters radar-controls');
  const selPlatform = UI.select([{ value: '', label: 'All platforms' }], state.platform);
  const selGenre = UI.select([{ value: '', label: 'All genres' }], state.genre);
  const viewSeg = el('div', 'status-seg view-seg');
  viewSeg.setAttribute('role', 'group');
  viewSeg.setAttribute('aria-label', 'Radar view');
  const bList = el('button', 'status-seg-btn', 'List'); bList.type = 'button';
  const bCal = el('button', 'status-seg-btn', 'Calendar'); bCal.type = 'button';
  viewSeg.append(bList, bCal);
  [['Platform', selPlatform], ['Genre', selGenre]].forEach(([label, sel]) => {
    const wrap = el('label', 'filter-field');
    wrap.append(el('span', 'filter-label', label), sel);
    controls.appendChild(wrap);
  });
  const viewWrap = el('div', 'filter-field');
  viewWrap.append(el('span', 'filter-label', 'View'), viewSeg);
  controls.appendChild(viewWrap);
  page.appendChild(controls);

  const bodyRoot = el('div', 'radar-body');
  page.appendChild(bodyRoot);

  function addDays(d, n) { const x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  async function loadTaxonomy() {
    const [gR, pR] = await Promise.allSettled([API.getGenres(), API.getPlatforms()]);
    if (!cur()) return;
    if (gR.status === 'fulfilled') {
      const opts = [{ value: '', label: 'All genres' }].concat(gR.value.map((g) => ({ value: String(g.id), label: g.name })));
      selGenre.replaceChildren(...opts.map((o) => { const n = el('option', '', o.label); n.value = o.value; return n; }));
      selGenre.value = state.genre;
      if (selGenre.value !== state.genre && state.genre) { const o = el('option', '', `Genre #${state.genre}`); o.value = state.genre; selGenre.appendChild(o); selGenre.value = state.genre; }
    }
    if (pR.status === 'fulfilled') {
      const opts = [{ value: '', label: 'All platforms' }].concat(pR.value.slice().sort((a, b) => (b.games_count || 0) - (a.games_count || 0)).map((p) => ({ value: String(p.id), label: p.name })));
      selPlatform.replaceChildren(...opts.map((o) => { const n = el('option', '', o.label); n.value = o.value; return n; }));
      selPlatform.value = state.platform;
      if (selPlatform.value !== state.platform && state.platform) { const o = el('option', '', `Platform #${state.platform}`); o.value = state.platform; selPlatform.appendChild(o); selPlatform.value = state.platform; }
    }
  }

  async function load() {
    state.loading = true;
    state.error = null;
    renderBody();
    const start = U.todayISO();
    const end = iso(addDays(today, 366));
    try {
      const pages = await Promise.allSettled([
        API.listGames({ dates: `${start},${end}`, ordering: 'released', page_size: 40, page: 1 }),
        API.listGames({ dates: `${start},${end}`, ordering: 'released', page_size: 40, page: 2 }),
      ]);
      if (!cur()) return;
      const ok = pages.filter((r) => r.status === 'fulfilled');
      if (!ok.length) throw pages[0].reason;
      const map = new Map();
      ok.forEach((r) => r.value.results.forEach((g) => {
        if (!g || !g.id || g.tba || !g.released) return;
        const d = String(g.released).slice(0, 10);
        if (d < start || d > end) return;
        if (!map.has(String(g.id))) map.set(String(g.id), { game: g, source: 'rawg' });
      }));
      // Wishlist upcoming from the local library.
      S.data.library.forEach((it) => {
        const isWant = it.status === 'want' || it.status === 'playing';
        if (!isWant) return;
        if (it.tba) { if (!map.has(String(it.id))) map.set(String(it.id), { game: it, source: 'library', tba: true }); return; }
        if (it.released && it.released >= start && it.released <= end) {
          if (!map.has(String(it.id))) map.set(String(it.id), { game: it, source: 'library' });
          else map.get(String(it.id)).source = 'both';
        }
      });
      state.games = [...map.values()];
      state.loading = false;
      renderBody();
    } catch (e) {
      if (!cur()) return;
      state.loading = false;
      state.error = e;
      renderBody();
    }
  }

  function matches(entry) {
    const g = entry.game;
    if (state.platform) {
      const plats = [...(g.platforms || []), ...(g.parent_platforms || [])].map((p) => String((p.platform || p).id));
      if (!plats.includes(String(state.platform))) return false;
    }
    if (state.genre) {
      if (!(g.genres || []).some((x) => String(x.id) === String(state.genre))) return false;
    }
    return true;
  }

  function daysUntil(isoDate) {
    const d = U.parseDate(isoDate);
    if (!d) return null;
    return Math.round((d - today) / 86400000);
  }

  async function toggleWant(entry, btn) {
    const g = entry.game;
    const it = S.getItem(g.id);
    if (it) {
      UI.toast(`${g.name} is already in My Library (${SGW.config.statusById[it.status].label})`);
      return;
    }
    const res = S.setStatus(g, 'want');
    if (res.item) {
      UI.toast(`${g.name} added to Want to Play`, 'ok');
      btn.textContent = '✓ In library';
      btn.classList.add('saved');
      btn.disabled = true;
    }
  }

  function radarRow(entry) {
    const g = entry.game;
    const row = el('div', 'radar-row');
    const a = el('a', 'radar-item');
    a.href = `#/game/${g.id}`;
    a.appendChild(UI.cover(g.background_image, '', 'radar-cover'));
    const info = el('div', 'r-info');
    info.appendChild(el('div', 'r-name', g.name));
    const dleft = entry.tba ? null : daysUntil(g.released);
    const dateText = entry.tba ? 'TBA' : U.fmtDate(g.released, { year: 'numeric', month: 'short', day: 'numeric' });
    const plats = (g.parent_platforms || []).map((p) => (p.platform || p).name).filter(Boolean).slice(0, 3).join(', ');
    info.appendChild(el('div', 'r-date', `${dateText}${plats ? ` · ${plats}` : ''}${entry.source === 'library' || entry.source === 'both' ? ' · on your wishlist' : ''}`));
    a.appendChild(info);
    if (!entry.tba && dleft != null) {
      const label = dleft <= 0 ? 'Today' : dleft === 1 ? 'Tomorrow' : `in ${dleft} days`;
      a.appendChild(el('span', 'r-days', label));
    }
    row.appendChild(a);
    const it = S.getItem(g.id);
    const btn = el('button', `btn glass small radar-add${it ? ' saved' : ''}`, it ? '✓ In library' : '+ Want');
    btn.type = 'button';
    btn.disabled = !!it;
    btn.setAttribute('aria-label', `${it ? 'In library' : 'Add to Want to Play'}: ${g.name}`);
    btn.addEventListener('click', () => toggleWant(entry, btn));
    row.appendChild(btn);
    return row;
  }

  function renderList(list) {
    const wrap = el('div', 'radar-list');
    if (!list.length) {
      wrap.appendChild(UI.empty({ icon: '📡', title: 'No upcoming games match', text: 'Try another platform or genre.', actionLabel: 'Clear filters', onAction: () => { state.platform = ''; state.genre = ''; selPlatform.value = ''; selGenre.value = ''; renderBody(); } }));
      return wrap;
    }
    const dated = list.filter((e) => !e.tba).sort((a, b) => String(a.game.released).localeCompare(String(b.game.released)));
    const tbaList = list.filter((e) => e.tba);
    // Group by month for scanning.
    let lastMonth = '';
    dated.forEach((e) => {
      const mk = String(e.game.released).slice(0, 7);
      if (mk !== lastMonth) {
        lastMonth = mk;
        wrap.appendChild(el('h3', 'radar-month', U.monthLong(mk)));
      }
      wrap.appendChild(radarRow(e));
    });
    if (tbaList.length) {
      wrap.appendChild(el('h3', 'radar-month', 'Release date TBA (from your library)'));
      tbaList.forEach((e) => wrap.appendChild(radarRow(e)));
    }
    return wrap;
  }

  function renderCalendar(list) {
    const dated = list.filter((e) => !e.tba);
    const byDate = new Map();
    dated.forEach((e) => {
      const d = String(e.game.released).slice(0, 10);
      if (!byDate.has(d)) byDate.set(d, []);
      byDate.get(d).push(e);
    });
    const wrap = el('div', 'calendar-wrap');
    const { y, m } = state.month;
    const bar = el('div', 'cal-bar');
    const prev = el('button', 'icon-btn', '←'); prev.type = 'button'; prev.setAttribute('aria-label', 'Previous month');
    const next = el('button', 'icon-btn', '→'); next.type = 'button'; next.setAttribute('aria-label', 'Next month');
    const title = el('h3', 'cal-title', new Date(y, m, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
    const todayBtn = el('button', 'btn glass small', 'Today'); todayBtn.type = 'button';
    prev.addEventListener('click', () => { state.month = m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 }; renderBody(); });
    next.addEventListener('click', () => { state.month = m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 }; renderBody(); });
    todayBtn.addEventListener('click', () => { state.month = { y: today.getFullYear(), m: today.getMonth() }; renderBody(); });
    bar.append(prev, title, next, el('span', 'cal-spacer'), todayBtn);
    wrap.appendChild(bar);

    const grid = el('div', 'cal-grid');
    ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].forEach((d) => grid.appendChild(el('div', 'cal-dow', d)));
    const firstDow = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    for (let i = 0; i < firstDow; i++) grid.appendChild(el('div', 'cal-cell cal-blank'));
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const entries = byDate.get(key) || [];
      const cell = el(entries.length ? 'button' : 'div', `cal-cell${key === U.todayISO() ? ' today' : ''}${entries.length ? ' has' : ''}`);
      cell.appendChild(el('span', 'cal-day', String(d)));
      if (entries.length) {
        cell.type = 'button';
        cell.setAttribute('aria-label', `${entries.length} release${entries.length === 1 ? '' : 's'} on ${key}: ${entries.slice(0, 3).map((e) => e.game.name).join(', ')}`);
        const dots = el('span', 'cal-dots');
        entries.slice(0, 3).forEach((e) => {
          const dot = el('i');
          dot.title = e.game.name;
          dots.appendChild(dot);
        });
        cell.appendChild(dots);
        if (entries.length > 3) cell.appendChild(el('span', 'cal-more', `+${entries.length - 3}`));
        cell.addEventListener('click', () => openDay(key, entries));
      }
      grid.appendChild(cell);
    }
    wrap.appendChild(grid);
    const monthCount = dated.filter((e) => String(e.game.released).slice(0, 7) === `${y}-${String(m + 1).padStart(2, '0')}`).length;
    wrap.appendChild(el('p', 'note', monthCount ? `${monthCount} upcoming game${monthCount === 1 ? '' : 's'} this month from the loaded RAWG list and your library.` : 'No upcoming games loaded for this month. Only the next 12 months are loaded from RAWG.'));
    return wrap;
  }

  function openDay(key, entries) {
    const wrap = el('div', 'cal-modal-list');
    entries.forEach((e) => {
      const a = el('a', 'radar-item');
      a.href = `#/game/${e.game.id}`;
      a.appendChild(UI.cover(e.game.background_image, '', 'radar-cover'));
      const info = el('div', 'r-info');
      info.append(el('div', 'r-name', e.game.name), el('div', 'r-date', (e.game.parent_platforms || []).map((p) => (p.platform || p).name).join(', ') || 'Platforms not listed'));
      a.appendChild(info);
      a.addEventListener('click', () => UI.closeTopModal());
      wrap.appendChild(a);
    });
    UI.openModal({ title: U.fmtDate(key, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }), content: wrap, size: 'sm' });
  }

  function renderBody() {
    bList.classList.toggle('active', state.view === 'list');
    bCal.classList.toggle('active', state.view === 'calendar');
    bodyRoot.replaceChildren();
    if (state.loading) {
      const g = el('div', 'radar-skel');
      for (let i = 0; i < 6; i++) g.appendChild(el('div', 'skel radar-skel-row'));
      bodyRoot.appendChild(g);
      return;
    }
    if (state.error) {
      bodyRoot.appendChild(UI.error(API.friendly(state.error), load));
      return;
    }
    const list = state.games.filter(matches);
    bodyRoot.appendChild(state.view === 'calendar' ? renderCalendar(list) : renderList(list));
  }

  bList.addEventListener('click', () => { state.view = 'list'; renderBody(); syncUrl(); });
  bCal.addEventListener('click', () => { state.view = 'calendar'; renderBody(); syncUrl(); });
  selPlatform.addEventListener('change', () => { state.platform = selPlatform.value; renderBody(); syncUrl(); });
  selGenre.addEventListener('change', () => { state.genre = selGenre.value; renderBody(); syncUrl(); });
  function syncUrl() {
    const p = new URLSearchParams();
    if (state.platform) p.set('platform', state.platform);
    if (state.genre) p.set('genre', state.genre);
    if (state.view !== 'list') p.set('view', state.view);
    const qs = p.toString();
    try { history.replaceState(null, '', `#/radar${qs ? `?${qs}` : ''}`); } catch { /* ignore */ }
  }

  loadTaxonomy();
  load();
};
