// POST /api/auth/login { email, password } -> { token, user }
import { prepare, readBody, sendError, HttpError, normalizeEmail, findUser, checkPassword, makeToken } from '../../lib/store.js';

export default async function handler(req, res) {
  if (prepare(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'method-not-allowed' });
  try {
    const body = readBody(req);
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    if (!email || !password) throw new HttpError(400, 'email-invalid');

    const user = await findUser(email);
    if (!user || !checkPassword(password, user.password)) throw new HttpError(401, 'invalid-credentials');
    return res.status(200).json({ token: makeToken(user), user: { id: user.id, email: user.email } });
  } catch (error) {
    return sendError(res, error);
  }
}
