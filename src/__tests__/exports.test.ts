import { describe, expect, it } from 'vitest';
import venuesJson from '../../docs/venues/venues.json';
import {
  buildLyftLink, buildRunnerLinks, buildStays, buildUberLink, cell, generateBagListCsv, generateGroupBlockEmail,
  generateRoomingCsv, generateTourMarkdown, slug, toCsv,
} from '@/lib/exports';
import { parseCsv } from '@/lib/parser';
import { FOLIO_LABEL } from '@/lib/mappers';
import type { Venue } from '@/lib/types';
import { ALL_YES, bag, hotel, member, stop, tour } from './fixtures';

const BOM = '﻿';
const VENUES = Object.fromEntries((venuesJson as unknown as Venue[]).map((v) => [v.id, v]));
const rowsOf = (csv: string) => parseCsv(csv);
const headerIndex = (rows: string[][]) => rows.findIndex((r) => r[0] === 'stop_date');

const H1 = hotel('h1', { ...ALL_YES, rate_usd: 189, late_checkout_time: '14:00' }, { name: 'The Loop Hotel', walk_min: 8 });
const H2 = hotel('h2', {}, { name: 'Arch View Inn', city: 'St. Louis' });
const HOTELS = { h1: H1, h2: H2 };
const STOPS = [
  stop('s1', { sort_order: 0, date_iso: '2027-02-11', selected_hotel_id: 'h1', shortlisted_hotel_ids: ['h1'] }),
  stop('s2', { sort_order: 1, date_iso: '2027-02-12', day_type: 'travel', venue_id: null, venue_name: null, city: 'Somewhere', region: 'IA' }),
  stop('s3', { sort_order: 2, date_iso: '2027-02-13', city: 'St. Louis', region: 'MO', venue_id: 'enterprise-center', venue_name: 'Enterprise Center', selected_hotel_id: 'h2' }),
  stop('s4', { sort_order: 3, date_iso: '2027-02-14', city: 'St. Louis', region: 'MO', venue_id: 'enterprise-center', venue_name: 'Enterprise Center', selected_hotel_id: 'h2' }),
];
const MEMBERS = [
  member('m2', 'P02', 'Jordan "JJ" Okafor', { role: 'PM, production', sleep_window: '04:00-12:00', folio_type: 'individual' }),
  member('m1', 'P01', 'Zoë Rivera', { role: 'Tour manager', special_requests: 'Near elevator' }),
  member('m3', 'P03', '=HYPERLINK("x")', { room_type: 'Two queens', share_with: 'P04' }),
  member('m4', 'P04', 'Riley Brooks', { room_type: 'Two queens', share_with: 'P03' }),
];
const BAGS = [bag('b2', 'P01', 'P01-02', { member_id: 'm1' }), bag('b1', 'P01', 'P01-01', { member_id: 'm1' }), bag('b3', 'P02', 'P02-01', { status: 'delivered' })];

describe('CSV primitives', () => {
  it('toCsv adds a UTF-8 BOM and CRLF line endings', () => {
    const csv = toCsv([['a', 'b'], ['c', 'd']]);
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv).toBe(`${BOM}a,b\r\nc,d\r\n`);
  });
  it('quotes commas, quotes, newlines and edge whitespace', () => {
    expect(cell('a,b')).toBe('"a,b"');
    expect(cell('say "hi"')).toBe('"say ""hi"""');
    expect(cell('two\nlines')).toBe('"two\nlines"');
    expect(cell(' padded ')).toBe('" padded "');
    expect(cell(null)).toBe('');
    expect(cell(undefined)).toBe('');
    expect(cell(42)).toBe('42');
  });
  it('neutralizes spreadsheet formula injection but keeps negative numbers', () => {
    expect(cell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(cell('+1 call me')).toBe("'+1 call me");
    expect(cell('@cmd')).toBe("'@cmd");
    expect(cell('-5')).toBe('-5');
  });
  it('slug', () => {
    expect(slug('Halyard Lights — Midwest Run!')).toBe('halyard-lights-midwest-run');
    expect(slug('')).toBe('trip');
  });
});

