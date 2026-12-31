'use strict';
/* Gaming Journal: personal entries with optional game link, rating, date and image. */
SGW.views = SGW.views || {};
SGW.views.journal = async function journal(root, route, my) {
  const U = SGW.util;
  const UI = SGW.ui;
  const S = SGW.store;
  const API = SGW.api;
  const { el } = U;
  const cur = () => SGW.app.isCurrent(my);
  const MAX_IMG_BYTES = 1.2 * 1024 * 1024;

  const page = el('div', 'page journal-page');
  const head = el('div', 'view-head');
  head.appendChild(el('p', 'overline', 'Journal'));
  head.appendChild(el('h1', '', 'Gaming Journal'));
  head.appendChild(el('p', 'hint', 'Write about what you play: a boss you beat, a world you loved, why you stopped. Entries stay in this browser.'));
  const newBtn = el('button', 'btn primary', '＋ New entry');
  newBtn.type = 'button';
  head.appendChild(newBtn);
  page.appendChild(head);
  const infoBar = el('p', 'note');
  page.appendChild(infoBar);
  const listRoot = el('div', 'journal-list');
  page.appendChild(listRoot);
  root.replaceChildren(page);

  function renderInfo() {
    infoBar.textContent = S.journalMode === 'idb'
      ? 'Entries are stored in IndexedDB on this device, with images compressed in your browser.'
      : 'IndexedDB is not available here, so entries are kept in local storage instead. Images may not fit. Export a backup often.';
  }

  function renderList() {
    renderInfo();
    const entries = S.journal;
    listRoot.replaceChildren();
    if (!entries.length) {
      listRoot.appendChild(UI.empty({
        icon: '✍️', title: 'No journal entries yet', text: 'Write your first entry. You can link it to a game and add a screenshot.',
        actionLabel: '＋ New entry', onAction: () => openEditor(null),
      }));
      return;
    }
    entries.forEach((j) => {
      const card = el('article', `journal-card${j.image ? ' has-img' : ''}`);
      if (j.image) {
        const im = el('img');
        im.className = 'journal-img';
        im.loading = 'lazy';
        im.alt = `Image for ${j.title}`;
        im.src = j.image;
        im.addEventListener('click', () => {
          const w = el('div', 'lightbox');
          const big = el('img'); big.src = j.image; big.alt = im.alt;
          w.appendChild(big);
          UI.openModal({ title: j.title, content: w, size: 'lg' });
        });
        card.appendChild(im);
      }
      const body = el('div', 'journal-body');
      const top = el('div', 'journal-top');
      top.appendChild(el('h3', '', j.title));
      if (j.rating != null) top.appendChild(el('span', 'journal-rating', `★ ${j.rating}/10`));
      body.appendChild(top);
      const meta = el('div', 'journal-meta');
      meta.appendChild(el('span', '', U.fmtDate(j.sessionDate, { year: 'numeric', month: 'long', day: 'numeric' })));
      if (j.gameId || j.gameName) {
        const a = el('a', '', j.gameName || `Game #${j.gameId}`);
        if (j.gameId) a.href = `#/game/${j.gameId}`;
        meta.appendChild(a);
      }
      body.appendChild(meta);
      if (j.body) {
        const text = j.body.length > 320 ? `${j.body.slice(0, 320)}…` : j.body;
        const p = el('p', 'journal-text', text);
        body.appendChild(p);
        if (j.body.length > 320) {
          const more = el('button', 'link-btn', 'Read more');
          more.type = 'button';
          more.addEventListener('click', () => {
            if (p.textContent.length > 330) { p.textContent = j.body; more.textContent = 'Show less'; }
            else { p.textContent = text; more.textContent = 'Read more'; }
          });
          body.appendChild(more);
        }
      }
      const actions = el('div', 'journal-actions');
      const edit = el('button', 'btn glass small', 'Edit'); edit.type = 'button';
      edit.addEventListener('click', () => openEditor(j));
      const del = el('button', 'btn ghost-danger small', 'Delete'); del.type = 'button';
      del.addEventListener('click', async () => {
        const ok = await UI.confirm({ title: 'Delete this entry?', danger: true, confirmText: 'Delete entry', message: `“${j.title}” will be deleted for good. This cannot be undone.` });
        if (!ok) return;
        await S.journalDelete(j.id);
        UI.toast('Journal entry deleted');
        renderList();
      });
      actions.append(edit, del);
      body.appendChild(actions);
      card.appendChild(body);
      listRoot.appendChild(card);
    });
  }

  /* ---------------- editor ---------------- */
  function openEditor(existing) {
    const entry = existing ? { ...existing } : {
      title: '', gameId: null, gameName: '', gameCover: '', body: '', rating: null, sessionDate: U.todayISO(), image: null,
    };
    let picked = entry.gameId ? { id: entry.gameId, name: entry.gameName || `Game #${entry.gameId}`, background_image: entry.gameCover || '' } : null;
    let imageData = entry.image || null;

    const form = el('form', 'track-form journal-form');
    form.noValidate = true;
    const fTitle = UI.input('text', entry.title, { maxlength: '120', placeholder: 'e.g. Finally beat the first boss', required: 'required' });
    form.appendChild(UI.field('Title', fTitle));

    // game picker
    const gameField = el('div', 'field');
    gameField.appendChild(el('span', 'field-label', 'Game (optional)'));
    const pickedRow = el('div', 'picked-game');
    const pickSearch = UI.input('search', '', { placeholder: 'Search your library or RAWG…', 'aria-label': 'Search for a game to link' });
    const pickResults = el('div', 'pick-results');
    pickResults.hidden = true;
    gameField.append(pickedRow, pickSearch, pickResults);
    form.appendChild(gameField);

    function paintPicked() {
      pickedRow.replaceChildren();
      if (!picked) {
        pickedRow.appendChild(el('span', 'note', 'No game linked.'));
        return;
      }
      pickedRow.appendChild(UI.cover(picked.background_image, '', 'picker-cover'));
      const a = el('a', 'picker-name', picked.name);
      a.href = `#/game/${picked.id}`;
      pickedRow.appendChild(a);
      const rm = el('button', 'btn glass small', 'Remove link');
      rm.type = 'button';
      rm.addEventListener('click', () => { picked = null; paintPicked(); });
      pickedRow.appendChild(rm);
    }
    paintPicked();

    const pickSeq = { n: 0 };
    const pickAb = { c: null };
    const doPickSearch = U.debounce(async () => {
      const q = pickSearch.value.trim();
      if (pickAb.c) { try { pickAb.c.abort(); } catch { /* ignore */ } pickAb.c = null; }
      if (q.length < 2) { pickResults.hidden = true; pickResults.replaceChildren(); return; }
      const seq = ++pickSeq.n;
      const ctrl = new AbortController();
      pickAb.c = ctrl;
      const local = S.data.library.filter((it) => it.name.toLowerCase().includes(q.toLowerCase())).slice(0, 5);
      const show = (items, header) => {
        pickResults.replaceChildren();
        if (header) pickResults.appendChild(el('p', 'add-sub', header));
        items.forEach((g) => {
          const b = el('button', 'suggest-item');
          b.type = 'button';
          b.appendChild(UI.cover(g.background_image, '', 'suggest-cover'));
          const info = el('div');
          info.append(el('div', 's-name', g.name), el('div', 's-meta', `${U.yearOf(g)}${S.getItem(g.id) ? ' · in library' : ''}`));
          b.appendChild(info);
          b.addEventListener('click', () => {
            picked = { id: String(g.id), name: g.name, background_image: g.background_image || '' };
            pickSearch.value = '';
            pickResults.hidden = true;
            pickResults.replaceChildren();
            paintPicked();
          });
          pickResults.appendChild(b);
        });
        pickResults.hidden = false;
      };
      show(local, local.length ? 'From your library' : '');
      try {
        const remote = await API.searchSuggest(q, ctrl.signal);
        if (seq !== pickSeq.n || !document.body.contains(form)) return;
        const seen = new Set(local.map((x) => String(x.id)));
        const extra = remote.filter((g) => !seen.has(String(g.id)));
        if (extra.length) show(local.concat(extra).slice(0, 9), local.length ? 'From your library and RAWG' : 'From RAWG');
        else if (!local.length) { pickResults.replaceChildren(el('p', 'note', 'No games found. You can still save the entry without a game.')); pickResults.hidden = false; }
      } catch (e) {
        if (API.isAbort(e) || seq !== pickSeq.n) return;
        if (!local.length) { pickResults.replaceChildren(el('p', 'note', API.friendly(e))); pickResults.hidden = false; }
      }
    }, 320);
    pickSearch.addEventListener('input', doPickSearch);

    const grid = el('div', 'form-grid');
    const fDate = UI.input('date', entry.sessionDate || U.todayISO(), { max: U.todayISO() });
    const fRating = UI.select([{ value: '', label: 'No rating' }].concat(Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} / 10` }))), entry.rating == null ? '' : String(entry.rating));
    grid.append(UI.field('Session date', fDate, 'Cannot be in the future.'), UI.field('Rating (optional)', fRating));
    form.appendChild(grid);

    const fBody = UI.textarea(entry.body || '', { rows: '6', maxlength: '20000', placeholder: 'What happened? What did you think?' });
    form.appendChild(UI.field('Entry', fBody, 'Up to 20,000 characters.'));

    // image
    const imgField = el('div', 'field');
    imgField.appendChild(el('span', 'field-label', 'Image (optional, JPG/PNG/WebP)'));
    const fileInp = el('input');
    fileInp.type = 'file';
    fileInp.accept = 'image/*';
    fileInp.className = 'inp file-inp';
    const imgPreview = el('div', 'img-preview');
    imgField.append(fileInp, imgPreview);
    form.appendChild(imgField);
    function paintImage() {
      imgPreview.replaceChildren();
      if (!imageData) return;
      const im = el('img'); im.src = imageData; im.alt = 'Attached image preview';
      const rm = el('button', 'btn glass small', 'Remove image'); rm.type = 'button';
      rm.addEventListener('click', () => { imageData = null; fileInp.value = ''; paintImage(); });
      imgPreview.append(im, rm);
    }
    paintImage();
    fileInp.addEventListener('change', async () => {
      const file = fileInp.files && fileInp.files[0];
      if (!file) return;
      try {
        let out = await U.compressImage(file, 1280, 0.82);
        if (U.dataUrlBytes(out.dataUrl) > MAX_IMG_BYTES) out = await U.compressImage(file, 1024, 0.65);
        if (U.dataUrlBytes(out.dataUrl) > MAX_IMG_BYTES) { UI.toast('That image is still too large after compression. Try a smaller one.', 'warn'); fileInp.value = ''; return; }
        imageData = out.dataUrl;
        paintImage();
        UI.toast(`Image attached (${out.width}×${out.height}, ${U.fmtBytes(U.dataUrlBytes(imageData))})`);
      } catch (e) { UI.toast(e.message || 'Could not process the image.', 'warn'); fileInp.value = ''; }
    });

    const foot = el('div', 'form-actions');
    const save = el('button', 'btn primary small', existing ? 'Save changes' : 'Save entry');
    save.type = 'submit';
    const cancel = el('button', 'btn glass small', 'Cancel'); cancel.type = 'button';
    foot.append(save, cancel);
    form.appendChild(foot);

    const m = UI.openModal({ title: existing ? 'Edit journal entry' : 'New journal entry', content: form, size: 'md', onClose: () => { if (pickAb.c) { try { pickAb.c.abort(); } catch { /* ignore */ } } } });
    cancel.addEventListener('click', () => m.close());
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = fTitle.value.trim();
      if (!title) { UI.toast('Please add a title.', 'warn'); fTitle.focus(); return; }
      if (!fDate.value) { UI.toast('Please pick a session date.', 'warn'); fDate.focus(); return; }
      if (fDate.value > U.todayISO()) { UI.toast('Session date cannot be in the future.', 'warn'); fDate.focus(); return; }
      const payload = {
        id: existing ? existing.id : undefined,
        title,
        gameId: picked ? picked.id : null,
        gameName: picked ? picked.name : '',
        gameCover: picked ? picked.background_image : '',
        body: fBody.value,
        rating: fRating.value === '' ? null : Number(fRating.value),
        sessionDate: fDate.value,
        image: imageData,
        createdAt: existing ? existing.createdAt : undefined,
      };
      save.disabled = true;
      try {
        await S.journalPut(payload);
        m.close();
        UI.toast(existing ? 'Entry updated' : 'Entry saved', 'ok');
        renderList();
      } catch (err) {
        save.disabled = false;
        UI.toast((err && err.message) || 'Could not save the entry.', 'warn');
      }
    });
    setTimeout(() => fTitle.focus(), 60);
  }

  newBtn.addEventListener('click', () => openEditor(null));

  /* prefill from ?game=ID */
  const gid = route.query.game;
  if (gid) {
    const clean = String(gid).replace(/[^\w-]/g, '');
    if (clean) {
      const it = S.getItem(clean);
      if (it) {
        openEditor({ title: `Playing ${it.name}`, gameId: it.id, gameName: it.name, gameCover: it.background_image, body: '', rating: null, sessionDate: U.todayISO(), image: null });
      } else {
        newBtn.disabled = true;
        try {
          const g = await API.getGame(clean);
          if (!cur()) return;
          openEditor({ title: `Playing ${g.name}`, gameId: String(g.id), gameName: g.name, gameCover: g.background_image || '', body: '', rating: null, sessionDate: U.todayISO(), image: null });
        } catch {
          if (cur()) UI.toast('Could not load that game from RAWG. You can still write an entry.', 'warn');
        }
        newBtn.disabled = false;
      }
      if (!cur()) return;
      try { history.replaceState(null, '', '#/journal'); } catch { /* ignore */ }
    }
  }
  renderList();
};
