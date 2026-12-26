'use client';
import { useState } from 'react';
import { AlertTriangle, Check, ClipboardPaste, Pencil, Plus, Trash2, Wand2, X } from 'lucide-react';
import { DAY_TYPES, TRAVEL_MODES } from '@/lib/mappers';
import type { ParseResult, ParsedStop } from '@/lib/parser';
import type { DayType, TourStop, TravelMode } from '@/lib/types';
import { api, errMsg, fmtDate, place, venueAddr } from './client';
import { Field, Spinner, useToast } from './ui';
import type { AppCtx } from './NomadicApp';

const SAMPLE_ROUTING = `Halyard Lights — Spring Run 2027
Thu Mar 4 2027 - Chicago, IL - United Center - Show - Load-in 08:00 - Show 20:30 - Load-out 23:30
3/5 St. Louis MO - Day off - Arrive 08:30
Sat 3/6 | St. Louis | Enterprise Center | Show | Bus | Load-in 09:00 | Show 20:00 | Load-out 23:00
3/7 Travel to Nashville (bus)
Mon Mar 8 Nashville TN Bridgestone Arena SHOW Load-in 08:00 Show 20:30 Load-out 23:30
Wed Mar 10 Austin TX Moody Center Show Load-in 09:00 Show 20:00 Load-out 23:30`;

interface StopForm {
  date_iso: string; end_date_iso: string; city: string; region: string; venue_id: string; venue_name: string; venue_address: string;
  day_type: DayType; travel_mode: TravelMode; load_in_time: string; show_time: string; load_out_time: string; notes: string;
}
const blank = (): StopForm => ({ date_iso: '', end_date_iso: '', city: '', region: '', venue_id: '', venue_name: '', venue_address: '', day_type: 'show', travel_mode: 'bus', load_in_time: '', show_time: '', load_out_time: '', notes: '' });
const fromStop = (s: TourStop): StopForm => ({
  date_iso: s.date_iso, end_date_iso: s.end_date_iso || '', city: s.city, region: s.region || '', venue_id: s.venue_id || '', venue_name: s.venue_name || '',
  venue_address: s.venue_address || '', day_type: s.day_type, travel_mode: s.travel_mode, load_in_time: s.load_in_time || '', show_time: s.show_time || '',
  load_out_time: s.load_out_time || '', notes: s.notes || '',
});
const toBody = (f: StopForm) => ({
  date_iso: f.date_iso, end_date_iso: f.end_date_iso || null, city: f.city, region: f.region || null, venue_id: f.venue_id || null,
  venue_name: f.venue_name || null, venue_address: f.venue_address || null, day_type: f.day_type, travel_mode: f.travel_mode,
  load_in_time: f.load_in_time || null, show_time: f.show_time || null, load_out_time: f.load_out_time || null, notes: f.notes || null,
});

