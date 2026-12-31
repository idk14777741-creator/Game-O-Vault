'use strict';
/* App shell: chrome, router, global events, search suggestions, shortcuts. */
SGW.app = (() => {
  const U = SGW.util;
  const UI = SGW.ui;
  const CFG = SGW.config;
  const { $, $$, el } = U;

  let token = 0;
  let navG = 0;
  let currentNav = 'home';

  const isCurrent = (my) => my === token;

  /* ---------------- chrome ---------------- */
  function renderChrome() {
    const mark = $('#brandMark');
    const word = $('#brandWord');
    if (mark) mark.textContent = CFG.brand.mark;
    if (word) {
      word.replaceChildren();
      const name = CFG.brand.name;
      const mid = Math.floor(name.length / 2);
      // Keep the two-tone accent look of the old wordmark for one capital letter.
      const idx = name.search(/[A-Z]/);
      if (idx > 0) {
        word.append(document.createTextNode(name.slice(0, idx)), el('em', '', name[idx]), document.createTextNode(name.slice(idx + 1)));
      } else {
        word.textContent = name;
      }
    }
    document.title = `${CFG.brand.name} | ${CFG.brand.tagline}`;
    const brandLink = $('#brandLink');
    if (brandLink) brandLink.setAttribute('aria-label', `${CFG.brand.name} home`);
    document.body.dataset.brand = CFG.brand.name;

    const subnav = $('#subnav');
    if (subnav) {
      subnav.replaceChildren(...CFG.nav.map((n) => {
        const a = el('a', 'subnav-link', n.label);
        a.href = n.href;
        a.dataset.nav = n.key;
        return a;
      }));
    }
    const footer = $('#footer');
    if (footer) {
      footer.replaceChildren();
      const inner = el('div', 'footer-inner');
      const b = el('a', 'brand small');
      b.href = '#/';
      b.append(el('span', 'brand-mark', CFG.brand.mark), el('span', 'brand-word', CFG.brand.name));
      const note = el('span', 'foot-note', 'Your library, journal and settings stay in this browser. ');
      const rawg = el('a', '', 'Game data and media from RAWG');
      rawg.href = 'https://rawg.io';
      rawg.target = '_blank';
      rawg.rel = 'noopener';
      note.appendChild(rawg);
      const right = el('span', 'foot-note', `${CFG.brand.name} · made for players`);
      inner.append(b, note, right);
      footer.appendChild(inner);
    }
  }

  function updateChrome() {
    const d = SGW.store.data;
    if (!d) return;
    $('#libCount').textContent = String(d.library.length);
    const av = $('#avatarButton');
    if (av) {
      const p = d.profile;
      if (p.avatar) {
        av.textContent = '';
        const img = el('img');
        img.src = p.avatar;
        img.alt = '';
        av.appendChild(img);
      } else {
        av.textContent = U.initials(p.name, CFG.brand.mark);
      }
      av.title = p.name ? `${p.name} — profile and settings` : 'Profile and settings';
    }
    const mode = $('#modeButton');
    if (mode) {
      const light = d.settings.theme === 'light';
      mode.textContent = light ? '☀️' : '🌙';
      mode.setAttribute('aria-pressed', String(light));
    }
  }

  function setNav(key) {
    currentNav = key;
    const subnav = $('#subnav');
    $$('#subnav .subnav-link').forEach((a) => {
      const active = a.dataset.nav === key;
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      if (active && subnav && subnav.scrollWidth > subnav.clientWidth + 4) {
        try { a.scrollIntoView({ block: 'nearest', inline: 'center', behavior: document.documentElement.dataset.motion === 'reduce' ? 'auto' : 'smooth' }); } catch { /* ignore */ }
      }
    });
  }

  function setBackdrop(url) {
    const bd = $('#backdrop');
    if (!bd) return;
    const u = U.safeImg(url);
    if (!u) { bd.classList.remove('on'); bd.style.backgroundImage = ''; return; }
    bd.classList.add('on');
    bd.style.backgroundImage = `url("${u}")`;
  }

  /* ---------------- router ---------------- */
  function parseHash() {
    const raw = location.hash || '#/';
    const stripped = raw.replace(/^#/, '') || '/';
    const qi = stripped.indexOf('?');
    const pathPart = qi >= 0 ? stripped.slice(0, qi) : stripped;
    const queryPart = qi >= 0 ? stripped.slice(qi + 1) : '';
    const parts = pathPart.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
    const query = {};
    new URLSearchParams(queryPart).forEach((v, k) => { query[k] = v; });
    return { hash: raw, path: `/${parts.join('/')}`, parts, query };
  }

  function redirect(hash) {
    const target = hash.startsWith('#') ? hash : `#${hash}`;
    if (location.hash === target) { route(); return; }
    location.replace(target);
  }

  function resolveView(page) {
    const V = SGW.views || {};
    switch (page) {
      case '': case 'home': return { view: V.home, nav: 'home' };
      case 'explore': return { view: V.explore, nav: 'explore' };
      case 'game': return { view: V.detail, nav: 'explore' };
      case 'library': return { view: V.library, nav: 'library' };
      case 'collections': return { view: V.collections, nav: 'collections' };
      case 'collection': return { view: V.collection, nav: 'collections' };
      case 'insights': return { view: V.insights, nav: 'insights' };
      case 'wrapped': return { view: V.wrapped, nav: 'insights' };
      case 'radar': return { view: V.radar, nav: 'radar' };
      case 'journal': return { view: V.journal, nav: 'journal' };
      case 'tools': return { view: V.tools, nav: 'tools' };
      case 'profile': return { view: V.profile, nav: 'profile' };
      default: return { view: V.notFound || V.home, nav: '' };
    }
  }

  async function route() {
    const r = parseHash();
    const [p, a, b] = r.parts;

    /* Legacy links from the first version of the app keep working. */
    if (p === 'vault') { redirect('#/library'); return; }
    if (p === 'new') { redirect('#/explore?preset=new'); return; }
    if (p === 'top') { redirect('#/explore?preset=top'); return; }
    if (p === 'genres') { redirect('#/explore'); return; }
    if (p === 'platforms') { redirect('#/explore'); return; }
    if (p === 'browse' && a && b) { redirect(`#/explore?${a === 'genres' ? 'genre' : 'platform'}=${encodeURIComponent(b)}`); return; }
    if (p === 'list' && a) { redirect(`#/explore?q=${encodeURIComponent(a)}`); return; }

    token++;
    const my = token;
    hideSuggestions();
    document.title = `${CFG.brand.name} | ${CFG.brand.tagline}`;
    const { view, nav } = resolveView(p || '');
    setNav(nav);
    document.body.dataset.view = p || 'home';
    const root = $('#main');
    window.scrollTo(0, 0);
    const run = async () => {
      if (!view) { root.replaceChildren(UI.error('This page does not exist.', () => { location.hash = '#/'; })); return; }
      try {
        await view(root, r, my);
      } catch (e) {
        if (!isCurrent(my)) return;
        console.error(e);
        root.replaceChildren(UI.error(SGW.api && e && e.kind ? SGW.api.friendly(e) : (e && e.message) || 'Something went wrong.', () => route()));
      }
    };
    run();
  }

  /* ---------------- search suggestions ---------------- */
  let suggestAbort = null;
  let suggestSeq = 0;
  function hideSuggestions() {
    const r = $('#suggestRoot');
    if (r) { r.hidden = true; r.replaceChildren(); }
    if (suggestAbort) { try { suggestAbort.abort(); } catch { /* ignore */ } suggestAbort = null; }
    suggestSeq++;
  }
  function renderSuggestions(list, q) {
    const root = $('#suggestRoot');
    if (!root) return;
    root.replaceChildren();
    if (!list.length) {
      const none = el('div', 'suggest-none', `No games found for “${q}”. Press Enter to search RAWG.`);
      root.appendChild(none);
      root.hidden = false;
      return;
    }
    list.forEach((g) => {
      const item = el('button', 'suggest-item');
      item.type = 'button';
      item.setAttribute('role', 'option');
      item.appendChild(UI.cover(g.background_image, '', 'suggest-cover'));
      const info = el('div');
      info.append(el('div', 's-name', g.name), el('div', 's-meta', `${U.yearOf(g)} · ${(g.genres && g.genres[0] && g.genres[0].name) || 'Game'}`));
      item.appendChild(info);
      item.addEventListener('click', () => {
        hideSuggestions();
        $('#searchInput').value = '';
        location.hash = `#/game/${g.id}`;
      });
      root.appendChild(item);
    });
    const all = el('button', 'suggest-all', `See all results for “${q}” →`);
    all.type = 'button';
    all.addEventListener('click', () => submitSearch(q));
    root.appendChild(all);
    root.hidden = false;
  }
  function submitSearch(q) {
    const term = String(q || '').trim();
    if (!term) return;
    hideSuggestions();
    const target = `#/explore?q=${encodeURIComponent(term)}`;
    if (location.hash === target) route(); else location.hash = target;
  }
  const onSuggestInput = U.debounce(async (value) => {
    const q = String(value || '').trim();
    if (suggestAbort) { try { suggestAbort.abort(); } catch { /* ignore */ } suggestAbort = null; }
    if (q.length < 2) { hideSuggestions(); return; }
    const seq = ++suggestSeq;
    const ctrl = new AbortController();
    suggestAbort = ctrl;
    const root = $('#suggestRoot');
    if (root) {
      root.replaceChildren(el('div', 'suggest-none', 'Searching RAWG…'));
      root.hidden = false;
    }
    try {
      const list = await SGW.api.searchSuggest(q, ctrl.signal);
      if (seq !== suggestSeq || ctrl.signal.aborted) return;
      renderSuggestions(list, q);
    } catch (e) {
      if (SGW.api.isAbort(e) || seq !== suggestSeq) return;
      if (root) {
        root.replaceChildren(el('div', 'suggest-none', SGW.api.friendly(e)));
        root.hidden = false;
      }
    }
  }, 260);

  /* ---------------- command palette ---------------- */
  let cmdkOpen = false;
  let cmdkSelected = 0;
  let cmdkItems = [];
  let cmdkKeyHandler = null;

  function closeCmdK() {
    if (!cmdkOpen) return;
    cmdkOpen = false;
    if (cmdkKeyHandler) {
      document.removeEventListener('keydown', cmdkKeyHandler, true);
      cmdkKeyHandler = null;
    }
    const bd = document.querySelector('.cmdk-backdrop');
    if (bd) bd.remove();
    document.body.classList.remove('modal-open');
  }

  function openCmdK() {
    if (cmdkOpen) return;
    cmdkOpen = true;
    document.body.classList.add('modal-open');

    const pages = [
      { label: 'Home', hint: 'Home', action: () => { location.hash = '#/'; closeCmdK(); } },
      { label: 'Explore', hint: 'Discover games', action: () => { location.hash = '#/explore'; closeCmdK(); } },
      { label: 'My Library', hint: 'Your games', action: () => { location.hash = '#/library'; closeCmdK(); } },
      { label: 'Collections', hint: 'Your lists', action: () => { location.hash = '#/collections'; closeCmdK(); } },
      { label: 'Gaming Insights', hint: 'Charts and stats', action: () => { location.hash = '#/insights'; closeCmdK(); } },
      { label: 'Release Radar', hint: 'Upcoming games', action: () => { location.hash = '#/radar'; closeCmdK(); } },
      { label: 'Gaming Journal', hint: 'Session notes', action: () => { location.hash = '#/journal'; closeCmdK(); } },
      { label: 'Play Tools', hint: 'Mood, roulette, compare', action: () => { location.hash = '#/tools'; closeCmdK(); } },
      { label: 'Profile & Settings', hint: 'Account and preferences', action: () => { location.hash = '#/profile'; closeCmdK(); } },
      { label: 'Gaming Wrapped', hint: 'Yearly recap', action: () => { location.hash = '#/wrapped'; closeCmdK(); } },
    ];

    const actions = [
      { label: 'Toggle light / dark theme', hint: 'Appearance', action: () => {
        const cur = SGW.store.data.settings.theme;
        SGW.store.setSetting({ theme: cur === 'light' ? 'dark' : 'light' });
        UI.toast(SGW.store.data.settings.theme === 'light' ? 'Light theme on' : 'Dark theme on');
        closeCmdK();
      } },
      { label: 'Open Gaming Insights', hint: 'Stats', action: () => { location.hash = '#/insights'; closeCmdK(); } },
      { label: 'Open Release Radar', hint: 'Upcoming', action: () => { location.hash = '#/radar'; closeCmdK(); } },
      { label: 'Open Gaming Journal', hint: 'Notes', action: () => { location.hash = '#/journal'; closeCmdK(); } },
      { label: 'Open Play Tools', hint: 'Tools', action: () => { location.hash = '#/tools'; closeCmdK(); } },
      { label: 'Open My Library', hint: 'Library', action: () => { location.hash = '#/library'; closeCmdK(); } },
    ];

    const backdrop = el('div', 'cmdk-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Command palette');

    const box = el('div', 'cmdk');
    const head = el('div', 'cmdk-head');
    const ico = el('span', 'cmdk-ico', '⌕');
    const input = el('input', 'cmdk-input');
    input.type = 'text';
    input.placeholder = 'Search games or jump to a page…';
    input.setAttribute('aria-label', 'Command palette search');
    input.autocomplete = 'off';
    const kbd = el('span', 'cmdk-kbd', 'Esc');
    head.append(ico, input, kbd);

    const list = el('div', 'cmdk-list');
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Command palette results');

    const foot = el('div', 'cmdk-foot');
    foot.textContent = '↑↓ navigate · Enter open · Esc close';

    box.append(head, list, foot);
    backdrop.appendChild(box);
    document.body.appendChild(backdrop);

    let searchSeq = 0;
    let searchAbort = null;

    function updateList(items) {
      list.replaceChildren();
      cmdkItems = items;
      if (!items.length) {
        list.appendChild(el('div', 'cmdk-empty', 'No matches found.'));
        cmdkSelected = 0;
        return;
      }
      let currentGroup = null;
      items.forEach((item, idx) => {
        if (item.group !== currentGroup) {
          currentGroup = item.group;
          list.appendChild(el('div', 'cmdk-group', item.group));
        }
        const btn = el('button', 'cmdk-item');
        btn.type = 'button';
        btn.setAttribute('role', 'option');
        btn.id = `cmdk-item-${idx}`;
        btn.addEventListener('click', () => { item.run(); });
        btn.addEventListener('mouseenter', () => { cmdkSelected = idx; updateSelection(); });
        const icon = el('span', 'cmdk-icon', item.icon);
        const info = el('div');
        info.append(el('div', 'cmdk-name', item.label));
        if (item.hint) info.append(el('div', 'cmdk-meta', item.hint));
        btn.append(icon, info);
        list.appendChild(btn);
      });
      cmdkSelected = Math.min(cmdkSelected, items.length - 1);
      updateSelection();
    }

    function updateSelection() {
      const nodes = Array.from(list.querySelectorAll('.cmdk-item'));
      nodes.forEach((n, i) => {
        const active = i === cmdkSelected;
        n.classList.toggle('active', active);
        n.setAttribute('aria-selected', String(active));
      });
      const active = nodes[cmdkSelected];
      if (active) {
        active.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        input.setAttribute('aria-activedescendant', active.id);
      }
    }

    function buildBaseItems(q) {
      const ql = q.toLowerCase();
      const pageItems = pages
        .filter((p) => !ql || p.label.toLowerCase().includes(ql))
        .map((p) => ({ group: 'Pages', icon: '→', label: p.label, hint: p.hint, run: p.action }));
      const actionItems = actions
        .filter((a) => !ql || a.label.toLowerCase().includes(ql))
        .map((a) => ({ group: 'Actions', icon: '⚡', label: a.label, hint: a.hint, run: a.action }));
      return [...pageItems, ...actionItems];
    }

    function doSearch(q) {
      if (q.length < 2) return;
      const seq = ++searchSeq;
      if (searchAbort) { try { searchAbort.abort(); } catch { /* ignore */ } searchAbort = null; }
      const ctrl = new AbortController();
      searchAbort = ctrl;
      SGW.api.searchSuggest(q, ctrl.signal).then((list) => {
        if (seq !== searchSeq || ctrl.signal.aborted) return;
        const gameItems = (list || []).slice(0, 8).map((g) => ({
          group: 'Games on RAWG',
          icon: '🎮',
          label: g.name,
          hint: `${U.yearOf(g)} · ${(g.genres && g.genres[0] && g.genres[0].name) || 'Game'}`,
          run: () => { location.hash = `#/game/${g.id}`; closeCmdK(); },
        }));
        const allResults = [{ group: 'Games on RAWG', icon: '🔎', label: `See all results for “${q}”`, hint: 'Explore', run: () => { closeCmdK(); submitSearch(q); } }];
        updateList([...buildBaseItems(q), ...gameItems, ...allResults]);
      }).catch((e) => {
        if (SGW.api.isAbort(e) || seq !== searchSeq) return;
      });
    }

    const onInput = U.debounce((value) => {
      const q = String(value || '').trim();
      updateList(buildBaseItems(q));
      if (q.length >= 2) doSearch(q);
    }, 160);

    input.addEventListener('input', (e) => onInput(e.target.value));

    const onKey = (e) => {
      if (e.key === 'Escape') { closeCmdK(); e.preventDefault(); return; }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (cmdkItems.length) { cmdkSelected = (cmdkSelected + 1) % cmdkItems.length; updateSelection(); }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (cmdkItems.length) { cmdkSelected = (cmdkSelected - 1 + cmdkItems.length) % cmdkItems.length; updateSelection(); }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const item = cmdkItems[cmdkSelected];
        if (item) item.run();
        else if (input.value.trim()) { closeCmdK(); submitSearch(input.value.trim()); }
        return;
      }
    };

    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) closeCmdK(); });
    cmdkKeyHandler = onKey;
    document.addEventListener('keydown', onKey, true);

    setTimeout(() => { input.focus(); }, 30);
    updateList(buildBaseItems(''));
  }

  /* ---------------- shortcuts ---------------- */
  function onGlobalKey(e) {
    if (e.defaultPrevented) return;
    const typing = U.isTyping(e);
    if (e.key === 'Escape') {
      if (cmdkOpen) { closeCmdK(); e.preventDefault(); return; }
      if (UI.closeTopModal()) { e.preventDefault(); return; }
      if ($('#suggestRoot') && !$('#suggestRoot').hidden) { hideSuggestions(); return; }
      return;
    }
    // Command palette shortcut ⌘K / Ctrl+K
    if (e.key === 'k' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      openCmdK();
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') {
      e.preventDefault();
      $('#searchInput').focus();
      $('#searchInput').select();
      return;
    }
    if (document.querySelector('.modal-backdrop')) return;
    if (e.key === 'g') { navG = Date.now(); return; }
    if (navG && Date.now() - navG < 1200) {
      const map = { h: '#/', e: '#/explore', l: '#/library', c: '#/collections', i: '#/insights', r: '#/radar', j: '#/journal', t: '#/tools', p: '#/profile' };
      if (map[e.key]) {
        e.preventDefault();
        navG = 0;
        location.hash = map[e.key];
      }
    }
  }

  /* ---------------- scroll + rails ---------------- */
  function initScroll() {
    const toTop = $('#toTop');
    const onScroll = () => {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      if (toTop) toTop.classList.toggle('show', y > 900);
      const top = document.querySelector('.topbar');
      if (top) top.classList.toggle('scrolled', y > 24);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    if (toTop) toTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    onScroll();
  }

  function initRails() {
    let drag = null;
    document.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const scroller = e.target.closest && e.target.closest('.rail-scroller');
      if (!scroller) return;
      if (e.target.closest('button, a, input, select')) return;
      drag = { scroller, startX: e.clientX, startLeft: scroller.scrollLeft, moved: false, id: e.pointerId };
    });
    document.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.startX;
      if (!drag.moved && Math.abs(dx) > 6) { drag.moved = true; drag.scroller.classList.add('dragging'); }
      if (drag.moved) drag.scroller.scrollLeft = drag.startLeft - dx;
    });
    const end = (e) => {
      if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      const d = drag;
      drag = null;
      if (d.moved) {
        const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
        d.scroller.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => d.scroller.classList.remove('dragging'), 0);
      }
    };
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    renderChrome();
    const result = await SGW.store.init();
    updateChrome();

    $('#searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      submitSearch($('#searchInput').value);
    });
    $('#searchInput').addEventListener('input', (e) => onSuggestInput(e.target.value));
    $('#searchInput').addEventListener('focus', (e) => { if (e.target.value.trim().length >= 2) onSuggestInput(e.target.value); });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search')) hideSuggestions();
    });
    $('#modeButton').addEventListener('click', () => {
      const cur = SGW.store.data.settings.theme;
      SGW.store.setSetting({ theme: cur === 'light' ? 'dark' : 'light' });
      UI.toast(SGW.store.data.settings.theme === 'light' ? 'Light theme on' : 'Dark theme on');
    });
    const cmdkBtn = $('#cmdkButton');
    if (cmdkBtn) {
      const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
      cmdkBtn.textContent = isMac ? '⌘K' : 'Ctrl K';
      document.addEventListener('click', (e) => {
        if (e.target === cmdkBtn || (e.target && e.target.closest && e.target.closest('#cmdkButton'))) {
          e.preventDefault();
          openCmdK();
        }
      });
    }
    document.addEventListener('keydown', onGlobalKey);

    SGW.store.on((ev) => {
      updateChrome();
      SGW.engine.invalidateRecs();
      if (ev.type === 'achievements' && Array.isArray(ev.payload)) {
        const list = ev.payload;
        list.forEach((a, i) => setTimeout(() => UI.toast(`${a.icon} Achievement unlocked: ${a.name}`, 'ok'), i * 700));
      }
    });

    initRails();
    initScroll();

    if (result.corrupt) {
      UI.toast('Saved data could not be read. A copy was kept, and the app started fresh.', 'warn');
    } else if (result.migrated) {
      UI.toast('Your old vault was moved into My Library.', 'ok');
    }

    window.addEventListener('hashchange', route);
    route();
  }

  document.addEventListener('DOMContentLoaded', () => {
    boot().catch((e) => {
      console.error(e);
      const root = $('#main');
      if (root) root.replaceChildren(UI.error('The app could not start. Reload the page to try again.'));
    });
  });

  return {
    get token() { return token; },
    isCurrent, route, setBackdrop, updateChrome, closeAllModals: UI.closeAllModals,
    hideSuggestions, submitSearch, openCmdK, closeCmdK,
  };
})();
