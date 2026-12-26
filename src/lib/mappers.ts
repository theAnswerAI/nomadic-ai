/* Row ↔ domain mappers and input normalizers (no DB access here). */
import type { Row } from '@libsql/client';
import type { BagItem, BagStatus, DayType, FolioRule, Hotel, PartyMember, Profile, RoadIntel, Tour, TourStop, TravelMode, Tri, User, Venue } from './types';

export const PROFILES: Profile[] = ['touring', 'film_production', 'convention', 'executive', 'creator_tour'];
export const DAY_TYPES: DayType[] = ['show', 'off', 'travel', 'work', 'event'];
export const TRAVEL_MODES: TravelMode[] = ['bus', 'fly', 'drive', 'none'];
export const FOLIO_RULES: FolioRule[] = ['master_room_tax', 'master_all', 'master_room_only', 'individual'];
export const BAG_STATUSES: BagStatus[] = ['lobby', 'tagged', 'in_transit', 'delivered', 'missing'];

export const FOLIO_LABEL: Record<FolioRule, string> = {
  master_room_tax: 'Room + tax to master; incidentals to guest',
  master_all: 'All charges to master',
  master_room_only: 'Room only to master; tax + incidentals to guest',
  individual: 'Guest pays all (own card)',
};

export const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;

export const triVal = (v: unknown): Tri => {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (['yes', 'y', 'true', '1', 'ok', 'confirmed'].includes(s) || v === true) return 'yes';
  if (['no', 'n', 'false', '0', 'none', 'miss'].includes(s) || v === false) return 'no';
  return 'unknown';
};

const str = (v: unknown, fallback = ''): string => (v == null ? fallback : String(v));

export const BLANK_INTEL: RoadIntel = {
  bus_parking: 'unknown', bus_parking_note: '', day_rooms: 'unknown', day_rooms_from: 'unknown', quiet_floors: 'unknown',
  early_checkin: 'unknown', late_checkout: 'unknown', late_checkout_time: 'unknown', late_food: 'unknown',
  laundry: 'unknown', shopping: 'unknown', rate_usd: 'unknown', load_in_notes: '', basis: 'unverified',
};

export function normalizeRoadIntel(input: unknown, base: RoadIntel = BLANK_INTEL): RoadIntel {
  const r = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const has = (k: string) => Object.prototype.hasOwnProperty.call(r, k);
  const rate = has('rate_usd') ? r.rate_usd : base.rate_usd;
  const rateNum = rate === '' || rate == null || rate === 'unknown' ? NaN : Number(rate);
  return {
    bus_parking: has('bus_parking') ? triVal(r.bus_parking) : base.bus_parking,
    bus_parking_note: has('bus_parking_note') ? str(r.bus_parking_note) : base.bus_parking_note,
    day_rooms: has('day_rooms') ? triVal(r.day_rooms) : base.day_rooms,
    day_rooms_from: has('day_rooms_from') ? str(r.day_rooms_from, 'unknown') || 'unknown' : base.day_rooms_from,
    quiet_floors: has('quiet_floors') ? triVal(r.quiet_floors) : base.quiet_floors,
    early_checkin: has('early_checkin') ? triVal(r.early_checkin) : base.early_checkin,
    late_checkout: has('late_checkout') ? triVal(r.late_checkout) : base.late_checkout,
    late_checkout_time: has('late_checkout_time') ? str(r.late_checkout_time, 'unknown') || 'unknown' : base.late_checkout_time,
    late_food: has('late_food') ? triVal(r.late_food) : base.late_food,
    laundry: has('laundry') ? triVal(r.laundry) : base.laundry,
    shopping: has('shopping') ? triVal(r.shopping) : base.shopping,
    rate_usd: isFinite(rateNum) && rateNum > 0 ? rateNum : 'unknown',
    load_in_notes: has('load_in_notes') ? str(r.load_in_notes) : base.load_in_notes,
    basis: has('basis') ? str(r.basis, 'unverified') || 'unverified' : base.basis,
  };
}

