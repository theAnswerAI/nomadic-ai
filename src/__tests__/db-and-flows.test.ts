/* Integration flows against an isolated temp SQLite database. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const DB_FILE = path.join(os.tmpdir(), `nomadic-test-${process.pid}-${crypto.randomUUID()}.db`);
process.env.DATABASE_URL = `file:${DB_FILE}`;
delete process.env.DATABASE_AUTH_TOKEN;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.OPENAI_API_KEY;
process.env.SESSION_SECRET = 'test-secret-for-vitest-only-0123456789';

// imported after DATABASE_URL is set, so getDb() opens the temp file
type Db = typeof import('@/lib/db');
type Auth = typeof import('@/lib/auth');
type Repo = typeof import('@/lib/repo');
let db: Db, auth: Auth, repo: Repo;
let seedTour: typeof import('@/lib/seed-tour');
let itinerary: typeof import('@/lib/itinerary');
let shareRoute: typeof import('@/app/api/share/[token]/route');

beforeAll(async () => {
  db = await import('@/lib/db');
  auth = await import('@/lib/auth');
  repo = await import('@/lib/repo');
  seedTour = await import('@/lib/seed-tour');
  itinerary = await import('@/lib/itinerary');
  shareRoute = await import('@/app/api/share/[token]/route');
  await db.getDb();
});

afterAll(async () => {
  try { (await db?.getDb())?.close(); } catch { /* already closed */ }
  for (const f of [DB_FILE, `${DB_FILE}-journal`, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) fs.rmSync(f, { force: true });
});

