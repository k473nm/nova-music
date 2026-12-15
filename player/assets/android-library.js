import { registerPlugin } from '@capacitor/core';

const AudioLibrary = registerPlugin('AudioLibrary');

(() => {
  const supported = () =>
    Boolean(window.Capacitor?.isNativePlatform?.());

  async function scan() {
    if (!supported()) return { native: false, tracks: [] };
    const response = await AudioLibrary.listAudio();
    return { native: true, tracks: response.tracks || [] };
  }

  async function watch(onChange) {
    if (!supported()) return null;
    await AudioLibrary.startWatching();
    return AudioLibrary.addListener('audioLibraryChanged', onChange);
  }

  window.NOVA_ANDROID_LIBRARY = { supported, scan, watch };
})();