export default function RoutingView({ ctx }: { ctx: AppCtx }) {
  const toast = useToast();
  const { bundle } = ctx;
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<ParseResult | null>(null);
  const [replace, setReplace] = useState(true);
  const [busy, setBusy] = useState<'parse' | 'save' | null>(null);
  const [editing, setEditing] = useState<string | 'new' | null>(null);

  const parse = async () => {
    if (!text.trim()) { toast('Paste a routing first, or load the sample', 'error'); return; }
    setBusy('parse');
    try {
      const r = await api<ParseResult>(`/api/tours/${bundle.tour.id}/routing`, { body: { text } });
      setPreview(r);
      toast(`Parsed ${r.stops.length} line${r.stops.length === 1 ? '' : 's'}`, 'success');
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(null); }
  };
  const commit = async () => {
    if (!preview) return;
    setBusy('save');
    try {
      const r = await api<{ saved: number; skipped: number }>(`/api/tours/${bundle.tour.id}/routing`, { body: { commit: true, replace, stops: preview.stops } });
      toast(`Saved ${r.saved} stop${r.saved === 1 ? '' : 's'}${r.skipped ? ` · ${r.skipped} skipped (no date or city)` : ''}`, 'success');
      setPreview(null); setText('');
      await ctx.reload();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(null); }
  };
  const del = async (s: TourStop) => {
    if (!confirm(`Delete ${place(s)} on ${fmtDate(s.date_iso)}?`)) return;
    try {
      await api(`/api/tours/${bundle.tour.id}/stops/${s.id}`, { method: 'DELETE' });
      ctx.setBundle((b) => ({ ...b, stops: b.stops.filter((x) => x.id !== s.id) }));
      toast('Stop deleted', 'success');
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <div className="view">
      <div className="view-head">
        <div><div className="field-label">Routing</div><h1 className="h1">Paste a routing</h1><div className="sub" style={{ marginTop: 4 }}>Text, CSV or TSV — from an email, itinerary or spreadsheet.</div></div>
      </div>

      <div className="grid-2">
        <div className="card card-pad stack">
          <textarea className="textarea code" value={text} onChange={(e) => setText(e.target.value)} placeholder={'Thu Mar 4 - Chicago, IL - United Center - Show - Load-in 08:00 - Show 20:30\n3/5 St. Louis MO - Day off\n…'} aria-label="Routing text" />
          <div className="btn-row">
            <button className="btn primary" onClick={parse} disabled={busy === 'parse'}>{busy === 'parse' ? <Spinner /> : <Wand2 size={15} />} Parse routing</button>
            <button className="btn" onClick={() => { setText(SAMPLE_ROUTING); setPreview(null); }}><ClipboardPaste size={15} /> Load sample routing</button>
            {text ? <button className="btn ghost" onClick={() => { setText(''); setPreview(null); }}><X size={15} /> Clear</button> : null}
          </div>
        </div>

        <div className="card card-pad stack">
          {!preview ? (
            <div className="empty">Parsed stops and warnings appear here. Nothing is saved until you confirm.</div>
          ) : (
            <>
              <div className="row-between">
                <div className="h3">{preview.name || 'Parsed routing'} <span className="sub">· {preview.format.toUpperCase()}</span></div>
                <div className="row small">
                  <span className="tag green">{preview.counts.matched} matched</span>
                  {preview.counts.suggested ? <span className="tag gold">{preview.counts.suggested} guessed</span> : null}
                  {preview.counts.needs_look ? <span className="tag red">{preview.counts.needs_look} need a look</span> : null}
                </div>
              </div>
              <div className="stack-sm" style={{ maxHeight: 420, overflowY: 'auto' }}>
                {preview.stops.map((s: ParsedStop, i) => (
                  <div key={i} className="card card-tight" style={{ background: 'var(--navy)' }}>
                    <div className="row-between">
                      <div className="grow">
                        <div className="small" style={{ color: 'var(--steel)' }}>{s.date_iso ? fmtDate(s.date_iso) : <span style={{ color: 'var(--red)' }}>No date</span>} · <span style={{ textTransform: 'capitalize' }}>{s.day_type}</span> · {s.travel_mode}</div>
                        <div style={{ fontWeight: 600 }} className="break">{s.city ? `${s.city}${s.region ? `, ${s.region}` : ''}` : <span style={{ color: 'var(--red)' }}>No city</span>}{s.venue_name ? ` — ${s.venue_name}` : ''}</div>
                        <div className="small muted">{[s.load_in_time && `In ${s.load_in_time}`, s.show_time && `Show ${s.show_time}`, s.load_out_time && `Out ${s.load_out_time}`].filter(Boolean).join(' · ')}</div>
                      </div>
                      {s.venue_id ? <span className="tag green">Venue intel</span> : <span className="tag">Custom</span>}
                    </div>
                    {s.warnings.length ? (
                      <div className="stack-sm" style={{ marginTop: 6 }}>
                        {s.warnings.map((w) => <div key={w} className="small" style={{ color: 'var(--gold)' }}><AlertTriangle size={12} style={{ verticalAlign: -1 }} /> {w}</div>)}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
              <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Replace existing stops ({bundle.stops.length})</label>
              <button className="btn primary" onClick={commit} disabled={busy === 'save'}>{busy === 'save' ? <Spinner /> : <Check size={15} />} Save {preview.stops.filter((s) => s.date_iso && s.city).length} stops to tour</button>
            </>
          )}
        </div>
      </div>

      <div className="section">
        <div className="section-head">
          <div className="h2">Tour stops <span className="sub">· {bundle.stops.length}</span></div>
          <button className="btn sm primary" onClick={() => setEditing('new')}><Plus size={14} /> Add stop</button>
        </div>
        <div className="stack-sm">
          {editing === 'new' ? <StopEditor ctx={ctx} initial={blank()} onDone={() => setEditing(null)} /> : null}
          {!bundle.stops.length && editing !== 'new' ? <div className="card empty">No stops yet. Parse a routing above or add one by hand.</div> : null}
          {bundle.stops.map((s, i) => editing === s.id ? (
            <StopEditor key={s.id} ctx={ctx} stop={s} initial={fromStop(s)} onDone={() => setEditing(null)} />
          ) : (
            <div key={s.id} className="card card-tight row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
              <div className="avatar">{i + 1}</div>
              <div className="grow">
                <div className="small" style={{ color: 'var(--steel)' }}>{fmtDate(s.date_iso)}{s.end_date_iso ? ` → ${fmtDate(s.end_date_iso)}` : ''} · <span style={{ textTransform: 'capitalize' }}>{s.day_type}</span> · {s.travel_mode}</div>
                <div style={{ fontWeight: 600 }} className="break">{place(s)}{s.venue_name ? ` — ${s.venue_name}` : ''}</div>
                <div className="small muted">{[s.load_in_time && `In ${s.load_in_time}`, s.show_time && `Show ${s.show_time}`, s.load_out_time && `Out ${s.load_out_time}`].filter(Boolean).join(' · ') || 'No times'}{s.selected_hotel_id && bundle.hotels[s.selected_hotel_id] ? ` · 🏨 ${bundle.hotels[s.selected_hotel_id]!.name}` : ''}</div>
              </div>
              <div className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
                <button className="btn sm icon" onClick={() => setEditing(s.id)} aria-label="Edit stop"><Pencil size={14} /></button>
                <button className="btn sm icon danger" onClick={() => del(s)} aria-label="Delete stop"><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function StopEditor({ ctx, stop, initial, onDone }: { ctx: AppCtx; stop?: TourStop; initial: StopForm; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<StopForm>(initial);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof StopForm>(k: K, v: StopForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const pickVenue = (id: string) => {
    const v = ctx.venueById[id];
    if (!v) { setF((x) => ({ ...x, venue_id: '' })); return; }
    setF((x) => ({ ...x, venue_id: v.id, venue_name: v.official_name, venue_address: venueAddr(v), city: v.address.city, region: v.address.region }));
  };
  const save = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date_iso) || !f.city.trim()) { toast('Date and city are required', 'error'); return; }
    setSaving(true);
    try {
      const tid = ctx.bundle.tour.id;
      if (stop) {
        const r = await api<{ stop: TourStop }>(`/api/tours/${tid}/stops/${stop.id}`, { method: 'PATCH', body: toBody(f) });
        ctx.updateStop(r.stop);
        toast('Stop updated', 'success');
      } else {
        await api(`/api/tours/${tid}/stops`, { body: toBody(f) });
        await ctx.reload();
        toast('Stop added', 'success');
      }
      onDone();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setSaving(false); }
  };
  return (
    <div className="card card-pad stack" style={{ borderColor: 'var(--steel-dark)' }}>
      <div className="h3">{stop ? 'Edit stop' : 'New stop'}</div>
      <div className="form-grid cols-3">
        <Field label="Date *"><input className="input" type="date" value={f.date_iso} onChange={(e) => set('date_iso', e.target.value)} /></Field>
        <Field label="Through (multi-day)"><input className="input" type="date" value={f.end_date_iso} onChange={(e) => set('end_date_iso', e.target.value)} /></Field>
        <Field label="Venue (seeded intel)">
          <select className="select" value={f.venue_id} onChange={(e) => pickVenue(e.target.value)}>
            <option value="">Custom / none</option>
            {ctx.venues.map((v) => <option key={v.id} value={v.id}>{v.official_name} — {v.address.city}</option>)}
          </select>
        </Field>
        <Field label="City *"><input className="input" value={f.city} onChange={(e) => set('city', e.target.value)} /></Field>
        <Field label="State / region"><input className="input" value={f.region} onChange={(e) => set('region', e.target.value)} /></Field>
        <Field label="Venue name"><input className="input" value={f.venue_name} onChange={(e) => set('venue_name', e.target.value)} /></Field>
        <Field label="Venue address" span><input className="input" value={f.venue_address} onChange={(e) => set('venue_address', e.target.value)} /></Field>
        <Field label="Day type">
          <select className="select" value={f.day_type} onChange={(e) => set('day_type', e.target.value as DayType)}>{DAY_TYPES.map((d) => <option key={d} value={d}>{d}</option>)}</select>
        </Field>
        <Field label="Travel">
          <select className="select" value={f.travel_mode} onChange={(e) => set('travel_mode', e.target.value as TravelMode)}>{TRAVEL_MODES.map((d) => <option key={d} value={d}>{d}</option>)}</select>
        </Field>
        <Field label="Load-in"><input className="input" type="time" value={f.load_in_time} onChange={(e) => set('load_in_time', e.target.value)} /></Field>
        <Field label="Show"><input className="input" type="time" value={f.show_time} onChange={(e) => set('show_time', e.target.value)} /></Field>
        <Field label="Load-out"><input className="input" type="time" value={f.load_out_time} onChange={(e) => set('load_out_time', e.target.value)} /></Field>
        <Field label="Notes" span><input className="input" value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
      <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onDone}>Cancel</button>
        <button className="btn primary" onClick={save} disabled={saving}>{saving ? <Spinner /> : <Check size={15} />} {stop ? 'Save stop' : 'Add stop'}</button>
      </div>
    </div>
  );
}
