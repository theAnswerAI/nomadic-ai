import { describe, expect, it } from 'vitest';
import {
  FACTORS, PRESETS, confidenceLabel, contextWeights, dayFromStop, presetFor, rankHotels, scoreHotel, unverifiedItems,
} from '@/lib/scoring';
import type { FactorKey, Profile } from '@/lib/types';
import { ALL_NO, ALL_YES, hotel, stop } from './fixtures';

const sum = (w: Record<string, number>) => Object.values(w).reduce((a, b) => a + b, 0);
/** A day context where day rooms + late checkout keep full weight. */
const FULL_DAY = { type: 'off', times: { load_out: '23:30' } };
const TRIP = { has_bus_or_truck: true, rate_cap_usd: 200 };

describe('presets', () => {
  const expected: Record<string, Partial<Record<FactorKey, number>>> = {
    touring: { bus_parking: 25, day_rooms: 15, quiet_floors: 15, distance: 15, rate: 5 },
    film_production: { bus_parking: 20, distance: 25, quiet_floors: 15, rate: 10 },
    convention: { bus_parking: 0, distance: 30, rate: 25, early_checkin: 15 },
    creator_tour: { bus_parking: 5, distance: 25, rate: 20, late_food: 10, laundry_shopping: 10 },
  };

  for (const [profile, w] of Object.entries(expected)) {
    it(`${profile}: weights sum to 100 and match the approved shares`, () => {
      const p = PRESETS[profile as Profile];
      expect(sum(p.w)).toBe(100);
      expect(p.w).toMatchObject(w);
      expect(Object.keys(p.w).sort()).toEqual(FACTORS.map(([k]) => k).sort());
    });

    it(`${profile}: all-yes hotel scores 100 with High confidence`, () => {
      const h = hotel('h', { ...ALL_YES, rate_usd: 150 }, { walk_min: 5 });
      const r = scoreHotel(h, { profile, day: FULL_DAY, trip: TRIP });
      expect(r.score).toBe(100);
      expect(r.confidence).toBe(100);
      expect(r.confidenceLabel).toBe('High');
    });

    it(`${profile}: all-no hotel scores 0 with High confidence`, () => {
      const h = hotel('h', { ...ALL_NO, rate_usd: 400 }, { walk_min: 40 });
      const r = scoreHotel(h, { profile, day: FULL_DAY, trip: TRIP });
      expect(r.score).toBe(0);
      expect(r.confidenceLabel).toBe('High');
    });
  }

  it('executive shares the convention preset', () => {
    expect(PRESETS.executive).toBe(PRESETS.convention);
  });

  it('unknown / missing profile falls back to touring', () => {
    expect(presetFor('nope')).toBe(PRESETS.touring);
    expect(presetFor(null)).toBe(PRESETS.touring);
    expect(presetFor(undefined)).toBe(PRESETS.touring);
  });

  it('profile changes ranking: convention cares about distance + rate, touring about bus parking', () => {
    const busFar = hotel('bus-far', { bus_parking: 'yes', rate_usd: 300 }, { walk_min: 30 });
    const nearCheap = hotel('near-cheap', { bus_parking: 'no', rate_usd: 150 }, { walk_min: 5 });
    const ctx = { trip: TRIP, day: FULL_DAY };
    expect(rankHotels([busFar, nearCheap], { ...ctx, profile: 'touring' })[0].hotel.id).toBe('bus-far');
    expect(rankHotels([busFar, nearCheap], { ...ctx, profile: 'convention' })[0].hotel.id).toBe('near-cheap');
  });
});

