/* Nomadic AI — data access layer over libSQL. */
import crypto from 'node:crypto';
import type { InValue } from '@libsql/client';
import { getDb, newId, nowIso } from './db';
import {
  BAG_STATUSES, DAY_TYPES, FOLIO_RULES, PROFILES, TRAVEL_MODES, isIsoDate, normalizeRoadIntel, oneOf, optStr, optTime,
  rowToBag, rowToHotel, rowToMember, rowToStop, rowToTour, rowToVenue,
} from './mappers';
import type { BagItem, DaytimeSleep, Hotel, PartyMember, RoadIntel, Tour, TourStop, Venue } from './types';

/* ---------- venues ---------- */
export async function listVenues(): Promise<Venue[]> {
  const db = await getDb();
  const rs = await db.execute('SELECT * FROM venues ORDER BY official_name');
  return rs.rows.map(rowToVenue);
}
export async function getVenue(id: string): Promise<Venue | null> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM venues WHERE id = ?', args: [id] });
  return rs.rows[0] ? rowToVenue(rs.rows[0]) : null;
}
export const venueAddress = (v: Venue) => [v.address.line1, v.address.city, v.address.region, v.address.postal_code].filter(Boolean).join(', ');

/* ---------- hotels ---------- */
export async function getHotel(id: string): Promise<Hotel | null> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM hotels WHERE id = ?', args: [id] });
  return rs.rows[0] ? rowToHotel(rs.rows[0]) : null;
}
export async function getHotelsByIds(ids: string[]): Promise<Hotel[]> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return [];
  const db = await getDb();
  const rs = await db.execute({ sql: `SELECT * FROM hotels WHERE id IN (${uniq.map(() => '?').join(',')})`, args: uniq });
  return rs.rows.map(rowToHotel);
}
export async function listHotels(filter: { venueId?: string | null; city?: string | null; q?: string | null; limit?: number } = {}): Promise<Hotel[]> {
  const db = await getDb();
  const where: string[] = [];
  const args: InValue[] = [];
  if (filter.venueId) { where.push('venue_id = ?'); args.push(filter.venueId); }
  if (filter.city) { where.push('LOWER(city) = LOWER(?)'); args.push(filter.city); }
  if (filter.q) { where.push('(LOWER(name) LIKE ? OR LOWER(address) LIKE ?)'); const like = `%${filter.q.toLowerCase()}%`; args.push(like, like); }
  const sql = `SELECT * FROM hotels ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY distance_miles IS NULL, distance_miles, name LIMIT ?`;
  args.push(Math.min(Math.max(filter.limit ?? 200, 1), 500));
  const rs = await db.execute({ sql, args });
  return rs.rows.map(rowToHotel);
}
export async function findHotelByPlaceOrName(placeId: string | null, name: string, city: string | null): Promise<Hotel | null> {
  const db = await getDb();
  if (placeId) {
    const rs = await db.execute({ sql: 'SELECT * FROM hotels WHERE place_id = ? LIMIT 1', args: [placeId] });
    if (rs.rows[0]) return rowToHotel(rs.rows[0]);
  }
  const rs = await db.execute({ sql: 'SELECT * FROM hotels WHERE LOWER(name) = LOWER(?) AND (? IS NULL OR LOWER(city) = LOWER(?)) LIMIT 1', args: [name, city, city] });
  return rs.rows[0] ? rowToHotel(rs.rows[0]) : null;
}

export interface HotelInput {
  id?: string;
  venue_id?: string | null; place_id?: string | null; name: string; address: string; city?: string | null;
  phone?: string | null; website?: string | null; rating?: number | null; review_count?: number | null;
  google_maps_url?: string | null; lat?: number | null; lng?: number | null; distance_miles?: number | null;
  distance_basis?: string | null; walk_min?: number | null; drive_min?: number | null; source?: string | null;
  last_verified?: string | null; road_intel?: Partial<RoadIntel> | null; created_by?: string | null;
}
const numOrNull = (v: unknown): number | null => (v == null || v === '' || !isFinite(Number(v)) ? null : Number(v));

