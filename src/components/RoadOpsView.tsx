'use client';
import { useEffect, useMemo, useState } from 'react';
import { Car, Dice5, ExternalLink, KeyRound, MapPin, Package, Plane, Plus, RefreshCw, Save, ShoppingCart, Sparkles, X } from 'lucide-react';
import { buildLyftLink, buildRunnerLinks, buildUberLink } from '@/lib/exports';
import { termsFor } from '@/lib/scoring';
import type { ItineraryResult } from '@/lib/types';
import { api, errMsg, fmtDate, place, stopVenueAddress } from './client';
import { StopStrip } from './DayView';
import { CopyButton, Field, Spinner, useToast } from './ui';
import type { AppCtx } from './NomadicApp';

type Sub = 'rides' | 'itinerary' | 'runner';

export default function RoadOpsView({ ctx }: { ctx: AppCtx }) {
  const [sub, setSub] = useState<Sub>('rides');
  return (
    <div className="view">
      <div className="view-head">
        <div><div className="field-label">Road ops{ctx.stop ? ` · ${place(ctx.stop)} · ${fmtDate(ctx.stop.date_iso)}` : ''}</div><h1 className="h1">On the ground</h1></div>
      </div>
      <StopStrip ctx={ctx} />
      <div className="seg block" style={{ margin: '12px 0 16px' }}>
        <button className={sub === 'rides' ? 'on' : ''} onClick={() => setSub('rides')}><Car size={13} style={{ verticalAlign: -2 }} /> Rideshare</button>
        <button className={sub === 'itinerary' ? 'on' : ''} onClick={() => setSub('itinerary')}><Sparkles size={13} style={{ verticalAlign: -2 }} /> Day-off AI</button>
        <button className={sub === 'runner' ? 'on' : ''} onClick={() => setSub('runner')}><Package size={13} style={{ verticalAlign: -2 }} /> Runner</button>
      </div>
      {!ctx.stop ? <div className="card empty">Add a stop on the Routing tab first.</div> : sub === 'rides' ? <Rides ctx={ctx} /> : sub === 'itinerary' ? <Itinerary ctx={ctx} /> : <Runner ctx={ctx} />}
    </div>
  );
}

