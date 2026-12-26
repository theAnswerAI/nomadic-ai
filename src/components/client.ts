'use client';
/* Small browser-side helpers shared by the Nomadic AI client components. */
import { dayFromStop, type ScoreContext } from '@/lib/scoring';
import type { BagItem, BagStatus, Hotel, PartyMember, Profile, Tour, TourStop, Venue } from '@/lib/types';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** JSON fetch with error unwrapping ({ error } bodies become ApiError). */
export async function api<T = unknown>(url: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(url, {
    method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
    headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
    cache: 'no-store',
  });
  let data: unknown = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) {
    const msg = data && typeof data === 'object' && 'error' in data ? String((data as { error: unknown }).error) : `Request failed (${res.status})`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch { return false; }
  }
}

export function downloadText(filename: string, content: string, type = 'text/plain') {
  const blob = new Blob([content], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Print only one element on white paper: clones it into #print-root, prints, cleans up. */
export function printElement(el: HTMLElement | null) {
  if (!el) { window.print(); return; }
  let root = document.getElementById('print-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'print-root';
    document.body.appendChild(root);
  }
  root.innerHTML = '';
  root.appendChild(el.cloneNode(true));
  document.body.classList.add('printing');
  const done = () => {
    document.body.classList.remove('printing');
    if (root) root.innerHTML = '';
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  setTimeout(() => { window.print(); setTimeout(done, 1500); }, 50);
}

/* ---------- formatting ---------- */
export function fmtDate(iso?: string | null, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) {
  if (!iso) return '—';
  const d = new Date(`${iso}T12:00:00Z`);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}
export const fmtTime = (t?: string | null) => (t ? t : '—');
export const place = (s: Pick<TourStop, 'city' | 'region'>) => [s.city, s.region].filter(Boolean).join(', ');
export const venueAddr = (v: Venue) => [v.address.line1, v.address.city, v.address.region, v.address.postal_code].filter(Boolean).join(', ');
export const stopVenueAddress = (s: TourStop) => s.venue_address || [s.venue_name, s.city, s.region].filter(Boolean).join(', ');
export const mapsUrl = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
export const hotelMapsUrl = (h: Hotel) => h.google_maps_url || mapsUrl(`${h.name} ${h.address}`);
export const telUrl = (p?: string | null) => (p ? `tel:${p.replace(/[^\d+]/g, '')}` : null);
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

export const PROFILE_OPTIONS: { value: Profile; label: string }[] = [
  { value: 'touring', label: 'Touring Crew' },
  { value: 'film_production', label: 'Film / Production' },
  { value: 'convention', label: 'Convention' },
  { value: 'executive', label: 'Executive' },
  { value: 'creator_tour', label: 'Creator Tour' },
];
export const PROFILE_LABEL: Record<Profile, string> = Object.fromEntries(PROFILE_OPTIONS.map((p) => [p.value, p.label])) as Record<Profile, string>;

/** UI bag statuses → stored BagStatus values. */
export const BAG_UI: { value: BagStatus; label: string }[] = [
  { value: 'lobby', label: 'Lobby' },
  { value: 'in_transit', label: 'Bell desk' },
  { value: 'delivered', label: 'In room' },
];
export const bagLabel = (s: BagStatus) =>
  ({ lobby: 'Lobby', tagged: 'Tagged', in_transit: 'Bell desk', delivered: 'In room', missing: 'Missing' } as Record<BagStatus, string>)[s] || s;

/* ---------- bundle ---------- */
export interface TourBundle {
  tour: Tour;
  stops: TourStop[];
  members: PartyMember[];
  bags: BagItem[];
  itineraries: { id: string; stop_id: string | null; prefs: unknown; result: unknown; provider: string; created_at: string }[];
  hotels: Record<string, Hotel>;
}
export type TourSummary = Tour & { stop_count: number; first_date: string | null; last_date: string | null };
export type ViewKey = 'day' | 'routing' | 'stays' | 'rooming' | 'roadops' | 'exports';

/* ---------- scoring context for a stop ---------- */
export function scoreCtx(profile: string, stop: TourStop | null, rateCap?: number | null): ScoreContext {
  return {
    profile,
    day: dayFromStop(stop),
    trip: { has_bus_or_truck: !stop || stop.travel_mode === 'bus' || stop.travel_mode === 'drive', rate_cap_usd: rateCap ?? null },
    baseName: stop?.venue_name || undefined,
  };
}
