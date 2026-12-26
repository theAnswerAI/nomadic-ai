import { error, handle, json } from '@/lib/http';
import { getTourByShareToken, hotelsForStops, listMembers, listStops } from '@/lib/repo';
import type { ShareData } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Public read-only tour sheet. Hides owner id, token and private member fields. */
export const GET = handle(async (_req: Request, { params }: { params: Promise<{ token: string }> }) => {
  const { token } = await params;
  const tour = await getTourByShareToken(token);
  if (!tour) return error('Share link not found or disabled', 404);
  const [stops, members] = await Promise.all([listStops(tour.id), listMembers(tour.id)]);
  const { user_id: _u, share_token: _t, ...publicTour } = tour;
  const data: ShareData = {
    tour: publicTour,
    stops,
    hotels: await hotelsForStops(stops),
    members: members.map((m) => ({ party_number: m.party_number, name: m.name, role: m.role, room_number: m.room_number })),
    generated_at: new Date().toISOString(),
  };
  return json(data);
});
