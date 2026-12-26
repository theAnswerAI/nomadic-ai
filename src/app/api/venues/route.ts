import { handle, json } from '@/lib/http';
import { listVenues } from '@/lib/repo';

export const runtime = 'nodejs';

export const GET = handle(async (req: Request) => {
  const id = new URL(req.url).searchParams.get('id');
  const venues = await listVenues();
  if (id) {
    const v = venues.find((x) => x.id === id);
    return v ? json({ venue: v }) : json({ error: 'Venue not found' }, 404);
  }
  return json({ venues });
});
