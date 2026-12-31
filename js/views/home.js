'use strict';
/* Home view: cinematic hero, quick picks, recommendations and discovery rails. */
SGW.views = SGW.views || {};
SGW.views.home = async function home(root, route, my) {
  const U = SGW.util;
  const UI = SGW.ui;
  const API = SGW.api;
  const S = SGW.store;
  const E = SGW.engine;
  const CFG = SGW.config;
  const { el } = U;
  const cur = () => SGW.app.isCurrent(my);

  const page = el('div', 'page home-page');
  root.replaceChildren(page);

  /* ---------------- hero ---------------- */
  const hero = el('section', 'hero');
  hero.setAttribute('aria-label', 'Featured games');
  hero.appendChild(el('div', 'skel hero'));
  page.appendChild(hero);

  let heroTimer = null;
  function stopHero() { if (heroTimer) { clearInterval(heroTimer); heroTimer = null; } }

  async function loadHero() {
    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth() - 9, 1);
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    let list = [];
    try {
      const res = await API.listGames({ ordering: '-added', dates: `${iso(since)},${iso(now)}`, page_size: 16 });
      list = res.results;
    } catch (e) {
      if (!cur()) return;
      hero.replaceChildren(UI.error(API.friendly(e), loadHero));
      return;
    }
    if (!cur()) return;
    const picks = [];
    const seen = new Set();
    list.forEach((g) => {
      if (picks.length >= 5) return;
      if (!g.name || !U.safeImg(g.background_image) || seen.has(String(g.id))) return;
      seen.add(String(g.id));
      picks.push(g);
    });
    if (!picks.length) { hero.remove(); return; }

    hero.replaceChildren();
    const slides = [];
    const dots = el('div', 'hero-dots');
    let active = 0;

    function show(i) {
      active = (i + slides.length) % slides.length;
      slides.forEach((s, j) => s.classList.toggle('show', j === active));
      Array.from(dots.children).forEach((d, j) => {
        d.classList.toggle('active', j === active);
        d.setAttribute('aria-current', j === active ? 'true' : 'false');
      });
      SGW.app.setBackdrop(picks[active].background_image);
    }
    function play() {
      stopHero();
      if (document.documentElement.dataset.anim === 'off') return;
      heroTimer = setInterval(() => {
        if (!cur()) { stopHero(); return; }
        show(active + 1);
      }, 6500);
    }

    picks.forEach((g, i) => {
      const slide = el('div', `hero-slide${i === 0 ? ' show' : ''}`);
      slide.style.backgroundImage = `url("${U.safeImg(g.background_image)}")`;
      const copy = el('div', 'hero-copy');
      const genre = (g.genres && g.genres[0] && g.genres[0].name) || 'Featured';
      copy.appendChild(el('p', 'overline', `${genre} · ${g.tba ? 'TBA' : U.yearOf(g)}`));
      copy.appendChild(el('h1', '', g.name));
      const meta = el('div', 'hero-meta');
      const badge = UI.scoreBadge(g);
      if (badge) meta.appendChild(badge);
      const bits = [];
      if (g.metacritic) bits.push(`Metacritic ${g.metacritic}`);
      if (g.rating) bits.push(`RAWG ${g.rating}/5${g.ratings_count ? ` from ${g.ratings_count.toLocaleString('en-US')} ratings` : ''}`);
      if (g.added) bits.push(`${g.added.toLocaleString('en-US')} RAWG members added it`);
      if (bits.length) meta.appendChild(el('span', 'hero-fact', bits.join(' · ')));
      copy.appendChild(meta);
      const platNames = (g.parent_platforms || []).map((p) => (p.platform || p).name).filter(Boolean).slice(0, 4);
      if (platNames.length) copy.appendChild(el('p', '', `Available on ${platNames.join(', ')}.`));

      const actions = el('div', 'hero-actions');
      const view = el('a', 'btn primary', 'View details');
      view.href = `#/game/${g.id}`;
      actions.appendChild(view);

      const saved = S.getItem(g.id);
      const want = el('button', `btn glass${saved ? ' saved' : ''}`, saved ? `✓ ${CFG.statusById[saved.status].label}` : '+ Want to Play');
      want.type = 'button';
      want.addEventListener('click', () => {
        const item = S.getItem(g.id);
        if (item) {
          location.hash = '#/library';
          return;
        }
        const res = S.setStatus(g, 'want');
        if (res.item) {
          want.classList.add('saved');
          want.textContent = '✓ Want to Play';
          UI.toast(`${g.name} added to My Library`, 'ok');
        }
      });
      actions.appendChild(want);
      copy.appendChild(actions);
      slide.appendChild(copy);
      hero.appendChild(slide);
      slides.push(slide);

      const dot = el('button');
      dot.type = 'button';
      dot.setAttribute('aria-label', `Show featured game ${i + 1}: ${g.name}`);
      dot.addEventListener('click', () => { show(i); play(); });
      dots.appendChild(dot);
    });

    if (slides.length > 1) {
      const prev = el('button', 'hero-arrow prev', '←');
      prev.type = 'button';
      prev.setAttribute('aria-label', 'Previous featured game');
      prev.addEventListener('click', () => { show(active - 1); play(); });
      const next = el('button', 'hero-arrow next', '→');
      next.type = 'button';
      next.setAttribute('aria-label', 'Next featured game');
      next.addEventListener('click', () => { show(active + 1); play(); });
      hero.append(prev, next, dots);
      hero.addEventListener('mouseenter', stopHero);
      hero.addEventListener('mouseleave', play);
      hero.addEventListener('focusin', stopHero);
      hero.addEventListener('focusout', play);
      play();
    }
    SGW.app.setBackdrop(picks[0].background_image);
  }

  /* ---------------- quick picks ---------------- */
  const quick = el('section', 'home-section');
  quick.appendChild(UI.sectionHead('Quick picks', '#/explore', 'Open Explore →', 'Shortcuts into RAWG with one click.'));
  const quickies = el('div', 'quickies');
  CFG.quickies.forEach((k) => {
    const a = el('a', 'quickie');
    a.href = `#/explore?preset=${encodeURIComponent(k.key)}`;
    a.appendChild(el('span', 'q-emoji', k.emoji));
    a.appendChild(el('h3', '', k.title));
    a.appendChild(el('p', '', k.sub));
    quickies.appendChild(a);
  });
  quick.appendChild(quickies);
  page.appendChild(quick);

  /* ---------------- data-driven sections ---------------- */
  function makeSection(title, hint, href, linkText) {
    const sec = el('section', 'home-section');
    sec.appendChild(UI.sectionHead(title, href || '', linkText || '', hint || ''));
    const body = el('div', 'home-body');
    sec.appendChild(body);
    page.appendChild(sec);
    return { sec, body };
  }
  function railSkeleton(body) {
    const r = el('div', 'rail-scroller');
    for (let i = 0; i < 8; i++) r.appendChild(el('div', 'skel card'));
    body.replaceChildren(r);
  }
  function fillRail(body, items, opts) {
    if (!items.length) { body.remove(); return false; }
    body.replaceChildren(UI.railEl(items, opts || {}));
    return true;
  }

  /* Continue playing (from local library only) */
  const playing = S.data.library.filter((it) => it.status === 'playing');
  let cont = null;
  if (playing.length) {
    cont = makeSection('Continue playing', 'Games you marked as Playing', '#/library', 'Open My Library →');
    cont.body.appendChild(UI.railEl(playing, {
      sub: '',
      extra: null,
    }));
    // Add progress bars under the cards via a custom wrapper.
    cont.body.replaceChildren();
    const scroller = el('div', 'rail-scroller');
    playing.forEach((it) => {
      const extra = el('div', 'mini-progress');
      const bar = el('span', 'r-bar');
      const fill = el('i');
      fill.style.width = `${U.clamp(it.progress || 0, 0, 100)}%`;
      bar.appendChild(fill);
      extra.appendChild(bar);
      extra.appendChild(el('span', 'mini-progress-text', `${it.progress || 0}%${it.hoursPlayed ? ` · ${it.hoursPlayed}h recorded` : ''}`));
      scroller.appendChild(UI.card(it, { sub: `${it.progress || 0}% complete`, extra }));
    });
    cont.body.appendChild(scroller);
  }

  /* Recommended for you */
  const rec = makeSection('Recommended for you', 'Built from your library and profile favourites. No AI, just your data.', '#/explore', 'Explore more →');
  railSkeleton(rec.body);
  async function loadRecs() {
    let items;
    try {
      items = await E.recommendations(12);
    } catch (e) {
      if (!cur()) return;
      rec.body.replaceChildren(UI.error(API.friendly(e), loadRecs));
      return;
    }
    if (!cur()) return;
    const list = items.map((x) => ({ game: x.game, reason: x.reason, dismissId: x.game.id }));
    const ok = fillRail(rec.body, list, {
      onDismissItem: (it) => {
        S.dismissRec(it.game.id);
        E.invalidateRecs();
        loadRecs();
        UI.toast('Recommendation dismissed. It will not be shown again.');
      },
    });
    if (!ok) rec.body.replaceChildren(UI.empty({ icon: '🎯', title: 'No recommendations yet', text: 'Add games to your library so picks can match your taste.', actionLabel: 'Explore games', href: '#/explore' }));
  }

  /* Recently added to library */
  const lib = S.data.library;
  let recentLib = null;
  if (lib.length) {
    recentLib = makeSection('Recently added to your library', '', '#/library', 'Open My Library →');
    fillRail(recentLib.body, lib.slice(0, 14));
  }

  /* Trending now */
  const now = new Date();
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const year = now.getFullYear();
  const trend = makeSection('Trending on RAWG', 'Most added by RAWG members in the last 18 months', '#/explore?sort=-added', 'See all →');
  railSkeleton(trend.body);
  async function loadSimple(section, params, body, emptyText) {
    let res;
    try {
      res = await API.listGames(params);
    } catch (e) {
      if (!cur()) return;
      body.replaceChildren(UI.error(API.friendly(e), () => { railSkeleton(body); loadSimple(section, params, body, emptyText); }));
      return;
    }
    if (!cur()) return;
    const ok = fillRail(body, res.results);
    if (!ok) body.replaceChildren(UI.empty({ icon: '🕹️', title: 'Nothing to show', text: emptyText || 'RAWG returned no games for this shelf.' }));
  }

  const topRated = makeSection('Top rated', 'Metacritic 80 and above', '#/explore?sort=-rating&meta=80,100', 'See all →');
  railSkeleton(topRated.body);

  const popular = makeSection('Popular all time', 'Most added games on RAWG', '#/explore', 'See all →');
  railSkeleton(popular.body);

  const newYear = makeSection('New this year', `Released in ${year} and later, newest first`, `#/explore?sort=-released&year=${year}s`, 'See all →');
  railSkeleton(newYear.body);

  const upcoming = makeSection('Upcoming releases', 'Scheduled for the next 12 months', '#/radar', 'Open Release Radar →');
  railSkeleton(upcoming.body);

  /* Recently viewed */
  let viewedSec = null;
  if (S.data.viewed.length) {
    viewedSec = makeSection('Recently viewed', '', '#/explore', 'Explore more →');
    fillRail(viewedSec.body, S.data.viewed.slice(0, 12));
  }

  /* Genres and platforms tiles */
  const tax = el('section', 'home-section');
  tax.appendChild(UI.sectionHead('Browse by genre', '#/explore', 'Open Explore →', 'Tiles use art from RAWG games in each genre.'));
  const genreTiles = el('div', 'genre-strip');
  tax.appendChild(genreTiles);
  const platHead = UI.sectionHead('Browse by platform', '#/explore', 'Open Explore →', '');
  tax.appendChild(platHead);
  const platTiles = el('div', 'genre-strip');
  tax.appendChild(platTiles);
  page.appendChild(tax);

  function tile(label, sub, img, href) {
    const a = el('a', 'tile');
    a.href = href;
    const url = U.safeImg(img);
    if (url) {
      const im = el('img');
      im.loading = 'lazy';
      im.alt = '';
      im.src = url;
      im.addEventListener('error', () => im.remove());
      a.appendChild(im);
    }
    const lab = el('span', 'tile-label');
    lab.append(el('b', '', label), el('span', '', sub || ''));
    a.appendChild(lab);
    return a;
  }

  async function loadGenres() {
    try {
      const gens = await API.getGenres();
      if (!cur()) return;
      const withGames = gens.filter((g) => g.games_count > 0).slice(0, 12);
      genreTiles.replaceChildren(...withGames.map((g) => tile(g.name, `${g.games_count.toLocaleString('en-US')} games`, g.image_background, `#/explore?genre=${g.id}`)));
    } catch (e) {
      if (!cur()) return;
      genreTiles.replaceChildren(el('p', 'end-note', API.friendly(e)));
    }
  }
  async function loadPlatforms() {
    try {
      const plats = await API.getPlatforms();
      if (!cur()) return;
      const top = plats.filter((p) => p.games_count > 0).sort((a, b) => (b.games_count || 0) - (a.games_count || 0)).slice(0, 8);
      platTiles.replaceChildren(...top.map((p) => tile(p.name, `${p.games_count.toLocaleString('en-US')} games`, p.image_background, `#/explore?platform=${p.id}`)));
    } catch (e) {
      if (!cur()) return;
      platTiles.replaceChildren(el('p', 'end-note', API.friendly(e)));
    }
  }

  /* ---------------- kick off loads ---------------- */
  loadHero();
  loadRecs();
  loadSimple(trend, { ordering: '-added', dates: `${year - 1}-${String(now.getMonth() + 1).padStart(2, '0')}-01,${iso(now)}`, page_size: 16 }, trend.body, 'No trending games found.');
  loadSimple(topRated, { ordering: '-rating', metacritic: '80,100', page_size: 16 }, topRated.body, 'No top-rated games found.');
  loadSimple(popular, { ordering: '-added', page_size: 16 }, popular.body, 'No popular games found.');
  loadSimple(newYear, { ordering: '-released', dates: `${year}-01-01,${year}-12-31`, page_size: 16 }, newYear.body, 'No games released this year yet.');
  const nextYear = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
  const inYear = new Date(now.getFullYear() + 2, 0, 1);
  loadSimple(upcoming, { dates: `${iso(now)},${iso(nextYear)}`, ordering: '-added', page_size: 16 }, upcoming.body, 'No upcoming releases found. Check Release Radar for more.');
  loadGenres();
  loadPlatforms();

  /* clear backdrop when leaving home */
  const bodyObserver = new MutationObserver(() => {
    if (!document.body.contains(page)) {
      stopHero();
      bodyObserver.disconnect();
    }
  });
  bodyObserver.observe(root, { childList: true });
};
