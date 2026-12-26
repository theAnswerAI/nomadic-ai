import { handle, json, readJson, requireTour, type IdParams } from '@/lib/http';
import { deleteTour, hotelsForStops, listBags, listItineraries, listMembers, listStops, updateTour } from '@/lib/repo';
import type { TourInput } from '@/lib/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (_req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  const [stops, members, bags, itineraries] = await Promise.all([listStops(tour.id), listMembers(tour.id), listBags(tour.id), listItineraries(tour.id)]);
  return json({ tour, stops, members, bags, itineraries, hotels: await hotelsForStops(stops) });
});

export const PATCH = handle(async (req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  return json({ tour: await updateTour(tour, await readJson<TourInput>(req)) });
});
export const PUT = PATCH;

export const DELETE = handle(async (_req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  await deleteTour(tour.id);
  return json({ ok: true });
});
