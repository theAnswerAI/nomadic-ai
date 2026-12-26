'use client';
import { useMemo, useRef, useState } from 'react';
import { CalendarCheck, Check, ExternalLink, Globe, Mail, MapPin, Pencil, Phone, Printer, Star } from 'lucide-react';
import { generateGroupBlockEmail } from '@/lib/exports';
import { FOLIO_LABEL } from '@/lib/mappers';
import type { Hotel, PartyMember, RoadIntel, ScoreResult, Tour, TourStop, Tri } from '@/lib/types';
import { api, errMsg, fmtDate, hotelMapsUrl, place, printElement, telUrl } from './client';
import { Confidence, CopyButton, Field, HotelMetrics, IntelChips, Modal, ScoreBadge, Spinner, TriSeg, useToast } from './ui';

/* ---------- Hotel card ---------- */
export function HotelCard({ hotel, result, rank, label, selected, shortlisted, onSelect, onShortlist, onEdit, onHandoff, compact }: {
  hotel: Hotel; result: ScoreResult | null; rank?: number; label?: string | null; selected?: boolean; shortlisted?: boolean;
  onSelect?: () => void; onShortlist?: () => void; onEdit?: () => void; onHandoff?: () => void; compact?: boolean;
}) {
  return (
    <div className={`card hotel-card${selected ? ' selected' : ''}`}>
      <div className="hotel-head">
        <ScoreBadge result={result} />
        <div className="grow stack-sm" style={{ gap: 4 }}>
          <div className="row" style={{ gap: 6 }}>
            {rank ? <span className="tag">#{rank}</span> : null}
            {label ? <span className="tag green">{label}</span> : null}
            {selected ? <span className="tag steel"><Check size={11} /> Selected</span> : null}
            {shortlisted && !selected ? <span className="tag slate"><Star size={11} /> Shortlist</span> : null}
          </div>
          <div className="hotel-name">{hotel.name}</div>
          <div className="sub small break">{hotel.address}</div>
          <HotelMetrics hotel={hotel} />
        </div>
      </div>
      <Confidence result={result} />
      <IntelChips intel={hotel.road_intel} />
      {!compact && result?.why ? <div className="body-pale small">{result.why}</div> : null}
      {hotel.road_intel.bus_parking_note ? <div className="small muted break">Bus: {hotel.road_intel.bus_parking_note}</div> : null}
      <div className="btn-row">
        {onSelect ? <button className={`btn sm ${selected ? '' : 'primary'}`} onClick={onSelect} disabled={selected}><CalendarCheck size={14} /> {selected ? 'Selected' : 'Select for stop'}</button> : null}
        {onShortlist ? <button className="btn sm" onClick={onShortlist}><Star size={14} fill={shortlisted ? 'currentColor' : 'none'} /> {shortlisted ? 'Shortlisted' : 'Shortlist'}</button> : null}
        {onHandoff ? <button className="btn sm slate" onClick={onHandoff}><Phone size={14} /> Booking handoff</button> : null}
        {onEdit ? <button className="btn sm ghost" onClick={onEdit}><Pencil size={14} /> Edit road intel</button> : null}
      </div>
    </div>
  );
}

/* ---------- Edit road intel ---------- */
const TRI_FIELDS: [keyof RoadIntel, string][] = [
  ['bus_parking', 'Bus / truck parking'], ['day_rooms', 'Day rooms'], ['quiet_floors', 'Quiet floors'],
  ['early_checkin', 'Early check-in'], ['late_checkout', 'Late checkout'], ['late_food', 'Late-night food'],
  ['laundry', 'Guest laundry'], ['shopping', 'Shopping / pharmacy nearby'],
];

export function IntelEditModal({ hotel, profile, onClose, onSaved }: {
  hotel: Hotel; profile: string; onClose: () => void; onSaved: (h: Hotel) => void;
}) {
  const toast = useToast();
  const [ri, setRi] = useState<RoadIntel>({ ...hotel.road_intel });
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof RoadIntel>(k: K, v: RoadIntel[K]) => setRi((x) => ({ ...x, [k]: v }));
  const txt = (v: string) => (v === 'unknown' ? '' : v);
  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        bus_parking: ri.bus_parking, bus_parking_note: ri.bus_parking_note, day_rooms: ri.day_rooms,
        day_rooms_from: ri.day_rooms_from || 'unknown', quiet_floors: ri.quiet_floors, early_checkin: ri.early_checkin,
        late_checkout: ri.late_checkout, late_checkout_time: ri.late_checkout_time || 'unknown', late_food: ri.late_food,
        laundry: ri.laundry, shopping: ri.shopping, rate_usd: ri.rate_usd, load_in_notes: ri.load_in_notes, basis: 'crew_reported',
      };
      const r = await api<{ hotel: Hotel }>(`/api/hotels/${hotel.id}/intel`, { method: 'PATCH', body: { road_intel: payload, profile } });
      onSaved(r.hotel);
      toast('Road intel saved — scores updated', 'success');
      onClose();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setSaving(false); }
  };
  return (
    <Modal title="Edit road intel" sub={`${hotel.name} · shared crew knowledge. Unknown is never counted as “no”.`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} disabled={saving}>{saving ? <Spinner /> : <Check size={15} />} Save & re-score</button></>}>
      <div className="stack">
        {TRI_FIELDS.map(([k, label]) => (
          <div key={k} className="row-between">
            <span className="small pale">{label}</span>
            <TriSeg value={ri[k] as Tri} onChange={(v) => set(k, v as never)} />
          </div>
        ))}
        <div className="divider" />
        <div className="form-grid">
          <Field label="Bus parking note" span><input className="input" value={ri.bus_parking_note} onChange={(e) => set('bus_parking_note', e.target.value)} placeholder="e.g. Surface lot behind hotel, 45ft OK, $40/night" /></Field>
          <Field label="Day rooms from"><input className="input" value={txt(ri.day_rooms_from)} onChange={(e) => set('day_rooms_from', e.target.value)} placeholder="09:00" /></Field>
          <Field label="Late checkout until"><input className="input" value={txt(ri.late_checkout_time)} onChange={(e) => set('late_checkout_time', e.target.value)} placeholder="14:00" /></Field>
          <Field label="Rate (USD / night)"><input className="input" inputMode="decimal" value={ri.rate_usd === 'unknown' ? '' : String(ri.rate_usd)} onChange={(e) => { const n = Number(e.target.value); set('rate_usd', e.target.value.trim() && isFinite(n) && n > 0 ? n : 'unknown'); }} placeholder="189" /></Field>
          <Field label="Load-in / logistics notes" span><textarea className="textarea" style={{ minHeight: 80 }} value={ri.load_in_notes} onChange={(e) => set('load_in_notes', e.target.value)} placeholder="Loading dock access, elevator sizes, desk contacts…" /></Field>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Add hotel ---------- */
