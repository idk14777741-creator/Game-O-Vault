'use strict';
/* Profile, Settings and Data (export / import / backups / API key). */
SGW.views = SGW.views || {};
SGW.views.profile = async function profile(root, route, my) {
  const U = SGW.util;
  const UI = SGW.ui;
  const S = SGW.store;
  const E = SGW.engine;
  const API = SGW.api;
  const CFG = SGW.config;
  const { el } = U;
  const cur = () => SGW.app.isCurrent(my);

  const TABS = [
    { id: 'profile', label: '👤 Profile' },
    { id: 'settings', label: '⚙️ Settings' },
    { id: 'data', label: '💾 Data & API key' },
  ];
  const state = { tab: TABS.some((t) => t.id === route.query.tab) ? route.query.tab : 'profile' };

  const page = el('div', 'page profile-page');
  const head = el('div', 'view-head');
  head.appendChild(el('p', 'overline', 'Profile'));
  head.appendChild(el('h1', '', 'Profile & Settings'));
  head.appendChild(el('p', 'hint', 'Your name, look and data. Everything stays in this browser.'));
  page.appendChild(head);
  const tabsEl = el('div', 'tabs');
  tabsEl.setAttribute('role', 'tablist');
  page.appendChild(tabsEl);
  const panel = el('div', 'profile-panel');
  page.appendChild(panel);
  root.replaceChildren(page);

  /* ====================== PROFILE ====================== */
  function renderProfile() {
    panel.replaceChildren();
    const d = S.data;
    const p = d.profile;
    const wrap = el('div', 'profile-grid');

    /* card: identity */
    const idCard = el('section', 'tool-wrap profile-card');
    idCard.appendChild(el('h3', '', 'Your gamer card'));
    const idRow = el('div', 'profile-id');
    const av = el('div', 'profile-avatar');
    if (p.avatar) {
      const img = el('img'); img.src = p.avatar; img.alt = 'Your avatar'; av.appendChild(img);
    } else {
      av.textContent = U.initials(p.name, CFG.brand.mark);
    }
    const avCol = el('div', 'profile-av-col');
    avCol.appendChild(av);
    const avBtns = el('div', 'form-actions');
    const pick = el('button', 'btn glass small', p.avatar ? 'Change avatar' : 'Upload avatar');
    pick.type = 'button';
    const fileInp = el('input');
    fileInp.type = 'file';
    fileInp.accept = 'image/*';
    fileInp.hidden = true;
    fileInp.addEventListener('change', async () => {
      const file = fileInp.files && fileInp.files[0];
      if (!file) return;
      try {
        const out = await U.compressImage(file, 400, 0.82);
        if (out.dataUrl.length >= 500000) { UI.toast('That image is too large for a profile picture after compression. Try a smaller one.', 'warn'); fileInp.value = ''; return; }
        S.updateProfile({ avatar: out.dataUrl });
        UI.toast('Avatar updated', 'ok');
        renderProfile();
      } catch (e) { UI.toast(e.message || 'Could not process the image.', 'warn'); fileInp.value = ''; }
    });
    pick.addEventListener('click', () => fileInp.click());
    avBtns.appendChild(pick);
    if (p.avatar) {
      const rm = el('button', 'btn ghost-danger small', 'Remove'); rm.type = 'button';
      rm.addEventListener('click', async () => {
        const ok = await UI.confirm({ title: 'Remove avatar?', message: 'Your profile picture will be removed.', confirmText: 'Remove' });
        if (!ok) return;
        S.updateProfile({ avatar: '' });
        UI.toast('Avatar removed');
        renderProfile();
      });
      avBtns.appendChild(rm);
    }
    avBtns.appendChild(fileInp);
    avCol.appendChild(avBtns);
    idRow.appendChild(avCol);

    const form = el('form', 'track-form');
    form.noValidate = true;
    const fName = UI.input('text', p.name, { maxlength: '40', placeholder: 'Your name or gamer tag' });
    const fTitle = UI.input('text', p.title, { maxlength: '40', placeholder: 'e.g. Backlog archaeologist' });
    const fBio = UI.textarea(p.bio, { rows: '3', maxlength: '300', placeholder: 'A short line about the games you love.' });
    form.append(UI.field('Name', fName), UI.field('Title', fTitle), UI.field('Bio', fBio));
    const save = el('button', 'btn primary small', 'Save profile');
    save.type = 'submit';
    form.appendChild(save);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      S.updateProfile({ name: fName.value, title: fTitle.value, bio: fBio.value });
      SGW.app.updateChrome();
      UI.toast('Profile saved', 'ok');
    });
    idRow.appendChild(form);
    idCard.appendChild(idRow);
    wrap.appendChild(idCard);

    /* stats */
    const ctx = E.context();
    const statCard = el('section', 'tool-wrap profile-card');
    statCard.appendChild(el('h3', '', 'At a glance'));
    const stats = el('div', 'vault-stats mini-stats');
    [['Games', ctx.total], ['Completed', ctx.completed], ['Hours recorded', ctx.recordedHours], ['Collections', d.collections.length], ['Journal entries', S.journal.length]].forEach(([l, v]) => {
      const c = el('div', 'stat-card');
      c.append(el('div', 's-label', l), el('div', 's-value', String(v)));
      stats.appendChild(c);
    });
    statCard.appendChild(stats);
    wrap.appendChild(statCard);

    panel.appendChild(wrap);

    /* favourites: genres, platforms, games */
    const favWrap = el('div', 'profile-favs');
    panel.appendChild(favWrap);

    const genreCard = el('section', 'tool-wrap profile-card');
    genreCard.appendChild(el('h3', '', 'Favourite genres'));
    genreCard.appendChild(el('p', 'note', 'Pick up to 8. These help the recommendation engine.'));
    const gChips = el('div', 'chips-row');
    genreCard.appendChild(gChips);
    favWrap.appendChild(genreCard);

    const platCard = el('section', 'tool-wrap profile-card');
    platCard.appendChild(el('h3', '', 'Preferred platforms'));
    platCard.appendChild(el('p', 'note', 'Pick up to 8 platforms you play on.'));
    const pChips = el('div', 'chips-row');
    platCard.appendChild(pChips);
    favWrap.appendChild(platCard);

    const gameCard = el('section', 'tool-wrap profile-card');
    gameCard.appendChild(el('h3', '', 'Favourite games'));
    gameCard.appendChild(el('p', 'note', 'Pick up to 8 games from your library.'));
    const favGamesRow = el('div', 'fav-games-row');
    gameCard.appendChild(favGamesRow);
    const pickFav = el('button', 'btn glass small', 'Choose favourite games');
    pickFav.type = 'button';
    pickFav.addEventListener('click', openFavPicker);
    gameCard.appendChild(pickFav);
    favWrap.appendChild(gameCard);

    let genres = [];
    let platforms = [];
    Promise.allSettled([API.getGenres(), API.getPlatforms()]).then(([gR, pR]) => {
      if (!cur()) return;
      if (gR.status === 'fulfilled') genres = gR.value.slice().sort((a, b) => (b.games_count || 0) - (a.games_count || 0)).slice(0, 20);
      if (pR.status === 'fulfilled') platforms = pR.value.slice().sort((a, b) => (b.games_count || 0) - (a.games_count || 0)).slice(0, 16);
      // fall back to library-derived values if the API failed
      if (!genres.length) {
        const m = new Map();
        d.library.forEach((it) => (it.genres || []).forEach((g) => m.set(String(g.id), g)));
        genres = [...m.values()];
      }
      if (!platforms.length) {
        const m = new Map();
        d.library.forEach((it) => (it.parent_platforms || []).forEach((x) => { const pl = x.platform || x; if (pl && pl.id) m.set(String(pl.id), pl); }));
        platforms = [...m.values()];
      }
      paintGenreChips();
      paintPlatChips();
    });

    function paintGenreChips() {
      const selected = new Map((S.data.profile.favoriteGenres || []).map((x) => [String(x.id || x.slug || x.name), x]));
      const list = genres.slice();
      selected.forEach((x, key) => { if (!list.some((g) => String(g.id) === key)) list.push({ id: x.id || x.slug || x.name, name: x.name, slug: x.slug || '' }); });
      gChips.replaceChildren();
      if (!list.length) { gChips.appendChild(el('span', 'note', 'Genres could not be loaded from RAWG right now.')); return; }
      list.slice(0, 24).forEach((g) => {
        const key = String(g.id);
        const on = selected.has(key);
        const b = el('button', `mood${on ? ' active' : ''}`, g.name);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(on));
        b.addEventListener('click', () => {
          const curSel = new Map((S.data.profile.favoriteGenres || []).map((x) => [String(x.id || x.slug || x.name), x]));
          if (curSel.has(key)) curSel.delete(key);
          else {
            if (curSel.size >= 8) { UI.toast('You can pick up to 8 favourite genres.', 'warn'); return; }
            curSel.set(key, { id: g.id, name: g.name, slug: g.slug || '' });
          }
          S.updateProfile({ favoriteGenres: [...curSel.values()] });
          E.invalidateRecs();
          paintGenreChips();
          UI.toast('Favourite genres saved', 'ok');
        });
        gChips.appendChild(b);
      });
    }
    function paintPlatChips() {
      const selected = new Map((S.data.profile.preferredPlatforms || []).map((x) => [String(x.id || x.name), x]));
      const list = platforms.slice();
      selected.forEach((x, key) => { if (!list.some((g) => String(g.id) === key)) list.push({ id: x.id || x.name, name: x.name, slug: x.slug || '' }); });
      pChips.replaceChildren();
      if (!list.length) { pChips.appendChild(el('span', 'note', 'Platforms could not be loaded from RAWG right now.')); return; }
      list.forEach((pl) => {
        const key = String(pl.id);
        const on = selected.has(key);
        const b = el('button', `mood${on ? ' active' : ''}`, pl.name);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(on));
        b.addEventListener('click', () => {
          const curSel = new Map((S.data.profile.preferredPlatforms || []).map((x) => [String(x.id || x.name), x]));
          if (curSel.has(key)) curSel.delete(key);
          else {
            if (curSel.size >= 8) { UI.toast('You can pick up to 8 platforms.', 'warn'); return; }
            curSel.set(key, { id: pl.id, name: pl.name, slug: pl.slug || '' });
          }
          S.updateProfile({ preferredPlatforms: [...curSel.values()] });
          E.invalidateRecs();
          paintPlatChips();
          UI.toast('Preferred platforms saved', 'ok');
        });
        pChips.appendChild(b);
      });
    }

    function paintFavGames() {
      const ids = S.data.profile.favoriteGames || [];
      favGamesRow.replaceChildren();
      if (!ids.length) { favGamesRow.appendChild(el('span', 'note', 'No favourite games picked yet.')); return; }
      ids.forEach((id) => {
        const it = S.getItem(id);
        if (!it) return;
        const a = el('a', 'fav-game');
        a.href = `#/game/${it.id}`;
        a.appendChild(UI.cover(it.background_image, '', 'fav-cover'));
        a.appendChild(el('span', 'fav-name', it.name));
        favGamesRow.appendChild(a);
      });
    }
    paintFavGames();

    function openFavPicker() {
      if (!S.data.library.length) { UI.toast('Add games to My Library first.', 'warn'); return; }
      const selected = new Set(S.data.profile.favoriteGames || []);
      const listWrap = el('div', 'add-results fav-picker');
      const render = () => {
        listWrap.replaceChildren();
        S.data.library.forEach((it) => {
          const row = el('label', 'picker-row fav-pick');
          const cb = el('input'); cb.type = 'checkbox'; cb.checked = selected.has(String(it.id));
          cb.addEventListener('change', () => {
            if (cb.checked) {
              if (selected.size >= 8) { cb.checked = false; UI.toast('You can pick up to 8 favourite games.', 'warn'); return; }
              selected.add(String(it.id));
            } else selected.delete(String(it.id));
          });
          const left = el('div', 'picker-game');
          left.append(UI.cover(it.background_image, '', 'picker-cover'), el('span', 'picker-name', `${it.name} · ${CFG.statusById[it.status].label}`));
          row.append(cb, left);
          listWrap.appendChild(row);
        });
      };
      render();
      const foot = el('div', 'modal-actions');
      const cancel = el('button', 'btn glass small', 'Cancel'); cancel.type = 'button';
      const ok = el('button', 'btn primary small', 'Save favourites'); ok.type = 'button';
      foot.append(cancel, ok);
      const holder = el('div');
      holder.append(listWrap, foot);
      const m = UI.openModal({ title: 'Choose favourite games', content: holder, size: 'md' });
      cancel.addEventListener('click', () => m.close());
      ok.addEventListener('click', () => {
        S.updateProfile({ favoriteGames: [...selected] });
        m.close();
        UI.toast('Favourite games saved', 'ok');
        paintFavGames();
      });
    }
  }

  /* ====================== SETTINGS ====================== */
  function renderSettings() {
    panel.replaceChildren();
    const s = S.data.settings;
    const wrap = el('div', 'profile-grid');
    const card = el('section', 'tool-wrap profile-card');
    card.appendChild(el('h3', '', 'Appearance'));

    const themeField = el('div', 'field');
    themeField.appendChild(el('span', 'field-label', 'Theme'));
    const seg = el('div', 'status-seg');
    [['dark', '🌙 Dark'], ['light', '☀️ Light']].forEach(([v, l]) => {
      const b = el('button', `status-seg-btn${s.theme === v ? ' active' : ''}`, l);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(s.theme === v));
      b.addEventListener('click', () => { S.setSetting({ theme: v }); UI.toast(v === 'light' ? 'Light theme on' : 'Dark theme on'); renderSettings(); });
      seg.appendChild(b);
    });
    themeField.appendChild(seg);
    card.appendChild(themeField);

    const accField = el('div', 'field');
    accField.appendChild(el('span', 'field-label', 'Accent colour'));
    const sw = el('div', 'accent-row');
    const NAMES = { amber: 'Amber', lime: 'Lime', teal: 'Teal', violet: 'Violet', ember: 'Ember' };
    CFG.accents.forEach((a) => {
      const b = el('button', `accent-sw${s.accent === a ? ' active' : ''}`);
      b.type = 'button';
      b.dataset.accent = a;
      b.setAttribute('aria-pressed', String(s.accent === a));
      b.title = NAMES[a] || a;
      b.setAttribute('aria-label', `${NAMES[a] || a} accent`);
      b.appendChild(el('span', 'sw'));
      b.appendChild(el('span', '', NAMES[a] || a));
      b.addEventListener('click', () => { S.setSetting({ accent: a }); UI.toast(`${NAMES[a] || a} accent on`); renderSettings(); });
      sw.appendChild(b);
    });
    accField.appendChild(sw);
    card.appendChild(accField);

    const animField = el('div', 'field');
    const cAnim = UI.checkbox('Animations (hero motion, card fades, chart bars)', s.animations);
    cAnim._input.addEventListener('change', () => { S.setSetting({ animations: cAnim._input.checked }); UI.toast(cAnim._input.checked ? 'Animations on' : 'Animations off'); });
    const cMotion = UI.checkbox('Reduce motion (turn off transitions and animation effects)', s.reduceMotion);
    cMotion._input.addEventListener('change', () => { S.setSetting({ reduceMotion: cMotion._input.checked }); UI.toast(cMotion._input.checked ? 'Reduced motion on' : 'Reduced motion off'); });
    animField.append(cAnim, cMotion);
    card.appendChild(animField);
    wrap.appendChild(card);

    const keys = el('section', 'tool-wrap profile-card');
    keys.appendChild(el('h3', '', 'Keyboard shortcuts'));
    const list = el('div', 'shortcut-list');
    [['⌘K / Ctrl K', 'Open the command palette: jump to a page or search RAWG'], ['/', 'Focus the search box'], ['g then h', 'Home'], ['g then e', 'Explore'], ['g then l', 'My Library'], ['g then c', 'Collections'], ['g then i', 'Gaming Insights'], ['g then r', 'Release Radar'], ['g then j', 'Gaming Journal'], ['g then t', 'Play Tools'], ['g then p', 'Profile & Settings'], ['Esc', 'Close a dialog or the search suggestions']].forEach(([k, v]) => {
      const row = el('div', 'shortcut-row');
      row.append(el('kbd', '', k), el('span', '', v));
      list.appendChild(row);
    });
    keys.appendChild(list);
    keys.appendChild(el('p', 'note', 'Shortcuts do not fire while you are typing in a field.'));
    wrap.appendChild(keys);

    panel.appendChild(wrap);
  }

  /* ====================== DATA ====================== */
  function renderData() {
    panel.replaceChildren();
    const wrap = el('div', 'profile-data');

    /* export */
    const exp = el('section', 'tool-wrap profile-card');
    exp.appendChild(el('h3', '', 'Export a backup'));
    exp.appendChild(el('p', 'note', 'Downloads a JSON file with your library, collections, journal entries, profile, settings and achievements. Keep it private.'));
    const expBtn = el('button', 'btn primary small', '⬇ Export data');
    expBtn.type = 'button';
    expBtn.addEventListener('click', () => {
      const payload = S.exportData();
      U.download(`gameovault-backup-${U.todayISO()}.json`, JSON.stringify(payload, null, 2));
      UI.toast('Backup file downloaded', 'ok');
    });
    exp.appendChild(expBtn);
    wrap.appendChild(exp);

    /* import */
    const imp = el('section', 'tool-wrap profile-card');
    imp.appendChild(el('h3', '', 'Import a backup'));
    imp.appendChild(el('p', 'note', 'Imports replace your current data. The app checks the file first, shows a summary, and keeps an automatic backup of your current data before replacing it.'));
    const impInp = el('input');
    impInp.type = 'file';
    impInp.accept = 'application/json,.json';
    impInp.className = 'inp file-inp';
    impInp.addEventListener('change', async () => {
      const file = impInp.files && impInp.files[0];
      impInp.value = '';
      if (!file) return;
      if (file.size > 20 * 1024 * 1024) { UI.toast('That file is too large to be an export from this app (over 20 MB).', 'warn'); return; }
      let parsed;
      try {
        parsed = JSON.parse(await file.text());
      } catch {
        UI.toast('That file is not valid JSON. Nothing was changed.', 'warn');
        return;
      }
      const v = S.validateImport(parsed);
      if (!v.ok) {
        const box = el('div');
        box.appendChild(el('p', 'modal-text', 'This file cannot be imported. Nothing was changed.'));
        const ul = el('ul', 'why-list');
        v.errors.forEach((e) => ul.appendChild(el('li', '', e)));
        box.appendChild(ul);
        UI.openModal({ title: 'Import failed', content: box, size: 'sm' });
        return;
      }
      const sm = v.summary;
      const box = el('div');
      box.appendChild(el('p', 'modal-text', `The file “${file.name}” is valid. It contains:`));
      const ul = el('ul', 'why-list');
      [`${sm.library} games in the library`, `${sm.collections} collections`, `${sm.journal} journal entries`, `${sm.achievements} achievements`, `${sm.viewed} recently viewed games`].forEach((t) => ul.appendChild(el('li', '', t)));
      box.appendChild(ul);
      box.appendChild(el('p', 'note', 'Importing replaces your current library, collections, journal, profile and settings. A backup of your current data is saved first.'));
      const foot = el('div', 'modal-actions');
      const cancel = el('button', 'btn glass small', 'Cancel'); cancel.type = 'button';
      const ok = el('button', 'btn primary small', 'Replace my data'); ok.type = 'button';
      foot.append(cancel, ok);
      box.appendChild(foot);
      const m = UI.openModal({ title: 'Import this backup?', content: box, size: 'sm' });
      cancel.addEventListener('click', () => { m.close(); UI.toast('Import cancelled. Nothing was changed.'); });
      ok.addEventListener('click', async () => {
        ok.disabled = true;
        try {
          const res = await S.importData(v);
          m.close();
          UI.toast(res.backupKey ? 'Import complete. A backup of your old data was kept.' : 'Import complete.', 'ok');
          SGW.app.updateChrome();
          renderData();
        } catch (e) {
          ok.disabled = false;
          UI.toast((e && e.message) || 'Import failed.', 'warn');
        }
      });
    });
    imp.appendChild(impInp);
    wrap.appendChild(imp);

    /* backups */
    const bk = el('section', 'tool-wrap profile-card');
    bk.appendChild(el('h3', '', 'Automatic backups'));
    bk.appendChild(el('p', 'note', 'The app keeps up to 3 backups in this browser: they are made before an import and when you press "Back up now".'));
    const makeBk = el('button', 'btn glass small', 'Back up now'); makeBk.type = 'button';
    makeBk.addEventListener('click', () => {
      const key = S.backupNow();
      if (key) { UI.toast('Backup saved in this browser', 'ok'); renderData(); }
      else UI.toast('Could not save a backup. Browser storage may be full.', 'warn');
    });
    bk.appendChild(makeBk);
    const bkList = el('div', 'backup-list');
    const backups = S.backupList();
    if (!backups.length) bkList.appendChild(el('p', 'note', 'No backups yet.'));
    backups.forEach((b) => {
      const row = el('div', 'picker-row');
      const info = el('div', 'picker-game');
      info.append(el('span', 'picker-name', U.fmtDate(b.at, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })), el('span', 'note', `${b.library} games · ${b.collections} collections · ${b.journal} journal entries`));
      row.appendChild(info);
      const rb = el('button', 'btn glass small', 'Restore'); rb.type = 'button';
      rb.addEventListener('click', async () => {
        const ok = await UI.confirm({ title: 'Restore this backup?', message: 'Your current data will be replaced by this backup. A backup of your current data is saved first.', confirmText: 'Restore' });
        if (!ok) return;
        try {
          S.backupNow();
          await S.restoreBackup(b.key);
          UI.toast('Backup restored', 'ok');
          SGW.app.updateChrome();
          renderData();
        } catch (e) { UI.toast((e && e.message) || 'Restore failed.', 'warn'); }
      });
      row.appendChild(rb);
      bkList.appendChild(row);
    });
    bk.appendChild(bkList);
    wrap.appendChild(bk);

    /* API key */
    const api = el('section', 'tool-wrap profile-card');
    api.appendChild(el('h3', '', 'RAWG API key'));
    const src = API.keySource();
    api.appendChild(el('p', 'note', `Current key source: ${src === 'custom' ? 'your custom key saved in this browser' : src === 'built-in' ? 'the key built into this app' : 'no key'} .`));
    api.appendChild(el('p', 'note', 'This is a browser-only app, so any key it uses can be seen by anyone who opens it. That is fine for a personal copy with a free RAWG key. For a public deployment, put the key behind a small backend proxy instead and point this app at the proxy.'));
    const keyRow = el('div', 'picker-new');
    const keyInp = UI.input('password', '', { placeholder: 'Paste your RAWG API key (optional)', autocomplete: 'off', 'aria-label': 'Custom RAWG API key' });
    const keySave = el('button', 'btn primary small', 'Save key'); keySave.type = 'button';
    keySave.addEventListener('click', () => {
      const v = keyInp.value.trim();
      if (v && !/^[a-z0-9]{16,64}$/i.test(v)) { UI.toast('That does not look like a RAWG key. Paste the key from rawg.io/apidocs.', 'warn'); keyInp.focus(); return; }
      API.setKey(v);
      keyInp.value = '';
      UI.toast(v ? 'Custom API key saved' : 'Custom key removed, back to built-in key', 'ok');
      renderData();
    });
    const keyClear = el('button', 'btn glass small', 'Use built-in key'); keyClear.type = 'button';
    keyClear.disabled = src !== 'custom';
    keyClear.addEventListener('click', () => { API.setKey(''); UI.toast('Custom key removed', 'ok'); renderData(); });
    keyRow.append(keyInp, keySave, keyClear);
    api.appendChild(keyRow);
    const keyLink = el('a', 'note', 'Get a free RAWG API key ↗');
    keyLink.href = 'https://rawg.io/apidocs'; keyLink.target = '_blank'; keyLink.rel = 'noopener noreferrer';
    api.appendChild(keyLink);
    wrap.appendChild(api);

    /* small cleanups */
    const clean = el('section', 'tool-wrap profile-card');
    clean.appendChild(el('h3', '', 'History'));
    const c1 = el('button', 'btn glass small', `Clear recently viewed (${S.data.viewed.length})`); c1.type = 'button';
    c1.disabled = !S.data.viewed.length;
    c1.addEventListener('click', () => {
      S.clearViewed();
      UI.toast('Recently viewed cleared');
      renderData();
    });
    const c2 = el('button', 'btn glass small', `Clear dismissed recommendations (${S.data.dismissed.length})`); c2.type = 'button';
    c2.disabled = !S.data.dismissed.length;
    c2.addEventListener('click', () => {
      S.clearDismissed(); E.invalidateRecs();
      UI.toast('Dismissed recommendations cleared');
      renderData();
    });
    const cleanRow = el('div', 'form-actions');
    cleanRow.append(c1, c2);
    clean.appendChild(cleanRow);
    wrap.appendChild(clean);

    /* danger zone */
    const danger = el('section', 'tool-wrap profile-card danger-card');
    danger.appendChild(el('h3', '', 'Delete all data'));
    const info = S.storageInfo();
    danger.appendChild(el('p', 'note', `This removes your library (${info.library} games), ${info.collections} collections, ${info.journal} journal entries, profile, settings and achievements from this browser. Export a backup first if you want to keep it.`));
    const fRow = el('div', 'picker-new');
    const confirmInp = UI.input('text', '', { placeholder: 'Type DELETE to confirm', 'aria-label': 'Type DELETE to confirm' });
    const delBtn = el('button', 'btn danger small', 'Delete everything'); delBtn.type = 'button';
    delBtn.addEventListener('click', async () => {
      if (confirmInp.value.trim() !== 'DELETE') { UI.toast('Type DELETE (all capital letters) to confirm.', 'warn'); confirmInp.focus(); return; }
      const ok = await UI.confirm({ title: 'Delete all data?', danger: true, confirmText: 'Delete everything', message: 'This cannot be undone. Your library, collections, journal, profile and settings will be removed from this browser.' });
      if (!ok) return;
      await S.clearAll();
      UI.toast('All local data deleted', 'ok');
      SGW.app.updateChrome();
      renderData();
    });
    fRow.append(confirmInp, delBtn);
    danger.appendChild(fRow);
    wrap.appendChild(danger);

    panel.appendChild(wrap);
  }

  /* ---------------- tabs ---------------- */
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
        try { history.replaceState(null, '', `#/profile?tab=${t.id}`); } catch { /* ignore */ }
        renderTabs();
        renderPanel();
      });
      tabsEl.appendChild(b);
    });
  }
  function renderPanel() {
    if (state.tab === 'settings') renderSettings();
    else if (state.tab === 'data') renderData();
    else renderProfile();
  }
  renderTabs();
  renderPanel();
};
