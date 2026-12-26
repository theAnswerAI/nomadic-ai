import { getDb, resolveDatabaseUrl } from '@/lib/db';
import { json } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = await getDb();
    const [v, h] = await Promise.all([db.execute('SELECT COUNT(*) AS n FROM venues'), db.execute('SELECT COUNT(*) AS n FROM hotels')]);
    return json({
      ok: true, version: '0.4.0',
      db: { venues: Number(v.rows[0].n), hotels: Number(h.rows[0].n), temporary: resolveDatabaseUrl().ephemeral },
      providers: {
        google_maps: !!process.env.GOOGLE_MAPS_API_KEY,
        anthropic: !!process.env.ANTHROPIC_API_KEY,
        openai: !!process.env.OPENAI_API_KEY,
      },
    });
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : 'db error' }, 503);
  }
}