export function AddHotelModal({ venueId, city, onClose, onAdded }: {
  venueId: string | null; city: string | null; onClose: () => void; onAdded: (h: Hotel) => void;
}) {
  const toast = useToast();
  const [f, setF] = useState({ name: '', address: '', city: city || '', phone: '', website: '', distance_miles: '', walk_min: '', drive_min: '' });
  const [saving, setSaving] = useState(false);
  const n = (s: string) => (s.trim() && isFinite(Number(s)) ? Number(s) : null);
  const submit = async () => {
    if (!f.name.trim() || !f.address.trim()) { toast('Name and address are required', 'error'); return; }
    setSaving(true);
    try {
      const r = await api<{ hotel: Hotel }>('/api/hotels', {
        body: { name: f.name, address: f.address, city: f.city || null, phone: f.phone || null, website: f.website || null, venue_id: venueId,
          distance_miles: n(f.distance_miles), walk_min: n(f.walk_min), drive_min: n(f.drive_min) },
      });
      onAdded(r.hotel);
      toast(`Added ${r.hotel.name}`, 'success');
      onClose();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setSaving(false); }
  };
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value })) });
  return (
    <Modal title="Add a hotel" sub="One the crew already knows. Road intel starts as unknown until you confirm it." onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={submit} disabled={saving}>{saving ? <Spinner /> : null} Add hotel</button></>}>
      <div className="form-grid">
        <Field label="Hotel name *" span><input className="input" {...bind('name')} autoFocus /></Field>
        <Field label="Street address *" span><input className="input" {...bind('address')} /></Field>
        <Field label="City"><input className="input" {...bind('city')} /></Field>
        <Field label="Phone"><input className="input" type="tel" {...bind('phone')} /></Field>
        <Field label="Website" span><input className="input" type="url" {...bind('website')} placeholder="https://" /></Field>
        <Field label="Distance (mi)"><input className="input" inputMode="decimal" {...bind('distance_miles')} /></Field>
        <Field label="Walk (min)"><input className="input" inputMode="numeric" {...bind('walk_min')} /></Field>
        <Field label="Drive (min)"><input className="input" inputMode="numeric" {...bind('drive_min')} /></Field>
      </div>
    </Modal>
  );
}

