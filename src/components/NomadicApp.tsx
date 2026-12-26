'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BedDouble, CalendarDays, Car, Compass, FileText, ListOrdered, LogOut, Luggage, Plus, Share2 } from 'lucide-react';
import { FOLIO_LABEL, FOLIO_RULES } from '@/lib/mappers';
import type { FolioRule, Hotel, Profile, TourStop, User, Venue } from '@/lib/types';
import { api, errMsg, PROFILE_OPTIONS, type TourBundle, type TourSummary, type ViewKey } from './client';
import { BookingHandoffModal } from './hotels';
import { Field, Modal, Spinner, ToastProvider, useToast } from './ui';
import DayView from './DayView';
import RoutingView from './RoutingView';
import StaysView from './StaysView';
import RoomingView from './RoomingView';
import RoadOpsView from './RoadOpsView';
import ExportsView from './ExportsView';
import ShareModal from './ShareModal';

export interface AppCtx {
  user: User;
  bundle: TourBundle;
  venues: Venue[];
  venueById: Record<string, Venue>;
  stop: TourStop | null;
  setStopId: (id: string) => void;
  go: (v: ViewKey) => void;
  reload: () => Promise<void>;
  setBundle: (fn: (b: TourBundle) => TourBundle) => void;
  updateHotel: (h: Hotel) => void;
  updateStop: (s: TourStop) => void;
  openHandoff: (hotel: Hotel, stop?: TourStop | null) => void;
  openShare: () => void;
}

const NAV: { key: ViewKey; label: string; short: string; Icon: typeof CalendarDays }[] = [
  { key: 'day', label: 'Day', short: 'Day', Icon: CalendarDays },
  { key: 'routing', label: 'Routing', short: 'Routing', Icon: ListOrdered },
  { key: 'stays', label: 'Stays', short: 'Stays', Icon: BedDouble },
  { key: 'rooming', label: 'Rooming & Bags', short: 'Rooming', Icon: Luggage },
  { key: 'roadops', label: 'Road Ops', short: 'Road Ops', Icon: Car },
  { key: 'exports', label: 'Exports', short: 'Exports', Icon: FileText },
];

export default function NomadicApp({ user }: { user: User }) {
  return <ToastProvider><Workspace user={user} /></ToastProvider>;
}

