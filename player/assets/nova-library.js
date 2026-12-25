// NOVA library screen.
//  - No "add music" UI inside the apps (they scan on their own)
//  - Songs grouped under sticky headings that follow the chosen order, with an A-Z scrollbar
//  - A sort button, list or grid view, long-press to select several songs
//  - Covers read from the song files, and a color that follows the song in the player

(() => {
  const isNative = window.Capacitor?.getPlatform?.() === 'android' || Boolean(window.NOVA_DESKTOP?.supported);
  if (isNative) document.body.classList.add('native-app');

  const el = (tag, cls, html) => { const node = document.createElement(tag); if (cls) node.className = cls; if (html) node.innerHTML = html; return node; };
  const svg = (d, size = 20) => `<svg viewBox='0 0 24 24' width='${size}' height='${size}' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'>${d}</svg>`;
  const ICON = {
    dots: "<circle cx='12' cy='5' r='1.6' fill='currentColor'/><circle cx='12' cy='12' r='1.6' fill='currentColor'/><circle cx='12' cy='19' r='1.6' fill='currentColor'/>",
    sort: "<path d='M4 7h10M4 12h7M4 17h4M17 5v14m0 0-3-3m3 3 3-3'/>",
    list: "<path d='M4 6h16M4 12h16M4 18h16'/>",
    grid: "<rect x='4' y='4' width='7' height='7' rx='1.5'/><rect x='13' y='4' width='7' height='7' rx='1.5'/><rect x='4' y='13' width='7' height='7' rx='1.5'/><rect x='13' y='13' width='7' height='7' rx='1.5'/>",
    check: "<path d='m5 12 5 5 9-10'/>",
    target: "<circle cx='12' cy='12' r='3'/><circle cx='12' cy='12' r='8'/>"
  };

  /* ---------- Styles ---------- */
  document.head.append(el('style', '', `
    [hidden] { display: none !important; }
    .table-head { display: none !important; }
    body.native-app .welcome-row,
    body.native-app .quick-note,
    body.native-app .empty-state .outline-button,
    body.native-app .empty-state small { display: none !important; }

    .topbar {
      position: sticky; top: 0; z-index: 20;
      background: color-mix(in srgb, var(--bg) 78%, transparent);
      -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px);
      border-bottom-color: transparent;
    }
    .search-box { border-radius: 999px; background: rgba(255,255,255,.06); border-color: transparent; }
    .icon-button, .mobile-menu { border-radius: 50%; border-color: transparent; background: rgba(255,255,255,.06); }
    .section-heading { margin: 22px 0 14px; }
    .section-heading h2 { font-size: 30px; font-weight: 800; letter-spacing: -.5px; }
    .section-heading .count { padding: 4px 12px; border-radius: 999px; background: rgba(255,255,255,.07); font-size: 11px; }

    .shuffle-all {
      display: flex; align-items: center; gap: 12px; flex: none;
      min-height: 52px; padding: 0 20px 0 8px; border: 0; border-radius: 999px; cursor: pointer;
      background: linear-gradient(120deg, #d94141, #8c1c24); color: #fff; font: inherit; font-size: 14px; font-weight: 700;
      box-shadow: 0 14px 34px rgba(204,51,51,.38), inset 0 1px 0 rgba(255,255,255,.3);
      transition: transform .3s cubic-bezier(.22,1,.36,1);
    }
    .shuffle-all:active { transform: scale(.96); }
    .shuffle-all i { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: #fff; color: #8c1c24; }

    .lib-bar { display: flex; align-items: center; gap: 8px; margin: 0 0 14px; flex-wrap: wrap; }
    .sort-btn, .view-btn {
      display: inline-flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 16px;
      border: 1px solid rgba(255,255,255,.12); border-radius: 999px; cursor: pointer;
      background: rgba(255,255,255,.06); color: inherit; font: inherit; font-size: 13px;
    }
    .view-btn { width: 48px; justify-content: center; padding: 0; }
    .sort-btn b { font-weight: 600; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    .track-table-wrap { border: 0 !important; background: transparent !important; overflow: visible !important; border-radius: 0; }
    .track-row-item {
      grid-template-columns: minmax(0, 1fr) auto !important;
      min-height: 74px; margin: 2px 0; padding: 8px 4px 8px 0;
      border-bottom: 0 !important; border-radius: 18px;
      transition: background .25s, transform .3s cubic-bezier(.22,1,.36,1);
      user-select: none; -webkit-user-select: none;
    }
    .track-row-item:active { transform: scale(.985); }
    .track-row-item.playing { background: linear-gradient(270deg, rgba(204,51,51,.22), transparent 85%); }
    .track-row-item.selected { background: rgba(204,51,51,.3); }
    .track-info { gap: 14px; }
    .track-cover { position: relative; width: 56px; height: 56px; border-radius: 16px; box-shadow: 0 8px 20px rgba(0,0,0,.35); overflow: hidden; }
    .track-row-item.selected .track-cover::after {
      content: '\\2713'; position: absolute; inset: 0; display: grid; place-items: center;
      background: rgba(204,51,51,.78); color: #fff; font-size: 24px;
    }
    .track-text b { font-size: 14px; font-weight: 600; }
    .track-text small { margin-top: 4px; font-size: 12px; }
    .track-row-item.playing .track-text b { color: var(--accent-soft); }
    .track-duration { display: none; }
    .track-actions { gap: 0; }
    .row-btn {
      width: 40px; height: 40px; display: grid; place-items: center;
      border: 0; border-radius: 50%; background: transparent; color: var(--muted); cursor: pointer;
      transition: color .2s, transform .25s;
    }
    .row-btn:active { transform: scale(.88); }
    .row-btn.active { color: #ff6b6b; }
    .eq { display: flex; align-items: flex-end; gap: 2px; height: 16px; margin: 0 8px; }
    .eq i { width: 3px; border-radius: 2px; background: #ff6b6b; animation: eq .9s ease-in-out infinite; }
    .eq i:nth-child(2) { animation-delay: .2s; }
    .eq i:nth-child(3) { animation-delay: .4s; }
    @keyframes eq { 0%, 100% { height: 4px; } 50% { height: 16px; } }

    .track-list.grid-view { display: grid; grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 14px; }
    .track-list.grid-view .track-row-item { display: flex !important; flex-direction: column; align-items: stretch; min-height: 0; padding: 0 0 6px; margin: 0; }
    .track-list.grid-view .track-info { flex-direction: column; align-items: stretch; gap: 8px; }
    .track-list.grid-view .track-cover { width: 100%; height: auto; aspect-ratio: 1 / 1; }
    .track-list.grid-view .track-actions { justify-content: flex-end; }
    .track-list.grid-view .letter-head { grid-column: 1 / -1; }

    .letter-head {
      position: sticky; top: 68px; z-index: 5; scroll-margin-top: 70px;
      padding: 6px 6px; font: 800 13px DM Sans, sans-serif; letter-spacing: 1px; color: var(--accent-soft);
      background: color-mix(in srgb, var(--bg) 90%, transparent);
    }

    body { padding-bottom: 170px; }
    .player-bar {
      left: 10px; right: 10px; bottom: 10px; border-radius: 28px;
      border: 1px solid rgba(255,255,255,.12);
      background: color-mix(in srgb, var(--surface) 80%, transparent);
      -webkit-backdrop-filter: blur(24px) saturate(160%); backdrop-filter: blur(24px) saturate(160%);
      box-shadow: 0 24px 60px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.12);
    }
    .mini-cover { border-radius: 14px; overflow: hidden; }
    .toast { bottom: 176px; border-radius: 999px; }
    .sidebar { border-radius: 28px 0 0 28px; }

    .now-playing-screen::before {
      content: ''; position: absolute; inset: 0; z-index: 0; pointer-events: none;
      background:
        radial-gradient(900px 520px at 50% -5%, hsl(var(--np-hue, 350) 70% 30% / .75), transparent 70%),
        radial-gradient(600px 400px at 100% 100%, hsl(calc(var(--np-hue, 350) + 40) 60% 22% / .5), transparent 70%);
      transition: background 1s;
    }
    .now-playing-screen > * { position: relative; z-index: 1; }

    .jump-fab {
      position: fixed; right: 14px; bottom: 182px; z-index: 45; width: 48px; height: 48px;
      display: grid; place-items: center; border: 1px solid rgba(255,255,255,.16); border-radius: 50%;
      background: color-mix(in srgb, var(--surface) 80%, transparent); color: inherit; cursor: pointer;
      -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); box-shadow: 0 12px 30px rgba(0,0,0,.4);
    }

    .sel-bar {
      position: fixed; top: 10px; left: 10px; right: 10px; z-index: 85;
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 8px 12px; border-radius: 22px;
      background: rgba(40,16,24,.94); color: #fff;
      -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px); box-shadow: 0 20px 50px rgba(0,0,0,.55);
    }
    .sel-bar b { flex: 1 1 80px; }
    .sel-bar button { min-height: 40px; padding: 0 12px; border: 0; border-radius: 999px; background: rgba(255,255,255,.12); color: #fff; font: inherit; font-size: 12px; cursor: pointer; }

    @media (min-width: 621px) {
      .track-row-item { grid-template-columns: minmax(0, 1fr) 70px auto !important; }
      .track-duration { display: block; }
      .letter-head { top: 82px; }
    }

    .alpha-rail {
      position: fixed; left: 3px; top: 120px; bottom: 175px; z-index: 40;
      display: flex; flex-direction: column; justify-content: space-between;
      padding: 8px 2px; border-radius: 999px; background: rgba(255,255,255,.08);
      -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
      font: 700 10px/1 DM Sans, sans-serif; user-select: none; touch-action: none;
    }
    .alpha-rail span { display: block; padding: 1px 5px; border-radius: 9px; text-align: center; opacity: .85; }
    .alpha-rail span.off { opacity: .25; }
    .alpha-rail span.on { background: #cc3333; color: #fff; opacity: 1; }
    .alpha-bubble {
      position: fixed; left: 52px; top: 45%; z-index: 41; display: none; place-items: center; width: 76px; height: 76px;
      border-radius: 24px; background: linear-gradient(135deg, #ff6b6b, #8c1c24); color: #fff;
      font: 800 36px/1 DM Sans, sans-serif; box-shadow: 0 18px 44px rgba(0,0,0,.55);
    }
    .alpha-bubble.show { display: grid; }

    .nova-menu-item {
      width: 100%; min-height: 54px; margin: 4px 0; border: 0; border-radius: 18px;
      background: rgba(255,255,255,.07); color: inherit; font: inherit; cursor: pointer;
    }
    .nova-menu-item.danger { color: #ff8b8b; }
    .nova-menu-item.on { background: rgba(204,51,51,.28); }
  `));

  /* ---------- Sheets ---------- */
  function openSheet(title, build) {
    const wrap = el('div', 'nova-access');
    const card = el('div', 'nova-access-card');
    const h = el('h2'); h.style.fontSize = '1.05rem'; h.textContent = title;
    card.append(h);
    const close = () => wrap.remove();
    build(card, close);
    const cancel = el('button', 'nova-access-skip', 'بستن');
    cancel.type = 'button'; cancel.onclick = close;
    card.append(cancel);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    wrap.append(card);
    document.body.append(wrap);
    return close;
  }
  const choice = (card, label, action, flags = {}) => {
    const b = el('button', 'nova-menu-item' + (flags.danger ? ' danger' : '') + (flags.on ? ' on' : ''));
    b.type = 'button'; b.textContent = (flags.on ? '✔  ' : '') + label; b.onclick = action; card.append(b);
    return b;
  };

  /* ---------- Alphabet rail (only for the name orders) ---------- */
  const letterOf = (name) => {
    const first = (name || '').trim().charAt(0).toUpperCase();
    return /[A-Z]/.test(first) ? first : '#';
  };
  const rail = el('nav', 'alpha-rail', [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ#'].map((l) => `<span data-l='${l}'>${l}</span>`).join(''));
  rail.setAttribute('aria-label', 'فهرست حروف');
  const bubble = el('div', 'alpha-bubble');
  document.body.append(rail, bubble);

  const activeList = () => ['track-list', 'library-list']
    .map((id) => document.getElementById(id))
    .find((node) => node && node.offsetParent !== null);

  function updateRail() {
    const list = activeList();
    const alpha = window.NOVA_SORT?.current?.alpha ?? true;
    rail.style.display = list && list.children.length && alpha ? '' : 'none';
    if (!list) return;
    const present = new Set([...list.children].map((row) => row.dataset.group));
    rail.querySelectorAll('span').forEach((s) => s.classList.toggle('off', !present.has(s.dataset.l)));
  }

  let hideBubble;
  function jump(letter) {
    const list = activeList();
    const target = list && [...list.children].find((r) => r.dataset.group === letter);
    rail.querySelectorAll('span').forEach((s) => s.classList.toggle('on', s.dataset.l === letter));
    bubble.textContent = letter;
    bubble.classList.add('show');
    clearTimeout(hideBubble);
    hideBubble = setTimeout(() => {
      bubble.classList.remove('show');
      rail.querySelectorAll('span.on').forEach((s) => s.classList.remove('on'));
    }, 700);
    if (target) target.scrollIntoView({ block: 'start' });
  }

  const letterAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-l]')?.dataset.l;
  let scrubbing = false;
  rail.addEventListener('pointerdown', (e) => { scrubbing = true; rail.setPointerCapture(e.pointerId); const l = letterAt(e); if (l) jump(l); });
  rail.addEventListener('pointermove', (e) => { if (!scrubbing) return; const l = letterAt(e); if (l) jump(l); });
  rail.addEventListener('pointerup', () => { scrubbing = false; });
  rail.addEventListener('pointercancel', () => { scrubbing = false; });
  document.addEventListener('click', (e) => { if (e.target.closest('.nav-item')) setTimeout(() => { updateRail(); updateJump(); }, 50); });

  /* ---------- Covers read from the song files ---------- */
  const hueOf = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const autoCovers = new Map();   // track id -> data URL, '' when the song has no cover
  const waiting = [];
  let loading = 0;

  const paintCover = (box, url) => {
    box.style.background = 'none';
    box.innerHTML = `<img src='${url}' alt='' style='width:100%;height:100%;object-fit:cover'>`;
  };

  function paintVisibleCovers(id) {
    document.querySelectorAll('.track-row-item').forEach((row) => {
      if (row._t?.id !== id) return;
      const box = row.querySelector('.track-cover');
      if (box && !box.querySelector('img')) paintCover(box, autoCovers.get(id));
    });
  }

  function pump() {
    while (loading < 2 && waiting.length) {
      const track = waiting.shift();
      loading++;
      window.NOVA_ANDROID_LIBRARY.thumbnail(track.sourceId, 256)
        .then((data) => {
          autoCovers.set(track.id, data || '');
          storeRecord('settings', 'readwrite', (s) => s.put({ key: 'acover:' + track.id, value: data || '-' })).catch(() => {});
          if (data) { paintVisibleCovers(track.id); paintNowPlaying(); }
        })
        .catch(() => autoCovers.set(track.id, ''))
        .finally(() => { loading--; pump(); });
    }
  }

  function requestCover(track) {
    if (!track?.sourceId || !window.NOVA_ANDROID_LIBRARY?.thumbnail || autoCovers.has(track.id)) return;
    autoCovers.set(track.id, '');   // marks it as requested; replaced when the picture arrives
    waiting.push(track);
    pump();
  }

  const coverWatcher = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        coverWatcher.unobserve(entry.target);
        requestCover(entry.target._track);
      }), { rootMargin: '300px' })
    : null;

  // The player screen follows the song: its color, and its cover when there is one
  function paintNowPlaying() {
    const track = tracks[currentIndex];
    if (!track) return;
    document.documentElement.style.setProperty('--np-hue', hueOf(track.name));
    const url = autoCovers.get(track.id);
    if (!url) { requestCover(track); return; }
    ['#expanded-cover', '#mini-cover'].forEach((selector) => {
      const box = document.querySelector(selector);
      if (box && !box.style.background.includes('url(')) {
        box.innerHTML = '';
        box.style.background = `url(${url}) center / cover no-repeat`;
      }
    });
  }

  /* ---------- Rows ---------- */
  const selected = new Set();

  const baseRenderList = renderList;
  renderList = function (container, list) {
    baseRenderList(container, list);
    container.classList.toggle('grid-view', localStorage.getItem('nova-view') === 'grid');
    const rows = [...container.children];
    let lastGroup;

    rows.forEach((row, i) => {
      const track = list[i];
      if (!track) return;
      row._t = track;
      const group = window.NOVA_SORT ? window.NOVA_SORT.groupOf(track) : letterOf(track.name);
      row.dataset.group = group ?? '';
      if (selected.has(track.id)) row.classList.add('selected');

      const cover = row.querySelector('.track-cover');
      if (cover && !cover.querySelector('img')) {
        const url = autoCovers.get(track.id);
        if (url) paintCover(cover, url);
        else {
          const hue = hueOf(track.name);
          cover.style.background = `linear-gradient(145deg, hsl(${hue} 55% 40%), hsl(${(hue + 45) % 360} 50% 16%))`;
          if (coverWatcher && track.sourceId && !autoCovers.has(track.id)) { cover._track = track; coverWatcher.observe(cover); }
        }
      }

      const actions = row.querySelector('.track-actions');
      const queueBtn = actions.querySelector('.row-add:not(.row-fav):not(.row-cover)');
      const coverBtn = actions.querySelector('.row-cover');
      const removeBtn = actions.querySelector('.row-remove');
      [queueBtn, coverBtn, removeBtn].forEach((b) => { if (b) b.hidden = true; });

      // The old .row-add class draws an extra plus sign, so the heart gets its own class
      const fav = actions.querySelector('.row-fav');
      if (fav) fav.className = 'row-btn row-fav' + (fav.classList.contains('active') ? ' active' : '');

      if (row.classList.contains('playing')) actions.prepend(el('span', 'eq', '<i></i><i></i><i></i>'));

      const more = el('button', 'row-btn row-menu', svg(ICON.dots));
      more.type = 'button';
      more.setAttribute('aria-label', 'گزینه‌ها');
      more.addEventListener('click', (e) => {
        e.stopPropagation();
        openSheet(track.name, (card, close) => {
          choice(card, 'افزودن به صف پخش', () => { close(); queueBtn?.click(); });
          choice(card, 'تغییر کاور', () => { close(); coverBtn?.click(); });
          choice(card, 'انتخاب چند آهنگ', () => { close(); startSelect(row); });
          if (!isNative) choice(card, 'حذف از کتابخانه', () => { close(); removeBtn?.click(); }, { danger: true });
        });
      });
      actions.append(more);

      // A heading before the first song of every group
      if (group !== lastGroup && group !== null) {
        const head = el('div', 'letter-head');
        head.dataset.group = group;
        head.textContent = group;
        row.before(head);
      }
      lastGroup = group;
    });
  };

  /* ---------- Sort button and view toggle ---------- */
  const bars = [];
  function updateBars() {
    const label = window.NOVA_SORT?.current?.label || '';
    const grid = localStorage.getItem('nova-view') === 'grid';
    bars.forEach((bar) => {
      bar.sort.querySelector('b').textContent = label;
      bar.view.innerHTML = svg(grid ? ICON.list : ICON.grid);
      bar.view.setAttribute('aria-label', grid ? 'نمای لیست' : 'نمای شبکه‌ای');
    });
  }

  ['view-home', 'view-library'].forEach((id) => {
    const heading = document.querySelector(`#${id} .section-heading`);
    if (!heading) return;

    const shuffleButton = el('button', 'shuffle-all', `<i>${svg("<path d='M8 5.5v13l10-6.5z' fill='currentColor'/>", 17)}</i> پخش تصادفی`);
    shuffleButton.type = 'button';
    shuffleButton.addEventListener('click', () => {
      if (!tracks.length) { notify('هنوز آهنگی نیست.'); return; }
      queue = tracks.map((t) => t.id);
      if (!shuffle) setShuffle();
      saveSettings();
      playTrack(Math.floor(Math.random() * tracks.length));
    });

    const sort = el('button', 'sort-btn', `${svg(ICON.sort, 18)}<b></b>`);
    sort.type = 'button';
    sort.addEventListener('click', () => openSheet('مرتب‌سازی آهنگ‌ها', (card, close) => {
      Object.entries(window.NOVA_SORT.SORTS).forEach(([key, item]) => {
        choice(card, item.label, () => { window.NOVA_SORT.set(key); close(); }, { on: key === window.NOVA_SORT.mode });
      });
    }));

    const view = el('button', 'view-btn');
    view.type = 'button';
    view.addEventListener('click', () => {
      localStorage.setItem('nova-view', localStorage.getItem('nova-view') === 'grid' ? 'list' : 'grid');
      render();
    });

    const bar = el('div', 'lib-bar');
    bar.append(shuffleButton, sort, view);
    heading.after(bar);
    bars.push({ sort, view });
  });

  if (isNative) {
    const retry = el('button', 'folder-button', 'اسکن دوبارهٔ گوشی');
    retry.type = 'button';
    retry.addEventListener('click', () => importAndroidLibrary());
    document.getElementById('empty-state')?.append(retry);
  }

  /* ---------- Select several songs (long press) ---------- */
  const bar = el('div', 'sel-bar');
  bar.hidden = true;
  const count = el('b');
  bar.append(count);
  document.body.append(bar);
  let swallowUntil = 0;

  const ids = () => [...selected];
  function refreshSelection() {
    count.textContent = faNumber(selected.size) + ' آهنگ انتخاب شد';
    document.querySelectorAll('.track-row-item').forEach((row) => row.classList.toggle('selected', Boolean(row._t && selected.has(row._t.id))));
    if (!selected.size) endSelect();
  }
  function startSelect(row) {
    document.body.classList.add('selecting');
    bar.hidden = false;
    if (row?._t) selected.add(row._t.id);
    refreshSelection();
  }
  function endSelect() {
    selected.clear();
    document.body.classList.remove('selecting');
    bar.hidden = true;
    document.querySelectorAll('.track-row-item.selected').forEach((row) => row.classList.remove('selected'));
  }

  const action = (label, fn) => { const b = el('button', '', label); b.type = 'button'; b.onclick = fn; bar.append(b); };
  action('همه', () => { activeList()?.querySelectorAll('.track-row-item').forEach((row) => row._t && selected.add(row._t.id)); refreshSelection(); });
  action('پخش بعدی', () => {
    const chosen = ids();
    const at = queue.indexOf(tracks[currentIndex]?.id);
    queue = queue.filter((id) => !selected.has(id));
    queue.splice(at + 1, 0, ...chosen);
    saveSettings(); notify('بعد از آهنگ فعلی پخش می‌شوند.'); endSelect();
  });
  action('صف', () => { ids().forEach((id) => { if (!queue.includes(id)) queue.push(id); }); saveSettings(); notify('به صف اضافه شد.'); endSelect(); });
  action('علاقه‌مندی', () => { ids().forEach((id) => favorites.add(id)); saveSettings(); render(); notify('به علاقه‌مندی‌ها اضافه شد.'); endSelect(); });
  action('پلی‌لیست', () => {
    const api = window.NOVA_API;
    if (!api) { notify('پلی‌لیست‌ها هنوز آماده نیست.'); return; }
    const chosen = ids();
    const addTo = (list) => { chosen.forEach((id) => { if (!list.ids.includes(id)) list.ids.push(id); }); api.savePlaylists(); api.refresh(); notify('به «' + list.name + '» اضافه شد.'); endSelect(); };
    openSheet('افزودن به پلی‌لیست', (card, close) => {
      choice(card, '＋ پلی‌لیست جدید', async () => { close(); const list = await api.newPlaylist(chosen[0]); if (list) addTo(list); });
      api.playlists.forEach((list) => choice(card, `${list.name} (${faNumber(list.ids.length)})`, () => { close(); addTo(list); }));
    });
  });
  action('✕', endSelect);

  let pressTimer, startX = 0, startY = 0;
  document.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.track-row-item');
    if (!row || e.target.closest('button') || document.body.classList.contains('selecting')) return;
    startX = e.clientX; startY = e.clientY;
    pressTimer = setTimeout(() => { swallowUntil = Date.now() + 600; startSelect(row); }, 480);
  }, { passive: true });
  document.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) clearTimeout(pressTimer); }, { passive: true });
  ['pointerup', 'pointercancel'].forEach((type) => document.addEventListener(type, () => clearTimeout(pressTimer), { passive: true }));

  document.addEventListener('click', (e) => {
    if (Date.now() < swallowUntil) { e.preventDefault(); e.stopPropagation(); return; }
    if (!document.body.classList.contains('selecting')) return;
    const row = e.target.closest('.track-row-item');
    if (!row?._t) return;
    e.preventDefault(); e.stopPropagation();
    if (selected.has(row._t.id)) selected.delete(row._t.id); else selected.add(row._t.id);
    refreshSelection();
  }, true);

  /* ---------- Jump to the playing song ---------- */
  const fab = el('button', 'jump-fab', svg(ICON.target, 22));
  fab.type = 'button';
  fab.setAttribute('aria-label', 'رفتن به آهنگ در حال پخش');
  fab.hidden = true;
  fab.addEventListener('click', () => activeList()?.querySelector('.track-row-item.playing')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  document.body.append(fab);
  function updateJump() { fab.hidden = !(tracks[currentIndex] && activeList()?.querySelector('.track-row-item.playing')); }

  /* ---------- Hooks ---------- */
  const baseRender = render;
  render = function () {
    baseRender();
    updateRail();
    updateBars();
    updateJump();
    paintNowPlaying();
  };

  audio.addEventListener('loadedmetadata', () => setTimeout(paintNowPlaying, 0));

  (async () => {
    for (let i = 0; i < 40 && !db; i++) await new Promise((r) => setTimeout(r, 250));
    if (!db) return;
    const all = await storeRecord('settings', 'readonly', (s) => s.getAll());
    all.filter((r) => String(r.key).startsWith('acover:')).forEach((r) => autoCovers.set(r.key.slice(7), r.value === '-' ? '' : r.value));
    document.querySelectorAll('.track-row-item').forEach((row) => {
      const box = row.querySelector('.track-cover');
      const url = row._t && autoCovers.get(row._t.id);
      if (box && url && !box.querySelector('img')) paintCover(box, url);
    });
    paintNowPlaying();
  })();

  render();
})();
