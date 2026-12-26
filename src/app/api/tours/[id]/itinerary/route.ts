import { error, handle, json, readJson, requireTour, type IdParams } from '@/lib/http';
import { generateItinerary, normalizePrefs } from '@/lib/itinerary';
import { getHotel, getStop, listItineraries, saveItinerary } from '@/lib/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export const GET = handle(async (_req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  return json({ itineraries: await listItineraries(tour.id) });
});

/** POST ItineraryPrefs (+ stop_id). Uses Anthropic, then OpenAI, else a deterministic stub preview. */
export const POST = handle(async (req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  const b = await readJson<Record<string, unknown>>(req);
  const stop = typeof b.stop_id === 'string' ? await getStop(tour.id, b.stop_id) : null;
  if (typeof b.stop_id === 'string' && !stop) return error('Stop not found', 404);
  const prefs = normalizePrefs(b, stop);
  if (!prefs.base_address && stop?.selected_hotel_id) {
    const hotel = await getHotel(stop.selected_hotel_id);
    if (hotel) prefs.base_address = hotel.address;
  }
  if (!prefs.city) return error('city (or stop_id) is required');
  const out = await generateItinerary(prefs);
  const saved = await saveItinerary(tour.id, stop?.id ?? null, prefs, out.itinerary, out.provider);
  return json({ ...out, id: saved.id, prefs }, 201);
});
