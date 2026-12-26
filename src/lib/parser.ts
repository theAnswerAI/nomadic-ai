/* Nomadic AI — deterministic routing parser (port of prototype/js/parser.js, + date ranges).
   Input: pasted text schedules (tab / pipe / dash / comma separated) or CSV/TSV with headers.
   Lines it cannot read are kept and flagged with warnings, never dropped. */
import type { DayType, TravelMode, Venue } from './types';

type ParserVenue = Pick<Venue, 'id' | 'official_name' | 'alt_names' | 'address'>;

/* ---------- reference lists ---------- */
export const STATES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  ON: 'Ontario', QC: 'Quebec', BC: 'British Columbia', AB: 'Alberta',
};

/* [canonical city, default region, ...aliases] */
export const CITIES: string[][] = [
  ['New York', 'NY', 'new york city', 'manhattan'], ['Brooklyn', 'NY'], ['Washington', 'DC', 'washington dc', 'washington d.c.', 'washington, dc', 'washington, d.c.'],
  ['Chicago', 'IL'], ['St. Louis', 'MO', 'saint louis', 'st louis', 'st. louis'], ['Nashville', 'TN'], ['Austin', 'TX'],
  ['Los Angeles', 'CA', 'hollywood'], ['Inglewood', 'CA'], ['Seattle', 'WA'], ['Morrison', 'CO'],
  ['Denver', 'CO'], ['Kansas City', 'MO'], ['Atlanta', 'GA'], ['Las Vegas', 'NV'], ['Boston', 'MA'], ['Philadelphia', 'PA'],
  ['Pittsburgh', 'PA'], ['Baltimore', 'MD'], ['Dallas', 'TX'], ['Fort Worth', 'TX'], ['Houston', 'TX'], ['San Antonio', 'TX'],
  ['Phoenix', 'AZ'], ['Tucson', 'AZ'], ['San Francisco', 'CA'], ['Oakland', 'CA'], ['San Jose', 'CA'], ['San Diego', 'CA'],
  ['Sacramento', 'CA'], ['Portland', 'OR'], ['Minneapolis', 'MN'], ['St. Paul', 'MN', 'saint paul', 'st paul'], ['Detroit', 'MI'],
  ['Cleveland', 'OH'], ['Columbus', 'OH'], ['Cincinnati', 'OH'], ['Indianapolis', 'IN'], ['Milwaukee', 'WI'], ['Louisville', 'KY'],
  ['Memphis', 'TN'], ['Knoxville', 'TN'], ['New Orleans', 'LA'], ['Miami', 'FL'], ['Orlando', 'FL'], ['Tampa', 'FL'],
  ['Jacksonville', 'FL'], ['Charlotte', 'NC'], ['Raleigh', 'NC'], ['Richmond', 'VA'], ['Salt Lake City', 'UT'],
  ['Albuquerque', 'NM'], ['Omaha', 'NE'], ['Oklahoma City', 'OK'], ['Tulsa', 'OK'], ['Birmingham', 'AL'], ['Boise', 'ID'],
  ['Buffalo', 'NY'], ['Newark', 'NJ'], ['Hartford', 'CT'], ['Providence', 'RI'], ['Toronto', 'ON'], ['Vancouver', 'BC'],
  ['Montreal', 'QC'], ['Atlantic City', 'NJ'], ['Anaheim', 'CA'], ['Long Beach', 'CA'], ['Spokane', 'WA'], ['Des Moines', 'IA'],
];
/* Common touring/production shorthand (matched case-sensitively, as written in caps) */
const CODES: Record<string, string | null> = {
  NYC: 'New York', NY: null, LA: 'Los Angeles', NSH: 'Nashville', BNA: 'Nashville', STL: 'St. Louis', CHI: 'Chicago',
  DC: 'Washington', ATL: 'Atlanta', DEN: 'Denver', KC: 'Kansas City', KCMO: 'Kansas City', SEA: 'Seattle', ATX: 'Austin',
  AUS: 'Austin', LV: 'Las Vegas', LAS: 'Las Vegas', SF: 'San Francisco', SFO: 'San Francisco', PHL: 'Philadelphia',
  PHILLY: 'Philadelphia', BOS: 'Boston', DAL: 'Dallas', HOU: 'Houston', PHX: 'Phoenix', MSP: 'Minneapolis', DET: 'Detroit',
  NOLA: 'New Orleans', MIA: 'Miami', PDX: 'Portland', SLC: 'Salt Lake City', SD: null, BKLYN: 'Brooklyn', BK: 'Brooklyn',
};

