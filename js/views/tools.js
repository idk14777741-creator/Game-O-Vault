'use strict';
/* Play Tools: Session Assistant, Backlog Roulette and Game Comparator. */
SGW.views = SGW.views || {};
SGW.views.tools = async function tools(root, route, my) {
  const U = SGW.util;
  const UI = SGW.ui;
  const S = SGW.store;
  const E = SGW.engine;
  const API = SGW.api;
  const CFG = SGW.config;
  const { el } = U;
  const cur = () => SGW.app.isCurrent(my);

  const TABS = [
    { id: 'session', label: '⏱ Session Assistant' },
    { id: 'roulette', label: '🎲 Backlog Roulette' },
    { id: 'compare', label: '⚖️ Compare games' },
  ];
  const state = { tab: TABS.some((t) => t.id === route.query.tab) ? route.query.tab : 'session' };

  const page = el('div', 'page tools-page');
  const head = el('div', 'view-head');
  head.appendChild(el('p', 'overline', 'Play Tools'));
  head.appendChild(el('h1', '', 'Play Tools'));
  head.appendChild(el('p', 'hint', 'Three helpers for the question "what should I play right now?"'));
  page.appendChild(head);
  const tabsEl = el('div', 'tabs');
  tabsEl.setAttribute('role', 'tablist');
  page.appendChild(tabsEl);
  const panel = el('div', 'tools-panel');
  page.appendChild(panel);
  root.replaceChildren(page);

  /* shared taxonomy + library-derived options */
  let taxonomy = { platforms: [], genres: [] };
  const taxReady = Promise.allSettled([API.getPlatforms(), API.getGenres()]).then(([p, g]) => {
    if (p.status === 'fulfilled') taxonomy.platforms = p.value;
    if (g.status === 'fulfilled') taxonomy.genres = g.value;
  });

  function libraryGenres() {
    const m = new Map();
    S.data.library.forEach((it) => (it.genres || []).forEach((g) => { if (g && g.id) m.set(String(g.id), g.name); }));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => ({ id, name }));
  }
  function platformOptions() {
    const m = new Map();
    taxonomy.platforms.forEach((p) => { if (p && p.id && p.name) m.set(String(p.id), p.name); });
    S.data.library.forEach((it) => [...(it.platforms || []), ...(it.parent_platforms || [])].forEach((p) => {
      const pl = p.platform || p;
      if (pl && pl.id && pl.name && !m.has(String(pl.id))) m.set(String(pl.id), pl.name);
    }));
    return [...m.entries()].map(([id, name]) => ({ id, name }));
  }

  /* ---------------- picker modal (shared by roulette exclude + compare) ---------------- */
  function openGamePicker({ title, libraryOnly, excludeIds = [], onPick, single = true }) {
    const wrap = el('div', 'add-games');
    const inp = UI.input('search', '', { placeholder: libraryOnly ? 'Filter your library…' : 'Search your library or RAWG…', 'aria-label': 'Search games' });
    wrap.appendChild(inp);
    const results = el('div', 'add-results');
    wrap.appendChild(results);
    const seq = { n: 0 };
    const ab = { c: null };

    function row(game) {
      const r = el('div', 'picker-row');
      const left = el('div', 'picker-game');
      left.append(UI.cover(game.background_image, '', 'picker-cover'), el('span', 'picker-name', `${game.name}${game.released ? ` · ${U.yearOf(game)}` : ''}`));
      r.appendChild(left);
      const b = el('button', 'btn primary small', 'Choose');
      b.type = 'button';
      b.addEventListener('click', () => { onPick(game); if (single) m.close(); });
      r.appendChild(b);
      return r;
    }
    function renderLocal() {
      const q = inp.value.trim().toLowerCase();
      const items = S.data.library.filter((it) => !excludeIds.includes(String(it.id)) && (!q || it.name.toLowerCase().includes(q)));
      results.replaceChildren();
      results.appendChild(el('p', 'add-sub', items.length ? 'From My Library' : 'No matching games in your library.'));
      items.slice(0, 40).forEach((it) => results.appendChild(row(it)));
      if (!libraryOnly) results.appendChild(el('p', 'add-sub', 'Type at least 2 letters to search RAWG too.'));
    }
    const doSearch = U.debounce(async () => {
      const q = inp.value.trim();
      if (ab.c) { try { ab.c.abort(); } catch { /* ignore */ } ab.c = null; }
      if (q.length < 2 || libraryOnly) { renderLocal(); return; }
      const n = ++seq.n;
      const ctrl = new AbortController();
      ab.c = ctrl;
      results.replaceChildren(el('p', 'add-sub', 'Searching RAWG…'));
      try {
        const res = await API.listGames({ search: q, page_size: 10 }, { signal: ctrl.signal });
        if (n !== seq.n || !document.body.contains(wrap)) return;
        results.replaceChildren(el('p', 'add-sub', `RAWG results for “${q}”`));
        const list = res.results.filter((g) => !excludeIds.includes(String(g.id)));
        if (!list.length) results.appendChild(el('p', 'note', 'No games found.'));
        list.forEach((g) => results.appendChild(row(g)));
      } catch (e) {
        if (API.isAbort(e) || n !== seq.n || !document.body.contains(wrap)) return;
        results.replaceChildren(el('p', 'note', API.friendly(e)));
      }
    }, 360);
    inp.addEventListener('input', doSearch);
    const m = UI.openModal({ title, content: wrap, size: 'md' });
    renderLocal();
    return m;
  }

  /* ====================== SESSION ASSISTANT ====================== */
  function renderSession() {
    panel.replaceChildren();
    const wrap = el('div', 'tool-wrap');
    wrap.appendChild(el('p', 'tool-intro', 'Tell us how much time you have and what you feel like. We pick from games already in your Want to Play and Playing lists. Nothing leaves your browser.'));

    const form = el('form', 'tool-form');
    form.noValidate = true;

    // time
    const timeField = el('div', 'field');
    timeField.appendChild(el('span', 'field-label', 'How much time do you have?'));
    const chips = el('div', 'chips-row');
    const TIME = [{ v: 30, l: '30 minutes' }, { v: 60, l: '1 hour' }, { v: 120, l: '2 hours' }, { v: 180, l: '3+ hours' }, { v: 0, l: 'Any time' }];
    let minutes = 60;
    TIME.forEach((t) => {
      const b = el('button', `mood${t.v === minutes ? ' active' : ''}`, t.l);
      b.type = 'button';
      b.addEventListener('click', () => {
        minutes = t.v;
        Array.from(chips.children).forEach((c) => c.classList.toggle('active', c === b));
      });
      chips.appendChild(b);
    });
    timeField.appendChild(chips);
    form.appendChild(timeField);

    // mood
    const moodField = el('div', 'field');
    moodField.appendChild(el('span', 'field-label', 'What mood are you in?'));
    const moodChips = el('div', 'chips-row');
    let mood = 'any';
    CFG.moods.forEach((md) => {
      const b = el('button', `mood${md.id === mood ? ' active' : ''}`, `${md.emoji} ${md.label}`);
      b.type = 'button';
      b.addEventListener('click', () => {
        mood = md.id;
        Array.from(moodChips.children).forEach((c) => c.classList.toggle('active', c === b));
      });
      moodChips.appendChild(b);
    });
    moodField.appendChild(moodChips);
    form.appendChild(moodField);

    const row = el('div', 'form-grid');
    const selPlatform = UI.select([{ value: '', label: 'Any platform' }], '');
    const selPlayers = UI.select([{ value: 'any', label: 'Any players' }, { value: 'single', label: 'Singleplayer only' }, { value: 'multi', label: 'Multiplayer only' }], 'any');
    row.append(UI.field('Platform', selPlatform), UI.field('Players', selPlayers));
    form.appendChild(row);

    // Fill platform list
    taxReady.then(() => {
      if (!cur()) return;
      const opts = [{ value: '', label: 'Any platform' }].concat(platformOptions().map((p) => ({ value: String(p.id), label: p.name })));
      selPlatform.replaceChildren(...opts.map((o) => { const n = el('option', '', o.label); n.value = o.value; return n; }));
      selPlatform.value = '';
    });

    const go = el('button', 'btn primary', '🎯 Find me a game');
    go.type = 'submit';
    form.appendChild(go);
    wrap.appendChild(form);

    const out = el('div', 'tool-results');
    wrap.appendChild(out);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const platformId = selPlatform.value;
      const pname = platformId ? (platformOptions().find((p) => String(p.id) === platformId) || {}).name || 'this platform' : '';
      const res = E.sessionAssistant({ minutes, mood, platformId, players: selPlayers.value, platformName: pname });
      out.replaceChildren();
      if (!res.totalEligible) {
        out.appendChild(UI.empty({ icon: '🎒', title: 'Nothing to pick from yet', text: 'Mark some games as Want to Play or Playing first.', actionLabel: 'Open My Library', href: '#/library' }));
        return;
      }
      out.appendChild(el('p', 'note', res.note));
      if (!res.items.length) {
        out.appendChild(UI.empty({ icon: '🤔', title: 'No game fits all of those filters', text: `You have ${res.totalEligible} game${res.totalEligible === 1 ? '' : 's'} in Want to Play or Playing, but none match this platform, mood or player count. Try fewer filters.` }));
        return;
      }
      out.appendChild(UI.sectionHead(`Top picks for you`, '', '', `${res.items.length} match${res.items.length === 1 ? '' : 'es'} · best matches first`));
      const grid = el('div', 'grid tool-grid');
      res.items.slice(0, 12).forEach((r, i) => {
        const it = r.item;
        const why = el('ul', 'why-list');
        r.reasons.forEach((rs) => {
          const li = el('li', '', rs.text);
          li.classList.add(rs.kind === 'user' ? 'why-user' : rs.kind === 'match' ? 'why-match' : 'why-rawg');
          li.title = rs.kind === 'user' ? 'From your own library data' : rs.kind === 'match' ? 'Mood match using RAWG genres and tags' : 'From RAWG';
          why.appendChild(li);
        });
        const extra = el('div', 'why-wrap');
        extra.append(el('div', 'why-tags'), why);
        const tags = extra.firstChild;
        tags.append(el('span', 'why-tag user', 'Your data'), el('span', 'why-tag rawg', 'RAWG'));
        if (it.playtime) extra.appendChild(el('p', 'note', `RAWG community average playtime: ~${it.playtime}h. This is not a finish-time estimate.`));
        grid.appendChild(UI.card(it, { index: i, sub: `${CFG.statusById[it.status].label}${it.progress ? ` · ${it.progress}%` : ''}`, extra }));
      });
      out.appendChild(grid);
    });

    panel.appendChild(wrap);
  }

  /* ====================== BACKLOG ROULETTE ====================== */
  function renderRoulette() {
    panel.replaceChildren();
    const wrap = el('div', 'tool-wrap');
    wrap.appendChild(el('p', 'tool-intro', 'Cannot decide what to play next? Let the wheel choose from your backlog.'));

    const form = el('form', 'tool-form');
    form.noValidate = true;

    const statusField = el('div', 'field');
    statusField.appendChild(el('span', 'field-label', 'Include games with status'));
    const checkRow = el('div', 'chips-row');
    const stChecks = {};
    ['want', 'playing'].forEach((sid) => {
      const c = UI.checkbox(CFG.statusById[sid].label, true);
      stChecks[sid] = c._input;
      c.classList.add('check-pill');
      checkRow.appendChild(c);
    });
    statusField.appendChild(checkRow);
    form.appendChild(statusField);

    const grid = el('div', 'form-grid');
    const selPlatform = UI.select([{ value: '', label: 'Any platform' }], '');
    const gens = libraryGenres();
    const selGenre = UI.select([{ value: '', label: 'Any genre' }].concat(gens.map((g) => ({ value: String(g.id), label: g.name }))), '');
    grid.append(UI.field('Platform', selPlatform), UI.field('Genre', selGenre));
    form.appendChild(grid);

    taxReady.then(() => {
      if (!cur()) return;
      const opts = [{ value: '', label: 'Any platform' }].concat(platformOptions().map((p) => ({ value: String(p.id), label: p.name })));
      selPlatform.replaceChildren(...opts.map((o) => { const n = el('option', '', o.label); n.value = o.value; return n; }));
      selPlatform.value = '';
    });

    // exclude list
    const exField = el('div', 'field');
    exField.appendChild(el('span', 'field-label', 'Excluded games (optional)'));
    let excludeIds = [];
    const exChips = el('div', 'chips-row');
    exField.appendChild(exChips);
    function paintExcluded() {
      exChips.replaceChildren();
      if (!excludeIds.length) { exChips.appendChild(el('span', 'note', 'No games excluded.')); return; }
      excludeIds.forEach((id) => {
        const it = S.getItem(id);
        const chip = el('span', 'chip static', it ? it.name : `#${id}`);
        const x = el('button', 'chip-x', '✕');
        x.type = 'button';
        x.setAttribute('aria-label', `Stop excluding ${it ? it.name : id}`);
        x.addEventListener('click', () => { excludeIds = excludeIds.filter((v) => v !== id); paintExcluded(); });
        chip.appendChild(x);
        exChips.appendChild(chip);
      });
    }
    paintExcluded();
    const exBtn = el('button', 'btn glass small', 'Exclude a game…');
    exBtn.type = 'button';
    exBtn.addEventListener('click', () => {
      if (!S.data.library.length) { UI.toast('Your library is empty.', 'warn'); return; }
      openGamePicker({
        title: 'Exclude a game from the roulette', libraryOnly: true, excludeIds, single: true,
        onPick: (g) => { if (!excludeIds.includes(String(g.id))) excludeIds.push(String(g.id)); paintExcluded(); },
      });
    });
    exField.appendChild(exBtn);
    form.appendChild(exField);

    const spinRow = el('div', 'form-actions');
    const spin = el('button', 'btn primary', '🎲 Spin the wheel');
    spin.type = 'submit';
    const note = el('span', 'note', '');
    spinRow.append(spin, note);
    form.appendChild(spinRow);
    wrap.appendChild(form);

    const stage = el('div', 'roulette-stage');
    wrap.appendChild(stage);
    panel.appendChild(wrap);

    let spinning = false;
    function candidates() {
      const statuses = Object.keys(stChecks).filter((k) => stChecks[k].checked);
      return E.rouletteCandidates({ statuses, platformId: selPlatform.value, genreId: selGenre.value, excludeIds });
    }

    function showResult(item) {
      stage.replaceChildren();
      const card = el('div', 'roulette-result');
      card.appendChild(UI.cover(item.background_image, '', 'roulette-cover'));
      const info = el('div', 'roulette-info');
      info.appendChild(el('p', 'overline', 'The wheel picked'));
      info.appendChild(el('h2', '', item.name));
      const meta = el('div', 'd-facts');
      meta.appendChild(UI.statusPill(item.status));
      if (item.personalRating != null) meta.appendChild(el('span', 'fact-chip', `Your rating ${item.personalRating}/10`));
      if (U.scoreOf(item) != null) meta.appendChild(el('span', 'fact-chip', `Score ${U.scoreOf(item)}`));
      if (item.playtime) meta.appendChild(el('span', 'fact-chip', `~${item.playtime}h RAWG average`));
      info.appendChild(meta);
      const actions = el('div', 'form-actions');
      const open = el('a', 'btn primary small', 'Open game page'); open.href = `#/game/${item.id}`;
      actions.appendChild(open);
      if (item.status === 'want') {
        const start = el('button', 'btn glass small', '▶ Start playing'); start.type = 'button';
        start.addEventListener('click', () => {
          S.setStatus(item, 'playing');
          UI.toast(`${item.name} moved to Playing`, 'ok');
          showResult(S.getItem(item.id) || item);
        });
        actions.appendChild(start);
      }
      const again = el('button', 'btn glass small', '🎲 Spin again'); again.type = 'button';
      again.addEventListener('click', doSpin);
      actions.appendChild(again);
      info.appendChild(actions);
      card.appendChild(info);
      stage.appendChild(card);
    }

    function doSpin() {
      if (spinning) return;
      const list = candidates();
      note.textContent = '';
      if (!list.length) {
        stage.replaceChildren(UI.empty({
          icon: '🎲', title: 'No games in the wheel', text: S.data.library.length ? 'Your filters or exclusions removed every game. Change the filters or add games with status Want to Play or Playing.' : 'Add games to My Library first.',
          actionLabel: S.data.library.length ? '' : 'Explore games', href: S.data.library.length ? '' : '#/explore',
        }));
        return;
      }
      const pick = list[Math.floor(Math.random() * list.length)];
      const reduced = document.documentElement.dataset.motion === 'reduce' || document.documentElement.dataset.anim === 'off';
      if (reduced || list.length === 1) { showResult(pick); return; }
      spinning = true;
      spin.disabled = true;
      stage.replaceChildren();
      const roll = el('div', 'roulette-roll');
      let imgEl = UI.cover(list[0].background_image, '', 'roulette-roll-img');
      const name = el('div', 'roulette-roll-name', list[0].name);
      roll.append(imgEl, name);
      stage.appendChild(roll);
      let i = 0;
      const t = setInterval(() => {
        if (!cur()) { clearInterval(t); spinning = false; return; }
        i = (i + 1) % list.length;
        const g = list[i];
        const nextImg = UI.cover(g.background_image, '', 'roulette-roll-img');
        imgEl.replaceWith(nextImg);
        imgEl = nextImg;
        name.textContent = g.name;
      }, 90);
      setTimeout(() => {
        clearInterval(t);
        spinning = false;
        spin.disabled = false;
        if (!cur()) return;
        showResult(pick);
      }, 1500);
    }

    form.addEventListener('submit', (e) => { e.preventDefault(); doSpin(); });
  }

  /* ====================== COMPARATOR ====================== */
  async function renderCompare() {
    panel.replaceChildren();
    const wrap = el('div', 'tool-wrap');
    wrap.appendChild(el('p', 'tool-intro', 'Put up to 3 games side by side. Data comes from RAWG. Missing values show as “—”.'));
    const slotsWrap = el('div', 'compare-slots');
    wrap.appendChild(slotsWrap);
    const tableWrap = el('div', 'compare-table-wrap');
    wrap.appendChild(tableWrap);
    panel.appendChild(wrap);

    const picked = []; // full RAWG game objects
    const loadingIds = new Set();

    async function addGame(game) {
      if (picked.length >= 3) { UI.toast('You can compare up to 3 games.', 'warn'); return; }
      if (picked.some((g) => String(g.id) === String(game.id)) || loadingIds.has(String(game.id))) { UI.toast(`${game.name} is already in the comparison.`); return; }
      loadingIds.add(String(game.id));
      paintSlots();
      try {
        const full = await API.getGame(game.id);
        if (!cur()) return;
        picked.push(full);
      } catch (e) {
        if (cur()) UI.toast(`Could not load ${game.name}: ${API.friendly(e)}`, 'warn');
      } finally {
        loadingIds.delete(String(game.id));
        if (cur()) { paintSlots(); paintTable(); }
      }
    }

    function paintSlots() {
      slotsWrap.replaceChildren();
      picked.forEach((g) => {
        const slot = el('div', 'compare-slot');
        slot.append(UI.cover(g.background_image, '', 'compare-cover'));
        const info = el('div', 'compare-slot-info');
        info.appendChild(el('div', 'picker-name', g.name));
        const rm = el('button', 'btn glass small', 'Remove'); rm.type = 'button';
        rm.setAttribute('aria-label', `Remove ${g.name} from comparison`);
        rm.addEventListener('click', () => { const i = picked.indexOf(g); if (i >= 0) picked.splice(i, 1); paintSlots(); paintTable(); });
        info.appendChild(rm);
        slot.appendChild(info);
        slotsWrap.appendChild(slot);
      });
      loadingIds.forEach((id) => {
        const slot = el('div', 'compare-slot loading');
        slot.appendChild(el('span', 'spinner'));
        slot.appendChild(el('span', 'note', 'Loading game data…'));
        slotsWrap.appendChild(slot);
      });
      if (picked.length + loadingIds.size < 3) {
        const add = el('button', 'compare-add', '＋ Add a game');
        add.type = 'button';
        add.addEventListener('click', () => {
          openGamePicker({
            title: 'Add a game to compare', single: true, excludeIds: picked.map((g) => String(g.id)),
            onPick: (g) => addGame(g),
          });
        });
        slotsWrap.appendChild(add);
      }
    }

    function paintTable() {
      tableWrap.replaceChildren();
      if (picked.length < 2) {
        tableWrap.appendChild(UI.empty({
          icon: '⚖️', title: picked.length ? 'Add one more game' : 'Pick two or three games',
          text: 'Choose games from your library or search RAWG. You will see scores, genres, platforms, release dates, developers and your own status side by side.',
        }));
        return;
      }
      const rows = [
        { label: 'RAWG rating', get: (g) => (g.rating != null ? `${g.rating} / 5` : '—'), num: (g) => g.rating, hint: (g) => (g.ratings_count ? `${g.ratings_count.toLocaleString('en-US')} ratings` : '') },
        { label: 'Metacritic', get: (g) => (g.metacritic ? `${g.metacritic} / 100` : '—'), num: (g) => g.metacritic },
        { label: 'Released', get: (g) => (g.tba ? 'TBA' : g.released ? U.fmtDate(g.released, { year: 'numeric', month: 'short', day: 'numeric' }) : '—') },
        { label: 'Genres', get: (g) => ((g.genres || []).map((x) => x.name).join(', ') || '—') },
        { label: 'Platforms', get: (g) => ((g.platforms || []).map((p) => (p.platform || p).name).join(', ') || '—') },
        { label: 'Developers', get: (g) => ((g.developers || []).map((x) => x.name).join(', ') || '—') },
        { label: 'Publishers', get: (g) => ((g.publishers || []).map((x) => x.name).join(', ') || '—') },
        { label: 'RAWG playtime', get: (g) => (g.playtime ? `~${g.playtime}h community average` : '—') },
        { label: 'RAWG members added', get: (g) => (g.added ? g.added.toLocaleString('en-US') : '—'), num: (g) => g.added },
        { label: 'Your status', get: (g) => { const it = S.getItem(g.id); return it ? CFG.statusById[it.status].label : 'Not in library'; } },
        { label: 'Your rating', get: (g) => { const it = S.getItem(g.id); return it && it.personalRating != null ? `${it.personalRating} / 10` : '—'; } },
        { label: 'Your hours', get: (g) => { const it = S.getItem(g.id); return it && it.hoursPlayed ? `${it.hoursPlayed}h (recorded)` : '—'; } },
      ];
      const table = el('table', 'compare-table');
      const thead = el('thead');
      const hr = el('tr');
      hr.appendChild(el('th', 'row-label', ''));
      picked.forEach((g) => {
        const th = el('th');
        const a = el('a', '', g.name);
        a.href = `#/game/${g.id}`;
        th.appendChild(a);
        hr.appendChild(th);
      });
      thead.appendChild(hr);
      table.appendChild(thead);
      const tbody = el('tbody');
      rows.forEach((r) => {
        const tr = el('tr');
        const head = el('th', 'row-label', r.label);
        if (r.hint) head.title = r.hint(picked[0]);
        tr.appendChild(head);
        let best = null;
        if (r.num) {
          const vals = picked.map((g) => r.num(g)).filter((v) => typeof v === 'number' && v > 0);
          if (vals.length > 1) best = Math.max(...vals);
        }
        picked.forEach((g) => {
          const td = el('td', best != null && r.num(g) === best ? 'best' : '', r.get(g));
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      tableWrap.appendChild(table);
      tableWrap.appendChild(el('p', 'note', 'Green cells mark the higher score in a row. Missing RAWG values are shown as “—” and never guessed.'));
    }

    paintSlots();
    paintTable();
  }

  /* ---------------- tab switching ---------------- */
  function renderTabs() {
    tabsEl.replaceChildren();
    TABS.forEach((t) => {
      const b = el('button', `tab${state.tab === t.id ? ' active' : ''}`, t.label);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(state.tab === t.id));
      b.addEventListener('click', () => {
        if (state.tab === t.id) return;
        state.tab = t.id;
        try { history.replaceState(null, '', `#/tools?tab=${t.id}`); } catch { /* ignore */ }
        renderTabs();
        renderPanel();
      });
      tabsEl.appendChild(b);
    });
  }
  function renderPanel() {
    if (state.tab === 'roulette') renderRoulette();
    else if (state.tab === 'compare') renderCompare();
    else renderSession();
  }
  renderTabs();
  renderPanel();
};

/* Fallback page for unknown routes. */
SGW.views.notFound = async function notFound(root) {
  const U = SGW.util;
  const page = U.el('div', 'page notfound-page');
  page.appendChild(SGW.ui.empty({
    icon: '🧭',
    title: 'Page not found',
    text: 'This page does not exist. Use the menu or the search box to keep exploring.',
    actionLabel: 'Go to Home',
    href: '#/',
  }));
  root.replaceChildren(page);
};
