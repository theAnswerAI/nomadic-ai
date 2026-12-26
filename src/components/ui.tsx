'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { Hotel, ScoreResult, Tri } from '@/lib/types';
import { copyText } from './client';

/* ---------- Toasts ---------- */
type ToastKind = 'info' | 'success' | 'error';
interface ToastItem { id: number; msg: string; kind: ToastKind }
const ToastCtx = createContext<(msg: string, kind?: ToastKind) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const push = useCallback((msg: string, kind: ToastKind = 'info') => {
    const id = ++seq.current;
    setItems((xs) => [...xs.slice(-3), { id, msg, kind }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 3600);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`} role="status">
            {t.kind === 'success' ? <Check size={15} color="var(--green)" /> : t.kind === 'error' ? <X size={15} color="var(--red)" /> : null}
            <span>{t.msg}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Modal (bottom sheet on mobile, dialog on desktop) ---------- */
export function Modal({ title, sub, onClose, children, footer, wide }: {
  title: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-grip" />
        <div className="modal-head">
          <div className="grow">
            <div className="h2">{title}</div>
            {sub ? <div className="sub" style={{ marginTop: 4 }}>{sub}</div> : null}
          </div>
          <button className="btn sm icon ghost" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        {children}
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

/* ---------- Copy button ---------- */
export function CopyButton({ text, label = 'Copy', className = 'btn sm' }: { text: string; label?: string; className?: string }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        const ok = await copyText(text);
        toast(ok ? 'Copied to clipboard' : 'Copy failed — select and copy manually', ok ? 'success' : 'error');
        if (ok) { setDone(true); setTimeout(() => setDone(false), 1500); }
      }}
    >
      {done ? <Check size={14} /> : <Copy size={14} />} {label}
    </button>
  );
}

/* ---------- Score ---------- */
export function ScoreBadge({ result, size }: { result: ScoreResult | null; size?: 'sm' }) {
  const s = result?.score ?? null;
  const cls = s == null ? 'na' : s >= 75 ? 'hi' : s >= 50 ? 'mid' : 'lo';
  const style = size === 'sm' ? { width: 46, height: 46, borderRadius: 13 } : undefined;
  return (
    <div className={`score ${cls}`} style={style} title={result ? `${result.confidence}% of weighted facts known` : 'No score'}>
      <div className="v" style={size === 'sm' ? { fontSize: 16 } : undefined}>{s == null ? '—' : s}</div>
      <div className="l">score</div>
    </div>
  );
}

export function Confidence({ result }: { result: ScoreResult | null }) {
  if (!result) return null;
  return (
    <div className="stack-sm" style={{ gap: 4, minWidth: 110 }}>
      <div className="conf">Confidence <b>{result.confidence}%</b> · {result.confidenceLabel}</div>
      <div className="meter"><i style={{ width: `${result.confidence}%` }} /></div>
    </div>
  );
}

/* ---------- Road intel chips (shared with the server-rendered share page) ---------- */
export { IntelChipsStatic as IntelChips } from './IntelChipsStatic';

export function HotelMetrics({ hotel }: { hotel: Hotel }) {
  const parts: string[] = [];
  if (hotel.distance_miles != null) parts.push(`${hotel.distance_miles.toFixed(hotel.distance_miles < 10 ? 1 : 0)} mi`);
  if (hotel.walk_min != null) parts.push(`${hotel.walk_min} min walk`);
  if (hotel.drive_min != null) parts.push(`${hotel.drive_min} min drive`);
  if (hotel.rating != null) parts.push(`★ ${hotel.rating.toFixed(1)}${hotel.review_count ? ` (${hotel.review_count.toLocaleString()})` : ''}`);
  return (
    <div className="metrics">
      {parts.length ? parts.map((p) => <span key={p}>{p}</span>) : <span className="muted">Distance unknown</span>}
      {hotel.distance_basis && hotel.distance_basis !== 'user_entered' ? <span className="muted">({hotel.distance_basis.replace(/_/g, ' ')})</span> : null}
    </div>
  );
}

/* ---------- Tri segmented control ---------- */
export function TriSeg({ value, onChange }: { value: Tri; onChange: (v: Tri) => void }) {
  return (
    <div className="seg" role="radiogroup">
      {(['yes', 'no', 'unknown'] as Tri[]).map((t) => (
        <button key={t} type="button" role="radio" aria-checked={value === t} className={`${value === t ? 'on' : ''} ${t}`} onClick={() => onChange(t)}>
          {t === 'unknown' ? 'Unknown' : t === 'yes' ? 'Yes' : 'No'}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, span }: { label: string; children: ReactNode; span?: boolean }) {
  return (
    <div className={span ? 'span-2' : undefined} style={{ minWidth: 0 }}>
      <label className="lbl">{label}</label>
      {children}
    </div>
  );
}

export function Spinner() { return <span className="spinner" aria-hidden />; }
