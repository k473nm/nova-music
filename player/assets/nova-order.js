// NOVA order fix: every list shown on screen is sorted A to Z,
// and the playing order matches what the user sees.
// Also shows the build number in the menu, and keeps the full-screen player inside the screen.
// Loaded after nova-library.js.

(() => {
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

  // Full-screen player: the title row and the button row wrap instead of running off the screen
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
    @media (max-width: 620px) {
      .expanded-track-actions .lyrics-button { padding: 9px 11px; }
    }
  `;
  document.head.append(fit);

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
