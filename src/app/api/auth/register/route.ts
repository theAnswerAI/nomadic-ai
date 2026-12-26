import { createUser, isValidEmail, normalizeEmail, setSessionCookie } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { error, handle, json, readJson } from '@/lib/http';
import { createSampleTourForUser } from '@/lib/seed-tour';

export const runtime = 'nodejs';

export const POST = handle(async (req: Request) => {
  const body = await readJson<{ email?: string; name?: string; password?: string; withSampleTour?: boolean }>(req);
  const email = normalizeEmail(body.email);
  const name = String(body.name || '').trim();
  const password = String(body.password || '');
  if (!isValidEmail(email)) return error('A valid email is required');
  if (!name) return error('Name is required');
  if (password.length < 8) return error('Password must be at least 8 characters');
  const db = await getDb();
  const exists = await db.execute({ sql: 'SELECT 1 FROM users WHERE email = ?', args: [email] });
  if (exists.rows.length) return error('An account with that email already exists', 409);
  const user = await createUser(email, name.slice(0, 120), password);
  if (body.withSampleTour !== false) await createSampleTourForUser(user.id);
  await setSessionCookie(user.id);
  return json({ user }, 201);
});