describe('unknown is never counted as 0', () => {
  it('a hotel with every field unknown has score null, not 0', () => {
    const r = scoreHotel(hotel('blank'), { profile: 'touring', trip: TRIP });
    expect(r.score).toBeNull();
    expect(r.knownWeight).toBe(0);
    expect(r.confidence).toBe(0);
    expect(r.confidenceLabel).toBe('Low');
    expect(r.factors.every((f) => f.value === null && f.state === 'unk')).toBe(true);
    expect(r.why).toMatch(/can't be scored/);
  });

  it('one confirmed yes + everything else unknown scores 100 (unknowns excluded from the average)', () => {
    const r = scoreHotel(hotel('one', { bus_parking: 'yes' }), { profile: 'touring', trip: TRIP });
    expect(r.score).toBe(100);
    expect(r.knownWeight).toBe(25);
    expect(r.confidenceLabel).toBe('Low');
  });

  it('adding unknown fields never changes the score, only confidence', () => {
    const base = hotel('a', { bus_parking: 'yes', quiet_floors: 'no' });
    const r1 = scoreHotel(base, { profile: 'touring', trip: TRIP });
    const r2 = scoreHotel(hotel('b', { bus_parking: 'yes', quiet_floors: 'no', day_rooms: 'unknown', late_food: 'unknown' }), { profile: 'touring', trip: TRIP });
    expect(r2.score).toBe(r1.score);
    // 25 yes, 15 no → 25/40
    expect(r1.score).toBe(Math.round((100 * 25) / 40));
  });

  it('treats "unknown" rate, empty strings and nulls as unknown', () => {
    const r = scoreHotel(hotel('x', { rate_usd: 'unknown' }, { walk_min: null, drive_min: null, distance_miles: null }), { profile: 'convention', trip: TRIP });
    const rate = r.factors.find((f) => f.key === 'rate')!;
    const dist = r.factors.find((f) => f.key === 'distance')!;
    expect(rate.value).toBeNull();
    expect(dist.value).toBeNull();
  });

  it('a "no" is counted as 0 (different from unknown)', () => {
    const unk = scoreHotel(hotel('u', { bus_parking: 'yes' }), { profile: 'touring', trip: TRIP });
    const no = scoreHotel(hotel('n', { bus_parking: 'yes', quiet_floors: 'no' }), { profile: 'touring', trip: TRIP });
    expect(no.score!).toBeLessThan(unk.score!);
    expect(no.knownWeight).toBeGreaterThan(unk.knownWeight);
  });

  it('laundry_shopping averages only the known half', () => {
    const r = scoreHotel(hotel('l', { laundry: 'yes', shopping: 'unknown' }), 'touring');
    expect(r.factors.find((f) => f.key === 'laundry_shopping')!.value).toBe(1);
    const r2 = scoreHotel(hotel('l2', { laundry: 'yes', shopping: 'no' }), 'touring');
    expect(r2.factors.find((f) => f.key === 'laundry_shopping')!.value).toBe(0.5);
  });
});

describe('score & confidence math', () => {
  it('score is the weighted average of known factors (touring, halved day rooms / late checkout)', () => {
    // show day, load-out 11:00 → day_rooms 7.5, late_checkout 5; no rate cap → rate weight 0
    const day = { type: 'show', times: { load_out: '11:00' } };
    const { w } = contextWeights('touring', day, { has_bus_or_truck: true });
    expect(w.day_rooms).toBe(7.5);
    expect(w.late_checkout).toBe(5);
    expect(w.rate).toBe(0);
    const h = hotel('m', { bus_parking: 'yes', day_rooms: 'no', quiet_floors: 'yes' });
    const r = scoreHotel(h, { profile: 'touring', day, trip: { has_bus_or_truck: true } });
    // known: 25*1 + 7.5*0 + 15*1 = 40 over 47.5
    expect(r.knownWeight).toBe(47.5);
    expect(r.score).toBe(Math.round((100 * 40) / 47.5));
    expect(r.activeWeight).toBe(sum(w));
    expect(r.confidence).toBe(Math.round((47.5 / r.activeWeight) * 100));
  });

  it('confidence label thresholds: High ≥80%, Medium 50–79%, Low <50%', () => {
    expect(confidenceLabel(1)).toBe('High');
    expect(confidenceLabel(0.8)).toBe('High');
    expect(confidenceLabel(0.79)).toBe('Medium');
    expect(confidenceLabel(0.5)).toBe('Medium');
    expect(confidenceLabel(0.49)).toBe('Low');
    expect(confidenceLabel(0)).toBe('Low');
  });

  it('distance: walk minutes beat straight-line miles; slides 10 → 25 min and 0.5 → 5 mi', () => {
    const at = (extra: Parameters<typeof hotel>[2]) => scoreHotel(hotel('d', {}, extra), 'touring').factors.find((f) => f.key === 'distance')!;
    expect(at({ walk_min: 10 }).value).toBe(1);
    expect(at({ walk_min: 25 }).value).toBe(0);
    expect(at({ walk_min: 17.5 }).value).toBeCloseTo(0.5);
    expect(at({ walk_min: 30, distance_miles: 0.1 }).value).toBe(0); // walk wins
    expect(at({ drive_min: 5 }).value).toBe(1);
    expect(at({ distance_miles: 0.5 }).value).toBe(1);
    expect(at({ distance_miles: 5 }).value).toBe(0);
    expect(at({ distance_miles: 2.75 }).value).toBeCloseTo(0.5);
    expect(at({ distance_miles: 2.75 }).detail).toMatch(/straight line/);
  });

  it('day rooms keep full weight on off / travel days or early arrival', () => {
    expect(contextWeights('touring', { type: 'off' }).w.day_rooms).toBe(15);
    expect(contextWeights('touring', { type: 'travel' }).w.day_rooms).toBe(15);
    expect(contextWeights('touring', { type: 'show', times: { arrival: '09:00' } }).w.day_rooms).toBe(15);
    expect(contextWeights('touring', { type: 'show', times: { arrival: '16:00' } }).w.day_rooms).toBe(7.5);
  });

  it('late checkout keeps full weight for load-outs after noon or past midnight', () => {
    expect(contextWeights('touring', { times: { load_out: '23:30' } }).w.late_checkout).toBe(10);
    expect(contextWeights('touring', { times: { load_out: '01:30' } }).w.late_checkout).toBe(10);
    expect(contextWeights('touring', { times: { load_out: '10:00' } }).w.late_checkout).toBe(5);
  });

  it('bus parking weighs 0 without a bus / truck', () => {
    const { w, notes } = contextWeights('touring', null, { has_bus_or_truck: false });
    expect(w.bus_parking).toBe(0);
    expect(notes.bus_parking).toBe('no_vehicle');
    const r = scoreHotel(hotel('b', { bus_parking: 'no', quiet_floors: 'yes' }), { profile: 'touring', trip: { has_bus_or_truck: false } });
    expect(r.score).toBe(100);
  });

  it('dayFromStop maps a stored stop into a scoring context', () => {
    expect(dayFromStop(stop('s', { day_type: 'off', load_out_time: '23:00' }))).toEqual({ type: 'off', times: { load_in: '08:00', show: '20:30', load_out: '23:00' } });
    expect(dayFromStop(null)).toBeNull();
  });
});

describe('rateCap behavior', () => {
  const rateOf = (rate: number | 'unknown', cap?: number | string | null) =>
    scoreHotel(hotel('r', { rate_usd: rate }), { profile: 'convention', trip: { rate_cap_usd: cap } }).factors.find((f) => f.key === 'rate')!;

  it('without a cap the rate factor has weight 0 and is not counted', () => {
    const f = rateOf(150, null);
    expect(f.weight).toBe(0);
    expect(f.note).toBe('no_cap');
    expect(f.value).toBeNull();
  });

  it('at or under the cap = 1; 150% of the cap = 0; linear in between', () => {
    expect(rateOf(150, 200).value).toBe(1);
    expect(rateOf(200, 200).value).toBe(1);
    expect(rateOf(250, 200).value).toBeCloseTo(0.5);
    expect(rateOf(300, 200).value).toBe(0);
    expect(rateOf(500, 200).value).toBe(0);
  });

  it('string caps are parsed; unknown rate stays unknown even with a cap', () => {
    expect(rateOf(150, '200').value).toBe(1);
    const f = rateOf('unknown', 200);
    expect(f.weight).toBe(25);
    expect(f.value).toBeNull();
  });

  it('explains over / under cap in plain English', () => {
    expect(rateOf(150, 200).detail).toBe('$150 is under the $200 cap');
    expect(rateOf(260, 200).detail).toBe('$260 is over the $200 cap');
  });
});

describe('ranking order', () => {
  const ctx = { profile: 'touring', trip: TRIP, day: FULL_DAY };

  it('sorts by score among comparable-confidence hotels and assigns ranks 1..n', () => {
    const good = hotel('good', { ...ALL_YES, rate_usd: 150 }, { walk_min: 5 });
    const mid = hotel('mid', { ...ALL_YES, bus_parking: 'no', rate_usd: 150 }, { walk_min: 5 });
    const bad = hotel('bad', { ...ALL_NO, rate_usd: 400 }, { walk_min: 40 });
    const ranked = rankHotels([bad, mid, good], ctx);
    expect(ranked.map((r) => r.hotel.id)).toEqual(['good', 'mid', 'bad']);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(ranked[0].label).toBe('Best fit');
    expect(ranked[1].label).toBeNull();
    expect(ranked[0].result.why).toMatch(/^Ranked #1 for a touring crew/);
  });

  it('low-confidence hotels sit below Medium / High ones even with a higher score', () => {
    const lowConf = hotel('low', { bus_parking: 'yes' }); // 100, Low
    const highConf = hotel('high', { ...ALL_YES, bus_parking: 'no', quiet_floors: 'no', rate_usd: 150 }, { walk_min: 5 });
    const ranked = rankHotels([lowConf, highConf], ctx);
    expect(ranked[0].hotel.id).toBe('high');
    expect(ranked[1].result.score).toBe(100);
  });

  it('a Low-confidence #1 is labeled "Best fit so far"', () => {
    const ranked = rankHotels([hotel('a', { bus_parking: 'yes' }), hotel('b')], ctx);
    expect(ranked[0].hotel.id).toBe('a');
    expect(ranked[0].label).toBe('Best fit so far (some facts unverified)');
  });

  it('must-have fails drop to the bottom; unverified must-haves do not', () => {
    const fails = hotel('fails', { ...ALL_YES, bus_parking: 'no', rate_usd: 100 }, { walk_min: 2 });
    const unver = hotel('unver', { ...ALL_YES, bus_parking: 'unknown', quiet_floors: 'no', rate_usd: 180 }, { walk_min: 12 });
    const ranked = rankHotels([fails, unver], { ...ctx, mustHaves: ['bus_parking'] });
    expect(ranked.map((r) => r.hotel.id)).toEqual(['unver', 'fails']);
    expect(ranked[1].result.mustHaveStatus).toBe('fail');
    expect(ranked[1].result.mustHaveFails).toEqual(['bus_parking']);
    expect(ranked[1].result.why).toMatch(/Missing a must-have: bus parking/);
    expect(ranked[0].result.mustHaveStatus).toBe('unverified');
    expect(ranked[0].label).toBe('Best fit so far (some facts unverified)');
  });

  it('ties break on confidence, then lower rate, then name', () => {
    const a = hotel('a', { bus_parking: 'yes', quiet_floors: 'yes', day_rooms: 'yes', rate_usd: 180 }, { name: 'Zulu' });
    const b = hotel('b', { bus_parking: 'yes', quiet_floors: 'yes', day_rooms: 'yes', rate_usd: 120 }, { name: 'Alpha' });
    const c = hotel('c', { bus_parking: 'yes', quiet_floors: 'yes', day_rooms: 'yes', rate_usd: 120 }, { name: 'Bravo' });
    const ranked = rankHotels([a, c, b], { profile: 'touring', day: FULL_DAY, trip: { has_bus_or_truck: true } });
    expect(ranked.map((r) => r.hotel.name)).toEqual(['Alpha', 'Bravo', 'Zulu']);
  });

  it('is deterministic and does not mutate the input array', () => {
    const list = [hotel('b', { bus_parking: 'no' }), hotel('a', { bus_parking: 'yes' })];
    const copy = [...list];
    const r1 = rankHotels(list, ctx).map((r) => r.hotel.id);
    const r2 = rankHotels(list, ctx).map((r) => r.hotel.id);
    expect(r1).toEqual(r2);
    expect(list).toEqual(copy);
  });
});

describe('unverifiedItems', () => {
  it('asks about every unknown road fact, travel time and rate', () => {
    const keys = unverifiedItems(hotel('u')).map((q) => q.key);
    expect(keys).toEqual(['bus_parking', 'day_rooms', 'quiet_floors', 'early_checkin', 'late_checkout', 'late_food', 'laundry', 'shopping', 'travel_time', 'rate_usd']);
  });

  it('skips verified facts and the bus question when there is no vehicle', () => {
    const keys = unverifiedItems(hotel('v', { ...ALL_YES, rate_usd: 100 }, { walk_min: 5 })).map((q) => q.key);
    expect(keys).toEqual([]);
    const noBus = unverifiedItems(hotel('w'), { trip: { has_bus_or_truck: false } }).map((q) => q.key);
    expect(noBus).not.toContain('bus_parking');
  });
});