/* Curated venue aliases (official names + well-known short / former names). */
const VENUE_ALIASES: Record<string, string[]> = {
  'madison-square-garden': ['madison square garden', 'msg'],
  'barclays-center': ['barclays center', 'barclays centre', 'barclays'],
  'capital-one-arena': ['capital one arena', 'capital one', 'verizon center'],
  'united-center': ['united center', 'united centre'],
  'enterprise-center': ['enterprise center', 'scottrade center'],
  'bridgestone-arena': ['bridgestone arena', 'bridgestone'],
  'ryman-auditorium': ['ryman auditorium', 'the ryman', 'ryman'],
  'moody-center': ['moody center', 'moody centre'],
  'crypto-com-arena': ['crypto com arena', 'cryptocom arena', 'crypto arena', 'staples center'],
  'kia-forum': ['kia forum', 'the forum', 'la forum'],
  'hollywood-bowl': ['hollywood bowl'],
  'climate-pledge-arena': ['climate pledge arena', 'climate pledge', 'keyarena', 'key arena'],
  'red-rocks-amphitheatre': ['red rocks amphitheatre', 'red rocks amphitheater', 'red rocks park and amphitheatre', 'red rocks'],
};
const METRO: Record<string, string[]> = {
  'los angeles': ['los angeles', 'inglewood'],
  inglewood: ['los angeles', 'inglewood'],
  'new york': ['new york', 'brooklyn'],
};

export const PROFILE_DEFAULT_TYPE: Record<string, DayType> = { touring: 'show', creator_tour: 'show', film_production: 'work', convention: 'event', executive: 'event', other: 'show' };
export const PROFILE_BASE_KIND: Record<string, string> = { touring: 'venue', creator_tour: 'venue', film_production: 'set', convention: 'convention_center', executive: 'office', other: 'other' };

/* ---------- small helpers ---------- */
const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const norm = (s: unknown) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const cityKey = (s: unknown) => norm(s).replace(/^saint /, 'st ');
const titleCase = (s: string) => String(s).toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bSt\b\.?/g, 'St.');
const clean = (s: unknown) => String(s || '').replace(/\s+/g, ' ').replace(/^[\s\-–—|,;:/@()]+|[\s\-–—|,;:/@()]+$/g, '').trim();
const aliasRe = (alias: string, flags = 'i') =>
  new RegExp('(?<![A-Za-z0-9])' + alias.split(/\s+/).map((w) => (w === 'and' ? '(?:and|&)' : reEsc(w))).join('[^A-Za-z0-9]{0,3}') + '(?![A-Za-z0-9])', flags);

interface CityPattern { name: string; region: string; alias: string; re: RegExp }
const CITY_PATTERNS: CityPattern[] = [];
CITIES.forEach(([name, region, ...aliases]) => {
  [name, ...aliases].forEach((a) => CITY_PATTERNS.push({ name, region, alias: a, re: new RegExp('(?<![A-Za-z])' + reEsc(a).replace(/\\\./g, '\\.?').replace(/ /g, '[\\s,]+') + '(?![A-Za-z])', 'i') }));
});
CITY_PATTERNS.sort((a, b) => b.alias.length - a.alias.length);
const CITY_BY_KEY: Record<string, { name: string; region: string }> = Object.fromEntries(CITIES.map(([name, region]) => [cityKey(name), { name, region }]));

/* ---------- dates ---------- */
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const WD_RE = /(?<![A-Za-z])(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\.?,?(?![A-Za-z])/i;
type DateGet = (m: RegExpMatchArray) => [number, number, number | null];
const DATE_PATTERNS: { re: RegExp; get: DateGet }[] = [
  { re: /(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/, get: (m) => [+m[2], +m[3], +m[1]] },
  { re: /(?<![\d:])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\d:])/, get: (m) => [+m[1], +m[2], m[3] ? +m[3] : null] },
  { re: new RegExp('(?<![A-Za-z])' + MON + '\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d|:)(?:,?\\s+(\\d{4}))?', 'i'), get: (m) => [MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2], m[3] ? +m[3] : null] },
  { re: new RegExp('(?<![\\d:])(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+' + MON + '(?![A-Za-z])(?:[\\s-]+(\\d{4}|\\d{2}(?!:)))?', 'i'), get: (m) => [MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1], m[3] ? +m[3] : null] },
];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const toUTC = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const DAY_MS = 86400000;

interface Ctx {
  profile: string;
  venues: ParserVenue[];
  venueIdx: VenueIdxEntry[];
  refUTC: number;
  lastDate: string | null;
  defaultTravel: TravelMode | null;
}

function resolveYear(m: number, d: number, y: number | null, ctx: Pick<Ctx, 'lastDate' | 'refUTC'>) {
  if (y != null) return y < 100 ? 2000 + y : y;
  const anchor = ctx.lastDate ? toUTC(ctx.lastDate) : ctx.refUTC;
  const grace = ctx.lastDate ? 14 * DAY_MS : 120 * DAY_MS;
  let yr = new Date(anchor).getUTCFullYear();
  if (Date.UTC(yr, m - 1, d) < anchor - grace) yr += 1;
  return yr;
}
function validDate(y: number, m: number, d: number) {
  if (!m || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1;
}
/** Find a date anywhere in text. Returns { iso, text (rest with date removed) } or null. */
export function extractDate(text: string, ctx: Pick<Ctx, 'lastDate' | 'refUTC'>): { iso: string; text: string } | null {
  for (const p of DATE_PATTERNS) {
    const m = text.match(p.re);
    if (!m || m.index == null) continue;
    const [mo, d, y0] = p.get(m);
    const y = resolveYear(mo, d, y0, ctx);
    if (!validDate(y, mo, d)) continue;
    let rest = text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length);
    const before = text.slice(0, m.index);
    const wdBefore = before.match(new RegExp(WD_RE.source + '\\s*$', 'i'));
    if (wdBefore && wdBefore.index != null) rest = before.slice(0, wdBefore.index) + ' ' + text.slice(m.index + m[0].length);
    else rest = rest.replace(new RegExp('^\\s*[,\\-]?\\s*' + WD_RE.source, 'i'), ' ');
    return { iso: iso(y, mo, d), text: rest };
  }
  return null;
}

