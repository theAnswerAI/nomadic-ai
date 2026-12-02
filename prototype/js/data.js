/* SAMPLE DATA — every person, party, hotel, stay, ride, runner request and itinerary
   below is fictional, for the Stage 2 clickable prototype only.
   Venue facts are NOT here: they come from venues-data.js (sourced; unknowns stay "unknown"). */

window.SAMPLE = {
  is_sample: true,
  tour: {
    id: 'sample-midwest-run',
    name: 'Halyard Lights — Midwest run',
    party_id: 'sample-party',
    industry_profile: 'touring',
  },

  people: [
    { id: 'p01', party_number: 'P01', name: 'Dana Reyes',    role: 'Tour manager',        group: 'Crew',   bags: 2 },
    { id: 'p02', party_number: 'P02', name: 'Marcus Hale',   role: 'Production manager',  group: 'Crew',   bags: 2 },
    { id: 'p03', party_number: 'P03', name: 'Jo Whitfield',  role: 'FOH engineer',        group: 'Crew',   bags: 1 },
    { id: 'p04', party_number: 'P04', name: 'Priya Nand',    role: 'Monitor engineer',    group: 'Crew',   bags: 2 },
    { id: 'p05', party_number: 'P05', name: 'Theo Brandt',   role: 'Lighting director',   group: 'Crew',   bags: 1 },
    { id: 'p06', party_number: 'P06', name: 'Sam Okafor',    role: 'Backline tech',       group: 'Crew',   bags: 2 },
    { id: 'p07', party_number: 'P07', name: 'Lena Ortiz',    role: 'Merch',               group: 'Crew',   bags: 3 },
    { id: 'p08', party_number: 'P08', name: 'Kit Morrow',    role: 'Artist — vocals',     group: 'Artist', bags: 3 },
    { id: 'p09', party_number: 'P09', name: 'Ravi Cole',     role: 'Artist — drums',      group: 'Artist', bags: 2 },
    { id: 'p10', party_number: 'P10', name: 'Hank Duvall',   role: 'Bus driver',          group: 'Drivers', bags: 1 },
  ],

  /* The run. venue_id values point at real records in venues-data.js. */
  days: [
    {
      id: 'dec10', date: 'Thu Dec 10', short: 'Dec 10', city: 'Nashville', region: 'TN', type: 'show',
      venue_id: 'bridgestone-arena', stay: 'Broadway Quarter Hotel', travel: 'Bus',
      schedule: [
        { t: '07:00', label: 'Bus arrives at venue', kind: 'bus_call' },
        { t: '08:00', label: 'Load-in', kind: 'load_in', key: true, link: 'venue' },
        { t: '15:30', label: 'Soundcheck', kind: 'soundcheck' },
        { t: '18:30', label: 'Doors', kind: 'doors' },
        { t: '20:30', label: 'Show', kind: 'show', key: true },
        { t: '23:00', label: 'Load-out', kind: 'load_out' },
        { t: '02:00', label: 'Bus call → St. Louis', kind: 'bus_call', sub: 'Overnight drive', link: 'rides' },
      ],
    },
    {
      id: 'dec11', date: 'Fri Dec 11', short: 'Dec 11', city: 'St. Louis', region: 'MO', type: 'off',
      venue_id: 'enterprise-center', stay: 'Mercantile Yard Hotel', travel: 'Bus',
      free: { start: '11:00', end: '21:00' },
      schedule: [
        { t: '08:30', label: 'Bus arrives at hotel', kind: 'checkin', sub: 'Early check-in requested', link: 'rooming' },
        { t: '09:00', label: 'Day rooms until rooms ready', kind: 'checkin', link: 'search' },
        { t: '11:00', label: 'Free time', kind: 'free', free: true },
        { t: '21:00', label: 'Production meeting (lobby)', kind: 'meeting' },
      ],
    },
    {
      id: 'dec12', date: 'Sat Dec 12', short: 'Dec 12', city: 'St. Louis', region: 'MO', type: 'show',
      venue_id: 'enterprise-center', stay: 'Mercantile Yard Hotel', travel: 'Bus',
      schedule: [
        { t: '07:30', label: 'Crew lobby call', kind: 'lobby_call', sub: 'Hotel → venue, 6 riders', link: 'rides' },
        { t: '08:00', label: 'Load-in', kind: 'load_in', key: true, link: 'venue' },
        { t: '11:15', label: 'Runner: batteries + throat kit', kind: 'other', sub: 'Needed by 14:00', link: 'runner', now: true },
        { t: '14:00', label: 'Late checkout', kind: 'checkout', sub: 'Requested, confirm with desk', link: 'rooming' },
        { t: '15:00', label: 'Soundcheck', kind: 'soundcheck' },
        { t: '17:00', label: 'Artist lobby call', kind: 'lobby_call', sub: '2 riders, before 14th St closes', link: 'rides' },
        { t: '18:30', label: 'Doors', kind: 'doors' },
        { t: '20:15', label: 'Show', kind: 'show', key: true },
        { t: '22:45', label: 'Load-out', kind: 'load_out' },
        { t: '01:30', label: 'Bus call → Chicago', kind: 'bus_call' },
      ],
    },
    {
      id: 'dec13', date: 'Sun Dec 13', short: 'Dec 13', city: 'Chicago', region: 'IL', type: 'travel',
      venue_id: 'united-center', stay: 'West Loop Sample Suites', travel: 'Bus',
      schedule: [
        { t: '01:30', label: 'Bus departs St. Louis', kind: 'bus_call' },
        { t: '08:00', label: 'Arrive Chicago hotel', kind: 'checkin', sub: 'Day rooms requested', link: 'search' },
        { t: '13:00', label: 'Free time', kind: 'free', free: true },
      ],
      free: { start: '13:00', end: '22:00' },
    },
    {
      id: 'dec14', date: 'Mon Dec 14', short: 'Dec 14', city: 'Chicago', region: 'IL', type: 'show',
      venue_id: 'united-center', stay: 'West Loop Sample Suites', travel: 'Bus',
      schedule: [
        { t: '07:00', label: 'Crew lobby call', kind: 'lobby_call', link: 'rides' },
        { t: '08:00', label: 'Load-in', kind: 'load_in', key: true, link: 'venue' },
        { t: '16:00', label: 'Soundcheck', kind: 'soundcheck' },
        { t: '18:30', label: 'Doors', kind: 'doors' },
        { t: '20:30', label: 'Show', kind: 'show', key: true },
        { t: '23:00', label: 'Load-out', kind: 'load_out' },
      ],
    },
  ],

  /* Show-day / day-room search near Enterprise Center (all hotels fictional). */
  hotels: [
    {
      id: 'mercantile-yard', name: 'Mercantile Yard Hotel', top: true,
      walk: 6, drive: 3, rate: 189, x: 0.36, y: 0.38,
      codes: { bus_parking: 'ok', day_rooms: 'ok', quiet_floors: 'ok', late_checkout: 'ok', walk_to_load_in: 'ok' },
      why: '<b>Bus can stay on the surface lot behind the hotel</b> (sample). Day rooms from 09:00 cover the 08:30 arrival on the day off. Quiet high floors away from the ice machine. 14:00 checkout covers the gap until load-out.',
      checkout: '14:00', dayroom: '09:00',
    },
    {
      id: 'union-lantern', name: 'Union Lantern Suites',
      walk: 11, drive: 5, rate: 164, x: 0.7, y: 0.3,
      codes: { bus_parking: 'unk', day_rooms: 'ok', quiet_floors: 'ok', late_checkout: 'miss', walk_to_load_in: 'ok' },
      why: 'Reliable day rooms and suites with blackout curtains (sample). <b>Checkout is 11:00 with no late option</b>, so the artist needs a day room until the 17:00 lobby call. Bus parking unverified.',
      checkout: '11:00', dayroom: '10:00',
    },
    {
      id: 'clark-ave-house', name: 'Clark Ave House',
      walk: 4, drive: 2, rate: 238, x: 0.55, y: 0.62,
      codes: { bus_parking: 'miss', day_rooms: 'unk', quiet_floors: 'miss', late_checkout: 'ok', walk_to_load_in: 'ok' },
      why: 'Closest walk to load-in (sample). <b>No bus or trailer parking</b> and street-facing rooms over a bar strip, so it doesn\'t suit a daytime-sleep crew. Could work for the artist only.',
      checkout: '13:00', dayroom: 'unknown',
    },
    {
      id: 'riverfront-commons', name: 'Riverfront Commons Inn',
      walk: 22, drive: 8, rate: 129, x: 0.86, y: 0.74,
      codes: { bus_parking: 'ok', day_rooms: 'miss', quiet_floors: 'unk', late_checkout: 'ok', walk_to_load_in: 'miss' },
      why: 'Cheapest, with an oversize lot (sample). Too far to walk to load-in, and <b>no day rooms</b>, which breaks the day-off arrival. Use as overflow for drivers.',
      checkout: '12:00', dayroom: 'none',
    },
  ],

  stay: {
    hotel: 'Mercantile Yard Hotel', city: 'St. Louis, MO',
    nights: 'Dec 11 → Dec 13 (2 nights) + day rooms Dec 11',
    confirmation: 'SAMPLE-7Q2K', cutoff: 'Nov 27', rate: '$189 + tax',
    folio: {
      master: 'Halyard Lights Touring LLC (sample)',
      covers: ['Room', 'Tax', 'Bus parking'],
      incidentals: 'Guest card at check-in',
    },
    rooms: [
      { label: 'R1', occ: ['p01'], bed: 'King', req: ['Quiet room', 'Near elevator'], billing: 'Master' },
      { label: 'R2', occ: ['p02', 'p06'], bed: 'Two queens', req: ['Quiet room'], billing: 'Room + tax to master' },
      { label: 'R3', occ: ['p03', 'p05'], bed: 'Two queens', req: ['Sleep 03:00–11:00', 'No housekeeping'], billing: 'Room + tax to master' },
      { label: 'R4', occ: ['p04', 'p07'], bed: 'Two queens', req: ['Quiet room'], billing: 'Room + tax to master' },
      { label: 'R5', occ: ['p08'], bed: 'King', req: ['High floor', 'No housekeeping', 'Late checkout 14:00'], billing: 'Master' },
      { label: 'R6', occ: ['p09'], bed: 'King', req: ['Quiet room'], billing: 'Master' },
      { label: 'R7', occ: ['p10'], bed: 'King', req: ['Sleep 09:00–17:00', 'Blackout', 'No housekeeping'], billing: 'Master' },
    ],
  },

  /* Ground transport tied to the Dec 12 schedule. Addresses for the venue come from sourced intel. */
  rides: [
    { id: 'r1', t: '07:30', label: 'Crew lobby call', from: 'Mercantile Yard Hotel (sample)', to: 'Enterprise Center, 1401 Clark Ave', riders: ['p02','p03','p04','p05','p06','p07'], est: 31, provider: 'Uber' },
    { id: 'r2', t: '17:00', label: 'Artist lobby call', from: 'Mercantile Yard Hotel (sample)', to: 'Enterprise Center, 1401 Clark Ave', riders: ['p08','p09'], est: 14, provider: 'Lyft', note: '14th St closes at door time (18:30): drop on Clark Ave.' },
    { id: 'r3', t: '23:30', label: 'Artist back to hotel', from: 'Enterprise Center, Market St side', to: 'Mercantile Yard Hotel (sample)', riders: ['p08','p09'], est: 16, provider: 'Uber' },
  ],

  runner: {
    courier: {
      title: 'Repaired in-ear pack',
      items: [{ name: 'In-ear monitor pack (repaired)', qty: 1, cat: 'Gear' }],
      from: 'Gateway Pro Audio Repair (sample shop)', to: 'Enterprise Center: production entrance (unverified)',
      needed: '14:00', requester: 'p04',
      candidates: [
        { svc: 'Uber Direct',    cost: 18.4, eta: 34, dist: 5.2, fit: 'Good', score: 86, pick: true, note: 'Fastest ETA, handles a boxed item under 20 lb.' },
        { svc: 'DoorDash Drive', cost: 15.9, eta: 52, dist: 5.2, fit: 'Good', score: 74, note: 'Cheaper, but the ETA cuts close to 14:00.' },
      ],
      status: [
        { s: 'Quoted 2 services', t: '11:15', st: 'done' },
        { s: 'Dispatched: Uber Direct', t: '11:17', st: 'done' },
        { s: 'Courier picked up', t: '11:41', st: 'live' },
        { s: 'Delivered to production', t: 'ETA 11:58', st: '' },
      ],
    },
    store: {
      title: 'Batteries + throat kit',
      items: [
        { name: '9V batteries (24 pk)', qty: 2, cat: 'Gear' },
        { name: 'AA batteries (48 pk)', qty: 1, cat: 'Gear' },
        { name: 'Throat lozenges', qty: 4, cat: 'Medical / OTC' },
        { name: 'Honey (squeeze)', qty: 2, cat: 'Grocery' },
        { name: 'Still water, 24 ct', qty: 3, cat: 'Grocery' },
      ],
      from: 'Store order', to: 'Enterprise Center: production entrance (unverified)',
      needed: '14:00', requester: 'p06',
      candidates: [
        { svc: 'Walmart handoff',    cost: 9.95, eta: 95, dist: 3.1, fit: 'Good', score: 81, pick: true, note: 'Every item in one cart; pre-filled cart opens in the Walmart app.' },
        { svc: 'Instacart handoff',  cost: 12.5, eta: 70, dist: 2.4, fit: 'OK',   score: 77, note: 'Faster, but batteries are split across two stores.' },
        { svc: 'Uber Direct',        cost: 22.0, eta: 40, dist: 2.4, fit: 'Poor', score: 52, note: 'Courier only: someone still has to buy the items.' },
      ],
      status: [
        { s: 'Cart built: 5 items', t: '11:15', st: 'done' },
        { s: 'Handed off to Walmart app', t: '11:16', st: 'live' },
        { s: 'Order placed by requester', t: 'Waiting', st: '' },
        { s: 'Delivered to production', t: '—', st: '' },
      ],
    },
    weights: { cost: 30, eta: 35, fit: 25, distance: 10 },
  },

  /* Day off in St. Louis, Dec 11. Canned variants (no live model). Place hours NOT verified. */
  itinerary: {
    person: 'p03', origin: 'Mercantile Yard Hotel (sample), downtown St. Louis', window: ['11:00', '21:00'],
    profile: { food: ['BBQ', 'Coffee', 'Italian'], activities: ['Walking', 'Museums', 'Live music'], shopping: ['Records', 'Vintage'] },
    variants: [
      {
        title: 'Riverfront and BBQ',
        stops: [
          { t: '11:00', title: 'Coffee near the hotel', cat: 'Food', note: 'Sample spot, picked from coffee prefs.', walk: 5 },
          { t: '11:45', title: 'Gateway Arch National Park grounds', cat: 'Activity', note: 'Walk the riverfront. Tram tickets and hours not verified.', walk: 18 },
          { t: '13:30', title: 'BBQ lunch', cat: 'Food', note: 'Sample BBQ stop; place data source TBD.', ride: 9 },
          { t: '15:00', title: 'Record store crawl', cat: 'Shopping', note: 'Two sample shops within walking distance of each other.', ride: 12 },
          { t: '17:30', title: 'Back to hotel to rest', cat: 'Rest', note: 'Leaves a buffer before the 21:00 production meeting.', ride: 14 },
          { t: '19:00', title: 'Early dinner near the hotel', cat: 'Food', note: 'Walkable, so nothing to book.', walk: 6 },
        ],
      },
      {
        title: 'Forest Park museums and The Hill',
        stops: [
          { t: '11:00', title: 'Brunch near the hotel', cat: 'Food', note: 'Sample spot.', walk: 4 },
          { t: '12:15', title: 'Forest Park', cat: 'Activity', note: 'Big park west of downtown, with museums inside. Hours not verified.', ride: 16 },
          { t: '13:00', title: 'Saint Louis Art Museum (in Forest Park)', cat: 'Activity', note: 'Museum pref. Hours and admission not verified.', walk: 10 },
          { t: '15:30', title: 'Italian on The Hill', cat: 'Food', note: 'Italian neighborhood; sample restaurant.', ride: 11 },
          { t: '17:15', title: 'Vintage shops', cat: 'Shopping', note: 'Sample shops near the route back.', ride: 10 },
          { t: '18:45', title: 'Back to hotel', cat: 'Rest', note: 'Back with 2 h to spare before the 21:00 meeting.', ride: 12 },
        ],
      },
      {
        title: 'Surprise me: market, museum, music',
        stops: [
          { t: '11:00', title: 'Soulard neighborhood market', cat: 'Shopping', note: 'Long-running market district south of downtown. Market days and hours not verified.', ride: 8 },
          { t: '12:30', title: 'Lunch in Soulard', cat: 'Food', note: 'Sample spot.', walk: 5 },
          { t: '14:00', title: 'City Museum', cat: 'Activity', note: 'Climbable, built-from-salvage museum downtown. Hours not verified.', ride: 9 },
          { t: '17:00', title: 'Rest at hotel', cat: 'Rest', note: 'Sleep window protected for the 01:30 bus call on show day.', ride: 7 },
          { t: '19:00', title: 'Early live set nearby', cat: 'Activity', note: 'Sample listing. Done by 20:45 for the 21:00 meeting.', walk: 9 },
        ],
      },
    ],
  },
};

window.SAMPLE.personById = (id) => window.SAMPLE.people.find((p) => p.id === id);
window.SAMPLE.dayById = (id) => window.SAMPLE.days.find((d) => d.id === id) || window.SAMPLE.days[2];
