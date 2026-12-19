/* Nomadic AI — Stage 3 venue-anchored hotel scoring (scope §3.2–3.5).
   Rules: yes = 1, no = 0, unknown = NOT COUNTED (never 0, never "no").
   Score = weighted average of known factors (0–100). Confidence = share of active weight that is known.
   Works in the browser (window.NomadicScoring) and in Node (module.exports). */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.NomadicScoring = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  /* Weights approved by Aaron (scope §3.3), shares out of 100. */
  const PRESETS = {
    touring:         { label: 'Touring Crew',    crew: 'touring crew',      w: { bus_parking: 25, day_rooms: 15, quiet_floors: 15, early_checkin: 5,  late_checkout: 10, distance: 15, late_food: 5,  laundry_shopping: 5,  rate: 5 } },
    film_production: { label: 'Film/Production', crew: 'film/production unit', w: { bus_parking: 20, day_rooms: 5,  quiet_floors: 15, early_checkin: 10, late_checkout: 5,  distance: 25, late_food: 5,  laundry_shopping: 5,  rate: 10 } },
    convention:      { label: 'Convention/Exec', crew: 'convention/exec group', w: { bus_parking: 0,  day_rooms: 5,  quiet_floors: 10, early_checkin: 15, late_checkout: 5,  distance: 30, late_food: 5,  laundry_shopping: 5,  rate: 25 } },
    creator_tour:    { label: 'Creator Tour',    crew: 'creator tour',      w: { bus_parking: 5,  day_rooms: 10, quiet_floors: 10, early_checkin: 5,  late_checkout: 5,  distance: 25, late_food: 10, laundry_shopping: 10, rate: 20 } },
  };
  PRESETS.executive = PRESETS.convention;
  const presetFor = (p) => PRESETS[p] || PRESETS.touring;

  /* Labels change with trip type; same objects underneath. */
  const TERMS = {
    touring:         { load_in: 'Load-in', show: 'Show', load_out: 'Load-out', base: 'venue', vehicle: 'Bus / truck / trailer parking' },
    creator_tour:    { load_in: 'Load-in', show: 'Show', load_out: 'Load-out', base: 'venue', vehicle: 'Van / bus parking' },
    film_production: { load_in: 'Call', show: 'Shoot', load_out: 'Wrap', base: 'set / base camp', vehicle: 'Truck / trailer parking' },
    convention:      { load_in: 'Call / exhibit hall', show: 'Event', load_out: 'Tear-down', base: 'convention center', vehicle: 'Shuttle / truck parking' },
  };
  TERMS.executive = TERMS.convention;
  const termsFor = (p) => TERMS[p] || TERMS.touring;

  const FACTORS = [
    ['bus_parking', 'Bus parking'], ['day_rooms', 'Day rooms'], ['quiet_floors', 'Quiet floors'],
    ['early_checkin', 'Early check-in'], ['late_checkout', 'Late checkout'], ['distance', 'Close to base'],
    ['late_food', 'Late food'], ['laundry_shopping', 'Laundry / shopping'], ['rate', 'Rate under cap'],
  ];
  const FACTOR_LABEL = Object.fromEntries(FACTORS);
  const MUST_HAVES = ['bus_parking', 'day_rooms', 'quiet_floors', 'early_checkin', 'late_checkout'];
  const ROAD_FIELDS = ['bus_parking', 'day_rooms', 'quiet_floors', 'early_checkin', 'late_checkout', 'late_food', 'laundry', 'shopping'];

  const isNum = (x) => typeof x === 'number' && isFinite(x);
  const num = (x) => (isNum(x) ? x : x !== '' && x != null && x !== 'unknown' && isFinite(+x) ? +x : null);
  const tri = (x) => (x === 'yes' || x === true ? 1 : x === 'no' || x === false ? 0 : null);
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const toMin = (t) => { if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };

  /** Slides 1 → 0 between good and bad. */
  const slide = (v, good, bad) => clamp01((bad - v) / (bad - good));

  /** Context weight adjustments (§3.2 rules 4–6). */
  function contextWeights(profile, day, trip) {
    const base = presetFor(profile).w;
    const w = { ...base };
    const notes = {};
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

  function fmtMin(m) { return `${Math.round(m)} min`; }

  /** Rate one factor for one hotel. Returns { value 0..1 | null, detail }. */
  function rateFactor(key, hotel, ctx) {
    const ri = hotel.road_intel || {};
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
        const vals = [tri(ri.laundry), tri(ri.shopping)].filter((x) => x != null);
        const v = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
        const parts = [];
        if (ri.laundry === 'yes') parts.push('laundry nearby'); if (ri.laundry === 'no') parts.push('no laundry nearby');
        if (ri.shopping === 'yes') parts.push('shopping nearby'); if (ri.shopping === 'no') parts.push('no shopping nearby');
        return { value: v, detail: parts.join(', ') || 'laundry / shopping nearby' };
      }
      default: {
        const v = tri(ri[key]);
        const D = {
          bus_parking: ['bus can park', 'no bus parking', 'bus parking'],
          day_rooms: [`day rooms${ri.day_rooms_from && ri.day_rooms_from !== 'unknown' ? ' from ' + ri.day_rooms_from : ''}`, 'no day rooms', 'day rooms'],
          quiet_floors: ['quiet floors', 'no quiet floors', 'quiet floors'],
          early_checkin: ['early check-in', 'no early check-in', 'early check-in'],
          late_checkout: [`late checkout${ri.late_checkout_time && ri.late_checkout_time !== 'unknown' ? ' until ' + ri.late_checkout_time : ''}`, 'no late checkout', 'late checkout'],
          late_food: ['late food nearby', 'no late food nearby', 'late food nearby'],
        }[key] || [key, 'no ' + key, key];
        return { value: v, detail: v === 1 ? D[0] : v === 0 ? D[1] : D[2] };
      }
    }
  }

  const confidenceLabel = (c) => (c >= 0.8 ? 'High' : c >= 0.5 ? 'Medium' : 'Low');

  /**
   * scoreHotel(hotel, { profile, day, trip, mustHaves:[], baseName })
   * → { score|null, confidence 0..1, confidenceLabel, factors[], mustHaveStatus, mustHaveFails[], mustHaveUnverified[], why }
   */
  function scoreHotel(hotel, ctx = {}) {
    const profile = ctx.profile || (ctx.trip && ctx.trip.industry_profile) || 'touring';
    const { w, notes } = contextWeights(profile, ctx.day, ctx.trip);
    const base = presetFor(profile).w;
    let active = 0, known = 0, sum = 0;
    const factors = FACTORS.map(([key, label]) => {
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
    const confidence = active > 0 ? known / active : 0;
    const must = (ctx.mustHaves || []).filter((k) => MUST_HAVES.includes(k));
    const fails = [], unver = [];
    must.forEach((k) => { const v = tri((hotel.road_intel || {})[k]); if (v === 0) fails.push(k); else if (v == null) unver.push(k); });
    const mustHaveStatus = fails.length ? 'fail' : unver.length ? 'unverified' : 'pass';
    const res = { score, confidence, confidenceLabel: confidenceLabel(confidence), knownWeight: known, activeWeight: active, factors, mustHaveStatus, mustHaveFails: fails, mustHaveUnverified: unver };
    res.why = explain(res, { profile, rank: ctx.rank });
    return res;
  }

  const list = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /** Plain-English "why": top pros, main cons, unverified items (§3.5). */
  function explain(r, { profile, rank } = {}) {
    const counted = r.factors.filter((f) => f.weight > 0);
    const pros = counted.filter((f) => f.value != null && f.value >= 0.75).sort((a, b) => b.weight - a.weight).slice(0, 3);
    const cons = counted.filter((f) => f.value != null && f.value <= 0.25).sort((a, b) => b.weight - a.weight).slice(0, 2);
    const mids = counted.filter((f) => f.value != null && f.value > 0.25 && f.value < 0.75).sort((a, b) => b.weight - a.weight).slice(0, 1);
    const unk = counted.filter((f) => f.value == null).sort((a, b) => b.weight - a.weight);
    const who = presetFor(profile).crew;
    const parts = [];
    const head = rank ? `Ranked #${rank} for a ${who}` : `For a ${who}`;
    if (r.score == null) {
      parts.push(`${head}: no facts verified yet, so it can't be scored.`);
    } else {
      const good = pros.map((f) => f.detail + (f.key === 'distance' ? '' : ' (confirmed)'));
      parts.push(good.length ? `${head}: ${list(good)}.` : `${head}.`);
      if (mids.length) parts.push(`${cap1(mids[0].detail)}.`);
      if (cons.length) parts.push(`Against: ${list(cons.map((f) => f.detail + (f.key === 'distance' || f.key === 'rate' ? '' : ' (confirmed)')))}.`);
    }
    if (r.mustHaveFails.length) parts.push(`Missing a must-have: ${list(r.mustHaveFails.map((k) => FACTOR_LABEL[k].toLowerCase()))}.`);
    if (unk.length) {
      const names = unk.map((f) => f.label.toLowerCase());
      parts.push(`Unverified: ${list(names.slice(0, 4))}${names.length > 4 ? ` +${names.length - 4} more` : ''}.`);
    }
    return parts.join(' ');
  }

  /**
   * rankHotels(hotels, ctx) — sorts and labels. Must-have fails drop below all passing hotels;
   * Low-confidence hotels (<50% known) sit below Medium/High ones; then score.
   * Ties: higher confidence, then lower known rate, then name.
   */
  function rankHotels(hotels, ctx = {}) {
    const scored = (hotels || []).map((h) => ({ hotel: h, result: scoreHotel(h, ctx) }));
    const rateOf = (h) => { const r = num((h.road_intel || {}).rate_usd); return r == null ? Infinity : r; };
    scored.sort((a, b) => {
      const fa = a.result.mustHaveStatus === 'fail' ? 1 : 0, fb = b.result.mustHaveStatus === 'fail' ? 1 : 0;
      if (fa !== fb) return fa - fb;
      // a hotel backed by Medium/High confidence outranks one scored from a sliver of known facts
      const la = a.result.confidence < 0.5 ? 1 : 0, lb = b.result.confidence < 0.5 ? 1 : 0;
      if (la !== lb) return la - lb;
      const sa = a.result.score == null ? -1 : a.result.score, sb = b.result.score == null ? -1 : b.result.score;
      if (sa !== sb) return sb - sa;
      if (a.result.confidence !== b.result.confidence) return b.result.confidence - a.result.confidence;
      if (rateOf(a.hotel) !== rateOf(b.hotel)) return rateOf(a.hotel) - rateOf(b.hotel);
      return String(a.hotel.name).localeCompare(String(b.hotel.name));
    });
    scored.forEach((s, i) => {
      s.rank = i + 1;
      s.result.why = explain(s.result, { profile: ctx.profile || (ctx.trip && ctx.trip.industry_profile), rank: s.rank });
      s.label = null;
      if (i === 0 && s.result.score != null && s.result.mustHaveStatus !== 'fail') {
        s.label = s.result.confidence >= 0.5 && s.result.mustHaveStatus === 'pass' ? 'Best fit' : 'Best fit so far (some facts unverified)';
      }
    });
    return scored;
  }

  /** Road-intel fields that are still unknown, phrased as questions to ask the desk. */
  function unverifiedItems(hotel, ctx = {}) {
    const ri = hotel.road_intel || {};
    const Q = {
      bus_parking: ctx.trip && ctx.trip.has_bus_or_truck === false ? null : 'Can our bus / truck / trailer park on site or nearby overnight? Length limit? Cost?',
      day_rooms: 'Are day rooms available, and from what time?',
      quiet_floors: 'Can you block quiet rooms / high floors away from ice machines and elevators?',
      early_checkin: 'Is early check-in possible for our arrival time?',
      late_checkout: 'Is late checkout available, and until what time?',
      late_food: 'Is there food open late (after 23:00) on site or within walking distance?',
      laundry: 'Is there guest laundry or a laundry service nearby?',
      shopping: 'Is there a grocery / pharmacy within walking distance?',
    };
    const out = [];
    ROAD_FIELDS.forEach((k) => { if ((ri[k] == null || ri[k] === 'unknown') && Q[k]) out.push({ key: k, question: Q[k] }); });
    if (num(hotel.walk_min) == null && num(hotel.drive_min) == null) out.push({ key: 'travel_time', question: 'Real walk / drive time to the base (distance shown is straight-line only).' });
    if (num(ri.rate_usd) == null) out.push({ key: 'rate_usd', question: 'Group nightly rate + tax, and the cutoff date.' });
    return out;
  }

  /** Sourced venue notes that affect the stay (scope §3.4): bus/oversized, rideshare/drop-off, conflicts. */
  function venueRoadNotes(venue) {
    if (!venue) return [];
    const src = Object.fromEntries((venue.sources || []).map((s, i) => [s.id, { ...s, n: i + 1 }]));
    const out = [];
    const add = (kind, arr) => { if (Array.isArray(arr)) arr.forEach((s) => out.push({ kind, text: s.text, quote: s.kind === 'quote', source: src[s.source] || null })); };
    add('bus', venue.parking && venue.parking.bus_oversized);
    add('rideshare', venue.rideshare_dropoff);
    (venue.conflicts || []).forEach((c) => out.push({ kind: 'conflict', text: c.description, quote: false, source: src[(c.sources || [])[0]] || null }));
    return out;
  }

  /** Count verified (non-unknown) intel fields on a venue (same 19 fields as the venue screen). */
  function venueLedger(v) {
    if (!v) return { known: 0, total: 19 };
    const F = [v.phones, v.operator_or_owner, v.capacities, v.parking.guest, v.parking.bus_oversized, v.parking.on_site_vs_nearby,
      v.rideshare_dropoff, v.public_transit, v.production_back_of_house, v.load_in.docks, v.load_in.clearance, v.load_in.notes,
      v.stay_notes.day_rooms, v.stay_notes.quiet_floors, v.stay_notes.early_checkin_late_checkout, v.stay_notes.preferred_hotels,
      v.nearby.food, v.nearby.laundry, v.nearby.grocery];
    return { known: F.filter((f) => f !== 'unknown').length, total: F.length };
  }

  return { PRESETS, TERMS, FACTORS, FACTOR_LABEL, MUST_HAVES, ROAD_FIELDS, presetFor, termsFor, contextWeights, scoreHotel, rankHotels, explain, unverifiedItems, venueRoadNotes, venueLedger, confidenceLabel };
});
