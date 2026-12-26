'use client';
import { useRef, useState } from 'react';
import { Download, Moon, Pencil, Plus, Printer, Tag, Trash2, UserPlus } from 'lucide-react';
import { FOLIO_LABEL, FOLIO_RULES } from '@/lib/mappers';
import type { BagItem, BagStatus, FolioRule, PartyMember } from '@/lib/types';
import { api, BAG_UI, bagLabel, errMsg, initials, printElement } from './client';
import { Field, Modal, Spinner, useToast } from './ui';
import type { AppCtx } from './NomadicApp';

const ROOM_TYPES = ['King', 'Two queens', 'Queen', 'Suite', 'Accessible King', 'Day room'];

export default function RoomingView({ ctx }: { ctx: AppCtx }) {
  const toast = useToast();
  const { bundle } = ctx;
  const tid = bundle.tour.id;
  const [editMember, setEditMember] = useState<PartyMember | 'new' | null>(null);
  const [editBag, setEditBag] = useState<BagItem | 'new' | null>(null);
  const [showTags, setShowTags] = useState(false);
  const tagsRef = useRef<HTMLDivElement>(null);
  const memberById = Object.fromEntries(bundle.members.map((m) => [m.id, m]));

  const delMember = async (m: PartyMember) => {
    if (!confirm(`Remove ${m.name} (${m.party_number}) from the rooming list?`)) return;
    try {
      await api(`/api/tours/${tid}/rooming/${m.id}`, { method: 'DELETE' });
      ctx.setBundle((b) => ({ ...b, members: b.members.filter((x) => x.id !== m.id) }));
      toast('Removed', 'success');
    } catch (e) { toast(errMsg(e), 'error'); }
  };
  const setBagStatus = async (bag: BagItem, status: BagStatus) => {
    try {
      const r = await api<{ bag: BagItem }>(`/api/tours/${tid}/bags/${bag.id}`, { method: 'PATCH', body: { status } });
      ctx.setBundle((b) => ({ ...b, bags: b.bags.map((x) => (x.id === bag.id ? r.bag : x)) }));
    } catch (e) { toast(errMsg(e), 'error'); }
  };
  const delBag = async (bag: BagItem) => {
    if (!confirm(`Delete bag tag ${bag.tag_code}?`)) return;
    try {
      await api(`/api/tours/${tid}/bags/${bag.id}`, { method: 'DELETE' });
      ctx.setBundle((b) => ({ ...b, bags: b.bags.filter((x) => x.id !== bag.id) }));
      toast('Bag deleted', 'success');
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  const counts = BAG_UI.map((s) => ({ ...s, n: bundle.bags.filter((b) => b.status === s.value).length }));
  const roomFor = (b: BagItem) => b.room_number || (b.member_id ? memberById[b.member_id]?.room_number : null) || null;

  return (
    <div className="view">
      <div className="view-head">
        <div><div className="field-label">Rooming & bags</div><h1 className="h1">Party roster</h1><div className="sub" style={{ marginTop: 4 }}>{bundle.members.length} people · {bundle.bags.length} bags · {FOLIO_LABEL[bundle.tour.folio_rule]}</div></div>
        <div className="btn-row">
          <a className="btn sm" href={`/api/tours/${tid}/export?type=rooming`} download><Download size={14} /> Rooming CSV</a>
          <button className="btn sm primary" onClick={() => setEditMember('new')}><UserPlus size={14} /> Add person</button>
        </div>
      </div>

      {bundle.tour.daytime_sleep?.enabled ? <div className="note warn" style={{ marginBottom: 12 }}><Moon size={13} style={{ verticalAlign: -2 }} /> <strong>Daytime sleep</strong> on for this tour ({bundle.tour.daytime_sleep.window || 'day'}) — included in group block requests.</div> : null}

      {!bundle.members.length ? <div className="card empty">No one on the rooming list yet.</div> : (
        <>
          <div className="table-wrap only-desktop">
            <table className="tbl">
              <thead><tr><th>Party</th><th>Name / role</th><th>Room type</th><th>Shares with</th><th>Folio</th><th>Sleep window</th><th>Requests</th><th>Room #</th><th /></tr></thead>
              <tbody>
                {bundle.members.map((m) => (
                  <tr key={m.id}>
                    <td><span className="tag slate">{m.party_number}</span></td>
                    <td><div style={{ color: 'var(--white)', fontWeight: 500 }}>{m.name}</div><div className="small muted">{m.role || '—'}</div></td>
                    <td>{m.room_type}</td>
                    <td>{m.share_with || '—'}</td>
                    <td className="small">{FOLIO_LABEL[m.folio_type]}</td>
                    <td>{m.sleep_window || '—'}</td>
                    <td className="small">{m.special_requests || '—'}</td>
                    <td><b style={{ color: 'var(--white)' }}>{m.room_number || '—'}</b></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn sm icon ghost" onClick={() => setEditMember(m)} aria-label={`Edit ${m.name}`}><Pencil size={14} /></button>
                      <button className="btn sm icon ghost" onClick={() => delMember(m)} aria-label={`Delete ${m.name}`}><Trash2 size={14} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card only-mobile">
            {bundle.members.map((m) => (
              <div key={m.id} className="list-item">
                <div className="avatar">{initials(m.name)}</div>
                <div className="grow">
                  <div className="row" style={{ gap: 6 }}><b>{m.name}</b><span className="tag slate">{m.party_number}</span>{m.room_number ? <span className="tag green">Rm {m.room_number}</span> : null}</div>
                  <div className="small muted">{[m.role, m.room_type, m.share_with && `shares w/ ${m.share_with}`].filter(Boolean).join(' · ')}</div>
                  {m.sleep_window ? <div className="small" style={{ color: 'var(--gold)' }}><Moon size={11} style={{ verticalAlign: -1 }} /> Sleeps {m.sleep_window}</div> : null}
                  {m.special_requests ? <div className="small pale">{m.special_requests}</div> : null}
                </div>
                <div className="stack-sm">
                  <button className="btn sm icon" onClick={() => setEditMember(m)} aria-label={`Edit ${m.name}`}><Pencil size={14} /></button>
                  <button className="btn sm icon danger" onClick={() => delMember(m)} aria-label={`Delete ${m.name}`}><Trash2 size={14} /></button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section">
        <div className="section-head">
          <div><div className="h2">Bag management</div><div className="row small" style={{ marginTop: 4 }}>{counts.map((c) => <span key={c.value} className="tag">{c.label}: {c.n}</span>)}</div></div>
          <div className="btn-row">
            <a className="btn sm" href={`/api/tours/${tid}/export?type=bags${ctx.stop ? `&stopId=${ctx.stop.id}` : ''}`} download><Download size={14} /> Tag-to-Room CSV</a>
            <button className="btn sm" onClick={() => setShowTags((x) => !x)}><Tag size={14} /> {showTags ? 'Hide' : 'Show'} tag sheet</button>
            <button className="btn sm primary" onClick={() => setEditBag('new')} disabled={!bundle.members.length}><Plus size={14} /> Add bag</button>
          </div>
        </div>
        {!bundle.bags.length ? <div className="card empty">No bags tagged yet.</div> : (
          <div className="card">
            {bundle.bags.map((b) => {
              const m = b.member_id ? memberById[b.member_id] : null;
              return (
                <div key={b.id} className="list-item" style={{ flexWrap: 'wrap' }}>
                  <div className="grow" style={{ minWidth: 180 }}>
                    <div className="row" style={{ gap: 6 }}><b className="num" style={{ fontSize: 15 }}>{b.tag_code}</b><span className="small muted">{b.label || 'Bag'}</span></div>
                    <div className="small pale">{m ? `${m.name} (${b.party_number})` : b.party_number}{roomFor(b) ? ` → Room ${roomFor(b)}` : ' → room TBD'}</div>
                    {b.notes ? <div className="small muted">{b.notes}</div> : null}
                  </div>
                  <div className="row" style={{ flexWrap: 'nowrap' }}>
                    <div className="seg" role="radiogroup" aria-label={`Status of ${b.tag_code}`}>
                      {BAG_UI.map((s) => <button key={s.value} className={b.status === s.value ? `on ${s.value === 'delivered' ? 'yes' : ''}` : ''} onClick={() => setBagStatus(b, s.value)}>{s.label}</button>)}
                    </div>
                    <button className="btn sm icon ghost" onClick={() => setEditBag(b)} aria-label="Edit bag"><Pencil size={14} /></button>
                    <button className="btn sm icon ghost" onClick={() => delBag(b)} aria-label="Delete bag"><Trash2 size={14} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {showTags && bundle.bags.length ? (
          <div className="section stack">
            <div className="row-between"><div className="h3">Printable bag tags</div><button className="btn sm primary" onClick={() => printElement(tagsRef.current)}><Printer size={14} /> Print tags</button></div>
            <div ref={tagsRef}>
              <div className="print-only" style={{ marginBottom: 8 }}><b>{bundle.tour.name}</b> — bag tags</div>
              <div className="bag-tags">
                {bundle.bags.map((b) => {
                  const m = b.member_id ? memberById[b.member_id] : null;
                  return (
                    <div key={b.id} className="bag-tag">
                      <div className="small muted">{bundle.tour.artist_or_group || bundle.tour.name}</div>
                      <div className="code">{b.tag_code}</div>
                      <div style={{ fontWeight: 600 }}>{m?.name || b.party_number}</div>
                      <div className="small">{m?.role || ''}</div>
                      <div className="small" style={{ marginTop: 6 }}>Room: <b>{roomFor(b) || '______'}</b> · {b.label || 'Bag'} · {bagLabel(b.status)}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {editMember ? <MemberModal ctx={ctx} member={editMember === 'new' ? null : editMember} onClose={() => setEditMember(null)} /> : null}
      {editBag ? <BagModal ctx={ctx} bag={editBag === 'new' ? null : editBag} onClose={() => setEditBag(null)} /> : null}
    </div>
  );
}

function MemberModal({ ctx, member, onClose }: { ctx: AppCtx; member: PartyMember | null; onClose: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    party_number: member?.party_number || '', name: member?.name || '', role: member?.role || '', room_type: member?.room_type || 'King',
    share_with: member?.share_with || '', folio_type: (member?.folio_type || ctx.bundle.tour.folio_rule) as FolioRule,
    sleep_window: member?.sleep_window || '', special_requests: member?.special_requests || '', room_number: member?.room_number || '',
  });
  const [saving, setSaving] = useState(false);
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const save = async () => {
    if (!f.name.trim()) { toast('Name is required', 'error'); return; }
    setSaving(true);
    const body = { ...f, party_number: f.party_number || undefined, role: f.role || null, share_with: f.share_with || null, sleep_window: f.sleep_window || null, special_requests: f.special_requests || null, room_number: f.room_number || null };
    try {
      const tid = ctx.bundle.tour.id;
      if (member) {
        const r = await api<{ member: PartyMember }>(`/api/tours/${tid}/rooming/${member.id}`, { method: 'PATCH', body });
        ctx.setBundle((b) => ({ ...b, members: b.members.map((x) => (x.id === member.id ? r.member : x)) }));
      } else {
        const r = await api<{ members: PartyMember[] }>(`/api/tours/${tid}/rooming`, { body });
        ctx.setBundle((b) => ({ ...b, members: [...b.members, ...r.members] }));
      }
      toast(member ? 'Saved' : 'Added to rooming list', 'success');
      onClose();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setSaving(false); }
  };
  return (
    <Modal title={member ? `Edit ${member.name}` : 'Add to rooming list'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} disabled={saving}>{saving ? <Spinner /> : null} Save</button></>}>
      <div className="form-grid">
        <Field label="Party #"><input className="input" {...bind('party_number')} placeholder="Auto (P07)" /></Field>
        <Field label="Name *"><input className="input" {...bind('name')} autoFocus /></Field>
        <Field label="Role"><input className="input" {...bind('role')} placeholder="FOH engineer" /></Field>
        <Field label="Room type">
          <select className="select" {...bind('room_type')}>{[...new Set([...ROOM_TYPES, f.room_type])].map((r) => <option key={r} value={r}>{r}</option>)}</select>
        </Field>
        <Field label="Shares with"><input className="input" {...bind('share_with')} placeholder="P04 or name" /></Field>
        <Field label="Room #"><input className="input" {...bind('room_number')} /></Field>
        <Field label="Folio rule" span>
          <select className="select" {...bind('folio_type')}>{FOLIO_RULES.map((r) => <option key={r} value={r}>{FOLIO_LABEL[r]}</option>)}</select>
        </Field>
        <Field label="Daytime sleep window"><input className="input" {...bind('sleep_window')} placeholder="03:00-11:00" /></Field>
        <Field label="Special requests"><input className="input" {...bind('special_requests')} placeholder="Blackout, high floor…" /></Field>
      </div>
    </Modal>
  );
}

function BagModal({ ctx, bag, onClose }: { ctx: AppCtx; bag: BagItem | null; onClose: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    member_id: bag?.member_id || ctx.bundle.members[0]?.id || '', tag_code: bag?.tag_code || '', label: bag?.label || 'Suitcase',
    status: (bag?.status || 'lobby') as BagStatus, room_number: bag?.room_number || '', notes: bag?.notes || '',
  });
  const [saving, setSaving] = useState(false);
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const save = async () => {
    setSaving(true);
    const body = { member_id: f.member_id || null, tag_code: f.tag_code || undefined, label: f.label || null, status: f.status, room_number: f.room_number || null, notes: f.notes || null };
    try {
      const tid = ctx.bundle.tour.id;
      if (bag) {
        const r = await api<{ bag: BagItem }>(`/api/tours/${tid}/bags/${bag.id}`, { method: 'PATCH', body });
        ctx.setBundle((b) => ({ ...b, bags: b.bags.map((x) => (x.id === bag.id ? r.bag : x)) }));
      } else {
        const r = await api<{ bags: BagItem[] }>(`/api/tours/${tid}/bags`, { body });
        ctx.setBundle((b) => ({ ...b, bags: [...b.bags, ...r.bags] }));
      }
      toast(bag ? 'Bag saved' : 'Bag tagged', 'success');
      onClose();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setSaving(false); }
  };
  return (
    <Modal title={bag ? `Edit ${bag.tag_code}` : 'Tag a bag'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} disabled={saving}>{saving ? <Spinner /> : null} Save</button></>}>
      <div className="form-grid">
        <Field label="Belongs to" span>
          <select className="select" {...bind('member_id')}>{ctx.bundle.members.map((m) => <option key={m.id} value={m.id}>{m.party_number} — {m.name}</option>)}</select>
        </Field>
        <Field label="Tag code"><input className="input" {...bind('tag_code')} placeholder="Auto (P03-02)" /></Field>
        <Field label="Label"><input className="input" {...bind('label')} placeholder="Suitcase / work case" /></Field>
        <Field label="Status">
          <select className="select" {...bind('status')}>
            {[...BAG_UI, ...(BAG_UI.some((s) => s.value === f.status) ? [] : [{ value: f.status, label: bagLabel(f.status) }])].map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Room # override"><input className="input" {...bind('room_number')} placeholder="Uses member's room" /></Field>
        <Field label="Notes" span><input className="input" {...bind('notes')} /></Field>
      </div>
    </Modal>
  );
}
