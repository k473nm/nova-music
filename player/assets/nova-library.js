// NOVA library view: a plain music-player layout.
//  - Removes the "add music" UI inside the apps (they scan on their own)
//  - Sorts songs A to Z and adds an alphabet scrollbar on the left
//  - Moves row actions into a three-dot menu

(() => {
  const isNative = window.Capacitor?.getPlatform?.() === 'android' || Boolean(window.NOVA_DESKTOP?.supported);
  if (isNative) document.body.classList.add('native-app');

  const style = document.createElement('style');
  style.textContent = `
    /* Elements with the hidden attribute must stay hidden */
    [hidden] { display: none !important; }
    .table-head { display: none !important; }

    body.native-app .welcome-row,
    body.native-app .quick-note,
    body.native-app .empty-state .outline-button,
    body.native-app .empty-state small { display: none !important; }

    .track-row-item { scroll-margin-top: 130px; }

    .shuffle-all {
      display: flex; align-items: center; gap: 10px;
      min-height: 48px; padding: 0 18px 0 8px; margin: 0 0 12px;
      border: 0; border-radius: 999px; cursor: pointer;
      background: linear-gradient(120deg, var(--pr, #cc3333), #7d1520);
      color: #fff; font: inherit; font-weight: 700;
      box-shadow: 0 10px 26px rgba(204, 51, 51, 0.35);
    }
    .shuffle-all i {
      display: grid; place-items: center; width: 34px; height: 34px;
      border-radius: 50%; background: #fff; color: #7d1520;
    }

    .alpha-rail {
      position: fixed; left: 2px; top: 130px; bottom: 150px; z-index: 40;
      display: flex; flex-direction: column; justify-content: space-between;
      padding: 6px 2px; border-radius: 999px;
      background: rgba(255, 255, 255, 0.07);
      -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px);
      font: 700 10px/1 DM Sans, sans-serif; user-select: none; touch-action: none;
    }
    .alpha-rail span { display: block; padding: 1px 5px; border-radius: 9px; text-align: center; opacity: 0.85; }
    .alpha-rail span.off { opacity: 0.25; }
    .alpha-rail span.on { background: var(--pr, #cc3333); color: #fff; opacity: 1; }

    .alpha-bubble {
      position: fixed; left: 50px; top: 45%; z-index: 41;
      display: none; place-items: center; width: 72px; height: 72px;
      border-radius: 22px; background: var(--pr, #cc3333); color: #fff;
      font: 800 34px/1 DM Sans, sans-serif; box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
    }
    .alpha-bubble.show { display: grid; }

    .row-menu { background: none; border: 0; color: inherit; min-width: 40px; min-height: 40px; }
    .nova-menu-item {
      width: 100%; min-height: 52px; margin: 4px 0; border: 0; border-radius: 16px;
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
    const row = list && [...list.children].find((r) => r.dataset.letter === letter);
    rail.querySelectorAll('span').forEach((s) => s.classList.toggle('on', s.dataset.l === letter));
    bubble.textContent = letter;
    bubble.classList.add('show');
    clearTimeout(hideBubble);
    hideBubble = setTimeout(() => {
      bubble.classList.remove('show');
      rail.querySelectorAll('span.on').forEach((s) => s.classList.remove('on'));
    }, 700);
    if (row) row.scrollIntoView({ block: 'start' });
  }

  const letterAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-l]')?.dataset.l;
  let scrubbing = false;
  rail.addEventListener('pointerdown', (e) => { scrubbing = true; rail.setPointerCapture(e.pointerId); const l = letterAt(e); if (l) jump(l); });
  rail.addEventListener('pointermove', (e) => { if (!scrubbing) return; const l = letterAt(e); if (l) jump(l); });
  rail.addEventListener('pointerup', () => { scrubbing = false; });
  rail.addEventListener('pointercancel', () => { scrubbing = false; });
  document.addEventListener('click', (e) => { if (e.target.closest('.nav-item')) setTimeout(updateRail, 50); });

  /* ---------- Row menu ---------- */
  const baseRenderList = renderList;
  renderList = function (container, list) {
    baseRenderList(container, list);
    [...container.children].forEach((row, i) => {
      const track = list[i];
      if (!track) return;
      row.dataset.letter = letterOf(track.name);

      const queueBtn = row.querySelector('.row-add:not(.row-fav):not(.row-cover)');
      const coverBtn = row.querySelector('.row-cover');
      const removeBtn = row.querySelector('.row-remove');
      [queueBtn, coverBtn, removeBtn].forEach((b) => { if (b) b.hidden = true; });

      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'row-add row-menu';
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
      row.querySelector('.track-actions').append(more);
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
    button.innerHTML = '<i><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10-6.5z"/></svg></i> پخش تصادفی';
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