describe('buildStays', () => {
  it('merges consecutive nights at the same hotel', () => {
    const stays = buildStays(STOPS);
    expect(stays.map((s) => [s.hotel_id, s.check_in, s.check_out, s.stops.length])).toEqual([
      ['h1', '2027-02-11', '2027-02-12', 1],
      [null, '2027-02-12', '2027-02-13', 1],
      ['h2', '2027-02-13', '2027-02-15', 2],
    ]);
  });
  it('end_date_iso extends a stay', () => {
    const [s] = buildStays([stop('r', { date_iso: '2027-03-03', end_date_iso: '2027-03-05' })]);
    expect(s.check_out).toBe('2027-03-06');
  });
});

describe('Rooming CSV', () => {
  const t = tour({ daytime_sleep: { enabled: true, window: '03:00-11:00', no_housekeeping: true, blackout: true, quiet_high_floor: true } });
  const csv = generateRoomingCsv(t, STOPS, MEMBERS, HOTELS, BAGS);
  const rows = rowsOf(csv);
  const hi = headerIndex(rows);
  const header = rows[hi];
  const data = rows.slice(hi + 1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));

  it('starts with a UTF-8 BOM and uses CRLF', () => {
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv).toContain('\r\n');
    expect(csv.split('\r\n').every((line) => !line.includes('\n'))).toBe(true); // no bare LFs
  });

  it('has the preamble: name, artist, folio rule, daytime sleep pack, export-only note', () => {
    expect(rows[0]).toEqual(['Nomadic AI rooming list', 'Test Run']);
    expect(rows.find((r) => r[0] === 'Artist / group')?.[1]).toBe('The Testers');
    expect(rows.find((r) => r[0] === 'Default folio rule')?.[1]).toBe(FOLIO_LABEL.master_room_tax);
    expect(rows.find((r) => r[0] === 'Daytime sleep pack')?.[1]).toBe('Sleep 03:00-11:00; no housekeeping / DND; blackout curtains; quiet high floor');
    expect(rows.find((r) => r[0] === 'Export only')?.[1]).toMatch(/Nothing booked/);
  });

  it('one row per guest per stay, travel days without a hotel skipped, guests sorted by party #', () => {
    // stays: h1 (s1), h2 (s3+s4); s2 is a travel day with no hotel
    expect(data).toHaveLength(2 * MEMBERS.length);
    expect(data.slice(0, 4).map((d) => d.party_number)).toEqual(['P01', 'P02', 'P03', 'P04']);
    expect(data[0]).toMatchObject({ stop_date: '2027-02-11', city: 'Chicago, IL', hotel: 'The Loop Hotel', check_in: '2027-02-11', check_out: '2027-02-12' });
    expect(data[4]).toMatchObject({ stop_date: '2027-02-13', hotel: 'Arch View Inn', check_in: '2027-02-13', check_out: '2027-02-15' });
  });

  it('applies folio rules per guest', () => {
    const p1 = data.find((d) => d.party_number === 'P01')!;
    const p2 = data.find((d) => d.party_number === 'P02')!;
    expect(p1.folio).toBe('master_room_tax');
    expect(p1.billing).toBe(FOLIO_LABEL.master_room_tax);
    expect(p2.folio).toBe('individual');
    expect(p2.billing).toBe(FOLIO_LABEL.individual);
  });

  it('daytime sleep pack adds DND, blackout and quiet floor requests; personal window wins', () => {
    const p1 = data.find((d) => d.party_number === 'P01')!;
    const p2 = data.find((d) => d.party_number === 'P02')!;
    expect(p1.sleep_window).toBe('03:00-11:00');
    expect(p1.requests).toBe('Daytime sleeper 03:00-11:00; No housekeeping / DND; Blackout curtains; Quiet high floor away from elevators / ice; Near elevator');
    expect(p2.sleep_window).toBe('04:00-12:00');
    expect(p2.requests).toMatch(/^Daytime sleeper 04:00-12:00/);
  });

  it('without the pack, only guests with a sleep window get sleep requests', () => {
    const plain = rowsOf(generateRoomingCsv(tour(), STOPS.slice(0, 1), MEMBERS, HOTELS));
    const h = headerIndex(plain);
    const reqCol = plain[h].indexOf('requests');
    const byParty = Object.fromEntries(plain.slice(h + 1).map((r) => [r[3], r[reqCol]]));
    expect(byParty.P01).toBe('Near elevator');
    expect(byParty.P02).toMatch(/Daytime sleeper 04:00-12:00; No housekeeping/);
    expect(byParty.P04).toBe('');
    expect(plain.some((r) => r[0] === 'Daytime sleep pack')).toBe(false);
  });

  it('lists bag tags (sorted by bag order) and counts per guest', () => {
    const p1 = data.find((d) => d.party_number === 'P01')!;
    const p2 = data.find((d) => d.party_number === 'P02')!;
    expect(p1.bag_tags).toBe('P01-02; P01-01');
    expect(p1.bag_count).toBe('2');
    expect(p2.bag_tags).toBe('P02-01'); // matched by party number when member_id is null
  });

  it('quotes and escapes names with quotes / commas and neutralizes formulas', () => {
    expect(csv).toContain('"Jordan ""JJ"" Okafor"');
    expect(csv).toContain('"PM, production"');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(data.find((d) => d.party_number === 'P02')!.guest_name).toBe('Jordan "JJ" Okafor');
    expect(csv).toContain('Zoë Rivera');
  });

  it('clamps member check-in / check-out dates into the stay', () => {
    const m = member('mx', 'P09', 'Late Joiner', { check_in_date: '2027-02-14', check_out_date: '2027-03-01' });
    const r = rowsOf(generateRoomingCsv(tour(), STOPS.slice(2), [m], HOTELS));
    const h = headerIndex(r);
    const row = Object.fromEntries(r[h].map((k, i) => [k, r[h + 1][i]]));
    expect(row.check_in).toBe('2027-02-14');
    expect(row.check_out).toBe('2027-02-15');
  });

  it('notes when nobody has been added yet', () => {
    expect(generateRoomingCsv(tour(), STOPS, [], HOTELS)).toContain('No party members added yet');
  });
});

