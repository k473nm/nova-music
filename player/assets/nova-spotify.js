// NOVA, phase 1 of the streaming-app features:
// playlists, recently played, most played, a daily mix, play next,
// a sleep timer, playback speed, an equalizer and lock-screen controls.
// Everything is saved on the device. Loaded after nova-library.js.

(() => {
  const el = (tag, cls, html) => { const node = document.createElement(tag); if (cls) node.className = cls; if (html) node.innerHTML = html; return node; };
  const svg = (d, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    list: '<path d="M4 6h12M4 12h12M4 18h8M18 14v6M15 17h6"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    gauge: '<path d="M12 14l4-5"/><path d="M4 18a9 9 0 1 1 16 0"/>',
    eq: '<path d="M5 4v16M12 4v16M19 4v16M3 9h4M10 14h4M17 8h4"/>',
    back: '<path d="m9 6 6 6-6 6"/>',
    up: '<path d="m6 15 6-6 6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    play: '<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>',
    plus: '<path d="M12 5v14M5 12h14"/>'
  };

  let playlists = [];
  let stats = {};
  let openId = null;

  const byId = (id) => tracks.find((t) => t.id === id);
  const save = (key, value) => storeRecord('settings', 'readwrite', (s) => s.put({ key, value })).catch(() => {});
  const hueOf = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const cover = (track, cls = 'ns-cover') => {
    const hue = hueOf(track.name);
    const node = el('div', cls, svg('<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>', 20));
    node.style.background = `linear-gradient(145deg,hsl(${hue} 55% 40%),hsl(${(hue + 45) % 360} 50% 16%))`;
    return node;
  };;

  function shuffled(list, random = Math.random) {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
    return copy;
  }

  function playIds(ids, startId, mix) {
    const list = ids.filter(byId);
    if (!list.length) return;
    queue = mix ? shuffled(list) : list;
    saveSettings();
    playTrack(tracks.findIndex((t) => t.id === (startId || queue[0])));
    openNowPlaying();
  }

  /* ---------- Styles ---------- */
  document.head.append(el('style', '', `
    .ns-shelf { margin: 0 0 22px; }
    .ns-shelf h3 { display: flex; align-items: center; justify-content: space-between; margin: 0 0 10px; font-size: 1.1rem; }
    .ns-scroll { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 6px; scrollbar-width: none; scroll-snap-type: x proximity; }
    .ns-scroll::-webkit-scrollbar { display: none; }
    .ns-card { flex: 0 0 132px; scroll-snap-align: start; text-align: start; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
    .ns-card b { display: block; margin-top: 8px; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ns-card small { color: var(--muted); font-size: 11px; }
    .ns-cover { display: grid; place-items: center; width: 132px; height: 132px; border-radius: 20px; color: rgba(255,255,255,.85); box-shadow: 0 12px 28px rgba(0,0,0,.35); }
    .ns-mini { width: 54px; height: 54px; border-radius: 14px; flex: none; }
    .ns-pill { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 16px; border: 0; border-radius: 999px; background: linear-gradient(120deg, #d94141, #8c1c24); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
    .ns-pill.ghost { background: rgba(255,255,255,.08); color: inherit; }
    .ns-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 16px; }
    .ns-row { display: flex; align-items: center; gap: 12px; padding: 8px 4px; border-radius: 16px; cursor: pointer; }
    .ns-row:active { background: rgba(255,255,255,.06); }
    .ns-row .t { flex: 1; min-width: 0; }
    .ns-row b, .ns-row small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ns-row small { color: var(--muted); font-size: 12px; }
    .ns-ib { width: 40px; height: 40px; display: grid; place-items: center; border: 0; border-radius: 50%; background: none; color: var(--muted); cursor: pointer; }
    .ns-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 14px; }
    .ns-chip { display: inline-block; margin-inline-start: 8px; padding: 2px 10px; border-radius: 999px; background: rgba(255,255,255,.1); font-size: 11px; }
    .ns-input { width: 100%; min-height: 50px; margin: 10px 0; padding: 0 16px; border: 1px solid rgba(255,255,255,.18); border-radius: 16px; background: rgba(255,255,255,.07); color: inherit; font: inherit; }
    .ns-empty { padding: 28px 8px; color: var(--muted); text-align: center; }
  `));

  /* ---------- Sheets ---------- */
  function sheet(title, build) {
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
  const item = (card, label, action, danger) => {
    const b = el('button', 'nova-menu-item' + (danger ? ' danger' : '')); b.type = 'button'; b.textContent = label; b.onclick = action; card.append(b); return b;
  };

  function askName(title, initial = '') {
    return new Promise((resolve) => {
      let done = false;
      const finish = (value, close) => { if (done) return; done = true; close?.(); resolve(value); };
      sheet(title, (card, close) => {
        const input = el('input', 'ns-input'); input.value = initial; input.placeholder = 'نام پلی‌لیست'; input.maxLength = 60;
        card.append(input);
        item(card, 'تأیید', () => finish(input.value.trim() || null, close));
        setTimeout(() => input.focus(), 50);
      });
    });
  }

  /* ---------- Playlists ---------- */
  async function newPlaylist(firstId) {
    const name = await askName('پلی‌لیست جدید');
    if (!name) return null;
    const list = { id: 'pl-' + Date.now(), name, ids: firstId ? [firstId] : [] };
    playlists.push(list);
    save('playlists', playlists);
    refresh();
    return list;
  }

  function addToPlaylist(track) {
    sheet('افزودن به پلی‌لیست', (card, close) => {
      item(card, '＋ پلی‌لیست جدید', async () => { close(); const list = await newPlaylist(track.id); if (list) notify('به «' + list.name + '» اضافه شد.'); });
      playlists.forEach((list) => item(card, `${list.name} (${faNumber(list.ids.length)})`, () => {
        if (!list.ids.includes(track.id)) list.ids.push(track.id);
        save('playlists', playlists); refresh(); close(); notify('به «' + list.name + '» اضافه شد.');
      }));
    });
  }

  // Add the extra choices to the three-dot menu that nova-library opens
  new MutationObserver((records) => {
    records.forEach((r) => r.addedNodes.forEach((node) => {
      if (!node.classList?.contains('nova-access')) return;
      const title = node.querySelector('h2')?.textContent;
      const first = node.querySelector('.nova-menu-item');
      const track = tracks.find((t) => t.name === title);
      if (!track || !first) return;
      const make = (label, fn) => { const b = el('button', 'nova-menu-item'); b.type = 'button'; b.textContent = label; b.onclick = () => { node.remove(); fn(); }; first.before(b); };
      make('پخش بعدی', () => {
        const at = queue.indexOf(tracks[currentIndex]?.id);
        queue = queue.filter((id) => id !== track.id);
        queue.splice(at + 1, 0, track.id);
        saveSettings(); notify('بعد از آهنگ فعلی پخش می‌شود.');
      });
      make('افزودن به پلی‌لیست…', () => addToPlaylist(track));
    }));
  }).observe(document.body, { childList: true });

  /* ---------- Views: playlists ---------- */
  const nav = document.querySelector('.side-nav');
  const navButton = el('button', 'nav-item', `<span>${svg(ICON.list)}</span> پلی‌لیست‌ها`);
  navButton.dataset.view = 'playlists';
  nav.append(navButton);
  const view = el('section', 'view');
  view.id = 'view-playlists';
  document.getElementById('view-queue').after(view);
  navButton.addEventListener('click', () => {
    openId = null;
    document.querySelectorAll('.nav-item').forEach((i) => i.classList.toggle('active', i === navButton));
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v === view));
    document.getElementById('view-title').textContent = 'پلی‌لیست‌ها';
    document.getElementById('sidebar').classList.remove('open');
    renderPlaylists();
  });

  const row = (track, buttons = [], onClick) => {
    const r = el('div', 'ns-row');
    r.append(cover(track, 'ns-cover ns-mini'));
    const t = el('div', 't'); const b = el('b'); b.textContent = track.name; const s = el('small'); s.textContent = track.fileName || '';
    t.append(b, s); r.append(t);
    buttons.forEach(([icon, label, fn]) => { const x = el('button', 'ns-ib', svg(icon, 18)); x.type = 'button'; x.setAttribute('aria-label', label); x.onclick = (e) => { e.stopPropagation(); fn(); }; r.append(x); });
    r.onclick = onClick;
    return r;
  };

  function renderPlaylists() {
    view.textContent = '';
    const list = playlists.find((p) => p.id === openId);
    if (!list) {
      const head = el('div', 'ns-actions');
      const add = el('button', 'ns-pill', svg(ICON.plus, 18) + ' پلی‌لیست جدید'); add.type = 'button'; add.onclick = () => newPlaylist();
      head.append(add); view.append(head);
      if (!playlists.length) { view.append(el('div', 'ns-empty', 'هنوز پلی‌لیستی نداری.<br>از منوی سه‌نقطهٔ هر آهنگ اضافه‌اش کن.')); return; }
      const grid = el('div', 'ns-grid');
      playlists.forEach((p) => {
        const first = byId(p.ids.find(byId)) || { name: p.name };
        const card = el('button', 'ns-card'); card.type = 'button'; card.style.flex = 'initial';
        card.append(cover(first));
        card.querySelector('.ns-cover').style.width = '100%';
        const b = el('b'); b.textContent = p.name; const s = el('small'); s.textContent = faNumber(p.ids.filter(byId).length) + ' آهنگ';
        card.append(b, s); card.onclick = () => { openId = p.id; renderPlaylists(); };
        grid.append(card);
      });
      view.append(grid);
      return;
    }

    const ids = list.ids.filter(byId);
    const back = el('button', 'ns-pill ghost', svg(ICON.back, 18) + ' همهٔ پلی‌لیست‌ها'); back.type = 'button'; back.onclick = () => { openId = null; renderPlaylists(); };
    const title = el('h2'); title.textContent = list.name; title.style.margin = '14px 0 2px';
    const count = el('small', '', faNumber(ids.length) + ' آهنگ'); count.style.color = 'var(--muted)';
    const actions = el('div', 'ns-actions');
    const mk = (label, fn, ghost) => { const b = el('button', 'ns-pill' + (ghost ? ' ghost' : ''), label); b.type = 'button'; b.onclick = fn; actions.append(b); };
    mk(svg(ICON.play, 16) + ' پخش', () => playIds(ids));
    mk('پخش تصادفی', () => playIds(ids, null, true), true);
    mk('تغییر نام', async () => { const name = await askName('تغییر نام', list.name); if (name) { list.name = name; save('playlists', playlists); refresh(); } }, true);
    mk('حذف', () => sheet('حذف «' + list.name + '»؟', (card, close) => item(card, 'بله، حذف شود', () => { playlists = playlists.filter((p) => p !== list); save('playlists', playlists); openId = null; close(); refresh(); }, true)), true);
    view.append(back, title, count, actions);

    if (!ids.length) { view.append(el('div', 'ns-empty', 'این پلی‌لیست خالی است.')); return; }
    ids.forEach((id, i) => {
      const track = byId(id);
      view.append(row(track, [
        [ICON.up, 'بالا', () => move(list, i, -1)],
        [ICON.down, 'پایین', () => move(list, i, 1)],
        [ICON.close, 'حذف از پلی‌لیست', () => { list.ids = list.ids.filter((x) => x !== id); save('playlists', playlists); refresh(); }]
      ], () => playIds(ids, id)));
    });
  }

  function move(list, index, step) {
    const ids = list.ids.filter(byId);
    const to = index + step;
    if (to < 0 || to >= ids.length) return;
    [ids[index], ids[to]] = [ids[to], ids[index]];
    list.ids = ids;
    save('playlists', playlists);
    refresh();
  }

  /* ---------- Home shelves ---------- */
  const shelves = el('div', 'ns-shelves');
  document.getElementById('view-home').prepend(shelves);

  function dailyMix() {
    if (tracks.length < 8) return [];
    const day = new Date().toDateString();
    let seed = [...day].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
    const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    return shuffled(tracks.map((t) => t.id), random).slice(0, 25);
  }

  function shelf(title, ids, withPlay) {
    const list = ids.filter(byId);
    if (!list.length) return;
    const box = el('div', 'ns-shelf');
    const h = el('h3'); const span = el('span'); span.textContent = title; h.append(span);
    if (withPlay) { const b = el('button', 'ns-pill', svg(ICON.play, 14) + ' پخش'); b.type = 'button'; b.onclick = () => playIds(list, null, true); h.append(b); }
    const scroll = el('div', 'ns-scroll');
    list.forEach((id) => {
      const t = byId(id);
      const card = el('button', 'ns-card'); card.type = 'button';
      card.append(cover(t));
      const b = el('b'); b.textContent = t.name; const s = el('small'); s.textContent = t.fileName || '';
      card.append(b, s);
      card.onclick = () => playIds(list, id);
      scroll.append(card);
    });
    box.append(h, scroll);
    shelves.append(box);
  }

  function renderShelves() {
    shelves.textContent = '';
    const entries = Object.entries(stats);
    shelf('میکس امروز', dailyMix(), true);
    shelf('اخیراً پخش‌شده', entries.sort((a, b) => b[1].t - a[1].t).map((e) => e[0]).slice(0, 12));
    shelf('بیشترین پخش', entries.filter((e) => e[1].n >= 2).sort((a, b) => b[1].n - a[1].n).map((e) => e[0]).slice(0, 12));
  }

  let timer;
  function refresh() {
    clearTimeout(timer);
    timer = setTimeout(() => { renderShelves(); if (view.classList.contains('active')) renderPlaylists(); }, 80);
  }

  const baseRender = render;
  render = function () { baseRender(); refresh(); };

  /* ---------- Play statistics ---------- */
  let counted = false;
  audio.addEventListener('loadstart', () => { counted = false; });
  audio.addEventListener('playing', () => {
    const t = tracks[currentIndex];
    if (!t) return;
    stats[t.id] = { n: stats[t.id]?.n || 0, t: Date.now() };
    save('stats', stats);
  });
  audio.addEventListener('timeupdate', () => {
    if (counted || audio.currentTime < 20) return;
    const t = tracks[currentIndex];
    if (!t) return;
    counted = true;
    stats[t.id] = { n: (stats[t.id]?.n || 0) + 1, t: Date.now() };
    save('stats', stats);
    refresh();
  });

  /* ---------- Speed, sleep timer, equalizer ---------- */
  const tools = document.querySelector('.expanded-track-actions');
  const speeds = [1, 1.25, 1.5, 2, 0.75];
  let speedIndex = 0;
  const speedBtn = el('button', 'lyrics-button', svg(ICON.gauge, 16) + ' <span>×1</span>');
  speedBtn.type = 'button';
  speedBtn.onclick = () => {
    speedIndex = (speedIndex + 1) % speeds.length;
    audio.playbackRate = speeds[speedIndex];
    audio.preservesPitch = true;
    speedBtn.querySelector('span').textContent = '×' + speeds[speedIndex];
    save('speed', speeds[speedIndex]);
  };

  let sleep = null;
  const chip = el('span', 'ns-chip'); chip.hidden = true;
  document.getElementById('now-artist').after(chip);
  const sleepBtn = el('button', 'lyrics-button', svg(ICON.moon, 16) + ' خواب');
  sleepBtn.type = 'button';
  sleepBtn.onclick = () => sheet('تایمر خواب', (card, close) => {
    [5, 10, 15, 30, 45, 60].forEach((m) => item(card, faNumber(m) + ' دقیقه', () => { sleep = { end: Date.now() + m * 60000 }; close(); notify('پخش بعد از ' + faNumber(m) + ' دقیقه متوقف می‌شود.'); }));
    item(card, 'پایان همین آهنگ', () => { sleep = { track: true }; close(); notify('بعد از این آهنگ متوقف می‌شود.'); });
    if (sleep) item(card, 'لغو تایمر', () => { sleep = null; close(); }, true);
  });

  setInterval(() => {
    if (!sleep) { chip.hidden = true; return; }
    chip.hidden = false;
    if (sleep.track) {
      chip.textContent = 'خواب: پایان آهنگ';
      if (audio.duration && audio.duration - audio.currentTime < 0.6) { audio.pause(); sleep = null; }
      return;
    }
    const left = Math.max(0, sleep.end - Date.now());
    chip.textContent = 'خواب: ' + formatTime(left / 1000);
    if (left === 0) {
      sleep = null;
      const start = audio.volume;
      let step = 0;
      const fade = setInterval(() => {
        audio.volume = Math.max(0, start * (1 - ++step / 12));
        if (step >= 12) { clearInterval(fade); audio.pause(); audio.volume = start; }
      }, 250);
    }
  }, 1000);

  const PRESETS = {
    'بدون تغییر': [0, 0, 0, 0, 0], 'تقویت بام': [6, 4, 0, 0, 0], 'صدای انسان': [-2, 0, 3, 3, 1],
    'راک': [4, 2, -1, 2, 4], 'سنتی و کلاسیک': [3, 1, 0, 2, 3], 'زیر و بم': [2, 0, 0, 3, 6]
  };
  const FREQ = [60, 230, 910, 3600, 14000];
  let filters = null;
  let preset = 'بدون تغییر';

  function buildEqualizer() {
    if (filters || !audioContext || !sourceNode) return;
    filters = FREQ.map((f, i) => {
      const node = audioContext.createBiquadFilter();
      node.type = i === 0 ? 'lowshelf' : i === FREQ.length - 1 ? 'highshelf' : 'peaking';
      node.frequency.value = f;
      node.Q.value = 1;
      return node;
    });
    sourceNode.disconnect();
    sourceNode.connect(filters[0]);
    filters.forEach((node, i) => node.connect(filters[i + 1] || analyser));
    applyPreset();
  }
  function applyPreset() { filters?.forEach((node, i) => { node.gain.value = PRESETS[preset][i]; }); }

  const baseVisualizer = setupVisualizer;
  setupVisualizer = function () { baseVisualizer(); buildEqualizer(); };

  const eqBtn = el('button', 'lyrics-button', svg(ICON.eq, 16) + ' اکولایزر');
  eqBtn.type = 'button';
  eqBtn.onclick = () => sheet('اکولایزر', (card, close) => {
    Object.keys(PRESETS).forEach((name) => {
      const b = item(card, (name === preset ? '✔ ' : '') + name, () => { preset = name; applyPreset(); save('eq', name); close(); });
    });
    if (!audioContext) notify('ابتدا یک آهنگ پخش کن تا اکولایزر فعال شود.');
  });
  tools.prepend(speedBtn, sleepBtn, eqBtn);

  /* ---------- Lock-screen controls ---------- */
  if ('mediaSession' in navigator) {
    const set = (name, fn) => { try { navigator.mediaSession.setActionHandler(name, fn); } catch (e) { /* not supported */ } };
    set('play', () => audio.play());
    set('pause', () => audio.pause());
    set('previoustrack', previousTrack);
    set('nexttrack', nextTrack);
    set('seekto', (d) => { audio.currentTime = d.seekTime; });
    audio.addEventListener('loadedmetadata', () => {
      const t = tracks[currentIndex];
      if (t) navigator.mediaSession.metadata = new MediaMetadata({ title: t.name, artist: t.fileName || 'NOVA', album: 'NOVA Music' });
    });
  }

  window.NOVA_API = {
    get stats() { return stats; },
    get playlists() { return playlists; },
    savePlaylists: () => save('playlists', playlists),
    refresh,
    newPlaylist,
    addToPlaylist,
    playIds
  };

  /* ---------- Start ---------- */
  (async () => {
    for (let i = 0; i < 40 && !db; i++) await new Promise((r) => setTimeout(r, 250));
    if (!db) return;
    const all = await storeRecord('settings', 'readonly', (s) => s.getAll());
    const get = (key) => all.find((r) => r.key === key)?.value;
    playlists = get('playlists') || [];
    stats = get('stats') || {};
    const savedSpeed = get('speed');
    if (savedSpeed && speeds.includes(savedSpeed)) { speedIndex = speeds.indexOf(savedSpeed); audio.playbackRate = savedSpeed; speedBtn.querySelector('span').textContent = '×' + savedSpeed; }
    preset = PRESETS[get('eq')] ? get('eq') : preset;
    refresh();
  })();
})();
