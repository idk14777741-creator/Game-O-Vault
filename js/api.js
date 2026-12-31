'use strict';
/* Central RAWG API service: caching, de-duplication, cancel, retry and errors. */
SGW.api = (() => {
  const cfg = SGW.config.api;
  const cache = new Map();
  const inflight = new Map();
  const MAX_CACHE = 160;
  const TTL = { list: 5 * 60 * 1000, detail: 30 * 60 * 1000, taxonomy: 24 * 60 * 60 * 1000 };

  function apiKey() {
    let override = '';
    try { override = (localStorage.getItem(cfg.keyStorage) || '').trim(); } catch { /* storage blocked */ }
    return override || (cfg.key || '').trim();
  }
  function setKey(k) {
    const v = String(k || '').trim();
    try { if (v) localStorage.setItem(cfg.keyStorage, v); else localStorage.removeItem(cfg.keyStorage); } catch { /* ignore */ }
    cache.clear();
  }
  function keySource() {
    let override = '';
    try { override = (localStorage.getItem(cfg.keyStorage) || '').trim(); } catch { /* ignore */ }
    return override ? 'custom' : (cfg.key ? 'built-in' : 'missing');
  }

  function apiError(message, status, kind) {
    const e = new Error(message);
    e.status = status || 0;
    e.kind = kind || 'api';
    return e;
  }
  const isAbort = (e) => !!(e && (e.kind === 'aborted' || e.name === 'AbortError'));

  function friendly(e) {
    if (!e) return 'Something went wrong.';
    if (isAbort(e)) return 'Request cancelled.';
    if (e.kind === 'timeout') return 'RAWG took too long to answer. Check your connection and try again.';
    if (e.kind === 'network') return 'Could not reach RAWG. Check your connection and try again.';
    if (e.status === 401 || e.status === 403) return 'RAWG rejected the API key. Add a valid key in Profile & Settings → Data.';
    if (e.status === 429) return 'RAWG rate limit reached. Wait a minute and try again.';
    if (e.status === 404) return 'Not found on RAWG.';
    if (e.status >= 500) return 'RAWG is having problems right now. Try again soon.';
    return e.message || 'RAWG request failed.';
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function rawFetch(url, signal, timeoutMs) {
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, timeoutMs);
    const onAbort = () => ctrl.abort();
    if (signal) {
      if (signal.aborted) ctrl.abort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      return await fetch(url, { signal: ctrl.signal });
    } catch (e) {
      if (signal && signal.aborted) throw apiError('aborted', 0, 'aborted');
      if (timedOut) throw apiError('timeout', 0, 'timeout');
      throw apiError('network', 0, 'network');
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }

  function cacheSet(sig, ttl, data) {
    if (cache.size >= MAX_CACHE) {
      const oldest = cache.keys().next().value;
      cache.delete(oldest);
    }
    cache.set(sig, { exp: Date.now() + ttl, data });
  }

  async function request(path, params = {}, opts = {}) {
    const key = apiKey();
    if (!key) throw apiError('No RAWG API key is configured. Add one in Profile & Settings → Data.', 0, 'nokey');

    const url = new URL(cfg.base + path);
    url.searchParams.set('key', key);
    Object.keys(params).sort().forEach((k) => {
      const v = params[k];
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    });
    const sig = url.toString();
    const ttl = opts.ttl === undefined ? TTL.list : opts.ttl;
    const hit = cache.get(sig);
    if (hit && hit.exp > Date.now() && !opts.noCache) return hit.data;

    if (!opts.signal && inflight.has(sig)) return inflight.get(sig);

    const run = (async () => {
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (opts.signal && opts.signal.aborted) throw apiError('aborted', 0, 'aborted');
        try {
          const res = await rawFetch(sig, opts.signal, opts.timeout || 15000);
          if (res.ok) {
            let data;
            try { data = await res.json(); } catch { throw apiError('RAWG returned a damaged response.', res.status, 'api'); }
            if (ttl > 0) cacheSet(sig, ttl, data);
            return data;
          }
          if ((res.status === 429 || res.status >= 500) && attempt === 0) {
            lastErr = apiError(`RAWG ${res.status}`, res.status, 'api');
            await sleep(res.status === 429 ? 1500 : 600);
            continue;
          }
          throw apiError(`RAWG ${res.status}`, res.status, 'api');
        } catch (e) {
          if (isAbort(e)) throw e;
          const retryable = (e.kind === 'network' || e.kind === 'timeout' || e.status === 429 || e.status >= 500);
          if (retryable && attempt === 0) {
            lastErr = e;
            await sleep(e.status === 429 ? 1500 : 600);
            continue;
          }
          throw e;
        }
      }
      throw lastErr || apiError('RAWG request failed.');
    })();

    if (!opts.signal) {
      inflight.set(sig, run);
      const clear = () => inflight.delete(sig);
      run.then(clear, clear);
    }
    return run;
  }

  async function listGames(params = {}, opts = {}) {
    const data = await request('/games', { page_size: SGW.config.pageSize, ...params }, { ttl: TTL.list, ...opts });
    return {
      results: Array.isArray(data.results) ? data.results : [],
      count: Number(data.count) || 0,
      hasNext: !!data.next,
      hasPrev: !!data.previous,
    };
  }

  const getGame = (id, opts = {}) => request(`/games/${encodeURIComponent(id)}`, {}, { ttl: TTL.detail, ...opts });

  async function subList(path, id, params = {}, opts = {}) {
    const data = await request(`/games/${encodeURIComponent(id)}/${path}`, { page_size: 12, ...params }, { ttl: TTL.detail, ...opts });
    return Array.isArray(data.results) ? data.results : [];
  }
  const getScreenshots = (id, opts) => subList('screenshots', id, { page_size: 8 }, opts);
  const getMovies = (id, opts) => subList('movies', id, { page_size: 1 }, opts);
  const getAdditions = (id, opts) => subList('additions', id, { page_size: 8 }, opts);
  const getAchievements = (id, opts) => subList('achievements', id, { page_size: 9 }, opts);

  async function taxonomy(path, params = {}) {
    const data = await request(path, { page_size: 40, ...params }, { ttl: TTL.taxonomy });
    return Array.isArray(data.results) ? data.results : [];
  }
  const getGenres = () => taxonomy('/genres', { page_size: 40 });
  const getPlatforms = () => taxonomy('/platforms', { page_size: 60 });
  const getTags = () => taxonomy('/tags', { page_size: 40, ordering: '-games_count' });

  async function searchSuggest(q, signal) {
    const data = await listGames({ search: q, page_size: 6 }, { signal });
    return data.results;
  }

  return {
    request, listGames, getGame, getScreenshots, getMovies, getAdditions, getAchievements,
    getGenres, getPlatforms, getTags, searchSuggest, clearCache: () => cache.clear(),
    apiKey, setKey, keySource, friendly, isAbort, TTL,
  };
})();