function Workspace({ user }: { user: User }) {
  const toast = useToast();
  const [tours, setTours] = useState<TourSummary[] | null>(null);
  const [tourId, setTourId] = useState<string | null>(null);
  const [bundle, setBundleState] = useState<TourBundle | null>(null);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [view, setView] = useState<ViewKey>('day');
  const [stopId, setStopId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [handoff, setHandoff] = useState<{ hotel: Hotel; stop: TourStop | null } | null>(null);

  const loadTours = useCallback(async () => {
    const r = await api<{ tours: TourSummary[] }>('/api/tours');
    setTours(r.tours);
    return r.tours;
  }, []);

  const loadBundle = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const b = await api<TourBundle>(`/api/tours/${id}`);
      setBundleState(b);
      setStopId((cur) => (cur && b.stops.some((s) => s.id === cur) ? cur : b.stops[0]?.id ?? null));
    } catch (e) { toast(errMsg(e), 'error'); } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => {
    (async () => {
      try {
        const [ts, vs] = await Promise.all([loadTours(), api<{ venues: Venue[] }>('/api/venues')]);
        setVenues(vs.venues);
        const saved = typeof window !== 'undefined' ? localStorage.getItem('nomadic.tour') : null;
        const pick = ts.find((t) => t.id === saved)?.id ?? ts[0]?.id ?? null;
        setTourId(pick);
      } catch (e) {
        if (e instanceof Error && /sign in/i.test(e.message)) window.location.reload();
        else toast(errMsg(e), 'error');
      }
    })();
    const v = typeof window !== 'undefined' ? localStorage.getItem('nomadic.view') : null;
    if (v && NAV.some((n) => n.key === v)) setView(v as ViewKey);
  }, [loadTours, toast]);

  useEffect(() => {
    if (!tourId) { setBundleState(null); return; }
    localStorage.setItem('nomadic.tour', tourId);
    setStopId(null);
    void loadBundle(tourId);
  }, [tourId, loadBundle]);

  const go = useCallback((v: ViewKey) => {
    setView(v);
    localStorage.setItem('nomadic.view', v);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const venueById = useMemo(() => Object.fromEntries(venues.map((v) => [v.id, v])), [venues]);

  const setBundle = useCallback((fn: (b: TourBundle) => TourBundle) => setBundleState((b) => (b ? fn(b) : b)), []);
  const updateHotel = useCallback((h: Hotel) => setBundle((b) => ({ ...b, hotels: { ...b.hotels, [h.id]: h } })), [setBundle]);
  const updateStop = useCallback((s: TourStop) => setBundle((b) => ({ ...b, stops: b.stops.map((x) => (x.id === s.id ? s : x)) })), [setBundle]);

  const changeProfile = async (profile: Profile) => {
    if (!bundle) return;
    try {
      const r = await api<{ tour: TourBundle['tour'] }>(`/api/tours/${bundle.tour.id}`, { method: 'PATCH', body: { profile } });
      setBundle((b) => ({ ...b, tour: r.tour }));
      setTours((ts) => ts?.map((t) => (t.id === r.tour.id ? { ...t, ...r.tour } : t)) ?? ts);
      toast(`Industry profile: ${PROFILE_OPTIONS.find((p) => p.value === profile)?.label}`, 'success');
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  const signOut = async () => {
    try { await api('/api/auth/logout', { body: {} }); } catch { /* ignore */ }
    localStorage.removeItem('nomadic.tour');
    window.location.reload();
  };

  const stop = bundle?.stops.find((s) => s.id === stopId) ?? bundle?.stops[0] ?? null;
  const ctx: AppCtx | null = bundle ? {
    user, bundle, venues, venueById, stop, setStopId, go,
    reload: () => loadBundle(bundle.tour.id), setBundle, updateHotel, updateStop,
    openHandoff: (hotel, s) => setHandoff({ hotel, stop: s === undefined ? stop : s }),
    openShare: () => setShowShare(true),
  } : null;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="container topbar-inner">
          <a className="logo" href="/" aria-label="Nomadic AI home">
            <div className="logo-mark"><Compass size={18} /></div>
            <div className="logo-text"><span className="logo-name">Nomadic AI</span><span className="logo-tag">Tour ops</span></div>
          </a>
          <div className="topbar-controls">
            <select className="select grow" aria-label="Switch tour" value={tourId ?? ''} onChange={(e) => setTourId(e.target.value || null)} disabled={!tours?.length}>
              {!tours?.length ? <option value="">No tours yet</option> : null}
              {tours?.map((t) => <option key={t.id} value={t.id}>{t.name}{t.stop_count ? ` · ${t.stop_count} stops` : ''}</option>)}
            </select>
            <select className="select" style={{ maxWidth: 170 }} aria-label="Industry profile" value={bundle?.tour.profile ?? 'touring'} disabled={!bundle} onChange={(e) => changeProfile(e.target.value as Profile)}>
              {PROFILE_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          <div className="topbar-actions">
            <button className="btn sm" onClick={() => setShowNew(true)} title="New tour"><Plus size={15} /><span className="only-desktop">New Tour</span></button>
            <button className="btn sm slate" onClick={() => setShowShare(true)} disabled={!bundle} title="Share with team"><Share2 size={15} /><span className="only-desktop">Share</span></button>
            <button className="btn sm icon ghost" onClick={signOut} title={`Sign out ${user.email}`} aria-label="Sign out"><LogOut size={15} /></button>
          </div>
        </div>
        <nav className="container nav-desktop" aria-label="Sections">
          {NAV.map(({ key, label, Icon }) => (
            <button key={key} className={`nav-btn${view === key ? ' active' : ''}`} onClick={() => go(key)}><Icon size={16} />{label}</button>
          ))}
        </nav>
      </header>

      <main className="container">
        {tours === null || (loading && !bundle) ? (
          <div className="empty" style={{ paddingTop: 80 }}><Spinner /> <div style={{ marginTop: 10 }}>Loading your tours…</div></div>
        ) : !tours.length ? (
          <div className="card card-pad reveal" style={{ marginTop: 32, textAlign: 'center' }}>
            <div className="h2">Welcome, {user.name.split(' ')[0]}</div>
            <p className="sub" style={{ margin: '8px auto 16px', maxWidth: 420 }}>Create your first tour, then paste a routing to anchor hotels to every venue.</p>
            <button className="btn primary" onClick={() => setShowNew(true)}><Plus size={15} /> New Tour</button>
          </div>
        ) : ctx ? (
          <div key={ctx.bundle.tour.id} className="reveal">
            {view === 'day' && <DayView ctx={ctx} />}
            {view === 'routing' && <RoutingView ctx={ctx} />}
            {view === 'stays' && <StaysView ctx={ctx} />}
            {view === 'rooming' && <RoomingView ctx={ctx} />}
            {view === 'roadops' && <RoadOpsView ctx={ctx} />}
            {view === 'exports' && <ExportsView ctx={ctx} />}
          </div>
        ) : null}
      </main>

      <nav className="nav-mobile" aria-label="Sections">
        {NAV.map(({ key, short, Icon }) => (
          <button key={key} className={`nav-btn${view === key ? ' active' : ''}`} onClick={() => go(key)} aria-current={view === key ? 'page' : undefined}>
            <Icon size={19} /><span>{short}</span>
          </button>
        ))}
      </nav>

      {showNew ? (
        <NewTourModal onClose={() => setShowNew(false)} onCreated={async (id) => { await loadTours(); setTourId(id); go('routing'); }} />
      ) : null}
      {showShare && bundle ? (
        <ShareModal tourId={bundle.tour.id} onClose={() => setShowShare(false)} onChange={(enabled) => setBundle((b) => ({ ...b, tour: { ...b.tour, share_enabled: enabled } }))} />
      ) : null}
      {handoff && bundle ? (
        <BookingHandoffModal tour={bundle.tour} stop={handoff.stop} hotel={handoff.hotel} members={bundle.members} onClose={() => setHandoff(null)} />
      ) : null}
    </div>
  );
}

function NewTourModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void | Promise<void> }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [artist, setArtist] = useState('');
  const [profile, setProfile] = useState<Profile>('touring');
  const [folio, setFolio] = useState<FolioRule>('master_room_tax');
  const [sleepers, setSleepers] = useState(false);
  const [busy, setBusy] = useState<'create' | 'sample' | null>(null);

  const create = async (sample: boolean) => {
    if (!sample && !name.trim()) { toast('Give the tour a name', 'error'); return; }
    setBusy(sample ? 'sample' : 'create');
    try {
      const body = sample ? { sample: true } : {
        name, artist_or_group: artist || null, profile, folio_rule: folio,
        daytime_sleep: sleepers ? { enabled: true, window: '03:00-11:00', no_housekeeping: true, blackout: true, quiet_high_floor: true } : { enabled: false },
      };
      const r = await api<{ tour: { id: string; name: string } }>('/api/tours', { body });
      toast(`Created “${r.tour.name}”`, 'success');
      onClose();
      await onCreated(r.tour.id);
    } catch (e) { toast(errMsg(e), 'error'); setBusy(null); }
  };

  return (
    <Modal title="New tour" sub="A tour holds the routing, stays, rooming list and share link." onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={() => create(true)} disabled={!!busy}>{busy === 'sample' ? <Spinner /> : null} Use sample tour</button>
        <button className="btn primary" onClick={() => create(false)} disabled={!!busy}>{busy === 'create' ? <Spinner /> : <Plus size={15} />} Create tour</button>
      </>}>
      <div className="form-grid">
        <Field label="Tour / production name *" span><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Spring Arena Run 2027" autoFocus /></Field>
        <Field label="Artist / group" span><input className="input" value={artist} onChange={(e) => setArtist(e.target.value)} /></Field>
        <Field label="Industry profile">
          <select className="select" value={profile} onChange={(e) => setProfile(e.target.value as Profile)}>
            {PROFILE_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </Field>
        <Field label="Default folio">
          <select className="select" value={folio} onChange={(e) => setFolio(e.target.value as FolioRule)}>
            {FOLIO_RULES.map((f) => <option key={f} value={f}>{FOLIO_LABEL[f]}</option>)}
          </select>
        </Field>
        <div className="span-2"><label className="check"><input type="checkbox" checked={sleepers} onChange={(e) => setSleepers(e.target.checked)} /> Crew sleeps days (overnight load-outs)</label></div>
      </div>
    </Modal>
  );
}
