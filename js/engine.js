'use strict';
/* Pure-ish logic: user context, insights, recommendations, session assistant, wrapped. */
SGW.engine = (() => {
  const U = SGW.util;
  const CFG = SGW.config;
  const store = () => SGW.store;
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

  function tally(items, field, limit = 8) {
    const map = new Map();
    (items || []).forEach((it) => {
      ((it && it[field]) || []).forEach((x) => {
        if (!x || !x.name) return;
        const k = String(x.id || x.name);
        const e = map.get(k) || { id: x.id, name: x.name, count: 0 };
        e.count++;
        map.set(k, e);
      });
    });
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
  }

  function tallyPlatforms(items, limit = 8) {
    const map = new Map();
    (items || []).forEach((it) => {
      ((it && it.parent_platforms) || []).forEach((p) => {
        const pl = p && (p.platform || p);
        if (!pl || !pl.name) return;
        const k = String(pl.id || pl.name);
        const e = map.get(k) || { id: pl.id, name: pl.name, count: 0 };
        e.count++;
        map.set(k, e);
      });
    });
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
  }

  /* ---------------- lightweight context used by achievements ---------------- */
  function context() {
    const d = store().data;
    const lib = d.library || [];
    const by = (s) => lib.filter((i) => i.status === s);
    const completed = by('completed');
    const completedGenres = new Set();
    completed.forEach((i) => (i.genres || []).forEach((g) => completedGenres.add(String(g.slug || g.name || '').toLowerCase())));
    const backlogCompleted = completed.filter((i) => (i.statusHistory || []).some((h) => h.status === 'want')).length;
    const recordedHours = Math.round(lib.reduce((s, i) => s + num(i.hoursPlayed), 0) * 10) / 10;
    return {
      total: lib.length,
      want: by('want').length,
      playing: by('playing').length,
      completed: completed.length,
      dropped: by('dropped').length,
      favorites: lib.filter((i) => i.favorite).length,
      ratedCount: lib.filter((i) => i.personalRating != null).length,
      recordedHours,
      completedGenres: completedGenres.size,
      backlogCompleted,
      collectionsWith3: (d.collections || []).filter((c) => c.games && c.games.length >= 3).length,
      journalCount: store().journal.length,
    };
  }

  /* ---------------- insights ---------------- */
  function insights() {
    const d = store().data;
    const lib = d.library || [];
    const by = (s) => lib.filter((i) => i.status === s);
    const want = by('want');
    const playing = by('playing');
    const completed = by('completed');
    const dropped = by('dropped');
    const total = lib.length;
    const completionPct = total ? Math.round((completed.length / total) * 100) : 0;
    const recordedHours = Math.round(lib.reduce((s, i) => s + num(i.hoursPlayed), 0) * 10) / 10;
    const trackedHoursGames = lib.filter((i) => num(i.hoursPlayed) > 0).length;
    const personalRatings = lib.filter((i) => i.personalRating != null).map((i) => i.personalRating);
    const avgPersonal = personalRatings.length ? Math.round((personalRatings.reduce((a, b) => a + b, 0) / personalRatings.length) * 10) / 10 : null;
    const rawgRatings = lib.filter((i) => i.rating != null).map((i) => i.rating);
    const avgRawg = rawgRatings.length ? Math.round((rawgRatings.reduce((a, b) => a + b, 0) / rawgRatings.length) * 100) / 100 : null;

    const genres = tally(lib, 'genres', 8);
    const platforms = tallyPlatforms(lib, 8);
    const developers = tally(lib, 'developers', 6);
    const ratingDist = Array.from({ length: 10 }, (_, i) => ({ score: i + 1, count: lib.filter((x) => x.personalRating === i + 1).length }));

    const months = [];
    const base = new Date();
    base.setDate(1);
    for (let i = 11; i >= 0; i--) {
      const m = new Date(base.getFullYear(), base.getMonth() - i, 1);
      months.push(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`);
    }
    const addedBy = Object.fromEntries(months.map((m) => [m, 0]));
    const doneBy = Object.fromEntries(months.map((m) => [m, 0]));
    lib.forEach((it) => {
      const am = String(it.addedAt || '').slice(0, 7);
      if (am in addedBy) addedBy[am]++;
      const cm = String(it.completedAt || '').slice(0, 7);
      if (cm in doneBy) doneBy[cm]++;
    });

    const ctx = context();
    const achievements = CFG.achievements.map((a) => ({
      id: a.id, name: a.name, desc: a.desc, icon: a.icon, target: a.target,
      current: Math.max(0, Math.min(a.target, Math.floor(num(a.progress(ctx))))),
      unlockedAt: d.achievements[a.id] || null,
    }));

    return {
      total, want: want.length, playing: playing.length, completed: completed.length, dropped: dropped.length,
      favorites: ctx.favorites, backlog: want.length, completionPct,
      recordedHours, trackedHoursGames, avgPersonal, avgRawg,
      genres, platforms, developers, ratingDist,
      activity: { months, added: months.map((m) => addedBy[m]), completed: months.map((m) => doneBy[m]) },
      achievements,
      statusDist: [
        { id: 'want', label: 'Want to Play', count: want.length },
        { id: 'playing', label: 'Playing', count: playing.length },
        { id: 'completed', label: 'Completed', count: completed.length },
        { id: 'dropped', label: 'Dropped', count: dropped.length },
      ],
    };
  }

  /* ---------------- recommendation engine ---------------- */
  let recCache = null;

  function prefProfile() {
    const d = store().data;
    const lib = d.library || [];
    const gW = new Map(), tW = new Map(), dW = new Map();
    const add = (map, list, w) => (list || []).forEach((x) => {
      if (!x) return;
      const k = String(x.id || x.name);
      if (!k || k === 'undefined') return;
      const e = map.get(k) || { id: x.id, name: x.name, slug: x.slug || '', weight: 0 };
      e.weight += w;
      map.set(k, e);
    });
    lib.forEach((it) => {
      let base = { want: 1, playing: 2, completed: 3, dropped: -0.5 }[it.status];
      if (base === undefined) base = 1;
      if (it.favorite) base += 1.5;
      if (it.personalRating != null) base += (it.personalRating - 5.5) / 3;
      if (base < 0.2) return;
      add(gW, it.genres, base);
      add(tW, it.tags, base * 0.35);
      add(dW, it.developers, base * 0.6);
    });
    (d.profile.favoriteGenres || []).forEach((g) => add(gW, [g], 3));

    const pW = new Map();
    (d.profile.preferredPlatforms || []).forEach((p) => {
      const k = String(p.id || p.name);
      if (k) pW.set(k, { id: p.id, name: p.name, slug: p.slug || '', weight: 1 });
    });
    lib.forEach((it) => (it.parent_platforms || []).forEach((p) => {
      const pl = p && (p.platform || p);
      if (!pl || !pl.id) return;
      const k = String(pl.id);
      const e = pW.get(k) || { id: pl.id, name: pl.name, slug: pl.slug || '', weight: 0 };
      e.weight = (e.weight || 0) + 0.15;
      pW.set(k, e);
    }));

    const top = (map, n) => [...map.values()].filter((x) => x.weight > 0).sort((a, b) => b.weight - a.weight).slice(0, n);
    return {
      genres: top(gW, 4), tags: top(tW, 6), devs: top(dW, 5), platforms: top(pW, 6),
      hasSignal: lib.length > 0 || (d.profile.favoriteGenres || []).length > 0,
    };
  }

  function invalidateRecs() { recCache = null; }

  async function recommendations(limit = 12) {
    const d = store().data;
    const libIds = new Set(d.library.map((i) => i.id));
    const dismissed = new Set((d.dismissed || []).map(String));
    const key = JSON.stringify([
      d.library.map((i) => [i.id, i.status, i.favorite, i.personalRating]),
      d.dismissed, d.profile.favoriteGenres, d.profile.preferredPlatforms, limit,
    ]);
    if (recCache && recCache.key === key && Date.now() - recCache.at < 5 * 60 * 1000) return recCache.items;

    const prefs = prefProfile();
    const year = new Date().getFullYear();
    const since = `${year - 8}-01-01`;
    const until = `${year}-12-31`;
    const queries = [];
    if (prefs.genres.length) {
      prefs.genres.slice(0, 2).forEach((g) => {
        queries.push({ genres: g.id, ordering: '-rating', dates: `${since},${until}`, metacritic: '70,100', page_size: 40 });
        queries.push({ genres: g.id, ordering: '-rating', dates: `${since},${until}`, page_size: 30 });
      });
    }
    if (prefs.tags.length) {
      queries.push({ tags: prefs.tags.slice(0, 2).map((t) => t.id).join(','), ordering: '-added', dates: `${since},${until}`, page_size: 40 });
    }
    if (!queries.length) {
      queries.push({ ordering: '-added', dates: `${year - 2}-01-01,${until}`, page_size: 40 });
      queries.push({ ordering: '-rating', metacritic: '82,100', page_size: 40 });
    }
    if (prefs.devs.length) queries.push({ developers: prefs.devs[0].id, ordering: '-rating', page_size: 20 });

    const settled = await Promise.allSettled(queries.map((q) => SGW.api.listGames(q)));
    const pool = new Map();
    settled.forEach((r) => {
      if (r.status === 'fulfilled') {
        r.value.results.forEach((g) => {
          if (g && g.id && g.background_image && !pool.has(String(g.id))) pool.set(String(g.id), g);
        });
      }
    });
    if (!pool.size) {
      const failed = settled.find((r) => r.status === 'rejected');
      if (failed) throw failed.reason;
    }

    const gW = new Map(prefs.genres.map((g) => [String(g.id), g.weight]));
    const tW = new Map(prefs.tags.map((t) => [String(t.id), t.weight]));
    const dW = new Map(prefs.devs.map((x) => [String(x.id), x.weight]));
    const pIds = new Set(prefs.platforms.map((p) => String(p.id)));
    const maxG = Math.max(1, ...gW.values());
    const maxT = Math.max(1, ...tW.values());
    const maxD = Math.max(1, ...dW.values());

    const scored = [];
    pool.forEach((g) => {
      const id = String(g.id);
      if (libIds.has(id) || dismissed.has(id)) return;
      if (g.rating != null && g.rating < 3.3 && !(g.metacritic >= 75)) return;
      const reasons = [];
      let score = 0;

      const matchedGenres = (g.genres || []).filter((x) => gW.has(String(x.id)));
      if (matchedGenres.length) {
        const w = matchedGenres.reduce((s, x) => s + gW.get(String(x.id)), 0) / maxG;
        score += Math.min(35, 18 + w * 17);
        reasons.push(`matches your taste in ${matchedGenres.slice(0, 2).map((x) => x.name).join(' and ')}`);
      }
      const matchedTags = (g.tags || []).filter((x) => tW.has(String(x.id)));
      if (matchedTags.length) {
        const w = matchedTags.reduce((s, x) => s + tW.get(String(x.id)), 0) / maxT;
        score += Math.min(22, 8 + w * 14);
        reasons.push(`shares tags you like (${matchedTags.slice(0, 2).map((x) => x.name).join(', ')})`);
      }
      const matchedDevs = (g.developers || []).filter((x) => dW.has(String(x.id)));
      if (matchedDevs.length) {
        score += Math.min(15, 8 + (matchedDevs.reduce((s, x) => s + dW.get(String(x.id)), 0) / maxD) * 7);
        reasons.push(`is from ${matchedDevs[0].name}, a developer in your library`);
      }
      const gPlats = (g.parent_platforms || []).map((p) => String((p.platform || p).id));
      if (prefs.platforms.length && gPlats.some((pid) => pIds.has(pid))) {
        score += 10;
        const pn = prefs.platforms.find((p) => gPlats.includes(String(p.id)));
        if (pn) reasons.push(`plays on ${pn.name}, one of your platforms`);
      }
      const quality = g.metacritic ? g.metacritic / 100 : (g.rating ? g.rating / 5 : 0.6);
      score += quality * 22;
      if (g.released && Number(String(g.released).slice(0, 4)) >= year - 2) score += 4;
      if (g.metacritic >= 85) reasons.push(`is highly rated (Metacritic ${g.metacritic})`);

      if (!reasons.length) {
        reasons.push(prefs.hasSignal ? 'is a popular, high-rated pick' : 'is trending — add a few games and these picks become personal');
      }
      scored.push({ game: g, score: Math.round(score * 10) / 10, reason: `Recommended because it ${reasons.slice(0, 2).join(' and ')}.` });
    });
    scored.sort((a, b) => b.score - a.score || (b.game.metacritic || 0) - (a.game.metacritic || 0));

    const picked = [];
    const genreUse = new Map();
    const devUse = new Map();
    for (const s of scored) {
      if (picked.length >= limit) break;
      const gk = s.game.genres && s.game.genres[0] ? String(s.game.genres[0].id) : 'none';
      const dk = s.game.developers && s.game.developers[0] ? String(s.game.developers[0].id) : 'none';
      if ((genreUse.get(gk) || 0) >= 2 || (devUse.get(dk) || 0) >= 2) continue;
      genreUse.set(gk, (genreUse.get(gk) || 0) + 1);
      devUse.set(dk, (devUse.get(dk) || 0) + 1);
      picked.push(s);
    }
    if (picked.length < limit) {
      for (const s of scored) {
        if (picked.length >= limit) break;
        if (!picked.includes(s)) picked.push(s);
      }
    }
    recCache = { at: Date.now(), key, items: picked };
    return picked;
  }

  /* ---------------- Play Session Assistant ---------------- */
  function sessionAssistant(opts = {}) {
    const { minutes = 0, mood = 'any', platformId = '', players = 'any', platformName = '' } = opts;
    const lib = store().data.library || [];
    const eligible = lib.filter((i) => i.status === 'want' || i.status === 'playing');
    const moodDef = CFG.moods.find((m) => m.id === mood) || null;
    const moodGenres = new Set((moodDef && moodDef.genres) || []);
    const moodTags = new Set((moodDef && moodDef.tags) || []);
    const out = [];

    eligible.forEach((it) => {
      const reasons = [];
      let score = it.status === 'playing' ? 8 : 0;

      if (platformId) {
        const has = [...(it.platforms || []), ...(it.parent_platforms || [])]
          .some((p) => String((p.platform || p).id) === String(platformId));
        if (!has) return;
        score += 6;
        reasons.push({ kind: 'rawg', text: `RAWG lists it on ${platformName || 'this platform'}` });
      }

      if (players !== 'any') {
        const slugs = (it.tags || []).map((t) => String(t.slug || t.name || '').toLowerCase());
        const hasSingle = slugs.some((s) => s === 'singleplayer' || s === 'single-player');
        const hasMulti = slugs.some((s) => ['multiplayer', 'co-op', 'online co-op', 'local co-op', 'pvp', 'massively multiplayer', 'mmo'].includes(s));
        const ok = players === 'single' ? hasSingle : hasMulti;
        if (!ok) return;
        score += 5;
        reasons.push({ kind: 'rawg', text: `RAWG tags: ${players === 'single' ? 'Singleplayer' : 'Multiplayer'}` });
      }

      if (moodDef && mood !== 'any') {
        const mg = (it.genres || []).filter((g) => moodGenres.has(String(g.slug || '').toLowerCase()));
        const mt = (it.tags || []).filter((t) => moodTags.has(String(t.slug || t.name || '').toLowerCase()));
        if (!mg.length && !mt.length) return;
        score += 10 + Math.min(10, (mg.length + mt.length) * 3);
        const detail = mg.length ? mg.slice(0, 2).map((x) => x.name).join(', ') : mt.slice(0, 2).map((x) => x.name).join(', ');
        reasons.push({ kind: 'match', text: `Matches your "${moodDef.label}" mood (${detail})` });
      }

      if (minutes > 0) {
        const wanted = minutes / 60;
        if (it.playtime) {
          const closeness = 1 - Math.min(1, Math.abs(it.playtime - wanted) / Math.max(wanted, 1));
          score += closeness * 8;
          reasons.push({ kind: 'rawg', text: `RAWG community average playtime: ~${it.playtime}h (not a finish-time estimate)` });
        } else {
          reasons.push({ kind: 'rawg', text: 'No RAWG playtime data for this game' });
        }
      }
      if (it.status === 'playing') reasons.push({ kind: 'user', text: 'Already in your Playing list' });
      out.push({ item: it, score: Math.round(score * 10) / 10, reasons });
    });

    out.sort((a, b) => b.score - a.score);
    return {
      items: out,
      totalEligible: eligible.length,
      note: 'Time is only a soft hint. RAWG has no completion-time data, so this tool never claims to know how long a game takes you to finish.',
    };
  }

  /* ---------------- Backlog Roulette ---------------- */
  function rouletteCandidates({ statuses = ['want', 'playing'], platformId = '', genreId = '', excludeIds = [] } = {}) {
    const allow = new Set(statuses);
    const excl = new Set(excludeIds.map(String));
    return (store().data.library || []).filter((it) => {
      if (!allow.has(it.status)) return false;
      if (excl.has(it.id)) return false;
      if (platformId && ![...(it.platforms || []), ...(it.parent_platforms || [])].some((p) => String((p.platform || p).id) === String(platformId))) return false;
      if (genreId && !(it.genres || []).some((g) => String(g.id) === String(genreId))) return false;
      return true;
    });
  }

  /* ---------------- Gaming Wrapped ---------------- */
  function wrappedYears() {
    const d = store().data;
    const years = new Set();
    const addIso = (v) => {
      if (!v) return;
      const y = Number(String(v).slice(0, 4));
      if (y >= 2000 && y <= 2100) years.add(y);
    };
    (d.library || []).forEach((i) => {
      addIso(i.addedAt);
      addIso(i.completedAt);
      addIso(i.lastPlayedAt);
      (i.statusHistory || []).forEach((h) => addIso(h.at));
    });
    store().journal.forEach((j) => addIso(j.sessionDate));
    Object.values(d.achievements || {}).forEach(addIso);
    return [...years].sort((a, b) => b - a);
  }

  function computeWrapped(year) {
    const d = store().data;
    const lib = d.library || [];
    const y = Number(year);
    const inYear = (v) => !!v && Number(String(v).slice(0, 4)) === y;
    const added = lib.filter((i) => inYear(i.addedAt));
    const completed = lib.filter((i) => inYear(i.completedAt));
    const completedBacklog = completed.filter((i) => (i.statusHistory || []).some((h) => h.status === 'want'));
    const hoursGames = lib.filter((i) => num(i.hoursPlayed) > 0 && inYear(i.lastPlayedAt || i.completedAt || i.addedAt));
    const hours = Math.round(hoursGames.reduce((s, i) => s + num(i.hoursPlayed), 0) * 10) / 10;
    const journalEntries = store().journal.filter((j) => inYear(j.sessionDate));

    const yearGames = [...new Map([...completed, ...added, ...hoursGames].map((i) => [i.id, i])).values()];
    const rated = yearGames.filter((i) => i.personalRating != null)
      .sort((a, b) => b.personalRating - a.personalRating || (U.scoreOf(b) || 0) - (U.scoreOf(a) || 0));
    const byRawg = yearGames.filter((i) => U.scoreOf(i) != null).sort((a, b) => U.scoreOf(b) - U.scoreOf(a));
    const topRated = rated[0] || byRawg[0] || null;
    const topRatedIsPersonal = !!(topRated && topRated.personalRating != null);

    const basis = completed.length ? completed : (added.length ? added : yearGames);
    const topGenre = tally(basis, 'genres', 1)[0] || null;
    const topDev = tally(basis, 'developers', 1)[0] || null;
    const topPlatform = tallyPlatforms(yearGames, 1)[0] || null;
    const wantAdded = added.filter((i) => (i.statusHistory || []).some((h) => h.status === 'want' && inYear(h.at))).length;
    const achievements = CFG.achievements
      .filter((a) => inYear(d.achievements[a.id]))
      .map((a) => ({ name: a.name, icon: a.icon, at: d.achievements[a.id] }));
    const firstEntry = journalEntries.slice().sort((a, b) => String(a.sessionDate).localeCompare(String(b.sessionDate)))[0] || null;
    const totalActivity = added.length + completed.length + hoursGames.length + journalEntries.length + achievements.length;

    return {
      year: y, added, completed, completedBacklog, hours, hoursGames, journalEntries,
      topRated, topRatedIsPersonal, topGenre, topDev, topPlatform, wantAdded,
      achievements, firstEntry, totalActivity,
    };
  }

  return {
    tally, tallyPlatforms, context, insights,
    prefProfile, recommendations, invalidateRecs,
    sessionAssistant, rouletteCandidates,
    wrappedYears, computeWrapped,
  };
})();
