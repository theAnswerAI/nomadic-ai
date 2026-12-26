import { error, handle, json, readJson, requireTour } from '@/lib/http';
import { deleteMember, getMember, updateMember, type MemberInput } from '@/lib/repo';

export const runtime = 'nodejs';
type Ctx = { params: Promise<{ id: string; memberId: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { id, memberId } = await params;
  const { tour } = await requireTour(id);
  const member = await getMember(tour.id, memberId);
  return member ? json({ member }) : error('Member not found', 404);
});

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const { id, memberId } = await params;
  const { tour } = await requireTour(id);
  const member = await getMember(tour.id, memberId);
  if (!member) return error('Member not found', 404);
  return json({ member: await updateMember(member, await readJson<MemberInput>(req)) });
});
export const PUT = PATCH;

export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const { id, memberId } = await params;
  const { tour } = await requireTour(id);
  return (await deleteMember(tour.id, memberId)) ? json({ ok: true }) : error('Member not found', 404);
});
