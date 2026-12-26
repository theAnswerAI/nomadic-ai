import { authenticate, setSessionCookie } from '@/lib/auth';
import { error, handle, json, readJson } from '@/lib/http';

export const runtime = 'nodejs';

export const POST = handle(async (req: Request) => {
  const body = await readJson<{ email?: string; password?: string }>(req);
  if (!body.email || !body.password) return error('Email and password are required');
  const user = await authenticate(String(body.email), String(body.password));
  if (!user) return error('Invalid email or password', 401);
  await setSessionCookie(user.id);
  return json({ user });
});
