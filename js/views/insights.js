'use strict';
/* Gaming Insights and Gaming Wrapped. All numbers come from the user's own data. */
SGW.views = SGW.views || {};

(function () {
  const U = SGW.util;
  const UI = SGW.ui;
  const S = SGW.store;
  const E = SGW.engine;
  const CFG = SGW.config;
  const { el } = U;

  /* ---------------- Chart.js loader (optional, with CSS fallback) ---------------- */
  let chartPromise = null;
  function loadChart() {
    if (window.Chart) return Promise.resolve(window.Chart);
    if (chartPromise) return chartPromise;
    chartPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js';
      s.async = true;
      s.onload = () => (window.Chart ? resolve(window.Chart) : reject(new Error('Chart library missing')));
      s.onerror = () => reject(new Error('Chart library could not load'));
      document.head.appendChild(s);
    });
    chartPromise.catch(() => { chartPromise = null; });
    return chartPromise;
  }
  function chartColors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      lime: cs.getPropertyValue('--lime').trim() || '#b9f73e',
      ink: cs.getPropertyValue('--ink').trim() || '#eef2f6',
      muted: cs.getPropertyValue('--muted').trim() || '#8b94a3',
      line: cs.getPropertyValue('--line').trim() || '#232a35',
    };
  }

  function barsEl(rows, opts = {}) {
    const wrap = el('div', 'vault-bars insight-bars');
    rows.forEach((r) => {
      const b = el('div', 'v-bar');
      const top = el('div', 'vb-top');
      top.append(el('span', '', r.label), el('b', '', opts.format ? opts.format(r.count, r) : String(r.count)));
      const bar = el('div', 'r-bar');
      const fill = el('i');
      fill.style.width = `${r.pct}%`;
      bar.appendChild(fill);
      b.append(top, bar);
      wrap.appendChild(b);
    });
    return wrap;
  }
  function barRows(list) {
    const max = Math.max(1, ...list.map((x) => x.count));
    return list.map((x) => ({ label: x.name, count: x.count, pct: Math.round((x.count / max) * 100) }));
  }

  /* ====================== Insights ====================== */
  SGW.views.insights = async function insights(root, route, my) {
    const cur = () => SGW.app.isCurrent(my);
    const data = S.data;
    const ins = E.insights();

    const page = el('div', 'page insights-page');
    const head = el('div', 'view-head');
    head.appendChild(el('p', 'overline', 'Insights'));
    head.appendChild(el('h1', '', 'Gaming Insights'));
    head.appendChild(el('p', 'hint', 'Charts built only from your library, your ratings and your hours. Nothing is estimated.'));
    const wrappedLink = el('a', 'btn glass', '✨ Open Gaming Wrapped');
    wrappedLink.href = '#/wrapped';
    head.appendChild(wrappedLink);
    page.appendChild(head);
    root.replaceChildren(page);

    const statGrid = el('div', 'vault-stats');
    page.appendChild(statGrid);

    if (!data.library.length) {
      statGrid.remove();
      page.appendChild(UI.empty({
        icon: '📊', title: 'No data to chart yet', text: 'Add games to My Library and set statuses, ratings or hours. The charts fill in as you go.',
        actionLabel: 'Explore games', href: '#/explore',
      }));
      // Achievements still visible (all locked) is not useful without data; keep page short.
      return;
    }

    const stat = (label, value, sub) => {
      const c = el('div', 'stat-card');
      c.append(el('div', 's-label', label), el('div', 's-value', String(value)), el('div', 's-sub', sub || ''));
      statGrid.appendChild(c);
    };
    stat('Games saved', ins.total, `${ins.favorites} favorite${ins.favorites === 1 ? '' : 's'}`);
    stat('Completed', ins.completed, `${ins.completionPct}% of your library`);
    stat('Want to play', ins.want, `${ins.playing} playing · ${ins.dropped} dropped`);
    stat('Hours recorded', ins.recordedHours, ins.trackedHoursGames ? `Your own logs for ${ins.trackedHoursGames} game${ins.trackedHoursGames === 1 ? '' : 's'}` : 'No hours logged yet');
    stat('Avg personal rating', ins.avgPersonal != null ? `${ins.avgPersonal}/10` : '—', ins.avgPersonal != null ? 'From your ratings only' : 'Rate games to see this');
    stat('Avg RAWG score', ins.avgRawg != null ? `${ins.avgRawg}/5` : '—', 'Community rating, scaled on RAWG');

    const note = el('p', 'note', 'Hours recorded are only the numbers you typed in. RAWG does not provide play-time tracking, and this app never invents completion times.');
    page.appendChild(note);

    /* charts area */
    const charts = el('div', 'insight-grid');
    page.appendChild(charts);

    /* status doughnut card */
    const statusCard = el('section', 'chart-card');
    statusCard.appendChild(el('h3', '', 'Library by status'));
    const statusBox = el('div', 'chart-box');
    const statusData = ins.statusDist;
    const totalStatus = statusData.reduce((s, x) => s + x.count, 0);
    const statusColors = { want: '#6fb1ff', playing: '#b9f73e', completed: '#8bd450', dropped: '#d07a45' };
    const statusLegend = el('div', 'chart-legend');
    statusData.forEach((x) => {
      const row = el('div', 'legend-row');
      const dot = el('span', 'legend-dot');
      dot.style.background = statusColors[x.id];
      row.append(dot, el('span', '', x.label), el('b', '', `${x.count} (${totalStatus ? Math.round((x.count / totalStatus) * 100) : 0}%)`));
      statusLegend.appendChild(row);
    });
    const statusCanvas = el('canvas');
    statusCanvas.width = 200; statusCanvas.height = 200;
    statusCanvas.setAttribute('aria-label', `Status breakdown: ${statusData.map((x) => `${x.label} ${x.count}`).join(', ')}`);
    statusCanvas.setAttribute('role', 'img');
    statusBox.append(statusCanvas, statusLegend);
    statusCard.appendChild(statusBox);
    charts.appendChild(statusCard);

    /* activity card */
    const actCard = el('section', 'chart-card');
    actCard.appendChild(el('h3', '', 'Last 12 months'));
    const actBox = el('div', 'chart-box chart-box-line');
    const actCanvas = el('canvas');
    actCanvas.setAttribute('role', 'img');
    const actLabels = ins.activity.months.map((m) => U.monthName(m, true));
    const actAdded = ins.activity.added;
    const actDone = ins.activity.completed;
    actCanvas.setAttribute('aria-label', `Games added per month: ${actLabels.map((l, i) => `${l} ${actAdded[i]}`).join(', ')}. Completed per month: ${actLabels.map((l, i) => `${l} ${actDone[i]}`).join(', ')}.`);
    actBox.appendChild(actCanvas);
    const actLegend = el('p', 'note', 'Games you added to the library and games you marked Completed, by month.');
    actCard.append(actBox, actLegend);
    charts.appendChild(actCard);

    /* top genres / platforms / developers */
    function listCard(title, list, hint) {
      const card = el('section', 'chart-card');
      card.appendChild(el('h3', '', title));
      if (hint) card.appendChild(el('p', 'note', hint));
      if (!list.length) card.appendChild(el('p', 'note', 'No data yet.'));
      else card.appendChild(barsEl(barRows(list)));
      return card;
    }
    charts.appendChild(listCard('Top genres in your library', ins.genres, 'Games counted once per genre.'));
    charts.appendChild(listCard('Top platforms in your library', ins.platforms, 'Based on each game\u2019s parent platforms on RAWG.'));
    charts.appendChild(listCard('Top developers in your library', ins.developers));

    /* personal rating distribution */
    const rateCard = el('section', 'chart-card');
    rateCard.appendChild(el('h3', '', 'Your personal ratings'));
    const rated = data.library.filter((i) => i.personalRating != null).length;
    rateCard.appendChild(el('p', 'note', rated ? `${rated} game${rated === 1 ? '' : 's'} rated by you, from 1 to 10.` : 'You have not rated any games yet. Open a game and set "Personal rating".'));
    const rateCanvas = el('canvas');
    rateCanvas.width = 400; rateCanvas.height = 180;
    rateCanvas.setAttribute('role', 'img');
    rateCanvas.setAttribute('aria-label', `Personal rating distribution: ${ins.ratingDist.map((r) => `${r.score}: ${r.count}`).join(', ')}`);
    const rateFallback = barsEl(ins.ratingDist.map((r) => ({ label: `${r.score} / 10`, count: r.count, pct: Math.round((r.count / Math.max(1, ...ins.ratingDist.map((x) => x.count))) * 100) })));
    rateFallback.hidden = true;
    rateCard.append(rateCanvas, rateFallback);
    charts.appendChild(rateCard);

    /* achievements */
    const achSec = el('section', 'insight-ach');
    achSec.appendChild(UI.sectionHead('Achievements', '', '', 'Personal milestones, unlocked from your own activity.'));
    const achGrid = el('div', 'ach-grid');
    ins.achievements.forEach((a) => {
      const row = el('div', `ach${a.unlockedAt ? ' unlocked' : ''}`);
      row.appendChild(el('span', 'ach-emoji', a.icon));
      const info = el('div', 'a-info');
      info.appendChild(el('div', 'a-name', `${a.name}${a.unlockedAt ? ' ✓' : ''}`));
      info.appendChild(el('div', 'a-desc', a.desc));
      const bar = el('div', 'r-bar');
      const fill = el('i');
      fill.style.width = `${Math.min(100, Math.round((a.current / a.target) * 100))}%`;
      bar.appendChild(fill);
      info.appendChild(bar);
      info.appendChild(el('div', 'a-desc', a.unlockedAt ? `Unlocked ${U.fmtDate(a.unlockedAt)} · ${a.current}/${a.target}` : `${a.current}/${a.target}`));
      row.appendChild(info);
      achGrid.appendChild(row);
    });
    achSec.appendChild(achGrid);
    page.appendChild(achSec);

    /* try Chart.js */
    let Chart;
    try { Chart = await loadChart(); } catch { Chart = null; }
    if (!cur()) return;
    if (!Chart) {
      /* CSS fallback for status + activity */
      statusCanvas.remove();
      const fb = barsEl(statusData.map((x) => ({ label: x.label, count: x.count, pct: totalStatus ? Math.round((x.count / totalStatus) * 100) : 0 })));
      statusBox.prepend(fb);
      statusLegend.remove();
      actCanvas.remove();
      const maxAct = Math.max(1, ...actAdded, ...actDone);
      const actFallback = el('div', 'activity-bars');
      actLabels.forEach((label, i) => {
        const col = el('div', 'act-col');
        const pair = el('div', 'act-pair');
        const a = el('i', 'act-added'); a.style.height = `${Math.round((actAdded[i] / maxAct) * 100)}%`; a.title = `${actAdded[i]} added`;
        const c = el('i', 'act-done'); c.style.height = `${Math.round((actDone[i] / maxAct) * 100)}%`; c.title = `${actDone[i]} completed`;
        pair.append(a, c);
        col.append(pair, el('span', '', label));
        actFallback.appendChild(col);
      });
      actBox.replaceChildren(actFallback);
      const key = el('p', 'note', 'Blue = added to library. Green = completed.');
      actCard.insertBefore(key, actLegend);
    } else {
      const col = chartColors();
      try {
        new Chart(statusCanvas, {
          type: 'doughnut',
          data: {
            labels: statusData.map((x) => x.label),
            datasets: [{ data: statusData.map((x) => x.count), backgroundColor: statusData.map((x) => statusColors[x.id]), borderColor: col.line, borderWidth: 2 }],
          },
          options: { cutout: '62%', plugins: { legend: { display: false } }, maintainAspectRatio: false },
        });
        new Chart(actCanvas, {
          type: 'line',
          data: {
            labels: actLabels,
            datasets: [
              { label: 'Added', data: actAdded, borderColor: '#6fb1ff', backgroundColor: 'rgba(111,177,255,.16)', fill: true, tension: .35, pointRadius: 3 },
              { label: 'Completed', data: actDone, borderColor: col.lime, backgroundColor: 'rgba(185,247,62,.12)', fill: true, tension: .35, pointRadius: 3 },
            ],
          },
          options: {
            maintainAspectRatio: false,
            scales: {
              x: { ticks: { color: col.muted }, grid: { color: col.line } },
              y: { beginAtZero: true, ticks: { color: col.muted, precision: 0 }, grid: { color: col.line } },
            },
            plugins: { legend: { labels: { color: col.ink, boxWidth: 12 } } },
          },
        });
        new Chart(rateCanvas, {
          type: 'bar',
          data: {
            labels: ins.ratingDist.map((r) => String(r.score)),
            datasets: [{ label: 'Games', data: ins.ratingDist.map((r) => r.count), backgroundColor: col.lime, borderRadius: 6 }],
          },
          options: {
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: col.muted }, grid: { display: false }, title: { display: true, text: 'Your rating (1–10)', color: col.muted } },
              y: { beginAtZero: true, ticks: { color: col.muted, precision: 0 }, grid: { color: col.line } },
            },
          },
        });
      } catch (e) {
        console.error(e);
      }
    }
  };

  /* ====================== Wrapped ====================== */
  SGW.views.wrapped = async function wrapped(root, route, my) {
    const cur = () => SGW.app.isCurrent(my);
    const years = E.wrappedYears();
    const page = el('div', 'page wrapped-page');
    const crumb = el('a', 'crumb', '← Gaming Insights');
    crumb.href = '#/insights';
    page.appendChild(crumb);
    const head = el('div', 'view-head');
    head.appendChild(el('p', 'overline', 'Gaming Wrapped'));
    head.appendChild(el('h1', '', 'Your year in games'));
    head.appendChild(el('p', 'hint', 'A short recap made only from what you recorded. No made-up numbers.'));
    page.appendChild(head);
    root.replaceChildren(page);

    if (!years.length) {
      page.appendChild(UI.empty({
        icon: '✨', title: 'No Wrapped yet', text: 'Add games, set statuses and write journal entries. Your Wrapped is built from your own data.',
        actionLabel: 'Open My Library', href: '#/library',
      }));
      return;
    }
    const wanted = parseInt(route.query.year || '', 10);
    let year = years.includes(wanted) ? wanted : years[0];

    const pickRow = el('div', 'wrapped-years');
    pickRow.appendChild(el('span', 'filter-label', 'Year'));
    const sel = UI.select(years.map((y) => ({ value: String(y), label: String(y) })), String(year));
    sel.addEventListener('change', () => { year = Number(sel.value); renderDeck(); });
    pickRow.appendChild(sel);
    page.appendChild(pickRow);

    const deckWrap = el('div', 'wrapped-deck-wrap');
    page.appendChild(deckWrap);

    function renderDeck() {
      deckWrap.replaceChildren();
      const w = E.computeWrapped(year);
      if (!w.totalActivity) {
        deckWrap.appendChild(UI.empty({ icon: '🗓️', title: `No recorded activity in ${year}`, text: 'Pick another year, or add games and journal entries for this year.', actionLabel: 'Back to Insights', href: '#/insights' }));
        return;
      }
      const slides = [];
      slides.push({
        kicker: `${year} Wrapped`, big: 'Your year in games', text: `${CFG.brand.name} · ${CFG.brand.tagline}`,
        body: w.added.length ? `You added ${w.added.length} game${w.added.length === 1 ? '' : 's'} this year.` : '',
      });
      if (w.added.length) {
        slides.push({
          kicker: 'Added to the library', big: String(w.added.length), text: `game${w.added.length === 1 ? '' : 's'} added in ${year}`,
          body: `Including ${w.added.slice(0, 3).map((g) => g.name).join(', ')}${w.added.length > 3 ? ' and more' : ''}.`,
          covers: w.added.slice(0, 4),
        });
      }
      if (w.completed.length) {
        slides.push({
          kicker: 'Completed', big: String(w.completed.length), text: `game${w.completed.length === 1 ? '' : 's'} finished in ${year}`,
          body: w.completedBacklog.length ? `${w.completedBacklog.length} of them came from your backlog.` : '',
          covers: w.completed.slice(0, 4),
        });
      }
      if (w.hours > 0) {
        slides.push({
          kicker: 'Hours you recorded', big: `${w.hours}`, text: `hour${w.hours === 1 ? '' : 's'} logged across ${w.hoursGames.length} game${w.hoursGames.length === 1 ? '' : 's'}`,
          body: 'These are your own logged hours, not estimates.',
        });
      }
      if (w.topRated) {
        slides.push({
          kicker: w.topRatedIsPersonal ? 'Your top-rated game' : 'Highest RAWG score you played',
          big: w.topRated.name,
          text: w.topRatedIsPersonal ? `You rated it ${w.topRated.personalRating}/10` : `${U.scoreOf(w.topRated)}/100 from RAWG`,
          body: `${U.yearOf(w.topRated)}${w.topRated.genres && w.topRated.genres[0] ? ` · ${w.topRated.genres[0].name}` : ''}`,
          game: w.topRated,
          small: true,
        });
      }
      if (w.topGenre) {
        slides.push({ kicker: 'Favourite genre', big: w.topGenre.name, text: `${w.topGenre.count} game${w.topGenre.count === 1 ? '' : 's'}${w.completed.length ? ' you completed' : ' in your year'}` });
      }
      if (w.topPlatform || w.topDev) {
        slides.push({
          kicker: 'Where and who', big: w.topPlatform ? w.topPlatform.name : w.topDev.name,
          text: [w.topPlatform ? `${w.topPlatform.count} games on this platform` : '', w.topDev ? `Top developer: ${w.topDev.name} (${w.topDev.count})` : ''].filter(Boolean).join(' · '),
        });
      }
      if (w.journalEntries.length) {
        slides.push({
          kicker: 'Journal', big: String(w.journalEntries.length), text: `entr${w.journalEntries.length === 1 ? 'y' : 'ies'} written in ${year}`,
          body: w.firstEntry ? `First entry: “${w.firstEntry.title}” on ${U.fmtDate(w.firstEntry.sessionDate)}.` : '',
        });
      }
      if (w.achievements.length) {
        const list = w.achievements.map((a) => `${a.icon} ${a.name}`);
        slides.push({ kicker: 'Achievements unlocked', big: String(w.achievements.length), text: 'personal milestones reached', body: list.join('  •  ') });
      }
      slides.push({
        kicker: `${year} Wrapped`, big: 'See you next year', text: 'Keep tracking to make next year\u2019s recap richer.',
        body: w.wantAdded ? `${w.wantAdded} game${w.wantAdded === 1 ? '' : 's'} joined your Want to Play list this year.` : '',
      });

      let idx = 0;
      const deck = el('section', 'wrapped-deck');
      deck.setAttribute('aria-roledescription', 'carousel');
      deck.setAttribute('aria-label', `${year} Wrapped slides`);
      const slideEl = el('div', 'wrapped-slide');
      slideEl.setAttribute('aria-live', 'polite');
      const nav = el('div', 'wrapped-nav');
      const prev = el('button', 'btn glass small', '← Back'); prev.type = 'button';
      const next = el('button', 'btn primary small', 'Next →'); next.type = 'button';
      const counter = el('span', 'wrapped-counter');
      const dots = el('div', 'wrapped-dots');
      const closeRow = el('div', 'wrapped-close');
      const done = el('a', 'btn glass small', 'Open Insights'); done.href = '#/insights';
      closeRow.appendChild(done);

      function paint() {
        const s = slides[idx];
        slideEl.replaceChildren();
        slideEl.classList.toggle('big-title', !!s.small);
        slideEl.appendChild(el('p', 'overline', s.kicker));
        slideEl.appendChild(el('div', `wrapped-big${s.small ? ' is-name' : ''}`, s.big));
        if (s.text) slideEl.appendChild(el('p', 'wrapped-text', s.text));
        if (s.body) slideEl.appendChild(el('p', 'wrapped-body', s.body));
        if (s.covers && s.covers.length) {
          const row = el('div', 'wrapped-covers');
          s.covers.forEach((g) => { const c = UI.cover(g.background_image, '', 'wrapped-cover'); c.title = g.name; row.appendChild(c); });
          slideEl.appendChild(row);
        }
        if (s.game) {
          const a = el('a', 'btn primary small', 'Open game page');
          a.href = `#/game/${s.game.id}`;
          slideEl.appendChild(a);
        }
        counter.textContent = `${idx + 1} / ${slides.length}`;
        prev.disabled = idx === 0;
        next.textContent = idx === slides.length - 1 ? 'Start over' : 'Next →';
        Array.from(dots.children).forEach((d, i) => d.classList.toggle('active', i === idx));
        slideEl.classList.remove('slide-in');
        void slideEl.offsetWidth;
        slideEl.classList.add('slide-in');
      }
      slides.forEach((_, i) => {
        const d = el('button'); d.type = 'button';
        d.setAttribute('aria-label', `Go to slide ${i + 1}`);
        d.addEventListener('click', () => { idx = i; paint(); });
        dots.appendChild(d);
      });
      prev.addEventListener('click', () => { if (idx > 0) { idx--; paint(); } });
      next.addEventListener('click', () => { idx = idx === slides.length - 1 ? 0 : idx + 1; paint(); });
      nav.append(prev, counter, next);
      deck.append(slideEl, dots, nav, closeRow);
      deckWrap.appendChild(deck);
      paint();
    }
    renderDeck();
    if (!cur()) return;
  };
})();
