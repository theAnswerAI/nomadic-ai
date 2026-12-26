import { handle, json, readJson, requireTour, type IdParams } from '@/lib/http';
import { createBag, listBags, type BagInput } from '@/lib/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (_req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  return json({ bags: await listBags(tour.id) });
});

/** POST one bag or { bags: [...] }. Tag codes auto-assign (P03-01, P03-02…) when omitted. */
export const POST = handle(async (req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  const b = await readJson<BagInput & { bags?: BagInput[] }>(req);
  const inputs = Array.isArray(b.bags) ? b.bags.slice(0, 500) : [b];
  const created = [];
  for (const x of inputs) created.push(await createBag(tour.id, x));
  return json({ bags: created }, 201);
});
