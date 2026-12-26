'use client';
import { BedDouble, Car, FileText, MapPin, Phone, Plus, StickyNote } from 'lucide-react';
import { scoreHotel, termsFor } from '@/lib/scoring';
import { fmtDate, mapsUrl, place, scoreCtx, stopVenueAddress } from './client';
import { HotelCard } from './hotels';
import type { AppCtx } from './NomadicApp';

export function StopStrip({ ctx }: { ctx: AppCtx }) {
  const { bundle, stop, setStopId } = ctx;
  if (!bundle.stops.length) return null;
  return (
    <div className="stop-strip" role="tablist" aria-label="Stops">
      {bundle.stops.map((s) => (
        <button key={s.id} role="tab" aria-selected={stop?.id === s.id} className={`stop-tile${stop?.id === s.id ? ' active' : ''}`} onClick={() => setStopId(s.id)}>
          <span className="d">{fmtDate(s.date_iso, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
          <span className="c">{s.city}</span>
          <span className="t">{s.day_type}{s.selected_hotel_id ? ' · ✓ hotel' : ''}</span>
        </button>
      ))}
    </div>
  );
}

export default function DayView({ ctx }: { ctx: AppCtx }) {
  const { bundle, stop, go } = ctx;
  const { tour } = bundle;
  const terms = termsFor(tour.profile);

  if (!stop) {
    return (
      <div className="view">
        <div className="card card-pad" style={{ textAlign: 'center' }}>
          <div className="h2">No stops yet</div>
          <p className="sub" style={{ margin: '8px 0 14px' }}>Paste your routing to build the day sheets.</p>
          <button className="btn primary" onClick={() => go('routing')}><Plus size={15} /> Paste a routing</button>
        </div>
      </div>
    );
  }

  const hotel = stop.selected_hotel_id ? bundle.hotels[stop.selected_hotel_id] : null;
  const result = hotel ? scoreHotel(hotel, scoreCtx(tour.profile, stop)) : null;
  const venue = stop.venue_id ? ctx.venueById[stop.venue_id] : null;
  const idx = bundle.stops.findIndex((s) => s.id === stop.id);

  return (
    <div className="view">
      <div className="view-head">
        <div className="grow">
          <div className="field-label">{tour.artist_or_group || tour.name} · Stop {idx + 1} of {bundle.stops.length}</div>
          <h1 className="h1">{place(stop)}</h1>
          <div className="sub" style={{ marginTop: 4 }}>{fmtDate(stop.date_iso, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}{stop.end_date_iso ? ` → ${fmtDate(stop.end_date_iso)}` : ''}</div>
        </div>
        <div className="row">
          <span className="tag steel" style={{ textTransform: 'capitalize' }}>{stop.day_type}</span>
          <span className="tag" style={{ textTransform: 'capitalize' }}>{stop.travel_mode === 'none' ? 'No travel' : stop.travel_mode}</span>
        </div>
      </div>

      <StopStrip ctx={ctx} />

      <div className="grid-main section">
        <div className="stack">
          <div className="card card-pad stack">
            <div className="row-between">
              <div className="grow">
                <div className="field-label">{terms.base}</div>
                <div className="h2 break">{stop.venue_name || 'No venue set'}</div>
                <div className="sub small break">{stopVenueAddress(stop)}</div>
              </div>
              <a className="btn sm" href={mapsUrl(stopVenueAddress(stop))} target="_blank" rel="noreferrer"><MapPin size={14} /> Map</a>
            </div>
            <div className="sched">
              <div><div className="k">{terms.load_in}</div><div className="v">{stop.load_in_time || '—'}</div></div>
              <div><div className="k">{terms.show}</div><div className="v">{stop.show_time || '—'}</div></div>
              <div><div className="k">{terms.load_out}</div><div className="v">{stop.load_out_time || '—'}</div></div>
            </div>
            {stop.notes ? <div className="note"><StickyNote size={13} style={{ verticalAlign: -2 }} /> {stop.notes}</div> : null}
            {venue?.official_website ? (
              <div className="small muted">Venue site: <a href={venue.official_website} target="_blank" rel="noreferrer">{venue.official_website.replace(/^https?:\/\//, '')}</a></div>
            ) : null}
            {tour.daytime_sleep?.enabled ? (
              <div className="note warn"><strong>Daytime sleepers</strong> · crew sleeps {tour.daytime_sleep.window || 'during the day'} — quiet high floors, no housekeeping, blackout.</div>
            ) : null}
          </div>

          <div>
            <div className="section-head"><div className="h3">Quick actions</div></div>
            <div className="actions">
              <button className="action" onClick={() => go('stays')}><span className="ic"><BedDouble size={17} /></span><b>Find stays</b><small>Score hotels near {terms.base}</small></button>
              <button className="action" onClick={() => (hotel ? ctx.openHandoff(hotel, stop) : go('stays'))}><span className="ic"><Phone size={17} /></span><b>Booking handoff</b><small>{hotel ? 'Call · email · group block' : 'Select a hotel first'}</small></button>
              <button className="action" onClick={() => go('roadops')}><span className="ic"><Car size={17} /></span><b>Rideshare</b><small>Hotel ↔ {terms.base}</small></button>
              <button className="action" onClick={() => go('exports')}><span className="ic"><FileText size={17} /></span><b>One-sheet</b><small>Print / PDF</small></button>
            </div>
          </div>
        </div>

        <div className="stack">
          <div className="section-head" style={{ marginBottom: 0 }}>
            <div className="h3">Selected hotel</div>
            <button className="btn sm ghost" onClick={() => go('stays')}>Change</button>
          </div>
          {hotel ? (
            <HotelCard hotel={hotel} result={result} selected onHandoff={() => ctx.openHandoff(hotel, stop)} />
          ) : (
            <div className="card card-pad empty">
              No hotel selected for this stop yet.
              <div style={{ marginTop: 12 }}><button className="btn primary sm" onClick={() => go('stays')}><BedDouble size={14} /> Pick a hotel</button></div>
            </div>
          )}
          {stop.shortlisted_hotel_ids.filter((id) => id !== stop.selected_hotel_id).length ? (
            <div className="card card-tight">
              <div className="field-label">Shortlist</div>
              <div className="stack-sm">
                {stop.shortlisted_hotel_ids.filter((id) => id !== stop.selected_hotel_id && bundle.hotels[id]).map((id) => {
                  const h = bundle.hotels[id]!;
                  const r = scoreHotel(h, scoreCtx(tour.profile, stop));
                  return (
                    <div key={id} className="row-between small">
                      <span className="ellipsis grow pale">{h.name}</span>
                      <span className="tag">{r.score ?? '—'} · {r.confidence}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
