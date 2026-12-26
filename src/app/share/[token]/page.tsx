import type { Metadata } from 'next';
import { Compass } from 'lucide-react';
import { getTourByShareToken, hotelsForStops, listBags, listMembers, listStops } from '@/lib/repo';
import OneSheet from '@/components/OneSheet';
import PrintButton from '@/components/PrintButton';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Tour sheet — Nomadic AI', robots: { index: false, follow: false } };

type Props = { params: Promise<{ token: string }> };

/** Public read-only team share page (no login). Reads the same data as GET /api/share/[token]. */
export default async function SharePage({ params }: Props) {
  const { token } = await params;
  let data: Awaited<ReturnType<typeof load>> = null;
  try { data = await load(token); } catch { data = null; }

  return (
    <div className="shell" style={{ paddingBottom: 40 }}>
      <header className="topbar">
        <div className="container topbar-inner" style={{ flexWrap: 'nowrap' }}>
          <a className="logo" href="/">
            <div className="logo-mark"><Compass size={18} /></div>
            <div className="logo-text"><span className="logo-name">Nomadic AI</span><span className="logo-tag">Team sheet · read-only</span></div>
          </a>
          {data ? <div className="topbar-actions"><PrintButton /></div> : null}
        </div>
      </header>
      <main className="container" style={{ paddingTop: 18 }}>
        {!data ? (
          <div className="card card-pad reveal" style={{ textAlign: 'center', maxWidth: 480, margin: '60px auto' }}>
            <div className="h2">Link not found or sharing disabled</div>
            <p className="sub" style={{ marginTop: 8 }}>Ask your tour manager for a fresh link. Shared sheets stop working when sharing is turned off or the link is replaced.</p>
            <a className="btn primary" href="/" style={{ marginTop: 16 }}>Go to Nomadic AI</a>
          </div>
        ) : (
          <div className="stack reveal">
            <div className="note no-print">Read-only view shared by the tour manager. Updated {new Date(data.tour.updated_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}.</div>
            <div id="share-sheet">
              <OneSheet tour={data.tour} stops={data.stops} hotels={data.hotels} members={data.members} bagCount={data.bagCount} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

async function load(token: string) {
  if (!token || token.length > 200) return null;
  const tour = await getTourByShareToken(token);
  if (!tour) return null;
  const [stops, members, bags] = await Promise.all([listStops(tour.id), listMembers(tour.id), listBags(tour.id)]);
  return {
    tour: { name: tour.name, artist_or_group: tour.artist_or_group, profile: tour.profile, folio_rule: tour.folio_rule, daytime_sleep: tour.daytime_sleep, updated_at: tour.updated_at },
    stops,
    hotels: await hotelsForStops(stops),
    members: members.map((m) => ({ party_number: m.party_number, name: m.name, role: m.role, room_number: m.room_number })),
    bagCount: bags.length,
  };
}
