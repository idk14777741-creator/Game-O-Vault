'use strict';
/* My Library: status tabs, search, sort, stats and an inline editor. */
SGW.views = SGW.views || {};
SGW.views.library = async function library(root, route, my) {
  const U = SGW.util;
  const UI = SGW.ui;
  const S = SGW.store;
  const E = SGW.engine;
  const CFG = SGW.config;
  const { el } = U;
  const cur = () => SGW.app.isCurrent(my);

  const ui = {
    tab: ['all', 'want', 'playing', 'completed', 'dropped', 'favorites'].includes(route.query.tab) ? route.query.tab : 'all',
    query: route.query.q || '',
    genre: route.query.genre || '',
    sort: route.query.sort || 'added',
  };

  const page = el('div', 'page library-page');
  const head = el('div', 'view-head');
  head.appendChild(el('p', 'overline', 'My Library'));
  head.appendChild(el('h1', '', 'My Library'));
  head.appendChild(el('p', 'hint', 'Every game you track, saved in this browser.'));
  page.appendChild(head);
  root.replaceChildren(page);

  const statsRoot = el('div', 'vault-stats');
  page.appendChild(statsRoot);

  const bar = el('div', 'library-bar');
  const tabs = el('div', 'tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Filter by status');
  const searchInp = UI.input('search', ui.query, { placeholder: 'Search my library…', 'aria-label': 'Search my library' });
  searchInp.className = 'inp library-search';
  const genreSel = UI.select([{ value: '', label: 'All genres' }], ui.genre);
  const sortSel = UI.select([
    { value: 'added', label: 'Recently added' },
    { value: 'name', label: 'Name A–Z' },
    { value: 'rating', label: 'Personal rating' },
    { value: 'rawg', label: 'RAWG score' },
    { value: 'year', label: 'Release year' },
    { value: 'hours', label: 'Hours played' },
    { value: 'played', label: 'Last played' },
  ], ui.sort);
  const tools = el('div', 'library-tools');
  tools.append(searchInp, genreSel, sortSel);
  bar.append(tabs, tools);
  page.appendChild(bar);

  const listWrap = el('div', 'library-list');
  page.appendChild(listWrap);

  const TAB_LABELS = { all: 'All', want: 'Want to Play', playing: 'Playing', completed: 'Completed', dropped: 'Dropped', favorites: '★ Favorites' };

  function counts() {
    const lib = S.data.library;
    return {
      all: lib.length,
      want: lib.filter((i) => i.status === 'want').length,
      playing: lib.filter((i) => i.status === 'playing').length,
      completed: lib.filter((i) => i.status === 'completed').length,
      dropped: lib.filter((i) => i.status === 'dropped').length,
      favorites: lib.filter((i) => i.favorite).length,
    };
  }

  function syncUrl() {
    const p = new URLSearchParams();
    if (ui.tab !== 'all') p.set('tab', ui.tab);
    if (ui.query) p.set('q', ui.query);
    if (ui.genre) p.set('genre', ui.genre);
    if (ui.sort !== 'added') p.set('sort', ui.sort);
    const qs = p.toString();
    try { history.replaceState(null, '', `#/library${qs ? `?${qs}` : ''}`); } catch { /* ignore */ }
  }

  function renderStats() {
    const ins = E.insights();
    statsRoot.replaceChildren();
    const cards = [
      ['Games saved', ins.total, `${ins.want} want to play · ${ins.playing} playing`],
      ['Completed', ins.completed, `${ins.completionPct}% of your library`],
      ['In progress', ins.playing, ins.dropped ? `${ins.dropped} dropped` : 'Nothing dropped'],
      ['Favorites', ins.favorites, `${ins.avgPersonal != null ? `Avg personal rating ${ins.avgPersonal}/10` : 'No personal ratings yet'}`],
      ['Hours recorded', ins.recordedHours, ins.trackedHoursGames ? `From ${ins.trackedHoursGames} game${ins.trackedHoursGames === 1 ? '' : 's'} you logged` : 'You have not logged hours yet'],
    ];
    cards.forEach(([label, value, sub]) => {
      const c = el('div', 'stat-card');
      c.append(el('div', 's-label', label), el('div', 's-value', String(value)), el('div', 's-sub', sub));
      statsRoot.appendChild(c);
    });
  }

  function renderTabs() {
    const c = counts();
    tabs.replaceChildren();
    Object.keys(TAB_LABELS).forEach((key) => {
      const b = el('button', `tab${ui.tab === key ? ' active' : ''}`);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(ui.tab === key));
      b.append(document.createTextNode(`${TAB_LABELS[key]} `), el('b', 'tab-count', String(c[key])));
      b.addEventListener('click', () => { ui.tab = key; syncUrl(); renderTabs(); renderList(); });
      tabs.appendChild(b);
    });
  }

  function renderGenreOptions() {
    const gens = new Map();
    S.data.library.forEach((it) => (it.genres || []).forEach((g) => { if (g && g.id) gens.set(String(g.id), g.name); }));
    const opts = [{ value: '', label: 'All genres' }].concat([...gens.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => ({ value: id, label: name })));
    genreSel.replaceChildren(...opts.map((o) => { const n = el('option', '', o.label); n.value = o.value; return n; }));
    if (ui.genre && !gens.has(String(ui.genre))) ui.genre = '';
    genreSel.value = ui.genre;
  }

  function filtered() {
    let list = S.data.library.slice();
    if (ui.tab === 'favorites') list = list.filter((i) => i.favorite);
    else if (ui.tab !== 'all') list = list.filter((i) => i.status === ui.tab);
    if (ui.genre) list = list.filter((i) => (i.genres || []).some((g) => String(g.id) === String(ui.genre)));
    const q = ui.query.trim().toLowerCase();
    if (q) list = list.filter((i) => String(i.name || '').toLowerCase().includes(q) || (i.genres || []).some((g) => String(g.name).toLowerCase().includes(q)));
    const sorters = {
      added: (a, b) => String(b.addedAt).localeCompare(String(a.addedAt)),
      name: (a, b) => String(a.name).localeCompare(String(b.name)),
      rating: (a, b) => (b.personalRating || 0) - (a.personalRating || 0) || (U.scoreOf(b) || 0) - (U.scoreOf(a) || 0),
      rawg: (a, b) => (U.scoreOf(b) || 0) - (U.scoreOf(a) || 0),
      year: (a, b) => String(b.released || '').localeCompare(String(a.released || '')),
      hours: (a, b) => (b.hoursPlayed || 0) - (a.hoursPlayed || 0),
      played: (a, b) => String(b.lastPlayedAt || '').localeCompare(String(a.lastPlayedAt || '')),
    };
    list.sort(sorters[ui.sort] || sorters.added);
    return list;
  }

  /* ---------------- editor ---------------- */
  function openEditor(item) {
    const form = el('form', 'track-form');
    form.noValidate = true;
    const grid = el('div', 'form-grid');
    const fStatus = UI.select(CFG.statuses.map((s) => ({ value: s.id, label: s.label })), item.status);
    const fRating = UI.select([{ value: '', label: 'Not rated' }].concat(Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} / 10` }))), item.personalRating == null ? '' : String(item.personalRating));
    const fHours = UI.input('number', item.hoursPlayed || '', { min: '0', max: '100000', step: '0.5', placeholder: '0' });
    const fProgress = UI.input('number', item.progress || 0, { min: '0', max: '100', step: '5' });
    const fFav = UI.checkbox('Favorite', item.favorite);
    const fStarted = UI.input('date', item.startedAt || '');
    const fCompleted = UI.input('date', item.completedAt || '');
    const fLast = UI.input('date', item.lastPlayedAt || '');
    grid.append(
      UI.field('Status', fStatus),
      UI.field('Personal rating', fRating),
      UI.field('Hours played (your record)', fHours, 'Your own count. Not from RAWG.'),
      UI.field('Progress (%)', fProgress),
      UI.field('Started on', fStarted),
      UI.field('Completed on', fCompleted),
      UI.field('Last played on', fLast),
    );
    grid.appendChild(UI.field('Favorite', fFav));
    form.appendChild(grid);
    const fNotes = UI.textarea(item.notes || '', { rows: '3', maxlength: '5000', placeholder: 'Private notes…' });
    form.appendChild(UI.field('Notes', fNotes));
    const foot = el('div', 'form-actions');
    const save = el('button', 'btn primary small', 'Save changes');
    save.type = 'submit';
    const cancel = el('button', 'btn glass small', 'Cancel');
    cancel.type = 'button';
    foot.append(save, cancel);
    form.appendChild(foot);

    const m = UI.openModal({ title: `Edit ${item.name}`, content: form, size: 'md' });
    cancel.addEventListener('click', () => m.close());
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (fHours.value !== '' && (!Number.isFinite(parseFloat(fHours.value)) || parseFloat(fHours.value) < 0)) { UI.toast('Hours must be 0 or more.', 'warn'); fHours.focus(); return; }
      if (fProgress.value !== '' && (!Number.isFinite(parseFloat(fProgress.value)) || parseFloat(fProgress.value) < 0 || parseFloat(fProgress.value) > 100)) { UI.toast('Progress must be between 0 and 100.', 'warn'); fProgress.focus(); return; }
      if (fStarted.value && fCompleted.value && fCompleted.value < fStarted.value) { UI.toast('Completion date cannot be before the start date.', 'warn'); fCompleted.focus(); return; }
      const res = S.updateItem(item.id, {
        status: fStatus.value,
        favorite: fFav._input.checked,
        personalRating: fRating.value === '' ? null : Number(fRating.value),
        hoursPlayed: fHours.value === '' ? 0 : parseFloat(fHours.value),
        progress: fProgress.value === '' ? 0 : parseFloat(fProgress.value),
        startedAt: fStarted.value || null,
        completedAt: fCompleted.value || null,
        lastPlayedAt: fLast.value || null,
        notes: fNotes.value,
      });
      m.close();
      UI.toast(res.changed ? 'Game updated' : 'Nothing changed', res.changed ? 'ok' : 'info');
      renderAll();
    });
  }

  function renderList() {
    const list = filtered();
    listWrap.replaceChildren();
    if (!S.data.library.length) {
      listWrap.appendChild(UI.empty({
        icon: '🎒', title: 'Your library is empty', text: 'Add games from Explore or a game page. Your status, rating and notes stay in this browser.',
        actionLabel: 'Explore games', href: '#/explore',
      }));
      return;
    }
    if (!list.length) {
      listWrap.appendChild(UI.empty({
        icon: '🔍', title: 'No games match', text: 'Try another tab, search word or genre.',
        actionLabel: 'Show all games', onAction: () => { ui.tab = 'all'; ui.query = ''; ui.genre = ''; searchInp.value = ''; syncUrl(); renderAll(); },
      }));
      return;
    }
    const grid = el('div', 'grid library-grid');
    list.forEach((it, i) => {
      const st = CFG.statusById[it.status] || { label: it.status };
      const subBits = [st.label];
      if (it.personalRating != null) subBits.push(`Your rating ${it.personalRating}/10`);
      if (it.hoursPlayed) subBits.push(`${it.hoursPlayed}h logged`);
      const extra = el('div', 'card-actions');
      if (it.status === 'playing' || it.status === 'want') {
        const barEl = el('div', 'mini-progress');
        const rbar = el('span', 'r-bar');
        const fill = el('i');
        fill.style.width = `${U.clamp(it.progress || 0, 0, 100)}%`;
        rbar.appendChild(fill);
        barEl.appendChild(rbar);
        barEl.appendChild(el('span', 'mini-progress-text', `${it.progress || 0}%`));
        extra.appendChild(barEl);
      }
      const btns = el('div', 'card-btn-row');
      const edit = el('button', 'btn glass small', 'Edit');
      edit.type = 'button';
      edit.setAttribute('aria-label', `Edit ${it.name}`);
      edit.addEventListener('click', (e) => { e.stopPropagation(); openEditor(it); });
      const fav = el('button', `btn glass small${it.favorite ? ' saved' : ''}`, it.favorite ? '★' : '☆');
      fav.type = 'button';
      fav.title = it.favorite ? 'Remove from favorites' : 'Add to favorites';
      fav.setAttribute('aria-label', `${fav.title}: ${it.name}`);
      fav.addEventListener('click', (e) => { e.stopPropagation(); S.toggleFavorite(it.id); renderAll(); });
      btns.append(edit, fav);
      extra.appendChild(btns);
      grid.appendChild(UI.card(it, { index: i, sub: subBits.join(' · '), extra }));
    });
    listWrap.appendChild(grid);
  }

  function renderAll() {
    renderStats();
    renderTabs();
    renderGenreOptions();
    renderList();
  }

  const onSearch = U.debounce(() => { ui.query = searchInp.value.trim(); syncUrl(); renderList(); }, 200);
  searchInp.addEventListener('input', onSearch);
  genreSel.addEventListener('change', () => { ui.genre = genreSel.value; syncUrl(); renderList(); });
  sortSel.addEventListener('change', () => { ui.sort = sortSel.value; syncUrl(); renderList(); });

  if (!cur()) return;
  renderAll();
};
