// NOVA account client for the Vercel sync API (the "server/" folder of this repository).
// Stores the session token in localStorage and sends it as "Authorization: Bearer <token>".
// Loaded before nova-sync.js and nova-account.js. Needs backend-config.js first.

(() => {
  const config = window.NOVA_BACKEND_CONFIG || {};
  const base = String(config.url || '').trim().replace(/\/+$/, '');
  const TOKEN_KEY = 'nova-account-token';
  const listeners = new Set();
  const ready = /^https?:\/\//.test(base);

  let token = '';
  let account = null;
  try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch (error) { token = ''; }

  class ApiError extends Error {
    constructor(code, status = 0) {
      super(code);
      this.code = code;
      this.status = status;
    }
  }

  function emit() {
    listeners.forEach((fn) => {
      try { fn(account); } catch (error) { /* listener failed */ }
    });
  }

  function clearSession() {
    token = '';
    account = null;
    try { localStorage.removeItem(TOKEN_KEY); } catch (error) { /* private mode */ }
  }

  function saveSession(nextToken, nextUser) {
    token = nextToken;
    account = nextUser;
    try { localStorage.setItem(TOKEN_KEY, nextToken); } catch (error) { /* private mode */ }
    emit();
  }

  async function request(path, { method = 'GET', body, auth = true, timeout = 30000 } = {}) {
    if (!ready) throw new ApiError('not-configured');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && token) headers.Authorization = 'Bearer ' + token;

    let response;
    try {
      response = await fetch(base + path, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
        cache: 'no-store'
      });
    } catch (error) {
      throw new ApiError(error?.name === 'AbortError' ? 'timeout' : 'network');
    } finally {
      clearTimeout(timer);
    }

    let data = null;
    try { data = await response.json(); } catch (error) { data = null; }
    if (!response.ok) {
      const code = data?.error || 'server-error';
      if (response.status === 401 && auth) {
        clearSession();
        emit();
      }
      throw new ApiError(code, response.status);
    }
    return data;
  }

  async function signUp(email, password) {
    const data = await request('/api/auth/signup', { method: 'POST', body: { email, password }, auth: false });
    saveSession(data.token, data.user);
    return data.user;
  }

  async function signIn(email, password) {
    const data = await request('/api/auth/login', { method: 'POST', body: { email, password }, auth: false });
    saveSession(data.token, data.user);
    return data.user;
  }

  function signOut() {
    clearSession();
    emit();
  }

  // Reads the saved token from the last visit. Returns the user or null.
  async function restore() {
    if (!ready || !token) return null;
    try {
      const data = await request('/api/account');
      account = data.user || account;
      emit();
      return account;
    } catch (error) {
      if (error.status === 401) return null;
      throw error;
    }
  }

  async function listTracks() {
    const data = await request('/api/account');
    account = data.user || account;
    return Array.isArray(data.tracks) ? data.tracks : [];
  }

  async function countTracks() {
    return (await listTracks()).length;
  }

  // Step 1: ask the server for a one-time upload link. Step 2: send the audio bytes straight to Blob.
  async function uploadAudio(file, { fileName, contentType } = {}) {
    const name = fileName || file.name || 'audio.mp3';
    const type = contentType || file.type || 'audio/mpeg';
    const ticket = await request('/api/upload', { method: 'POST', body: { fileName: name, size: file.size, contentType: type } });
    let upload;
    try {
      upload = await fetch(ticket.uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': type } });
    } catch (error) {
      throw new ApiError('network');
    }
    if (!upload.ok) throw new ApiError('upload-failed', upload.status);
    return ticket.pathname;
  }

  async function registerTrack(details, pathname) {
    const data = await request('/api/tracks', { method: 'POST', body: { ...details, pathname } });
    return data.track;
  }

  async function downloadAudio(pathname) {
    const data = await request('/api/file?pathname=' + encodeURIComponent(pathname));
    let response;
    try {
      response = await fetch(data.url);
    } catch (error) {
      throw new ApiError('network');
    }
    if (!response.ok) throw new ApiError('download-unavailable', response.status);
    return await response.blob();
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  // window.NOVA_API belongs to the player (nova-spotify.js); keep the backend client under its own name.
  window.NOVA_BACKEND_API = {
    ready,
    base,
    signUp,
    signIn,
    signOut,
    restore,
    listTracks,
    countTracks,
    uploadAudio,
    registerTrack,
    downloadAudio,
    user: () => account,
    token: () => token,
    onChange
  };
  window.NOVA_BACKEND = { ready };
})();