/* ---------- Booking handoff ---------- */
export function BookingHandoffModal({ tour, stop, hotel, members, onClose }: {
  tour: Tour; stop: TourStop | null; hotel: Hotel; members: PartyMember[]; onClose: () => void;
}) {
  const [to, setTo] = useState('');
  const [sender, setSender] = useState('');
  const sheetRef = useRef<HTMLDivElement>(null);
  const email = useMemo(
    () => (stop ? generateGroupBlockEmail(tour, stop, hotel, members, { to: to || undefined, senderName: sender || undefined }) : null),
    [tour, stop, hotel, members, to, sender],
  );
  const tel = telUrl(hotel.phone);
  return (
    <Modal wide title="Booking handoff" sub={`${hotel.name}${stop ? ` · ${place(stop)} · ${fmtDate(stop.date_iso)}` : ''}`} onClose={onClose}>
      <div className="stack">
        <div className="note warn"><strong>v1 handoff only.</strong> Nomadic AI never books, takes payments or stores cards. You call, email or book directly with the hotel.</div>
        <div className="btn-row">
          {tel ? <a className="btn primary" href={tel}><Phone size={15} /> Call {hotel.phone}</a> : <span className="btn" aria-disabled><Phone size={15} /> No phone on file</span>}
          {hotel.website ? <a className="btn" href={hotel.website} target="_blank" rel="noreferrer"><Globe size={15} /> Website</a> : null}
          <a className="btn" href={hotelMapsUrl(hotel)} target="_blank" rel="noreferrer"><MapPin size={15} /> Google Maps</a>
        </div>
        {!stop || !email ? (
          <div className="note">Add a stop on the Routing tab to generate a Group Block Request.</div>
        ) : (
          <>
            <div className="h3">Group block request</div>
            <div className="form-grid">
              <Field label="Hotel sales email (optional)"><input className="input" type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="groupsales@hotel.com" /></Field>
              <Field label="Signed by"><input className="input" value={sender} onChange={(e) => setSender(e.target.value)} placeholder={`${tour.name} — Tour Management`} /></Field>
            </div>
            <div className="row small muted">
              <span className="tag">{email.rooms} rooms</span><span className="tag">{email.nights} night{email.nights === 1 ? '' : 's'}</span>
              <span className="tag slate">{FOLIO_LABEL[tour.folio_rule]}</span>
            </div>
            <div ref={sheetRef} className="sheet">
              <div className="print-only" style={{ marginBottom: 10 }}><b>Nomadic AI — Group Block Request</b></div>
              <div className="small muted">Subject</div>
              <div style={{ fontWeight: 600, marginBottom: 8 }} className="break">{email.subject}</div>
              <div className="pre" style={{ maxHeight: 300 }}>{email.body}</div>
            </div>
            <div className="btn-row">
              <a className="btn primary" href={email.mailtoUrl}><Mail size={15} /> Open in email</a>
              <CopyButton className="btn" text={`Subject: ${email.subject}\n\n${email.body}`} label="Copy email" />
              <button className="btn" onClick={() => printElement(sheetRef.current)}><Printer size={15} /> Print / PDF sheet</button>
              {hotel.website ? <a className="btn ghost" href={hotel.website} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Hotel groups page</a> : null}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
