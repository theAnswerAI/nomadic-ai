import { error, handle, json, readJson, requireTour } from '@/lib/http';
import { deleteStop, getHotelsByIds, getStop, updateStop, type StopInput } from '@/lib/repo';
import { dayFromStop, rankHotels } from '@/lib/scoring';

export const runtime = 'nodejs';
type Ctx = { params: Promise<{ id: string; stopId: string }> };

export const GET = handle(async (req: Request, { params }: Ctx) => {
  const { id, stopId } = await params;
  const { tour } = await requireTour(id);
  const stop = await getStop(tour.id, stopId);
  if (!stop) return error('Stop not found', 404);
  const rateCap = new URL(req.url).searchParams.get('rateCap');
  const hotels = await getHotelsByIds([...stop.shortlisted_hotel_ids, ...(stop.selected_hotel_id ? [stop.selected_hotel_id] : [])]);
  const ranked = rankHotels(hotels, {
    profile: tour.profile, day: dayFromStop(stop), baseName: stop.venue_name || undefined,
    trip: { has_bus_or_truck: stop.travel_mode === 'bus' || stop.travel_mode === 'drive', rate_cap_usd: rateCap ? Number(rateCap) : null },
  });
  return json({ stop, ranked });
});

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const { id, stopId } = await params;
  const { tour } = await requireTour(id);
  const stop = await getStop(tour.id, stopId);
  if (!stop) return error('Stop not found', 404);
  const b = await readJson<StopInput & { add_shortlist?: string; remove_shortlist?: string }>(req);
  if (typeof b.add_shortlist === 'string') b.shortlisted_hotel_ids = [...new Set([...stop.shortlisted_hotel_ids, b.add_shortlist])];
  if (typeof b.remove_shortlist === 'string') b.shortlisted_hotel_ids = stop.shortlisted_hotel_ids.filter((h) => h !== b.remove_shortlist);
  return json({ stop: await updateStop(stop, b) });
});
export const PUT = PATCH;

export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const { id, stopId } = await params;
  const { tour } = await requireTour(id);
  return (await deleteStop(tour.id, stopId)) ? json({ ok: true }) : error('Stop not found', 404);
});
