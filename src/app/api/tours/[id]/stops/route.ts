import { handle, json, readJson, requireTour, type IdParams } from '@/lib/http';
import { createStops, hotelsForStops, listStops, type StopInput } from '@/lib/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (_req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  const stops = await listStops(tour.id);
  return json({ stops, hotels: await hotelsForStops(stops) });
});

/** POST a single stop or { stops: [...] }. */
export const POST = handle(async (req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  const b = await readJson<StopInput & { stops?: StopInput[] }>(req);
  const inputs = Array.isArray(b.stops) ? b.stops.slice(0, 200) : [b];
  return json({ stops: await createStops(tour.id, inputs) }, 201);
});
