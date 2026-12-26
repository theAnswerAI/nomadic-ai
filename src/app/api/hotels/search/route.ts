import { getCurrentUser } from '@/lib/auth';
import { error, handle, json } from '@/lib/http';
import { searchHotels } from '@/lib/places';
import { rankHotels } from '@/lib/scoring';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/hotels/search?venueId=…|address=…&city=…&live=1&profile=touring&radius=3000 */
export const GET = handle(async (req: Request) => {
  const q = new URL(req.url).searchParams;
  const venueId = q.get('venueId');
  const address = q.get('address');
  const city = q.get('city');
  if (!venueId && !address && !city) return error('Provide venueId, address or city');
  const user = await getCurrentUser();
  const result = await searchHotels({
    venueId, address, city,
    live: q.get('live') === '1' || q.get('live') === 'true',
    radiusMeters: q.get('radius') ? Number(q.get('radius')) : undefined,
    limit: q.get('limit') ? Number(q.get('limit')) : undefined,
    userId: user?.id ?? null,
  });
  const rateCap = q.get('rateCap') ? Number(q.get('rateCap')) : null;
  const ranked = rankHotels(result.hotels, {
    profile: q.get('profile') || 'touring',
    trip: { rate_cap_usd: rateCap, has_bus_or_truck: q.get('vehicle') !== '0' },
    baseName: q.get('baseName') || undefined,
  }).map((r) => ({ hotel_id: r.hotel.id, rank: r.rank, label: r.label, ...r.result }));
  return json({ ...result, ranked });
});