describe('Hotel Bag-to-Room CSV', () => {
  const members = MEMBERS.map((m) => (m.id === 'm1' ? { ...m, room_number: '1204' } : m));
  const csv = generateBagListCsv(tour(), BAGS, members, H1);
  const rows = rowsOf(csv);

  it('BOM, title and hotel rows', () => {
    expect(csv.startsWith(BOM)).toBe(true);
    expect(rows[0]).toEqual(['Nomadic AI hotel bag list', 'Test Run']);
    expect(rows[1]).toEqual(['Hotel', 'The Loop Hotel']);
  });

  it('Tag → Party # → Guest → Room # → Status, sorted by tag', () => {
    const h = rows.findIndex((r) => r[0] === 'tag');
    expect(rows[h]).toEqual(['tag', 'party_number', 'guest_name', 'room_number', 'status', 'label', 'notes']);
    expect(rows.slice(h + 1, h + 4).map((r) => r.slice(0, 5))).toEqual([
      ['P01-01', 'P01', 'Zoë Rivera', '1204', 'tagged'],
      ['P01-02', 'P01', 'Zoë Rivera', '1204', 'tagged'],
      ['P02-01', 'P02', 'Jordan "JJ" Okafor', '', 'delivered'],
    ]);
  });

  it('totals row counts delivered and missing', () => {
    expect(rows[rows.length - 1]).toEqual(['Total bags', '3', 'Delivered', '1', 'Missing', '0']);
  });

  it('bag room number overrides the guest room number', () => {
    const r = rowsOf(generateBagListCsv(tour(), [bag('b', 'P01', 'X1', { member_id: 'm1', room_number: '777' })], members));
    expect(r.find((x) => x[0] === 'X1')?.[3]).toBe('777');
    expect(r.some((x) => x[0] === 'Hotel')).toBe(false);
  });
});

