/* Sample tour for new / demo accounts. People and schedule are fictional; hotels are real seeded rows. */
import { createBag, createMember, createStops, createTour, listHotels, updateTour } from './repo';
import type { StopInput } from './repo';
import type { Tour } from './types';

const CREW = [
  { party_number: 'P01', name: 'Sam Rivera', role: 'Tour manager', room_type: 'King', special_requests: 'Near elevator' },
  { party_number: 'P02', name: 'Jordan Okafor', role: 'Production manager', room_type: 'King', sleep_window: '04:00-12:00' },
  { party_number: 'P03', name: 'Casey Lin', role: 'FOH engineer', room_type: 'Two queens', share_with: 'P04', sleep_window: '03:00-11:00' },
  { party_number: 'P04', name: 'Riley Brooks', role: 'Lighting director', room_type: 'Two queens', share_with: 'P03', sleep_window: '03:00-11:00' },
  { party_number: 'P05', name: 'Morgan Diaz', role: 'Bus driver', room_type: 'King', sleep_window: '09:00-17:00', special_requests: 'Day room on arrival; blackout curtains' },
  { party_number: 'P06', name: 'Avery Patel', role: 'Merch', room_type: 'King', special_requests: 'Late checkout' },
];
const BAGS_PER = { P01: 2, P02: 1, P03: 1, P04: 1, P05: 2, P06: 1 } as Record<string, number>;

const ROUTING: (StopInput & { venue_id: string })[] = [
  { date_iso: '2027-02-11', city: 'Chicago', region: 'IL', venue_id: 'united-center', day_type: 'show', travel_mode: 'bus', load_in_time: '08:00', show_time: '20:30', load_out_time: '23:30' },
  { date_iso: '2027-02-13', city: 'St. Louis', region: 'MO', venue_id: 'enterprise-center', day_type: 'show', travel_mode: 'bus', load_in_time: '09:00', show_time: '20:00', load_out_time: '23:00', notes: 'Night 1 of 2 — stay on the same hotel' },
  { date_iso: '2027-02-14', city: 'St. Louis', region: 'MO', venue_id: 'enterprise-center', day_type: 'show', travel_mode: 'bus', load_in_time: '12:00', show_time: '20:00', load_out_time: '23:45', notes: 'Night 2 of 2' },
  { date_iso: '2027-02-16', city: 'Nashville', region: 'TN', venue_id: 'bridgestone-arena', day_type: 'show', travel_mode: 'bus', load_in_time: '08:00', show_time: '20:30', load_out_time: '23:30' },
  { date_iso: '2027-02-19', city: 'Austin', region: 'TX', venue_id: 'moody-center', day_type: 'show', travel_mode: 'bus', load_in_time: '09:00', show_time: '20:00', load_out_time: '23:30' },
];

export async function createSampleTourForUser(userId: string): Promise<Tour> {
  const tour = await createTour(userId, {
    name: 'Halyard Lights — Midwest Run',
    artist_or_group: 'Halyard Lights',
    profile: 'touring',
    folio_rule: 'master_room_tax',
    daytime_sleep: { enabled: true, window: '03:00-11:00', no_housekeeping: true, blackout: true, quiet_high_floor: true, notes: 'Overnight load-outs; crew sleeps days.' },
  });
  const stops: StopInput[] = [];
  for (const r of ROUTING) {
    const hotels = await listHotels({ venueId: r.venue_id, limit: 3 });
    const ids = hotels.map((h) => h.id);
    stops.push({ ...r, shortlisted_hotel_ids: ids, selected_hotel_id: ids[0] ?? null });
  }
  await createStops(tour.id, stops, { replace: true });
  const members = [];
  for (const c of CREW) members.push(await createMember(tour.id, c));
  for (const m of members) {
    const n = BAGS_PER[m.party_number] || 1;
    for (let i = 0; i < n; i++) await createBag(tour.id, { member_id: m.id, label: i === 0 ? 'Suitcase' : 'Work case', status: 'tagged' });
  }
  return updateTour(tour, {}); // bump updated_at after children
}
