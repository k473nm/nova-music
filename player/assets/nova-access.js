// NOVA native bridge, loaded after player.js:
//  - Android: quick library import with song details, covers from the phone, in-app update banner
//  - Windows desktop: the same list-style library (files stay on disk, nothing is copied into the
//    browser), covers from the files, live folder watching, system media panel and update banner
//  - web / installed web app: a first-run sheet that asks for music access

(() => {
  const isAndroidApp = window.Capacitor?.getPlatform?.() === 'android';
  const isDesktopApp = Boolean(window.NOVA_DESKTOP?.supported);

  if (isAndroidApp) startAndroid();
  else if (isDesktopApp) startDesktop();
  else window.addEventListener('load', () => setTimeout(maybeAskForAccess, 1500));

  let busy = false;
  let lastScan = 0;

  /* ---------- One adapter for both native apps ---------- */

  function nativeAdapter() {
    if (isAndroidApp) {
      return {
        platform: 'android',
        async scan() {
          const { tracks: found } = await window.NOVA_ANDROID_LIBRARY.scan();
          return (found || []).map((item) => ({
            id: String(item.id),
            file: item.name || 'audio-' + item.id,
            title: item.title || '',
            artist: item.artist && item.artist !== '<unknown>' ? item.artist : '',
            album: item.album && item.album !== '<unknown>' ? item.album : '',
            duration: (Number(item.duration) || 0) / 1000,
            size: Number(item.size) || 0,
            added: (Number(item.added) || Number(item.modified) || 0) * 1000
          }));
        },
        async openUrl(sourceId) {
          const copy = await window.NOVA_ANDROID_LIBRARY.copy(sourceId);
          return window.Capacitor.convertFileSrc(copy.path);
        }
      };
    }

    // Desktop: give the shared library code the same small bridge the phone has
    window.NOVA_ANDROID_LIBRARY = {
      supported: () => true,
      scan: async () => {
        const result = await window.NOVA_DESKTOP.scan();
        return { native: true, tracks: result.tracks || [] };
      },
      copy: async (id) => ({ id: String(id), name: '', path: 'nova-audio://track/' + id }),
      thumbnail: (id, size = 256) => window.NOVA_DESKTOP.thumbnail(String(id), size),
      watch: async (onChange) => window.NOVA_DESKTOP.onLibraryChanged(onChange)
    };

    return {
      platform: 'desktop',
      async scan() {
        const result = await window.NOVA_DESKTOP.scan();
        return (result.tracks || []).map((item) => ({
          id: String(item.id),
          file: item.name,
          title: item.name,
          artist: '',
          album: '',
          duration: 0,
          size: Number(item.size) || 0,
          added: Number(item.added) || Number(item.modified) || 0
        }));
      },
      async openUrl(sourceId) {
        return 'nova-audio://track/' + sourceId;
      }
    };
  }

  const adapter = nativeAdapter();

  /* ---------- Native library import: list entries, copy only when played ---------- */

  async function importNativeLibrary() {
    if (busy) return;
    // Files change in bursts; one scan in a few seconds is enough
    if (tracks.length && Date.now() - lastScan < 6000) return;
    busy = true;
    const firstRun = !tracks.length;
    try {
      if (firstRun) notify(isDesktopApp ? 'در حال فهرست‌کردن موسیقی‌های کامپیوتر…' : 'در حال فهرست‌کردن موسیقی‌های گوشی…');
      const found = await adapter.scan();
      const alive = new Set(found.map((item) => item.id));
      const bySource = new Map(tracks.filter((t) => t.sourceId).map((t) => [t.sourceId, t]));
      const fresh = [];
      let changed = false;

      for (const item of found) {
        const known = bySource.get(item.id);
        const details = { added: item.added, album: item.album, size: item.size, file: item.file };
        if (known) {
          if (window.NOVA_META?.set(known.id, details)) changed = true;
          continue;
        }
        fresh.push({
          id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
          sourceId: item.id,
          name: item.title || trackName(item.file),
          fileName: item.artist || item.file,
          blob: new Blob([]),
          duration: item.duration || 0,
          url: '',
          details
        });
      }

      // Songs deleted from the device leave the library too
      let removed = 0;
      if (found.length) {
        const gone = tracks.filter((t) => t.sourceId && !alive.has(t.sourceId));
        if (gone.length) {
          const ids = new Set(gone.map((t) => t.id));
          await storeRecord('tracks', 'readwrite', (store) => gone.forEach((t) => store.delete(t.id)));
          for (let i = tracks.length - 1; i >= 0; i--) if (ids.has(tracks[i].id)) tracks.splice(i, 1);
          queue = queue.filter((id) => !ids.has(id));
          ids.forEach((id) => favorites.delete(id));
          removed = gone.length;
        }
      }

      // Old versions stored whole songs inside the app, which made it slow to open.
      // The files are still on disk, so they become plain list entries again.
      const playingId = tracks[currentIndex]?.id;
      const heavy = tracks.filter((t) => t.sourceId && alive.has(t.sourceId) && t.blob?.size > 0 && t.id !== playingId);
      if (heavy.length) {
        await storeRecord('tracks', 'readwrite', (store) => {
          heavy.forEach((t) => store.put({
            id: t.id, sourceId: t.sourceId, name: t.name, fileName: t.fileName,
            blob: new Blob([]), duration: t.duration, lyrics: t.lyrics || ''
          }));
        });
        heavy.forEach((t) => { if (t.url) URL.revokeObjectURL(t.url); t.blob = new Blob([]); t.url = ''; t.ready = false; });
      }

      if (fresh.length) {
        await storeRecord('tracks', 'readwrite', (store) => {
          fresh.forEach((t) => store.put({
            id: t.id, sourceId: t.sourceId, name: t.name, fileName: t.fileName,
            blob: t.blob, duration: t.duration, lyrics: ''
          }));
        });
        fresh.forEach((t) => window.NOVA_META?.set(t.id, t.details));
        tracks.push(...fresh);
        fresh.forEach((t) => { if (!queue.includes(t.id)) queue.push(t.id); });
      }

      // Draw the list again only when something really changed
      if (fresh.length || removed || changed || heavy.length) {
        await saveSettings();
        render();
      }

      // Desktop files do not carry their length in the file list, so read it in the background
      if (isDesktopApp && fresh.length) probeDurations(fresh);

      if (fresh.length) notify(faNumber(fresh.length) + ' آهنگ تازه وارد کتابخانه شد.');
      else if (!found.length && firstRun) notify(isDesktopApp ? 'در پوشه‌های موسیقی فایلی پیدا نشد.' : 'در کتابخانهٔ صوتی گوشی فایلی پیدا نشد.');
    } catch (error) {
      notify(error?.message || (isDesktopApp ? 'خواندن پوشه‌های موسیقی کامپیوتر انجام نشد.' : 'دسترسی به کتابخانهٔ صوتی انجام نشد.'));
    } finally {
      lastScan = Date.now();
      busy = false;
    }
  }

  importAndroidLibrary = importNativeLibrary;
  if (isDesktopApp) importDesktopLibrary = importNativeLibrary;

  // Manual refresh for the sync panel and the empty-state button
  window.NOVA_REFRESH_LIBRARY = () => { lastScan = 0; return importNativeLibrary(); };

  // Songs saved as a list entry are opened from the device at the moment they play
  const originalPlay = playTrack;
  playTrack = async function (index) {
    const track = tracks[index];
    if (track?.sourceId && track.blob.size === 0 && !track.ready) {
      try {
        notify('در حال آماده‌سازی آهنگ…');
        track.url = await adapter.openUrl(track.sourceId);
        track.ready = true;
      } catch (error) {
        notify(isDesktopApp ? 'این فایل دیگر روی کامپیوتر نیست.' : 'این آهنگ دیگر در گوشی نیست.');
        return;
      }
    }
    return originalPlay(index);
  };

  function probeDurations(list) {
    const pending = [...list];
    const worker = async () => {
      while (pending.length) {
        const track = pending.shift();
        await new Promise((resolve) => {
          const probe = new Audio();
          probe.preload = 'metadata';
          let done = false;
          const finish = () => { if (done) return; done = true; probe.removeAttribute('src'); try { probe.load(); } catch (e) { /* nothing */ } resolve(); };
          probe.addEventListener('loadedmetadata', async () => {
            if (Number.isFinite(probe.duration) && probe.duration > 0) {
              track.duration = probe.duration;
              await saveTrack(track).catch(() => {});
              render();
            }
            finish();
          }, { once: true });
          probe.addEventListener('error', finish, { once: true });
          probe.src = 'nova-audio://track/' + track.sourceId;
          setTimeout(finish, 9000);
        });
      }
    };
    Promise.all([worker(), worker(), worker()]).catch(() => {});
  }

  /* ---------- Android start ---------- */

  function startAndroid() {
    window.addEventListener('load', () => {
      setTimeout(() => { lastScan = 0; importNativeLibrary(); }, 1200);
      setTimeout(checkForUpdate, 3000);
    });
  }

  /* ---------- Windows desktop start ---------- */

  function startDesktop() {
    // Folder changes (new files, deleted files, renamed files) refresh the library
    let changeTimer;
    window.NOVA_DESKTOP.onLibraryChanged(() => {
      clearTimeout(changeTimer);
      changeTimer = setTimeout(() => { lastScan = 0; importNativeLibrary(); }, 1500);
    });

    // The website link opens in the normal browser, not inside the app window
    const siteLink = document.querySelector('.sidebar-bottom a');
    if (siteLink) {
      siteLink.href = 'https://k473nm.github.io/nova-music/';
      siteLink.target = '_blank';
      siteLink.rel = 'noreferrer';
    }

    // Add music folders at any time
    const addFolder = document.createElement('button');
    addFolder.type = 'button';
    addFolder.className = 'nav-item nova-folder-add';
    addFolder.innerHTML = '<span>＋</span> افزودن پوشهٔ موسیقی';
    addFolder.addEventListener('click', async () => {
      try {
        const result = await window.NOVA_DESKTOP.chooseFolder();
        if (result.canceled) return;
        lastScan = 0;
        await importNativeLibrary();
        notify('پوشه‌ها اسکن شدند و موسیقی‌های تازه اضافه شدند.');
      } catch (error) {
        notify('انتخاب پوشهٔ موسیقی انجام نشد.');
      }
    });
    document.querySelector('.side-nav')?.append(addFolder);

    window.addEventListener('load', () => {
      const empty = document.getElementById('empty-state');
      const retry = empty?.querySelector('.folder-button');
      if (retry) retry.textContent = 'اسکن دوبارهٔ پوشه‌ها';

      const choose = document.createElement('button');
      choose.type = 'button';
      choose.className = 'folder-button';
      choose.style.marginTop = '10px';
      choose.textContent = 'انتخاب پوشهٔ موسیقی';
      choose.addEventListener('click', () => addFolder.click());
      empty?.append(choose);

      setTimeout(() => {
        if (!tracks.length) { lastScan = 0; importNativeLibrary(); }
      }, 800);
      setTimeout(checkForUpdate, 3000);
    });

    // Windows media panel and media keys: title, artist and cover of the playing song
    let artCache = new Map();
    const paintSession = async () => {
      const track = tracks[currentIndex];
      if (!track || !('mediaSession' in navigator)) return;
      try {
        let art = artCache.get(track.id);
        if (art === undefined) {
          art = await window.NOVA_DESKTOP.thumbnail(String(track.sourceId), 512).catch(() => '');
          artCache.set(track.id, art);
          if (artCache.size > 30) artCache = new Map([...artCache].slice(-15));
        }
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.name,
          artist: track.fileName && !/\.[a-z0-9]{2,5}$/i.test(track.fileName) ? track.fileName : 'NOVA Music',
          album: window.NOVA_META?.data?.[track.id]?.album || 'NOVA Music',
          artwork: art ? [{ src: art, sizes: '512x512', type: art.startsWith('data:image/png') ? 'image/png' : 'image/jpeg' }] : []
        });
      } catch (error) {
        // the system panel still shows the title
      }
    };
    audio.addEventListener('play', () => setTimeout(paintSession, 60));
    audio.addEventListener('loadedmetadata', () => setTimeout(paintSession, 150));
  }

  /* ---------- In-app update banner (Android APK and Windows installer) ---------- */

  async function checkForUpdate() {
    try {
      let mine;
      let latest;
      let asset;
      let label;

      if (isAndroidApp) {
        mine = (await (await fetch('build.json', { cache: 'no-store' })).json()).build;
        const release = await (await fetch('https://api.github.com/repos/k473nm/nova-music/releases/tags/latest')).json();
        latest = Number((/build\s+(\d+)/.exec(release.body || '') || [])[1]);
        asset = (release.assets || []).find((a) => a.name.endsWith('.apk'));
        label = 'نسخهٔ جدید NOVA آماده است';
      } else {
        mine = Number(await window.NOVA_DESKTOP.build()) || 0;
        const release = await (await fetch('https://api.github.com/repos/k473nm/nova-music/releases/tags/windows-latest')).json();
        latest = Number((/build\s+(\d+)/.exec(release.body || '') || [])[1]);
        asset = (release.assets || []).find((a) => /\.exe$/i.test(a.name));
        label = 'نسخهٔ جدید NOVA برای ویندوز آماده است';
      }
      if (!asset || !(latest > mine)) return;

      const banner = document.createElement('div');
      banner.className = 'nova-update';
      banner.style.cssText = 'position:fixed;inset:auto 12px 96px 12px;z-index:90;display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:20px;color:#fff;background:linear-gradient(120deg,#cc3333,#7d1520);box-shadow:0 20px 50px rgba(0,0,0,.5)';
      banner.innerHTML = '<b style="flex:1">' + label + '</b><button type="button" class="go" style="min-height:40px;padding:0 16px;border:0;border-radius:99px;background:#fff;color:#7d1520;font:inherit;font-weight:700">بروزرسانی</button><button type="button" class="no" style="min-height:40px;border:0;background:none;color:inherit;font:inherit">بعداً</button>';
      banner.querySelector('.go').onclick = () => {
        if (isDesktopApp) window.NOVA_DESKTOP.openExternal(asset.browser_download_url);
        else location.href = asset.browser_download_url;
      };
      banner.querySelector('.no').onclick = () => banner.remove();
      document.body.append(banner);
    } catch (error) {
      // No network or no release yet; try again next time the app opens
    }
  }

  /* ---------- Web: ask for music access on the first visit ---------- */

  function maybeAskForAccess() {
    const ASKED = 'nova-access-asked';
    const empty = !document.getElementById('empty-state')?.hidden;
    if (!empty || localStorage.getItem(ASKED) || sessionStorage.getItem(ASKED)) return;
    // The account window is open: wait and ask again after it closes
    if (document.querySelector('.na-overlay')) {
      setTimeout(maybeAskForAccess, 1500);
      return;
    }

    const phone = /Android/i.test(navigator.userAgent);
    const folders = 'showDirectoryPicker' in window && !phone;
    const hint = phone
      ? 'در پنجرهٔ بعدی بخش «صوت» را باز کن، همهٔ آهنگ‌ها را انتخاب کن و تأیید بزن. برای اسکن خودکار کل حافظه، نسخهٔ APK را نصب کن.'
      : 'پوشهٔ موسیقی را انتخاب کن؛ زیرپوشه‌ها هم اضافه می‌شوند.';

    const sheet = document.createElement('div');
    sheet.className = 'nova-access';
    sheet.innerHTML = `
      <div class="nova-access-card" role="dialog" aria-modal="true" aria-labelledby="nova-access-title">
        <div class="nova-access-icon">♫</div>
        <h2 id="nova-access-title">به موسیقی‌هایت دسترسی بده</h2>
        <p>NOVA فقط فایل‌هایی را می‌خواند که تو انتخاب کنی؛ همه روی همین دستگاه می‌مانند.</p>
        <button class="nova-access-main" type="button">انتخاب همهٔ موسیقی‌ها</button>
        <small>${hint}</small>
        <button class="nova-access-skip" type="button">بعداً</button>
      </div>`;

    sheet.querySelector('.nova-access-main').onclick = () => {
      localStorage.setItem(ASKED, '1');
      sheet.remove();
      document.getElementById(folders ? 'folder-button' : 'file-input').click();
    };
    sheet.querySelector('.nova-access-skip').onclick = () => {
      sessionStorage.setItem(ASKED, '1');
      sheet.remove();
    };
    document.body.append(sheet);
  }
})();