/* ---------- Group rideshare ---------- */
function Rides({ ctx }: { ctx: AppCtx }) {
  const stop = ctx.stop!;
  const hotel = stop.selected_hotel_id ? ctx.bundle.hotels[stop.selected_hotel_id] : null;
  const terms = termsFor(ctx.bundle.tour.profile);
  const venueA = stopVenueAddress(stop);
  const hotelA = hotel?.address || '';
  const [airport, setAirport] = useState(`${place(stop)} airport`);
  const [pickup, setPickup] = useState('');
  const [dropoff, setDropoff] = useState('');
  const [billing, setBilling] = useState<'crew' | 'business'>('crew');
  const [riders, setRiders] = useState(Math.max(1, ctx.bundle.members.length));
  const [time, setTime] = useState(stop.load_in_time ? addMin(stop.load_in_time, -45) : '');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setAirport(`${place(stop)} airport`); setTime(stop.load_in_time ? addMin(stop.load_in_time, -45) : ''); }, [stop.id]);

  const routes = [
    { key: 'hv', label: `Hotel → ${terms.base}`, from: hotelA, to: venueA, toName: stop.venue_name, Icon: MapPin, need: !hotel && 'Select a hotel for this stop' },
    { key: 'vh', label: `${cap(terms.base)} → Hotel`, from: venueA, to: hotelA, toName: hotel?.name, Icon: MapPin, need: !hotel && 'Select a hotel for this stop' },
    { key: 'ah', label: 'Airport → Hotel', from: airport, to: hotelA || venueA, toName: hotel?.name || stop.venue_name, Icon: Plane, need: null },
    { key: 'cu', label: 'Custom', from: pickup, to: dropoff, toName: null, Icon: Car, need: !dropoff && 'Enter a drop-off address' },
  ];
  const cars = Math.ceil(riders / 4);
  const dispatch = [
    `🚐 ${ctx.bundle.tour.name} — rides ${fmtDate(stop.date_iso)} (${place(stop)})`,
    time ? `Lobby call ${time}. ${riders} riders ≈ ${cars} car${cars === 1 ? '' : 's'} (4 per car; UberXL/Lyft XL fits 6).` : `${riders} riders ≈ ${cars} car${cars === 1 ? '' : 's'}.`,
    hotel ? `Pickup: ${hotel.name}, ${hotelA}` : '',
    `Drop-off: ${stop.venue_name || terms.base}, ${venueA}`,
    billing === 'crew'
      ? 'Billing: book in your own Uber/Lyft app (link below) and expense per tour policy — keep the receipt.'
      : 'Billing: TM books on the master Uber/Lyft Business account. Do NOT book yourself — wait for your driver name and plate in this thread.',
    hotelA ? `Uber: ${buildUberLink({ pickupAddress: hotelA, dropoffAddress: venueA, dropoffNickname: stop.venue_name })}` : '',
    hotelA ? `Lyft: ${buildLyftLink({ pickupAddress: hotelA, dropoffAddress: venueA })}` : '',
  ].filter(Boolean).join('\n');

  return (
    <div className="grid-main">
      <div className="stack">
        <div className="card card-pad stack">
          <div className="form-grid">
            <Field label="Airport / arrival point" span><input className="input" value={airport} onChange={(e) => setAirport(e.target.value)} /></Field>
            <Field label="Custom pickup"><input className="input" value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder="Current location if empty" /></Field>
            <Field label="Custom drop-off"><input className="input" value={dropoff} onChange={(e) => setDropoff(e.target.value)} placeholder="Address" /></Field>
          </div>
        </div>
        {routes.map((r) => (
          <div key={r.key} className="card card-tight">
            <div className="row-between">
              <div className="grow">
                <div className="h3"><r.Icon size={14} style={{ verticalAlign: -2, color: 'var(--steel)' }} /> {r.label}</div>
                <div className="small muted break">{r.from || 'Current location'} → {r.to || '—'}</div>
              </div>
              {r.need ? <span className="small" style={{ color: 'var(--gold)' }}>{r.need}</span> : (
                <div className="btn-row">
                  <a className="btn sm primary" href={buildUberLink({ pickupAddress: r.from || null, dropoffAddress: r.to, dropoffNickname: r.toName })} target="_blank" rel="noreferrer">Uber <ExternalLink size={12} /></a>
                  <a className="btn sm slate" href={buildLyftLink({ pickupAddress: r.from || null, dropoffAddress: r.to })} target="_blank" rel="noreferrer">Lyft <ExternalLink size={12} /></a>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="card card-pad stack">
        <div className="h3">Dispatch message</div>
        <div className="seg block">
          <button className={billing === 'crew' ? 'on' : ''} onClick={() => setBilling('crew')}>Push to crew apps — crew pays</button>
          <button className={billing === 'business' ? 'on' : ''} onClick={() => setBilling('business')}>Master Uber/Lyft Business</button>
        </div>
        <div className="form-grid">
          <Field label="Riders"><input className="input" type="number" min={1} value={riders} onChange={(e) => setRiders(Math.max(1, Number(e.target.value) || 1))} /></Field>
          <Field label="Lobby call"><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        </div>
        <div className="pre">{dispatch}</div>
        <CopyButton className="btn primary" text={dispatch} label="Copy dispatch message" />
        <div className="small muted">Links open the rider’s own app pre-filled. Nomadic AI never books or pays for rides.</div>
      </div>
    </div>
  );
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function addMin(t: string, d: number) {
  const [h, m] = t.split(':').map(Number);
  const x = ((h! * 60 + m! + d) % 1440 + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
}

/* ---------- AI day-off itinerary ---------- */
const INTERESTS = ['food', 'coffee', 'music', 'museums', 'outdoors', 'fitness', 'shopping', 'nightlife', 'rest', 'laundry', 'sightseeing'];
interface Prefs { food: string; interests: string[]; shopping: string; budget: 'low' | 'mid' | 'high'; pace: 'chill' | 'balanced' | 'packed'; start_time: string; end_time: string; party_size: number; dietary: string }
const DEFAULT_PREFS: Prefs = { food: 'local favourites, late-night tacos', interests: ['food', 'coffee', 'rest'], shopping: '', budget: 'mid', pace: 'balanced', start_time: '11:00', end_time: '22:00', party_size: 2, dietary: '' };
interface ItinResponse { itinerary: ItineraryResult; needsApiKey: boolean; provider: string; notice?: string }

function Itinerary({ ctx }: { ctx: AppCtx }) {
  const toast = useToast();
  const stop = ctx.stop!;
  const key = `nomadic.prefs.${ctx.bundle.tour.id}`;
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [surprise, setSurprise] = useState(false);
  const [busy, setBusy] = useState(false);
  const saved = useMemo(() => {
    const hit = ctx.bundle.itineraries.find((i) => i.stop_id === stop.id);
    return hit ? ({ itinerary: hit.result as ItineraryResult, needsApiKey: hit.provider === 'stub', provider: hit.provider } as ItinResponse) : null;
  }, [ctx.bundle.itineraries, stop.id]);
  const [out, setOut] = useState<ItinResponse | null>(saved);
  useEffect(() => { setOut(saved); }, [saved]);
  useEffect(() => {
    try { const raw = localStorage.getItem(key); if (raw) setPrefs({ ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Prefs>) }); } catch { /* ignore */ }
  }, [key]);

  const savePrefs = () => { localStorage.setItem(key, JSON.stringify(prefs)); toast('Preferences saved for this tour', 'success'); };
  const toggle = (i: string) => setPrefs((p) => ({ ...p, interests: p.interests.includes(i) ? p.interests.filter((x) => x !== i) : [...p.interests, i].slice(0, 8) }));

  const generate = async (forceSurprise = surprise) => {
    setBusy(true);
    let p = prefs;
    if (forceSurprise) {
      const pool = [...INTERESTS].sort(() => Math.random() - 0.5).slice(0, 3 + Math.floor(Math.random() * 2));
      p = { ...prefs, interests: pool, pace: (['chill', 'balanced', 'packed'] as const)[Math.floor(Math.random() * 3)]! };
    }
    const notes = [p.food && `Food vibes: ${p.food}.`, p.shopping && `Shopping: ${p.shopping}.`, forceSurprise && 'Surprise me — pick unexpected, local-only spots.'].filter(Boolean).join(' ');
    try {
      const r = await api<ItinResponse>(`/api/tours/${ctx.bundle.tour.id}/itinerary`, {
        body: { stop_id: stop.id, interests: p.interests, budget: p.budget, pace: p.pace, start_time: p.start_time, end_time: p.end_time, party_size: p.party_size, dietary: p.dietary, notes },
      });
      setOut(r);
      toast(r.needsApiKey ? 'Preview itinerary ready (no AI key set)' : `Itinerary generated with ${r.provider}`, r.needsApiKey ? 'info' : 'success');
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="grid-2">
      <div className="card card-pad stack">
        <div className="row-between"><div className="h3">Preferences</div><label className="check"><input type="checkbox" checked={surprise} onChange={(e) => setSurprise(e.target.checked)} /> <Dice5 size={14} /> Surprise Me</label></div>
        <Field label="Food vibes"><input className="input" value={prefs.food} onChange={(e) => setPrefs({ ...prefs, food: e.target.value })} placeholder="BBQ, vegan, late-night diners…" /></Field>
        <div>
          <label className="lbl">Activities</label>
          <div className="chips">{INTERESTS.map((i) => <button key={i} className={`pill${prefs.interests.includes(i) ? ' on' : ''}`} style={{ textTransform: 'capitalize' }} onClick={() => toggle(i)} disabled={surprise}>{i}</button>)}</div>
        </div>
        <Field label="Shopping"><input className="input" value={prefs.shopping} onChange={(e) => setPrefs({ ...prefs, shopping: e.target.value })} placeholder="Record stores, vintage, pharmacy run…" /></Field>
        <div className="form-grid">
          <Field label="Budget"><div className="seg block">{(['low', 'mid', 'high'] as const).map((b) => <button key={b} className={prefs.budget === b ? 'on' : ''} onClick={() => setPrefs({ ...prefs, budget: b })}>{b === 'low' ? '$' : b === 'mid' ? '$$' : '$$$'}</button>)}</div></Field>
          <Field label="Pace"><div className="seg block">{(['chill', 'balanced', 'packed'] as const).map((b) => <button key={b} className={prefs.pace === b ? 'on' : ''} onClick={() => setPrefs({ ...prefs, pace: b })} disabled={surprise} style={{ textTransform: 'capitalize' }}>{b}</button>)}</div></Field>
          <Field label="Start"><input className="input" type="time" value={prefs.start_time} onChange={(e) => setPrefs({ ...prefs, start_time: e.target.value })} /></Field>
          <Field label="End"><input className="input" type="time" value={prefs.end_time} onChange={(e) => setPrefs({ ...prefs, end_time: e.target.value })} /></Field>
          <Field label="Party size"><input className="input" type="number" min={1} max={60} value={prefs.party_size} onChange={(e) => setPrefs({ ...prefs, party_size: Math.max(1, Number(e.target.value) || 1) })} /></Field>
          <Field label="Dietary"><input className="input" value={prefs.dietary} onChange={(e) => setPrefs({ ...prefs, dietary: e.target.value })} placeholder="GF, halal…" /></Field>
        </div>
        <div className="btn-row">
          <button className="btn primary" onClick={() => generate()} disabled={busy}>{busy ? <Spinner /> : <Sparkles size={15} />} {surprise ? 'Surprise me' : 'Build day off'}</button>
          <button className="btn" onClick={savePrefs}><Save size={15} /> Save preferences</button>
        </div>
      </div>

      <div className="stack">
        {out?.needsApiKey ? (
          <div className="note warn"><KeyRound size={13} style={{ verticalAlign: -2 }} /> <strong>Live AI generation needs an API key.</strong> Set <code>ANTHROPIC_API_KEY</code> or <code>OPENAI_API_KEY</code> on the server for place-specific plans. Below is a structured, preference-matched preview — your preferences still save.</div>
        ) : out?.notice ? <div className="note warn">{out.notice}</div> : null}
        {!out ? (
          <div className="card empty">Set preferences and build a day-off plan for {place(stop)}.</div>
        ) : (
          <div className="card card-pad stack">
            <div className="row-between">
              <div className="grow"><div className="h2">{out.itinerary.title}</div><div className="sub small">{out.itinerary.summary}</div></div>
              <button className="btn sm" onClick={() => generate()} disabled={busy}>{busy ? <Spinner /> : <RefreshCw size={14} />} Regenerate</button>
            </div>
            <div className="row small"><span className={`tag ${out.provider === 'stub' ? 'gold' : 'green'}`}>{out.provider === 'stub' ? 'Preview' : out.provider}</span>{out.itinerary.model ? <span className="tag">{out.itinerary.model}</span> : null}</div>
            <div className="timeline">
              {out.itinerary.blocks.map((b, i) => (
                <div key={i} className="tl-item">
                  <div className="tl-time">{b.time}</div>
                  <div className="stack-sm" style={{ gap: 3 }}>
                    <div style={{ fontWeight: 600 }}>{b.title} {b.est_cost ? <span className="tag" style={{ marginLeft: 4 }}>{b.est_cost}</span> : null}</div>
                    <div className="small pale">{b.description}</div>
                    {b.location ? <div className="small muted">{b.map_url ? <a href={b.map_url} target="_blank" rel="noreferrer"><MapPin size={11} style={{ verticalAlign: -1 }} /> {b.location}</a> : b.location}</div> : null}
                  </div>
                </div>
              ))}
            </div>
            {out.itinerary.tips?.length ? <div className="note">{out.itinerary.tips.map((t) => <div key={t}>• {t}</div>)}</div> : null}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Virtual runner ---------- */
const ESSENTIALS = ['Water (24pk)', 'Electrolytes', 'Coffee', 'Ibuprofen', 'Throat lozenges', 'Phone chargers', 'Gaffer tape', 'AA batteries', 'Socks', 'Laundry pods', 'Fruit', 'Protein bars', 'Hand sanitizer', 'Earplugs'];

function Runner({ ctx }: { ctx: AppCtx }) {
  const stop = ctx.stop!;
  const hotel = stop.selected_hotel_id ? ctx.bundle.hotels[stop.selected_hotel_id] : null;
  const [target, setTarget] = useState<'hotel' | 'venue' | 'custom'>(hotel ? 'hotel' : 'venue');
  const [custom, setCustom] = useState('');
  const [items, setItems] = useState<string[]>(['Water (24pk)', 'Electrolytes']);
  const [extra, setExtra] = useState('');
  useEffect(() => { setTarget(hotel ? 'hotel' : 'venue'); }, [hotel?.id]);
  const address = target === 'hotel' && hotel ? `${hotel.name}, ${hotel.address}` : target === 'venue' ? `${stop.venue_name ? stop.venue_name + ', ' : ''}${stopVenueAddress(stop)}` : custom;
  const links = address ? buildRunnerLinks({ deliveryAddress: address, items }) : null;
  const add = () => { const v = extra.trim(); if (v && !items.includes(v)) setItems([...items, v]); setExtra(''); };
  const note = links ? `${links.frontDeskNote}\n\nGuest: ${ctx.bundle.tour.name}${target === 'venue' ? ' (deliver to production office / stage door)' : ''}` : '';

  return (
    <div className="grid-2">
      <div className="card card-pad stack">
        <div className="h3">Deliver to</div>
        <div className="seg block">
          <button className={target === 'hotel' ? 'on' : ''} onClick={() => setTarget('hotel')} disabled={!hotel}>Hotel</button>
          <button className={target === 'venue' ? 'on' : ''} onClick={() => setTarget('venue')}>{cap(termsFor(ctx.bundle.tour.profile).base)}</button>
          <button className={target === 'custom' ? 'on' : ''} onClick={() => setTarget('custom')}>Custom</button>
        </div>
        {target === 'custom' ? <input className="input" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Delivery address" /> : <div className="small pale break">{address}</div>}
        <div>
          <label className="lbl">Road essentials</label>
          <div className="chips">{[...new Set([...ESSENTIALS, ...items])].map((i) => <button key={i} className={`pill${items.includes(i) ? ' on' : ''}`} onClick={() => setItems(items.includes(i) ? items.filter((x) => x !== i) : [...items, i])}>{i}</button>)}</div>
        </div>
        <form className="row" style={{ flexWrap: 'nowrap' }} onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input className="input grow" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Add a custom item…" />
          <button className="btn" type="submit"><Plus size={15} /></button>
        </form>
        {items.length ? <div className="chips">{items.map((i) => <span key={i} className="tag steel">{i} <button onClick={() => setItems(items.filter((x) => x !== i))} aria-label={`Remove ${i}`}><X size={11} /></button></span>)}</div> : null}
      </div>
      <div className="card card-pad stack">
        <div className="h3">Handoff</div>
        {!links ? <div className="empty">Enter a delivery address.</div> : (
          <>
            <div className="btn-row">
              <a className="btn primary" href={links.instacartUrl} target="_blank" rel="noreferrer"><ShoppingCart size={15} /> Instacart</a>
              <a className="btn" href={links.walmartUrl} target="_blank" rel="noreferrer"><ShoppingCart size={15} /> Walmart</a>
              <a className="btn slate" href={links.uberDirectUrl} target="_blank" rel="noreferrer"><Package size={15} /> Uber Direct / Eats</a>
            </div>
            <div className="small muted">Paste the address at checkout. Nomadic AI never places orders or stores cards.</div>
            <div className="h3" style={{ marginTop: 6 }}>Front desk / bell desk note</div>
            <div className="pre">{note}</div>
            <CopyButton className="btn" text={note} label="Copy desk note" />
          </>
        )}
      </div>
    </div>
  );
}
