'use strict';
/* Explore view: search, filters, sorting, pagination and the Hidden Gems finder. */
SGW.views = SGW.views || {};
SGW.views.explore = async function explore(root, route, my) {
  const U = SGW.util;
  const UI = SGW.ui;
  const API = SGW.api;
  const CFG = SGW.config;
  const { el } = U;
  const cur = () => SGW.app.isCurrent(my);
  const q0 = route.query;

  const state = {
    query: q0.q || '',
    tab: q0.tab === 'hidden' ? 'hidden' : 'all',
    genre: q0.genre || '',
    platform: q0.platform || '',
    year: q0.year || '',
    meta: q0.meta || '',
    rating: q0.rating || '',
    tag: q0.tag || '',
    sort: q0.sort || '',
    page: Math.max(1, parseInt(q0.page || '1', 10) || 1),
    preset: q0.preset || '',
  };
  const PRESETS = {
    new: { label: 'New releases', params: () => ({ ordering: '-released', dates: `${new Date().getFullYear()}-01-01,${U.todayISO()}` }) },
    top: { label: 'Top rated', params: () => ({ ordering: '-rating', metacritic: '80,100' }) },
    critics: { label: 'Critic picks', params: () => ({ ordering: '-metacritic', metacritic: '80,100', dates: `${new Date().getFullYear() - 5}-01-01,${new Date().getFullYear()}-12-31` }) },
    deepcuts: { label: 'Deep cuts', params: () => ({ ordering: '-rating', dates: '1998-01-01,2012-12-31' }) },
    free: { label: 'Free to play', params: () => ({ tags: 'free-to-play', ordering: '-added' }) },
    fire: { label: 'On fire', params: () => ({ ordering: '-added' }) },
  };
  if (!PRESETS[state.preset]) state.preset = '';

  const YEAR_RANGES = {
    '2020s': '2020-01-01,2029-12-31',
    '2010s': '2010-01-01,2019-12-31',
    '2000s': '2000-01-01,2009-12-31',
    '1990s': '1990-01-01,1999-12-31',
    '1980s': '1980-01-01,1989-12-31',
    earlier: '1950-01-01,1979-12-31',
  };

  const page = el('div', 'page explore-page');
  const head = el('div', 'view-head');
  head.appendChild(el('p', 'overline', 'Explore'));
  head.appendChild(el('h1', '', 'Explore games'));
  head.appendChild(el('p', 'hint', 'Search RAWG and filter by genre, platform, year and score.'));
  page.appendChild(head);

  const presetBanner = el('div', 'preset-banner');
  presetBanner.hidden = true;
  page.appendChild(presetBanner);

  /* ---------------- controls ---------------- */
  const controls = el('div', 'explore-controls');
  const tabs = el('div', 'tabs');
  tabs.setAttribute('role', 'tablist');
  const tabAll = el('button', 'tab', 'All games');
  const tabHidden = el('button', 'tab', '💎 Hidden gems');
  [tabAll, tabHidden].forEach((t) => { t.type = 'button'; t.setAttribute('role', 'tab'); tabs.appendChild(t); });
  controls.appendChild(tabs);

  const searchWrap = el('div', 'explore-search');
  const searchInput = UI.input('search', state.query, { placeholder: 'Search games by name…', 'aria-label': 'Search games' });
  searchInput.className = 'inp';
  searchWrap.appendChild(searchInput);
  controls.appendChild(searchWrap);

  const filters = el('div', 'explore-filters');
  controls.appendChild(filters);
  const resultsBar = el('div', 'results-bar');
  page.appendChild(controls);
  page.appendChild(resultsBar);
  const gridWrap = el('div', 'explore-results');
  page.appendChild(gridWrap);
  const pagerRoot = el('div', 'pager-root');
  page.appendChild(pagerRoot);

  let tax = { genres: [], platforms: [], tags: [] };
  try {
    const settled = await Promise.allSettled([API.getGenres(), API.getPlatforms(), API.getTags()]);
    if (!cur()) return;
    if (settled[0].status === 'fulfilled') tax.genres = settled[0].value;
    if (settled[1].status === 'fulfilled') tax.platforms = settled[1].value;
    if (settled[2].status === 'fulfilled') tax.tags = settled[2].value;
  } catch { /* filters remain empty */ }

  root.replaceChildren(page);

  function fillSelect(sel, options) {
    sel.replaceChildren(...options.map((o) => {
      const opt = el('option', '', o.label);
      opt.value = o.value;
      return opt;
    }));
  }
  const selGenre = UI.select([{ value: '', label: 'All genres' }], state.genre);
  const selPlatform = UI.select([{ value: '', label: 'All platforms' }], state.platform);
  const selYear = UI.select([
    { value: '', label: 'Any year' }, { value: '2020s', label: '2020s' }, { value: '2010s', label: '2010s' },
    { value: '2000s', label: '2000s' }, { value: '1990s', label: '1990s' }, { value: '1980s', label: '1980s' }, { value: 'earlier', label: 'Earlier' },
  ], state.year);
  const selMeta = UI.select([
    { value: '', label: 'Any Metacritic' }, { value: '90,100', label: '90 and up' }, { value: '80,100', label: '80 and up' },
    { value: '70,100', label: '70 and up' }, { value: '50,100', label: '50 and up' },
  ], state.meta);
  const selRating = UI.select([
    { value: '', label: 'Any RAWG rating' }, { value: '4', label: '4.0 and up' }, { value: '3.5', label: '3.5 and up' }, { value: '3', label: '3.0 and up' },
  ], state.rating);
  const selTag = UI.select([{ value: '', label: 'Any tag' }], state.tag);
  const selSort = UI.select([
    { value: '', label: 'Sort: relevance / popular' }, { value: '-rating', label: 'Top rated' }, { value: '-metacritic', label: 'Metacritic score' },
    { value: '-released', label: 'Newest' }, { value: '-added', label: 'Most popular' }, { value: 'name', label: 'Name A–Z' }, { value: '-name', label: 'Name Z–A' },
  ], state.sort);

  fillSelect(selGenre, [{ value: '', label: 'All genres' }].concat(tax.genres.map((g) => ({ value: String(g.id), label: g.name }))));
  if (state.genre && !tax.genres.some((g) => String(g.id) === state.genre)) {
    const o = el('option', '', `Genre #${state.genre}`);
    o.value = state.genre;
    selGenre.appendChild(o);
  }
  selGenre.value = state.genre;
  fillSelect(selPlatform, [{ value: '', label: 'All platforms' }].concat(tax.platforms.slice().sort((a, b) => (b.games_count || 0) - (a.games_count || 0)).map((p) => ({ value: String(p.id), label: p.name }))));
  if (state.platform && !tax.platforms.some((p) => String(p.id) === state.platform)) {
    const o = el('option', '', `Platform #${state.platform}`);
    o.value = state.platform;
    selPlatform.appendChild(o);
  }
  selPlatform.value = state.platform;
  fillSelect(selTag, [{ value: '', label: 'Any tag' }].concat(tax.tags.map((t) => ({ value: String(t.id), label: t.name }))));
  if (state.tag && !tax.tags.some((t) => String(t.id) === state.tag)) {
    const o = el('option', '', `Tag #${state.tag}`);
    o.value = state.tag;
    selTag.appendChild(o);
  }
  selTag.value = state.tag;

  [
    ['Genre', selGenre], ['Platform', selPlatform], ['Year', selYear], ['Metacritic', selMeta], ['Rating', selRating], ['Tag', selTag], ['Sort', selSort],
  ].forEach(([label, sel]) => {
    const wrap = el('label', 'filter-field');
    wrap.append(el('span', 'filter-label', label), sel);
    filters.appendChild(wrap);
  });
  const resetBtn = el('button', 'btn glass small', 'Reset filters');
  resetBtn.type = 'button';
  resetBtn.addEventListener('click', () => {
    Object.assign(state, { query: '', genre: '', platform: '', year: '', meta: '', rating: '', tag: '', sort: '', preset: '', page: 1 });
    searchInput.value = '';
    renderControls();
    syncUrl();
    load();
  });
  const resetWrap = el('div', 'filter-field filter-reset');
  resetWrap.appendChild(resetBtn);
  filters.appendChild(resetWrap);

  function renderControls() {
    tabAll.classList.toggle('active', state.tab === 'all');
    tabAll.setAttribute('aria-selected', String(state.tab === 'all'));
    tabHidden.classList.toggle('active', state.tab === 'hidden');
    tabHidden.setAttribute('aria-selected', String(state.tab === 'hidden'));
    selGenre.value = state.genre;
    selPlatform.value = state.platform;
    selYear.value = state.year;
    selMeta.value = state.meta;
    selRating.value = state.rating;
    selTag.value = state.tag;
    selSort.value = state.sort;
    // The year/metacritic/rating filters mostly matter on All games, but they still apply on Hidden gems.
    selSort.disabled = state.tab === 'hidden';
    if (state.preset) {
      presetBanner.hidden = false;
      presetBanner.replaceChildren();
      presetBanner.appendChild(el('span', '', `Quick pick: ${PRESETS[state.preset].label}`));
      const clear = el('button', 'btn glass small', 'Clear quick pick');
      clear.type = 'button';
      clear.addEventListener('click', () => {
        state.preset = '';
        state.page = 1;
        renderControls();
        syncUrl();
        load();
      });
      presetBanner.appendChild(clear);
    } else {
      presetBanner.hidden = true;
      presetBanner.replaceChildren();
    }
  }

  /* ---------------- URL sync ---------------- */
  function syncUrl() {
    const p = new URLSearchParams();
    if (state.query) p.set('q', state.query);
    if (state.tab === 'hidden') p.set('tab', 'hidden');
    if (state.genre) p.set('genre', state.genre);
    if (state.platform) p.set('platform', state.platform);
    if (state.year) p.set('year', state.year);
    if (state.meta) p.set('meta', state.meta);
    if (state.rating) p.set('rating', state.rating);
    if (state.tag) p.set('tag', state.tag);
    if (state.sort) p.set('sort', state.sort);
    if (state.preset) p.set('preset', state.preset);
    if (state.page > 1) p.set('page', String(state.page));
    const qs = p.toString();
    const target = `#/explore${qs ? `?${qs}` : ''}`;
    if (location.hash !== target) {
      try { history.replaceState(null, '', target); } catch { /* ignore */ }
    }
  }

  /* ---------------- pager ---------------- */
  function renderPager(current, totalPages, onGo) {
    pagerRoot.replaceChildren();
    if (totalPages <= 1) return;
    const nav = el('nav', 'pager');
    nav.setAttribute('aria-label', 'Result pages');
    const mk = (label, target, opts = {}) => {
      const b = el('button', `pager-btn${opts.active ? ' active' : ''}`, label);
      b.type = 'button';
      if (opts.disabled) b.disabled = true;
      if (opts.active) b.setAttribute('aria-current', 'page');
      if (opts.aria) b.setAttribute('aria-label', opts.aria);
      b.addEventListener('click', () => { if (!opts.disabled && !opts.active) onGo(target); });
      return b;
    };
    nav.appendChild(mk('← Prev', current - 1, { disabled: current <= 1 }));
    const pages = new Set([1, totalPages, current, current - 1, current + 1]);
    if (current <= 3) { pages.add(2); pages.add(3); }
    if (current >= totalPages - 2) { pages.add(totalPages - 1); pages.add(totalPages - 2); }
    const sorted = [...pages].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b);
    let last = 0;
    sorted.forEach((n) => {
      if (n - last > 1) nav.appendChild(el('span', 'pager-gap', '…'));
      nav.appendChild(mk(String(n), n, { active: n === current, aria: `Page ${n}` }));
      last = n;
    });
    nav.appendChild(mk('Next →', current + 1, { disabled: current >= totalPages }));
    pagerRoot.appendChild(nav);
  }

  /* ---------------- loading ---------------- */
  let seq = 0;
  let abort = null;

  function buildParams(pageNum) {
    const p = { page: pageNum };
    if (state.query) p.search = state.query;
    if (state.genre) p.genres = state.genre;
    if (state.platform) p.platforms = state.platform;
    if (state.tag) p.tags = state.tag;
    if (state.year && YEAR_RANGES[state.year]) p.dates = YEAR_RANGES[state.year];
    if (state.meta) p.metacritic = state.meta;
    if (state.sort) p.ordering = state.sort;
    else if (state.preset) Object.assign(p, PRESETS[state.preset].params());
    else if (!state.query) p.ordering = '-added';
    if (state.preset === 'free' && !state.tag) p.tags = 'free-to-play';
    return p;
  }

  function showSkeletons(n) {
    const g = el('div', 'grid');
    UI.skeletonGrid(n).forEach((s) => g.appendChild(s));
    gridWrap.replaceChildren(g);
  }

  function hiddenGems(results) {
    const minRating = state.rating ? parseFloat(state.rating) : 3.85;
    const gems = results.filter((g) => g && g.rating != null && g.rating >= minRating && (!g.metacritic || g.metacritic >= 60));
    const scoreOf = (g) => (g.rating * 10) + ((g.metacritic || g.rating * 20) * 0.45) - Math.log10((g.added || 0) + 1) * 9;
    gems.sort((a, b) => scoreOf(b) - scoreOf(a));
    return gems;
  }

  async function load() {
    const mySeq = ++seq;
    if (abort) { try { abort.abort(); } catch { /* ignore */ } }
    const ctrl = new AbortController();
    abort = ctrl;
    renderControls();
    const isHidden = state.tab === 'hidden';
    resultsBar.replaceChildren(el('span', 'results-count', 'Loading games…'));
    pagerRoot.replaceChildren();
    showSkeletons(isHidden ? 12 : 12);

    try {
      if (isHidden) {
        // Hidden gems: fetch a pool of well-rated games, then rank client-side.
        const params = {
          ordering: '-rating',
          metacritic: state.meta || '75,100',
          page_size: 40,
        };
        if (state.query) params.search = state.query;
        if (state.genre) params.genres = state.genre;
        if (state.platform) params.platforms = state.platform;
        if (state.year && YEAR_RANGES[state.year]) params.dates = YEAR_RANGES[state.year];
        if (state.tag) params.tags = state.tag;
        const pageCount = 2;
        const settled = await Promise.allSettled([1, 2].slice(0, pageCount).map((pn) => API.listGames({ ...params, page: pn }, { signal: ctrl.signal })));
        if (!cur() || mySeq !== seq || ctrl.signal.aborted) return;
        const ok = settled.filter((r) => r.status === 'fulfilled');
        if (!ok.length) throw settled[0].reason;
        const pool = [];
        const seen = new Set();
        ok.forEach((r) => r.value.results.forEach((g) => {
          if (!g || seen.has(String(g.id))) return;
          seen.add(String(g.id));
          pool.push(g);
        }));
        const gems = hiddenGems(pool);
        const perPage = 18;
        const totalPages = Math.max(1, Math.ceil(gems.length / perPage));
        if (state.page > totalPages) state.page = totalPages;
        const slice = gems.slice((state.page - 1) * perPage, state.page * perPage);
        resultsBar.replaceChildren();
        resultsBar.appendChild(el('span', 'results-count', `${gems.length} hidden gems found in ${pool.length} well-rated games checked`));
        resultsBar.appendChild(el('span', 'results-note', 'Gem score favours high user rating and Metacritic, and lower RAWG "added" counts.'));
        if (!slice.length) {
          gridWrap.replaceChildren(UI.empty({ icon: '💎', title: 'No hidden gems match these filters', text: 'Try a lower rating filter, another genre or clear the search.', actionLabel: 'Show all games', onAction: () => { state.tab = 'all'; state.page = 1; syncUrl(); load(); } }));
          return;
        }
        const grid = el('div', 'grid');
        slice.forEach((g, i) => {
          const score = (g.rating * 10) + ((g.metacritic || g.rating * 20) * 0.45) - Math.log10((g.added || 0) + 1) * 9;
          grid.appendChild(UI.card(g, { index: i, sub: `${U.yearOf(g)} · ${(g.genres && g.genres[0] && g.genres[0].name) || 'Game'} · Gem score ${score.toFixed(1)}` }));
        });
        gridWrap.replaceChildren(grid);
        renderPager(state.page, totalPages, (n) => { state.page = n; syncUrl(); load(); window.scrollTo({ top: 0 }); });
        return;
      }

      const res = await API.listGames(buildParams(state.page), { signal: ctrl.signal });
      if (!cur() || mySeq !== seq || ctrl.signal.aborted) return;
      let list = res.results;
      // RAWG has no min-rating filter, so the rating filter runs on the current page.
      const filteredOut = [];
      if (state.rating) {
        const min = parseFloat(state.rating);
        const before = list.length;
        list = list.filter((g) => g && g.rating != null && g.rating >= min);
        if (list.length < before) filteredOut.push(before - list.length);
      }
      const totalPages = Math.min(400, Math.max(1, Math.ceil(res.count / CFG.pageSize)));
      resultsBar.replaceChildren();
      resultsBar.appendChild(el('span', 'results-count', `${res.count.toLocaleString('en-US')} game${res.count === 1 ? '' : 's'} found`));
      if (state.query) resultsBar.appendChild(el('span', 'results-note', `for “${state.query}”`));
      if (filteredOut.length) resultsBar.appendChild(el('span', 'results-note', `${filteredOut[0]} on this page scored below ${state.rating}.0 and were hidden`));

      if (!list.length) {
        gridWrap.replaceChildren(UI.empty({
          icon: '🔍', title: 'No games found', text: 'Try a different search, or clear one of the filters.',
          actionLabel: 'Reset filters', onAction: () => resetBtn.click(),
        }));
        return;
      }
      const grid = el('div', 'grid');
      list.forEach((g, i) => grid.appendChild(UI.card(g, { index: i })));
      gridWrap.replaceChildren(grid);
      renderPager(state.page, totalPages, (n) => { state.page = n; syncUrl(); load(); window.scrollTo({ top: 0 }); });
    } catch (e) {
      if (API.isAbort(e) || !cur() || mySeq !== seq) return;
      resultsBar.replaceChildren();
      gridWrap.replaceChildren(UI.error(API.friendly(e), load));
    }
  }

  /* ---------------- events ---------------- */
  const onSearch = U.debounce(() => {
    state.query = searchInput.value.trim();
    state.page = 1;
    syncUrl();
    load();
  }, 420);
  searchInput.addEventListener('input', onSearch);
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); onSearch.cancel(); state.query = searchInput.value.trim(); state.page = 1; syncUrl(); load(); }
  });
  tabAll.addEventListener('click', () => { if (state.tab !== 'all') { state.tab = 'all'; state.page = 1; syncUrl(); load(); } });
  tabHidden.addEventListener('click', () => { if (state.tab !== 'hidden') { state.tab = 'hidden'; state.page = 1; syncUrl(); load(); } });
  const bind = (sel, key) => sel.addEventListener('change', () => {
    state[key] = sel.value;
    state.page = 1;
    syncUrl();
    load();
  });
  bind(selGenre, 'genre');
  bind(selPlatform, 'platform');
  bind(selYear, 'year');
  bind(selMeta, 'meta');
  bind(selRating, 'rating');
  bind(selTag, 'tag');
  bind(selSort, 'sort');

  renderControls();
  load();
};
