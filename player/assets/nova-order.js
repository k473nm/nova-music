// NOVA order fix: every list shown on screen is sorted A to Z,
// and the playing order matches what the user sees.
// Also keeps the full-screen player inside the phone screen, and shows the build number.
// Loaded after nova-library.js.

(() => {
  /* ---------- Full-screen player: fit any phone width ---------- */
  const fit = document.createElement('style');
  fit.textContent = `
    body.player-expanded { overflow-x: hidden; max-width: 100vw; }
    .now-playing-screen { max-width: 100vw; overflow-x: hidden; }
    /* Grid and flex children may shrink, so one wide row cannot push the page sideways */
    .now-playing-screen * { min-width: 0; box-sizing: border-box; }
    .now-playing-screen img, .now-playing-screen canvas, .expanded-cover { max-width: 100%; }

    /* The row that holds the title, the heart and the tool buttons wraps instead of overflowing */
    :has(> .expanded-track-actions) { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .expanded-track-actions {
      flex: 1 1 100%; order: 5;
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px;
    }
    .expanded-track-actions .lyrics-button {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      min-height: 46px; padding: 0 8px; margin: 0;
      font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    @media (max-width: 360px) {
      .expanded-track-actions { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
  `;
  document.head.append(fit);

  /* ---------- Sorting ---------- */
  const letterOf = (name) => {
    const first = (name || '').trim().charAt(0).toUpperCase();
    return /[A-Z]/.test(first) ? first : '#';
  };

  const compare = (a, b) => {
    const la = letterOf(a.name);
    const lb = letterOf(b.name);
    if (la === '#' && lb !== '#') return 1;
    if (lb === '#' && la !== '#') return -1;
    return (a.name || '').localeCompare(b.name || '', la === '#' ? 'fa' : 'en', { sensitivity: 'base', numeric: true });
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
    const sorted = [...list].sort(compare);
    previousRenderList(container, sorted);
  };

  const previousRender = render;
  render = function () {
    sortLibrary();
    previousRender();
  };

  sortLibrary();
  render();

  // Build number at the bottom of the menu
  fetch('build.json', { cache: 'no-store' })
    .then((response) => response.json())
    .then(({ build }) => {
      const label = document.createElement('small');
      label.textContent = 'نسخهٔ ' + build + ' · مرتب‌سازی A–Z فعال';
      label.style.cssText = 'display:block;margin:16px 12px;opacity:.55;font-size:11px';
      document.getElementById('sidebar')?.append(label);
    })
    .catch(() => {});
})();
