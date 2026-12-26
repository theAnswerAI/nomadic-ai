import { describe, expect, it } from 'vitest';
import venuesJson from '../../docs/venues/venues.json';
import { classifyMode, classifyType, looksLikeCsv, normTime, parseCsv, parseCityCell, parseRouting } from '@/lib/parser';
import type { Venue } from '@/lib/types';

const VENUES = venuesJson as unknown as Venue[];
const REF = '2027-01-15';
const parse = (text: string, opts: Parameters<typeof parseRouting>[2] = {}) => parseRouting(text, VENUES, { refDate: REF, ...opts });

describe('seeded venue dataset', () => {
  it('has the 13 sourced venues', () => {
    expect(VENUES).toHaveLength(13);
  });
});

describe('tab-separated text', () => {
  const r = parse('Feb 11\tChicago, IL\tUnited Center\tShow\tBus\nFeb 12\tSt. Louis, MO\tEnterprise Center\tShow');
  it('reads each line as a stop with dates, cities and matched venues', () => {
    expect(r.format).toBe('text');
    expect(r.stops.map((s) => [s.date_iso, s.city, s.region, s.venue_id])).toEqual([
      ['2027-02-11', 'Chicago', 'IL', 'united-center'],
      ['2027-02-12', 'St. Louis', 'MO', 'enterprise-center'],
    ]);
    expect(r.counts).toMatchObject({ total: 2, matched: 2, needs_look: 0 });
  });
  it('a bus mentioned once rides with the whole run', () => {
    expect(r.stops.map((s) => s.travel_mode)).toEqual(['bus', 'bus']);
  });
  it('fills the venue address from the dataset', () => {
    expect(r.stops[0].venue_name).toBe('United Center');
    expect(r.stops[0].venue_address).toMatch(/Chicago, IL/);
  });
});

describe('pipe-separated text', () => {
  const r = parse('Spring Run\n3/1 | Nashville, TN | Ryman Auditorium | show | load-in 9:00 | show 8pm\n3/2 | Nashville | Day off\n3/3 | Austin TX | Moody Center | Show | Fly');
  it('uses a leading line with no date / city as the tour name', () => {
    expect(r.name).toBe('Spring Run');
    expect(r.stops).toHaveLength(3);
  });
  it('parses times into 24h', () => {
    expect(r.stops[0].load_in_time).toBe('09:00');
    expect(r.stops[0].show_time).toBe('20:00');
  });
  it('day types and travel modes', () => {
    expect(r.stops.map((s) => s.day_type)).toEqual(['show', 'off', 'show']);
    expect(r.stops[2].travel_mode).toBe('fly');
    expect(r.stops[0].travel_mode).toBe('none');
  });
  it('a city with several venues asks which one', () => {
    expect(r.stops[1].venue_match).toBe('choose');
    expect(r.stops[1].venue_id).toBeNull();
    expect(r.stops[1].venue_candidates).toEqual(['bridgestone-arena', 'ryman-auditorium']);
    expect(r.stops[1].warnings).toContain('Several venues in Nashville: pick one');
  });
});

describe('comma CSV with headers', () => {
  const csv = 'date,city,state,venue,type,travel\n2027-02-11,Chicago,IL,United Center,show,bus\n2027-02-12,Denver,CO,Mission Ballroom,show,drive';
  it('is detected as CSV', () => {
    expect(looksLikeCsv(csv)).toBe(true);
    expect(parse(csv).format).toBe('csv');
  });
  it('maps columns and matches known venues', () => {
    const r = parse(csv);
    expect(r.stops[0]).toMatchObject({ date_iso: '2027-02-11', city: 'Chicago', region: 'IL', venue_id: 'united-center', venue_match: 'matched', day_type: 'show', travel_mode: 'bus' });
  });
  it('venues outside the dataset become custom bases with "intel unknown"', () => {
    const s = parse(csv).stops[1];
    expect(s).toMatchObject({ city: 'Denver', region: 'CO', venue_id: null, venue_name: 'Mission Ballroom', venue_match: 'custom', travel_mode: 'drive' });
    expect(s.warnings.join(' ')).toMatch(/not in the venue dataset yet/);
    expect(parse(csv).counts).toMatchObject({ matched: 1, custom: 1 });
  });
  it('handles TSV, BOM, quoted cells and CRLF', () => {
    const tsv = '﻿Date\tCity\tVenue\tNotes\r\n2027-03-03\tSeattle, WA\tClimate Pledge Arena\t"Load-in 10:00, doors 18:30"\r\n';
    const r = parse(tsv);
    expect(r.format).toBe('csv');
    expect(r.stops[0]).toMatchObject({ date_iso: '2027-03-03', city: 'Seattle', region: 'WA', venue_id: 'climate-pledge-arena', load_in_time: '10:00' });
  });
  it('parseCsv handles escaped quotes and embedded newlines', () => {
    expect(parseCsv('a,b\n"x ""y""","line1\nline2"')).toEqual([['a', 'b'], ['x "y"', 'line1\nline2']]);
  });
  it('a "call" column reads as a work day for film', () => {
    const r = parse('call,date,city,location\n06:00,2027-04-01,Austin,Zilker Park', { profile: 'film_production' });
    expect(r.stops[0]).toMatchObject({ day_type: 'work', load_in_time: '06:00', venue_match: 'custom', venue_name: 'Zilker Park' });
  });
});

