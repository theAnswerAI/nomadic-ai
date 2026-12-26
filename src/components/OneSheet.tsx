/* Tour Manager One-Sheet — pure render (no hooks) so both the app and the public share page can use it. */
import { buildLyftLink, buildUberLink } from '@/lib/exports';
import { FOLIO_LABEL } from '@/lib/mappers';
import { dayFromStop, scoreHotel, termsFor } from '@/lib/scoring';
import type { Hotel, PartyMember, Tour, TourStop } from '@/lib/types';
import { IntelChipsStatic } from './IntelChipsStatic';

type SheetTour = Pick<Tour, 'name' | 'artist_or_group' | 'profile' | 'folio_rule' | 'daytime_sleep'>;
type SheetMember = Pick<PartyMember, 'party_number' | 'name' | 'role' | 'room_number'>;

const fmt = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
};
const placeOf = (s: TourStop) => [s.city, s.region].filter(Boolean).join(', ');
const venueAddrOf = (s: TourStop) => s.venue_address || [s.venue_name, s.city, s.region].filter(Boolean).join(', ');
const maps = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
const PROFILE_LABEL: Record<string, string> = { touring: 'Touring Crew', film_production: 'Film / Production', convention: 'Convention', executive: 'Executive', creator_tour: 'Creator Tour' };

export default function OneSheet({ tour, stops, hotels, members, links = true, bagCount }: {
  tour: SheetTour; stops: TourStop[]; hotels: Record<string, Hotel>; members: SheetMember[]; links?: boolean; bagCount?: number;
}) {
  const terms = termsFor(tour.profile);
  return (
    <div className="sheet">
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <div className="grow">
          <div className="field-label">Tour manager one-sheet</div>
          <h1>{tour.name}</h1>
          <div className="sub">{[tour.artist_or_group, PROFILE_LABEL[tour.profile] || tour.profile, `${stops.length} stop${stops.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="small muted" style={{ textAlign: 'right' }}>Folio: {FOLIO_LABEL[tour.folio_rule]}{tour.daytime_sleep?.enabled ? <><br />Daytime sleep {tour.daytime_sleep.window || ''}</> : null}</div>
      </div>

      {stops.map((s) => {
        const h = s.selected_hotel_id ? hotels[s.selected_hotel_id] : undefined;
        const r = h ? scoreHotel(h, { profile: tour.profile, day: dayFromStop(s), trip: { has_bus_or_truck: s.travel_mode === 'bus' || s.travel_mode === 'drive' }, baseName: s.venue_name || undefined }) : null;
        const va = venueAddrOf(s);
        return (
          <div key={s.id} className="sheet-stop">
            <div className="row-between">
              <h2 style={{ margin: 0 }}>{fmt(s.date_iso)}{s.end_date_iso ? `–${fmt(s.end_date_iso)}` : ''} · {placeOf(s)}</h2>
              <span className="tag" style={{ textTransform: 'capitalize' }}>{s.day_type} · {s.travel_mode}</span>
            </div>
            <div className="grid-2" style={{ marginTop: 8 }}>
              <div className="stack-sm">
                <div><b>{s.venue_name || 'No venue'}</b><div className="small muted break">{va}</div></div>
                <div className="small">{terms.load_in} <b>{s.load_in_time || '—'}</b> · {terms.show} <b>{s.show_time || '—'}</b> · {terms.load_out} <b>{s.load_out_time || '—'}</b></div>
                {s.notes ? <div className="small pale">{s.notes}</div> : null}
                {links ? <div className="small no-print"><a href={maps(va)} target="_blank" rel="noreferrer">Venue map</a></div> : null}
              </div>
              <div className="stack-sm">
                {h ? (
                  <>
                    <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                      <div className="grow"><b>🏨 {h.name}</b><div className="small muted break">{h.address}{h.phone ? ` · ${h.phone}` : ''}</div></div>
                      <span className={`tag ${r?.score == null ? '' : r.score >= 75 ? 'green' : r.score >= 50 ? 'gold' : 'red'}`}>{r?.score ?? '—'} · {r?.confidence ?? 0}%</span>
                    </div>
                    <div className="small muted">{[h.distance_miles != null && `${h.distance_miles.toFixed(1)} mi`, h.walk_min != null && `${h.walk_min} min walk`, h.drive_min != null && `${h.drive_min} min drive`].filter(Boolean).join(' · ')}</div>
                    <IntelChipsStatic intel={h.road_intel} />
                    {h.road_intel.bus_parking_note ? <div className="small">Bus: {h.road_intel.bus_parking_note}</div> : null}
                    {links ? (
                      <div className="row small no-print">
                        <a href={h.google_maps_url || maps(`${h.name} ${h.address}`)} target="_blank" rel="noreferrer">Map</a>
                        {h.phone ? <a href={`tel:${h.phone.replace(/[^\d+]/g, '')}`}>Call</a> : null}
                        <a href={buildUberLink({ pickupAddress: h.address, dropoffAddress: va, dropoffNickname: s.venue_name })} target="_blank" rel="noreferrer">Uber → {terms.base}</a>
                        <a href={buildLyftLink({ pickupAddress: h.address, dropoffAddress: va })} target="_blank" rel="noreferrer">Lyft → {terms.base}</a>
                      </div>
                    ) : null}
                  </>
                ) : <div className="small muted">Hotel not selected yet.</div>}
              </div>
            </div>
          </div>
        );
      })}

      {members.length ? (
        <div className="sheet-stop">
          <h2 style={{ marginTop: 0 }}>Crew & rooms <span className="sub">· {members.length} people{bagCount != null ? ` · ${bagCount} bags` : ''}</span></h2>
          <div className="table-wrap" style={{ border: 'none' }}>
            <table className="tbl">
              <thead><tr><th>Party</th><th>Name</th><th>Role</th><th>Room</th></tr></thead>
              <tbody>{members.map((m) => <tr key={m.party_number + m.name}><td>{m.party_number}</td><td>{m.name}</td><td>{m.role || '—'}</td><td>{m.room_number || '—'}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      ) : null}
      <div className="small muted" style={{ marginTop: 14 }}>Generated by Nomadic AI. Road intel marked “?” is unverified — confirm with the hotel.</div>
    </div>
  );
}
