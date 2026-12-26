/* Nomadic AI — password hashing + HMAC-signed session cookie. */
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { getDb, newId, nowIso } from './db';
import { rowToUser } from './mappers';
import type { User } from './types';

export const SESSION_COOKIE = 'nomadic_session';
const SESSION_TTL_S = 60 * 60 * 24 * 30; // 30 days
export const DEMO_EMAIL = 'demo@nomadic.ai';
export const DEMO_PASSWORD = 'nomadic-demo';

const DEV_FALLBACK_SECRET = 'nomadic-ai-dev-session-secret-change-in-prod';
let previewSecret: string | null = null;

/**
 * Session signing secret. SESSION_SECRET wins. On a Vercel preview without SESSION_SECRET,
 * derive a secret that is stable for this deployment (same across serverless instances)
 * but changes on the next deploy, and warn. Never throws, so a missing secret can't crash a preview.
 */
function secret(): string {
  const configured = process.env.SESSION_SECRET;
  if (configured) return configured;
  const isPreview = process.env.VERCEL_ENV === 'preview' || (!!process.env.VERCEL && process.env.VERCEL_ENV !== 'production');
  if (isPreview) {
    if (!previewSecret) {
      const basis = [process.env.VERCEL_DEPLOYMENT_ID, process.env.VERCEL_GIT_COMMIT_SHA, process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
        .filter(Boolean).join(':');
      previewSecret = basis
        ? crypto.createHash('sha256').update(`nomadic-ai-preview:${basis}`).digest('hex')
        : crypto.randomBytes(32).toString('hex');
      console.warn('[nomadic] SESSION_SECRET is not set; using a generated per-deploy preview secret. Set SESSION_SECRET for stable sessions.');
    }
    return previewSecret;
  }
  return DEV_FALLBACK_SECRET;
}

/* ---------- passwords ---------- */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

/* ---------- session tokens ---------- */
const sign = (data: string) => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

export function createSessionToken(userId: string, ttlSeconds = SESSION_TTL_S): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string | undefined | null): { uid: string; exp: number } | null {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(payload));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { uid?: unknown; exp?: unknown };
    if (typeof data.uid !== 'string' || typeof data.exp !== 'number' || data.exp < Date.now() / 1000) return null;
    return { uid: data.uid, exp: data.exp };
  } catch {
    return null;
  }
}

export async function setSessionCookie(userId: string): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, createSessionToken(userId), {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: SESSION_TTL_S,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 0 });
}

/* ---------- users ---------- */
export async function getUserById(id: string): Promise<User | null> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [id] });
  return rs.rows[0] ? rowToUser(rs.rows[0]) : null;
}

export async function getCurrentUser(): Promise<User | null> {
  const jar = await cookies();
  const session = verifySessionToken(jar.get(SESSION_COOKIE)?.value);
  return session ? getUserById(session.uid) : null;
}

export const normalizeEmail = (e: unknown) => String(e || '').trim().toLowerCase();
export const isValidEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;

export async function createUser(email: string, name: string, password: string): Promise<User> {
  const db = await getDb();
  const id = newId();
  const created = nowIso();
  await db.execute({
    sql: 'INSERT INTO users (id, email, name, password_hash, prefs_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    args: [id, normalizeEmail(email), name.trim(), hashPassword(password), '{}', created],
  });
  return { id, email: normalizeEmail(email), name: name.trim(), prefs: {}, created_at: created };
}

/** Returns the user when email + password match, else null. */
export async function authenticate(email: string, password: string): Promise<User | null> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM users WHERE email = ?', args: [normalizeEmail(email)] });
  const row = rs.rows[0];
  if (!row) {
    hashPassword(password); // keep timing similar for unknown emails
    return null;
  }
  return verifyPassword(password, String(row.password_hash)) ? rowToUser(row) : null;
}

/** Find or create the shared demo account. */
export async function ensureDemoUser(): Promise<{ user: User; created: boolean }> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM users WHERE email = ?', args: [DEMO_EMAIL] });
  if (rs.rows[0]) return { user: rowToUser(rs.rows[0]), created: false };
  try {
    return { user: await createUser(DEMO_EMAIL, 'Demo Tour Manager', DEMO_PASSWORD), created: true };
  } catch {
    // lost a race with a parallel request: read it back
    const again = await db.execute({ sql: 'SELECT * FROM users WHERE email = ?', args: [DEMO_EMAIL] });
    return { user: rowToUser(again.rows[0]), created: false };
  }
}