describe('dash-separated text', () => {
  const r = parse('Fri Feb 11 - Chicago - United Center\nSat Feb 12 - Travel day - drive\nSun Feb 13 - Nashville');
  it('splits on dashes and finds dates / venues', () => {
    expect(r.stops.map((s) => s.date_iso)).toEqual(['2027-02-11', '2027-02-12', '2027-02-13']);
    expect(r.stops[0].venue_id).toBe('united-center');
  });
  it('a matched venue with no type is a guessed show day', () => {
    expect(r.stops[0].day_type).toBe('show');
    expect(r.stops[0].day_type_guessed).toBe(true);
    expect(r.stops[0].warnings).toContain('Day type guessed');
  });
  it('travel day with drive', () => {
    expect(r.stops[1]).toMatchObject({ day_type: 'travel', travel_mode: 'drive', day_type_guessed: false });
  });
});

describe('date ranges', () => {
  const r = parse('Mar 3-5 | Seattle, WA | Climate Pledge Arena | event\nApr 28 - May 2 | Los Angeles | Hollywood Bowl', { profile: 'convention' });
  it('same-month range', () => {
    expect(r.stops[0]).toMatchObject({ date_iso: '2027-03-03', end_date_iso: '2027-03-05', day_type: 'event' });
  });
  it('cross-month range', () => {
    expect(r.stops[1]).toMatchObject({ date_iso: '2027-04-28', end_date_iso: '2027-05-02' });
  });
  it('profile sets the default day type (convention → event)', () => {
    expect(r.stops[1]).toMatchObject({ day_type: 'event', day_type_guessed: true });
  });
  it('"Hollywood Bowl" matches the venue instead of the city alias "Hollywood"', () => {
    expect(r.stops[1]).toMatchObject({ venue_id: 'hollywood-bowl', city: 'Los Angeles', region: 'CA' });
  });
  it('years roll forward from the reference date', () => {
    const y = parseRouting('Dec 30 | Chicago | United Center\nJan 2 | St. Louis | Enterprise Center', VENUES, { refDate: '2026-12-01' });
    expect(y.stops.map((s) => s.date_iso)).toEqual(['2026-12-30', '2027-01-02']);
  });
});

describe('venue matching', () => {
  it('a city with exactly one seeded venue suggests it', () => {
    const s = parse('3/3 | Austin, TX').stops[0];
    expect(['suggested', 'matched']).toContain(s.venue_match);
    expect(s.venue_id).toBe('moody-center');
  });
  it('Inglewood Kia Forum matches by name', () => {
    expect(parse('2/14 Inglewood Kia Forum').stops[0]).toMatchObject({ venue_id: 'kia-forum', city: 'Inglewood', region: 'CA' });
  });
  it('Los Angeles has several venues → choose', () => {
    const s = parse('4/1 | Los Angeles, CA | show').stops[0];
    expect(s.venue_match).toBe('choose');
    expect(s.venue_candidates).toEqual(expect.arrayContaining(['crypto-com-arena', 'hollywood-bowl']));
  });
});

describe('messy input is kept and flagged, never dropped', () => {
  const r = parse('hello world garbage\n??? !!!\n2/14 Inglewood Kia Forum');
  it('unreadable line is kept with warnings', () => {
    expect(r.stops).toHaveLength(2);
    expect(r.stops[0].date_iso).toBeNull();
    expect(r.stops[0].warnings).toEqual(expect.arrayContaining(['No date found', 'No city or venue found']));
    expect(r.counts.needs_look).toBe(1);
  });
  it('comments and blank lines are skipped', () => {
    expect(parse('# header comment\n\n// note\n2/14 | Inglewood | Kia Forum').stops).toHaveLength(1);
  });
  it('is deterministic', () => {
    const text = 'Feb 11 | Chicago | United Center | show\nFeb 12 | off';
    expect(parse(text)).toEqual(parse(text));
  });
});

describe('helpers', () => {
  it('normTime', () => {
    expect(normTime('8pm')).toBe('20:00');
    expect(normTime('9:30 am')).toBe('09:30');
    expect(normTime('12am')).toBe('00:00');
    expect(normTime('23:45')).toBe('23:45');
    expect(normTime('nope')).toBeNull();
  });
  it('classifyType', () => {
    expect(classifyType('Day off')?.type).toBe('off');
    expect(classifyType('travel day')?.type).toBe('travel');
    expect(classifyType('Show')?.type).toBe('show');
    expect(classifyType('xyz')).toBeNull();
  });
  it('classifyMode', () => {
    expect(classifyMode('fly')?.mode).toBe('fly');
    expect(classifyMode('bus')?.mode).toBe('bus');
    expect(classifyMode('drive')?.mode).toBe('drive');
    expect(classifyMode('xyz')).toBeNull();
  });
  it('parseCityCell', () => {
    expect(parseCityCell('Chicago, IL')).toMatchObject({ city: 'Chicago', region: 'IL' });
    expect(parseCityCell('St Louis')).toMatchObject({ city: 'St. Louis', region: 'MO' });
  });
});