const parseJson = <T>(s: unknown, fallback: T): T => {
  if (typeof s !== 'string' || !s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
};
const n = (v: unknown): number | null => (v == null || v === '' ? null : isFinite(Number(v)) ? Number(v) : null);
const s = (v: unknown): string | null => (v == null ? null : String(v));

export function rowToUser(r: Row): User {
  return { id: String(r.id), email: String(r.email), name: String(r.name), prefs: parseJson(r.prefs_json, {}), created_at: String(r.created_at) };
}

export function rowToVenue(r: Row): Venue {
  return parseJson<Venue>(r.raw_json, { id: String(r.id), official_name: String(r.official_name), address: parseJson(r.address_json, { city: s(r.city) || '', region: s(r.region) || '' }) });
}

export function rowToHotel(r: Row): Hotel {
  return {
    id: String(r.id), venue_id: s(r.venue_id), place_id: s(r.place_id), name: String(r.name), address: String(r.address),
    city: s(r.city), phone: s(r.phone), website: s(r.website), rating: n(r.rating), review_count: n(r.review_count),
    google_maps_url: s(r.google_maps_url), lat: n(r.lat), lng: n(r.lng), distance_miles: n(r.distance_miles),
    distance_basis: s(r.distance_basis), walk_min: n(r.walk_min), drive_min: n(r.drive_min), source: s(r.source),
    last_verified: s(r.last_verified), road_intel: normalizeRoadIntel(parseJson(r.road_intel_json, {})),
    created_by: s(r.created_by), updated_at: String(r.updated_at),
  };
}

export function rowToTour(r: Row): Tour {
  return {
    id: String(r.id), user_id: String(r.user_id), name: String(r.name), artist_or_group: s(r.artist_or_group),
    profile: oneOf(r.profile, PROFILES, 'touring'), folio_rule: oneOf(r.folio_rule, FOLIO_RULES, 'master_room_tax'),
    daytime_sleep: parseJson(r.daytime_sleep_json, {}), share_token: s(r.share_token), share_enabled: Number(r.share_enabled) === 1,
    created_at: String(r.created_at), updated_at: String(r.updated_at),
  };
}

export function rowToStop(r: Row): TourStop {
  return {
    id: String(r.id), tour_id: String(r.tour_id), sort_order: Number(r.sort_order), date_iso: String(r.date_iso),
    end_date_iso: s(r.end_date_iso), city: String(r.city), region: s(r.region), venue_id: s(r.venue_id),
    venue_name: s(r.venue_name), venue_address: s(r.venue_address), day_type: oneOf(r.day_type, DAY_TYPES, 'show'),
    travel_mode: oneOf(r.travel_mode, TRAVEL_MODES, 'bus'), load_in_time: s(r.load_in_time), show_time: s(r.show_time),
    load_out_time: s(r.load_out_time), selected_hotel_id: s(r.selected_hotel_id),
    shortlisted_hotel_ids: parseJson<string[]>(r.shortlisted_hotel_ids_json, []), notes: s(r.notes),
  };
}

export function rowToMember(r: Row): PartyMember {
  return {
    id: String(r.id), tour_id: String(r.tour_id), party_number: String(r.party_number), name: String(r.name), role: s(r.role),
    room_type: s(r.room_type) || 'King', share_with: s(r.share_with), folio_type: oneOf(r.folio_type, FOLIO_RULES, 'master_room_tax'),
    sleep_window: s(r.sleep_window), special_requests: s(r.special_requests), room_number: s(r.room_number),
    check_in_date: s(r.check_in_date), check_out_date: s(r.check_out_date),
  };
}

export function rowToBag(r: Row): BagItem {
  return {
    id: String(r.id), tour_id: String(r.tour_id), member_id: s(r.member_id), party_number: String(r.party_number),
    tag_code: String(r.tag_code), label: s(r.label), status: oneOf(r.status, BAG_STATUSES, 'lobby'),
    room_number: s(r.room_number), notes: s(r.notes),
  };
}

/** Trim to string or null. */
export const optStr = (v: unknown, max = 2000): string | null => {
  if (v == null) return null;
  const t = String(v).trim();
  return t ? t.slice(0, max) : null;
};
export const isIsoDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
export const optTime = (v: unknown): string | null => {
  const t = optStr(v, 10);
  return t && /^\d{1,2}:\d{2}$/.test(t) ? t.padStart(5, '0') : null;
};
