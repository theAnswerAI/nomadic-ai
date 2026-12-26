/* Nomadic AI — libSQL database (local SQLite file by default, Turso in production). */
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type Client, type InStatement } from '@libsql/client';
import venuesJson from '../../docs/venues/venues.json';
import hotelsJson from '../../docs/hotels/hotels.json';
import type { Venue } from './types';
import { normalizeRoadIntel } from './mappers';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password_hash TEXT NOT NULL,
  prefs_json TEXT DEFAULT '{}', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS venues (
  id TEXT PRIMARY KEY, official_name TEXT NOT NULL, venue_type TEXT, city TEXT, region TEXT,
  address_json TEXT, official_website TEXT, raw_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS hotels (
  id TEXT PRIMARY KEY, venue_id TEXT, place_id TEXT, name TEXT NOT NULL, address TEXT NOT NULL, city TEXT,
  phone TEXT, website TEXT, rating REAL, review_count INTEGER, google_maps_url TEXT, lat REAL, lng REAL,
  distance_miles REAL, distance_basis TEXT, walk_min INTEGER, drive_min INTEGER, source TEXT, last_verified TEXT,
  road_intel_json TEXT NOT NULL, created_by TEXT, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hotels_venue ON hotels(venue_id);
CREATE INDEX IF NOT EXISTS idx_hotels_place ON hotels(place_id);
CREATE TABLE IF NOT EXISTS tours (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, artist_or_group TEXT,
  profile TEXT NOT NULL DEFAULT 'touring', folio_rule TEXT DEFAULT 'master_room_tax', daytime_sleep_json TEXT DEFAULT '{}',
  share_token TEXT UNIQUE, share_enabled INTEGER DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tours_user ON tours(user_id);
CREATE TABLE IF NOT EXISTS tour_stops (
  id TEXT PRIMARY KEY, tour_id TEXT NOT NULL, sort_order INTEGER NOT NULL, date_iso TEXT NOT NULL, end_date_iso TEXT,
  city TEXT NOT NULL, region TEXT, venue_id TEXT, venue_name TEXT, venue_address TEXT,
  day_type TEXT NOT NULL DEFAULT 'show', travel_mode TEXT NOT NULL DEFAULT 'bus',
  load_in_time TEXT, show_time TEXT, load_out_time TEXT, selected_hotel_id TEXT,
  shortlisted_hotel_ids_json TEXT DEFAULT '[]', notes TEXT,
  FOREIGN KEY(tour_id) REFERENCES tours(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_stops_tour ON tour_stops(tour_id, sort_order);
CREATE TABLE IF NOT EXISTS party_members (
  id TEXT PRIMARY KEY, tour_id TEXT NOT NULL, party_number TEXT NOT NULL, name TEXT NOT NULL, role TEXT,
  room_type TEXT DEFAULT 'King', share_with TEXT, folio_type TEXT DEFAULT 'master_room_tax', sleep_window TEXT,
  special_requests TEXT, room_number TEXT, check_in_date TEXT, check_out_date TEXT,
  FOREIGN KEY(tour_id) REFERENCES tours(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_members_tour ON party_members(tour_id);
CREATE TABLE IF NOT EXISTS bags (
  id TEXT PRIMARY KEY, tour_id TEXT NOT NULL, member_id TEXT, party_number TEXT NOT NULL, tag_code TEXT NOT NULL,
  label TEXT, status TEXT DEFAULT 'lobby', room_number TEXT, notes TEXT,
  FOREIGN KEY(tour_id) REFERENCES tours(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_bags_tour ON bags(tour_id);
CREATE TABLE IF NOT EXISTS itineraries (
  id TEXT PRIMARY KEY, tour_id TEXT NOT NULL, stop_id TEXT, prefs_json TEXT NOT NULL, result_json TEXT NOT NULL,
  provider TEXT NOT NULL, created_at TEXT NOT NULL,
  FOREIGN KEY(tour_id) REFERENCES tours(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_itin_tour ON itineraries(tour_id);
`;

interface SeedHotel {
  id: string;
  venue_id: string;
  name: string;
  address: string;
  phone?: string;
  rating?: number;
  review_count?: number;
  google_maps_url?: string;
  distance_miles?: number | string;
  distance_basis?: string;
  walk_min?: number | string;
  drive_min?: number | string;
  source?: string;
  last_verified?: string;
  road_intel?: Record<string, unknown>;
}

const numOrNull = (x: unknown): number | null => (typeof x === 'number' && isFinite(x) ? x : null);

let client: Client | null = null;
let warnedEphemeral = false;
let ready: Promise<Client> | null = null;

/**
 * Pick the database URL.
 * - A remote Turso/libSQL URL in DATABASE_URL is always used as-is.
 * - On Vercel the filesystem is read-only except /tmp, so when DATABASE_URL is unset
 *   (or points at a local file) fall back to a writable /tmp SQLite file. That file is
 *   per serverless instance and temporary: preview data resets on cold starts.
 * - Locally, default to file:./data/nomadic.db.
 */
export function resolveDatabaseUrl(): { url: string; ephemeral: boolean } {
  const configured = (process.env.DATABASE_URL || '').trim();
  const onVercel = !!process.env.VERCEL;
  if (configured && !configured.startsWith('file:')) return { url: configured, ephemeral: false };
  if (onVercel) {
    if (configured.startsWith('file:/tmp/')) return { url: configured, ephemeral: true };
    return { url: 'file:/tmp/nomadic-preview.db', ephemeral: true };
  }
  return { url: configured || 'file:./data/nomadic.db', ephemeral: false };
}

function makeClient(): Client {
  const { url, ephemeral } = resolveDatabaseUrl();
  if (ephemeral && !warnedEphemeral) {
    warnedEphemeral = true;
    console.warn('[nomadic] No remote DATABASE_URL on Vercel; using temporary SQLite at ' + url + '. Preview data resets on cold starts.');
  }
  if (url.startsWith('file:')) {
    const file = url.slice('file:'.length);
    const dir = path.dirname(path.resolve(file));
    fs.mkdirSync(dir, { recursive: true });
  }
  const authToken = process.env.DATABASE_AUTH_TOKEN;
  return createClient(authToken ? { url, authToken } : { url });
}

function seedStatements(): InStatement[] {
  const now = new Date().toISOString();
  const venues = venuesJson as unknown as Venue[];
  const hotels = hotelsJson as unknown as SeedHotel[];
  const cityOf = new Map(venues.map((v) => [v.id, v.address?.city ?? null]));
  const stmts: InStatement[] = venues.map((v) => ({
    sql: `INSERT OR IGNORE INTO venues (id, official_name, venue_type, city, region, address_json, official_website, raw_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [v.id, v.official_name, v.venue_type ?? null, v.address?.city ?? null, v.address?.region ?? null,
      JSON.stringify(v.address ?? {}), v.official_website ?? null, JSON.stringify(v)],
  }));
  for (const h of hotels) {
    stmts.push({
      sql: `INSERT OR IGNORE INTO hotels (id, venue_id, place_id, name, address, city, phone, website, rating, review_count,
            google_maps_url, lat, lng, distance_miles, distance_basis, walk_min, drive_min, source, last_verified,
            road_intel_json, created_by, updated_at)
            VALUES (?, ?, NULL, ?, ?, ?, ?, NULL, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      args: [h.id, h.venue_id, h.name, h.address, cityOf.get(h.venue_id) ?? null, h.phone ?? null,
        numOrNull(h.rating), numOrNull(h.review_count), h.google_maps_url ?? null,
        numOrNull(h.distance_miles), h.distance_basis ?? null, numOrNull(h.walk_min), numOrNull(h.drive_min),
        h.source ?? null, h.last_verified ?? null, JSON.stringify(normalizeRoadIntel(h.road_intel)), now],
    });
  }
  return stmts;
}

async function init(): Promise<Client> {
  const c = makeClient();
  await c.executeMultiple(SCHEMA);
  try { await c.execute('PRAGMA foreign_keys = ON'); } catch { /* not supported on every remote */ }
  await c.batch(seedStatements(), 'write');
  client = c;
  return c;
}

/** Lazily open the DB, create the schema and seed venues/hotels once per process. */
export function getDb(): Promise<Client> {
  if (client) return Promise.resolve(client);
  if (!ready) {
    ready = init().catch((err) => { ready = null; throw err; });
  }
  return ready;
}

export const nowIso = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();
