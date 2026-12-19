// Nomadic AI — Stage 3 tests. Run: node prototype/tests/test-parser.mjs
// No npm install: loads the same browser files the prototype uses (they expose window.* globals).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
const js = (f) => require(path.join(here, '..', 'js', f));
js('data.js'); js('venues-data.js'); js('hotels-data.js');
const P = js('parser.js');
const SC = js('scoring.js');
const ST = js('store.js');
const EX = js('exports.js');

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log(`  ✓ ${name}`); }
  catch (e) { fail++; console.log(`  ✗ ${name}\n      ${e.message}`); }
};
const eq = (a, b, msg = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const ok = (c, msg) => { if (!c) throw new Error(msg || 'assertion failed'); };
const REF = '2026-12-01';
const parse = (k) => P.parse(P.SAMPLES[k].text, { profile: P.SAMPLES[k].profile, refDate: REF });
const brief = (s) => [s.date, s.city, s.region, s.type, s.match.status, s.match.venue_id || null];

console.log('\nRouting 1 — touring text (Halyard Lights)');
{
  const r = parse('touring');
  t('header line becomes the trip name', () => eq(r.name, 'Halyard Lights — Midwest run'));
  t('5 stops, none dropped', () => eq(r.stops.length, 5));
  t('stops parse with expected dates / cities / types / venues', () => eq(r.stops.map(brief), [
    ['2026-12-10', 'Nashville', 'TN', 'show', 'matched', 'bridgestone-arena'],
    ['2026-12-11', 'St. Louis', 'MO', 'off', 'suggested', 'enterprise-center'],
    ['2026-12-12', 'St. Louis', 'MO', 'show', 'matched', 'enterprise-center'],
    ['2026-12-13', 'Chicago', 'IL', 'travel', 'suggested', 'united-center'],
    ['2026-12-14', 'Chicago', 'IL', 'show', 'matched', 'united-center'],
  ]));
  t('inline times become schedule times', () => eq(r.stops[0].times, { load_in: '08:00', show: '20:30', load_out: '23:00' }));
  t('travel mode bus (explicit + carried trip-wide)', () => ok(r.stops.every((s) => s.travel === 'bus')));
  t('no line needs a look', () => eq(r.counts.needs_look, 0));
}

console.log('\nRouting 2 — touring CSV');
{
  const r = parse('touring_csv');
  t('detected as CSV', () => eq(r.format, 'csv'));
  t('4 stops with expected venues', () => eq(r.stops.map(brief), [
    ['2027-01-15', 'Washington', 'DC', 'show', 'matched', 'capital-one-arena'],
    ['2027-01-16', 'New York', 'NY', 'off', 'choose', null],
    ['2027-01-17', 'New York', 'NY', 'show', 'matched', 'madison-square-garden'],
    ['2027-01-18', 'Brooklyn', 'NY', 'show', 'matched', 'barclays-center'],
  ]));
  t('NYC day off asks MSG vs Barclays', () => eq(r.stops[1].match.candidates, ['madison-square-garden', 'barclays-center']));
  t('CSV time columns + "Arrive" in notes', () => eq(r.stops[3].times, { load_in: '08:00', show: '19:30', load_out: '23:00', arrival: '06:30' }));
  t('case-insensitive headers (DATE,CITY,VENUE)', () => {
    const x = P.parse('DATE,CITY,VENUE,Day Type\n12/12,St. Louis,Enterprise Center,Show', { refDate: REF });
    eq(brief(x.stops[0]), ['2026-12-12', 'St. Louis', 'MO', 'show', 'matched', 'enterprise-center']);
  });
}

console.log('\nRouting 3 — film shoot block');
{
  const r = parse('film');
  t('header becomes production name', () => eq(r.name, 'Northbound — Unit B shoot block'));
  t('Atlanta becomes custom base "Pinewood Studios" (kind set)', () => {
    eq(r.stops[0].match.status, 'custom');
    eq(r.stops[0].custom_base, { name: 'Pinewood Studios', city: 'Atlanta', region: 'GA', kind: 'set' });
  });
  t('shoot = work day; Call / Wrap → load_in / load_out', () => { eq(r.stops[0].type, 'work'); eq(r.stops[0].times, { load_in: '06:00', load_out: '19:00' }); });
  t('day off kept as off', () => eq(r.stops[2].type, 'off'));
  t('"Fly to Los Angeles … Hollywood Bowl … Shoot" = work day, fly, matched venue', () => eq([r.stops[3].type, r.stops[3].travel, r.stops[3].match.venue_id], ['work', 'fly', 'hollywood-bowl']));
}

console.log('\nRouting 4 — convention week (TSV)');
{
  const r = parse('convention');
  t('detected as CSV/TSV', () => eq(r.format, 'csv'));
  t('Austin travel day suggests Moody Center; events matched', () => eq(r.stops.map(brief), [
    ['2027-03-02', 'Austin', 'TX', 'travel', 'suggested', 'moody-center'],
    ['2027-03-03', 'Austin', 'TX', 'event', 'matched', 'moody-center'],
    ['2027-03-04', 'Austin', 'TX', 'event', 'matched', 'moody-center'],
    ['2027-03-05', 'Seattle', 'WA', 'event', 'matched', 'climate-pledge-arena'],
  ]));
  t('"Call" column → load_in; arrival from notes', () => { eq(r.stops[1].times.load_in, '07:00'); eq(r.stops[0].times.arrival, '14:00'); });
  t('Mar 3 2027 is a Wednesday', () => eq(P.dateLabels(r.stops[1].date).date, 'Wed Mar 3'));
}

console.log('\nRouting 5 — messy input');
{
  const r = parse('messy');
  t('8 stops kept (unreadable line not dropped)', () => eq(r.stops.length, 8));
  t('lowercase "nashville tn ryman" matches Ryman; 9am / 8pm times', () => { eq(brief(r.stops[0]), ['2026-12-04', 'Nashville', 'TN', 'show', 'matched', 'ryman-auditorium']); eq(r.stops[0].times, { load_in: '09:00', show: '20:00' }); });
  t('Nashville without venue → pick Bridgestone / Ryman', () => { eq(r.stops[1].match.status, 'choose'); eq(r.stops[1].match.candidates, ['bridgestone-arena', 'ryman-auditorium']); });
  t('unreadable line flagged "needs a look"', () => { ok(r.stops[2].needs_look); eq(r.stops[2].raw, '???? call the promoter about parking'); });
  t('LA code → Los Angeles, CA; asks among 3 LA-area venues', () => { eq([r.stops[3].city, r.stops[3].region, r.stops[3].type], ['Los Angeles', 'CA', 'off']); eq(r.stops[3].match.candidates.sort(), ['crypto-com-arena', 'hollywood-bowl', 'kia-forum']); });
  t('Kia Forum, Inglewood matched', () => eq(r.stops[4].match.venue_id, 'kia-forum'));
  t('Denver → custom base "Mission Ballroom", intel not in dataset', () => { eq(r.stops[5].match.status, 'custom'); eq(r.stops[5].custom_base.name, 'Mission Ballroom'); eq(r.stops[5].city, 'Denver'); });
  t('Kansas City drive day → travel, drive, MO (not Kansas)', () => eq([r.stops[6].type, r.stops[6].travel, r.stops[6].region, r.stops[6].match.status], ['travel', 'drive', 'MO', 'custom']));
  t('missing date line kept with city, flagged', () => { ok(r.stops[7].needs_look); eq(r.stops[7].city, 'Atlanta'); });
  t('counts', () => eq([r.counts.matched, r.counts.choose, r.counts.needs_look], [2, 2, 2]));
}

console.log('\nParser details');
t('date formats: ISO, M/D/YYYY, Month D YYYY, D-Mon', () => {
  const d = (s) => P.extractDate(` ${s} `, { refUTC: Date.UTC(2026, 11, 1), lastDate: null }).iso;
  eq([d('2026-12-10'), d('12/10/2026'), d('December 10, 2026'), d('10-Dec'), d('Thu Dec 10'), d('12/10/26')], Array(6).fill('2026-12-10'));
});
t('year rolls forward for next-year dates and across New Year', () => {
  const r = P.parse('Dec 30 - Chicago - Show\nJan 2 - Detroit - Show', { refDate: REF });
  eq(r.stops.map((s) => s.date), ['2026-12-30', '2027-01-02']);
});
t('times: 8:30pm, 0800, 12am', () => eq([P.normTime('8:30pm'), P.normTime('0800'), P.normTime('12am'), P.normTime('7 PM')], ['20:30', '08:00', '00:00', '19:00']));
t('codes NYC / STL / CHI / DC / NSH', () => {
  const r = P.parse('12/1 NYC\n12/2 STL\n12/3 CHI\n12/4 DC\n12/5 NSH', { refDate: REF });
  eq(r.stops.map((s) => s.city), ['New York', 'St. Louis', 'Chicago', 'Washington', 'Nashville']);
});
t('venue alone (no city) fills city from venue record', () => {
  const r = P.parse('12/12 Red Rocks - Show', { refDate: REF });
  eq([r.stops[0].city, r.stops[0].region, r.stops[0].match.venue_id], ['Morrison', 'CO', 'red-rocks-amphitheatre']);
});
t('Inglewood city alone → LA-area picker', () => eq(P.matchVenue({ venueText: '', city: 'Inglewood' }, window.NOMADIC_VENUES).status, 'choose'));

console.log('\nScoring');
const hotel = (over = {}, ri = {}) => ({ id: over.id || 'h', name: over.name || 'H', distance_miles: 'unknown', walk_min: 'unknown', drive_min: 'unknown', ...over, road_intel: { ...ST.BLANK_INTEL, ...ri } });
const tripT = { industry_profile: 'touring', has_bus_or_truck: true, rate_cap_usd: null };
const showDay = { type: 'show', times: { load_in: '08:00', load_out: '23:00' } };
t('presets match approved weights (each sums to 100)', () => {
  ['touring', 'film_production', 'convention', 'creator_tour'].forEach((p) => eq(Object.values(SC.PRESETS[p].w).reduce((a, b) => a + b, 0), 100, p));
  eq(SC.PRESETS.touring.w.bus_parking, 25); eq(SC.PRESETS.film_production.w.distance, 25); eq(SC.PRESETS.convention.w.rate, 25); eq(SC.PRESETS.creator_tour.w.late_food, 10);
});
t('all unknown → score null (never 0), Low confidence', () => {
  const r = SC.scoreHotel(hotel(), { trip: tripT, day: showDay });
  eq(r.score, null); eq(r.confidence, 0); eq(r.confidenceLabel, 'Low');
});
t('unknown never counts as "no": one known yes = 100, not dragged down', () => {
  const r = SC.scoreHotel(hotel({}, { bus_parking: 'yes' }), { trip: tripT, day: showDay });
  eq(r.score, 100);
  ok(r.confidence < 0.5, 'confidence should be low');
});
t('"no" counts as 0', () => {
  const r = SC.scoreHotel(hotel({}, { bus_parking: 'no', quiet_floors: 'yes' }), { trip: tripT, day: showDay });
  eq(r.score, 38); // 15 / (25+15) = 0.375
});
t('distance from real miles: ≤0.5 = 1, ≥5 = 0, linear between', () => {
  const v = (mi) => SC.scoreHotel(hotel({ distance_miles: mi }), { trip: tripT, day: showDay }).score;
  eq([v(0.3), v(5.2), v(2.75)], [100, 0, 50]);
});
t('walk minutes override miles: 10 min = 1, 25 = 0', () => {
  const r = SC.scoreHotel(hotel({ distance_miles: 4.9, walk_min: 10 }), { trip: tripT, day: showDay });
  eq(r.score, 100);
});
t('rate: not counted without cap; ≤ cap = 1; 150% of cap = 0', () => {
  const h = hotel({}, { rate_usd: 300 });
  eq(SC.scoreHotel(h, { trip: tripT, day: showDay }).score, null);
  eq(SC.scoreHotel(hotel({}, { rate_usd: 180 }), { trip: { ...tripT, rate_cap_usd: 200 }, day: showDay }).score, 100);
  eq(SC.scoreHotel(h, { trip: { ...tripT, rate_cap_usd: 200 }, day: showDay }).score, 0);
});
t('day rooms full for early arrival / off day, halved otherwise', () => {
  eq(SC.contextWeights('touring', { type: 'show', times: { arrival: '08:30' } }, tripT).w.day_rooms, 15);
  eq(SC.contextWeights('touring', { type: 'off', times: {} }, tripT).w.day_rooms, 15);
  eq(SC.contextWeights('touring', { type: 'show', times: { arrival: '16:00' } }, tripT).w.day_rooms, 7.5);
});
t('late checkout full when load-out after 12:00 (or after midnight), else halved', () => {
  eq(SC.contextWeights('touring', { type: 'show', times: { load_out: '23:00' } }, tripT).w.late_checkout, 10);
  eq(SC.contextWeights('touring', { type: 'show', times: { load_out: '01:30' } }, tripT).w.late_checkout, 10);
  eq(SC.contextWeights('touring', { type: 'show', times: { load_out: '11:00' } }, tripT).w.late_checkout, 5);
});
t('bus parking weight 0 without bus/truck', () => eq(SC.contextWeights('touring', showDay, { ...tripT, has_bus_or_truck: false }).w.bus_parking, 0));
t('preset switch changes ranking in the expected direction', () => {
  const close = hotel({ id: 'close', name: 'Close Inn', distance_miles: 0.2 }, { bus_parking: 'no' });
  const lot = hotel({ id: 'lot', name: 'Big Lot Hotel', distance_miles: 4.0 }, { bus_parking: 'yes' });
  const top = (profile) => SC.rankHotels([close, lot], { profile, trip: { ...tripT, industry_profile: profile }, day: showDay })[0].hotel.id;
  eq(top('touring'), 'lot');
  eq(top('convention'), 'close');
});
t('must-have "no" drops below passing hotels; unknown must-have stays, flagged', () => {
  const a = hotel({ id: 'a', name: 'A', distance_miles: 0.1 }, { bus_parking: 'no' });
  const b = hotel({ id: 'b', name: 'B', distance_miles: 3.0 });
  const r = SC.rankHotels([a, b], { trip: tripT, day: showDay, mustHaves: ['bus_parking'] });
  eq(r.map((x) => x.hotel.id), ['b', 'a']);
  eq(r[0].result.mustHaveStatus, 'unverified'); eq(r[1].result.mustHaveStatus, 'fail');
  ok(/Missing a must-have/.test(r[1].result.why));
});
t('a verified hotel outranks one scored from distance alone (Low confidence ranks lower)', () => {
  const guess = hotel({ id: 'guess', name: 'Guess Inn', distance_miles: 0.2 });
  const known = hotel({ id: 'known', name: 'Known Hotel', distance_miles: 0.4 }, { bus_parking: 'yes', day_rooms: 'yes', quiet_floors: 'yes', late_checkout: 'no' });
  const r = SC.rankHotels([guess, known], { trip: tripT, day: showDay });
  eq(r.map((x) => x.hotel.id), ['known', 'guess']);
  ok(r[1].result.score > r[0].result.score, 'displayed score is still the plain weighted average');
  eq(r[0].label, 'Best fit');
});
t('low confidence cannot be "Best fit"', () => {
  const r = SC.rankHotels([hotel({ distance_miles: 0.2 })], { trip: tripT, day: showDay });
  eq(r[0].label, 'Best fit so far (some facts unverified)');
  const full = hotel({ walk_min: 5 }, { bus_parking: 'yes', day_rooms: 'yes', quiet_floors: 'yes', early_checkin: 'yes', late_checkout: 'yes', late_food: 'yes', laundry: 'yes', shopping: 'yes' });
  const r2 = SC.rankHotels([full], { trip: tripT, day: showDay });
  eq([r2[0].label, r2[0].result.confidenceLabel, r2[0].result.score], ['Best fit', 'High', 100]);
});
t('confidence bands: High ≥80, Medium 50–79, Low <50', () => eq([SC.confidenceLabel(0.8), SC.confidenceLabel(0.79), SC.confidenceLabel(0.5), SC.confidenceLabel(0.49)], ['High', 'Medium', 'Medium', 'Low']));
t('"why" lists pros, cons and unverified in plain English', () => {
  const r = SC.rankHotels([hotel({ distance_miles: 0.3 }, { bus_parking: 'yes', quiet_floors: 'no' })], { trip: tripT, day: showDay, baseName: 'Enterprise Center' });
  const w = r[0].result.why;
  ok(/^Ranked #1 for a touring crew: bus can park \(confirmed\)/.test(w), w);
  ok(/0\.30 mi from Enterprise Center/.test(w), w);
  ok(/Against: no quiet floors \(confirmed\)/.test(w), w);
  ok(/Unverified: late checkout, day rooms/.test(w), w); // day rooms halved on a show day with no early arrival

});

console.log('\nTrip store + real hotels');
{
  const trip = ST.sampleTrip();
  t('sample trip: 5 stops, each matched stop gets its 3 real hotels', () => { eq(trip.days.length, 5); ok(trip.days.every((d) => d.hotels.length === 3 && d.hotels.every((h) => h.venue_id === d.venue_id && !h.is_sample))); });
  t('real hotels start with every road-intel fact "unknown"', () => ok(trip.days.every((d) => d.hotels.every((h) => SC.ROAD_FIELDS.every((k) => h.road_intel[k] === 'unknown') && h.road_intel.basis === 'unverified'))));
  t('real hotels score from distance only → Low confidence, never 0 for unknowns', () => {
    const d = trip.days[2];
    const r = SC.rankHotels(d.hotels, { trip, day: d, profile: 'touring' });
    ok(r.every((x) => x.result.confidenceLabel === 'Low' && x.result.score != null));
  });
  t('verifying a hotel once updates every stop that lists it', () => {
    const id = trip.days[1].hotels[0].id; // St. Louis — also on Dec 12
    const n = ST.updateHotelEverywhere(trip, id, { road_intel: { bus_parking: 'yes', basis: 'operator_knowledge' } });
    eq(n, 2);
    eq(trip.days[2].hotels.find((h) => h.id === id).road_intel.bus_parking, 'yes');
  });
  t('user edits survive a re-merge with the real dataset', () => {
    const d = trip.days[2];
    ST.mergeRealHotels(d);
    ok(d.hotels.some((h) => h.road_intel.bus_parking === 'yes'));
  });
  t('buildTrip: Denver custom base, Nashville city-only, hotels attach to sourced venues', () => {
    const r = parse('messy');
    const stops = r.stops.map((s) => ({ iso: s.date, city: s.city, region: s.region, type: s.type, travel: s.travel, venue_id: s.match.venue_id, match_status: s.match.status, candidates: s.match.candidates, custom_base: s.custom_base || null, times: s.times }));
    const nt = ST.buildTrip({ name: 'Messy', industry_profile: 'touring', has_bus_or_truck: true }, stops, trip);
    const den = nt.days.find((d) => d.city === 'Denver');
    eq([den.venue_id, den.custom_base.name, den.hotels.length, ST.baseOf(den).isCustom], [null, 'Mission Ballroom', 0, true]);
    eq(nt.days.find((d) => d.venue_id === 'ryman-auditorium').hotels.length, 3);
    eq(nt.name, 'Messy'); eq(nt.is_sample, false);
    ok(nt.people.length === 10, 'rooming carried over');
  });
  t('custom hotel added to every stop with the same base, and scores', () => {
    const d = trip.days[1];
    const h = ST.addCustomHotel(trip, d, { name: 'My Crew Hotel', walk_min: 8, road_intel: { bus_parking: 'yes' } });
    ok(trip.days[2].hotels.some((x) => x.id === h.id));
    const r = SC.scoreHotel(trip.days[2].hotels.find((x) => x.id === h.id), { trip, day: trip.days[2] });
    eq(r.score, 100);
  });
  t('trip JSON export → import round-trip', () => {
    const t2 = ST.importTripJson(ST.exportTripJson(trip));
    eq([t2.name, t2.days.length, t2.days[2].hotels.length], [trip.name, 5, trip.days[2].hotels.length]);
  });
  t('import rejects non-trip JSON', () => { let threw = false; try { ST.importTripJson('{"x":1}'); } catch (e) { threw = true; } ok(threw); });
}

console.log('\nExports');
{
  const trip = ST.sampleTrip();
  trip.days[1].selected_hotel_id = trip.days[1].hotels[0].id;
  trip.days[2].selected_hotel_id = trip.days[1].hotels[0].id;
  t('rooming CSV: BOM, SAMPLE label, folio header rows, all columns', () => {
    const csv = EX.roomingCsv(trip);
    ok(csv.startsWith('﻿'));
    ok(/SAMPLE DATA/.test(csv));
    ok(csv.includes('stop_date,city,hotel,room_line,hotel_room_number,guest_name,role,group,check_in,check_out,bed,requests,billing,party_number,bag_tags,bag_count'));
  });
  t('St. Louis Dec 11–12 merges into one 2-night stay (check-out Dec 13)', () => {
    const rows = P.parseCsv(EX.roomingCsv(trip));
    const hdr = rows.find((r) => r[0] === 'stop_date');
    const dana = rows.filter((r) => r[hdr.indexOf('guest_name')] === 'Dana Reyes');
    const stl = dana.find((r) => r[hdr.indexOf('city')] === 'St. Louis, MO');
    eq([stl[hdr.indexOf('hotel')], stl[hdr.indexOf('check_in')], stl[hdr.indexOf('check_out')]], [trip.days[1].hotels[0].name, '2026-12-11', '2026-12-13']);
    eq(dana.length, 3); // Nashville · St. Louis (2 nights) · Chicago Dec 13–14 (same base, 2 nights)
  });
  t('optional columns toggle off', () => { const csv = EX.roomingCsv(trip, { includeParty: false, includeBags: false }); ok(!/party_number|bag_tags/.test(csv.split('\r\n').find((l) => l.startsWith('stop_date')))); });
  t('quoting: commas and quotes escaped', () => eq(EX.cell('a,"b"'), '"a,""b"""'));
  t('hotel bag list: tag → guest → room line → room # → status', () => {
    const csv = EX.bagListCsv(trip, { dayId: trip.days[1].id });
    ok(csv.includes('bag_tag,guest_name,party_number,room_line,hotel_room_number,status'));
    ok(csv.includes('P07-3,Lena Ortiz,P07,R4,,listed_to_hotel'));
    ok(csv.includes('P01-1,Dana Reyes,P01,R1,,delivered_to_room'));
  });
  t('rooming template → import round-trip', () => { const r = EX.importRoomingCsv(EX.roomingTemplateCsv()); eq([r.people.length, r.rooms.length, r.rooms[1].occ.length], [3, 2, 2]); });
  t('hotel CSV import maps yes/no/blank → yes/no/unknown', () => {
    const rows = EX.importHotelsCsv('name,distance_miles,bus_parking,day_rooms,quiet_floors,rate_usd\nTest Inn,0.4,Y,no,,149');
    eq([rows[0].name, rows[0].road_intel.bus_parking, rows[0].road_intel.day_rooms, rows[0].road_intel.quiet_floors, rows[0].road_intel.rate_usd], ['Test Inn', 'yes', 'no', 'unknown', 149]);
  });
  t('one-sheet: hotel, venue rule with source, desk checklist, unverified list', () => {
    const m = EX.oneSheet(trip, 'dec12');
    const md = EX.oneSheetMarkdown(m);
    ok(md.includes(trip.days[1].hotels[0].name));
    ok(/14th Street/.test(md), 'Enterprise Center 14th St rule');
    ok(/Confirm with the desk/.test(md) && /Unverified — call & confirm/.test(md));
    ok(/SAMPLE/.test(md));
    ok(EX.oneSheetHtml(m).includes('class="onesheet"'));
  });
  t('whole-trip one-sheet = one page per stop', () => eq(EX.sheetsFor(trip, 'all').length, 5));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