describe('Tour Markdown export', () => {
  const t = tour({ daytime_sleep: { enabled: true, window: '03:00-11:00' } });
  const md = generateTourMarkdown(t, STOPS, HOTELS, MEMBERS, VENUES);

  it('has title, summary and routing table', () => {
    expect(md.startsWith('# Test Run — The Testers')).toBe(true);
    expect(md).toContain(`4 stops · 4 people · Folio: ${FOLIO_LABEL.master_room_tax}`);
    expect(md).toContain('Daytime sleep pack on (03:00-11:00).');
    expect(md).toContain('| Date | City | Base | Day | Travel | Hotel |');
    expect(md).toMatch(/\| Chicago, IL \| United Center \| Show day \| Bus \| The Loop Hotel \|/);
  });

  it('per-stop hotel section with score, confidence and stay facts', () => {
    expect(md).toContain('**The Loop Hotel**');
    expect(md).toMatch(/Score \d+\/100 · (High|Medium|Low) confidence/);
    expect(md).toContain('Rate: $189/night');
    expect(md).toContain('- Late checkout: Confirmed until 14:00');
  });

  it('lists unverified facts as a call-and-confirm checklist', () => {
    expect(md).toContain('### Unverified — call & confirm');
    expect(md).toContain('- [ ] Are day rooms available, and from what time?');
  });

  it('stops without a hotel say so; custom bases are labeled', () => {
    expect(md).toContain('No hotel selected for this stop yet.');
    expect(md).toContain('Intel not in dataset yet for this base.');
  });

  it('includes the desk checklist and a rooming table', () => {
    expect(md).toContain('### Confirm with the desk');
    expect(md).toContain('Blackout curtains for');
    expect(md).toContain('| Party # | Name | Role | Room | Share | Folio | Sleep |');
    expect(md).toMatch(/\| P01 \| Zoë Rivera \| Tour manager \|/);
    expect(md.trim().endsWith('_Prepared with Nomadic AI · export only, nothing booked._')).toBe(true);
  });

  it('uses profile terms (film → Call / Shoot / Wrap)', () => {
    const film = generateTourMarkdown(tour({ profile: 'film_production' }), STOPS.slice(0, 1), HOTELS, []);
    expect(film).toContain('- Call: 08:00');
    expect(film).toContain('- Shoot: 20:30');
    expect(film).toContain('- Wrap: 23:30');
  });
});

describe('Group Block Request email', () => {
  const t = tour({ daytime_sleep: { enabled: true, window: '03:00-11:00' } });
  const s = stop('s3', { date_iso: '2027-02-13', end_date_iso: '2027-02-14', city: 'St. Louis', region: 'MO', venue_name: 'Enterprise Center' });
  const e = generateGroupBlockEmail(t, s, H2, MEMBERS, { to: 'sales@hotel.example', senderName: 'Sam, TM' });

  it('counts nights and rooms; shared rooms count once', () => {
    expect(e.nights).toBe(2);
    expect(e.rooms).toBe(3); // P03 + P04 share
    expect(e.body).toContain('  - 2 × King');
    expect(e.body).toContain('  - 1 × Two queens');
  });

  it('subject and body carry the dates, hotel, billing and sign-off', () => {
    expect(e.subject).toMatch(/^Group block request: Test Run — 3 rooms, .*\(St\. Louis, MO\)$/);
    expect(e.body).toContain('Hello Arch View Inn Group Sales team,');
    expect(e.body).toContain('Check-in: ');
    expect(e.body).toContain('(2027-02-13)');
    expect(e.body).toContain('(2027-02-15)');
    expect(e.body).toContain('for our show at Enterprise Center');
    expect(e.body).toContain(`Billing: ${FOLIO_LABEL.master_room_tax}.`);
    expect(e.body).toMatch(/Daytime sleepers \(4\)/);
    expect(e.body).toContain('Is late checkout available, and until what time?');
    expect(e.body.trim().endsWith('Sam, TM')).toBe(true);
  });

  it('mailto: link encodes recipient, subject and body', () => {
    expect(e.mailtoUrl.startsWith('mailto:sales%40hotel.example?subject=')).toBe(true);
    const u = new URL(e.mailtoUrl);
    expect(u.searchParams.get('subject')).toBe(e.subject);
    expect(u.searchParams.get('body')).toBe(e.body);
    expect(e.mailtoUrl).not.toContain(' ');
  });

  it('works without a hotel or recipient', () => {
    const x = generateGroupBlockEmail(tour(), stop('s'), null, []);
    expect(x.mailtoUrl.startsWith('mailto:?subject=')).toBe(true);
    expect(x.body).toContain('group block at your property');
    expect(x.body).toContain('Group nightly rate + tax, and the cutoff date.');
  });
});

