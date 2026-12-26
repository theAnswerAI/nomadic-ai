/* Nomadic AI — venue-anchored hotel scoring (port of prototype/js/scoring.js).
   Rules: yes = 1, no = 0, unknown = NOT COUNTED (never 0, never "no").
   Score = weighted average of known factors (0–100). Confidence = share of active weight that is known. */
import type { DayType, FactorKey, FactorResult, Hotel, Profile, RankedHotel, ScoreResult, TourStop, Venue } from './types';

type Weights = Record<FactorKey, number>;
export interface Preset { label: string; crew: string; w: Weights }

/* Weights approved in scope §3.3, shares out of 100. */
const convention: Preset = { label: 'Convention/Exec', crew: 'convention/exec group', w: { bus_parking: 0, day_rooms: 5, quiet_floors: 10, early_checkin: 15, late_checkout: 5, distance: 30, late_food: 5, laundry_shopping: 5, rate: 25 } };
export const PRESETS: Record<Profile, Preset> = {
  touring: { label: 'Touring Crew', crew: 'touring crew', w: { bus_parking: 25, day_rooms: 15, quiet_floors: 15, early_checkin: 5, late_checkout: 10, distance: 15, late_food: 5, laundry_shopping: 5, rate: 5 } },
  film_production: { label: 'Film/Production', crew: 'film/production unit', w: { bus_parking: 20, day_rooms: 5, quiet_floors: 15, early_checkin: 10, late_checkout: 5, distance: 25, late_food: 5, laundry_shopping: 5, rate: 10 } },
  convention,
  executive: convention,
  creator_tour: { label: 'Creator Tour', crew: 'creator tour', w: { bus_parking: 5, day_rooms: 10, quiet_floors: 10, early_checkin: 5, late_checkout: 5, distance: 25, late_food: 10, laundry_shopping: 10, rate: 20 } },
};
export const presetFor = (p?: string | null): Preset => PRESETS[(p || '') as Profile] || PRESETS.touring;

export interface Terms { load_in: string; show: string; load_out: string; base: string; vehicle: string }
const conventionTerms: Terms = { load_in: 'Call / exhibit hall', show: 'Event', load_out: 'Tear-down', base: 'convention center', vehicle: 'Shuttle / truck parking' };
export const TERMS: Record<Profile, Terms> = {
  touring: { load_in: 'Load-in', show: 'Show', load_out: 'Load-out', base: 'venue', vehicle: 'Bus / truck / trailer parking' },
  creator_tour: { load_in: 'Load-in', show: 'Show', load_out: 'Load-out', base: 'venue', vehicle: 'Van / bus parking' },
  film_production: { load_in: 'Call', show: 'Shoot', load_out: 'Wrap', base: 'set / base camp', vehicle: 'Truck / trailer parking' },
  convention: conventionTerms,
  executive: conventionTerms,
};
export const termsFor = (p?: string | null): Terms => TERMS[(p || '') as Profile] || TERMS.touring;

export const FACTORS: [FactorKey, string][] = [
  ['bus_parking', 'Bus parking'], ['day_rooms', 'Day rooms'], ['quiet_floors', 'Quiet floors'],
  ['early_checkin', 'Early check-in'], ['late_checkout', 'Late checkout'], ['distance', 'Close to base'],
  ['late_food', 'Late food'], ['laundry_shopping', 'Laundry / shopping'], ['rate', 'Rate under cap'],
];
export const FACTOR_LABEL = Object.fromEntries(FACTORS) as Record<FactorKey, string>;
export const MUST_HAVES = ['bus_parking', 'day_rooms', 'quiet_floors', 'early_checkin', 'late_checkout'] as const;
export const ROAD_FIELDS = ['bus_parking', 'day_rooms', 'quiet_floors', 'early_checkin', 'late_checkout', 'late_food', 'laundry', 'shopping'] as const;

/* ---------- context ---------- */
export interface DayContext { type?: DayType | string | null; times?: { arrival?: string | null; load_in?: string | null; show?: string | null; load_out?: string | null } }
export interface TripContext { has_bus_or_truck?: boolean; rate_cap_usd?: number | string | null; industry_profile?: string }
export interface ScoreContext {
  profile?: Profile | string;
  day?: DayContext | null;
  trip?: TripContext | null;
  mustHaves?: string[];
  baseName?: string;
  rank?: number;
}

const isNum = (x: unknown): x is number => typeof x === 'number' && isFinite(x);
const num = (x: unknown): number | null =>
  isNum(x) ? x : x !== '' && x != null && x !== 'unknown' && isFinite(+(x as number)) ? +(x as number) : null;
