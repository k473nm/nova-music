// POST /api/tracks { pathname, fingerprint, fileName, title, artist, album, durationSeconds, mimeType, lyrics }
// Saves the details of an already uploaded audio file in the user's song list.
import crypto from 'node:crypto';
import { prepare, readBody, sendError, HttpError, requireUser, canUseAudioPath, audioInfo, removeAudio, getTracks, saveTracks } from '../lib/store.js';

const text = (value, max) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

export default async function handler(req, res) {
  if (prepare(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'method-not-allowed' });
  try {
    const user = requireUser(req);
    const body = readBody(req);
    const pathname = String(body.pathname || '');
    if (!canUseAudioPath(user.uid, pathname)) throw new HttpError(403, 'forbidden');

    const fingerprint = text(body.fingerprint, 300);
    const fileName = text(body.fileName, 200);
    if (!fingerprint || !fileName) throw new HttpError(400, 'bad-track');

    let info;
    try {
      info = await audioInfo(pathname);
    } catch (error) {
      throw new HttpError(400, 'upload-missing');
    }
    if (!info.size) throw new HttpError(400, 'upload-missing');

    const list = await getTracks(user.uid);
    const existing = list.find((row) => row.fingerprint === fingerprint);
    if (existing) {
      // The same song is already in the account: drop the extra upload and keep the old row
      await removeAudio(pathname);
      return res.status(200).json({ track: existing, duplicate: true });
    }

    const now = new Date().toISOString();
    const track = {
      id: crypto.randomUUID(),
      fingerprint,
      title: text(body.title, 200) || fileName,
      artist: text(body.artist, 200),
      album: text(body.album, 200),
      duration_seconds: Math.max(0, Math.min(86400, Math.round(Number(body.durationSeconds) || 0))),
      file_name: fileName,
      file_size: info.size,
      mime_type: text(body.mimeType || info.contentType || 'audio/mpeg', 80),
      pathname,
      lyrics: text(body.lyrics, 20000),
      created_at: now,
      updated_at: now
    };
    list.push(track);
    await saveTracks(user.uid, list);
    return res.status(201).json({ track });
  } catch (error) {
    return sendError(res, error);
  }
}
