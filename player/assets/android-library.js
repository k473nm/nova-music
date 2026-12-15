(() => {
  const supported = () => window.Capacitor?.isNativePlatform?.() &&
    window.Capacitor?.Plugins?.AudioLibrary;

  async function scan() {
    if (!supported()) return { native: false, tracks: [] };
    const response = await window.Capacitor.Plugins.AudioLibrary.listAudio();
    return { native: true, tracks: response.tracks || [] };
  }

  window.NOVA_ANDROID_LIBRARY = { supported, scan };
})();
