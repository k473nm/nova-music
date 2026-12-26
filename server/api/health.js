// GET /api/health -> quick check that the sync API is awake and configured.
import { prepare } from '../lib/store.js';

export default async function handler(req, res) {
  if (prepare(req, res)) return;
  const auth = Boolean(String(process.env.NOVA_AUTH_SECRET || '').trim());
  // A connected Blob store gives BLOB_STORE_ID (OIDC auth on Vercel) or BLOB_READ_WRITE_TOKEN.
  const blob = Boolean(
    String(process.env.BLOB_READ_WRITE_TOKEN || '').trim() || String(process.env.BLOB_STORE_ID || '').trim()
  );
  res.status(200).json({ ok: true, service: 'nova-sync', version: 1, auth, blob });
}
