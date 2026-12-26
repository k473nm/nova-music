// POST /api/auth/signup { email, password } -> { token, user }
import { prepare, readBody, sendError, HttpError, normalizeEmail, createUser, makeToken } from '../../lib/store.js';

export default async function handler(req, res) {
  if (prepare(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'method-not-allowed' });
  try {
    const body = readBody(req);
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new HttpError(400, 'email-invalid');
    if (password.length < 6) throw new HttpError(400, 'password-short');
    if (password.length > 200) throw new HttpError(400, 'password-long');

    const user = await createUser(email, password);
    return res.status(201).json({ token: makeToken(user), user });
  } catch (error) {
    return sendError(res, error);
  }
}
