import { error, handle, json, readJson, requireTour } from '@/lib/http';
import { deleteBag, getBag, updateBag, type BagInput } from '@/lib/repo';

export const runtime = 'nodejs';
type Ctx = { params: Promise<{ id: string; bagId: string }> };

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const { id, bagId } = await params;
  const { tour } = await requireTour(id);
  const bag = await getBag(tour.id, bagId);
  if (!bag) return error('Bag not found', 404);
  return json({ bag: await updateBag(bag, await readJson<BagInput>(req)) });
});
export const PUT = PATCH;

export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const { id, bagId } = await params;
  const { tour } = await requireTour(id);
  return (await deleteBag(tour.id, bagId)) ? json({ ok: true }) : error('Bag not found', 404);
});