/** Date ranges ("Dec 10-12", "12/10-12/12", "2027-01-15 to 2027-01-17", "10-12 Dec").
 *  Returns the text with the range collapsed to its start date, plus the end date (resolved after the start). */
function extractRangeEnd(text: string): { text: string; end: (startIso: string) => string | null } | null {
  const sep = '\\s*(?:-|–|—|to|thru|through)\\s*';
  // ISO → ISO
  let m = text.match(new RegExp('(?<!\\d)(\\d{4}-\\d{1,2}-\\d{1,2})' + sep + '(\\d{4})-(\\d{1,2})-(\\d{1,2})(?!\\d)', 'i'));
  if (m && m.index != null) {
    const [y, mo, d] = [+m[2], +m[3], +m[4]];
    return { text: text.slice(0, m.index) + m[1] + text.slice(m.index + m[0].length), end: () => (validDate(y, mo, d) ? iso(y, mo, d) : null) };
  }
  // M/D → M/D
  m = text.match(new RegExp('(?<![\\d:/])(\\d{1,2}/\\d{1,2})' + sep + '(\\d{1,2})/(\\d{1,2})(?![\\d:/])', 'i'));
  if (m && m.index != null) {
    const [mo, d] = [+m[2], +m[3]];
    return { text: text.slice(0, m.index) + m[1] + text.slice(m.index + m[0].length), end: (s) => endFrom(s, mo, d) };
  }
  // M/D-D
  m = text.match(/(?<![\d:/])(\d{1,2})\/(\d{1,2})\s*[-–—]\s*(\d{1,2})(?![\d:/])/);
  if (m && m.index != null) {
    const [mo, d2] = [+m[1], +m[3]];
    if (d2 > +m[2]) return { text: text.slice(0, m.index) + `${m[1]}/${m[2]}` + text.slice(m.index + m[0].length), end: (s) => endFrom(s, mo, d2) };
  }
  // Mon D-D  /  Mon D - Mon D
  m = text.match(new RegExp('(?<![A-Za-z])(' + MON + '\\s+(\\d{1,2}))(?:st|nd|rd|th)?' + sep + '(?:' + MON + '\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])', 'i'));
  if (m && m.index != null) {
    const startMon = MONTHS[m[2].slice(0, 3).toLowerCase()];
    const endMon = m[4] ? MONTHS[m[4].slice(0, 3).toLowerCase()] : startMon;
    const d2 = +m[5];
    if (m[4] || d2 > +m[3]) return { text: text.slice(0, m.index) + m[1] + text.slice(m.index + m[0].length), end: (s) => endFrom(s, endMon, d2) };
  }
  return null;
}
function endFrom(startIso: string, mo: number, d: number): string | null {
  let y = +startIso.slice(0, 4);
  if (Date.UTC(y, mo - 1, d) < toUTC(startIso)) y += 1;
  return validDate(y, mo, d) ? iso(y, mo, d) : null;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dateLabels(isoDate?: string | null) {
  if (!isoDate) return { date: 'Date?', short: 'Date?' };
  const dt = new Date(toUTC(isoDate));
  const short = `${MONTH_NAMES[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
  return { date: `${WEEKDAYS[dt.getUTCDay()]} ${short}`, short };
}

/* ---------- times ---------- */
type TimeKey = 'load_in' | 'show' | 'load_out' | 'arrival' | 'checkout' | 'bus_call' | 'doors' | 'soundcheck' | 'other';
const TIME_LABELS: [RegExp, TimeKey][] = [
  [/^(load[\s-]?in|loadin|crew call|call(?:\s*time)?)$/i, 'load_in'],
  [/^(show(?:\s*time)?|set(?:\s*time)?)$/i, 'show'],
  [/^(load[\s-]?out|loadout|wrap)$/i, 'load_out'],
  [/^(arrive|arrival|arr|arriving|bus arrives)$/i, 'arrival'],
  [/^(check[\s-]?out|c\/o)$/i, 'checkout'],
  [/^(bus call|depart|departure|lobby(?:\s*call)?)$/i, 'bus_call'],
  [/^(doors)$/i, 'doors'],
  [/^(soundcheck|sound check)$/i, 'soundcheck'],
];
const TIME_RE = /(?<![A-Za-z])(load[\s-]?in|loadin|crew call|call(?:\s*time)?|show(?:\s*time)?|set\s*time|load[\s-]?out|loadout|wrap|arrive|arrival|arriving|arr|bus arrives|check[\s-]?out|bus call|depart(?:ure)?|lobby(?:\s*call)?|doors|sound\s?check)\s*(?:at|@|:|-|=)?\s*(\d{1,2}:\d{2}\s*(?:[ap]\.?m\.?)?|\d{1,2}\s*[ap]\.?m\.?|(?:[01]\d|2[0-3])[0-5]\dh?)(?![\d:])/gi;
export function normTime(s: unknown): string | null {
  if (!s) return null;
  const t = String(s).trim().toLowerCase().replace(/\./g, '');
  const m = t.match(/^(\d{1,2}):(\d{2})\s*([ap])?m?$/) || t.match(/^(\d{1,2})()\s*([ap])m?$/) || t.match(/^(\d{2})(\d{2})h?$/);
  if (!m) return null;
  let h = +m[1];
  const min = m[2] ? +m[2] : 0;
  const ap = m[3];
  if (ap === 'p' && h < 12) h += 12;
  if (ap === 'a' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}
export const TIME_TEXT: Record<string, string> = { load_in: 'Load-in', show: 'Show', load_out: 'Load-out', arrival: 'Arrive', checkout: 'Checkout', bus_call: 'Bus call', doors: 'Doors', soundcheck: 'Soundcheck' };
function extractTimes(text: string) {
  const times: Record<string, string> = {};
  const hints: string[] = [];
  const rest = text.replace(TIME_RE, (all: string, label: string, t: string) => {
    const key = (TIME_LABELS.find(([re]) => re.test(label.trim())) || [null, 'other'])[1];
    const nt = normTime(t);
    if (!nt) return all;
    if (!times[key]) times[key] = nt;
    if (/^call|crew call/i.test(label)) hints.push('work');
    if (/^wrap/i.test(label)) hints.push('work');
    if (/^show|^set/i.test(label)) hints.push('show');
    return ' ';
  });
  return { times, hints, text: rest };
}

/* ---------- day type / travel mode ---------- */
const TYPE_RULES: [DayType, RegExp][] = [
  ['off', /(?<![A-Za-z])(day off|off day|day-off|dark day|rest day|off|dark)(?![A-Za-z])/i],
  ['travel', /(?<![A-Za-z])(travel(?:\s+day)?(?:\s+to)?|drive\s+day|bus\s+day|fly\s+day|drive\s+to|fly\s+to|flight\s+to|bus\s+to|travel)(?![A-Za-z])/i],
  ['work', /(?<![A-Za-z])(shoot(?:ing)?(?:\s+day)?|filming|film(?:\s+day)?|work(?:\s+day)?|prep(?:\s+day)?|rehearsals?|tech day)(?![A-Za-z])/i],
  ['event', /(?<![A-Za-z])(event(?:\s+day)?|convention|conference|expo|summit|trade show|keynote|meetings?)(?![A-Za-z])(?!\s+(?:center|centre|hall|ctr|room))/i],
  ['show', /(?<![A-Za-z])(show(?:\s+day)?|gig|concert|performance)(?![A-Za-z])/i],
];
const MODE_RULES: [TravelMode, RegExp][] = [
  ['bus', /(?<![A-Za-z])(tour bus|bus|coach|sleeper)(?![A-Za-z])/i],
  ['fly', /(?<![A-Za-z])(fly(?:ing)?|flight|flies|plane)(?![A-Za-z])/i],
  ['drive', /(?<![A-Za-z])(drive|driving|van|sprinter)(?![A-Za-z])/i],
];
/** "off" wins; a working type (show/work/event) beats "travel" (fly-in shoot day). */
export function classifyType(s: unknown): { type: DayType; index: number; match: string; matches: string[] } | null {
  if (!s) return null;
  const found: { type: DayType; index: number; match: string }[] = [];
  for (const [type, re] of TYPE_RULES) {
    const g = new RegExp(re.source, 'gi');
    let m: RegExpExecArray | null;
    while ((m = g.exec(String(s)))) { found.push({ type, index: m.index, match: m[0] }); if (!m[0]) break; }
  }
  if (!found.length) return null;
  found.sort((a, b) => a.index - b.index);
  const off = found.find((f) => f.type === 'off' && f.match.length > 2) || found.find((f) => f.type === 'off');
  const working = found.find((f) => f.type === 'show' || f.type === 'work' || f.type === 'event');
  const pick = off || working || found[0];
  return { type: pick.type, index: pick.index, match: pick.match, matches: found.map((f) => f.match) };
}
export function classifyMode(s: unknown): { mode: TravelMode; match: string } | null {
  if (!s) return null;
  for (const [mode, re] of MODE_RULES) { const m = String(s).match(re); if (m) return { mode, match: m[0] }; }
  if (/^(none|n\/a|-)$/i.test(String(s).trim())) return { mode: 'none', match: String(s) };
  return null;
}

/* ---------- cities ---------- */
const CODE_RE = new RegExp('(?<![A-Za-z])(' + Object.keys(CODES).filter((k) => CODES[k]).join('|') + ')(?![A-Za-z])');
function findCity(text: string): { name: string; region: string; index: number; length: number; code?: string } | null {
  for (const p of CITY_PATTERNS) {
    const m = text.match(p.re);
    if (m && m.index != null) return { name: p.name, region: p.region, index: m.index, length: m[0].length };
  }
  const m = text.match(CODE_RE);
  if (m && m.index != null) {
    const name = CODES[m[1]] as string;
    return { name, region: CITY_BY_KEY[cityKey(name)].region, index: m.index, length: m[0].length, code: m[1] };
  }
  return null;
}
function findState(text: string, afterCity: number | null): { code: string; index: number; length: number } | null {
  if (afterCity != null) {
    const m = text.slice(afterCity).match(/^\s*,?\s*(D\.C\.|[A-Za-z]{2})(?![A-Za-z])/);
    if (m && m.index != null) {
      const code = m[1].replace(/\./g, '').toUpperCase();
      if (STATES[code]) return { code, index: afterCity + m.index, length: m[0].length };
    }
    return null;
  }
  const g = /(?<![A-Za-z])([A-Z]{2})(?![A-Za-z])/g;
  let m: RegExpExecArray | null;
  while ((m = g.exec(text))) if (STATES[m[1]]) return { code: m[1], index: m.index, length: 2 };
  return null;
}
/** "Austin, TX" → {city:'Austin', region:'TX'}; unknown text is kept as-is. */
export function parseCityCell(cell: unknown): { city: string; region: string; known?: boolean } {
  const s = clean(cell);
  if (!s) return { city: '', region: '' };
  const c = findCity(s);
  if (c) {
    const st = findState(s, c.index + c.length);
    return { city: c.name, region: st ? st.code : c.region, known: true };
  }
  const m = s.match(/^(.*?)[,\s]+([A-Za-z]{2})$/);
  if (m && STATES[m[2].toUpperCase()]) return { city: titleCase(clean(m[1])), region: m[2].toUpperCase(), known: false };
  return { city: titleCase(s), region: '', known: false };
}

/* ---------- venues ---------- */
interface VenueIdxEntry { id: string; alias: string; re: RegExp }
function venueIndex(venues: ParserVenue[]): VenueIdxEntry[] {
  const out: VenueIdxEntry[] = [];
  (venues || []).forEach((v) => {
    const names = new Set<string>([norm(v.official_name), ...(VENUE_ALIASES[v.id] || [])]);
    (v.alt_names || []).forEach((a) => { const n = norm(String(a).replace(/\(.*?\)/g, '')); if (n && !/\d/.test(n)) names.add(n); });
    names.forEach((n) => out.push({ id: v.id, alias: n, re: aliasRe(n) }));
  });
  return out.sort((a, b) => b.alias.length - a.alias.length);
}
export function venueCityGroup(venues: ParserVenue[], city: string): ParserVenue[] {
  const k = cityKey(city);
  if (!k) return [];
  const keys = METRO[k] || [k];
  return (venues || []).filter((v) => keys.includes(cityKey(v.address && v.address.city)));
}
export function findVenue(text: string, venues: ParserVenue[], idx?: VenueIdxEntry[]) {
  const list = idx || venueIndex(venues);
  for (const e of list) { const m = String(text).match(e.re); if (m && m.index != null) return { id: e.id, index: m.index, length: m[0].length }; }
  return null;
}
export type MatchStatus = 'matched' | 'suggested' | 'choose' | 'custom' | 'none';
export interface VenueMatch { status: MatchStatus; venue_id: string | null; candidates: string[] }
/** Match a stop to the sourced venues. */
export function matchVenue({ venueText, city }: { venueText: string; city: string }, venues: ParserVenue[], idx?: VenueIdxEntry[]): VenueMatch {
  const vt = clean(venueText);
  const byName = vt ? findVenue(vt, venues, idx) : null;
  if (byName) return { status: 'matched', venue_id: byName.id, candidates: [byName.id] };
  const group = venueCityGroup(venues, city);
  if (group.length && !vt) {
    if (group.length === 1) return { status: 'suggested', venue_id: group[0].id, candidates: [group[0].id] };
    return { status: 'choose', venue_id: null, candidates: group.map((v) => v.id) };
  }
  if (city) return { status: 'custom', venue_id: null, candidates: group.map((v) => v.id) };
  return { status: 'none', venue_id: null, candidates: [] };
}

/* ---------- raw stop ---------- */
interface RawStop {
  line: number;
  raw: string;
  date: string | null;
  end_date: string | null;
  city: string;
  region: string;
  venue_text: string;
  venue_id_hint?: string;
  type: DayType | null;
  type_guessed?: boolean;
  travel: TravelMode | null;
  travel_inferred?: boolean;
  times: Record<string, string>;
  notes: string;
  _hints?: string[];
  match: VenueMatch;
  custom_base?: { name: string; city: string; region: string; kind: string };
  issues: string[];
  needs_look: boolean;
}

function blankStop(lineNo: number, raw: string): RawStop {
  return { line: lineNo, raw, date: null, end_date: null, city: '', region: '', venue_text: '', type: null, travel: null, times: {}, notes: '', match: { status: 'none', venue_id: null, candidates: [] }, issues: [], needs_look: false };
}

function finalizeStop(stop: RawStop, ctx: Ctx): RawStop {
  const profile = ctx.profile || 'touring';
  if (stop.venue_id_hint) stop.match = { status: 'matched', venue_id: stop.venue_id_hint, candidates: [stop.venue_id_hint] };
  else stop.match = matchVenue({ venueText: stop.venue_text, city: stop.city }, ctx.venues, ctx.venueIdx);
  delete stop.venue_id_hint;
  const v = stop.match.venue_id ? (ctx.venues || []).find((x) => x.id === stop.match.venue_id) : undefined;
  if (v && !stop.city) stop.city = v.address.city;
  if (v && !stop.region) stop.region = v.address.region;
  if (!stop.region && stop.city) { const c = CITY_BY_KEY[cityKey(stop.city)]; if (c) stop.region = c.region; }
  if (stop.match.status === 'custom') {
    stop.custom_base = { name: clean(stop.venue_text) || `${stop.city || 'Unknown'} base`, city: stop.city || '', region: stop.region || '', kind: PROFILE_BASE_KIND[profile] || 'other' };
  }
  if (!stop.type) {
    const hint = stop._hints && stop._hints[0];
    if (hint === 'show' && (profile === 'touring' || profile === 'creator_tour')) stop.type = 'show';
    else if (stop.match.status === 'matched' || clean(stop.venue_text) || hint) stop.type = PROFILE_DEFAULT_TYPE[profile] || 'show';
    else stop.type = 'travel';
    stop.type_guessed = true;
  }
  delete stop._hints;
  if (!stop.travel) stop.travel = ctx.defaultTravel || 'none';
  const issues: string[] = [];
  if (!stop.date) issues.push('No date found');
  if (!stop.city && stop.match.status === 'none') issues.push('No city or venue found');
  stop.issues = issues;
  stop.needs_look = issues.length > 0;
  if (stop.date) ctx.lastDate = stop.end_date || stop.date;
  return stop;
}

function parseTextLine(line: string, lineNo: number, ctx: Ctx): RawStop {
  const stop = blankStop(lineNo, line);
  let text = ' ' + line.replace(/\t/g, ' | ') + ' ';
  const range = extractRangeEnd(text);
  if (range) text = range.text;
  const d = extractDate(text, ctx);
  if (d) {
    stop.date = d.iso;
    text = d.text;
    if (range) { const e = range.end(d.iso); if (e && e > d.iso) stop.end_date = e; }
  }
  const t = extractTimes(text);
  text = t.text;
  Object.keys(t.times).forEach((k) => { stop.times[k] = t.times[k]; });
  stop._hints = t.hints;
  // venue name first (so "Hollywood Bowl" isn't read as the city "Hollywood")
  const v = findVenue(text, ctx.venues, ctx.venueIdx);
  if (v) { stop.venue_id_hint = v.id; text = text.slice(0, v.index) + ' | ' + text.slice(v.index + v.length); }
  const ty = classifyType(text);
  if (ty) { stop.type = ty.type; ty.matches.forEach((mt) => { text = text.replace(mt, ' '); }); }
  const mo = classifyMode(text);
  if (mo) {
    stop.travel = mo.mode;
    text = text.replace(new RegExp('\\(?\\s*' + reEsc(mo.match) + '\\s*\\)?', 'i'), ' ');
  } else if (ty && ty.matches.some((mt) => /drive|fly|flight|bus/i.test(mt))) {
    const tm = ty.matches.join(' ');
    stop.travel = /drive/i.test(tm) ? 'drive' : /fly|flight/i.test(tm) ? 'fly' : 'bus';
  }
  const c = findCity(text);
  if (c) {
    stop.city = c.name;
    let st = findState(text, c.index + c.length);
    const stEnd = st ? st.index + st.length : c.index + c.length;
    text = text.slice(0, c.index) + ' | ' + text.slice(stEnd);
    if (!st) { st = findState(text, null); if (st) text = text.slice(0, st.index) + ' ' + text.slice(st.index + st.length); }
    stop.region = st ? st.code : c.region;
  } else {
    const st = findState(text, null);
    if (st) { stop.region = st.code; text = text.slice(0, st.index) + ' ' + text.slice(st.index + st.length); }
  }
  const pieces = text
    .split(/\s*(?:\||\s[-–—]{1,2}\s|^[-–—]+|[-–—]+$|,|;|\(|\))\s*/)
    .map((p) => clean(p.replace(/^(to|at|in|@|day)\s+/i, '').replace(/^(to|at|in|@|day|and)$/i, '')))
    .filter(Boolean);
  if (!v) {
    const leftover = pieces.filter((p) => p.length > 1 && !/^[?!.#*]+$/.test(p));
    if (!stop.city && leftover.length && stop.date) {
      const first = leftover[0];
      const m = first.match(/^(.*?)[\s,]+([A-Z]{2})$/);
      if (m && STATES[m[2]]) { stop.city = titleCase(m[1]); stop.region = m[2]; leftover.shift(); }
      else if (leftover.length > 1 || /^[A-Z][a-z]+(?: [A-Z][a-z]+)?$/.test(first)) { stop.city = titleCase(first); leftover.shift(); }
    }
    stop.venue_text = leftover.join(' ');
  }
  return finalizeStop(stop, ctx);
}

/* ---------- CSV / TSV ---------- */
const HEADER_MAP: Record<string, string[]> = {
  date: ['date', 'day', 'show date', 'dates'],
  end_date: ['end date', 'end', 'to', 'until', 'through'],
  city: ['city', 'town', 'market', 'city state', 'location city'],
  region: ['state', 'region', 'st', 'province', 'state region'],
  venue: ['venue', 'base', 'location', 'place', 'set', 'site', 'hall', 'venue base', 'home base'],
  type: ['type', 'day type', 'daytype', 'kind', 'status'],
  travel: ['travel', 'mode', 'travel mode', 'transport', 'transportation'],
  load_in: ['load in', 'loadin', 'call', 'call time', 'crew call', 'load in call'],
  show: ['show', 'show time', 'showtime', 'set time', 'show work'],
  load_out: ['load out', 'loadout', 'wrap', 'load out wrap'],
  arrival: ['arrival', 'arrive', 'arr', 'arrival time'],
  checkout: ['checkout', 'check out'],
  notes: ['notes', 'note', 'comments', 'comment', 'details'],
};
function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}
/** Generic CSV/TSV → rows (handles quoted fields, CRLF, BOM). */
export function parseCsv(text: string): string[][] {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const lines = src.split(/\r?\n/);
  const first = lines.find((l) => l.trim()) || '';
  const delim = first.includes('\t') ? '\t' : first.split(';').length > first.split(',').length ? ';' : ',';
  const rows: string[][] = [];
  let buf: string | null = null;
  for (const l of lines) {
    buf = buf == null ? l : buf + '\n' + l;
    if ((buf.match(/"/g) || []).length % 2 === 0) { rows.push(splitCsvLine(buf, delim)); buf = null; }
  }
  if (buf != null) rows.push(splitCsvLine(buf, delim));
  return rows.filter((r) => r.some((c) => c !== ''));
}
const normHeader = (h: unknown) => String(h || '').toLowerCase().replace(/[_\-/]+/g, ' ').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
function mapHeaders(headers: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  headers.forEach((h, i) => {
    const n = normHeader(h);
    for (const [key, names] of Object.entries(HEADER_MAP)) if (map[key] == null && names.includes(n)) { map[key] = i; return; }
  });
  return map;
}
export function looksLikeCsv(text: string): boolean {
  const first = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).find((l) => l.trim()) || '';
  if (!/[\t,;]/.test(first)) return false;
  const rows = parseCsv(first);
  const map = mapHeaders(rows[0] || []);
  return map.date != null && (map.city != null || map.venue != null);
}

function parseCsvRows(rows: string[][], ctx: Ctx): RawStop[] {
  const map = mapHeaders(rows[0]);
  const get = (r: string[], k: string) => (map[k] != null ? String(r[map[k]] || '').trim() : '');
  const stops: RawStop[] = [];
  rows.slice(1).forEach((r, i) => {
    const raw = r.join(' | ');
    const stop = blankStop(i + 2, raw);
    const dateCell = get(r, 'date');
    const range = dateCell ? extractRangeEnd(' ' + dateCell + ' ') : null;
    const d = dateCell ? extractDate(range ? range.text : ' ' + dateCell + ' ', ctx) : null;
    if (d) {
      stop.date = d.iso;
      const endCell = get(r, 'end_date');
      const e = range ? range.end(d.iso) : endCell ? extractDate(' ' + endCell + ' ', { ...ctx, lastDate: d.iso })?.iso ?? null : null;
      if (e && e > d.iso) stop.end_date = e;
    }
    const cc = parseCityCell(get(r, 'city'));
    stop.city = cc.city;
    stop.region = get(r, 'region').toUpperCase().replace(/\./g, '') || cc.region;
    stop.venue_text = get(r, 'venue');
    const ty = classifyType(get(r, 'type'));
    if (ty) stop.type = ty.type;
    const mo = classifyMode(get(r, 'travel'));
    if (mo) stop.travel = mo.mode;
    ['load_in', 'show', 'load_out', 'arrival', 'checkout'].forEach((k) => { const t = normTime(get(r, k)); if (t) stop.times[k] = t; });
    stop.notes = get(r, 'notes');
    if (stop.notes) {
      const t = extractTimes(' ' + stop.notes + ' ');
      Object.keys(t.times).forEach((k) => { if (!stop.times[k]) stop.times[k] = t.times[k]; });
      if (!stop.type) { const nt = classifyType(stop.notes); if (nt) stop.type = nt.type; }
    }
    if (!stop.city && !stop.venue_text) {
      const c = findCity(raw);
      if (c) { stop.city = c.name; stop.region = c.region; }
    }
    if (map.load_in != null && /call/.test(normHeader(rows[0][map.load_in]))) stop._hints = ['work'];
    stops.push(finalizeStop(stop, ctx));
  });
  return stops;
}

/* ---------- public API ---------- */
export interface ParseOptions { profile?: string; refDate?: string; format?: 'auto' | 'text' | 'csv'; defaultTravel?: TravelMode | null }

export interface ParsedStop {
  line: number;
  raw: string;
  date_iso: string | null;
  end_date_iso: string | null;
  city: string;
  region: string;
  venue_name: string | null;
  venue_id: string | null;
  venue_address: string | null;
  venue_match: MatchStatus;
  venue_candidates: string[];
  day_type: DayType;
  day_type_guessed: boolean;
  travel_mode: TravelMode;
  load_in_time: string | null;
  show_time: string | null;
  load_out_time: string | null;
  arrival_time: string | null;
  times: Record<string, string>;
  notes: string;
  warnings: string[];
}

export interface ParseResult {
  format: 'text' | 'csv';
  name: string;
  stops: ParsedStop[];
  counts: { total: number; matched: number; suggested: number; choose: number; custom: number; needs_look: number };
}

function rawParse(text: string, venues: ParserVenue[], opts: ParseOptions = {}) {
  const ref = opts.refDate || new Date().toISOString().slice(0, 10);
  const ctx: Ctx = { profile: opts.profile || 'touring', venues, venueIdx: venueIndex(venues), refUTC: toUTC(ref), lastDate: null, defaultTravel: opts.defaultTravel || null };
  const src = String(text || '').replace(/^\uFEFF/, '');
  const format: 'text' | 'csv' = opts.format && opts.format !== 'auto' ? opts.format : looksLikeCsv(src) ? 'csv' : 'text';
  let name = '';
  let stops: RawStop[] = [];
  if (format === 'csv') {
    const rows = parseCsv(src);
    stops = rows.length > 1 ? parseCsvRows(rows, ctx) : [];
  } else {
    src.split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      if (/^\s*(#|\/\/)/.test(line)) return;
      const stop = parseTextLine(line.trim(), i + 1, ctx);
      // first line with no date, city or venue = header (tour / production name)
      if (!stops.length && !name && !stop.date && !stop.city && !stop.match.venue_id && !Object.keys(stop.times).length) {
        name = clean(line.replace(/^[#=\-\s]+|[#=\-\s]+$/g, ''));
        return;
      }
      stops.push(stop);
    });
  }
  // a tour bus travels with the whole run: if "bus" is the only mode mentioned, apply it to the other stops
  const modes = stops.map((s) => s.travel).filter((m) => m && m !== 'none');
  if (modes.length && new Set(modes).size === 1 && modes[0] === 'bus') {
    stops.forEach((s) => { if (!s.travel || s.travel === 'none') { s.travel = 'bus'; s.travel_inferred = true; } });
  }
  return { format, name, stops };
}

/** parseRouting(text, venues, opts) → flat, editable stops matched against the venue list. */
export function parseRouting(text: string, venues: ParserVenue[], opts: ParseOptions = {}): ParseResult {
  const { format, name, stops } = rawParse(text, venues, opts);
  const byId = new Map(venues.map((v) => [v.id, v]));
  const out: ParsedStop[] = stops.map((s) => {
    const v = s.match.venue_id ? byId.get(s.match.venue_id) : undefined;
    const warnings = [...s.issues];
    if (s.match.status === 'choose') warnings.push(`Several venues in ${s.city}: pick one`);
    if (s.match.status === 'suggested' && v) warnings.push(`Venue guessed from city: ${v.official_name}`);
    if (s.match.status === 'custom' && s.venue_text) warnings.push(`"${s.venue_text}" is not in the venue dataset yet (intel unknown)`);
    if (s.type_guessed) warnings.push('Day type guessed');
    const addr = v ? [v.address.line1, v.address.city, v.address.region, v.address.postal_code].filter(Boolean).join(', ') : null;
    return {
      line: s.line,
      raw: s.raw,
      date_iso: s.date,
      end_date_iso: s.end_date,
      city: s.city,
      region: s.region,
      venue_name: v ? v.official_name : clean(s.venue_text) || null,
      venue_id: v ? v.id : null,
      venue_address: addr,
      venue_match: s.match.status,
      venue_candidates: s.match.candidates,
      day_type: s.type || 'show',
      day_type_guessed: !!s.type_guessed,
      travel_mode: s.travel || 'none',
      load_in_time: s.times.load_in || null,
      show_time: s.times.show || null,
      load_out_time: s.times.load_out || null,
      arrival_time: s.times.arrival || null,
      times: s.times,
      notes: [s.notes, s.times.arrival && !/arriv/i.test(s.notes) ? `Arrive ${s.times.arrival}` : ''].filter(Boolean).join(' · '),
      warnings,
    };
  });
  const counts = { total: out.length, matched: 0, suggested: 0, choose: 0, custom: 0, needs_look: 0 };
  stops.forEach((s) => {
    if (s.match.status !== 'none') counts[s.match.status]++;
    if (s.needs_look) counts.needs_look++;
  });
  return { format, name, stops: out, counts };
}
