import { ensureDemoUser, setSessionCookie } from '@/lib/auth';
import { handle, json } from '@/lib/http';
import { listTours } from '@/lib/repo';
import { createSampleTourForUser } from '@/lib/seed-tour';

export const runtime = 'nodejs';

/** Sign in as the shared demo account (created on first use, with the sample tour). */
export const POST = handle(async () => {
  const { user } = await ensureDemoUser();
  const tours = await listTours(user.id);
  if (!tours.length) await createSampleTourForUser(user.id);
  await setSessionCookie(user.id);
  return json({ user, demo: true });
});
