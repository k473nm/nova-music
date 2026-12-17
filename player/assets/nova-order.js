// NOVA order fix: every list shown on screen is sorted A to Z,
// and the playing order matches what the user sees.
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
})();
