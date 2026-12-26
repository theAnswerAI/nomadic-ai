import { handle, json, readJson, requireTour, type IdParams } from '@/lib/http';
import { setShare } from '@/lib/repo';
import type { Tour } from '@/lib/types';

export const runtime = 'nodejs';

const shareInfo = (req: Request, t: Tour) => ({
  share_enabled: t.share_enabled,
  share_token: t.share_token,
  share_url: t.share_enabled && t.share_token ? `${new URL(req.url).origin}/share/${t.share_token}` : null,
});

export const GET = handle(async (req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  return json(shareInfo(req, tour));
});

/** POST { enabled?: boolean (default true), rotate?: boolean } */
export const POST = handle(async (req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  const b = await readJson<{ enabled?: boolean; rotate?: boolean }>(req);
  const t = await setShare(tour, b.enabled !== false, !!b.rotate);
  return json(shareInfo(req, t));
});

export const DELETE = handle(async (req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  return json(shareInfo(req, await setShare(tour, false)));
});
