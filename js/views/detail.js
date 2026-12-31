'use strict';
/* Game detail view: RAWG data, tracking controls, collections, screenshots and similar games. */
SGW.views = SGW.views || {};
SGW.views.detail = async function detail(root, route, my) {
  const U = SGW.util;
  const UI = SGW.ui;
  const API = SGW.api;
  const S = SGW.store;
  const CFG = SGW.config;
  const { el } = U;
  const cur = () => SGW.app.isCurrent(my);
  const id = route.parts[1];

  const page = el('div', 'page detail');
  const crumb = el('a', 'crumb', '← Back to Explore');
  crumb.href = '#/explore';
  page.appendChild(crumb);
  const loading = el('div', 'detail-loading');
  const ls = el('div', 'skel detail-skel');
  loading.appendChild(ls);
  page.appendChild(loading);
  root.replaceChildren(page);
  SGW.app.setBackdrop('');

  if (!id) {
    loading.replaceChildren(UI.empty({ icon: '🎮', title: 'No game selected', text: 'Pick a game from Explore.', actionLabel: 'Open Explore', href: '#/explore' }));
    return;
  }

  let game;
  try {
    game = await API.getGame(id);
  } catch (e) {
    if (!cur()) return;
    if (e && e.status === 404) {
      loading.replaceChildren(UI.empty({ icon: '🕳️', title: 'Game not found', text: 'RAWG has no game with this id. It may have been removed.', actionLabel: 'Open Explore', href: '#/explore' }));
    } else {
      loading.replaceChildren(UI.error(API.friendly(e), () => { SGW.app.route(); }));
    }
    return;
  }
  if (!cur()) return;
  if (!game || !game.id) {
    loading.replaceChildren(UI.empty({ icon: '🕳️', title: 'Game not found', text: 'RAWG returned no data for this game.', actionLabel: 'Open Explore', href: '#/explore' }));
    return;
  }
  S.noteViewed(game);
  SGW.app.setBackdrop(game.background_image);
  document.title = `${game.name} | ${CFG.brand.name}`;

  const bg = U.safeImg(game.background_image);
  const isSaved = () => !!S.getItem(game.id);

  /* ---------------- hero ---------------- */
  const top = el('div', 'detail-top');
  const dHero = el('div', 'd-hero');
  if (bg) dHero.style.backgroundImage = `url("${bg}")`;
  const dPoster = el('div', 'd-poster');
  dPoster.appendChild(UI.cover(bg, game.name));
  dHero.appendChild(dPoster);
  top.appendChild(dHero);

  const dHead = el('div', 'd-head');
  const titleWrap = el('div', 'd-title');
  const overline = el('p', 'overline', `${(game.genres && game.genres[0] && game.genres[0].name) || 'Game'}${game.tba ? ' · TBA' : (game.released ? ` · ${U.yearOf(game)}` : '')}`);
  const h1 = el('h1', '', game.name);
  const facts = el('div', 'd-facts');
  const badge = UI.scoreBadge(game);
  if (badge) facts.appendChild(badge);
  if (game.metacritic) facts.appendChild(el('span', 'fact-chip', `Metacritic ${game.metacritic}`));
  if (game.rating) facts.appendChild(el('span', 'fact-chip', `RAWG ${game.rating}/5${game.ratings_count ? ` · ${game.ratings_count.toLocaleString('en-US')} ratings` : ''}`));
  if (game.added) facts.appendChild(el('span', 'fact-chip', `${game.added.toLocaleString('en-US')} RAWG members added`));
  if (game.playtime) facts.appendChild(el('span', 'fact-chip', `~${game.playtime}h community average playtime`));
  const genreRow = el('div', 'd-genres');
  (game.genres || []).slice(0, 5).forEach((g) => {
    const a = el('a', 'tag', g.name);
    a.href = `#/explore?genre=${g.id}`;
    genreRow.appendChild(a);
  });
  titleWrap.append(overline, h1, facts, genreRow);
  dHead.appendChild(titleWrap);
  top.appendChild(dHead);
  page.appendChild(top);

  /* ---------------- actions ---------------- */
  const actions = el('div', 'd-actions');
  const statusWrap = el('div', 'status-seg');
  statusWrap.setAttribute('role', 'group');
  statusWrap.setAttribute('aria-label', 'Set play status');
  const statusBtns = {};
  CFG.statuses.forEach((st) => {
    const b = el('button', 'status-seg-btn', st.label);
    b.type = 'button';
    b.dataset.status = st.id;
    b.style.setProperty('--st', st.color);
    b.addEventListener('click', () => {
      const res = S.setStatus(game, st.id);
      if (res.item) {
        UI.toast(res.created ? `Added to My Library as ${st.label}` : `Status set to ${st.label}`, 'ok');
        refreshTracking();
      }
    });
    statusBtns[st.id] = b;
    statusWrap.appendChild(b);
  });
  actions.appendChild(statusWrap);

  const favBtn = el('button', 'btn glass small', '☆ Favorite');
  favBtn.type = 'button';
  favBtn.addEventListener('click', () => {
    if (!isSaved()) {
      S.setStatus(game, 'want');
      UI.toast('Added to My Library as Want to Play', 'ok');
    }
    S.toggleFavorite(game.id);
    refreshTracking();
  });
  actions.appendChild(favBtn);

  const collBtn = el('button', 'btn glass small', '＋ Add to Collection');
  collBtn.type = 'button';
  collBtn.addEventListener('click', () => openCollectionPicker());
  actions.appendChild(collBtn);

  const journalLink = el('a', 'btn glass small', '✍️ Add Journal Entry');
  journalLink.href = `#/journal?game=${encodeURIComponent(game.id)}`;
  actions.appendChild(journalLink);

  if (game.movies_count > 0) {
    const trBtn = el('button', 'btn glass small trailer-btn', '▶ Watch trailer');
    trBtn.type = 'button';
    trBtn.addEventListener('click', () => openTrailer(trBtn));
    actions.appendChild(trBtn);
  }
  page.appendChild(actions);

  /* ---------------- body ---------------- */
  const body = el('div', 'd-body');
  const mainCol = el('div', 'd-main');
  const side = el('aside', 'd-side');
  body.append(mainCol, side);
  page.appendChild(body);

  /* About */
  const rawDesc = String(game.description_raw || game.description || '').replace(/<[^>]+>/g, '').replace(/\r/g, '').trim();
  if (rawDesc) {
    const sec = el('section', 'd-section');
    sec.appendChild(el('h3', '', 'About this game'));
    const paras = rawDesc.split(/\n\s*\n|\n/).map((s) => s.trim()).filter(Boolean);
    const about = el('div', 'd-about');
    const shown = paras.slice(0, 3);
    const render = (expanded) => {
      about.replaceChildren();
      (expanded ? paras : shown).forEach((p) => about.appendChild(el('p', '', p)));
      if (paras.length > 3) {
        const btn = el('button', 'link-btn', expanded ? 'Show less' : 'Read more');
        btn.type = 'button';
        btn.addEventListener('click', () => render(!expanded));
        about.appendChild(btn);
      }
    };
    render(false);
    sec.appendChild(about);
    mainCol.appendChild(sec);
  }

  /* Tracking form container */
  const trackSec = el('section', 'd-section track-section');
  mainCol.appendChild(trackSec);

  function refreshTracking() {
    const item = S.getItem(game.id);
    Object.keys(statusBtns).forEach((sid) => {
      const on = !!item && item.status === sid;
      statusBtns[sid].classList.toggle('active', on);
      statusBtns[sid].setAttribute('aria-pressed', String(on));
    });
    favBtn.textContent = item && item.favorite ? '★ Favorited' : '☆ Favorite';
    favBtn.classList.toggle('saved', !!(item && item.favorite));
    renderTrackForm(item);
  }

  function renderTrackForm(item) {
    trackSec.replaceChildren();
    if (!item) {
      trackSec.appendChild(el('h3', '', 'Track this game'));
      const note = el('p', 'note', 'Choose a status above to start tracking. You can add your rating, hours played, progress and notes here.');
      trackSec.appendChild(note);
      return;
    }
    trackSec.appendChild(el('h3', '', 'Your tracking'));
    const form = el('form', 'track-form');
    form.noValidate = true;

    const grid = el('div', 'form-grid');
    const fRating = UI.select([{ value: '', label: 'Not rated' }].concat(Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} / 10` }))), item.personalRating == null ? '' : String(item.personalRating));
    const fHours = UI.input('number', item.hoursPlayed || '', { min: '0', max: '100000', step: '0.5', placeholder: '0' });
    const fProgress = UI.input('number', item.progress || 0, { min: '0', max: '100', step: '5', placeholder: '0' });
    const fStarted = UI.input('date', item.startedAt || '');
    const fCompleted = UI.input('date', item.completedAt || '');
    const fLast = UI.input('date', item.lastPlayedAt || '');
    grid.append(
      UI.field('Personal rating', fRating),
      UI.field('Hours played (your record)', fHours, 'Leave empty or 0 if you do not track hours.'),
      UI.field('Progress (%)', fProgress),
      UI.field('Started on', fStarted),
      UI.field('Completed on', fCompleted),
      UI.field('Last played on', fLast),
    );
    form.appendChild(grid);
    const fNotes = UI.textarea(item.notes || '', { rows: '3', placeholder: 'Private notes: tips, favourite moments, why you dropped it…', maxlength: '5000' });
    form.appendChild(UI.field('Notes', fNotes));
    const foot = el('div', 'form-actions');
    const save = el('button', 'btn primary small', 'Save tracking');
    save.type = 'submit';
    const remove = el('button', 'btn ghost-danger small', 'Remove from My Library');
    remove.type = 'button';
    remove.addEventListener('click', async () => {
      const ok = await UI.confirm({
        title: 'Remove from My Library?', danger: true, confirmText: 'Remove game',
        message: `This removes ${game.name} and its rating, hours, progress and notes. This cannot be undone.`,
      });
      if (!ok) return;
      S.removeItem(game.id);
      UI.toast(`${game.name} removed from My Library`);
      refreshTracking();
    });
    foot.append(save, remove);
    form.appendChild(foot);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (fHours.value !== '' && (!Number.isFinite(parseFloat(fHours.value)) || parseFloat(fHours.value) < 0)) { UI.toast('Hours must be a number, 0 or more.', 'warn'); fHours.focus(); return; }
      if (fProgress.value !== '' && (!Number.isFinite(parseFloat(fProgress.value)) || parseFloat(fProgress.value) < 0 || parseFloat(fProgress.value) > 100)) { UI.toast('Progress must be between 0 and 100.', 'warn'); fProgress.focus(); return; }
      if (fStarted.value && fCompleted.value && fCompleted.value < fStarted.value) { UI.toast('Completion date cannot be before the start date.', 'warn'); fCompleted.focus(); return; }
      const res = S.updateItem(game.id, {
        personalRating: fRating.value === '' ? null : Number(fRating.value),
        hoursPlayed: fHours.value === '' ? 0 : parseFloat(fHours.value),
        progress: fProgress.value === '' ? 0 : parseFloat(fProgress.value),
        startedAt: fStarted.value || null,
        completedAt: fCompleted.value || null,
        lastPlayedAt: fLast.value || null,
        notes: fNotes.value,
      });
      UI.toast(res.changed ? 'Tracking saved' : 'Nothing changed', res.changed ? 'ok' : 'info');
      refreshTracking();
    });
    trackSec.appendChild(form);
  }
  refreshTracking();

  /* Collections picker */
  function openCollectionPicker() {
    const wrap = el('div');
    const render = () => {
      wrap.replaceChildren();
      const list = S.data.collections;
      const info = el('p', 'modal-text', list.length ? 'Add this game to a collection:' : 'You have no collections yet. Create one below.');
      wrap.appendChild(info);
      list.forEach((c) => {
        const row = el('div', 'picker-row');
        row.appendChild(el('span', 'picker-name', `${c.name} · ${c.games.length} game${c.games.length === 1 ? '' : 's'}`));
        const has = c.games.some((g) => g.id === String(game.id));
        const b = el('button', `btn small ${has ? 'glass' : 'primary'}`, has ? 'In collection' : 'Add');
        b.type = 'button';
        b.disabled = has;
        b.addEventListener('click', () => {
          const res = S.addToCollection(c.id, game);
          UI.toast(res.added ? `Added to ${c.name}` : (res.reason || 'Could not add'), res.added ? 'ok' : 'warn');
          render();
        });
        row.appendChild(b);
        wrap.appendChild(row);
      });
      const newRow = el('div', 'picker-new');
      const inp = UI.input('text', '', { placeholder: 'New collection name', maxlength: '80', 'aria-label': 'New collection name' });
      const mk = el('button', 'btn glass small', 'Create & add');
      mk.type = 'button';
      mk.addEventListener('click', () => {
        try {
          const c = S.createCollection(inp.value);
          S.addToCollection(c.id, game);
          UI.toast(`Created “${c.name}” and added ${game.name}`, 'ok');
          inp.value = '';
          render();
        } catch (err) { UI.toast(err.message, 'warn'); inp.focus(); }
      });
      newRow.append(inp, mk);
      wrap.appendChild(newRow);
    };
    render();
    UI.openModal({ title: 'Add to Collection', content: wrap, size: 'sm' });
  }

  /* Trailer */
  async function openTrailer(btn) {
    btn.disabled = true;
    const old = btn.textContent;
    btn.textContent = 'Loading trailer…';
    let movies = [];
    try {
      movies = await API.getMovies(game.id);
    } catch (e) {
      UI.toast(API.friendly(e), 'warn');
      btn.disabled = false; btn.textContent = old;
      return;
    }
    btn.disabled = false; btn.textContent = old;
    const m = movies[0];
    const src = m && m.data ? (m.data.max || m.data['480'] || '') : '';
    const box = el('div', 'trailer-box');
    if (U.safeHttp(src)) {
      const v = el('video');
      v.controls = true;
      v.autoplay = true;
      v.playsInline = true;
      v.src = src;
      v.addEventListener('error', () => { box.replaceChildren(el('div', 'trailer-fallback', 'The trailer could not be played in this browser.')); });
      box.appendChild(v);
    } else {
      box.appendChild(el('div', 'trailer-fallback', m ? 'RAWG has a trailer entry, but no playable video link.' : 'RAWG has no trailer for this game right now.'));
    }
    UI.openModal({ title: m && m.name ? m.name : `${game.name} trailer`, content: box, size: 'lg', onClose: () => { const v = box.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); } } });
  }

  /* ---------------- side boxes ---------------- */
  const factsBox = el('div', 'side-box');
  factsBox.appendChild(el('h4', '', 'Details'));
  const addRow = (k, v) => {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return;
    const r = el('div', 'meta-row');
    r.append(el('span', '', k), el('b', '', Array.isArray(v) ? v.join(', ') : String(v)));
    factsBox.appendChild(r);
  };
  addRow('Released', game.tba ? 'TBA' : (game.released ? U.fmtDate(game.released, { year: 'numeric', month: 'long', day: 'numeric' }) : '—'));
  addRow('Developer', (game.developers || []).map((d) => d.name));
  addRow('Publisher', (game.publishers || []).map((d) => d.name));
  addRow('Platforms', (game.platforms || []).map((p) => (p.platform || p).name));
  addRow('Metacritic', game.metacritic ? `${game.metacritic} / 100 (critic score)` : 'No Metacritic score');
  addRow('RAWG rating', game.rating ? `${game.rating} / 5${game.ratings_count ? ` (${game.ratings_count.toLocaleString('en-US')} ratings)` : ''}` : '—');
  addRow('RAWG playtime', game.playtime ? `~${game.playtime} hours (community average)` : 'No playtime data');
  addRow('RAWG members added', game.added ? game.added.toLocaleString('en-US') : '—');
  addRow('ESRB', game.esrb_rating && game.esrb_rating.name);
  side.appendChild(factsBox);

  /* Links: website + stores */
  const linksBox = el('div', 'side-box');
  linksBox.appendChild(el('h4', '', 'Where to buy / play'));
  const stores = (game.stores || []).filter((s) => s && s.store && s.store.name);
  const web = U.safeHttp(game.website);
  if (!stores.length && !web) {
    linksBox.appendChild(el('p', 'note', 'RAWG lists no store links for this game.'));
  }
  if (stores.length) {
    const list = el('div', 'stores');
    stores.forEach((s) => {
      const url = U.safeHttp(s.url) || U.safeHttp(s.store.domain ? `https://${s.store.domain}` : '');
      const row = url ? el('a', 'store') : el('div', 'store');
      if (url) { row.href = url; row.target = '_blank'; row.rel = 'noopener noreferrer'; }
      row.append(el('span', 'stores-ico', (s.store.name || '?').slice(0, 2).toUpperCase()), el('span', '', s.store.name));
      if (!url) row.title = 'RAWG has no link for this store';
      list.appendChild(row);
    });
    linksBox.appendChild(list);
  }
  if (web) {
    const a = el('a', 'btn glass small side-link', 'Visit official website ↗');
    a.href = web; a.target = '_blank'; a.rel = 'noopener noreferrer';
    linksBox.appendChild(a);
  }
  side.appendChild(linksBox);

  /* Tags */
  if ((game.tags || []).length) {
    const tagBox = el('div', 'side-box');
    tagBox.appendChild(el('h4', '', 'Tags'));
    const tw = el('div', 'tagwrap');
    game.tags.slice(0, 20).forEach((t) => {
      const a = el('a', 'tag', t.name);
      a.href = `#/explore?tag=${t.id}`;
      tw.appendChild(a);
    });
    tagBox.appendChild(tw);
    side.appendChild(tagBox);
  }

  /* ---------------- sub data: screenshots, achievements, additions, similar ---------------- */
  const shotsSec = el('section', 'd-section');
  shotsSec.appendChild(el('h3', '', 'Screenshots'));
  const shotsWrap = el('div', 'screens');
  shotsWrap.appendChild(el('div', 'skel shot-skel'));
  shotsSec.appendChild(shotsWrap);
  mainCol.appendChild(shotsSec);

  const achSec = el('section', 'd-section');
  achSec.appendChild(el('h3', '', 'RAWG achievements'));
  const achWrap = el('div', 'ach-grid');
  achSec.appendChild(achWrap);
  mainCol.appendChild(achSec);

  const addSec = el('section', 'd-section');
  addSec.appendChild(el('h3', '', 'DLC and add-ons'));
  const addWrap = el('div', 'tagwrap');
  addSec.appendChild(addWrap);
  mainCol.appendChild(addSec);

  const simSec = el('section', 'd-section detail-more');
  simSec.appendChild(UI.sectionHead('Similar games', '#/explore', 'Explore more →', 'Based on the first genre on RAWG.'));
  const simWrap = el('div', 'rail-scroller');
  for (let i = 0; i < 6; i++) simWrap.appendChild(el('div', 'skel card'));
  simSec.appendChild(simWrap);
  page.appendChild(simSec);

  function openLightbox(shots, index) {
    const wrap = el('div', 'lightbox');
    const img = el('img');
    img.alt = `Screenshot ${index + 1} of ${shots.length}`;
    const set = (i) => { index = (i + shots.length) % shots.length; img.src = shots[index].image; img.alt = `Screenshot ${index + 1} of ${shots.length}`; };
    set(index);
    wrap.appendChild(img);
    const bar = el('div', 'lightbox-bar');
    bar.appendChild(el('span', '', `${index + 1} / ${shots.length}`));
    const m = UI.openModal({ title: 'Screenshot', content: wrap, size: 'lg' });
    wrap.addEventListener('click', (e) => { if (e.target === wrap) m.close(); });
    if (shots.length > 1) {
      const nav = el('div', 'lightbox-nav');
      const p = el('button', 'btn glass small', '← Prev'); p.type = 'button';
      p.addEventListener('click', () => { set(index - 1); bar.firstChild.textContent = `${index + 1} / ${shots.length}`; });
      const n = el('button', 'btn glass small', 'Next →'); n.type = 'button';
      n.addEventListener('click', () => { set(index + 1); bar.firstChild.textContent = `${index + 1} / ${shots.length}`; });
      nav.append(p, n);
      wrap.appendChild(nav);
    }
  }

  async function loadSub() {
    const genreId = game.genres && game.genres[0] ? game.genres[0].id : '';
    const [shotsR, achR, addR, simR] = await Promise.allSettled([
      API.getScreenshots(game.id),
      API.getAchievements(game.id),
      API.getAdditions(game.id),
      genreId ? API.listGames({ genres: genreId, ordering: '-rating', page_size: 14 }) : Promise.resolve({ results: [] }),
    ]);
    if (!cur()) return;

    /* screenshots */
    const shots = shotsR.status === 'fulfilled' ? shotsR.value.filter((s) => s && U.safeHttp(s.image)) : [];
    if (!shots.length) shotsSec.remove();
    else {
      shotsWrap.replaceChildren();
      shots.slice(0, 8).forEach((s, i) => {
        const b = el('button', 'shot');
        b.type = 'button';
        b.setAttribute('aria-label', `Open screenshot ${i + 1}`);
        const im = el('img');
        im.loading = 'lazy'; im.alt = `${game.name} screenshot ${i + 1}`; im.src = s.image;
        im.addEventListener('error', () => b.remove());
        b.appendChild(im);
        b.addEventListener('click', () => openLightbox(shots, i));
        shotsWrap.appendChild(b);
      });
    }

    /* achievements */
    const achs = achR.status === 'fulfilled' ? achR.value : [];
    if (!achs.length) achSec.remove();
    else {
      achs.slice(0, 9).forEach((a) => {
        const row = el('div', 'ach');
        row.appendChild(UI.cover(a.image, '', 'ach-ico'));
        const info = el('div', 'a-info');
        info.append(el('div', 'a-name', a.name || 'Achievement'), el('div', 'a-desc', a.description || ''));
        row.appendChild(info);
        achWrap.appendChild(row);
      });
    }

    /* additions */
    const adds = addR.status === 'fulfilled' ? addR.value : [];
    if (!adds.length) addSec.remove();
    else {
      adds.forEach((a) => {
        const t = el('span', 'tag', a.name || 'Add-on');
        if (a.released) t.title = `Released ${U.fmtDate(a.released)}`;
        addWrap.appendChild(t);
      });
    }

    /* similar */
    let sims = simR.status === 'fulfilled' ? simR.value.results : [];
    sims = sims.filter((g) => g && String(g.id) !== String(game.id)).slice(0, 12);
    if (!sims.length) {
      if (simR.status === 'rejected') {
        simWrap.replaceChildren();
        simSec.querySelector('.section-head') && simSec.querySelector('.section-head').remove();
        simSec.appendChild(UI.error(API.friendly(simR.reason), () => { SGW.app.route(); }));
      } else {
        simSec.remove();
      }
    } else {
      simWrap.replaceChildren(...sims.map((g, i) => UI.card(g, { index: i })));
      if (sims.length <= 3) {
        simSec.querySelectorAll('.rail-arrow').forEach((a) => a.remove());
      }
    }
  }
  loadSub();
};
