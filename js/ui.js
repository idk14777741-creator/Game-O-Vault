'use strict';
/* Shared UI pieces: toast, modal, confirm, cards, rails, empty/error states. */
SGW.ui = (() => {
  const U = SGW.util;
  const { el, $, $$ } = U;
  const CFG = SGW.config;

  /* ---------------- toast ---------------- */
  let toastTimer = null;
  function toast(msg, kind = 'info') {
    const t = $('#toast');
    if (!t) return;
    t.textContent = String(msg);
    t.className = `toast show ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = 'toast'; }, kind === 'warn' ? 4200 : 2600);
  }

  /* ---------------- modal ---------------- */
  const modalStack = [];
  function openModal({ title = '', content = null, size = 'md', footer = null, onClose = null, dismissible = true } = {}) {
    const root = $('#modalRoot');
    const backdrop = el('div', 'modal-backdrop');
    const box = el('div', `modal modal-${size}`);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    if (title) box.setAttribute('aria-label', title);

    const head = el('div', 'modal-head');
    head.appendChild(el('h3', '', title));
    const x = el('button', 'modal-x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close dialog');
    head.appendChild(x);

    const body = el('div', 'modal-body');
    if (content instanceof Node) body.appendChild(content);
    else if (typeof content === 'string' && content) body.innerHTML = content;

    box.append(head, body);
    if (footer instanceof Node) {
      const foot = el('div', 'modal-foot');
      foot.appendChild(footer);
      box.appendChild(foot);
    }
    backdrop.appendChild(box);
    root.appendChild(backdrop);
    document.body.classList.add('modal-open');

    let closed = false;
    const entry = { backdrop, close, box };
    function close() {
      if (closed) return;
      closed = true;
      const i = modalStack.indexOf(entry);
      if (i >= 0) modalStack.splice(i, 1);
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      if (!modalStack.length) document.body.classList.remove('modal-open');
      if (onClose) onClose();
    }
    const onKey = (e) => {
      if (e.key === 'Escape' && modalStack[modalStack.length - 1] === entry) {
        e.stopPropagation();
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusables = $$('button,a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])', box)
        .filter((n) => !n.disabled && n.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    x.addEventListener('click', close);
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop && dismissible) close(); });
    modalStack.push(entry);
    setTimeout(() => {
      const auto = box.querySelector('.modal-body input:not([type="hidden"]):not([disabled]):not([type="checkbox"]):not([type="radio"]), .modal-body select, .modal-body textarea');
      (auto || x).focus();
    }, 30);
    return { el: box, body, close };
  }
  function closeTopModal() {
    const top = modalStack[modalStack.length - 1];
    if (!top) return false;
    top.close();
    return true;
  }
  function closeAllModals() { while (modalStack.length) modalStack[modalStack.length - 1].close(); }

  function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', cancelText = 'Cancel', danger = false } = {}) {
    return new Promise((resolve) => {
      let done = false;
      const wrap = el('div');
      wrap.appendChild(el('p', 'modal-text', message));
      const foot = el('div', 'modal-actions');
      const cancel = el('button', 'btn glass small', cancelText);
      cancel.type = 'button';
      const ok = el('button', `btn small ${danger ? 'danger' : 'primary'}`, confirmText);
      ok.type = 'button';
      foot.append(cancel, ok);
      wrap.appendChild(foot);
      const m = openModal({ title, content: wrap, size: 'sm', onClose: () => { if (!done) resolve(false); } });
      cancel.addEventListener('click', () => { done = true; m.close(); resolve(false); });
      ok.addEventListener('click', () => { done = true; m.close(); resolve(true); });
      setTimeout(() => ok.focus(), 40);
    });
  }

  /* ---------------- generic bits ---------------- */
  function scoreBadge(g) {
    const s = U.scoreOf(g);
    if (s == null) return null;
    const badge = el('span', `score${s >= 75 ? '' : s >= 50 ? ' mid' : ' low'}`, String(s));
    badge.title = g.metacritic ? `Metacritic ${g.metacritic}` : 'RAWG rating (scaled to 100)';
    return badge;
  }

  function statusPill(statusId) {
    const st = CFG.statusById[statusId];
    const pill = el('span', 'status-pill', st ? st.label : statusId);
    if (st) pill.style.setProperty('--st', st.color);
    return pill;
  }

  function sectionHead(title, linkHref, linkText, hint) {
    const h = el('div', 'section-head');
    const left = el('div', 'sh-left');
    left.appendChild(el('h2', '', title));
    if (hint) left.appendChild(el('p', 'hint', hint));
    h.appendChild(left);
    if (linkHref) {
      const a = el('a', 'more', linkText || 'See all →');
      a.href = linkHref;
      h.appendChild(a);
    }
    return h;
  }

  function emptyState({ icon = '🎮', title = 'Nothing here yet', text = '', actionLabel = '', onAction = null, href = '' } = {}) {
    const box = el('div', 'empty');
    box.appendChild(el('div', 'empty-ico', icon));
    if (title) box.appendChild(el('h3', 'empty-title', title));
    if (text) box.appendChild(el('p', 'empty-text', text));
    if (actionLabel && href) {
      const a = el('a', 'btn primary small', actionLabel);
      a.href = href;
      box.appendChild(a);
    } else if (actionLabel && onAction) {
      const b = el('button', 'btn primary small', actionLabel);
      b.type = 'button';
      b.addEventListener('click', onAction);
      box.appendChild(b);
    }
    return box;
  }

  function errorState(message, onRetry) {
    return emptyState({
      icon: '⚠️',
      title: 'Could not load this',
      text: message || 'Something went wrong. Try again.',
      actionLabel: onRetry ? 'Try again' : '',
      onAction: onRetry || null,
    });
  }

  function skeletonGrid(n = 12) {
    return Array.from({ length: n }, () => el('div', 'skel card'));
  }
  function skeletonRail(n = 8) {
    return el('div', 'rail-scroller').appendChild ? (() => {
      const s = el('div', 'rail-scroller');
      for (let i = 0; i < n; i++) s.appendChild(el('div', 'skel card'));
      return s;
    })() : null;
  }

  /* Cover element with fallback when an image is missing or fails. */
  function cover(src, alt = '', cls = '') {
    const wrap = el('span', `cover ${cls}`.trim());
    const url = U.safeImg(src);
    if (url) {
      const img = el('img');
      img.loading = 'lazy';
      img.alt = alt;
      img.src = url;
      img.addEventListener('load', () => wrap.classList.add('loaded'));
      img.addEventListener('error', () => { img.remove(); wrap.classList.add('broken'); });
      if (img.complete && img.naturalWidth) wrap.classList.add('loaded');
      wrap.appendChild(img);
    } else {
      wrap.classList.add('broken');
    }
    const fallback = el('span', 'cover-fallback', '🎮');
    fallback.setAttribute('aria-hidden', 'true');
    wrap.appendChild(fallback);
    return wrap;
  }

  /* ---------------- poster card ---------------- */
  function card(game, opts = {}) {
    const it = SGW.store && SGW.store.getItem ? SGW.store.getItem(game.id) : null;
    const c = el('article', 'card');
    c.tabIndex = 0;
    c.setAttribute('role', 'button');
    c.setAttribute('aria-label', game.name);
    if (opts.index != null) c.style.setProperty('--i', String(Math.min(opts.index, 14)));

    const imgWrap = el('div', 'card-img');
    const src = U.safeImg(game.background_image);
    if (src) {
      const img = el('img');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.alt = '';
      img.src = src;
      img.addEventListener('load', () => img.classList.add('loaded'));
      img.addEventListener('error', () => { img.remove(); imgWrap.classList.add('img-fallback'); });
      if (img.complete && img.naturalWidth) img.classList.add('loaded');
      imgWrap.appendChild(img);
    } else {
      imgWrap.classList.add('img-fallback');
    }
    if (it) {
      const st = CFG.statusById[it.status];
      const rib = el('span', 'status-ribbon', st ? st.label : it.status);
      if (st) rib.style.setProperty('--st', st.color);
      imgWrap.appendChild(rib);
    } else {
      const plats = el('div', 'plat-chips');
      (game.parent_platforms || []).slice(0, 3).forEach((p) => {
        const pl = p.platform || p;
        if (!pl || !pl.slug) return;
        plats.appendChild(el('span', '', CFG.platformsShort[pl.slug] || String(pl.name || '').slice(0, 3).toUpperCase()));
      });
      if (plats.children.length) imgWrap.appendChild(plats);
    }
    const badge = scoreBadge(game);
    if (badge) imgWrap.appendChild(badge);

    if (opts.onDismiss) {
      const d = el('button', 'card-dismiss', '✕');
      d.type = 'button';
      d.title = 'Dismiss recommendation';
      d.setAttribute('aria-label', `Dismiss ${game.name}`);
      d.addEventListener('click', (e) => { e.stopPropagation(); opts.onDismiss(game); });
      imgWrap.appendChild(d);
    }
    if (opts.showFavorite && it) {
      const f = el('button', `card-fav${it.favorite ? ' on' : ''}`, it.favorite ? '★' : '☆');
      f.type = 'button';
      f.title = it.favorite ? 'Remove from favorites' : 'Add to favorites';
      f.setAttribute('aria-label', f.title);
      f.addEventListener('click', (e) => {
        e.stopPropagation();
        const updated = SGW.store.toggleFavorite(it.id);
        if (updated) {
          f.classList.toggle('on', updated.favorite);
          f.textContent = updated.favorite ? '★' : '☆';
          if (opts.onChange) opts.onChange(updated);
        }
      });
      imgWrap.appendChild(f);
    }

    const name = el('h3', `card-name${game.tba ? ' soon' : ''}`, game.name);
    const subText = game.tba ? 'TBA' : (game.released ? U.yearOf(game) : '');
    const sub = el('p', 'card-sub', opts.sub || subText);
    c.append(imgWrap, name, sub);

    if (opts.reason) {
      const why = el('p', 'card-why');
      why.textContent = opts.reason;
      c.appendChild(why);
    }
    if (opts.extra) c.appendChild(opts.extra);

    const go = () => { location.hash = `#/game/${game.id}`; };
    c.addEventListener('click', go);
    c.addEventListener('keydown', (e) => {
      if (e.target !== c) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
    });
    return c;
  }

  /* ---------------- rail ---------------- */
  function railEl(items, opts = {}) {
    const root = el('div', 'rail');
    const scroller = el('div', 'rail-scroller');
    (items || []).forEach((it, i) => {
      const g = it && it.game ? it.game : it;
      const o = { ...opts, index: i };
      if (it && it.reason) o.reason = it.reason;
      if (it && it.dismissId && opts.onDismissItem) o.onDismiss = () => opts.onDismissItem(it);
      scroller.appendChild(card(g, o));
    });
    root.appendChild(scroller);
    if ((items || []).length > 3) {
      ['prev', 'next'].forEach((dir) => {
        const b = el('button', `rail-arrow ${dir}`, dir === 'prev' ? '←' : '→');
        b.type = 'button';
        b.setAttribute('aria-label', dir === 'prev' ? 'Scroll left' : 'Scroll right');
        b.addEventListener('click', () => scroller.scrollBy({ left: dir === 'next' ? 560 : -560, behavior: 'smooth' }));
        root.appendChild(b);
      });
    }
    return root;
  }

  /* ---------------- form helpers ---------------- */
  function field(labelText, control, hint) {
    const row = el('label', 'field');
    row.appendChild(el('span', 'field-label', labelText));
    row.appendChild(control);
    if (hint) row.appendChild(el('span', 'field-hint', hint));
    return row;
  }
  function select(options, value, cls = '') {
    const s = el('select', `inp ${cls}`.trim());
    options.forEach((o) => {
      const opt = el('option', '', o.label);
      opt.value = o.value === undefined || o.value === null ? '' : String(o.value);
      if (String(value === undefined || value === null ? '' : value) === opt.value) opt.selected = true;
      s.appendChild(opt);
    });
    return s;
  }
  function input(type, value, attrs = {}) {
    const i = el('input', 'inp');
    i.type = type;
    if (value !== undefined && value !== null) i.value = String(value);
    Object.keys(attrs).forEach((k) => { if (k === 'className') i.className += ` ${attrs[k]}`; else i.setAttribute(k, attrs[k]); });
    return i;
  }
  function textarea(value, attrs = {}) {
    const t = el('textarea', 'inp');
    if (value !== undefined && value !== null) t.value = String(value);
    Object.keys(attrs).forEach((k) => { if (k === 'className') t.className += ` ${attrs[k]}`; else t.setAttribute(k, attrs[k]); });
    return t;
  }
  function checkbox(labelText, checked) {
    const l = el('label', 'check');
    const c = el('input');
    c.type = 'checkbox';
    c.checked = !!checked;
    l.append(c, el('span', '', labelText));
    l._input = c;
    return l;
  }

  return {
    toast, openModal, closeTopModal, closeAllModals, confirm: confirmDialog,
    scoreBadge, statusPill, sectionHead, empty: emptyState, error: errorState,
    skeletonGrid, skeletonRail, cover, card, railEl, field, select, input, textarea, checkbox,
  };
})();
