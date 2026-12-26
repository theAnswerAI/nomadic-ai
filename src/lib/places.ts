/* Nomadic AI — live hotel search near a venue or any address.
   Order: DB (seeded + saved hotels) → Google Places (if GOOGLE_MAPS_API_KEY) → OpenStreetMap fallback.
   Live results are upserted into the DB (road intel is never overwritten) so they can be shortlisted. */
import { parseCityCell } from './parser';
import { findHotelByPlaceOrName, getVenue, insertHotel, listHotels, refreshHotelMetrics, venueAddress } from './repo';
import type { Hotel, HotelProvider } from './types';

export interface LatLng { lat: number; lng: number }
export interface HotelSearchParams {
  venueId?: string | null;
  address?: string | null;
  city?: string | null;
  live?: boolean;
  radiusMeters?: number;
  limit?: number;
  userId?: string | null;
}
export interface HotelSearchResult {
  hotels: Hotel[];
  venueCoords: LatLng | null;
  provider: HotelProvider;
  needsGoogleKey: boolean;
  notice?: string;
}

const UA = 'NomadicAI/0.4';
const FETCH_TIMEOUT_MS = 8000;
const OVERPASS_TIMEOUT_MS = 6000;

/* ---------- geometry ---------- */
export function haversineMiles(a: LatLng, b: LatLng): number {
  const R = 3958.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Rough street-network estimates from straight-line miles (route factor 1.3). */
export const estimateWalkMin = (mi: number) => Math.round((mi * 1.3 * 60) / 3);
export const estimateDriveMin = (mi: number) => Math.round((mi * 1.3 * 60) / 18 + 3);

export const normName = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(the|hotel|by|an?)\b/g, ' ').replace(/\s+/g, ' ').trim();

const round2 = (n: number) => Math.round(n * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);
const mapsUrl = (name: string, address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${address}`)}`;

async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = FETCH_TIMEOUT_MS): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return (await res.json()) as T;
}

/* ---------- Google ---------- */
interface GoogleGeocode { status: string; results: { geometry: { location: LatLng }; formatted_address: string }[] }
async function googleGeocode(address: string, key: string): Promise<LatLng | null> {
  const data = await fetchJson<GoogleGeocode>(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${key}`);
  return data.status === 'OK' && data.results[0] ? data.results[0].geometry.location : null;
}

interface GooglePlace {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  websiteUri?: string;
  nationalPhoneNumber?: string;
}
async function googleNearbyHotels(center: LatLng, radius: number, key: string, limit: number): Promise<GooglePlace[]> {
  const data = await fetchJson<{ places?: GooglePlace[] }>('https://places.googleapis.com/v1/places:searchNearby', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.googleMapsUri,places.websiteUri,places.nationalPhoneNumber',
    },
    body: JSON.stringify({
      includedTypes: ['hotel'],
      maxResultCount: Math.min(limit, 20),
      rankPreference: 'DISTANCE',
      locationRestriction: { circle: { center: { latitude: center.lat, longitude: center.lng }, radius } },
    }),
  });
  return data.places || [];
}

interface DistanceMatrix { status: string; rows: { elements: { status: string; duration?: { value: number }; distance?: { value: number } }[] }[] }
/** Real drive / walk minutes from each hotel to the venue (Distance Matrix, ≤25 origins). */
async function googleTravelTimes(origins: LatLng[], dest: LatLng, key: string, mode: 'driving' | 'walking'): Promise<(number | null)[]> {
  if (!origins.length) return [];
  const o = origins.slice(0, 25).map((p) => `${p.lat},${p.lng}`).join('|');
  const url = `https://maps.googleapis.com/maps/api/distancematrix/json?origins=${encodeURIComponent(o)}&destinations=${dest.lat},${dest.lng}&mode=${mode}${mode === 'driving' ? '&departure_time=now' : ''}&key=${key}`;
  const data = await fetchJson<DistanceMatrix>(url);
  if (data.status !== 'OK') return origins.map(() => null);
  return origins.map((_, i) => {
    const el = data.rows[i]?.elements[0];
    return el && el.status === 'OK' && el.duration ? Math.round(el.duration.value / 60) : null;
  });
}

/* ---------- OpenStreetMap ---------- */
async function nominatimGeocode(address: string): Promise<LatLng | null> {
  const data = await fetchJson<{ lat: string; lon: string }[]>(
    `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(address)}`,
    { headers: { 'User-Agent': UA, Accept: 'application/json' } },
  );
  return data[0] ? { lat: Number(data[0].lat), lng: Number(data[0].lon) } : null;
}

interface OverpassEl { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }
async function overpassHotels(center: LatLng, radius: number): Promise<OverpassEl[]> {
  const q = `[out:json][timeout:5];(node["tourism"="hotel"](around:${radius},${center.lat},${center.lng});way["tourism"="hotel"](around:${radius},${center.lat},${center.lng}););out center tags 60;`;
  const data = await fetchJson<{ elements?: OverpassEl[] }>('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'data=' + encodeURIComponent(q),
  }, OVERPASS_TIMEOUT_MS);
  return (data.elements || []).filter((e) => e.tags?.name);
}
const osmAddress = (t: Record<string, string>, fallbackCity: string | null) => {
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  return [street, t['addr:city'] || fallbackCity, t['addr:state'], t['addr:postcode']].filter(Boolean).join(', ');
};

