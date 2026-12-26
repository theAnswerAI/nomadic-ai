import { handle, json, readJson, requireUser } from '@/lib/http';
import { createStops, createTour, listTours } from '@/lib/repo';
import type { StopInput, TourInput } from '@/lib/repo';
import { createSampleTourForUser } from '@/lib/seed-tour';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  const user = await requireUser();
  return json({ tours: await listTours(user.id) });
});

/** Create a tour. { sample: true } creates the sample tour; optional stops[] are inserted too. */
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const body = await readJson<TourInput & { sample?: boolean; stops?: StopInput[] }>(req);
  if (body.sample) return json({ tour: await createSampleTourForUser(user.id) }, 201);
  const tour = await createTour(user.id, body);
  const stops = Array.isArray(body.stops) && body.stops.length ? await createStops(tour.id, body.stops.slice(0, 200)) : [];
  return json({ tour, stops }, 201);
});
