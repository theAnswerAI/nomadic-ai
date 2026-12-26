import { handle, json, readJson, requireTour, type IdParams } from '@/lib/http';
import { createMember, listMembers, type MemberInput } from '@/lib/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (_req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  return json({ members: await listMembers(tour.id) });
});

/** POST one member or { members: [...] }. Party numbers auto-assign (P01, P02…) when omitted. */
export const POST = handle(async (req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  const b = await readJson<MemberInput & { members?: MemberInput[] }>(req);
  const inputs = Array.isArray(b.members) ? b.members.slice(0, 200) : [b];
  const created = [];
  for (const m of inputs) created.push(await createMember(tour.id, m));
  return json({ members: created }, 201);
});
