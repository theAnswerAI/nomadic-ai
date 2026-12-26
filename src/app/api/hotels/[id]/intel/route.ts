import { error, handle, json, readJson, requireUser } from '@/lib/http';
import { getHotel, updateHotelIntel } from '@/lib/repo';
import { scoreHotel, unverifiedItems } from '@/lib/scoring';
import type { RoadIntel } from '@/lib/types';

export const runtime = 'nodejs';
type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (req: Request, { params }: Ctx) => {
  const { id } = await params;
  const hotel = await getHotel(id);
  if (!hotel) return error('Hotel not found', 404);
  const profile = new URL(req.url).searchParams.get('profile') || 'touring';
  return json({ hotel, road_intel: hotel.road_intel, score: scoreHotel(hotel, profile), unverified: unverifiedItems(hotel) });
});

/** Update road intel (yes / no / unknown facts) — crew knowledge is shared across tours. */
export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  await requireUser();
  const { id } = await params;
  const b = await readJson<Record<string, unknown>>(req);
  const intel = (b.road_intel && typeof b.road_intel === 'object' ? b.road_intel : b) as Partial<RoadIntel>;
  const extra: Record<string, unknown> = {};
  for (const k of ['walk_min', 'drive_min', 'phone', 'website']) if (k in b) extra[k] = b[k];
  const hotel = await updateHotelIntel(id, intel, extra);
  if (!hotel) return error('Hotel not found', 404);
  return json({ hotel, score: scoreHotel(hotel, typeof b.profile === 'string' ? b.profile : 'touring') });
});
export const PUT = PATCH;
