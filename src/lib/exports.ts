/* Nomadic AI — exports (port of prototype/js/exports.js) + Stage 4 v1 handoff generators.
   Export only: nothing is booked, ordered or requested on anyone's behalf. */
import { FOLIO_LABEL } from './mappers';
import { dateLabels } from './parser';
import { dayFromStop, rankHotels, termsFor, unverifiedItems, venueRoadNotes } from './scoring';
import type { BagItem, Hotel, PartyMember, Tour, TourStop, Venue } from './types';

/* ---------- CSV ---------- */
const BOM = '﻿';
export const cell = (c: unknown): string => {
  const s = c == null ? '' : String(c);
  // also neutralize spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) || /^\s|\s$/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
/** rows → CSV text, CRLF, UTF-8 BOM so Excel opens accents cleanly. */
export const toCsv = (rows: unknown[][]): string => BOM + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
export const slug = (s: string) => String(s || 'trip').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'trip';

const TYPE_LABEL: Record<string, string> = { show: 'Show day', off: 'Day off', travel: 'Travel day', work: 'Work day', event: 'Event day' };
const MODE_LABEL: Record<string, string> = { bus: 'Bus', fly: 'Fly', drive: 'Drive', none: 'No travel' };
const STATE_TXT: Record<string, string> = { yes: 'Confirmed', no: 'Confirmed NO', unknown: 'Unverified' };
const intelState = (v: unknown) => (v === 'yes' ? 'yes' : v === 'no' ? 'no' : 'unknown');
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const place = (s: Pick<TourStop, 'city' | 'region'>) => [s.city, s.region].filter(Boolean).join(', ');
const tmin = (t?: string | null) => { if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };

/* ---------- stays ---------- */
export interface Stay { stops: TourStop[]; hotel_id: string | null; check_in: string; check_out: string; city: string }
/** Consecutive stops at the same hotel (or the same city with no hotel yet) become one stay. */
export function buildStays(stops: TourStop[]): Stay[] {
  const out: Stay[] = [];
  const sorted = [...stops].sort((a, b) => a.sort_order - b.sort_order || a.date_iso.localeCompare(b.date_iso));
  for (const s of sorted) {
    const last = out[out.length - 1];
    const lastStop = last?.stops[last.stops.length - 1];
    const sameHotel = last && (s.selected_hotel_id ? last.hotel_id === s.selected_hotel_id : !last.hotel_id && lastStop?.city === s.city);
    const contiguous = last && s.date_iso <= last.check_out;
    const end = addDays(s.end_date_iso || s.date_iso, 1);
    if (last && sameHotel && contiguous) {
      last.stops.push(s);
      if (end > last.check_out) last.check_out = end;
    } else {
      out.push({ stops: [s], hotel_id: s.selected_hotel_id, check_in: s.date_iso, check_out: end, city: place(s) });
    }
  }
  return out;
}

/* ---------- daytime sleep pack ---------- */
function sleepRequests(tour: Tour, m: PartyMember): string[] {
  const ds = tour.daytime_sleep || {};
  const req: string[] = [];
  const window = m.sleep_window || (ds.enabled ? ds.window : null);
  if (window) req.push(`Daytime sleeper ${window}`);
  if (window || ds.enabled) {
    if (ds.no_housekeeping !== false) req.push('No housekeeping / DND');
    if (ds.blackout !== false) req.push('Blackout curtains');
    if (ds.quiet_high_floor !== false) req.push('Quiet high floor away from elevators / ice');
  }
  return req;
}

const ROOMING_HEADER = ['stop_date', 'city', 'hotel', 'party_number', 'guest_name', 'role', 'room_type', 'share_with', 'check_in', 'check_out',
  'hotel_room_number', 'folio', 'billing', 'sleep_window', 'requests', 'bag_tags', 'bag_count'];

/** One row per guest per stay, with folio rules and the daytime-sleep pack. */
export function generateRoomingCsv(tour: Tour, stops: TourStop[], members: PartyMember[], hotelsMap: Record<string, Hotel> = {}, bags: BagItem[] = []): string {
  const rows: unknown[][] = [];
  const ds = tour.daytime_sleep || {};
  rows.push(['Nomadic AI rooming list', tour.name]);
  if (tour.artist_or_group) rows.push(['Artist / group', tour.artist_or_group]);
  rows.push(['Default folio rule', FOLIO_LABEL[tour.folio_rule]]);
  if (ds.enabled) rows.push(['Daytime sleep pack', [ds.window ? `Sleep ${ds.window}` : 'Daytime sleepers', ds.no_housekeeping !== false ? 'no housekeeping / DND' : '', ds.blackout !== false ? 'blackout curtains' : '', ds.quiet_high_floor !== false ? 'quiet high floor' : '', ds.notes || ''].filter(Boolean).join('; ')]);
  rows.push(['Export only', 'Nothing booked. Hotel room numbers stay blank until the hotel assigns them.']);
  rows.push([]);
  rows.push(ROOMING_HEADER);
  const stays = buildStays(stops.filter((s) => s.day_type !== 'travel' || s.selected_hotel_id));
  const sortedMembers = [...members].sort((a, b) => a.party_number.localeCompare(b.party_number));
  for (const st of stays) {
    const hotel = st.hotel_id ? hotelsMap[st.hotel_id] : undefined;
    for (const m of sortedMembers) {
      const myTags = bags.filter((b) => b.member_id === m.id || (!b.member_id && b.party_number === m.party_number)).map((b) => b.tag_code);
      const ci = m.check_in_date && m.check_in_date >= st.check_in && m.check_in_date < st.check_out ? m.check_in_date : st.check_in;
      const co = m.check_out_date && m.check_out_date > ci && m.check_out_date <= st.check_out ? m.check_out_date : st.check_out;
      const req = [...sleepRequests(tour, m), m.special_requests || ''].filter(Boolean);
      rows.push([st.check_in, st.city, hotel ? hotel.name : '(hotel not selected yet)', m.party_number, m.name, m.role || '', m.room_type,
        m.share_with || '', ci, co, m.room_number || '', m.folio_type, FOLIO_LABEL[m.folio_type], m.sleep_window || (ds.enabled ? ds.window || '' : ''),
        req.join('; '), myTags.join('; '), myTags.length]);
    }
  }
  if (!members.length) { rows.push([]); rows.push(['No party members added yet']); }
  return toCsv(rows);
}

/** Hotel bag list: Tag → Party # → Guest → Room # → Status. */
export function generateBagListCsv(tour: Tour, bags: BagItem[], members: PartyMember[], hotel?: Hotel | null): string {
  const byId = new Map(members.map((m) => [m.id, m]));
  const byParty = new Map(members.map((m) => [m.party_number, m]));
  const rows: unknown[][] = [];
  rows.push(['Nomadic AI hotel bag list', tour.name]);
  if (hotel) rows.push(['Hotel', hotel.name]);
  rows.push([]);
  rows.push(['tag', 'party_number', 'guest_name', 'room_number', 'status', 'label', 'notes']);
  [...bags].sort((a, b) => a.tag_code.localeCompare(b.tag_code)).forEach((b) => {
    const m = (b.member_id && byId.get(b.member_id)) || byParty.get(b.party_number);
    rows.push([b.tag_code, b.party_number, m?.name || '', b.room_number || m?.room_number || '', b.status, b.label || '', b.notes || '']);
  });
  rows.push([]);
  rows.push(['Total bags', bags.length, 'Delivered', bags.filter((b) => b.status === 'delivered').length, 'Missing', bags.filter((b) => b.status === 'missing').length]);
  return toCsv(rows);
}

/* ---------- desk checklist (daytime-sleep "confirm with the desk" pack) ---------- */
export function deskChecklist(tour: Tour, stop: TourStop, members: PartyMember[], hotel?: Hotel | null): string[] {
  const items: string[] = [];
  const reqOf = (m: PartyMember) => [m.special_requests || '', ...sleepRequests(tour, m)].join('; ');
  const who = (re: RegExp) => members.filter((m) => re.test(reqOf(m))).map((m) => m.party_number);
  const sleepers = members.filter((m) => m.sleep_window || tour.daytime_sleep?.enabled).map((m) => m.party_number);
  const quiet = [...new Set([...who(/quiet|high floor/i), ...sleepers])];
  const noHk = who(/no housekeeping/i), black = [...new Set([...who(/blackout/i), ...sleepers])];
  if (quiet.length) items.push(`Quiet, high-floor rooms away from elevators / ice machines for ${quiet.join(', ')}.`);
  if (noHk.length) items.push(`No housekeeping / Do-Not-Disturb on ${noHk.join(', ')} (daytime sleepers).`);
  if (black.length) items.push(`Blackout curtains for ${black.join(', ')}.`);
  if (stop.day_type === 'off' || stop.day_type === 'travel') items.push('Day rooms / early check-in ready on arrival.');
  const lo = tmin(stop.load_out_time);
  const late = who(/late checkout/i);
  if (late.length || (lo != null && (lo > 12 * 60 || lo < 5 * 60))) {
    const t = hotel && hotel.road_intel.late_checkout_time !== 'unknown' ? ` (until ${hotel.road_intel.late_checkout_time})` : '';
    items.push(`Confirm late checkout the day before${t}${late.length ? ' for ' + late.join(', ') : ''}.`);
  }
  if (stop.travel_mode === 'bus' || stop.travel_mode === 'drive') items.push('Bus / truck / trailer parking: where, overnight allowed, length limit, cost and who to call on arrival.');
  items.push('Rooming list received and matched to the folio rules (master vs incidentals).');
  items.push('Bag list handed to bell staff; room numbers sent back to the TM before arrival.');
  return items;
}

/* ---------- Markdown one-sheet ---------- */
export function generateTourMarkdown(tour: Tour, stops: TourStop[], hotelsMap: Record<string, Hotel>, members: PartyMember[], venues: Record<string, Venue> = {}): string {
  const T = termsFor(tour.profile);
  const L: string[] = [];
  L.push(`# ${tour.name}${tour.artist_or_group ? ` — ${tour.artist_or_group}` : ''}`);
  L.push('', `${stops.length} stops · ${members.length} people · Folio: ${FOLIO_LABEL[tour.folio_rule]}`);
  if (tour.daytime_sleep?.enabled) L.push(`Daytime sleep pack on${tour.daytime_sleep.window ? ` (${tour.daytime_sleep.window})` : ''}.`);
  L.push('', '## Routing', '', '| Date | City | Base | Day | Travel | Hotel |', '|---|---|---|---|---|---|');
  const sorted = [...stops].sort((a, b) => a.sort_order - b.sort_order || a.date_iso.localeCompare(b.date_iso));
  for (const s of sorted) {
    const h = s.selected_hotel_id ? hotelsMap[s.selected_hotel_id] : null;
    const date = dateLabels(s.date_iso).date + (s.end_date_iso ? ` – ${dateLabels(s.end_date_iso).short}` : '');
    L.push(`| ${date} | ${place(s)} | ${s.venue_name || '—'} | ${TYPE_LABEL[s.day_type]} | ${MODE_LABEL[s.travel_mode]} | ${h ? h.name : '—'} |`);
  }
  sorted.forEach((s, idx) => {
    const hotel = s.selected_hotel_id ? hotelsMap[s.selected_hotel_id] : null;
    const venue = s.venue_id ? venues[s.venue_id] : undefined;
    const baseName = s.venue_name || `${s.city} ${T.base}`;
    const next = sorted[idx + 1];
    L.push('', `## ${dateLabels(s.date_iso).date} · ${place(s)}`, '', `**${TYPE_LABEL[s.day_type]}** · ${baseName}${s.venue_address ? ' · ' + s.venue_address : ''}${!venue && s.venue_name ? ' · _Intel not in dataset yet_' : ''}`);
    L.push('', '### Times');
    L.push(`- ${T.load_in}: ${s.load_in_time || '—'}`, `- ${T.show}: ${s.show_time || '—'}`, `- ${T.load_out}: ${s.load_out_time || '—'}`);
    L.push(`- Next: ${next ? `${dateLabels(next.date_iso).date} · ${place(next)} (${TYPE_LABEL[next.day_type].toLowerCase()}, ${MODE_LABEL[next.travel_mode].toLowerCase()})` : 'End of run'}`);
    L.push('', '### Hotel');
    if (hotel) {
      const pool = [...new Set([hotel.id, ...s.shortlisted_hotel_ids])].map((id) => hotelsMap[id]).filter(Boolean);
      const ranked = rankHotels(pool, { profile: tour.profile, day: dayFromStop(s), baseName, trip: { has_bus_or_truck: s.travel_mode === 'bus' || s.travel_mode === 'drive' } });
      const me = ranked.find((r) => r.hotel.id === hotel.id);
      const ri = hotel.road_intel;
      L.push(`**${hotel.name}**`, `${hotel.address}${hotel.phone ? ' · ' + hotel.phone : ''}`);
      L.push(`Source: ${hotel.source || 'manual'}${hotel.rating ? ` · Google rating ${hotel.rating} (${hotel.review_count ?? 0} reviews)` : ''}${hotel.distance_miles != null ? ` · ${hotel.distance_miles} mi straight-line` : ''}${hotel.walk_min != null ? ` · ${hotel.walk_min} min walk` : ''}${hotel.drive_min != null ? ` · ${hotel.drive_min} min drive` : ''}`);
      if (hotel.google_maps_url) L.push(`Map: ${hotel.google_maps_url}`);
      if (me) L.push('', `Score ${me.result.score == null ? '—' : me.result.score}/100 · ${me.result.confidenceLabel} confidence (${me.result.confidence}% known)${me.label ? ' · ' + me.label : ''}`, '', me.result.why);
      L.push('', `Rate: ${typeof ri.rate_usd === 'number' ? '$' + ri.rate_usd + '/night' : 'unverified'}`);
      L.push('', '### Stay facts');
      L.push(`- Bus / truck parking: ${STATE_TXT[intelState(ri.bus_parking)]}${ri.bus_parking_note ? ' — ' + ri.bus_parking_note : ''}`);
      L.push(`- Day rooms: ${STATE_TXT[intelState(ri.day_rooms)]}${ri.day_rooms_from !== 'unknown' ? ' from ' + ri.day_rooms_from : ''}`);
      L.push(`- Quiet floors: ${STATE_TXT[intelState(ri.quiet_floors)]}`, `- Early check-in: ${STATE_TXT[intelState(ri.early_checkin)]}`);
      L.push(`- Late checkout: ${STATE_TXT[intelState(ri.late_checkout)]}${ri.late_checkout_time !== 'unknown' ? ' until ' + ri.late_checkout_time : ''}`);
      L.push(`- Late food nearby: ${STATE_TXT[intelState(ri.late_food)]}`);
      if (ri.load_in_notes) L.push(`- Load-in notes: ${ri.load_in_notes}`);
      const unv = unverifiedItems(hotel);
      if (unv.length) { L.push('', '### Unverified — call & confirm'); unv.forEach((u) => L.push(`- [ ] ${u.question}`)); }
    } else {
      L.push(s.shortlisted_hotel_ids.length ? `No hotel selected yet (${s.shortlisted_hotel_ids.length} shortlisted).` : 'No hotel selected for this stop yet.');
    }
    const notes = venueRoadNotes(venue);
    L.push('', '### Parking, access & drop-off');
    if (notes.length) notes.forEach((n) => L.push(`- ${n.kind === 'conflict' ? 'Sources disagree' : n.kind === 'bus' ? 'Bus/oversized' : 'Drop-off'}: ${n.quote ? '"' + n.text + '"' : n.text}${n.source ? ` (${n.source.publisher}, ${n.source.url})` : ''}`));
    else L.push(`- ${venue ? 'No sourced bus/drop-off rules on file (unknown).' : 'Intel not in dataset yet for this base.'}`);
    L.push('', '### Confirm with the desk');
    deskChecklist(tour, s, members, hotel).forEach((x) => L.push(`- [ ] ${x}`));
    if (s.notes) L.push('', `_Notes:_ ${s.notes}`);
  });
  if (members.length) {
    L.push('', '## Rooming', '', '| Party # | Name | Role | Room | Share | Folio | Sleep |', '|---|---|---|---|---|---|---|');
    [...members].sort((a, b) => a.party_number.localeCompare(b.party_number)).forEach((m) =>
      L.push(`| ${m.party_number} | ${m.name} | ${m.role || ''} | ${m.room_type}${m.room_number ? ' #' + m.room_number : ''} | ${m.share_with || ''} | ${FOLIO_LABEL[m.folio_type]} | ${m.sleep_window || ''} |`));
  }
  L.push('', '_Prepared with Nomadic AI · export only, nothing booked._');
  return L.join('\n');
}

/* ---------- group block email ---------- */
export function generateGroupBlockEmail(tour: Tour, stop: TourStop, hotel: Hotel | null, members: PartyMember[], opts: { to?: string; senderName?: string } = {}) {
  const ci = stop.date_iso;
  const co = addDays(stop.end_date_iso || stop.date_iso, 1);
  const nights = Math.max(1, Math.round((Date.parse(co) - Date.parse(ci)) / 86400000));
  // shares occupy one room: count a room per member unless they share with someone listed earlier
  const seen = new Set<string>();
  const roomTypes: Record<string, number> = {};
  for (const m of [...members].sort((a, b) => a.party_number.localeCompare(b.party_number))) {
    const partner = m.share_with?.trim().toLowerCase();
    if (partner && seen.has(partner)) continue;
    seen.add(m.name.trim().toLowerCase());
    seen.add(m.party_number.toLowerCase());
    roomTypes[m.room_type] = (roomTypes[m.room_type] || 0) + 1;
  }
  const totalRooms = Object.values(roomTypes).reduce((a, b) => a + b, 0) || members.length;
  const hotelName = hotel ? hotel.name : 'your property';
  const subject = `Group block request: ${tour.name} — ${totalRooms} rooms, ${dateLabels(ci).short}–${dateLabels(co).short} (${place(stop)})`;
  const ds = tour.daytime_sleep || {};
  const sleepers = members.filter((m) => m.sleep_window || ds.enabled);
  const lines: string[] = [];
  lines.push(`Hello ${hotel ? hotel.name + ' ' : ''}Group Sales team,`, '');
  lines.push(`We're traveling with ${tour.artist_or_group || tour.name} and would like to request a group block at ${hotelName}${stop.venue_name ? ` for our ${termsFor(tour.profile).show.toLowerCase()} at ${stop.venue_name}` : ''}.`, '');
  lines.push(`Check-in: ${dateLabels(ci).date} (${ci})`, `Check-out: ${dateLabels(co).date} (${co})`, `Nights: ${nights}`, `Rooms: ${totalRooms}`);
  Object.entries(roomTypes).forEach(([t, n]) => lines.push(`  - ${n} × ${t}`));
  lines.push('', `Billing: ${FOLIO_LABEL[tour.folio_rule]}. Please send the master folio authorization form.`);
  if (sleepers.length) {
    lines.push('', `Daytime sleepers (${sleepers.length}): we work overnight and sleep ${ds.window || 'during the day'}. Please block quiet, high-floor rooms away from elevators and ice machines, no housekeeping / DND, and blackout curtains.`);
  }
  if (stop.load_out_time) lines.push('', `Our ${termsFor(tour.profile).load_out.toLowerCase()} runs until about ${stop.load_out_time}; please let us know about late arrival and late checkout options.`);
  const questions = hotel ? unverifiedItems(hotel).map((u) => u.question) : [
    'Can our bus / truck / trailer park on site or nearby overnight? Length limit? Cost?',
    'Are day rooms available, and from what time?', 'Is late checkout available, and until what time?',
    'Group nightly rate + tax, and the cutoff date.',
  ];
  if (questions.length) { lines.push('', 'Could you also confirm:'); questions.forEach((q) => lines.push(`- ${q}`)); }
  lines.push('', 'A rooming list with party numbers will follow once the block is confirmed. Nothing is booked until we sign the group agreement.', '', 'Thank you,', opts.senderName || `${tour.name} — Tour Management`);
  const body = lines.join('\n');
  const mailtoUrl = `mailto:${encodeURIComponent(opts.to || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return { subject, body, mailtoUrl, rooms: totalRooms, nights };
}

/* ---------- ride + runner deep links (prefilled; the person books and pays in their own app) ---------- */
export function buildUberLink({ pickupAddress, dropoffAddress, dropoffNickname }: { pickupAddress?: string | null; dropoffAddress: string; dropoffNickname?: string | null }): string {
  const p = new URLSearchParams();
  p.set('action', 'setPickup');
  if (pickupAddress) p.set('pickup[formatted_address]', pickupAddress); else p.set('pickup', 'my_location');
  p.set('dropoff[formatted_address]', dropoffAddress);
  if (dropoffNickname) p.set('dropoff[nickname]', dropoffNickname);
  return `https://m.uber.com/ul/?${p.toString()}`;
}

export function buildLyftLink({ pickupAddress, dropoffAddress }: { pickupAddress?: string | null; dropoffAddress: string }): string {
  const p = new URLSearchParams();
  p.set('id', 'lyft');
  if (pickupAddress) p.set('pickup[address]', pickupAddress);
  p.set('destination[address]', dropoffAddress);
  return `https://ride.lyft.com/ridetype?${p.toString()}`;
}

export function buildRunnerLinks({ deliveryAddress, items }: { deliveryAddress: string; items: string[] }) {
  const clean = items.map((i) => i.trim()).filter(Boolean).slice(0, 40);
  const q = clean.join(', ');
  return {
    instacartUrl: `https://www.instacart.com/store/s?k=${encodeURIComponent(q)}`,
    walmartUrl: `https://www.walmart.com/search?q=${encodeURIComponent(q)}`,
    uberDirectUrl: `https://www.ubereats.com/search?q=${encodeURIComponent(clean[0] || q)}`,
    frontDeskNote: [
      'Hello front desk,',
      `A delivery is coming for our group. Please hold it at the desk or send it up: ${deliveryAddress}.`,
      clean.length ? `Items: ${clean.join('; ')}.` : '',
      'Thank you!',
    ].filter(Boolean).join('\n'),
  };
}
