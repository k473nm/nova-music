// Shared helpers for the NOVA sync API.
// Everything lives in one private Vercel Blob store:
//   users/email/<sha256(email)>.json  -> account record (id, email, password hash)
//   users/index/<userId>.json         -> list of the user's songs
//   audio/<userId>/<uuid>.<ext>       -> the audio file itself
// Sessions are signed tokens (HMAC-SHA256) with the NOVA_AUTH_SECRET env var, so no session table is needed.

import crypto from 'node:crypto';
import { put, get, head, del, issueSignedToken, presignUrl } from '@vercel/blob';

const ACCESS = 'private';
const TOKEN_DAYS = 90;
const UPLOAD_MINUTES = 15;
const DOWNLOAD_MINUTES = 10;
export const MAX_UPLOAD_BYTES = 150 * 1024 * 1024;
export const AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.wav', '.ogg', '.oga', '.flac', '.aac', '.opus', '.weba'];

export class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/* ---------- HTTP helpers ---------- */

export function prepare(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function readBody(req) {
  const raw = req.body;
  if (raw === undefined || raw === null) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw || '{}');
    } catch (error) {
      throw new HttpError(400, 'bad-json');
    }
  }
  return raw;
}

export function sendError(res, error) {
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.code });
  console.error('[nova-api]', error);
  const detail = String(error?.message || error || '').slice(0, 300);
  return res.status(500).json({ error: 'server-error', detail });
}

/* ---------- Passwords ---------- */

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return 'scrypt$' + salt + '$' + hash;
}

export function checkPassword(password, stored) {
  const [scheme, salt, hash] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const test = crypto.scryptSync(String(password || ''), salt, 64);
  const want = Buffer.from(hash, 'hex');
  return test.length === want.length && crypto.timingSafeEqual(test, want);
}

/* ---------- Signed session tokens ---------- */

function secret() {
  return String(process.env.NOVA_AUTH_SECRET || '');
}

export function makeToken(user) {
  if (!secret()) throw new HttpError(503, 'server-not-configured');
  const payload = Buffer.from(JSON.stringify({ uid: user.id, email: user.email, exp: Date.now() + TOKEN_DAYS * 86400000 })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
  return payload + '.' + signature;
}

export function readToken(token) {
  if (!secret()) return null;
  const parts = String(token || '').split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expected = crypto.createHmac('sha256', secret()).update(parts[0]).digest('base64url');
  const given = Buffer.from(parts[1]);
  const want = Buffer.from(expected);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return null;
  try {
    const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    if (!data || typeof data.uid !== 'string' || !data.uid || typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    return { uid: data.uid, email: String(data.email || '') };
  } catch (error) {
    return null;
  }
}

export function requireUser(req) {
  const header = String(req.headers?.authorization || req.headers?.Authorization || '');
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const user = readToken(match ? match[1].trim() : '');
  if (!user) throw new HttpError(401, 'unauthorized');
  return user;
}

/* ---------- Blob JSON documents ---------- */

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

const emailHash = (email) => crypto.createHash('sha256').update(normalizeEmail(email)).digest('hex');
const userPath = (email) => 'users/email/' + emailHash(email) + '.json';
const indexPath = (uid) => 'users/index/' + uid + '.json';

async function readJson(pathname) {
  try {
    // useCache: false -> always read the latest copy (the CDN copy can be stale right after a write)
    const result = await get(pathname, { access: ACCESS, useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    const text = await new Response(result.stream).text();
    return JSON.parse(text);
  } catch (error) {
    return null;
  }
}

async function writeJson(pathname, value, overwrite = true) {
  await put(pathname, JSON.stringify(value), {
    access: ACCESS,
    addRandomSuffix: false,
    allowOverwrite: overwrite,
    contentType: 'application/json'
  });
}

/* ---------- Accounts ---------- */

export async function createUser(email, password) {
  const clean = normalizeEmail(email);
  const path = userPath(clean);
  const existing = await readJson(path);
  if (existing) throw new HttpError(409, 'email-taken');

  const user = { id: crypto.randomUUID(), email: clean, password: hashPassword(password), createdAt: new Date().toISOString() };
  try {
    await writeJson(path, user, false);
  } catch (error) {
    // Two sign-ups for the same email at the same moment: the store rejects the second write.
    // Any other failure (for example, missing Blob credentials) must stay a real server error.
    const text = String(error?.message || '') + ' ' + String(error?.code || '');
    if (/already exists|conflict|overwrite|file exists/i.test(text)) throw new HttpError(409, 'email-taken');
    throw error;
  }
  return { id: user.id, email: user.email };
}

export async function findUser(email) {
  return await readJson(userPath(email));
}

/* ---------- Song list (one JSON file per user) ---------- */

export async function getTracks(uid) {
  const list = await readJson(indexPath(uid));
  return Array.isArray(list) ? list : [];
}

export async function saveTracks(uid, list) {
  await writeJson(indexPath(uid), list, true);
}

/* ---------- Audio files ---------- */

export function audioPath(uid, ext) {
  return 'audio/' + uid + '/' + crypto.randomUUID() + ext;
}

export function canUseAudioPath(uid, pathname) {
  const path = String(pathname || '');
  return path.startsWith('audio/' + uid + '/') && !path.includes('..') && path.length < 200;
}

export async function presignUpload(pathname) {
  const validUntil = Date.now() + UPLOAD_MINUTES * 60000;
  const token = await issueSignedToken({ pathname, operations: ['put'], maximumSizeInBytes: MAX_UPLOAD_BYTES, validUntil });
  const { presignedUrl } = await presignUrl(token, {
    operation: 'put',
    pathname,
    access: ACCESS,
    addRandomSuffix: false,
    allowOverwrite: true,
    maximumSizeInBytes: MAX_UPLOAD_BYTES,
    validUntil
  });
  return presignedUrl;
}

export async function presignDownload(pathname) {
  const validUntil = Date.now() + DOWNLOAD_MINUTES * 60000;
  const token = await issueSignedToken({ pathname, operations: ['get'], validUntil });
  const { presignedUrl } = await presignUrl(token, { operation: 'get', pathname, access: ACCESS, validUntil });
  return presignedUrl;
}

export async function audioInfo(pathname) {
  const info = await head(pathname, { access: ACCESS });
  return { size: Number(info?.size) || 0, contentType: info?.contentType || '' };
}

export async function removeAudio(pathname) {
  try {
    await del(pathname, { access: ACCESS });
  } catch (error) {
    // already gone
  }
}
