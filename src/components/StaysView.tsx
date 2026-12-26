'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Database, Globe2, Info, MapPinned, Plus, RefreshCw, Search, Building2 } from 'lucide-react';
import { rankHotels } from '@/lib/scoring';
import type { FactList, Hotel, HotelProvider, Profile, TourStop, Venue } from '@/lib/types';
import { api, errMsg, fmtDate, place, scoreCtx, venueAddr } from './client';
import { AddHotelModal, HotelCard, IntelEditModal } from './hotels';
import { StopStrip } from './DayView';
import { Spinner, useToast } from './ui';
import type { AppCtx } from './NomadicApp';

const PRESET_TABS: { value: Profile; label: string }[] = [
  { value: 'touring', label: 'Touring Crew' },
  { value: 'film_production', label: 'Film/Production' },
  { value: 'convention', label: 'Convention/Exec' },
  { value: 'creator_tour', label: 'Creator Tour' },
];
const PROVIDER: Record<HotelProvider, { label: string; cls: string; Icon: typeof Globe2 }> = {
  google_places: { label: 'Google Places (live)', cls: 'green', Icon: Globe2 },
  openstreetmap: { label: 'OpenStreetMap (live)', cls: 'steel', Icon: MapPinned },
  seeded_db: { label: 'Seeded DB', cls: 'slate', Icon: Database },
};

interface SearchResult { hotels: Hotel[]; provider: HotelProvider; needsGoogleKey: boolean; notice?: string }

