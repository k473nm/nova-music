// NOVA extras: cover art for every song, a Favorites playlist, and a cleaner icon set.
// Loaded after player.js; it wraps render functions instead of editing them.

(() => {
  const $$ = (selector) => document.querySelector(selector);
  const covers = new Map(); // track id -> image URL

  /* ---------- Icons ---------- */
  const ICONS = {
    home: '<path d="M3 11 12 3l9 8M5 9.5V21h14V9.5M10 21v-6h4v6"/>',
    library: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    queue: '<path d="M4 6h16M4 12h10M4 18h7M17 15l4 3-4 3z"/>',
    favorites: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    volume: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'
  };

  const icon = (name, size = 20, filled = false) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

  const put = (selector, name, size) => {
    document.querySelectorAll(selector).forEach((el) => { el.innerHTML = icon(name, size); });
  };

  function applyStaticIcons() {
    document.querySelectorAll('.nav-item span').forEach((span) => {
      const view = span.parentElement.dataset.view;
      if (ICONS[view]) span.innerHTML = icon(view);
    });
    put('#theme-toggle', 'sun');
    put('.search-box > span', 'search', 18);
    put('#mobile-menu', 'menu');
    put('#close-now-playing', 'down');
    put('#expanded-queue', 'queue');
    put('.add-music > span', 'plus', 18);
    put('#lyrics-close', 'close');
    put('.volume-area > span', 'volume', 18);
  }

  // Hearts are text in player.js, so they are redrawn with a CSS mask
  const heart = (fill) => `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z' fill='${fill}' stroke='black' stroke-width='1.8' stroke-linejoin='round'/></svg>")`;

  const style = document.createElement('style');
  style.textContent = `
    .heart-button { font-size: 0 !important; }
    .heart-button::before {
      content: '';
      display: block;
      width: 24px;
      height: 24px;
      margin: auto;
      background: currentColor;
      -webkit-mask: ${heart('none')} center / contain no-repeat;
      mask: ${heart('none')} center / contain no-repeat;
      transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .heart-button.active { color: #ff6b6b; }
    .heart-button.active::before {
      -webkit-mask-image: ${heart('black')};
      mask-image: ${heart('black')};
      transform: scale(1.15);
    }
    .row-fav.active { color: #ff6b6b; }
    .track-cover { overflow: hidden; display: grid; place-items: center; }
  `;
  document.head.append(style);

  /* ---------- Cover art ---------- */
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = 'image/*';
  picker.hidden = true;
  document.body.append(picker);
  let coverTarget = null;

  function chooseCover(trackId) {
    coverTarget = trackId;
    picker.click();
  }

  // Shrink big photos so covers stay small in storage
  function shrink(file) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const url = URL.createObjectURL(file);
      image.onload = () => {
        const scale = Math.min(1, 640 / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('cover'))), 'image/jpeg', 0.86);
      };
      image.onerror = reject;
      image.src = url;
    });
  }

  function rememberCover(id, blob) {
    if (covers.has(id)) URL.revokeObjectURL(covers.get(id));
    covers.set(id, URL.createObjectURL(blob));
  }

  picker.addEventListener('change', async () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file || !coverTarget) return;
    try {
      const blob = await shrink(file);
      await storeRecord('settings', 'readwrite', (store) => store.put({ key: 'cover:' + coverTarget, blob }));
      rememberCover(coverTarget, blob);
      render();
      notify('کاور ذخیره شد.');
    } catch (error) {
      notify('ذخیرهٔ کاور انجام نشد.');
    }
  });

  async function loadCovers() {
    for (let attempt = 0; attempt < 30 && !db; attempt++) await new Promise((r) => setTimeout(r, 300));
    if (!db) return;
    const records = await storeRecord('settings', 'readonly', (store) => store.getAll());
    records.filter((r) => String(r.key).startsWith('cover:')).forEach((r) => rememberCover(r.key.slice(6), r.blob));
    render();
  }

  function paintNowPlaying() {
    const track = tracks[currentIndex];
    const url = track && covers.get(track.id);
    [['#expanded-cover', 64], ['#mini-cover', 22]].forEach(([selector, size]) => {
      const box = $$(selector);
      if (!box) return;
      if (url) {
        box.innerHTML = '';
        box.style.background = `url(${url}) center / cover no-repeat`;
      } else {
        box.style.background = '';
        box.innerHTML = icon('library', size);
      }
    });
  }

  /* ---------- Song rows ---------- */
  const baseRenderList = renderList;
  renderList = function (container, list) {
    baseRenderList(container, list);
    [...container.children].forEach((row, i) => decorate(row, list[i]));
  };

  function decorate(row, track) {
    if (!track) return;
    const cover = row.querySelector('.track-cover');
    const url = covers.get(track.id);
    if (url) {
      cover.innerHTML = `<img src="${url}" alt="" style="width:100%;height:100%;object-fit:cover">`;
    } else {
      cover.innerHTML = icon('library', 20);
    }

    const actions = row.querySelector('.track-actions');
    actions.querySelector('.row-add').innerHTML = icon('plus', 18);
    actions.querySelector('.row-remove').innerHTML = icon('close', 18);

    const fav = document.createElement('button');
    fav.type = 'button';
    fav.className = 'row-add row-fav' + (favorites.has(track.id) ? ' active' : '');
    fav.setAttribute('aria-label', 'علاقه‌مندی‌ها');
    fav.innerHTML = icon('favorites', 18, favorites.has(track.id));
    fav.addEventListener('click', (event) => { event.stopPropagation(); toggleFavoriteById(track.id); });

    const camera = document.createElement('button');
    camera.type = 'button';
    camera.className = 'row-add row-cover';
    camera.setAttribute('aria-label', 'کاور آهنگ');
    camera.innerHTML = icon('camera', 18);
    camera.addEventListener('click', (event) => { event.stopPropagation(); chooseCover(track.id); });

    actions.prepend(fav, camera);
  }

  /* ---------- Favorites playlist ---------- */
  function toggleFavoriteById(id) {
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    saveSettings();
    const current = tracks[currentIndex];
    if (current) {
      ['favorite-button', 'expanded-favorite'].forEach((buttonId) => {
        document.getElementById(buttonId).classList.toggle('active', favorites.has(current.id));
      });
    }
    render();
  }

  function buildFavoritesView() {
    const nav = $$('.side-nav');
    const button = document.createElement('button');
    button.className = 'nav-item';
    button.dataset.view = 'favorites';
    button.innerHTML = `<span>${icon('favorites')}</span> علاقه‌مندی‌ها`;
    nav.append(button);

    const view = document.createElement('section');
    view.className = 'view';
    view.id = 'view-favorites';
    view.innerHTML = `
      <div class="section-heading">
        <div><span class="overline">YOUR FAVORITES</span><h2>علاقه‌مندی‌ها</h2></div>
        <span class="count" id="favorites-count">۰ آهنگ</span>
      </div>
      <div style="margin:0 0 14px"><button class="folder-button" id="play-favorites" type="button">پخش همهٔ علاقه‌مندی‌ها</button></div>
      <div class="track-table-wrap">
        <div class="table-head"><span>عنوان</span><span>مدت</span><span>عملیات</span></div>
        <div id="favorites-list" class="track-list"></div>
      </div>
      <div class="library-empty" id="favorites-empty">با زدن قلب کنار هر آهنگ، آن را این‌جا جمع کن.</div>`;
    document.getElementById('view-queue').after(view);

    button.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach((item) => item.classList.toggle('active', item === button));
      document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v === view));
      document.getElementById('view-title').textContent = 'علاقه‌مندی‌ها';
      document.getElementById('sidebar').classList.remove('open');
    });

    document.getElementById('play-favorites').addEventListener('click', () => {
      const list = tracks.filter((t) => favorites.has(t.id));
      if (!list.length) return;
      queue = list.map((t) => t.id);
      saveSettings();
      playTrack(tracks.findIndex((t) => t.id === list[0].id));
      openNowPlaying();
    });
  }

  function renderFavorites() {
    const list = tracks.filter((t) => favorites.has(t.id));
    renderList(document.getElementById('favorites-list'), list);
    document.getElementById('favorites-count').textContent = faNumber(list.length) + ' آهنگ';
    document.getElementById('favorites-empty').hidden = list.length > 0;
    document.getElementById('play-favorites').hidden = list.length === 0;
  }

  const baseRender = render;
  render = function () {
    baseRender();
    renderFavorites();
    paintNowPlaying();
  };

  /* ---------- Start ---------- */
  applyStaticIcons();
  buildFavoritesView();

  // The player-bar hearts already toggle; refresh the lists after them
  ['favorite-button', 'expanded-favorite'].forEach((id) => {
    document.getElementById(id).addEventListener('click', () => setTimeout(render, 0));
  });

  // A cover button inside the full-screen player
  const coverButton = document.createElement('button');
  coverButton.type = 'button';
  coverButton.className = 'lyrics-button';
  coverButton.innerHTML = icon('camera', 16) + ' کاور';
  coverButton.addEventListener('click', () => {
    const track = tracks[currentIndex];
    if (track) chooseCover(track.id);
    else notify('ابتدا یک آهنگ پخش کن.');
  });
  $$('.expanded-track-actions').prepend(coverButton);

  audio.addEventListener('loadedmetadata', paintNowPlaying);
  window.addEventListener('load', loadCovers);
  render();
})();
