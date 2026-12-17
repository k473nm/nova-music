// NOVA library view: a modern music-player layout.
//  - Inside the apps there is no "add music" UI (they scan on their own)
//  - Songs are sorted A to Z, grouped under sticky letters, with an alphabet scrollbar
//  - Cleaner rows, a three-dot menu, a floating player bar

(() => {
  const isNative = window.Capacitor?.getPlatform?.() === 'android' || Boolean(window.NOVA_DESKTOP?.supported);
  if (isNative) document.body.classList.add('native-app');

  const style = document.createElement('style');
  style.textContent = `
    [hidden] { display: none !important; }
    .table-head { display: none !important; }

    body.native-app .welcome-row,
    body.native-app .quick-note,
    body.native-app .empty-state .outline-button,
    body.native-app .empty-state small { display: none !important; }

    /* Header: a glass bar that stays on top */
    .topbar {
      position: sticky; top: 0; z-index: 20;
      background: color-mix(in srgb, var(--bg) 78%, transparent);
      -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px);
      border-bottom-color: transparent;
    }
    .search-box { border-radius: 999px; background: rgba(255, 255, 255, 0.06); border-color: transparent; }
    .icon-button, .mobile-menu { border-radius: 50%; border-color: transparent; background: rgba(255, 255, 255, 0.06); }
    .section-heading { margin: 22px 0 14px; }
    .section-heading h2 { font-size: 30px; font-weight: 800; letter-spacing: -0.5px; }
    .section-heading .count { padding: 4px 12px; border-radius: 999px; background: rgba(255, 255, 255, 0.07); font-size: 11px; }

    .shuffle-all {
      display: flex; align-items: center; gap: 12px;
      min-height: 52px; padding: 0 20px 0 8px; margin: 0 0 14px;
      border: 0; border-radius: 999px; cursor: pointer;
      background: linear-gradient(120deg, #d94141, #8c1c24);
      color: #fff; font: inherit; font-size: 14px; font-weight: 700;
      box-shadow: 0 14px 34px rgba(204, 51, 51, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.3);
      transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .shuffle-all:active { transform: scale(0.96); }
    .shuffle-all i { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: #fff; color: #8c1c24; }

    /* Song list: flat rows, big covers, no table frame */
    .track-table-wrap { border: 0 !important; background: transparent !important; overflow: visible !important; border-radius: 0; }
    .track-row-item {
      grid-template-columns: minmax(0, 1fr) auto !important;
      min-height: 74px; margin: 2px 0; padding: 8px 4px 8px 0;
      border-bottom: 0 !important; border-radius: 18px;
      transition: background 0.25s, transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .track-row-item:active { transform: scale(0.985); }
    .track-row-item.playing { background: linear-gradient(270deg, rgba(204, 51, 51, 0.22), transparent 85%); }
    .track-info { gap: 14px; }
    .track-cover { width: 56px; height: 56px; border-radius: 16px; box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35); overflow: hidden; }
    .track-text b { font-size: 14px; font-weight: 600; }
    .track-text small { margin-top: 4px; font-size: 12px; }
    .track-row-item.playing .track-text b { color: var(--accent-soft); }
    .track-duration { display: none; }
    .track-actions { gap: 0; }
    .row-btn {
      width: 40px; height: 40px; display: grid; place-items: center;
      border: 0; border-radius: 50%; background: transparent;
      color: var(--muted); cursor: pointer; transition: color 0.2s, transform 0.25s;
    }
    .row-btn:active { transform: scale(0.88); }
    .row-btn.active { color: #ff6b6b; }
    .eq { display: flex; align-items: flex-end; gap: 2px; height: 16px; margin: 0 8px; }
    .eq i { width: 3px; border-radius: 2px; background: #ff6b6b; animation: eq 0.9s ease-in-out infinite; }
    .eq i:nth-child(2) { animation-delay: 0.2s; }
    .eq i:nth-child(3) { animation-delay: 0.4s; }
    @keyframes eq { 0%, 100% { height: 4px; } 50% { height: 16px; } }

    .letter-head {
      position: sticky; top: 68px; z-index: 5; scroll-margin-top: 70px;
      padding: 6px 6px; font: 800 13px DM Sans, sans-serif; letter-spacing: 2px;
      color: var(--accent-soft);
      background: color-mix(in srgb, var(--bg) 90%, transparent);
    }

    /* Floating player bar */
    body { padding-bottom: 170px; }
    .player-bar {
      left: 10px; right: 10px; bottom: 10px; border-radius: 28px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: color-mix(in srgb, var(--surface) 80%, transparent);
      -webkit-backdrop-filter: blur(24px) saturate(160%); backdrop-filter: blur(24px) saturate(160%);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.12);
    }
    .mini-cover { border-radius: 14px; overflow: hidden; }
    .toast { bottom: 176px; border-radius: 999px; }
    .sidebar { border-radius: 28px 0 0 28px; }

    @media (min-width: 621px) {
      .track-row-item { grid-template-columns: minmax(0, 1fr) 70px auto !important; }
      .track-duration { display: block; }
      .letter-head { top: 82px; }
    }

    /* Alphabet scrollbar */
    .alpha-rail {
      position: fixed; left: 3px; top: 120px; bottom: 175px; z-index: 40;
      display: flex; flex-direction: column; justify-content: space-between;
      padding: 8px 2px; border-radius: 999px;
      background: rgba(255, 255, 255, 0.08);
      -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
      font: 700 10px/1 DM Sans, sans-serif; user-select: none; touch-action: none;
    }
    .alpha-rail span { display: block; padding: 1px 5px; border-radius: 9px; text-align: center; opacity: 0.85; }
    .alpha-rail span.off { opacity: 0.25; }
    .alpha-rail span.on { background: #cc3333; color: #fff; opacity: 1; }
    .alpha-bubble {
      position: fixed; left: 52px; top: 45%; z-index: 41;
      display: none; place-items: center; width: 76px; height: 76px;
      border-radius: 24px; background: linear-gradient(135deg, #ff6b6b, #8c1c24); color: #fff;
      font: 800 36px/1 DM Sans, sans-serif; box-shadow: 0 18px 44px rgba(0, 0, 0, 0.55);
    }
    .alpha-bubble.show { display: grid; }

    .nova-menu-item {
      width: 100%; min-height: 54px; margin: 4px 0; border: 0; border-radius: 18px;
      background: rgba(255, 255, 255, 0.07); color: inherit; font: inherit; cursor: pointer;
    }
    .nova-menu-item.danger { color: #ff8b8b; }
  `;
  document.head.append(style);

  const dots = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>';

  /* ---------- A to Z order ---------- */
  const letterOf = (name) => {
    const first = (name || '').trim().charAt(0).toUpperCase();
    return /[A-Z]/.test(first) ? first : '#';
  };

  function compare(a, b) {
    const la = letterOf(a.name);
    const lb = letterOf(b.name);
    if (la === '#' && lb !== '#') return 1;
    if (lb === '#' && la !== '#') return -1;
    return a.name.localeCompare(b.name, la === '#' ? 'fa' : 'en', { sensitivity: 'base', numeric: true });
  }

  function sortTracks() {
    const currentId = tracks[currentIndex]?.id;
    tracks.sort(compare);
    if (currentId) currentIndex = tracks.findIndex((t) => t.id === currentId);
  }

  /* ---------- Alphabet rail ---------- */
  const rail = document.createElement('nav');
  rail.className = 'alpha-rail';
  rail.setAttribute('aria-label', 'فهرست حروف');
  rail.innerHTML = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ#'].map((l) => `<span data-l="${l}">${l}</span>`).join('');

  const bubble = document.createElement('div');
  bubble.className = 'alpha-bubble';
  document.body.append(rail, bubble);

  const activeList = () => ['track-list', 'library-list']
    .map((id) => document.getElementById(id))
    .find((el) => el && el.offsetParent !== null);

  function updateRail() {
    const list = activeList();
    rail.style.display = list && list.children.length ? '' : 'none';
    if (!list) return;
    const present = new Set([...list.children].map((row) => row.dataset.letter));
    rail.querySelectorAll('span').forEach((s) => s.classList.toggle('off', !present.has(s.dataset.l)));
  }

  let hideBubble;
  function jump(letter) {
    const list = activeList();
    const target = list && [...list.children].find((r) => r.dataset.letter === letter);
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
  document.addEventListener('click', (e) => { if (e.target.closest('.nav-item')) setTimeout(updateRail, 50); });

  /* ---------- Rows ---------- */
  const hueOf = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

  const baseRenderList = renderList;
  renderList = function (container, list) {
    baseRenderList(container, list);
    const rows = [...container.children];
    let lastLetter = '';

    rows.forEach((row, i) => {
      const track = list[i];
      if (!track) return;
      const letter = letterOf(track.name);
      row.dataset.letter = letter;

      // Each song without a cover gets its own color
      const cover = row.querySelector('.track-cover');
      if (cover && !cover.querySelector('img')) {
        const hue = hueOf(track.name);
        cover.style.background = `linear-gradient(145deg, hsl(${hue} 55% 40%), hsl(${(hue + 45) % 360} 50% 16%))`;
      }

      const actions = row.querySelector('.track-actions');
      const queueBtn = actions.querySelector('.row-add:not(.row-fav):not(.row-cover)');
      const coverBtn = actions.querySelector('.row-cover');
      const removeBtn = actions.querySelector('.row-remove');
      [queueBtn, coverBtn, removeBtn].forEach((b) => { if (b) b.hidden = true; });

      // The old .row-add class draws an extra plus sign, so the heart gets its own class
      const fav = actions.querySelector('.row-fav');
      if (fav) fav.className = 'row-btn row-fav' + (fav.classList.contains('active') ? ' active' : '');

      if (row.classList.contains('playing')) {
        const eq = document.createElement('span');
        eq.className = 'eq';
        eq.innerHTML = '<i></i><i></i><i></i>';
        actions.prepend(eq);
      }

      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'row-btn row-menu';
      more.setAttribute('aria-label', 'گزینه‌ها');
      more.innerHTML = dots;
      more.addEventListener('click', (e) => {
        e.stopPropagation();
        openMenu(track, [
          ['افزودن به صف پخش', () => queueBtn?.click()],
          ['تغییر کاور', () => coverBtn?.click()],
          ...(isNative ? [] : [['حذف از کتابخانه', () => removeBtn?.click(), true]])
        ]);
      });
      actions.append(more);

      // A sticky letter heading before the first song of each letter
      if (letter !== lastLetter) {
        const head = document.createElement('div');
        head.className = 'letter-head';
        head.dataset.letter = letter;
        head.textContent = letter;
        row.before(head);
        lastLetter = letter;
      }
    });
  };

  function openMenu(track, items) {
    const sheet = document.createElement('div');
    sheet.className = 'nova-access';
    const card = document.createElement('div');
    card.className = 'nova-access-card';
    card.innerHTML = '<h2 style="font-size:1.05rem"></h2>';
    card.querySelector('h2').textContent = track.name;
    items.forEach(([label, action, danger]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nova-menu-item' + (danger ? ' danger' : '');
      b.textContent = label;
      b.onclick = () => { sheet.remove(); action(); };
      card.append(b);
    });
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'nova-access-skip';
    cancel.textContent = 'بستن';
    cancel.onclick = () => sheet.remove();
    card.append(cancel);
    sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.remove(); });
    sheet.append(card);
    document.body.append(sheet);
  }

  /* ---------- Shuffle button and render hook ---------- */
  ['view-home', 'view-library'].forEach((id) => {
    const heading = document.querySelector(`#${id} .section-heading`);
    if (!heading) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'shuffle-all';
    button.innerHTML = '<i><svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10-6.5z"/></svg></i> پخش تصادفی';
    button.addEventListener('click', () => {
      if (!tracks.length) { notify('هنوز آهنگی نیست.'); return; }
      queue = tracks.map((t) => t.id);
      if (!shuffle) setShuffle();
      saveSettings();
      playTrack(Math.floor(Math.random() * tracks.length));
    });
    heading.after(button);
  });

  if (isNative) {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'folder-button';
    retry.textContent = 'اسکن دوبارهٔ گوشی';
    retry.addEventListener('click', () => importAndroidLibrary());
    document.getElementById('empty-state')?.append(retry);
  }

  const baseRender = render;
  render = function () {
    sortTracks();
    baseRender();
    updateRail();
  };

  render();
})();
