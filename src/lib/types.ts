/* Nomadic AI — shared domain types (Stage 4). */

export type Tri = 'yes' | 'no' | 'unknown';
export type Profile = 'touring' | 'film_production' | 'convention' | 'executive' | 'creator_tour';
export type DayType = 'show' | 'off' | 'travel' | 'work' | 'event';
export type TravelMode = 'bus' | 'fly' | 'drive' | 'none';
export type FolioRule = 'master_room_tax' | 'master_all' | 'master_room_only' | 'individual';
export type BagStatus = 'lobby' | 'tagged' | 'in_transit' | 'delivered' | 'missing';
export type HotelProvider = 'google_places' | 'openstreetmap' | 'seeded_db';

export interface User {
  id: string;
  email: string;
  name: string;
  prefs: Record<string, unknown>;
  created_at: string;
}

/* ---------- Venues (shape of docs/venues/venues.json) ---------- */
export interface VenueFact {
  kind: 'quote' | 'paraphrase' | string;
  text: string;
  source: string;
}
export type FactList = VenueFact[] | 'unknown';
export interface VenueSource {
  id: string;
  url: string;
  publisher: string;
  accessed?: string;
}
export interface VenueAddress {
  line1?: string;
  city: string;
  region: string;
  postal_code?: string;
  country?: string;
}
export interface Venue {
  id: string;
  official_name: string;
  alt_names?: string[];
  venue_type?: string;
  address: VenueAddress;
  official_website?: string;
  phones?: unknown;
  email?: unknown;
  operator_or_owner?: unknown;
  capacities?: unknown;
  parking?: { guest?: FactList; bus_oversized?: FactList; on_site_vs_nearby?: FactList };
  rideshare_dropoff?: FactList;
  public_transit?: FactList;
  production_back_of_house?: FactList;
  load_in?: { docks?: unknown; clearance?: unknown; notes?: unknown };
  stay_notes?: Record<string, unknown>;
  nearby?: Record<string, unknown>;
  scores?: Record<string, unknown>;
  other?: FactList;
  conflicts?: { description: string; sources?: string[] }[];
  sources?: VenueSource[];
  last_verified?: string;
  unknowns?: string[];
}

/* ---------- Hotels ---------- */
export interface RoadIntel {
  bus_parking: Tri;
  bus_parking_note: string;
  day_rooms: Tri;
  day_rooms_from: string;
  quiet_floors: Tri;
  early_checkin: Tri;
  late_checkout: Tri;
  late_checkout_time: string;
  late_food: Tri;
  laundry: Tri;
  shopping: Tri;
  rate_usd: number | 'unknown';
  load_in_notes: string;
  basis: string;
}

export interface Hotel {
  id: string;
  venue_id: string | null;
  place_id: string | null;
  name: string;
  address: string;
  city: string | null;
  phone: string | null;
  website: string | null;
  rating: number | null;
  review_count: number | null;
  google_maps_url: string | null;
  lat: number | null;
  lng: number | null;
  distance_miles: number | null;
  distance_basis: string | null;
  walk_min: number | null;
  drive_min: number | null;
  source: string | null;
  last_verified: string | null;
  road_intel: RoadIntel;
  created_by: string | null;
  updated_at: string;
}

/* ---------- Tours ---------- */
export interface DaytimeSleep {
  enabled?: boolean;
  window?: string; // e.g. "03:00-11:00"
  no_housekeeping?: boolean;
  blackout?: boolean;
  quiet_high_floor?: boolean;
  notes?: string;
}

export interface Tour {
  id: string;
  user_id: string;
  name: string;
  artist_or_group: string | null;
  profile: Profile;
  folio_rule: FolioRule;
  daytime_sleep: DaytimeSleep;
  share_token: string | null;
  share_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface TourStop {
  id: string;
  tour_id: string;
  sort_order: number;
  date_iso: string;
  end_date_iso: string | null;
  city: string;
  region: string | null;
  venue_id: string | null;
  venue_name: string | null;
  venue_address: string | null;
  day_type: DayType;
  travel_mode: TravelMode;
  load_in_time: string | null;
  show_time: string | null;
  load_out_time: string | null;
  selected_hotel_id: string | null;
  shortlisted_hotel_ids: string[];
  notes: string | null;
}

export interface PartyMember {
  id: string;
  tour_id: string;
  party_number: string;
  name: string;
  role: string | null;
  room_type: string;
  share_with: string | null;
  folio_type: FolioRule;
  sleep_window: string | null;
  special_requests: string | null;
  room_number: string | null;
  check_in_date: string | null;
  check_out_date: string | null;
}

export interface BagItem {
  id: string;
  tour_id: string;
  member_id: string | null;
  party_number: string;
  tag_code: string;
  label: string | null;
  status: BagStatus;
  room_number: string | null;
  notes: string | null;
}

/* ---------- Itinerary ---------- */
export interface ItineraryPrefs {
  stop_id?: string | null;
  city?: string;
  region?: string;
  date_iso?: string;
  base_address?: string;
  interests: string[];
  budget: 'low' | 'mid' | 'high';
  pace: 'chill' | 'balanced' | 'packed';
  start_time: string;
  end_time: string;
  party_size: number;
  dietary?: string;
  notes?: string;
}

export interface ItineraryBlock {
  time: string;
  title: string;
  description: string;
  category: string;
  location?: string;
  map_url?: string;
  est_cost?: string;
}

export interface ItineraryResult {
  title: string;
  summary: string;
  city: string;
  date_iso: string | null;
  blocks: ItineraryBlock[];
  tips: string[];
  provider: 'anthropic' | 'openai' | 'stub';
  model?: string;
  generated_at: string;
}

/* ---------- Scoring ---------- */
export type FactorKey =
  | 'bus_parking' | 'day_rooms' | 'quiet_floors' | 'early_checkin' | 'late_checkout'
  | 'distance' | 'late_food' | 'laundry_shopping' | 'rate';

export interface FactorResult {
  key: FactorKey;
  label: string;
  weight: number;
  baseWeight: number;
  note: string | null;
  value: number | null;
  state: 'ok' | 'part' | 'miss' | 'unk';
  detail: string;
}

export interface ScoreResult {
  /** 0–100, or null when no factor is known. */
  score: number | null;
  /** Share of active weight that is known, 0–100. */
  confidence: number;
  /** Same as confidence, 0–1 (used for ranking thresholds). */
  confidenceRatio: number;
  confidenceLabel: 'High' | 'Medium' | 'Low';
  knownWeight: number;
  activeWeight: number;
  factors: FactorResult[];
  mustHaveStatus: 'pass' | 'fail' | 'unverified';
  mustHaveFails: string[];
  mustHaveUnverified: string[];
  why: string;
}

export interface RankedHotel {
  hotel: Hotel;
  result: ScoreResult;
  rank: number;
  label: string | null;
}

/* ---------- Share ---------- */
export interface ShareData {
  tour: Omit<Tour, 'user_id' | 'share_token'>;
  stops: TourStop[];
  hotels: Record<string, Hotel>;
  members: Pick<PartyMember, 'party_number' | 'name' | 'role' | 'room_number'>[];
  generated_at: string;
}
