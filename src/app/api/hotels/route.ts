import { error, handle, json, readJson, requireUser } from '@/lib/http';
import { optStr } from '@/lib/mappers';
import { getVenue, insertHotel, listHotels } from '@/lib/repo';
import type { RoadIntel } from '@/lib/types';

export const runtime = 'nodejs';

export const GET = handle(async (req: Request) => {
  const q = new URL(req.url).searchParams;
  const hotels = await listHotels({ venueId: q.get('venueId'), city: q.get('city'), q: q.get('q'), limit: q.get('limit') ? Number(q.get('limit')) : undefined });
  return json({ hotels });
});

/** Add a hotel by hand (e.g. one the crew already knows). */
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const b = await readJson<Record<string, unknown>>(req);
  const name = optStr(b.name, 300);
  const address = optStr(b.address, 500);
  if (!name || !address) return error('name and address are required');
  const venueId = optStr(b.venue_id, 200);
  const venue = venueId ? await getVenue(venueId) : null;
  const hotel = await insertHotel({
    venue_id: venue?.id ?? null, name, address, city: optStr(b.city, 120) ?? venue?.address.city ?? null,
    phone: optStr(b.phone, 50), website: optStr(b.website, 500), google_maps_url: optStr(b.google_maps_url, 1000)
      ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${address}`)}`,
    distance_miles: b.distance_miles as number | null, walk_min: b.walk_min as number | null, drive_min: b.drive_min as number | null,
    distance_basis: b.distance_miles != null ? 'user_entered' : null, source: 'Added by user', last_verified: new Date().toISOString().slice(0, 10),
    road_intel: (b.road_intel && typeof b.road_intel === 'object' ? b.road_intel : {}) as Partial<RoadIntel>, created_by: user.id,
  });
  return json({ hotel }, 201);
});