export default function StaysView({ ctx }: { ctx: AppCtx }) {
  const toast = useToast();
  const { bundle, stop, venues, venueById } = ctx;
  const { tour } = bundle;
  const [mode, setMode] = useState<'venue' | 'address'>(stop && !stop.venue_id && stop.venue_address ? 'address' : 'venue');
  const [venueId, setVenueId] = useState<string>(stop?.venue_id || venues[0]?.id || '');
  const [address, setAddress] = useState(stop && !stop.venue_id ? stop.venue_address || '' : '');
  const [preset, setPreset] = useState<Profile>(tour.profile === 'executive' ? 'convention' : tour.profile);
  const [rateCap, setRateCap] = useState('');
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [editHotel, setEditHotel] = useState<Hotel | null>(null);
  const [adding, setAdding] = useState(false);

  const search = useCallback(async (opts: { live?: boolean; mode?: 'venue' | 'address'; venueId?: string; address?: string } = {}) => {
    const m = opts.mode ?? mode;
    const vid = opts.venueId ?? venueId;
    const addr = (opts.address ?? address).trim();
    const q = new URLSearchParams();
    if (m === 'venue') { if (!vid) return; q.set('venueId', vid); } else { if (!addr) { toast('Type a venue address to search', 'error'); return; } q.set('address', addr); if (stop?.city) q.set('city', stop.city); }
    if (opts.live || m === 'address') q.set('live', '1');
    q.set('limit', '20');
    setLoading(true);
    try {
      const r = await api<SearchResult>(`/api/hotels/search?${q.toString()}`);
      setResult(r);
    } catch (e) { toast(errMsg(e), 'error'); } finally { setLoading(false); }
  }, [mode, venueId, address, stop?.city, toast]);

  // Re-anchor when the selected stop changes.
  useEffect(() => {
    if (!stop) { if (venueId) void search({ mode: 'venue' }); return; }
    if (stop.venue_id) { setMode('venue'); setVenueId(stop.venue_id); void search({ mode: 'venue', venueId: stop.venue_id }); }
    else if (stop.venue_address) { setMode('address'); setAddress(stop.venue_address); void search({ mode: 'address', address: stop.venue_address }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stop?.id]);

  const merged = useMemo(() => {
    const map = new Map<string, Hotel>();
    for (const h of result?.hotels || []) map.set(h.id, bundle.hotels[h.id] || h);
    if (stop) for (const id of [stop.selected_hotel_id, ...stop.shortlisted_hotel_ids]) if (id && bundle.hotels[id] && !map.has(id)) {
      const h = bundle.hotels[id]!;
      if (mode === 'venue' ? h.venue_id === venueId || id === stop.selected_hotel_id : true) map.set(id, h);
    }
    return [...map.values()];
  }, [result, bundle.hotels, stop, mode, venueId]);

  const cap = rateCap.trim() && isFinite(Number(rateCap)) ? Number(rateCap) : null;
  const ranked = useMemo(() => rankHotels(merged, scoreCtx(preset, stop, cap)), [merged, preset, stop, cap]);

  const replaceHotel = (h: Hotel) => {
    setResult((r) => (r ? { ...r, hotels: r.hotels.map((x) => (x.id === h.id ? h : x)) } : r));
    ctx.updateHotel(h);
  };
  const patchStop = async (s: TourStop, body: Record<string, unknown>, hotel: Hotel, msg: string) => {
    try {
      const r = await api<{ stop: TourStop }>(`/api/tours/${tour.id}/stops/${s.id}`, { method: 'PATCH', body });
      ctx.updateHotel(hotel);
      ctx.updateStop(r.stop);
      toast(msg, 'success');
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  const venue = mode === 'venue' ? venueById[venueId] : null;
  const prov = result ? PROVIDER[result.provider] : null;

  return (
    <div className="view">
      <div className="view-head">
        <div className="grow">
          <div className="field-label">Stays{stop ? ` · ${place(stop)} · ${fmtDate(stop.date_iso)}` : ''}</div>
          <h1 className="h1">Venue-anchored hotels</h1>
        </div>
        <button className="btn sm" onClick={() => setAdding(true)}><Plus size={14} /> Add hotel</button>
      </div>
      <StopStrip ctx={ctx} />

      <div className="card card-pad stack section" style={{ marginTop: 12 }}>
        <div className="seg">
          <button className={mode === 'venue' ? 'on' : ''} onClick={() => { setMode('venue'); void search({ mode: 'venue' }); }}><Building2 size={13} style={{ verticalAlign: -2 }} /> Seeded venues</button>
          <button className={mode === 'address' ? 'on' : ''} onClick={() => setMode('address')}><Search size={13} style={{ verticalAlign: -2 }} /> Any address</button>
        </div>
        {mode === 'venue' ? (
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <select className="select grow" value={venueId} onChange={(e) => { setVenueId(e.target.value); void search({ mode: 'venue', venueId: e.target.value }); }} aria-label="Venue">
              {venues.map((v) => <option key={v.id} value={v.id}>{v.official_name} — {v.address.city}, {v.address.region}</option>)}
            </select>
            <button className="btn" onClick={() => search({ live: true })} disabled={loading} title="Live lookup via Google Places or OpenStreetMap"><RefreshCw size={15} /><span className="only-desktop">Live lookup</span></button>
          </div>
        ) : (
          <form className="row" style={{ flexWrap: 'nowrap' }} onSubmit={(e) => { e.preventDefault(); void search({ mode: 'address' }); }}>
            <div className="search-wrap grow"><Search size={15} /><input className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Search any venue address..." /></div>
            <button className="btn primary" type="submit" disabled={loading}>{loading ? <Spinner /> : <Search size={15} />}<span className="only-desktop">Search</span></button>
          </form>
        )}

        <div>
          <div className="field-label">Industry preset — re-scores live</div>
          <div className="pill-scroll">
            {PRESET_TABS.map((p) => <button key={p.value} className={`pill${preset === p.value ? ' on' : ''}`} onClick={() => setPreset(p.value)}>{p.label}</button>)}
          </div>
        </div>
        <div className="row">
          <label className="small muted" htmlFor="cap">Rate cap $</label>
          <input id="cap" className="input" style={{ width: 100 }} inputMode="numeric" value={rateCap} onChange={(e) => setRateCap(e.target.value)} placeholder="none" />
          {prov ? <span className={`tag ${prov.cls}`}><prov.Icon size={12} /> {prov.label}</span> : null}
          {result ? <span className="small muted">{ranked.length} hotels</span> : null}
        </div>
        {result?.needsGoogleKey || result?.notice ? (
          <div className="note"><Info size={13} style={{ verticalAlign: -2 }} /> {result.notice || ''}{result.needsGoogleKey && !(result.notice || '').includes('GOOGLE_MAPS_API_KEY') ? <> {result.notice ? ' ' : ''}<strong>GOOGLE_MAPS_API_KEY</strong> is needed for Google Places ratings and live traffic drive times; without it, live lookups use OpenStreetMap and distances are straight-line estimates.</> : null}</div>
        ) : null}
      </div>

      {venue ? <VenueIntel venue={venue} /> : null}

      <div className="section">
        {loading && !result ? <div className="empty"><Spinner /> Finding hotels…</div> : null}
        {result && !ranked.length ? <div className="card empty">No hotels found here yet. Try a live lookup or add one the crew knows.</div> : null}
        <div className="grid-auto" style={{ opacity: loading ? 0.6 : 1 }}>
          {ranked.map((r) => {
            const selected = stop?.selected_hotel_id === r.hotel.id;
            const shortlisted = !!stop?.shortlisted_hotel_ids.includes(r.hotel.id);
            return (
              <HotelCard
                key={r.hotel.id} hotel={r.hotel} result={r.result} rank={r.rank} label={r.label} selected={selected} shortlisted={shortlisted}
                onSelect={stop ? () => patchStop(stop, { selected_hotel_id: r.hotel.id, add_shortlist: r.hotel.id }, r.hotel, `${r.hotel.name} selected for ${stop.city}`) : undefined}
                onShortlist={stop ? () => patchStop(stop, shortlisted ? { remove_shortlist: r.hotel.id } : { add_shortlist: r.hotel.id }, r.hotel, shortlisted ? 'Removed from shortlist' : 'Added to shortlist') : undefined}
                onEdit={() => setEditHotel(r.hotel)}
                onHandoff={() => ctx.openHandoff(r.hotel, stop)}
              />
            );
          })}
        </div>
      </div>

      {editHotel ? <IntelEditModal hotel={editHotel} profile={preset} onClose={() => setEditHotel(null)} onSaved={replaceHotel} /> : null}
      {adding ? (
        <AddHotelModal venueId={mode === 'venue' ? venueId : null} city={venue?.address.city || stop?.city || null} onClose={() => setAdding(false)}
          onAdded={(h) => { setResult((r) => ({ hotels: [h, ...(r?.hotels || [])], provider: r?.provider || 'seeded_db', needsGoogleKey: r?.needsGoogleKey ?? false, notice: r?.notice })); ctx.updateHotel(h); }} />
      ) : null}
    </div>
  );
}

/* ---------- Venue intel ---------- */
function Facts({ list }: { list?: FactList | unknown }) {
  if (!list || list === 'unknown') return <div className="small muted">Unknown — not in official sources yet.</div>;
  if (!Array.isArray(list)) return <Any v={list} />;
  return <>{list.map((f, i) => <Any key={i} v={f} />)}</>;
}
function Any({ v }: { v: unknown }) {
  if (v == null || v === 'unknown') return <div className="small muted">Unknown</div>;
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return <div className="fact">{String(v)}</div>;
  if (Array.isArray(v)) return <>{v.map((x, i) => <Any key={i} v={x} />)}</>;
  const o = v as Record<string, unknown>;
  if (typeof o.text === 'string') return <div className={`fact${o.kind === 'quote' ? ' quote' : ''}`}>{o.kind === 'quote' ? `“${o.text}”` : o.text}{o.source ? <small>Source: {String(o.source)}</small> : null}</div>;
  if ('config' in o && 'value' in o) return <div className="fact"><b>{String(o.config)}</b>: {typeof o.value === 'number' ? o.value.toLocaleString() : String(o.value)}{o.source ? <small>Source: {String(o.source)}</small> : null}</div>;
  const entries = Object.entries(o).filter(([, x]) => x != null && x !== '');
  if (!entries.length) return <div className="small muted">Unknown</div>;
  return <>{entries.map(([k, x]) => <div key={k}><div className="small" style={{ color: 'var(--steel)', marginTop: 6, textTransform: 'capitalize' }}>{k.replace(/_/g, ' ')}</div><Any v={x} /></div>)}</>;
}

function VenueIntel({ venue }: { venue: Venue }) {
  return (
    <details className="card card-pad collapse section" style={{ marginTop: 12 }}>
      <summary>
        <div className="grow">
          <div className="field-label">Venue intel</div>
          <div className="h3 break">{venue.official_name}</div>
          <div className="sub small break">{venueAddr(venue)}{venue.last_verified ? ` · verified ${venue.last_verified}` : ''}</div>
        </div>
        <ChevronDown className="chev" size={18} />
      </summary>
      <div className="grid-2" style={{ marginTop: 14 }}>
        <div className="stack-sm">
          <div className="h3">Capacities</div><Facts list={venue.capacities} />
          <div className="h3" style={{ marginTop: 8 }}>Load-in</div><Any v={venue.load_in} />
          <div className="h3" style={{ marginTop: 8 }}>Back of house</div><Facts list={venue.production_back_of_house} />
        </div>
        <div className="stack-sm">
          <div className="h3">Bus / oversized parking</div><Facts list={venue.parking?.bus_oversized} />
          <div className="h3" style={{ marginTop: 8 }}>Guest parking</div><Facts list={venue.parking?.guest} />
          <div className="h3" style={{ marginTop: 8 }}>Rideshare drop-off</div><Facts list={venue.rideshare_dropoff} />
          <div className="h3" style={{ marginTop: 8 }}>Public transit</div><Facts list={venue.public_transit} />
        </div>
      </div>
      {venue.conflicts?.length ? <div className="note warn" style={{ marginTop: 12 }}><strong>Source conflicts:</strong> {venue.conflicts.map((c) => c.description).join(' · ')}</div> : null}
      {venue.sources?.length ? (
        <div className="small muted" style={{ marginTop: 12 }}>
          Sources: {venue.sources.map((s, i) => <span key={s.id}>{i ? ' · ' : ''}<a href={s.url} target="_blank" rel="noreferrer">{s.publisher || s.id}</a></span>)}
        </div>
      ) : null}
    </details>
  );
}
