/* Nomadic AI — Stage 3 exports: Rooming & Bag-Tag CSV, Hotel Bag List CSV, rooming template,
   hotel CSV import, and the Tour / Production Manager One-Sheet (HTML for print, Markdown for copy).
   Pure functions over the trip object. Browser: window.NomadicExports. Node: module.exports. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.NomadicExports = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const S = () => root.NomadicStore;
  const SC = () => root.NomadicScoring;
  const P = () => root.NomadicParser;

  /* ---------- CSV ---------- */
  const BOM = '﻿';
  const cell = (c) => {
    const s = c == null ? '' : String(c);
    return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  /** rows → CSV text, CRLF, UTF-8 BOM so Excel opens accents cleanly. */
  const toCsv = (rows) => BOM + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slug = (s) => String(s || 'trip').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'trip';

  const ROOMING_COLS = ['stop_date', 'city', 'hotel', 'room_line', 'hotel_room_number', 'guest_name', 'role', 'group', 'check_in', 'check_out', 'bed', 'requests', 'billing'];

  function hotelLabel(h) { return h ? h.name + (h.is_sample ? ' (SAMPLE)' : '') : '(hotel not selected yet)'; }

  /** One row per guest per stay. opts: { dayId, includeParty=true, includeBags=true } */
  function roomingRows(trip, opts = {}) {
    const includeParty = opts.includeParty !== false, includeBags = opts.includeBags !== false;
    const st = S();
    let stays = st.stays(trip);
    if (opts.dayId) stays = stays.filter((s) => s.days.some((d) => d.id === opts.dayId));
    const tags = st.bagTags(trip);
    const header = [...ROOMING_COLS];
    if (includeParty) header.push('party_number');
    if (includeBags) header.push('bag_tags', 'bag_count');
    const F = trip.folio || {};
    const rows = [];
    if (trip.sample_flags && (trip.sample_flags.people || trip.sample_flags.rooming)) rows.push(['SAMPLE DATA: people and rooming below are fictional sample data (Nomadic AI prototype)']);
    rows.push(['Nomadic AI rooming list', trip.name]);
    rows.push(['Master account', F.master || '']);
    rows.push(['Master covers', (F.covers || []).join('; ')]);
    rows.push(['Incidentals', F.incidentals || '']);
    if (F.notes) rows.push(['Folio notes', F.notes]);
    rows.push(['Export only', 'Nothing booked. Hotel room numbers stay blank until the hotel assigns them.']);
    rows.push([]);
    rows.push(header);
    stays.forEach((s) => {
      const first = s.days[0];
      trip.rooms.forEach((r) => (r.occ || []).forEach((pid) => {
        const p = st.personById(trip, pid);
        if (!p) return;
        const myTags = tags.filter((t) => t.person.id === pid).map((t) => t.code);
        const row = [s.check_in, [first.city, first.region].filter(Boolean).join(', '), hotelLabel(s.hotel), r.label, r.hotel_room_number || '',
          p.name, p.role || '', p.group || '', s.check_in, s.check_out, r.bed || '', (r.req || []).join('; '), r.billing || ''];
        if (includeParty) row.push(p.party_number || '');
        if (includeBags) row.push(myTags.join('; '), myTags.length);
        rows.push(row);
      }));
    });
    // people not in any room still need to be listed
    const roomed = new Set(trip.rooms.flatMap((r) => r.occ || []));
    const unroomed = trip.people.filter((p) => !roomed.has(p.id));
    if (unroomed.length) {
      rows.push([]);
      rows.push(['Not yet assigned to a room']);
      unroomed.forEach((p) => rows.push(['', '', '', '', '', p.name, p.role || '', p.group || '']));
    }
    return rows;
  }
  const roomingCsv = (trip, opts) => toCsv(roomingRows(trip, opts));

  /** Hotel bag list: tag → guest → room line → hotel room number → status. */
  function bagListRows(trip, opts = {}) {
    const st = S();
    const day = opts.dayId ? st.getDay(trip, opts.dayId) : trip.days.find((d) => d.selected_hotel_id) || null;
    const hotel = day ? st.selectedHotel(day) : null;
    const delivered = new Set(trip.bag_delivered || []);
    const rows = [];
    if (trip.sample_flags && trip.sample_flags.people) rows.push(['SAMPLE DATA: people and bag tags below are fictional sample data']);
    rows.push(['Nomadic AI hotel bag list', trip.name]);
    rows.push(['Hotel', hotelLabel(hotel)]);
    rows.push([]);
    rows.push(['bag_tag', 'guest_name', 'party_number', 'room_line', 'hotel_room_number', 'status']);
    st.bagTags(trip).forEach((t) => rows.push([t.code, t.person.name, t.person.party_number || '', t.room.label, t.room.hotel_room_number || '', delivered.has(t.code) ? 'delivered_to_room' : 'listed_to_hotel']));
    return rows;
  }
  const bagListCsv = (trip, opts) => toCsv(bagListRows(trip, opts));

  /* ---------- rooming template + import ---------- */
  const TEMPLATE_COLS = ['room_line', 'guest_name', 'role', 'group', 'party_number', 'bags', 'bed', 'requests', 'billing'];
  function roomingTemplateCsv() {
    return toCsv([TEMPLATE_COLS,
      ['R1', 'Example Person', 'Tour manager', 'Crew', 'P01', '2', 'King', 'Quiet room; Near elevator', 'Master'],
      ['R2', 'Example Share A', 'FOH engineer', 'Crew', 'P02', '1', 'Two queens', 'Sleep 03:00-11:00; No housekeeping', 'Room + tax to master'],
      ['R2', 'Example Share B', 'Lighting director', 'Crew', 'P03', '1', 'Two queens', '', 'Room + tax to master']]);
  }
  /** Parse a rooming CSV (template columns, or our own export) → { people, rooms, skipped }. */
  function importRoomingCsv(text) {
    const rows = P().parseCsv(text);
    const hi = rows.findIndex((r) => r.some((c) => /^(guest_?name|guest|name)$/i.test(c.trim())));
    if (hi < 0) throw new Error('No header row with a guest_name column found.');
    const h = rows[hi].map((c) => c.trim().toLowerCase().replace(/\s+/g, '_'));
    const col = (...names) => names.map((n) => h.indexOf(n)).find((i) => i >= 0);
    const C = { room: col('room_line', 'room'), name: col('guest_name', 'guest', 'name'), role: col('role'), group: col('group', 'department'), party: col('party_number', 'party'), bags: col('bags', 'bag_count'), bed: col('bed'), req: col('requests', 'request'), billing: col('billing') };
    const people = [], rooms = []; let skipped = 0;
    const get = (r, i) => (i == null ? '' : String(r[i] || '').trim());
    rows.slice(hi + 1).forEach((r) => {
      const name = get(r, C.name);
      if (!name) { skipped++; return; }
      const n = people.length + 1;
      const party = get(r, C.party) || `P${String(n).padStart(2, '0')}`;
      if (people.some((p) => p.name === name && p.party_number === party)) return; // same guest on several stays
      const p = { id: 'p' + S().uid('').slice(1), party_number: party, name, role: get(r, C.role), group: get(r, C.group) || 'Crew', bags: Math.max(0, parseInt(get(r, C.bags), 10) || 0) };
      people.push(p);
      const label = get(r, C.room) || `R${rooms.length + 1}`;
      let room = rooms.find((x) => x.label === label);
      if (!room) { room = { label, occ: [], bed: get(r, C.bed), req: get(r, C.req).split(/;/).map((s) => s.trim()).filter(Boolean), billing: get(r, C.billing), hotel_room_number: '' }; rooms.push(room); }
      room.occ.push(p.id);
    });
    if (!people.length) throw new Error('No guests found under the header row.');
    return { people, rooms, skipped };
  }

  /* ---------- hotel CSV import ---------- */
  const HOTEL_COLS = ['name', 'address', 'phone', 'distance_miles', 'walk_min', 'drive_min', 'rate_usd', 'bus_parking', 'bus_parking_note', 'day_rooms', 'day_rooms_from', 'quiet_floors', 'early_checkin', 'late_checkout', 'late_checkout_time', 'late_food', 'laundry', 'shopping', 'basis', 'google_maps_url', 'notes'];
  const hotelTemplateCsv = () => toCsv([HOTEL_COLS, ['Example Hotel Downtown', '123 Main St, Denver, CO', '(555) 555-0100', '0.8', '', '6', '189', 'yes', 'Surface lot behind hotel, 45 ft max', 'yes', '09:00', 'unknown', 'unknown', 'yes', '13:00', 'yes', 'unknown', 'unknown', 'operator_knowledge', '', 'Example row: replace or delete']]);
  function triVal(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    if (['yes', 'y', 'true', '1', 'ok', 'confirmed'].includes(s)) return 'yes';
    if (['no', 'n', 'false', '0', 'none', 'miss'].includes(s)) return 'no';
    return 'unknown';
  }
  /** → array of field objects for NomadicStore.addCustomHotel */
  function importHotelsCsv(text) {
    const rows = P().parseCsv(text);
    if (rows.length < 2) throw new Error('Need a header row and at least one hotel.');
    const h = rows[0].map((c) => c.trim().toLowerCase().replace(/[\s-]+/g, '_'));
    const ix = (k, ...alt) => [k, ...alt].map((n) => h.indexOf(n)).find((i) => i >= 0);
    if (ix('name', 'hotel', 'hotel_name') == null) throw new Error('Hotel CSV needs a "name" column.');
    const get = (r, k, ...alt) => { const i = ix(k, ...alt); return i == null ? '' : String(r[i] || '').trim(); };
    return rows.slice(1).map((r) => {
      const name = get(r, 'name', 'hotel', 'hotel_name');
      if (!name) return null;
      const time = (x) => (P().normTime(x) || 'unknown');
      const basis = get(r, 'basis');
      return {
        name, address: get(r, 'address'), phone: get(r, 'phone'), distance_miles: get(r, 'distance_miles', 'distance', 'miles'),
        walk_min: get(r, 'walk_min', 'walk'), drive_min: get(r, 'drive_min', 'drive'), google_maps_url: get(r, 'google_maps_url', 'maps_url', 'url'),
        notes: get(r, 'notes'), source: 'Imported CSV',
        road_intel: {
          bus_parking: triVal(get(r, 'bus_parking')), bus_parking_note: get(r, 'bus_parking_note'), day_rooms: triVal(get(r, 'day_rooms')),
          day_rooms_from: time(get(r, 'day_rooms_from')), quiet_floors: triVal(get(r, 'quiet_floors')), early_checkin: triVal(get(r, 'early_checkin')),
          late_checkout: triVal(get(r, 'late_checkout')), late_checkout_time: time(get(r, 'late_checkout_time')), late_food: triVal(get(r, 'late_food')),
          laundry: triVal(get(r, 'laundry')), shopping: triVal(get(r, 'shopping')),
          rate_usd: get(r, 'rate_usd', 'rate') && isFinite(+get(r, 'rate_usd', 'rate')) ? +get(r, 'rate_usd', 'rate') : 'unknown',
          basis: ['operator_knowledge', 'source', 'crew_report'].includes(basis) ? basis : 'unverified',
        },
      };
    }).filter(Boolean);
  }

  /* ---------- One-Sheet ---------- */
  const STATE_TXT = { yes: 'Confirmed', no: 'Confirmed NO', unknown: 'Unverified' };
  function intelState(v) { return v === 'yes' ? 'yes' : v === 'no' ? 'no' : 'unknown'; }
  const tmin = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };

  /** Daytime-sleep "confirm with the desk" pack, generated from rooming requests + the stop. */
  function deskChecklist(trip, day, hotel) {
    const items = [];
    const reqs = trip.rooms.flatMap((r) => (r.req || []).map((q) => ({ q, r })));
    const has = (re) => reqs.filter(({ q }) => re.test(q));
    const sleepers = has(/sleep|day sleep/i), noHk = has(/no housekeeping/i), black = has(/blackout/i), quiet = has(/quiet|high floor/i);
    const rl = (arr) => [...new Set(arr.map(({ r }) => r.label))].join(', ');
    if (quiet.length || sleepers.length) items.push(`Quiet, high-floor rooms away from elevators / ice machines for ${rl([...quiet, ...sleepers])}.`);
    if (noHk.length) items.push(`No housekeeping / Do-Not-Disturb on ${rl(noHk)} (daytime sleepers).`);
    if (black.length || sleepers.length) items.push(`Blackout curtains for ${rl([...black, ...sleepers])}.`);
    const arr = tmin(day.times.arrival);
    if (day.type === 'off' || day.type === 'travel' || (arr != null && arr < 15 * 60)) items.push(`Day rooms / early check-in ready on arrival${day.times.arrival ? ' at ' + day.times.arrival : ''}.`);
    const lo = tmin(day.times.load_out);
    const late = has(/late checkout/i);
    if (late.length || (lo != null && (lo > 12 * 60 || lo < 5 * 60))) items.push(`Confirm late checkout the day before${hotel && hotel.road_intel.late_checkout_time && hotel.road_intel.late_checkout_time !== 'unknown' ? ' (until ' + hotel.road_intel.late_checkout_time + ')' : ''}${late.length ? ' for ' + rl(late) : ''}.`);
    if (trip.has_bus_or_truck) items.push('Bus / truck / trailer parking: where, overnight allowed, length limit, cost and who to call on arrival.');
    items.push('Rooming list received and matched to the folio rules (master vs incidentals).');
    items.push('Bag list handed to bell staff; room numbers sent back to the TM before arrival.');
    return items;
  }

  /** Build the one-sheet model for a stop. */
  function oneSheet(trip, dayId) {
    const st = S(), sc = SC();
    const day = st.getDay(trip, dayId);
    if (!day) return null;
    const base = st.baseOf(day);
    const hotel = st.selectedHotel(day);
    const T = sc.termsFor(trip.industry_profile);
    let result = null;
    if (hotel) {
      const ranked = sc.rankHotels(day.hotels, { profile: trip.industry_profile, day, trip, mustHaves: trip.must_haves, baseName: base.name });
      const me = ranked.find((x) => x.hotel.id === hotel.id);
      result = me ? { ...me.result, rank: me.rank, label: me.label } : null;
    }
    const idx = trip.days.indexOf(day);
    const next = trip.days[idx + 1] || null;
    const ri = hotel ? hotel.road_intel : {};
    const venueNotes = sc.venueRoadNotes(base.venue);
    const tags = st.bagTags(trip);
    return {
      trip, day, base, hotel, result, terms: T,
      sample: { people: !!(trip.sample_flags && trip.sample_flags.people), schedule: !!day.schedule_is_sample, trip: !!trip.is_sample },
      times: [
        ['Arrival', day.times.arrival], [T.load_in, day.times.load_in], [T.show, day.times.show], [T.load_out, day.times.load_out],
        ['Hotel checkout', day.times.checkout || (hotel && ri.late_checkout === 'yes' && ri.late_checkout_time !== 'unknown' ? `late checkout ${ri.late_checkout_time} (confirmed)` : '')],
        ['Next', next ? `${next.date} · ${next.city}${next.region ? ', ' + next.region : ''} (${st.TYPE_LABEL[next.type].toLowerCase()}, ${st.MODE_LABEL[next.travel].toLowerCase()})` : 'End of run'],
      ],
      stayFacts: hotel ? [
        ['Bus / truck parking', intelState(ri.bus_parking), ri.bus_parking_note || ''],
        ['Day rooms', intelState(ri.day_rooms), ri.day_rooms_from && ri.day_rooms_from !== 'unknown' ? 'from ' + ri.day_rooms_from : ''],
        ['Quiet floors', intelState(ri.quiet_floors), ''],
        ['Early check-in', intelState(ri.early_checkin), ''],
        ['Late checkout', intelState(ri.late_checkout), ri.late_checkout_time && ri.late_checkout_time !== 'unknown' ? 'until ' + ri.late_checkout_time : ''],
        ['Late food nearby', intelState(ri.late_food), ''],
      ] : [],
      venueNotes,
      folio: trip.folio,
      rooming: { rooms: trip.rooms.length, people: trip.rooms.reduce((a, r) => a + (r.occ || []).length, 0), shares: trip.rooms.filter((r) => (r.occ || []).length > 1).length, bags: tags.length, requests: [...new Set(trip.rooms.flatMap((r) => r.req || []))] },
      desk: deskChecklist(trip, day, hotel),
      unverified: hotel ? sc.unverifiedItems(hotel, { trip }) : [],
    };
  }

  function sheetsFor(trip, dayId) {
    if (dayId && dayId !== 'all') return [oneSheet(trip, dayId)].filter(Boolean);
    return trip.days.filter((d) => d.needs_hotel || d.type !== 'travel').map((d) => oneSheet(trip, d.id));
  }

  const stateChip = (s) => `<span class="os-state os-${s}">${STATE_TXT[s]}</span>`;
  function oneSheetHtml(m) {
    const { trip, day, base, hotel, result } = m;
    const st = S();
    const roomsList = trip.rooms.map((r) => `<tr><td>${esc(r.label)}</td><td>${(r.occ || []).map((id) => { const p = st.personById(trip, id); return p ? esc(p.name) + (p.party_number ? ` <small>${esc(p.party_number)}</small>` : '') : ''; }).join(', ')}</td><td>${esc(r.bed || '')}</td><td>${esc((r.req || []).join('; '))}</td><td>${esc(r.billing || '')}</td></tr>`).join('');
    return `<article class="onesheet">
      <header class="os-head">
        <div><div class="os-kicker">${esc(trip.name)} · ${esc(st.PROFILES[trip.industry_profile])} one-sheet</div>
        <h2 class="os-title">${esc(day.date)} · ${esc(day.city)}${day.region ? ', ' + esc(day.region) : ''}</h2>
        <div class="os-sub">${esc(st.TYPE_LABEL[day.type])} · ${esc(base.name)}${base.address ? ' · ' + esc(base.address) : ''}${base.isCustom ? ' · <em>Intel not in dataset yet</em>' : ''}</div></div>
        ${m.sample.trip || m.sample.people ? '<span class="os-sample">SAMPLE DATA</span>' : ''}
      </header>
      <section class="os-sec"><h3>Hotel</h3>${hotel ? `
        <p class="os-hotel"><b>${esc(hotel.name)}</b>${hotel.is_custom ? ' <small>(added by you)</small>' : ''}<br>${esc(hotel.address || 'Address not entered')}${hotel.phone ? ' · ' + esc(hotel.phone) : ''}<br>
        <small>Source: ${esc(hotel.source || '')}${hotel.rating ? ` · Google rating ${hotel.rating} (${(hotel.review_count || 0).toLocaleString('en-US')} reviews)` : ''}${typeof hotel.distance_miles === 'number' ? ` · ${hotel.distance_miles} mi straight-line to ${esc(base.name)}` : ''}${hotel.google_maps_url ? ` · <a href="${esc(hotel.google_maps_url)}">Google Maps</a>` : ''}</small></p>
        ${result ? `<p><b>Score ${result.score == null ? '—' : result.score}/100</b> · ${result.confidenceLabel} confidence (${Math.round(result.confidence * 100)}% of facts known)${result.label ? ' · ' + esc(result.label) : ''}</p><p class="os-why">${esc(result.why)}</p>` : ''}
        <p>Rate: ${typeof hotel.road_intel.rate_usd === 'number' ? '$' + hotel.road_intel.rate_usd + ' / night' : 'unverified'}${trip.folio.confirmation ? ' · Conf ' + esc(trip.folio.confirmation) : ''}${trip.folio.cutoff ? ' · Cutoff ' + esc(trip.folio.cutoff) : ''}</p>`
        : `<p><b>No hotel selected for this stop yet.</b> ${day.needs_hotel ? 'Pick one on the Stays screen.' : 'This stop is marked as not needing a hotel.'}</p>`}
      </section>
      <section class="os-sec"><h3>Times that matter</h3><table class="os-table">${m.times.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v ? esc(v) : '<span class="os-muted">—</span>'}</td></tr>`).join('')}</table>
        ${m.sample.schedule ? '<p class="os-muted">Schedule is SAMPLE data.</p>' : ''}</section>
      <section class="os-sec"><h3>Parking, access &amp; drop-off</h3>
        ${hotel ? `<p>Hotel bus / truck parking: ${stateChip(intelState(hotel.road_intel.bus_parking))}${hotel.road_intel.bus_parking_note ? ' ' + esc(hotel.road_intel.bus_parking_note) : ''}</p>` : ''}
        ${m.venueNotes.length ? `<ul>${m.venueNotes.map((n) => `<li>${n.kind === 'conflict' ? '<b>Sources disagree:</b> ' : n.kind === 'bus' ? '<b>Bus / oversized:</b> ' : '<b>Drop-off:</b> '}${n.quote ? '“' + esc(n.text) + '”' : esc(n.text)}${n.source ? ` <small>— ${esc(n.source.publisher)}, ${esc(n.source.url)}</small>` : ''}</li>`).join('')}</ul>`
          : `<p class="os-muted">${base.isCustom ? 'Intel not in dataset yet for this base.' : 'No sourced bus / drop-off rules on file for this venue (unknown, not "none").'}</p>`}
      </section>
      ${hotel ? `<section class="os-sec"><h3>Stay facts</h3><table class="os-table">${m.stayFacts.map(([k, s, note]) => `<tr><th>${esc(k)}</th><td>${stateChip(s)} ${esc(note)}</td></tr>`).join('')}</table></section>` : ''}
      <section class="os-sec"><h3>Folio rules</h3><p>Master account: <b>${esc(trip.folio.master || '—')}</b><br>Master covers: ${esc((trip.folio.covers || []).join(', ') || '—')}<br>Incidentals: ${esc(trip.folio.incidentals || '—')}${trip.folio.notes ? '<br>' + esc(trip.folio.notes) : ''}</p></section>
      <section class="os-sec"><h3>Rooming summary ${m.sample.people ? '<small>(SAMPLE people)</small>' : ''}</h3>
        <p>${m.rooming.rooms} rooms · ${m.rooming.people} people · ${m.rooming.shares} shares · ${m.rooming.bags} bags tagged</p>
        ${roomsList ? `<table class="os-table os-rooms"><tr><th>Line</th><th>Guests</th><th>Bed</th><th>Requests</th><th>Billing</th></tr>${roomsList}</table>` : ''}</section>
      <section class="os-sec"><h3>Confirm with the desk</h3><ul class="os-check">${m.desk.map((x) => `<li>☐ ${esc(x)}</li>`).join('')}</ul></section>
      ${m.unverified.length ? `<section class="os-sec"><h3>Unverified — call &amp; confirm</h3><ul class="os-check">${m.unverified.map((u) => `<li>☐ ${esc(u.question)}</li>`).join('')}</ul></section>` : ''}
      <footer class="os-foot">Prepared with Nomadic AI · export only, nothing booked · hotel facts marked Unverified have not been confirmed by anyone yet${m.sample.trip || m.sample.people ? ' · contains SAMPLE data' : ''}</footer>
    </article>`;
  }

  function oneSheetMarkdown(m) {
    const { trip, day, base, hotel, result } = m;
    const st = S();
    const L = [];
    L.push(`# ${trip.name} — ${day.date}, ${day.city}${day.region ? ', ' + day.region : ''}`);
    if (m.sample.trip || m.sample.people) L.push('', '> SAMPLE DATA: people / schedule in this sheet are fictional sample data.');
    L.push('', `**${st.TYPE_LABEL[day.type]}** · ${base.name}${base.address ? ' · ' + base.address : ''}${base.isCustom ? ' · _Intel not in dataset yet_' : ''}`);
    L.push('', '## Hotel');
    if (hotel) {
      L.push(`**${hotel.name}**`, `${hotel.address || 'Address not entered'}${hotel.phone ? ' · ' + hotel.phone : ''}`);
      L.push(`Source: ${hotel.source}${hotel.rating ? ` · Google rating ${hotel.rating} (${hotel.review_count} reviews)` : ''}${typeof hotel.distance_miles === 'number' ? ` · ${hotel.distance_miles} mi straight-line` : ''}`);
      if (hotel.google_maps_url) L.push(`Map: ${hotel.google_maps_url}`);
      if (result) L.push('', `Score ${result.score == null ? '—' : result.score}/100 · ${result.confidenceLabel} confidence (${Math.round(result.confidence * 100)}% known)${result.label ? ' · ' + result.label : ''}`, '', result.why);
      L.push('', `Rate: ${typeof hotel.road_intel.rate_usd === 'number' ? '$' + hotel.road_intel.rate_usd + '/night' : 'unverified'}`);
    } else L.push('No hotel selected for this stop yet.');
    L.push('', '## Times');
    m.times.forEach(([k, v]) => L.push(`- ${k}: ${v || '—'}`));
    L.push('', '## Parking, access & drop-off');
    if (hotel) L.push(`- Hotel bus/truck parking: ${STATE_TXT[intelState(hotel.road_intel.bus_parking)]}${hotel.road_intel.bus_parking_note ? ' — ' + hotel.road_intel.bus_parking_note : ''}`);
    if (m.venueNotes.length) m.venueNotes.forEach((n) => L.push(`- ${n.kind === 'conflict' ? 'Sources disagree' : n.kind === 'bus' ? 'Bus/oversized' : 'Drop-off'}: ${n.quote ? '"' + n.text + '"' : n.text}${n.source ? ` (${n.source.publisher}, ${n.source.url})` : ''}`));
    else L.push(`- ${base.isCustom ? 'Intel not in dataset yet for this base.' : 'No sourced bus/drop-off rules on file (unknown).'}`);
    if (hotel) { L.push('', '## Stay facts'); m.stayFacts.forEach(([k, s, note]) => L.push(`- ${k}: ${STATE_TXT[s]}${note ? ' ' + note : ''}`)); }
    L.push('', '## Folio rules', `- Master account: ${trip.folio.master || '—'}`, `- Master covers: ${(trip.folio.covers || []).join(', ') || '—'}`, `- Incidentals: ${trip.folio.incidentals || '—'}`);
    L.push('', `## Rooming summary${m.sample.people ? ' (SAMPLE)' : ''}`, `${m.rooming.rooms} rooms · ${m.rooming.people} people · ${m.rooming.shares} shares · ${m.rooming.bags} bags tagged`);
    trip.rooms.forEach((r) => L.push(`- ${r.label}: ${(r.occ || []).map((id) => (st.personById(trip, id) || {}).name).filter(Boolean).join(', ')} · ${r.bed || ''}${(r.req || []).length ? ' · ' + r.req.join('; ') : ''} · ${r.billing || ''}`));
    L.push('', '## Confirm with the desk');
    m.desk.forEach((x) => L.push(`- [ ] ${x}`));
    if (m.unverified.length) { L.push('', '## Unverified — call & confirm'); m.unverified.forEach((u) => L.push(`- [ ] ${u.question}`)); }
    L.push('', '_Prepared with Nomadic AI · export only, nothing booked._');
    return L.join('\n');
  }

  return { toCsv, cell, slug, ROOMING_COLS, HOTEL_COLS, TEMPLATE_COLS, roomingRows, roomingCsv, bagListRows, bagListCsv, roomingTemplateCsv, importRoomingCsv, hotelTemplateCsv, importHotelsCsv, deskChecklist, oneSheet, sheetsFor, oneSheetHtml, oneSheetMarkdown };
});
