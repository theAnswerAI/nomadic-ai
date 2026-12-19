/* Nomadic AI — Stage 3 shared trip state.
   One trip object in localStorage (key nomadic.trip.v1). If nothing is saved, the Stage 2 sample run
   is upgraded into a trip and each matched venue stop gets its real hotels from window.NOMADIC_HOTELS.
   Real hotel road-intel starts "unknown"; user edits are preserved on every merge. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.NomadicStore = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const KEY = 'nomadic.trip.v1';
  const VERSION = 1;
  const PROFILES = { touring: 'Touring Crew', film_production: 'Film/Production', convention: 'Convention/Exec', creator_tour: 'Creator Tour' };
  const TYPE_LABEL = { show: 'Show day', off: 'Day off', travel: 'Travel day', work: 'Work day', event: 'Event day' };
  const MODE_LABEL = { bus: 'Bus', fly: 'Fly', drive: 'Drive', none: 'No travel' };
  const KIND_LABEL = { venue: 'Venue', set: 'Set / base camp', convention_center: 'Convention center', office: 'Office', other: 'Base' };
  const CITY_CODES = { 'New York': 'NYC', Brooklyn: 'BKN', Washington: 'DC', Chicago: 'CHI', 'St. Louis': 'STL', Nashville: 'NSH', Austin: 'ATX', 'Los Angeles': 'LA', Inglewood: 'ING', Seattle: 'SEA', Morrison: 'RRX', Denver: 'DEN', 'Kansas City': 'KC', Atlanta: 'ATL', 'Las Vegas': 'LV', 'San Francisco': 'SF' };

  const venues = () => root.NOMADIC_VENUES || [];
  const realHotels = () => root.NOMADIC_HOTELS || [];
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const uid = (p) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const venueById = (id) => venues().find((v) => v.id === id) || null;

  /* ---------- dates ---------- */
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function labels(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return { date: 'Date TBC', short: 'TBC' };
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const short = `${MN[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
    return { date: `${WD[dt.getUTCDay()]} ${short}`, short };
  }
  function addDays(iso, n) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return dt.toISOString().slice(0, 10);
  }

  /* ---------- hotels ---------- */
  const BLANK_INTEL = {
    bus_parking: 'unknown', bus_parking_note: '', day_rooms: 'unknown', day_rooms_from: 'unknown', quiet_floors: 'unknown',
    early_checkin: 'unknown', late_checkout: 'unknown', late_checkout_time: 'unknown', late_food: 'unknown', laundry: 'unknown',
    shopping: 'unknown', rate_usd: 'unknown', basis: 'unverified',
  };
  function hotelOption(real) {
    const h = clone(real);
    h.road_intel = { ...BLANK_INTEL, ...(h.road_intel || {}) };
    h.is_custom = false;
    h.user_edited = false;
    h.notes = h.notes || '';
    return h;
  }
  function customHotel(fields, day) {
    return {
      id: uid('custom'), venue_id: day && day.venue_id ? day.venue_id : null, base_key: baseKey(day),
      name: fields.name || 'Custom hotel', address: fields.address || '', phone: fields.phone || '',
      rating: null, review_count: null, google_maps_url: fields.google_maps_url || (fields.name ? mapsUrl(`${fields.name} ${fields.address || ''} ${day ? day.city : ''}`) : ''),
      distance_miles: numOrUnknown(fields.distance_miles), distance_basis: fields.distance_miles ? 'user_entered' : 'unknown',
      walk_min: numOrUnknown(fields.walk_min), drive_min: numOrUnknown(fields.drive_min),
      source: fields.source || 'Added by you', last_verified: new Date().toISOString().slice(0, 10),
      is_sample: false, is_custom: true, user_edited: true, notes: fields.notes || '',
      road_intel: { ...BLANK_INTEL, ...(fields.road_intel || {}) },
    };
  }
  const mapsUrl = (q) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q.trim());
  function numOrUnknown(x) { if (x === '' || x == null || x === 'unknown') return 'unknown'; const n = +x; return isFinite(n) ? n : 'unknown'; }

  /** Merge the real hotels for the stop's venue, keeping any user edits & custom hotels. */
  function mergeRealHotels(day) {
    day.hotels = Array.isArray(day.hotels) ? day.hotels : [];
    const reals = day.venue_id ? realHotels().filter((h) => h.venue_id === day.venue_id) : [];
    const keep = day.hotels.filter((h) => h.is_custom || h.user_edited || h.id === day.selected_hotel_id || (day.venue_id && h.venue_id === day.venue_id) || h.is_sample);
    const byId = Object.fromEntries(keep.map((h) => [h.id, h]));
    const STATIC = ['name', 'address', 'phone', 'rating', 'review_count', 'google_maps_url', 'distance_miles', 'distance_basis', 'source', 'last_verified', 'venue_id'];
    reals.forEach((r) => {
      const ex = byId[r.id];
      if (!ex) { keep.push(hotelOption(r)); return; }
      STATIC.forEach((k) => { ex[k] = r[k]; });
      ex.road_intel = { ...BLANK_INTEL, ...(ex.user_edited ? ex.road_intel : { ...(r.road_intel || {}), ...(ex.road_intel || {}) }) };
      if (!ex.user_edited) { ex.walk_min = r.walk_min; ex.drive_min = r.drive_min; }
    });
    // drop real hotels from a different venue unless the user touched or picked them
    day.hotels = keep.filter((h) => h.is_custom || h.user_edited || h.id === day.selected_hotel_id || !h.venue_id || h.venue_id === day.venue_id);
    if (day.selected_hotel_id && !day.hotels.some((h) => h.id === day.selected_hotel_id)) day.selected_hotel_id = null;
    return day;
  }

  /* ---------- days / base ---------- */
  function baseKey(day) {
    if (!day) return '';
    if (day.venue_id) return 'venue:' + day.venue_id;
    return 'city:' + norm(day.city) + '|' + norm(day.region);
  }
  function baseOf(day) {
    const v = day && day.venue_id ? venueById(day.venue_id) : null;
    if (v) return { name: v.official_name, address: `${v.address.line1}, ${v.address.city}, ${v.address.region} ${v.address.postal_code || ''}`.trim(), city: v.address.city, region: v.address.region, kind: 'venue', venue: v, isCustom: false };
    const cb = (day && day.custom_base) || {};
    return { name: cb.name || (day && day.city ? `${day.city} (city only)` : 'No base set'), address: cb.address || [day && day.city, day && day.region].filter(Boolean).join(', '), city: (day && day.city) || '', region: (day && day.region) || '', kind: cb.kind || 'other', venue: null, isCustom: true, cityOnly: !cb.name };
  }
  const cityCode = (day) => CITY_CODES[day.city] || (day.city ? day.city.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() : '???');

  function scheduleFromTimes(times, type, profile) {
    const T = (root.NomadicScoring && root.NomadicScoring.termsFor(profile)) || { load_in: 'Load-in', show: 'Show', load_out: 'Load-out' };
    const items = [];
    if (times.arrival) items.push({ t: times.arrival, label: type === 'travel' ? 'Arrive' : 'Arrive / check in', kind: 'checkin', link: 'search' });
    if (times.load_in) items.push({ t: times.load_in, label: T.load_in, kind: 'load_in', key: true, link: 'venue' });
    if (times.checkout) items.push({ t: times.checkout, label: 'Checkout', kind: 'checkout', link: 'rooming' });
    if (times.show) items.push({ t: times.show, label: T.show, kind: 'show', key: true });
    if (times.load_out) items.push({ t: times.load_out, label: T.load_out, kind: 'load_out' });
    if (times.bus_call) items.push({ t: times.bus_call, label: 'Bus call', kind: 'bus_call', link: 'rides' });
    const ord = (t) => { const [h, m] = t.split(':').map(Number); return (h < 5 ? h + 24 : h) * 60 + m; };
    return items.sort((a, b) => ord(a.t) - ord(b.t));
  }
  function timesFromSchedule(schedule) {
    const t = {};
    (schedule || []).forEach((b) => {
      if (!t.arrival && (b.kind === 'checkin' || /arriv/i.test(b.label))) t.arrival = b.t;
      if (!t.load_in && (b.kind === 'load_in' || b.kind === 'call_time')) t.load_in = b.t;
      if (!t.show && b.kind === 'show') t.show = b.t;
      if (!t.load_out && (b.kind === 'load_out' || b.kind === 'wrap')) t.load_out = b.t;
      if (!t.checkout && b.kind === 'checkout') t.checkout = b.t;
    });
    return t;
  }
  function blankTimes(t) { return { arrival: '', load_in: '', show: '', load_out: '', checkout: '', ...(t || {}) }; }

  /* ---------- sample trip (Stage 2 run, upgraded) ---------- */
  function sampleTrip() {
    const S = root.SAMPLE;
    const ISO = { dec10: '2026-12-10', dec11: '2026-12-11', dec12: '2026-12-12', dec13: '2026-12-13', dec14: '2026-12-14' };
    const days = (S ? S.days : []).map((d) => mergeRealHotels({
      id: d.id, iso: ISO[d.id] || '', date: d.date, short: d.short, city: d.city, region: d.region, type: d.type,
      travel: String(d.travel || 'bus').toLowerCase(), venue_id: d.venue_id, match_status: 'matched', candidates: [d.venue_id],
      custom_base: null, needs_hotel: true, times: blankTimes(timesFromSchedule(d.schedule)), selected_hotel_id: null,
      hotels: [], schedule: clone(d.schedule || []), free: d.free ? clone(d.free) : null, schedule_is_sample: true, notes: '',
    }));
    const st = S ? S.stay : { folio: {}, rooms: [] };
    return normalize({
      version: VERSION, id: 'sample-midwest-run', name: S ? S.tour.name : 'Sample trip', is_sample: true,
      industry_profile: 'touring', has_bus_or_truck: true, rate_cap_usd: null,
      party_size: S ? S.people.length : 0, room_count: st.rooms.length, must_haves: ['bus_parking'],
      active_day_id: 'dec12', days,
      people: clone(S ? S.people : []),
      folio: { master: st.folio.master || '', covers: clone(st.folio.covers || []), incidentals: st.folio.incidentals || '', notes: '', confirmation: '', cutoff: '' },
      rooms: (st.rooms || []).map((r) => ({ ...clone(r), hotel_room_number: '' })),
      bag_delivered: ['P01-1', 'P01-2', 'P08-1'],
      sample_flags: { people: true, rooming: true, schedule: true },
      imported_from: 'sample', created_at: new Date().toISOString(),
    });
  }

  /* ---------- normalize / load / save ---------- */
  function normalize(t) {
    t = t || {};
    t.version = VERSION;
    t.name = t.name || 'Untitled trip';
    if (!PROFILES[t.industry_profile]) t.industry_profile = t.industry_profile === 'executive' ? 'convention' : 'touring';
    t.has_bus_or_truck = t.has_bus_or_truck !== false;
    t.rate_cap_usd = t.rate_cap_usd === '' || t.rate_cap_usd == null || !isFinite(+t.rate_cap_usd) || +t.rate_cap_usd <= 0 ? null : +t.rate_cap_usd;
    t.days = Array.isArray(t.days) ? t.days : [];
    t.people = Array.isArray(t.people) ? t.people : [];
    t.rooms = Array.isArray(t.rooms) ? t.rooms : [];
    t.bag_delivered = Array.isArray(t.bag_delivered) ? t.bag_delivered : [];
    t.folio = { master: '', covers: [], incidentals: '', notes: '', confirmation: '', cutoff: '', ...(t.folio || {}) };
    if (!Array.isArray(t.folio.covers)) t.folio.covers = String(t.folio.covers || '').split(/[;,]/).map((s) => s.trim()).filter(Boolean);
    t.must_haves = Array.isArray(t.must_haves) ? t.must_haves : [];
    t.sample_flags = { people: false, rooming: false, schedule: false, ...(t.sample_flags || {}) };
    t.party_size = +t.party_size || t.people.length || 0;
    t.room_count = +t.room_count || t.rooms.length || 0;
    t.days.forEach((d, i) => {
      d.id = d.id || `d${i + 1}`;
      if (d.iso) Object.assign(d, labels(d.iso));
      d.date = d.date || 'Date TBC'; d.short = d.short || 'TBC';
      d.type = TYPE_LABEL[d.type] ? d.type : 'show';
      d.travel = MODE_LABEL[d.travel] ? d.travel : 'none';
      d.times = blankTimes(d.times);
      d.schedule = Array.isArray(d.schedule) ? d.schedule : [];
      d.needs_hotel = d.needs_hotel !== false;
      if (d.venue_id && !venueById(d.venue_id)) d.venue_id = null;
      mergeRealHotels(d);
    });
    if (!t.days.some((d) => d.id === t.active_day_id)) t.active_day_id = t.days[0] ? t.days[0].id : null;
    return t;
  }

  const ls = () => { try { return root.localStorage || null; } catch (e) { return null; } };
  let cache = null;
  function load() {
    if (cache) return cache;
    let t = null;
    const s = ls();
    if (s) { try { const raw = s.getItem(KEY); if (raw) t = JSON.parse(raw); } catch (e) { t = null; } }
    cache = t && Array.isArray(t.days) ? normalize(t) : sampleTrip();
    return cache;
  }
  function save(trip) {
    trip.updated_at = new Date().toISOString();
    cache = trip;
    const s = ls();
    if (s) { try { s.setItem(KEY, JSON.stringify(trip)); } catch (e) { /* quota / private mode */ } }
    return trip;
  }
  function resetToSample() { cache = null; const s = ls(); if (s) try { s.removeItem(KEY); } catch (e) { /* ignore */ } cache = sampleTrip(); return save(cache); }
  function exportTripJson(trip) { return JSON.stringify({ app: 'nomadic-ai', kind: 'trip', version: VERSION, exported_at: new Date().toISOString(), trip: trip || load() }, null, 2); }
  function importTripJson(text) {
    let obj;
    try { obj = JSON.parse(String(text).replace(/^﻿/, '')); } catch (e) { throw new Error('That file is not valid JSON.'); }
    const t = obj && obj.trip ? obj.trip : obj;
    if (!t || !Array.isArray(t.days)) throw new Error('No trip found in that file (expected a "days" list).');
    return save(normalize(t));
  }

  /* ---------- build a trip from parsed / edited stops ---------- */
  function buildTrip(settings, stops, oldTrip) {
    const old = oldTrip || load();
    const profile = settings.industry_profile || old.industry_profile || 'touring';
    const used = new Set();
    const days = stops.map((s, i) => {
      let id = s.iso ? 'd' + s.iso.replace(/-/g, '') : `d-x${i + 1}`;
      while (used.has(id)) id += 'b';
      used.add(id);
      const times = blankTimes(s.times);
      const prev = old.days.find((d) => (s.from_day_id && d.id === s.from_day_id) || (d.iso && d.iso === s.iso && norm(d.city) === norm(s.city)));
      const venue_id = s.venue_id || null;
      const day = {
        id, iso: s.iso || '', city: s.city || '', region: s.region || '', type: s.type || 'show', travel: s.travel || 'none',
        venue_id, match_status: s.match_status || (venue_id ? 'matched' : 'custom'), candidates: s.candidates || [],
        custom_base: venue_id ? null : (s.custom_base && s.custom_base.name ? { ...s.custom_base, city: s.city || '', region: s.region || '' } : null),
        needs_hotel: s.needs_hotel !== false, times, selected_hotel_id: null, hotels: [], schedule: [], notes: s.notes || '', free: null,
        raw: s.raw || '',
      };
      if (prev && baseKey(prev) === baseKey(day)) {
        day.hotels = prev.hotels || [];
        day.selected_hotel_id = prev.selected_hotel_id || null;
        const sameTimes = ['arrival', 'load_in', 'show', 'load_out', 'checkout'].every((k) => (prev.times[k] || '') === (times[k] || ''));
        if (sameTimes && prev.schedule && prev.schedule.length) { day.schedule = prev.schedule; day.free = prev.free || null; day.schedule_is_sample = prev.schedule_is_sample; }
      }
      if (!day.schedule.length) day.schedule = scheduleFromTimes(times, day.type, profile);
      // custom hotels added for the same base on another day carry over
      if (!day.venue_id) old.days.forEach((d) => (d.hotels || []).forEach((h) => { if (h.is_custom && h.base_key === baseKey(day) && !day.hotels.some((x) => x.id === h.id)) day.hotels.push(clone(h)); }));
      return mergeRealHotels(day);
    });
    const trip = normalize({
      ...old,
      id: old.is_sample ? uid('trip') : old.id || uid('trip'),
      name: settings.name || old.name,
      is_sample: false,
      industry_profile: profile,
      has_bus_or_truck: settings.has_bus_or_truck !== false,
      rate_cap_usd: settings.rate_cap_usd,
      party_size: settings.party_size || old.party_size,
      room_count: settings.room_count || old.room_count,
      must_haves: settings.has_bus_or_truck === false ? (old.must_haves || []).filter((k) => k !== 'bus_parking') : old.must_haves,
      days,
      active_day_id: (days.find((d) => d.needs_hotel) || days[0] || {}).id,
      sample_flags: { ...(old.sample_flags || {}), schedule: days.some((d) => d.schedule_is_sample) },
      imported_from: 'paste',
    });
    return trip;
  }

  /* ---------- helpers used by screens ---------- */
  const getDay = (trip, id) => trip.days.find((d) => d.id === id) || trip.days.find((d) => d.id === trip.active_day_id) || trip.days[0] || null;
  const selectedHotel = (day) => (day && day.selected_hotel_id ? (day.hotels || []).find((h) => h.id === day.selected_hotel_id) || null : null);
  const hotelById = (trip, id) => { for (const d of trip.days) { const h = (d.hotels || []).find((x) => x.id === id); if (h) return h; } return null; };

  /** Apply a patch to a hotel on every stop that lists it (verifying once fixes it for the whole run). */
  function updateHotelEverywhere(trip, hotelId, patch) {
    let n = 0;
    trip.days.forEach((d) => (d.hotels || []).forEach((h) => {
      if (h.id !== hotelId) return;
      const { road_intel, ...rest } = patch;
      Object.assign(h, rest);
      if (road_intel) h.road_intel = { ...BLANK_INTEL, ...h.road_intel, ...road_intel };
      h.user_edited = true;
      h.last_edited = new Date().toISOString().slice(0, 10);
      n++;
    }));
    return n;
  }
  /** Add a custom hotel to this stop and every other stop with the same base. */
  function addCustomHotel(trip, day, fields, allSameBase = true) {
    const h = customHotel(fields, day);
    trip.days.forEach((d) => { if (d === day || (allSameBase && baseKey(d) === baseKey(day))) d.hotels.push(clone(h)); });
    return h;
  }
  function removeHotel(trip, hotelId) {
    trip.days.forEach((d) => { d.hotels = (d.hotels || []).filter((h) => h.id !== hotelId); if (d.selected_hotel_id === hotelId) d.selected_hotel_id = null; });
  }

  /** Consecutive hotel nights grouped into stays (same chosen hotel or same base). */
  function stays(trip) {
    const out = [];
    trip.days.filter((d) => d.needs_hotel).forEach((d) => {
      const h = selectedHotel(d);
      const key = h ? 'h:' + h.id : 'b:' + baseKey(d);
      const last = out[out.length - 1];
      if (last && last.key === key && last.lastIso && d.iso && addDays(last.lastIso, 1) === d.iso) { last.days.push(d); last.lastIso = d.iso; return; }
      out.push({ key, hotel: h, days: [d], firstIso: d.iso, lastIso: d.iso });
    });
    out.forEach((s) => { s.check_in = s.firstIso || ''; s.check_out = s.lastIso ? addDays(s.lastIso, 1) : ''; s.nights = s.days.length; });
    return out;
  }

  const personById = (trip, id) => trip.people.find((p) => p.id === id) || null;
  function bagTags(trip) {
    const tags = [];
    trip.rooms.forEach((r) => (r.occ || []).forEach((pid) => {
      const p = personById(trip, pid);
      if (!p) return;
      const n = Math.max(0, +p.bags || 0);
      for (let i = 1; i <= n; i++) tags.push({ code: `${p.party_number || p.id.toUpperCase()}-${i}`, n: i, of: n, person: p, room: r });
    }));
    return tags;
  }

  return {
    KEY, PROFILES, TYPE_LABEL, MODE_LABEL, KIND_LABEL, BLANK_INTEL,
    load, save, resetToSample, exportTripJson, importTripJson, normalize, sampleTrip, buildTrip,
    mergeRealHotels, hotelOption, customHotel, updateHotelEverywhere, addCustomHotel, removeHotel,
    getDay, selectedHotel, hotelById, baseOf, baseKey, cityCode, venueById, scheduleFromTimes, labels, addDays, stays,
    personById, bagTags, uid, mapsUrl,
    _clearCache: () => { cache = null; },
  };
});
