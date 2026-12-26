// POST /api/upload { fileName, size, contentType } -> { pathname, uploadUrl, maxSize }
// The browser then sends the audio bytes directly to uploadUrl (PUT), so large files never pass
// through the function (Vercel functions limit request bodies to 4.5 MB).
import { prepare, readBody, sendError, HttpError, requireUser, audioPath, presignUpload, MAX_UPLOAD_BYTES, AUDIO_EXTENSIONS } from '../lib/store.js';

export default async function handler(req, res) {
  if (prepare(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'method-not-allowed' });
  try {
    const user = requireUser(req);
    const body = readBody(req);
    const fileName = String(body.fileName || '');
    const ext = (/\.[a-z0-9]{2,5}$/i.exec(fileName) || [''])[0].toLowerCase();
    if (!AUDIO_EXTENSIONS.includes(ext)) throw new HttpError(400, 'file-type');
    const size = Number(body.size) || 0;
    if (size <= 0 || size > MAX_UPLOAD_BYTES) throw new HttpError(400, 'file-size');

    const pathname = audioPath(user.uid, ext);
    const uploadUrl = await presignUpload(pathname);
    return res.status(200).json({ pathname, uploadUrl, maxSize: MAX_UPLOAD_BYTES });
  } catch (error) {
    return sendError(res, error);
  }
}