/* ---------- merge ---------- */
interface LiveHotel {
  place_id: string; name: string; address: string; city: string | null; phone: string | null; website: string | null;
  rating: number | null; review_count: number | null; google_maps_url: string | null; lat: number; lng: number;
  distance_miles: number | null; distance_basis: string; walk_min: number | null; drive_min: number | null; source: string;
}

/** Upsert live hotels: match existing rows by place_id or normalized name; never overwrite road intel. */
async function mergeLive(live: LiveHotel[], db: Hotel[], venueId: string | null, userId: string | null): Promise<Hotel[]> {
  const byName = new Map(db.map((h) => [normName(h.name), h]));
  const byPlace = new Map(db.filter((h) => h.place_id).map((h) => [h.place_id as string, h]));
  const out: Hotel[] = [];
  for (const l of live) {
    let existing = byPlace.get(l.place_id) || byName.get(normName(l.name)) || null;
    if (!existing) existing = await findHotelByPlaceOrName(l.place_id, l.name, l.city);
    const metrics = {
      place_id: l.place_id, rating: l.rating, review_count: l.review_count, lat: l.lat, lng: l.lng,
      distance_miles: l.distance_miles, distance_basis: l.distance_basis, walk_min: l.walk_min, drive_min: l.drive_min,
      website: l.website, phone: l.phone, google_maps_url: l.google_maps_url, last_verified: today(),
    };
    if (existing) {
      // estimated OSM times must not replace real ones already on file
      if (l.distance_basis.startsWith('estimated') && (existing.walk_min != null || existing.drive_min != null)) {
        metrics.walk_min = null; metrics.drive_min = null;
      }
      if (existing.distance_miles != null && l.distance_basis.startsWith('estimated')) metrics.distance_miles = null;
      await refreshHotelMetrics(existing.id, metrics);
      out.push({ ...existing, ...Object.fromEntries(Object.entries(metrics).filter(([, v]) => v != null)) } as Hotel);
    } else {
      const id = `${l.source === 'Google Maps (Places)' ? 'gp' : 'osm'}--${l.place_id.replace(/[^A-Za-z0-9_-]/g, '_')}`;
      out.push(await insertHotel({ id, venue_id: venueId, ...l, last_verified: today(), created_by: userId }, { ignoreIfExists: true }));
    }
  }
  return out;
}

const sortByDistance = (hotels: Hotel[]) =>
  [...hotels].sort((a, b) => (a.walk_min ?? a.drive_min ?? (a.distance_miles ?? 99) * 20) - (b.walk_min ?? b.drive_min ?? (b.distance_miles ?? 99) * 20));

function dedupe(hotels: Hotel[]): Hotel[] {
  const seen = new Set<string>();
  return hotels.filter((h) => {
    const k = h.place_id || normName(h.name);
    if (seen.has(h.id) || seen.has(k)) return false;
    seen.add(h.id); seen.add(k);
    return true;
  });
}

/** "1000 Broadway, Nashville, TN 37203" → "Nashville" when the city is on the parser's list. */
function cityFromAddress(address: string): string | null {
  for (const part of address.split(',').slice(1)) {
    const c = parseCityCell(part.replace(/\b\d{5}(-\d{4})?\b/, ''));
    if (c.known) return c.city;
  }
  return null;
}

