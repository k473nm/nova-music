// NOVA cloud sync engine: moves songs between this device and the signed-in account.
// Uses the Supabase client from supabase-client.js. Audio lives in the private
// "nova-music" storage bucket; song details live in the cloud_tracks table.
// A song is recognised on every device by its file name + size (fingerprint).

(() => {
  const BUCKET = 'nova-music';
  const isDesktop = Boolean(window.NOVA_DESKTOP?.supported);
  const isAndroid = window.Capacitor?.getPlatform?.() === 'android';

  const backend = () => (window.NOVA_BACKEND?.ready ? window.NOVA_BACKEND.client : null);
  const baseName = (value) => String(value || '').split(/[\\/]/).pop();

  const metaOf = (track) => window.NOVA_META?.data?.[track?.id] || {};
  const nameOf = (track) => metaOf(track).file || baseName(track?.fileName) || baseName(track?.name) || 'audio';
  const sizeOf = (track) => Number(track?.blob?.size) || Number(metaOf(track).size) || 0;

  function fingerprintOf(track) {
    const size = sizeOf(track);
    if (!size) return '';
    return nameOf(track).trim().toLowerCase() + '|' + size;
  }

  // The real audio bytes of a local song: stored blob, desktop file or phone file
  async function blobOf(track) {
    if (track.blob?.size) return track.blob;
    if (isDesktop && track.sourceId) {
      const response = await fetch('nova-audio://track/' + track.sourceId);
      if (!response.ok) throw new Error('file-unavailable');
      return await response.blob();
    }
    if (isAndroid && track.sourceId && window.NOVA_ANDROID_LIBRARY?.copy) {
      const copy = await window.NOVA_ANDROID_LIBRARY.copy(track.sourceId);
      const response = await fetch(window.Capacitor.convertFileSrc(copy.path));
      if (!response.ok) throw new Error('file-unavailable');
      return await response.blob();
    }
    throw new Error('file-unavailable');
  }

  async function uploadOne(client, user, track) {
    const blob = await blobOf(track);
    const name = nameOf(track);
    const fp = name.trim().toLowerCase() + '|' + blob.size;
    const ext = (/\.[a-z0-9]{2,5}$/i.exec(name) || ['.mp3'])[0].toLowerCase();
    const unique = crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2);
    const path = user.id + '/' + unique + ext;
    const type = blob.type || track.blob?.type || 'audio/mpeg';

    const uploaded = await client.storage.from(BUCKET).upload(path, blob, { contentType: type, upsert: false });
    if (uploaded.error) throw uploaded.error;

    const row = {
      user_id: user.id,
      fingerprint: fp,
      title: track.name || name,
      artist: String(track.fileName || '').match(/\.[a-z0-9]{2,5}$/i) ? '' : (track.fileName || ''),
      album: metaOf(track).album || '',
      duration_seconds: Math.round(Number(track.duration) || 0),
      file_name: name,
      file_size: blob.size,
      mime_type: type,
      storage_path: path,
      lyrics: track.lyrics || '',
      updated_at: new Date().toISOString()
    };
    const saved = await client.from('cloud_tracks').upsert(row, { onConflict: 'user_id,fingerprint' });
    if (saved.error) {
      await client.storage.from(BUCKET).remove([path]).catch(() => {});
      throw saved.error;
    }
    return row;
  }

  // A downloaded song becomes a normal library song on this device
  async function saveBlobTrack(row, blob) {
    const fileName = baseName(row.file_name) || 'song.mp3';
    const fprint = fileName.trim().toLowerCase() + '|' + blob.size;
    if (tracks.some((track) => fingerprintOf(track) === fprint)) return false;

    const file = new File([blob], fileName, { type: row.mime_type || blob.type || 'audio/mpeg', lastModified: Date.now() });
    const track = {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
      sourceId: null,
      name: row.title || trackName(fileName),
      fileName,
      blob: file,
      duration: Number(row.duration_seconds) || 0,
      lyrics: row.lyrics || '',
      url: URL.createObjectURL(file)
    };
    tracks.push(track);
    if (!queue.includes(track.id)) queue.push(track.id);
    await saveTrack(track);
    window.NOVA_META?.set(track.id, { added: Date.now(), size: file.size, file: fileName, album: row.album || '' });
    return true;
  }

  async function downloadOne(client, row) {
    const signed = await client.storage.from(BUCKET).createSignedUrl(row.storage_path, 180);
    if (signed.error) throw signed.error;
    const response = await fetch(signed.data.signedUrl);
    if (!response.ok) throw new Error('download-unavailable');
    const blob = await response.blob();

    if (isDesktop) {
      const buffer = await blob.arrayBuffer();
      const result = await window.NOVA_DESKTOP.saveSyncedFile(baseName(row.file_name) || 'song.mp3', buffer);
      if (!result?.saved) throw new Error('save-failed');
      return 'desktop';
    }
    return (await saveBlobTrack(row, blob)) ? 'local' : 'skip';
  }

  async function countCloud() {
    const client = backend();
    if (!client) return null;
    const result = await client.from('cloud_tracks').select('id', { count: 'exact', head: true });
    if (result.error) throw result.error;
    return Number(result.count) || 0;
  }

  /**
   * mode: 'up'   (this device -> account)
   *       'down' (account -> this device)
   *       'both' (each side receives what the other side does not have)
   */
  async function sync(mode, onProgress) {
    const client = backend();
    if (!client) throw new Error('backend');
    const sessionResult = await client.auth.getSession();
    const session = sessionResult?.data?.session;
    if (!session?.user) throw new Error('auth');
    const user = session.user;

    onProgress?.({ phase: 'list', text: 'در حال خواندن فهرست حساب…', done: 0, total: 0 });
    const cloudResult = await client.from('cloud_tracks').select('*').order('created_at', { ascending: true });
    if (cloudResult.error) throw cloudResult.error;
    const cloud = cloudResult.data || [];

    const cloudByFp = new Map();
    cloud.forEach((row) => { if (row.fingerprint && !cloudByFp.has(row.fingerprint)) cloudByFp.set(row.fingerprint, row); });

    const local = tracks.map((track) => ({ track, fp: fingerprintOf(track) })).filter((item) => item.fp);
    const localByFp = new Map();
    local.forEach((item) => { if (!localByFp.has(item.fp)) localByFp.set(item.fp, item); });

    const uploads = mode === 'down' ? [] : local.filter((item) => !cloudByFp.has(item.fp));
    const downloads = mode === 'up' ? [] : cloud.filter((row) => row.storage_path && row.fingerprint && !localByFp.has(row.fingerprint));
    const total = uploads.length + downloads.length;
    const result = { uploaded: 0, downloaded: 0, skipped: 0, failed: 0, total, errors: [] };
    let done = 0;

    if (!total) {
      onProgress?.({ phase: 'done', done: 0, total: 0, result });
      return result;
    }

    for (const item of uploads) {
      onProgress?.({ phase: 'upload', text: 'بارگذاری «' + item.track.name + '»…', done, total });
      try {
        await uploadOne(client, user, item.track);
        result.uploaded++;
      } catch (error) {
        result.failed++;
        result.errors.push(String(error?.message || error));
      }
      done++;
      onProgress?.({ phase: 'upload', text: 'بارگذاری ' + faNumber(done) + ' از ' + faNumber(total), done, total });
    }

    for (const row of downloads) {
      const label = row.title || row.file_name || 'آهنگ';
      onProgress?.({ phase: 'download', text: 'دریافت «' + label + '»…', done, total });
      try {
        const where = await downloadOne(client, row);
        if (where === 'skip') result.skipped++; else result.downloaded++;
      } catch (error) {
        result.failed++;
        result.errors.push(String(error?.message || error));
      }
      done++;
      onProgress?.({ phase: 'download', text: 'دریافت ' + faNumber(done) + ' از ' + faNumber(total), done, total });
    }

    if (isDesktop) {
      if (result.downloaded) await window.NOVA_REFRESH_LIBRARY?.();
    } else {
      await saveSettings();
      render();
    }

    onProgress?.({ phase: 'done', done, total, result });
    return result;
  }

  window.NOVA_SYNC = {
    fingerprintOf,
    sync,
    countCloud,
    localCount: () => tracks.length,
    isDesktop,
    isAndroid
  };
})();