export async function insertHotel(h: HotelInput, opts: { ignoreIfExists?: boolean } = {}): Promise<Hotel> {
  const db = await getDb();
  const id = h.id || `custom--${newId()}`;
  await db.execute({
    sql: `INSERT ${opts.ignoreIfExists ? 'OR IGNORE' : ''} INTO hotels (id, venue_id, place_id, name, address, city, phone, website, rating, review_count,
          google_maps_url, lat, lng, distance_miles, distance_basis, walk_min, drive_min, source, last_verified, road_intel_json, created_by, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [id, h.venue_id ?? null, h.place_id ?? null, h.name.slice(0, 300), h.address.slice(0, 500), h.city ?? null, h.phone ?? null,
      h.website ?? null, numOrNull(h.rating), numOrNull(h.review_count), h.google_maps_url ?? null, numOrNull(h.lat), numOrNull(h.lng),
      numOrNull(h.distance_miles), h.distance_basis ?? null, numOrNull(h.walk_min), numOrNull(h.drive_min), h.source ?? null,
      h.last_verified ?? null, JSON.stringify(normalizeRoadIntel(h.road_intel || {})), h.created_by ?? null, nowIso()],
  });
  return (await getHotel(id)) as Hotel;
}

/** Refresh live metrics (rating, coords, travel times) without touching road intel. */
export async function refreshHotelMetrics(id: string, m: Partial<HotelInput>): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `UPDATE hotels SET place_id = COALESCE(?, place_id), rating = COALESCE(?, rating), review_count = COALESCE(?, review_count),
          lat = COALESCE(?, lat), lng = COALESCE(?, lng), distance_miles = COALESCE(?, distance_miles),
          distance_basis = COALESCE(?, distance_basis), walk_min = COALESCE(?, walk_min), drive_min = COALESCE(?, drive_min),
          website = COALESCE(website, ?), phone = COALESCE(phone, ?), google_maps_url = COALESCE(google_maps_url, ?),
          last_verified = COALESCE(?, last_verified)
          WHERE id = ?`,
    args: [m.place_id ?? null, numOrNull(m.rating), numOrNull(m.review_count), numOrNull(m.lat), numOrNull(m.lng),
      numOrNull(m.distance_miles), m.distance_basis ?? null, numOrNull(m.walk_min), numOrNull(m.drive_min),
      m.website ?? null, m.phone ?? null, m.google_maps_url ?? null, m.last_verified ?? null, id],
  });
}

export async function updateHotelIntel(id: string, patch: Partial<RoadIntel>, extra: { walk_min?: unknown; drive_min?: unknown; phone?: unknown; website?: unknown } = {}): Promise<Hotel | null> {
  const cur = await getHotel(id);
  if (!cur) return null;
  const intel = normalizeRoadIntel(patch, cur.road_intel);
  const db = await getDb();
  await db.execute({
    sql: `UPDATE hotels SET road_intel_json = ?, walk_min = ?, drive_min = ?, phone = ?, website = ?, updated_at = ? WHERE id = ?`,
    args: [JSON.stringify(intel),
      'walk_min' in extra ? numOrNull(extra.walk_min) : cur.walk_min,
      'drive_min' in extra ? numOrNull(extra.drive_min) : cur.drive_min,
      'phone' in extra ? optStr(extra.phone, 50) : cur.phone,
      'website' in extra ? optStr(extra.website, 500) : cur.website,
      nowIso(), id],
  });
  return getHotel(id);
}

/* ---------- tours ---------- */
export async function listTours(userId: string): Promise<(Tour & { stop_count: number; first_date: string | null; last_date: string | null })[]> {
  const db = await getDb();
  const rs = await db.execute({
    sql: `SELECT t.*, (SELECT COUNT(*) FROM tour_stops s WHERE s.tour_id = t.id) AS stop_count,
          (SELECT MIN(date_iso) FROM tour_stops s WHERE s.tour_id = t.id) AS first_date,
          (SELECT MAX(COALESCE(end_date_iso, date_iso)) FROM tour_stops s WHERE s.tour_id = t.id) AS last_date
          FROM tours t WHERE t.user_id = ? ORDER BY t.updated_at DESC`,
    args: [userId],
  });
  return rs.rows.map((r) => ({ ...rowToTour(r), stop_count: Number(r.stop_count), first_date: r.first_date == null ? null : String(r.first_date), last_date: r.last_date == null ? null : String(r.last_date) }));
}
export async function getTour(id: string): Promise<Tour | null> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM tours WHERE id = ?', args: [id] });
  return rs.rows[0] ? rowToTour(rs.rows[0]) : null;
}
export async function getTourForUser(id: string, userId: string): Promise<Tour | null> {
  const t = await getTour(id);
  return t && t.user_id === userId ? t : null;
}
export async function getTourByShareToken(token: string): Promise<Tour | null> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM tours WHERE share_token = ? AND share_enabled = 1', args: [token] });
  return rs.rows[0] ? rowToTour(rs.rows[0]) : null;
}

export interface TourInput { name?: unknown; artist_or_group?: unknown; profile?: unknown; folio_rule?: unknown; daytime_sleep?: unknown }
const sleepVal = (v: unknown): DaytimeSleep => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    enabled: !!o.enabled, window: optStr(o.window, 40) || undefined, no_housekeeping: !!o.no_housekeeping,
    blackout: !!o.blackout, quiet_high_floor: !!o.quiet_high_floor, notes: optStr(o.notes, 500) || undefined,
  };
};

export async function createTour(userId: string, input: TourInput): Promise<Tour> {
  const db = await getDb();
  const id = newId();
  const now = nowIso();
  await db.execute({
    sql: `INSERT INTO tours (id, user_id, name, artist_or_group, profile, folio_rule, daytime_sleep_json, share_token, share_enabled, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?)`,
    args: [id, userId, optStr(input.name, 200) || 'Untitled tour', optStr(input.artist_or_group, 200),
      oneOf(input.profile, PROFILES, 'touring'), oneOf(input.folio_rule, FOLIO_RULES, 'master_room_tax'),
      JSON.stringify(sleepVal(input.daytime_sleep)), now, now],
  });
  return (await getTour(id)) as Tour;
}

export async function updateTour(tour: Tour, input: TourInput): Promise<Tour> {
  const db = await getDb();
  await db.execute({
    sql: `UPDATE tours SET name = ?, artist_or_group = ?, profile = ?, folio_rule = ?, daytime_sleep_json = ?, updated_at = ? WHERE id = ?`,
    args: [
      input.name !== undefined ? optStr(input.name, 200) || tour.name : tour.name,
      input.artist_or_group !== undefined ? optStr(input.artist_or_group, 200) : tour.artist_or_group,
      input.profile !== undefined ? oneOf(input.profile, PROFILES, tour.profile) : tour.profile,
      input.folio_rule !== undefined ? oneOf(input.folio_rule, FOLIO_RULES, tour.folio_rule) : tour.folio_rule,
      JSON.stringify(input.daytime_sleep !== undefined ? sleepVal(input.daytime_sleep) : tour.daytime_sleep),
      nowIso(), tour.id,
    ],
  });
  return (await getTour(tour.id)) as Tour;
}

export async function touchTour(id: string) {
  const db = await getDb();
  await db.execute({ sql: 'UPDATE tours SET updated_at = ? WHERE id = ?', args: [nowIso(), id] });
}

export async function deleteTour(id: string): Promise<void> {
  const db = await getDb();
  // explicit child deletes: foreign-key cascades are not enabled on every libSQL connection
  await db.batch([
    { sql: 'DELETE FROM itineraries WHERE tour_id = ?', args: [id] },
    { sql: 'DELETE FROM bags WHERE tour_id = ?', args: [id] },
    { sql: 'DELETE FROM party_members WHERE tour_id = ?', args: [id] },
    { sql: 'DELETE FROM tour_stops WHERE tour_id = ?', args: [id] },
    { sql: 'DELETE FROM tours WHERE id = ?', args: [id] },
  ], 'write');
}

export async function setShare(tour: Tour, enabled: boolean, rotate = false): Promise<Tour> {
  const db = await getDb();
  const token = !tour.share_token || rotate ? crypto.randomBytes(18).toString('base64url') : tour.share_token;
  await db.execute({ sql: 'UPDATE tours SET share_token = ?, share_enabled = ?, updated_at = ? WHERE id = ?', args: [token, enabled ? 1 : 0, nowIso(), tour.id] });
  return (await getTour(tour.id)) as Tour;
}

/* ---------- stops ---------- */
export async function listStops(tourId: string): Promise<TourStop[]> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM tour_stops WHERE tour_id = ? ORDER BY sort_order, date_iso', args: [tourId] });
  return rs.rows.map(rowToStop);
}
export async function getStop(tourId: string, stopId: string): Promise<TourStop | null> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM tour_stops WHERE id = ? AND tour_id = ?', args: [stopId, tourId] });
  return rs.rows[0] ? rowToStop(rs.rows[0]) : null;
}

export interface StopInput {
  sort_order?: unknown; date_iso?: unknown; end_date_iso?: unknown; city?: unknown; region?: unknown; venue_id?: unknown;
  venue_name?: unknown; venue_address?: unknown; day_type?: unknown; travel_mode?: unknown; load_in_time?: unknown;
  show_time?: unknown; load_out_time?: unknown; selected_hotel_id?: unknown; shortlisted_hotel_ids?: unknown; notes?: unknown;
}
const idList = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && !!x).map((x) => x.slice(0, 200)))].slice(0, 50) : []);

function stopValues(input: StopInput, cur: TourStop | null, fallbackOrder: number) {
  const pick = <K extends keyof StopInput>(k: K) => input[k] !== undefined;
  const date = pick('date_iso') && isIsoDate(input.date_iso) ? input.date_iso : cur?.date_iso;
  if (!date) throw new Error('date_iso (YYYY-MM-DD) is required');
  const city = pick('city') ? optStr(input.city, 120) : cur?.city;
  if (!city) throw new Error('city is required');
  const end = pick('end_date_iso') ? (isIsoDate(input.end_date_iso) && input.end_date_iso > date ? input.end_date_iso : null) : cur?.end_date_iso ?? null;
  return {
    sort_order: pick('sort_order') && isFinite(Number(input.sort_order)) ? Math.trunc(Number(input.sort_order)) : cur?.sort_order ?? fallbackOrder,
    date_iso: date, end_date_iso: end, city,
    region: pick('region') ? optStr(input.region, 60) : cur?.region ?? null,
    venue_id: pick('venue_id') ? optStr(input.venue_id, 200) : cur?.venue_id ?? null,
    venue_name: pick('venue_name') ? optStr(input.venue_name, 200) : cur?.venue_name ?? null,
    venue_address: pick('venue_address') ? optStr(input.venue_address, 500) : cur?.venue_address ?? null,
    day_type: pick('day_type') ? oneOf(input.day_type, DAY_TYPES, cur?.day_type ?? 'show') : cur?.day_type ?? 'show',
    travel_mode: pick('travel_mode') ? oneOf(input.travel_mode, TRAVEL_MODES, cur?.travel_mode ?? 'bus') : cur?.travel_mode ?? 'bus',
    load_in_time: pick('load_in_time') ? optTime(input.load_in_time) : cur?.load_in_time ?? null,
    show_time: pick('show_time') ? optTime(input.show_time) : cur?.show_time ?? null,
    load_out_time: pick('load_out_time') ? optTime(input.load_out_time) : cur?.load_out_time ?? null,
    selected_hotel_id: pick('selected_hotel_id') ? optStr(input.selected_hotel_id, 200) : cur?.selected_hotel_id ?? null,
    shortlisted_hotel_ids: pick('shortlisted_hotel_ids') ? idList(input.shortlisted_hotel_ids) : cur?.shortlisted_hotel_ids ?? [],
    notes: pick('notes') ? optStr(input.notes, 4000) : cur?.notes ?? null,
  };
}

/** Fill venue name/address from the venue dataset when only venue_id is given. */
async function withVenueDefaults(v: ReturnType<typeof stopValues>) {
  if (v.venue_id && (!v.venue_name || !v.venue_address)) {
    const venue = await getVenue(v.venue_id);
    if (venue) { v.venue_name = v.venue_name || venue.official_name; v.venue_address = v.venue_address || venueAddress(venue); }
    else v.venue_id = null;
  }
  return v;
}

const stopArgs = (id: string, tourId: string, v: ReturnType<typeof stopValues>): InValue[] => [
  id, tourId, v.sort_order, v.date_iso, v.end_date_iso, v.city, v.region, v.venue_id, v.venue_name, v.venue_address,
  v.day_type, v.travel_mode, v.load_in_time, v.show_time, v.load_out_time, v.selected_hotel_id,
  JSON.stringify(v.shortlisted_hotel_ids), v.notes,
];
const INSERT_STOP = `INSERT INTO tour_stops (id, tour_id, sort_order, date_iso, end_date_iso, city, region, venue_id, venue_name, venue_address,
  day_type, travel_mode, load_in_time, show_time, load_out_time, selected_hotel_id, shortlisted_hotel_ids_json, notes)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

export async function createStops(tourId: string, inputs: StopInput[], opts: { replace?: boolean } = {}): Promise<TourStop[]> {
  const db = await getDb();
  const existing = opts.replace ? [] : await listStops(tourId);
  let order = existing.reduce((m, s) => Math.max(m, s.sort_order), -1) + 1;
  const stmts: { sql: string; args: InValue[] }[] = [];
  if (opts.replace) stmts.push({ sql: 'DELETE FROM tour_stops WHERE tour_id = ?', args: [tourId] });
  for (const input of inputs) {
    const v = await withVenueDefaults(stopValues(input, null, order++));
    stmts.push({ sql: INSERT_STOP, args: stopArgs(newId(), tourId, v) });
  }
  stmts.push({ sql: 'UPDATE tours SET updated_at = ? WHERE id = ?', args: [nowIso(), tourId] });
  await db.batch(stmts, 'write');
  return listStops(tourId);
}

export async function updateStop(cur: TourStop, input: StopInput): Promise<TourStop> {
  const db = await getDb();
  const v = await withVenueDefaults(stopValues(input, cur, cur.sort_order));
  if (input.venue_id !== undefined && v.venue_id !== cur.venue_id && input.venue_name === undefined && input.venue_address === undefined && v.venue_id) {
    const venue = await getVenue(v.venue_id);
    if (venue) { v.venue_name = venue.official_name; v.venue_address = venueAddress(venue); }
  }
  await db.batch([
    { sql: 'DELETE FROM tour_stops WHERE id = ?', args: [cur.id] },
    { sql: INSERT_STOP, args: stopArgs(cur.id, cur.tour_id, v) },
    { sql: 'UPDATE tours SET updated_at = ? WHERE id = ?', args: [nowIso(), cur.tour_id] },
  ], 'write');
  return (await getStop(cur.tour_id, cur.id)) as TourStop;
}

export async function deleteStop(tourId: string, stopId: string): Promise<boolean> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'DELETE FROM tour_stops WHERE id = ? AND tour_id = ?', args: [stopId, tourId] });
  await touchTour(tourId);
  return rs.rowsAffected > 0;
}