/* ---------- public ---------- */
export async function searchHotels(p: HotelSearchParams): Promise<HotelSearchResult> {
  const key = process.env.GOOGLE_MAPS_API_KEY || '';
  const radius = Math.min(Math.max(p.radiusMeters ?? 3000, 300), 15000);
  const limit = Math.min(Math.max(p.limit ?? 20, 1), 40);
  const venue = p.venueId ? await getVenue(p.venueId) : null;
  const address = (p.address || '').trim() || (venue ? venueAddress(venue) : '');
  const city = p.city || venue?.address.city || cityFromAddress(address);
  const customAddress = !!p.address && !venue;

  // 1. DB first: seeded + saved hotels for this venue (or city)
  let dbHotels = venue ? await listHotels({ venueId: venue.id }) : city ? await listHotels({ city }) : [];
  const needsGoogleKey = !key;

  const wantLive = !!address && (!!key || customAddress || !!p.live || dbHotels.length === 0);
  if (!wantLive) {
    return {
      hotels: sortByDistance(dbHotels).slice(0, limit), venueCoords: null, provider: 'seeded_db', needsGoogleKey,
      notice: needsGoogleKey ? 'Showing saved hotels. Add GOOGLE_MAPS_API_KEY for live ratings and real drive/walk times, or request a live lookup (OpenStreetMap).' : undefined,
    };
  }

  // 2. Google Places
  if (key) {
    try {
      const center = await googleGeocode(address, key);
      if (!center) throw new Error('Address not found by Google Geocoding');
      const places = (await googleNearbyHotels(center, radius, key, limit)).filter((pl) => pl.location && pl.displayName?.text);
      const origins = places.map((pl) => ({ lat: pl.location!.latitude, lng: pl.location!.longitude }));
      const [drive, walk] = await Promise.all([
        googleTravelTimes(origins, center, key, 'driving').catch(() => origins.map(() => null)),
        googleTravelTimes(origins, center, key, 'walking').catch(() => origins.map(() => null)),
      ]);
      const live: LiveHotel[] = places.map((pl, i) => {
        const loc = origins[i];
        const addr = pl.formattedAddress || '';
        return {
          place_id: pl.id, name: pl.displayName!.text, address: addr, city, phone: pl.nationalPhoneNumber ?? null,
          website: pl.websiteUri ?? null, rating: pl.rating ?? null, review_count: pl.userRatingCount ?? null,
          google_maps_url: pl.googleMapsUri ?? mapsUrl(pl.displayName!.text, addr), lat: loc.lat, lng: loc.lng,
          distance_miles: round2(haversineMiles(center, loc)), distance_basis: 'straight_line_google_geocode',
          walk_min: walk[i] ?? null, drive_min: drive[i] ?? null, source: 'Google Maps (Places)',
        };
      });
      const merged = await mergeLive(live, dbHotels, venue?.id ?? null, p.userId ?? null);
      const mergedIds = new Set(merged.map((h) => h.id));
      dbHotels = dbHotels.filter((h) => !mergedIds.has(h.id));
      return { hotels: dedupe(sortByDistance([...merged, ...dbHotels])).slice(0, limit), venueCoords: center, provider: 'google_places', needsGoogleKey: false };
    } catch (e) {
      return {
        hotels: sortByDistance(dbHotels).slice(0, limit), venueCoords: null, provider: 'seeded_db', needsGoogleKey: false,
        notice: `Google lookup failed (${e instanceof Error ? e.message : 'error'}); showing saved hotels.`,
      };
    }
  }

  // 3. OpenStreetMap fallback (no key)
  let center: LatLng | null = null;
  try {
    center = await nominatimGeocode(address);
  } catch (e) {
    return {
      hotels: sortByDistance(dbHotels).slice(0, limit), venueCoords: null, provider: 'seeded_db', needsGoogleKey,
      notice: `Address lookup (OpenStreetMap) failed: ${e instanceof Error ? e.message : 'error'}. Showing saved hotels.`,
    };
  }
  if (!center) {
    return { hotels: sortByDistance(dbHotels).slice(0, limit), venueCoords: null, provider: 'seeded_db', needsGoogleKey, notice: 'Address not found on OpenStreetMap. Try a fuller street address.' };
  }
  let elements: OverpassEl[] = [];
  let notice: string | undefined;
  try {
    elements = await overpassHotels(center, radius);
  } catch {
    notice = 'OpenStreetMap hotel search is slow or rate-limited right now; showing saved hotels only. Try again in a minute.';
  }
  const live: LiveHotel[] = elements.slice(0, limit).map((el) => {
    const loc = { lat: el.lat ?? el.center!.lat, lng: el.lon ?? el.center!.lon };
    const t = el.tags || {};
    const mi = round2(haversineMiles(center!, loc));
    const addr = osmAddress(t, city) || `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`;
    return {
      place_id: `osm:${el.type}/${el.id}`, name: t.name, address: addr, city: t['addr:city'] || city,
      phone: t.phone || t['contact:phone'] || null, website: t.website || t['contact:website'] || null, rating: null, review_count: null,
      google_maps_url: mapsUrl(t.name, addr), lat: loc.lat, lng: loc.lng, distance_miles: mi,
      distance_basis: 'estimated_from_straight_line_osm', walk_min: estimateWalkMin(mi), drive_min: estimateDriveMin(mi),
      source: 'OpenStreetMap (Overpass)',
    };
  });
  const merged = live.length ? await mergeLive(live, dbHotels, venue?.id ?? null, p.userId ?? null) : [];
  const mergedIds = new Set(merged.map((h) => h.id));
  // DB hotels with coordinates get a fresh straight-line distance to this address
  const rest = dbHotels.filter((h) => !mergedIds.has(h.id)).map((h) =>
    h.lat != null && h.lng != null && customAddress ? { ...h, distance_miles: round2(haversineMiles(center!, { lat: h.lat, lng: h.lng })) } : h);
  return {
    hotels: dedupe(sortByDistance([...merged, ...rest])).slice(0, limit), venueCoords: center,
    provider: live.length ? 'openstreetmap' : 'seeded_db', needsGoogleKey,
    notice: notice || 'Live results from OpenStreetMap: walk/drive minutes are estimates. Add GOOGLE_MAPS_API_KEY for ratings and real travel times.',
  };
}
