// GET /api/file?pathname=audio/<uid>/<file> -> { url } (a short-lived signed download URL)
import { prepare, sendError, HttpError, requireUser, getTracks, presignDownload } from '../lib/store.js';

export default async function handler(req, res) {
  if (prepare(req, res)) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'method-not-allowed' });
  try {
    const user = requireUser(req);
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = String(url.searchParams.get('pathname') || '');

    const list = await getTracks(user.uid);
    const track = list.find((row) => row.pathname === pathname);
    if (!track) throw new HttpError(404, 'not-found');

    const signed = await presignDownload(track.pathname);
    return res.status(200).json({ url: signed });
  } catch (error) {
    return sendError(res, error);
  }
}
