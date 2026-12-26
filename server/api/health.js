// GET /api/health -> quick check that the sync API is awake.
import { prepare } from '../lib/store.js';

export default async function handler(req, res) {
  if (prepare(req, res)) return;
  res.status(200).json({ ok: true, service: 'nova-sync', version: 1 });
}
