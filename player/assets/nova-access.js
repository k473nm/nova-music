// NOVA extras, loaded after player.js:
//  - Android app: quick library import with song details, plus an in-app update banner
//  - web / installed web app: a first-run sheet that asks for music access

(() => {
  const isAndroidApp = window.Capacitor?.getPlatform?.() === 'android';
  const isDesktopApp = Boolean(window.NOVA_DESKTOP?.supported);

  if (isAndroidApp) {
    patchAndroid();
    window.addEventListener('load', () => {
      setTimeout(() => importAndroidLibrary(), 1200);
      setTimeout(checkForUpdate, 3000);
    });
  } else if (!isDesktopApp) {
    window.addEventListener('load', () => setTimeout(maybeAskForAccess, 1500));
  }

  /* ---------- Android: import every song, copy only when played ---------- */
  function patchAndroid() {
    let busy = false;
    let lastScan = 0;

    const detailsOf = (item) => ({
      added: (Number(item.added) || Number(item.modified) || 0) * 1000,
      album: item.album && item.album !== '<unknown>' ? item.album : '',
      size: Number(item.size) || 0
    });

    importAndroidLibrary = async function () {
      const api = window.NOVA_ANDROID_LIBRARY;
      if (busy || !api?.scan) return;
      // The phone reports a change for almost any file; one scan in a few seconds is enough
      if (tracks.length && Date.now() - lastScan < 8000) return;
      busy = true;
      const firstRun = !tracks.length;
      try {
        if (firstRun) notify('در حال فهرست‌کردن موسیقی‌های گوشی…');
        const { tracks: found } = await api.scan();
        const alive = new Set(found.map((i) => String(i.id)));
        const bySource = new Map(tracks.filter((t) => t.sourceId).map((t) => [t.sourceId, t]));
        const fresh = [];
        let changed = false;

        for (const item of found) {
          const sourceId = String(item.id);
          const known = bySource.get(sourceId);
          if (known) {
            if (window.NOVA_META?.set(known.id, detailsOf(item))) changed = true;
            continue;
          }
          const file = item.name || 'audio-' + sourceId;
          const artist = item.artist && item.artist !== '<unknown>' ? item.artist : '';
          fresh.push({
            id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
            sourceId,
            name: item.title || trackName(file),
            fileName: artist || file,
            blob: new Blob([]),
            duration: (Number(item.duration) || 0) / 1000,
            url: '',
            details: detailsOf(item)
          });
        }

        // Songs deleted from the phone leave the library too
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
        // The files are still on the phone, so they become plain list entries.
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
          fresh.forEach((t) => queue.push(t.id));
        }

        // Draw the list again only when something really changed
        if (fresh.length || removed || changed || heavy.length) {
          await saveSettings();
          render();
        }

        if (fresh.length) notify(faNumber(fresh.length) + ' آهنگ تازه وارد کتابخانه شد.');
        else if (!found.length) notify('در کتابخانهٔ صوتی گوشی فایلی پیدا نشد.');
      } catch (error) {
        notify(error?.message || 'دسترسی به کتابخانهٔ صوتی انجام نشد.');
      } finally {
        lastScan = Date.now();
        busy = false;
      }
    };

    // Songs saved as a list entry are copied from the phone at the moment they play
    const originalPlay = playTrack;
    playTrack = async function (index) {
      const track = tracks[index];
      if (track?.sourceId && track.blob.size === 0 && !track.ready) {
        try {
          notify('در حال آماده‌سازی آهنگ…');
          const copy = await window.NOVA_ANDROID_LIBRARY.copy(track.sourceId);
          track.url = window.Capacitor.convertFileSrc(copy.path);
          track.ready = true;
        } catch (error) {
          notify('این آهنگ دیگر در گوشی نیست.');
          return;
        }
      }
      return originalPlay(index);
    };
  }

  /* ---------- Android: in-app update banner ---------- */
  async function checkForUpdate() {
    try {
      const mine = (await (await fetch('build.json', { cache: 'no-store' })).json()).build;
      const release = await (await fetch('https://api.github.com/repos/k473nm/nova-music/releases/tags/latest')).json();
      const latest = Number((/build\s+(\d+)/.exec(release.body || '') || [])[1]);
      const apk = (release.assets || []).find((a) => a.name.endsWith('.apk'));
      if (!apk || !(latest > mine)) return;

      const banner = document.createElement('div');
      banner.className = 'nova-update';
      banner.style.cssText = 'position:fixed;inset:auto 12px 96px 12px;z-index:90;display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:20px;color:#fff;background:linear-gradient(120deg,#cc3333,#7d1520);box-shadow:0 20px 50px rgba(0,0,0,.5)';
      banner.innerHTML = '<b style="flex:1">نسخهٔ جدید NOVA آماده است</b><button type="button" class="go" style="min-height:40px;padding:0 16px;border:0;border-radius:99px;background:#fff;color:#7d1520;font:inherit;font-weight:700">بروزرسانی</button><button type="button" class="no" style="min-height:40px;border:0;background:none;color:inherit;font:inherit">بعداً</button>';
      banner.querySelector('.go').onclick = () => { location.href = apk.browser_download_url; };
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
