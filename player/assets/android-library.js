import { Capacitor, registerPlugin } from '@capacitor/core';

const AudioLibrary = registerPlugin('AudioLibrary');

(() => {
  const supported = () => Capacitor.getPlatform() === 'android';

  async function scan() {
    if (!supported()) return { native: false, tracks: [] };
    const response = await AudioLibrary.listAudio();
    return { native: true, tracks: response.tracks || [] };
  }

  async function copy(id) {
    if (!supported()) throw new Error('Android audio access is unavailable.');
    return AudioLibrary.copyAudio({ id: String(id) });
  }

  async function watch(onChange) {
    if (!supported()) return null;
    await AudioLibrary.startWatching();
    return AudioLibrary.addListener('audioLibraryChanged', onChange);
  }

  window.NOVA_ANDROID_LIBRARY = { supported, scan, copy, watch };
})();
