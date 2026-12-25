// NOVA media controls: the notification and the phone's media panel.
// The song, its cover, play/pause, previous, next and the progress bar
// show up in the notification shade and on the lock screen.

(() => {
  const api = window.NOVA_ANDROID_LIBRARY;
  if (!api?.supported?.() || !api.mediaUpdate) return;

  const covers = new Map();
  let askedPermission = false;

  // The artist is kept in fileName for songs imported from the phone
  const artistOf = (track) => (track.fileName && !/\.[a-z0-9]{2,5}$/i.test(track.fileName) ? track.fileName : '');

  async function coverOf(track) {
    if (!track.sourceId) return '';
    if (!covers.has(track.id)) covers.set(track.id, await api.thumbnail(track.sourceId, 400).catch(() => ''));
    return covers.get(track.id);
  }

  async function push(songChanged) {
    const track = tracks[currentIndex];
    if (!track) return;
    const state = {
      title: track.name,
      artist: artistOf(track),
      album: window.NOVA_META?.data[track.id]?.album || '',
      playing: !audio.paused,
      position: Math.round(audio.currentTime * 1000),
      duration: Math.round((audio.duration || track.duration || 0) * 1000),
      speed: audio.playbackRate || 1
    };
    if (songChanged) state.artwork = await coverOf(track);
    api.mediaUpdate(state).catch(() => {});
  }

  audio.addEventListener('loadedmetadata', () => push(true));
  ['pause', 'seeked', 'ratechange', 'ended'].forEach((type) => audio.addEventListener(type, () => push(false)));
  audio.addEventListener('play', () => {
    // Android 13 and newer ask once before the notification can appear
    if (!askedPermission) {
      askedPermission = true;
      api.mediaPermission?.().catch(() => {}).finally(() => push(false));
    } else {
      push(false);
    }
  });

  // Buttons pressed in the notification, on the lock screen or on headphones
  api.onMediaAction(({ action, position }) => {
    if (action === 'play') audio.play();
    else if (action === 'pause' || action === 'stop') audio.pause();
    else if (action === 'next') nextTrack();
    else if (action === 'previous') previousTrack();
    else if (action === 'seek') audio.currentTime = (Number(position) || 0) / 1000;
  });
})();