describe('ride deep links', () => {
  it('Uber: pickup + dropoff + nickname', () => {
    const url = buildUberLink({ pickupAddress: '1 Hotel Way, Chicago', dropoffAddress: '1901 W Madison St, Chicago, IL', dropoffNickname: 'United Center' });
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe('https://m.uber.com/ul/');
    expect(u.searchParams.get('action')).toBe('setPickup');
    expect(u.searchParams.get('pickup[formatted_address]')).toBe('1 Hotel Way, Chicago');
    expect(u.searchParams.get('dropoff[formatted_address]')).toBe('1901 W Madison St, Chicago, IL');
    expect(u.searchParams.get('dropoff[nickname]')).toBe('United Center');
  });
  it('Uber: no pickup → my_location', () => {
    const u = new URL(buildUberLink({ dropoffAddress: 'X & Y' }));
    expect(u.searchParams.get('pickup')).toBe('my_location');
    expect(u.searchParams.get('dropoff[formatted_address]')).toBe('X & Y');
    expect(u.searchParams.has('dropoff[nickname]')).toBe(false);
  });
  it('Lyft: pickup optional, destination set', () => {
    const u = new URL(buildLyftLink({ pickupAddress: 'A St', dropoffAddress: 'B Ave #2' }));
    expect(u.origin + u.pathname).toBe('https://ride.lyft.com/ridetype');
    expect(u.searchParams.get('id')).toBe('lyft');
    expect(u.searchParams.get('pickup[address]')).toBe('A St');
    expect(u.searchParams.get('destination[address]')).toBe('B Ave #2');
    expect(new URL(buildLyftLink({ dropoffAddress: 'B' })).searchParams.has('pickup[address]')).toBe(false);
  });
});

describe('runner handoff links', () => {
  const r = buildRunnerLinks({ deliveryAddress: 'Room 1204, The Loop Hotel', items: [' Throat coat tea ', '', 'AA batteries & tape'] });
  it('Instacart / Walmart search all cleaned items', () => {
    expect(new URL(r.instacartUrl).searchParams.get('k')).toBe('Throat coat tea, AA batteries & tape');
    expect(r.instacartUrl.startsWith('https://www.instacart.com/store/s?k=')).toBe(true);
    expect(new URL(r.walmartUrl).searchParams.get('q')).toBe('Throat coat tea, AA batteries & tape');
    expect(r.walmartUrl.startsWith('https://www.walmart.com/search?q=')).toBe(true);
  });
  it('Uber Direct / Eats searches the first item', () => {
    expect(r.uberDirectUrl.startsWith('https://www.ubereats.com/search?q=')).toBe(true);
    expect(new URL(r.uberDirectUrl).searchParams.get('q')).toBe('Throat coat tea');
  });
  it('front desk note includes address and items', () => {
    expect(r.frontDeskNote).toContain('Room 1204, The Loop Hotel');
    expect(r.frontDeskNote).toContain('Items: Throat coat tea; AA batteries & tape.');
  });
  it('caps at 40 items', () => {
    const many = buildRunnerLinks({ deliveryAddress: 'x', items: Array.from({ length: 50 }, (_, i) => `item${i}`) });
    expect(new URL(many.walmartUrl).searchParams.get('q')!.split(', ')).toHaveLength(40);
  });
});