/* ---------- party members ---------- */
export async function listMembers(tourId: string): Promise<PartyMember[]> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM party_members WHERE tour_id = ? ORDER BY party_number, name', args: [tourId] });
  return rs.rows.map(rowToMember);
}
export async function getMember(tourId: string, id: string): Promise<PartyMember | null> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM party_members WHERE id = ? AND tour_id = ?', args: [id, tourId] });
  return rs.rows[0] ? rowToMember(rs.rows[0]) : null;
}

export interface MemberInput {
  party_number?: unknown; name?: unknown; role?: unknown; room_type?: unknown; share_with?: unknown; folio_type?: unknown;
  sleep_window?: unknown; special_requests?: unknown; room_number?: unknown; check_in_date?: unknown; check_out_date?: unknown;
}
function memberValues(input: MemberInput, cur: PartyMember | null, nextParty: string) {
  const has = (k: keyof MemberInput) => input[k] !== undefined;
  const name = has('name') ? optStr(input.name, 120) : cur?.name;
  if (!name) throw new Error('name is required');
  const date = (k: 'check_in_date' | 'check_out_date') => (has(k) ? (isIsoDate(input[k]) ? (input[k] as string) : null) : cur?.[k] ?? null);
  return {
    party_number: (has('party_number') ? optStr(input.party_number, 20) : cur?.party_number) || nextParty,
    name,
    role: has('role') ? optStr(input.role, 120) : cur?.role ?? null,
    room_type: (has('room_type') ? optStr(input.room_type, 60) : cur?.room_type) || 'King',
    share_with: has('share_with') ? optStr(input.share_with, 120) : cur?.share_with ?? null,
    folio_type: has('folio_type') ? oneOf(input.folio_type, FOLIO_RULES, cur?.folio_type ?? 'master_room_tax') : cur?.folio_type ?? 'master_room_tax',
    sleep_window: has('sleep_window') ? optStr(input.sleep_window, 40) : cur?.sleep_window ?? null,
    special_requests: has('special_requests') ? optStr(input.special_requests, 1000) : cur?.special_requests ?? null,
    room_number: has('room_number') ? optStr(input.room_number, 20) : cur?.room_number ?? null,
    check_in_date: date('check_in_date'),
    check_out_date: date('check_out_date'),
  };
}
const nextPartyNumber = (members: PartyMember[]) => {
  const max = members.reduce((m, p) => { const k = /^P(\d+)$/i.exec(p.party_number); return k ? Math.max(m, +k[1]) : m; }, 0);
  return `P${String(max + 1).padStart(2, '0')}`;
};

