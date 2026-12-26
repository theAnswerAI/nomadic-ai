/* Shared test fixtures: plain objects, no DB. */
import { BLANK_INTEL } from '@/lib/mappers';
import type { BagItem, Hotel, PartyMember, RoadIntel, Tour, TourStop } from '@/lib/types';

export function hotel(id: string, intel: Partial<RoadIntel> = {}, extra: Partial<Hotel> = {}): Hotel {
  return {
    id, venue_id: 'united-center', place_id: null, name: `Hotel ${id}`, address: `${id} Main St, Chicago, IL`, city: 'Chicago',
    phone: null, website: null, rating: null, review_count: null, google_maps_url: null, lat: null, lng: null,
    distance_miles: null, distance_basis: null, walk_min: null, drive_min: null, source: 'test', last_verified: null,
    road_intel: { ...BLANK_INTEL, ...intel }, created_by: null, updated_at: '2027-01-01T00:00:00.000Z', ...extra,
  };
}

export const ALL_YES: Partial<RoadIntel> = {
  bus_parking: 'yes', day_rooms: 'yes', quiet_floors: 'yes', early_checkin: 'yes', late_checkout: 'yes',
  late_food: 'yes', laundry: 'yes', shopping: 'yes',
};
export const ALL_NO: Partial<RoadIntel> = {
  bus_parking: 'no', day_rooms: 'no', quiet_floors: 'no', early_checkin: 'no', late_checkout: 'no',
  late_food: 'no', laundry: 'no', shopping: 'no',
};

export function tour(extra: Partial<Tour> = {}): Tour {
  return {
    id: 't1', user_id: 'u1', name: 'Test Run', artist_or_group: 'The Testers', profile: 'touring', folio_rule: 'master_room_tax',
    daytime_sleep: {}, share_token: null, share_enabled: false, created_at: '2027-01-01T00:00:00.000Z', updated_at: '2027-01-01T00:00:00.000Z',
    ...extra,
  };
}

export function stop(id: string, extra: Partial<TourStop> = {}): TourStop {
  return {
    id, tour_id: 't1', sort_order: 0, date_iso: '2027-02-11', end_date_iso: null, city: 'Chicago', region: 'IL',
    venue_id: 'united-center', venue_name: 'United Center', venue_address: '1901 W Madison St, Chicago, IL, 60612',
    day_type: 'show', travel_mode: 'bus', load_in_time: '08:00', show_time: '20:30', load_out_time: '23:30',
    selected_hotel_id: null, shortlisted_hotel_ids: [], notes: null, ...extra,
  };
}

export function member(id: string, party: string, name: string, extra: Partial<PartyMember> = {}): PartyMember {
  return {
    id, tour_id: 't1', party_number: party, name, role: null, room_type: 'King', share_with: null, folio_type: 'master_room_tax',
    sleep_window: null, special_requests: null, room_number: null, check_in_date: null, check_out_date: null, ...extra,
  };
}

export function bag(id: string, party: string, tag: string, extra: Partial<BagItem> = {}): BagItem {
  return { id, tour_id: 't1', member_id: null, party_number: party, tag_code: tag, label: null, status: 'tagged', room_number: null, notes: null, ...extra };
}
