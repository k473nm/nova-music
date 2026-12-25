// NOVA sorting and song details.
//  - Keeps extra details of every song (when it was added to the phone, size...)
//  - Sorts every list by the chosen order: name, download time, length, plays...
//  - Remembers the order and the details between launches, so the list opens in place
//  - Shows the build number and keeps the full-screen player inside the screen
// Loaded after nova-library.js.

(() => {
  /* ---------- Song details kept next to the library ---------- */
  const meta = {};
  // Read at once from a small copy, so the first drawing of the list is already in order
  try { Object.assign(meta, JSON.parse(localStorage.getItem('nova-meta') || '{}')); } catch (e) { /* start empty */ }

  let metaTimer;
  const saveMeta = () => {
    clearTimeout(metaTimer);
    metaTimer = setTimeout(() => {
      try { localStorage.setItem('nova-meta', JSON.stringify(meta)); } catch (e) { /* storage full */ }
      storeRecord('settings', 'readwrite', (s) => s.put({ key: 'meta', value: meta })).catch(() => {});
    }, 400);
  };

  window.NOVA_META = {
    data: meta,
    set(id, patch) {
      const old = meta[id] || {};
      const next = { ...old, ...patch };
      if (JSON.stringify(old) === JSON.stringify(next)) return false;
      meta[id] = next;
      saveMeta();
      return true;
    }
  };

  /* ---------- Orders ---------- */
  const num = (v) => Number(v) || 0;
  const addedAt = (t) => num(meta[t.id]?.added);
  const stat = (t) => window.NOVA_API?.stats?.[t.id] || {};

  const letterOf = (name) => {
    const first = (name || '').trim().charAt(0).toUpperCase();
    return /[A-Z]/.test(first) ? first : '#';
  };

  const nameCmp = (a, b) => {
    const la = letterOf(a.name);
    const lb = letterOf(b.name);
    if (la === '#' && lb !== '#') return 1;
    if (lb === '#' && la !== '#') return -1;
    return (a.name || '').localeCompare(b.name || '', la === '#' ? 'fa' : 'en', { sensitivity: 'base', numeric: true });
  };

  const monthName = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long' });
  const dateGroup = (t) => {
    const ts = addedAt(t);
    if (!ts) return 'بدون تاریخ';
    if (new Date(ts).toDateString() === new Date().toDateString()) return 'امروز';
    const days = (Date.now() - ts) / 86400000;
    if (days < 7) return 'این هفته';
    if (days < 30) return 'این ماه';
    return monthName.format(ts);
  };
  const lengthGroup = (t) => {
    const minutes = num(t.duration) / 60;
    return minutes < 3 ? 'کمتر از ۳ دقیقه' : minutes < 5 ? '۳ تا ۵ دقیقه' : 'بیش از ۵ دقیقه';
  };

  const SORTS = {
    'name-asc': { label: 'نام آهنگ (A تا Z)', cmp: nameCmp, group: (t) => letterOf(t.name), alpha: true },
    'name-desc': { label: 'نام آهنگ (Z تا A)', cmp: (a, b) => nameCmp(b, a), group: (t) => letterOf(t.name), alpha: true },
    'added-desc': { label: 'جدیدترین دانلودها', cmp: (a, b) => addedAt(b) - addedAt(a) || nameCmp(a, b), group: dateGroup },
    'added-asc': { label: 'قدیمی‌ترین دانلودها', cmp: (a, b) => addedAt(a) - addedAt(b) || nameCmp(a, b), group: dateGroup },
    'duration-desc': { label: 'طولانی‌ترین', cmp: (a, b) => num(b.duration) - num(a.duration) || nameCmp(a, b), group: lengthGroup },
    'duration-asc': { label: 'کوتاه‌ترین', cmp: (a, b) => num(a.duration) - num(b.duration) || nameCmp(a, b), group: lengthGroup },
    'plays-desc': { label: 'بیشترین پخش', cmp: (a, b) => num(stat(b).n) - num(stat(a).n) || nameCmp(a, b) },
    'recent-desc': { label: 'اخیراً پخش‌شده', cmp: (a, b) => num(stat(b).t) - num(stat(a).t) || nameCmp(a, b) },
    'size-desc': { label: 'حجم (بیشترین)', cmp: (a, b) => num(meta[b.id]?.size) - num(meta[a.id]?.size) || nameCmp(a, b) }
  };

  // The chosen order is also kept where it can be read at once
  let mode = SORTS[localStorage.getItem('nova-sort')] ? localStorage.getItem('nova-sort') : 'name-asc';
  const compare = (a, b) => SORTS[mode].cmp(a, b);

  window.NOVA_SORT = {
    SORTS,
    get mode() { return mode; },
    get current() { return SORTS[mode]; },
    groupOf: (track) => SORTS[mode].group?.(track) ?? null,
    set(next) {
      if (!SORTS[next] || next === mode) return;
      mode = next;
      try { localStorage.setItem('nova-sort', mode); } catch (e) { /* storage full */ }
      storeRecord('settings', 'readwrite', (s) => s.put({ key: 'sort', value: mode })).catch(() => {});
      render();
    }
  };

  // Sort the real library and keep the song that is playing at its place
  const sortLibrary = () => {
    const currentId = tracks[currentIndex]?.id;
    tracks.sort(compare);
    if (currentId) currentIndex = tracks.findIndex((t) => t.id === currentId);
  };

  // Every list drawn on screen goes through here, so no view can show a different order
  const previousRenderList = renderList;
  renderList = function (container, list) {
    sortLibrary();
    previousRenderList(container, [...list].sort(compare));
  };

  // Songs without a date (web, or before the first scan) count from the day they were first seen
  const previousRender = render;
  render = function () {
    if (!window.NOVA_ANDROID_LIBRARY?.supported?.()) {
      tracks.forEach((t) => { if (!addedAt(t)) window.NOVA_META.set(t.id, { added: Date.now() }); });
    }
    sortLibrary();
    previousRender();
  };

  // Songs added from the web picker keep the date of their file
  const previousAddFiles = typeof addFiles === 'function' ? addFiles : null;
  if (previousAddFiles) {
    addFiles = async function (files) {
      const list = [...files];
      const before = new Set(tracks.map((t) => t.id));
      const result = await previousAddFiles(files);
      tracks.filter((t) => !before.has(t.id)).forEach((t) => {
        const file = list.find((f) => f.name === t.fileName && f.size === t.blob?.size);
        window.NOVA_META.set(t.id, { added: file?.lastModified || Date.now(), size: file?.size || 0 });
      });
      return result;
    };
  }

  /* ---------- Layout fixes ---------- */
  const fit = document.createElement('style');
  fit.textContent = `
    .now-playing-screen { overflow-x: hidden; }
    .expanded-content { min-width: 0; }
    .expanded-track { flex-wrap: wrap; align-items: flex-start; row-gap: 14px; }
    .expanded-track > div:first-child { flex: 1 1 100%; min-width: 0; }
    .expanded-track h2 { overflow-wrap: anywhere; }
    .expanded-track-actions { flex: 1 1 100%; flex-wrap: wrap; justify-content: flex-start; gap: 8px; }
    .expanded-track-actions .heart-button { order: -1; margin-inline-end: auto; }
    .expanded-track-actions .lyrics-button { flex: 0 1 auto; min-width: 0; white-space: nowrap; }
    @media (max-width: 620px) { .expanded-track-actions .lyrics-button { padding: 9px 11px; } }
  `;
  document.head.append(fit);

  /* ---------- Start: bring the saved copy up to date without redrawing the list ---------- */
  (async () => {
    for (let i = 0; i < 40 && !db; i++) await new Promise((r) => setTimeout(r, 250));
    if (!db) return;
    const all = await storeRecord('settings', 'readonly', (s) => s.getAll());
    const saved = all.find((r) => r.key === 'meta')?.value;
    const before = JSON.stringify(meta);
    if (saved) Object.keys(saved).forEach((id) => { if (!meta[id]) meta[id] = saved[id]; });
    const savedSort = all.find((r) => r.key === 'sort')?.value;
    const sortChanged = SORTS[savedSort] && savedSort !== mode;
    if (sortChanged) mode = savedSort;
    // Redraw only when what was loaded differs from what was already used
    if (sortChanged || JSON.stringify(meta) !== before) render();
  })();

  fetch('build.json', { cache: 'no-store' })
    .then((response) => response.json())
    .then(({ build }) => {
      const label = document.createElement('small');
      label.textContent = 'نسخهٔ ' + build;
      label.style.cssText = 'display:block;margin:16px 12px;opacity:.55;font-size:11px';
      document.getElementById('sidebar')?.append(label);
    })
    .catch(() => {});

  sortLibrary();
  render();
})();