export async function createMember(tourId: string, input: MemberInput): Promise<PartyMember> {
  const db = await getDb();
  const v = memberValues(input, null, nextPartyNumber(await listMembers(tourId)));
  const id = newId();
  await db.execute({
    sql: `INSERT INTO party_members (id, tour_id, party_number, name, role, room_type, share_with, folio_type, sleep_window, special_requests,
          room_number, check_in_date, check_out_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [id, tourId, v.party_number, v.name, v.role, v.room_type, v.share_with, v.folio_type, v.sleep_window, v.special_requests,
      v.room_number, v.check_in_date, v.check_out_date],
  });
  await touchTour(tourId);
  return (await getMember(tourId, id)) as PartyMember;
}

export async function updateMember(cur: PartyMember, input: MemberInput): Promise<PartyMember> {
  const db = await getDb();
  const v = memberValues(input, cur, cur.party_number);
  await db.batch([
    {
      sql: `UPDATE party_members SET party_number = ?, name = ?, role = ?, room_type = ?, share_with = ?, folio_type = ?, sleep_window = ?,
            special_requests = ?, room_number = ?, check_in_date = ?, check_out_date = ? WHERE id = ?`,
      args: [v.party_number, v.name, v.role, v.room_type, v.share_with, v.folio_type, v.sleep_window, v.special_requests,
        v.room_number, v.check_in_date, v.check_out_date, cur.id],
    },
    // keep bag tags in step with the guest's party number / room
    { sql: 'UPDATE bags SET party_number = ?, room_number = COALESCE(?, room_number) WHERE member_id = ?', args: [v.party_number, v.room_number, cur.id] },
    { sql: 'UPDATE tours SET updated_at = ? WHERE id = ?', args: [nowIso(), cur.tour_id] },
  ], 'write');
  return (await getMember(cur.tour_id, cur.id)) as PartyMember;
}

export async function deleteMember(tourId: string, id: string): Promise<boolean> {
  const db = await getDb();
  const rs = await db.batch([
    { sql: 'UPDATE bags SET member_id = NULL WHERE member_id = ? AND tour_id = ?', args: [id, tourId] },
    { sql: 'DELETE FROM party_members WHERE id = ? AND tour_id = ?', args: [id, tourId] },
  ], 'write');
  await touchTour(tourId);
  return rs[1].rowsAffected > 0;
}

/* ---------- bags ---------- */
export async function listBags(tourId: string): Promise<BagItem[]> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM bags WHERE tour_id = ? ORDER BY tag_code', args: [tourId] });
  return rs.rows.map(rowToBag);
}
export async function getBag(tourId: string, id: string): Promise<BagItem | null> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM bags WHERE id = ? AND tour_id = ?', args: [id, tourId] });
  return rs.rows[0] ? rowToBag(rs.rows[0]) : null;
}
export interface BagInput { member_id?: unknown; party_number?: unknown; tag_code?: unknown; label?: unknown; status?: unknown; room_number?: unknown; notes?: unknown }

export async function createBag(tourId: string, input: BagInput): Promise<BagItem> {
  const db = await getDb();
  const members = await listMembers(tourId);
  const member = typeof input.member_id === 'string' ? members.find((m) => m.id === input.member_id) || null : null;
  const party = optStr(input.party_number, 20) || member?.party_number;
  if (!party) throw new Error('party_number or member_id is required');
  const bags = await listBags(tourId);
  const n = bags.filter((b) => b.party_number === party).length + 1;
  const tag = optStr(input.tag_code, 40) || `${party}-${String(n).padStart(2, '0')}`;
  const id = newId();
  await db.execute({
    sql: 'INSERT INTO bags (id, tour_id, member_id, party_number, tag_code, label, status, room_number, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    args: [id, tourId, member?.id ?? null, party, tag, optStr(input.label, 120), oneOf(input.status, BAG_STATUSES, 'lobby'),
      optStr(input.room_number, 20) ?? member?.room_number ?? null, optStr(input.notes, 500)],
  });
  await touchTour(tourId);
  return (await getBag(tourId, id)) as BagItem;
}

export async function updateBag(cur: BagItem, input: BagInput): Promise<BagItem> {
  const db = await getDb();
  const has = (k: keyof BagInput) => input[k] !== undefined;
  let memberId = cur.member_id;
  let party = cur.party_number;
  if (has('member_id')) {
    const m = typeof input.member_id === 'string' ? await getMember(cur.tour_id, input.member_id) : null;
    memberId = m?.id ?? null;
    if (m) party = m.party_number;
  }
  if (has('party_number')) party = optStr(input.party_number, 20) || party;
  await db.execute({
    sql: 'UPDATE bags SET member_id = ?, party_number = ?, tag_code = ?, label = ?, status = ?, room_number = ?, notes = ? WHERE id = ?',
    args: [memberId, party, has('tag_code') ? optStr(input.tag_code, 40) || cur.tag_code : cur.tag_code,
      has('label') ? optStr(input.label, 120) : cur.label, has('status') ? oneOf(input.status, BAG_STATUSES, cur.status) : cur.status,
      has('room_number') ? optStr(input.room_number, 20) : cur.room_number, has('notes') ? optStr(input.notes, 500) : cur.notes, cur.id],
  });
  await touchTour(cur.tour_id);
  return (await getBag(cur.tour_id, cur.id)) as BagItem;
}

export async function deleteBag(tourId: string, id: string): Promise<boolean> {
  const db = await getDb();
  const rs = await db.execute({ sql: 'DELETE FROM bags WHERE id = ? AND tour_id = ?', args: [id, tourId] });
  await touchTour(tourId);
  return rs.rowsAffected > 0;
}

/* ---------- itineraries ---------- */
export async function saveItinerary(tourId: string, stopId: string | null, prefs: unknown, result: unknown, provider: string) {
  const db = await getDb();
  const id = newId();
  const created = nowIso();
  await db.execute({
    sql: 'INSERT INTO itineraries (id, tour_id, stop_id, prefs_json, result_json, provider, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    args: [id, tourId, stopId, JSON.stringify(prefs), JSON.stringify(result), provider, created],
  });
  return { id, created_at: created };
}
export async function listItineraries(tourId: string) {
  const db = await getDb();
  const rs = await db.execute({ sql: 'SELECT * FROM itineraries WHERE tour_id = ? ORDER BY created_at DESC LIMIT 50', args: [tourId] });
  return rs.rows.map((r) => ({
    id: String(r.id), stop_id: r.stop_id == null ? null : String(r.stop_id), provider: String(r.provider), created_at: String(r.created_at),
    prefs: JSON.parse(String(r.prefs_json)) as unknown, result: JSON.parse(String(r.result_json)) as unknown,
  }));
}

/* ---------- bundles ---------- */
/** All hotels referenced by stops (selected + shortlisted), keyed by id. */
export async function hotelsForStops(stops: TourStop[]): Promise<Record<string, Hotel>> {
  const ids = stops.flatMap((s) => [s.selected_hotel_id, ...s.shortlisted_hotel_ids]).filter((x): x is string => !!x);
  const hotels = await getHotelsByIds(ids);
  return Object.fromEntries(hotels.map((h) => [h.id, h]));
}