const count = async (table: string) => Number((await (await db.getDb()).execute(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0].n);

describe('database seeding', () => {
  it('uses the isolated temp database file', () => {
    expect(fs.existsSync(DB_FILE)).toBe(true);
  });

  it('seeds 13 venues and 39 hotels', async () => {
    expect(await count('venues')).toBe(13);
    expect(await count('hotels')).toBe(39);
    expect((await repo.listVenues()).length).toBe(13);
  });

  it('is idempotent: a cold start re-runs the seed and adds nothing', async () => {
    vi.resetModules(); // fresh module cache → a new client runs schema + seed again on the same file
    const fresh = await import('@/lib/db');
    const c2 = await fresh.getDb();
    expect(Number((await c2.execute('SELECT COUNT(*) AS n FROM venues')).rows[0].n)).toBe(13);
    expect(Number((await c2.execute('SELECT COUNT(*) AS n FROM hotels')).rows[0].n)).toBe(39);
    c2.close();
  });

  it('every seeded hotel starts with unknown road intel and belongs to a venue', async () => {
    const hotels = await repo.listHotels({ limit: 100 });
    expect(hotels).toHaveLength(39);
    expect(hotels.every((h) => h.road_intel.bus_parking === 'unknown' && h.road_intel.rate_usd === 'unknown')).toBe(true);
    const venues = new Set((await repo.listVenues()).map((v) => v.id));
    expect(hotels.every((h) => h.venue_id && venues.has(h.venue_id))).toBe(true);
    expect((await repo.listHotels({ venueId: 'united-center' })).length).toBe(3);
  });
});

describe('auth: passwords and session tokens', () => {
  it('hashes with a random salt and verifies', () => {
    const a = auth.hashPassword('correct horse');
    const b = auth.hashPassword('correct horse');
    expect(a).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(a).not.toBe(b);
    expect(auth.verifyPassword('correct horse', a)).toBe(true);
    expect(auth.verifyPassword('wrong', a)).toBe(false);
    expect(auth.verifyPassword('x', 'garbage')).toBe(false);
    expect(auth.verifyPassword('x', '')).toBe(false);
  });

  it('signs and verifies session tokens; rejects tampering and expiry', () => {
    const tok = auth.createSessionToken('user-123');
    expect(auth.verifySessionToken(tok)?.uid).toBe('user-123');
    const [payload, sig] = tok.split('.');
    const forged = Buffer.from(JSON.stringify({ uid: 'admin', exp: 9999999999 })).toString('base64url');
    expect(auth.verifySessionToken(`${forged}.${sig}`)).toBeNull();
    expect(auth.verifySessionToken(`${payload}.${sig.slice(0, -2)}xx`)).toBeNull();
    expect(auth.verifySessionToken(auth.createSessionToken('u', -10))).toBeNull();
    expect(auth.verifySessionToken('')).toBeNull();
    expect(auth.verifySessionToken('nodot')).toBeNull();
    expect(auth.verifySessionToken(null)).toBeNull();
  });

  it('creates a user and authenticates by email (case-insensitive)', async () => {
    const u = await auth.createUser('  TM@Example.com ', 'Test TM', 'pw-123456');
    expect(u.email).toBe('tm@example.com');
    expect((await auth.authenticate('tm@EXAMPLE.com', 'pw-123456'))?.id).toBe(u.id);
    expect(await auth.authenticate('tm@example.com', 'nope')).toBeNull();
    expect(await auth.authenticate('nobody@example.com', 'pw-123456')).toBeNull();
    await expect(auth.createUser('tm@example.com', 'Dup', 'x')).rejects.toThrow();
  });

  it('ensureDemoUser is find-or-create', async () => {
    const a = await auth.ensureDemoUser();
    const b = await auth.ensureDemoUser();
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(b.user.id).toBe(a.user.id);
  });
});

describe('tours, hotels, share, rooming & bags', () => {
  let userId: string;
  let tourId: string;

  beforeAll(async () => {
    const u = await auth.createUser('flows@example.com', 'Flow Tester', 'secret-pass');
    userId = u.id;
    tourId = (await seedTour.createSampleTourForUser(userId)).id;
  });

  it('creates a sample tour with stops, members and bags', async () => {
    const t = await repo.getTourForUser(tourId, userId);
    expect(t).not.toBeNull();
    expect(t!.daytime_sleep.enabled).toBe(true);
    expect(t!.share_enabled).toBe(false);
    const stops = await repo.listStops(tourId);
    expect(stops).toHaveLength(5);
    expect(stops.every((s) => s.selected_hotel_id && s.shortlisted_hotel_ids.length === 3)).toBe(true);
    expect(await repo.listMembers(tourId)).toHaveLength(6);
    expect(await repo.listBags(tourId)).toHaveLength(8);
    const tours = await repo.listTours(userId);
    expect(tours).toHaveLength(1);
    expect(tours[0]).toMatchObject({ stop_count: 5, first_date: '2027-02-11', last_date: '2027-02-19' });
    expect(await repo.getTourForUser(tourId, 'someone-else')).toBeNull();
  });

  it('updates hotel road intel and persists it', async () => {
    const [h] = await repo.listHotels({ venueId: 'united-center', limit: 1 });
    const updated = await repo.updateHotelIntel(h.id, { bus_parking: 'yes', rate_usd: 199, late_checkout_time: '14:00', basis: 'crew report' }, { walk_min: 9 });
    expect(updated!.road_intel).toMatchObject({ bus_parking: 'yes', rate_usd: 199, late_checkout_time: '14:00', basis: 'crew report', day_rooms: 'unknown' });
    const again = await repo.getHotel(h.id);
    expect(again!.road_intel.bus_parking).toBe('yes');
    expect(again!.road_intel.rate_usd).toBe(199);
    expect(again!.walk_min).toBe(9);
    // partial patch keeps earlier facts
    await repo.updateHotelIntel(h.id, { quiet_floors: 'no' });
    const third = await repo.getHotel(h.id);
    expect(third!.road_intel).toMatchObject({ bus_parking: 'yes', quiet_floors: 'no', rate_usd: 199 });
    expect(third!.walk_min).toBe(9);
    expect(await repo.updateHotelIntel('missing-id', { bus_parking: 'yes' })).toBeNull();
  });

  it('toggles the share link on and off; public payload hides private data', async () => {
    const t0 = (await repo.getTour(tourId))!;
    const on = await repo.setShare(t0, true);
    expect(on.share_enabled).toBe(true);
    expect(on.share_token).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect((await repo.getTourByShareToken(on.share_token!))?.id).toBe(tourId);

    const res = await shareRoute.GET(new Request(`http://test/api/share/${on.share_token}`), { params: Promise.resolve({ token: on.share_token! }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    const text = JSON.stringify(body);
    expect(body.tour.id).toBe(tourId);
    expect(body.tour).not.toHaveProperty('user_id');
    expect(body.tour).not.toHaveProperty('share_token');
    expect(text).not.toContain(userId);
    expect(text).not.toContain(on.share_token!);
    expect(text).not.toContain('flows@example.com');
    expect(text).not.toContain('password');
    expect(body.stops).toHaveLength(5);
    expect(Object.keys(body.hotels).length).toBeGreaterThan(0);
    expect(body.members).toHaveLength(6);
    for (const m of body.members) expect(Object.keys(m).sort()).toEqual(['name', 'party_number', 'role', 'room_number']);
    expect(text).not.toContain('Near elevator'); // special_requests stay private
    expect(text).not.toContain('04:00-12:00'); // personal sleep windows stay private

    const off = await repo.setShare(on, false);
    expect(off.share_enabled).toBe(false);
    expect(off.share_token).toBe(on.share_token); // same token, just disabled
    expect(await repo.getTourByShareToken(on.share_token!)).toBeNull();
    const res2 = await shareRoute.GET(new Request('http://test'), { params: Promise.resolve({ token: on.share_token! }) });
    expect(res2.status).toBe(404);

    const rotated = await repo.setShare(off, true, true);
    expect(rotated.share_token).not.toBe(on.share_token);
    expect(await repo.getTourByShareToken(on.share_token!)).toBeNull();
    expect((await repo.getTourByShareToken(rotated.share_token!))?.id).toBe(tourId);
    await repo.setShare(rotated, false);
  });

  it('rooming CRUD', async () => {
    const m = await repo.createMember(tourId, { name: 'New Tech', role: 'Monitor engineer', room_type: 'Queen', folio_type: 'individual', check_in_date: '2027-02-13', check_out_date: 'not-a-date' });
    expect(m).toMatchObject({ party_number: 'P07', name: 'New Tech', folio_type: 'individual', check_in_date: '2027-02-13', check_out_date: null });
    const u = await repo.updateMember(m, { room_number: '1501', sleep_window: '05:00-13:00', folio_type: 'bogus' });
    expect(u).toMatchObject({ room_number: '1501', sleep_window: '05:00-13:00', folio_type: 'individual', name: 'New Tech' });
    expect((await repo.getMember(tourId, m.id))!.room_number).toBe('1501');
    await expect(repo.createMember(tourId, { role: 'nameless' })).rejects.toThrow(/name is required/);
    expect(await repo.listMembers(tourId)).toHaveLength(7);
    expect(await repo.deleteMember(tourId, m.id)).toBe(true);
    expect(await repo.deleteMember(tourId, m.id)).toBe(false);
    expect(await repo.listMembers(tourId)).toHaveLength(6);
  });

  it('bag CRUD, auto tag codes and room-number sync', async () => {
    const m = await repo.createMember(tourId, { name: 'Bag Owner', party_number: 'P20' });
    const b1 = await repo.createBag(tourId, { member_id: m.id, label: 'Suitcase' });
    const b2 = await repo.createBag(tourId, { member_id: m.id, label: 'Work case', status: 'in_transit' });
    expect(b1).toMatchObject({ party_number: 'P20', tag_code: 'P20-01', status: 'lobby', member_id: m.id });
    expect(b2).toMatchObject({ tag_code: 'P20-02', status: 'in_transit' });
    await expect(repo.createBag(tourId, {})).rejects.toThrow(/party_number or member_id/);

    await repo.updateMember(m, { room_number: '808', party_number: 'P21' });
    const synced = await repo.getBag(tourId, b1.id);
    expect(synced).toMatchObject({ party_number: 'P21', room_number: '808' });

    const delivered = await repo.updateBag(synced!, { status: 'delivered', notes: 'Left at door' });
    expect(delivered).toMatchObject({ status: 'delivered', notes: 'Left at door', tag_code: 'P20-01' });
    const invalid = await repo.updateBag(delivered, { status: 'teleported' });
    expect(invalid.status).toBe('delivered');

    expect(await repo.deleteBag(tourId, b2.id)).toBe(true);
    expect(await repo.getBag(tourId, b2.id)).toBeNull();
    // deleting the member orphans (keeps) their bags
    await repo.deleteMember(tourId, m.id);
    expect((await repo.getBag(tourId, b1.id))!.member_id).toBeNull();
    await repo.deleteBag(tourId, b1.id);
  });

  it('deleteTour removes the tour and its children', async () => {
    const t = await repo.createTour(userId, { name: 'Throwaway', profile: 'nonsense' });
    expect(t.profile).toBe('touring');
    await repo.createStops(t.id, [{ date_iso: '2027-05-01', city: 'Austin', day_type: 'show', travel_mode: 'fly' }]);
    await repo.createMember(t.id, { name: 'Temp' });
    await repo.deleteTour(t.id);
    expect(await repo.getTour(t.id)).toBeNull();
    expect(await repo.listStops(t.id)).toHaveLength(0);
    expect(await repo.listMembers(t.id)).toHaveLength(0);
  });
});

describe('AI day-off itinerary builder', () => {
  it('returns needsApiKey: true and a stub preview when no LLM key is set', async () => {
    expect(process.env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(process.env.OPENAI_API_KEY).toBeUndefined();
    const prefs = itinerary.normalizePrefs({ city: 'St. Louis', region: 'MO', interests: ['food', 'music'], budget: 'mid', pace: 'balanced' }, null);
    const r = await itinerary.generateItinerary(prefs);
    expect(r.needsApiKey).toBe(true);
    expect(r.provider).toBe('stub');
    expect(r.itinerary.provider).toBe('stub');
    expect(r.itinerary.blocks.length).toBeGreaterThan(0);
    expect(r.notice).toMatch(/Needs API key/);
  });
});
