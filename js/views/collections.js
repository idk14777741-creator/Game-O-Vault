'use strict';
/* Collections: grid of collections and a single collection view with ordering. */
SGW.views = SGW.views || {};

(function () {
  const U = SGW.util;
  const UI = SGW.ui;
  const S = SGW.store;
  const API = SGW.api;
  const { el } = U;

  const IDEAS = [
    { name: 'Games I finished this year', description: 'A shelf for everything you complete this year.' },
    { name: 'Co-op night', description: 'Games to play with friends on the couch or online.' },
    { name: 'Short and sweet', description: 'Small games for a free evening.' },
    { name: 'Spooky season', description: 'Horror and tense games for October.' },
    { name: 'All-time favorites', description: 'The games you would play again any day.' },
  ];

  function askName(title, name = '', description = '', confirmText = 'Save') {
    return new Promise((resolve) => {
      const form = el('form', 'track-form');
      form.noValidate = true;
      const fName = UI.input('text', name, { maxlength: '80', placeholder: 'e.g. Co-op night', required: 'required' });
      const fDesc = UI.textarea(description, { rows: '2', maxlength: '500', placeholder: 'Optional description' });
      form.appendChild(UI.field('Name', fName));
      form.appendChild(UI.field('Description (optional)', fDesc));
      const foot = el('div', 'modal-actions');
      const cancel = el('button', 'btn glass small', 'Cancel'); cancel.type = 'button';
      const ok = el('button', 'btn primary small', confirmText); ok.type = 'submit';
      foot.append(cancel, ok);
      form.appendChild(foot);
      let done = false;
      const m = UI.openModal({ title, content: form, size: 'sm', onClose: () => { if (!done) resolve(null); } });
      cancel.addEventListener('click', () => { done = true; m.close(); resolve(null); });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const n = fName.value.trim();
        if (!n) { UI.toast('Please enter a name.', 'warn'); fName.focus(); return; }
        done = true;
        m.close();
        resolve({ name: n, description: fDesc.value.trim() });
      });
    });
  }

  /* ====================== collections grid ====================== */
  SGW.views.collections = async function collections(root, route, my) {
    const cur = () => SGW.app.isCurrent(my);
    const page = el('div', 'page collections-page');
    const head = el('div', 'view-head');
    head.appendChild(el('p', 'overline', 'Collections'));
    const h1 = el('h1', '', 'Collections');
    head.appendChild(h1);
    head.appendChild(el('p', 'hint', 'Group games into your own shelves: a co-op night list, a year in review, a genre deep dive.'));
    const newBtn = el('button', 'btn primary', '＋ New collection');
    newBtn.type = 'button';
    head.appendChild(newBtn);
    page.appendChild(head);
    const ideasWrap = el('div', 'idea-row');
    ideasWrap.appendChild(el('span', 'idea-label', 'Start with an idea:'));
    IDEAS.forEach((idea) => {
      const b = el('button', 'chip', idea.name);
      b.type = 'button';
      b.addEventListener('click', async () => {
        try {
          const c = S.createCollection(idea.name, idea.description);
          UI.toast(`Collection “${c.name}” created`, 'ok');
          location.hash = `#/collection/${c.id}`;
        } catch (e) { UI.toast(e.message, 'warn'); }
      });
      ideasWrap.appendChild(b);
    });
    page.appendChild(ideasWrap);
    const gridWrap = el('div', 'collections-grid-wrap');
    page.appendChild(gridWrap);
    root.replaceChildren(page);

    async function create() {
      const res = await askName('New collection', '', '', 'Create');
      if (!res) return;
      try {
        const c = S.createCollection(res.name, res.description);
        UI.toast(`Collection “${c.name}” created`, 'ok');
        location.hash = `#/collection/${c.id}`;
      } catch (e) { UI.toast(e.message, 'warn'); }
    }
    newBtn.addEventListener('click', create);

    const list = S.data.collections;
    if (!list.length) {
      gridWrap.replaceChildren(UI.empty({
        icon: '📚', title: 'No collections yet', text: 'Create your first collection, or pick an idea above.', actionLabel: '＋ New collection', onAction: create,
      }));
      return;
    }
    const grid = el('div', 'collections-grid');
    list.forEach((c) => {
      const a = el('a', 'coll-card');
      a.href = `#/collection/${c.id}`;
      const art = el('div', 'coll-art');
      const first = c.games.find((g) => U.safeImg(g.background_image));
      if (first) {
        const img = el('img');
        img.loading = 'lazy'; img.alt = ''; img.src = first.background_image;
        img.addEventListener('error', () => img.remove());
        art.appendChild(img);
      } else {
        art.classList.add('empty-art');
        art.appendChild(el('span', '', '📚'));
      }
      art.appendChild(el('span', 'coll-count', `${c.games.length} game${c.games.length === 1 ? '' : 's'}`));
      const body = el('div', 'coll-body');
      body.appendChild(el('h3', '', c.name));
      if (c.description) body.appendChild(el('p', '', c.description));
      const names = c.games.slice(0, 3).map((g) => g.name).join(' · ');
      if (names) body.appendChild(el('p', 'coll-games', names.length > 90 ? `${names.slice(0, 90)}…` : names));
      a.append(art, body);
      grid.appendChild(a);
    });
    gridWrap.replaceChildren(grid);
  };

  /* ====================== single collection ====================== */
  SGW.views.collection = async function collection(root, route, my) {
    const cur = () => SGW.app.isCurrent(my);
    const id = route.parts[1];
    const page = el('div', 'page collection-page');
    const crumb = el('a', 'crumb', '← All collections');
    crumb.href = '#/collections';
    page.appendChild(crumb);
    root.replaceChildren(page);

    function rerender() {
      if (!cur()) return;
      const c = id ? S.getCollection(id) : null;
      if (!c) {
        page.replaceChildren();
        page.appendChild(crumb);
        page.appendChild(UI.empty({ icon: '📚', title: 'Collection not found', text: 'It may have been deleted.', actionLabel: 'All collections', href: '#/collections' }));
        return;
      }
      const oldHead = page.querySelector('.coll-head');
      if (oldHead) oldHead.remove();
      const oldTools = page.querySelector('.coll-tools');
      if (oldTools) oldTools.remove();
      const oldWrap = page.querySelector('.coll-list-wrap');
      if (oldWrap) oldWrap.remove();

      const head = el('div', 'view-head coll-head');
      head.appendChild(el('p', 'overline', 'Collection'));
      head.appendChild(el('h1', '', c.name));
      if (c.description) head.appendChild(el('p', 'hint', c.description));
      head.appendChild(el('p', 'hint', `${c.games.length} game${c.games.length === 1 ? '' : 's'} · updated ${U.fmtDate(c.updatedAt)}`));
      const actions = el('div', 'head-actions');
      const add = el('button', 'btn primary', '＋ Add games');
      add.type = 'button';
      add.addEventListener('click', openAdd);
      const rename = el('button', 'btn glass', 'Rename');
      rename.type = 'button';
      rename.addEventListener('click', async () => {
        const res = await askName('Rename collection', c.name, c.description, 'Save');
        if (!res) return;
        try { S.updateCollection(c.id, res); UI.toast('Collection updated', 'ok'); rerender(); } catch (e) { UI.toast(e.message, 'warn'); }
      });
      const del = el('button', 'btn ghost-danger', 'Delete');
      del.type = 'button';
      del.addEventListener('click', async () => {
        const ok = await UI.confirm({ title: 'Delete this collection?', danger: true, confirmText: 'Delete collection', message: `“${c.name}” will be removed. The games stay in My Library. This cannot be undone.` });
        if (!ok) return;
        S.deleteCollection(c.id);
        UI.toast('Collection deleted');
        location.hash = '#/collections';
      });
      actions.append(add, rename, del);
      head.appendChild(actions);
      page.appendChild(head);

      const wrap = el('div', 'coll-list-wrap');
      if (!c.games.length) {
        wrap.appendChild(UI.empty({
          icon: '🎮', title: 'This collection is empty', text: 'Add games from your library or search RAWG.', actionLabel: '＋ Add games', onAction: openAdd,
        }));
        page.appendChild(wrap);
        return;
      }
      const grid = el('div', 'grid collection-grid');
      c.games.forEach((snap, i) => {
        const g = S.resolveCollectionGame(snap);
        const extra = el('div', 'card-actions');
        const row = el('div', 'card-btn-row');
        const up = el('button', 'btn glass small', '↑'); up.type = 'button'; up.title = 'Move up'; up.setAttribute('aria-label', `Move ${snap.name} up`);
        up.disabled = i === 0;
        up.addEventListener('click', (e) => { e.stopPropagation(); if (S.moveInCollection(c.id, snap.id, 'up')) rerender(); });
        const down = el('button', 'btn glass small', '↓'); down.type = 'button'; down.title = 'Move down'; down.setAttribute('aria-label', `Move ${snap.name} down`);
        down.disabled = i === c.games.length - 1;
        down.addEventListener('click', (e) => { e.stopPropagation(); if (S.moveInCollection(c.id, snap.id, 'down')) rerender(); });
        const rm = el('button', 'btn ghost-danger small', 'Remove'); rm.type = 'button';
        rm.setAttribute('aria-label', `Remove ${snap.name} from ${c.name}`);
        rm.addEventListener('click', async (e) => {
          e.stopPropagation();
          const ok = await UI.confirm({ title: 'Remove from collection?', message: `Remove ${snap.name} from “${c.name}”? The game stays in My Library.`, confirmText: 'Remove' });
          if (!ok) return;
          S.removeFromCollection(c.id, snap.id);
          UI.toast('Removed from collection');
          rerender();
        });
        row.append(up, down, rm);
        extra.appendChild(row);
        grid.appendChild(UI.card(g, { index: i, extra }));
      });
      wrap.appendChild(grid);
      page.appendChild(wrap);
    }

    /* -------- add games modal -------- */
    function openAdd() {
      const c = S.getCollection(id);
      if (!c) return;
      const wrap = el('div', 'add-games');
      const inp = UI.input('search', '', { placeholder: 'Search RAWG, or pick from your library below…', 'aria-label': 'Search games to add' });
      wrap.appendChild(inp);
      const results = el('div', 'add-results');
      wrap.appendChild(results);
      let seq = 0;
      let ab = null;

      function rowFor(game, source) {
        const row = el('div', 'picker-row');
        const left = el('div', 'picker-game');
        left.append(UI.cover(game.background_image, '', 'picker-cover'), el('span', 'picker-name', `${game.name}${game.released ? ` · ${U.yearOf(game)}` : ''}`));
        row.appendChild(left);
        const cc = S.getCollection(id);
        const has = cc.games.some((g) => g.id === String(game.id));
        const b = el('button', `btn small ${has ? 'glass' : 'primary'}`, has ? 'Added' : 'Add');
        b.type = 'button';
        b.disabled = has;
        b.addEventListener('click', () => {
          const res = S.addToCollection(id, game);
          if (res.added) { UI.toast(`${game.name} added to ${cc.name}`, 'ok'); b.textContent = 'Added'; b.className = 'btn small glass'; b.disabled = true; rerender(); }
          else { UI.toast(res.reason || 'Could not add', 'warn'); }
        });
        row.appendChild(b);
        return row;
      }

      function renderLibrary() {
        const cc = S.getCollection(id);
        const lib = S.data.library.filter((it) => !cc.games.some((g) => g.id === it.id));
        results.replaceChildren();
        results.appendChild(el('p', 'add-sub', lib.length ? 'From My Library' : 'Your library has no more games to add. Search RAWG above.'));
        lib.slice(0, 40).forEach((it) => results.appendChild(rowFor(it, 'library')));
      }

      const doSearch = U.debounce(async () => {
        const q = inp.value.trim();
        if (seq) seq++;
        if (ab) { try { ab.abort(); } catch { /* ignore */ } ab = null; }
        if (q.length < 2) { renderLibrary(); return; }
        const mySeq = ++seq;
        const ctrl = new AbortController();
        ab = ctrl;
        results.replaceChildren(el('p', 'add-sub', 'Searching RAWG…'));
        try {
          const res = await API.listGames({ search: q, page_size: 12 }, { signal: ctrl.signal });
          if (mySeq !== seq || !document.body.contains(wrap)) return;
          results.replaceChildren();
          results.appendChild(el('p', 'add-sub', `RAWG results for “${q}”`));
          if (!res.results.length) results.appendChild(el('p', 'note', 'No games found. Try another name.'));
          res.results.forEach((g) => results.appendChild(rowFor(g, 'rawg')));
        } catch (e) {
          if (API.isAbort(e) || mySeq !== seq || !document.body.contains(wrap)) return;
          results.replaceChildren(el('p', 'note', API.friendly(e)));
        }
      }, 380);
      inp.addEventListener('input', doSearch);
      renderLibrary();
      const m = UI.openModal({ title: 'Add games', content: wrap, size: 'md', onClose: () => { if (ab) { try { ab.abort(); } catch { /* ignore */ } } } });
      return m;
    }

    rerender();
  };
})();
