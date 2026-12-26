import { getCurrentUser } from '@/lib/auth';
import { handle, json } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async () => json({ user: await getCurrentUser() }));
