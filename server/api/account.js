// GET /api/account -> { user, tracks } for the signed-in user.
import { prepare, sendError, requireUser, getTracks } from '../lib/store.js';

export default async function handler(req, res) {
  if (prepare(req, res)) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'method-not-allowed' });
  try {
    const user = requireUser(req);
    const tracks = await getTracks(user.uid);
    return res.status(200).json({ user: { id: user.uid, email: user.email }, tracks });
  } catch (error) {
    return sendError(res, error);
  }
}