const tri = (x: unknown): 1 | 0 | null => (x === 'yes' || x === true ? 1 : x === 'no' || x === false ? 0 : null);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const toMin = (t?: string | null): number | null => {
  if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return null;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
/** Slides 1 → 0 between good and bad (closer / cheaper = higher). */
const slide = (v: number, good: number, bad: number) => clamp01((bad - v) / (bad - good));

/** Build the scoring day context from a stored tour stop. */
export function dayFromStop(stop: Pick<TourStop, 'day_type' | 'load_in_time' | 'show_time' | 'load_out_time'> | null | undefined): DayContext | null {
  if (!stop) return null;
  return { type: stop.day_type, times: { load_in: stop.load_in_time, show: stop.show_time, load_out: stop.load_out_time } };
}

/** Context weight adjustments (§3.2 rules 4–6). */
export function contextWeights(profile: string | undefined, day?: DayContext | null, trip?: TripContext | null) {
  const base = presetFor(profile).w;
  const w: Weights = { ...base };
  const notes: Partial<Record<FactorKey, string>> = {};
  const times = (day && day.times) || {};
  const type = day && day.type;
  const arr = toMin(times.arrival);
  if (type === 'off' || type === 'travel' || (arr != null && arr < 15 * 60)) notes.day_rooms = 'full';
  else { w.day_rooms = base.day_rooms / 2; notes.day_rooms = 'halved'; }
  const lo = toMin(times.load_out);
  // load-out / wrap after 12:00 — or after midnight (next day) — means the room is needed late
  if (lo != null && (lo > 12 * 60 || lo < 5 * 60)) notes.late_checkout = 'full';
  else { w.late_checkout = base.late_checkout / 2; notes.late_checkout = 'halved'; }
  if (trip && trip.has_bus_or_truck === false) { w.bus_parking = 0; notes.bus_parking = 'no_vehicle'; }
  if (!(trip && num(trip.rate_cap_usd))) { w.rate = 0; notes.rate = 'no_cap'; }
  return { w, notes };
}

const fmtMin = (m: number) => `${Math.round(m)} min`;

/** Rate one factor for one hotel. */
function rateFactor(key: FactorKey, hotel: Hotel, ctx: ScoreContext): { value: number | null; detail: string } {
  const ri = (hotel.road_intel || {}) as Partial<Hotel['road_intel']>;
  const baseName = ctx.baseName || 'the base';
  switch (key) {
    case 'distance': {
      const walk = num(hotel.walk_min), drive = num(hotel.drive_min), mi = num(hotel.distance_miles);
      if (walk != null) return { value: slide(walk, 10, 25), detail: `${fmtMin(walk)} walk to ${baseName}` };
      if (drive != null) return { value: slide(drive, 10, 25), detail: `${fmtMin(drive)} drive to ${baseName}` };
      if (mi != null) return { value: slide(mi, 0.5, 5), detail: `${mi.toFixed(mi < 10 ? 2 : 1)} mi from ${baseName} (straight line)` };
      return { value: null, detail: `distance to ${baseName}` };
    }
    case 'rate': {
      const cap = num(ctx.trip && ctx.trip.rate_cap_usd), rate = num(ri.rate_usd);
      if (cap == null) return { value: null, detail: 'no rate cap set' };
      if (rate == null) return { value: null, detail: 'nightly rate' };
      const v = rate <= cap ? 1 : clamp01(1 - (rate - cap) / (cap * 0.5));
      return { value: v, detail: rate <= cap ? `$${rate} is under the $${cap} cap` : `$${rate} is over the $${cap} cap` };
    }
    case 'laundry_shopping': {
      const vals = [tri(ri.laundry), tri(ri.shopping)].filter((x): x is 0 | 1 => x != null);
      const v = vals.length ? vals.reduce<number>((a, b) => a + b, 0) / vals.length : null;
      const parts: string[] = [];
      if (ri.laundry === 'yes') parts.push('laundry nearby');
      if (ri.laundry === 'no') parts.push('no laundry nearby');
      if (ri.shopping === 'yes') parts.push('shopping nearby');
      if (ri.shopping === 'no') parts.push('no shopping nearby');
      return { value: v, detail: parts.join(', ') || 'laundry / shopping nearby' };
    }
    default: {
      const v = tri((ri as Record<string, unknown>)[key]);
      const D: Record<string, [string, string, string]> = {
        bus_parking: ['bus can park', 'no bus parking', 'bus parking'],
        day_rooms: [`day rooms${ri.day_rooms_from && ri.day_rooms_from !== 'unknown' ? ' from ' + ri.day_rooms_from : ''}`, 'no day rooms', 'day rooms'],
        quiet_floors: ['quiet floors', 'no quiet floors', 'quiet floors'],
        early_checkin: ['early check-in', 'no early check-in', 'early check-in'],
        late_checkout: [`late checkout${ri.late_checkout_time && ri.late_checkout_time !== 'unknown' ? ' until ' + ri.late_checkout_time : ''}`, 'no late checkout', 'late checkout'],
        late_food: ['late food nearby', 'no late food nearby', 'late food nearby'],
      };
      const d = D[key] || [key, 'no ' + key, key];
      return { value: v, detail: v === 1 ? d[0] : v === 0 ? d[1] : d[2] };
    }
  }
}

export const confidenceLabel = (c: number): 'High' | 'Medium' | 'Low' => (c >= 0.8 ? 'High' : c >= 0.5 ? 'Medium' : 'Low');

const normCtx = (ctx: ScoreContext | string | undefined): ScoreContext => (typeof ctx === 'string' ? { profile: ctx } : ctx || {});

/** scoreHotel(hotel, profile | ctx) */
export function scoreHotel(hotel: Hotel, profileOrCtx?: ScoreContext | Profile | string): ScoreResult {
  const ctx = normCtx(profileOrCtx);
  const profile = ctx.profile || (ctx.trip && ctx.trip.industry_profile) || 'touring';
  const { w, notes } = contextWeights(profile, ctx.day, ctx.trip);
  const base = presetFor(profile).w;
  let active = 0, known = 0, sum = 0;
  const factors: FactorResult[] = FACTORS.map(([key, label]) => {
    const r = rateFactor(key, hotel, { ...ctx, profile });
    const weight = w[key];
    if (weight > 0) {
      active += weight;
      if (r.value != null) { known += weight; sum += weight * r.value; }
    }
    const state = r.value == null ? 'unk' : r.value >= 0.75 ? 'ok' : r.value <= 0.25 ? 'miss' : 'part';
    return { key, label, weight, baseWeight: base[key], note: notes[key] || null, value: r.value, state, detail: r.detail };
  });
  const score = known > 0 ? Math.round((100 * sum) / known) : null;
  const ratio = active > 0 ? known / active : 0;
  const must = (ctx.mustHaves || []).filter((k) => (MUST_HAVES as readonly string[]).includes(k));
  const fails: string[] = [], unver: string[] = [];
  must.forEach((k) => {
    const v = tri((hotel.road_intel as unknown as Record<string, unknown>)[k]);
    if (v === 0) fails.push(k); else if (v == null) unver.push(k);
  });
  const mustHaveStatus = fails.length ? 'fail' : unver.length ? 'unverified' : 'pass';
  const res: ScoreResult = {
    score, confidence: Math.round(ratio * 100), confidenceRatio: ratio, confidenceLabel: confidenceLabel(ratio),
    knownWeight: known, activeWeight: active, factors, mustHaveStatus, mustHaveFails: fails, mustHaveUnverified: unver, why: '',
  };
  res.why = explain(res, { profile, rank: ctx.rank });
  return res;
}

const list = (a: string[]) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const cap1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Plain-English "why": top pros, main cons, unverified items (§3.5). */
export function explain(r: ScoreResult, { profile, rank }: { profile?: string; rank?: number } = {}): string {
  const counted = r.factors.filter((f) => f.weight > 0);
  const byW = (a: FactorResult, b: FactorResult) => b.weight - a.weight;
  const pros = counted.filter((f) => f.value != null && f.value >= 0.75).sort(byW).slice(0, 3);
  const cons = counted.filter((f) => f.value != null && f.value <= 0.25).sort(byW).slice(0, 2);
  const mids = counted.filter((f) => f.value != null && f.value > 0.25 && f.value < 0.75).sort(byW).slice(0, 1);
  const unk = counted.filter((f) => f.value == null).sort(byW);
  const who = presetFor(profile).crew;
  const parts: string[] = [];
  const head = rank ? `Ranked #${rank} for a ${who}` : `For a ${who}`;
  if (r.score == null) {
    parts.push(`${head}: no facts verified yet, so it can't be scored.`);
  } else {
    const good = pros.map((f) => f.detail + (f.key === 'distance' ? '' : ' (confirmed)'));
    parts.push(good.length ? `${head}: ${list(good)}.` : `${head}.`);
    if (mids.length) parts.push(`${cap1(mids[0].detail)}.`);
    if (cons.length) parts.push(`Against: ${list(cons.map((f) => f.detail + (f.key === 'distance' || f.key === 'rate' ? '' : ' (confirmed)')))}.`);
  }
  if (r.mustHaveFails.length) parts.push(`Missing a must-have: ${list(r.mustHaveFails.map((k) => FACTOR_LABEL[k as FactorKey].toLowerCase()))}.`);
  if (unk.length) {
    const names = unk.map((f) => f.label.toLowerCase());
    parts.push(`Unverified: ${list(names.slice(0, 4))}${names.length > 4 ? ` +${names.length - 4} more` : ''}.`);
  }
  return parts.join(' ');
}

/**
 * rankHotels(hotels, profile | ctx) — must-have fails drop below all passing hotels;
 * low-confidence hotels (<50% known) sit below Medium/High ones; then score.
 * Ties: higher confidence, then lower known rate, then name.
 */
export function rankHotels(hotels: Hotel[], profileOrCtx?: ScoreContext | Profile | string): RankedHotel[] {
  const ctx = normCtx(profileOrCtx);
  const scored = (hotels || []).map((h) => ({ hotel: h, result: scoreHotel(h, ctx), rank: 0, label: null as string | null }));
  const rateOf = (h: Hotel) => { const r = num((h.road_intel || {}).rate_usd); return r == null ? Infinity : r; };
  scored.sort((a, b) => {
    const fa = a.result.mustHaveStatus === 'fail' ? 1 : 0, fb = b.result.mustHaveStatus === 'fail' ? 1 : 0;
    if (fa !== fb) return fa - fb;
    const la = a.result.confidenceRatio < 0.5 ? 1 : 0, lb = b.result.confidenceRatio < 0.5 ? 1 : 0;
    if (la !== lb) return la - lb;
    const sa = a.result.score == null ? -1 : a.result.score, sb = b.result.score == null ? -1 : b.result.score;
    if (sa !== sb) return sb - sa;
    if (a.result.confidenceRatio !== b.result.confidenceRatio) return b.result.confidenceRatio - a.result.confidenceRatio;
    const ra = rateOf(a.hotel), rb = rateOf(b.hotel);
    if (ra !== rb) return ra - rb;
    return String(a.hotel.name).localeCompare(String(b.hotel.name));
  });
  const profile = ctx.profile || ctx.trip?.industry_profile || undefined;
  scored.forEach((s, i) => {
    s.rank = i + 1;
    s.result.why = explain(s.result, { profile, rank: s.rank });
    if (i === 0 && s.result.score != null && s.result.mustHaveStatus !== 'fail') {
      s.label = s.result.confidenceRatio >= 0.5 && s.result.mustHaveStatus === 'pass' ? 'Best fit' : 'Best fit so far (some facts unverified)';
    }
  });
  return scored;
}

/** Road-intel fields still unknown, phrased as questions for the desk. */
export function unverifiedItems(hotel: Hotel, ctx: ScoreContext = {}): { key: string; question: string }[] {
  const ri = (hotel.road_intel || {}) as unknown as Record<string, unknown>;
  const Q: Record<string, string | null> = {
    bus_parking: ctx.trip && ctx.trip.has_bus_or_truck === false ? null : 'Can our bus / truck / trailer park on site or nearby overnight? Length limit? Cost?',
    day_rooms: 'Are day rooms available, and from what time?',
    quiet_floors: 'Can you block quiet rooms / high floors away from ice machines and elevators?',
    early_checkin: 'Is early check-in possible for our arrival time?',
    late_checkout: 'Is late checkout available, and until what time?',
    late_food: 'Is there food open late (after 23:00) on site or within walking distance?',
    laundry: 'Is there guest laundry or a laundry service nearby?',
    shopping: 'Is there a grocery / pharmacy within walking distance?',
  };
  const out: { key: string; question: string }[] = [];
  ROAD_FIELDS.forEach((k) => { const q = Q[k]; if ((ri[k] == null || ri[k] === 'unknown') && q) out.push({ key: k, question: q }); });
  if (num(hotel.walk_min) == null && num(hotel.drive_min) == null) out.push({ key: 'travel_time', question: 'Real walk / drive time to the base (distance shown is straight-line only).' });
  if (num(ri.rate_usd) == null) out.push({ key: 'rate_usd', question: 'Group nightly rate + tax, and the cutoff date.' });
  return out;
}

export interface VenueRoadNote { kind: 'bus' | 'rideshare' | 'conflict'; text: string; quote: boolean; source: (NonNullable<Venue['sources']>[number] & { n: number }) | null }

/** Sourced venue notes that affect the stay (scope §3.4). */
export function venueRoadNotes(venue: Venue | null | undefined): VenueRoadNote[] {
  if (!venue) return [];
  const src = Object.fromEntries((venue.sources || []).map((s, i) => [s.id, { ...s, n: i + 1 }]));
  const out: VenueRoadNote[] = [];
  const add = (kind: VenueRoadNote['kind'], arr: unknown) => {
    if (Array.isArray(arr)) arr.forEach((s: { text: string; kind: string; source: string }) => out.push({ kind, text: s.text, quote: s.kind === 'quote', source: src[s.source] || null }));
  };
  add('bus', venue.parking && venue.parking.bus_oversized);
  add('rideshare', venue.rideshare_dropoff);
  (venue.conflicts || []).forEach((c) => out.push({ kind: 'conflict', text: c.description, quote: false, source: src[(c.sources || [])[0]] || null }));
  return out;
}
