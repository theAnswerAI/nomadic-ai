/* Nomadic AI — Stage 3 routing parser (deterministic, browser-side, no AI, no network).
   Works in the browser (window.NomadicParser) and in Node (module.exports) for tests.
   Input: pasted text schedules or CSV/TSV. Output: editable stops + venue matches
   against window.NOMADIC_VENUES. Lines it cannot read are kept and flagged, never dropped. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.NomadicParser = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  /* ---------- reference lists ---------- */
  const STATES = {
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

  /* [canonical city, default region, ...aliases] — a small built-in US/Canada list */
  const CITIES = [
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
  const CODES = {
    NYC: 'New York', NY: null, LA: 'Los Angeles', NSH: 'Nashville', BNA: 'Nashville', STL: 'St. Louis', CHI: 'Chicago',
    DC: 'Washington', ATL: 'Atlanta', DEN: 'Denver', KC: 'Kansas City', KCMO: 'Kansas City', SEA: 'Seattle', ATX: 'Austin',
    AUS: 'Austin', LV: 'Las Vegas', LAS: 'Las Vegas', SF: 'San Francisco', SFO: 'San Francisco', PHL: 'Philadelphia',
    PHILLY: 'Philadelphia', BOS: 'Boston', DAL: 'Dallas', HOU: 'Houston', PHX: 'Phoenix', MSP: 'Minneapolis', DET: 'Detroit',
    NOLA: 'New Orleans', MIA: 'Miami', PDX: 'Portland', SLC: 'Salt Lake City', SD: null, BKLYN: 'Brooklyn', BK: 'Brooklyn',
  };

  /* Curated venue aliases (official names + well-known short / former names). */
  const VENUE_ALIASES = {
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
  /* Metro groups used for city → venue suggestions. */
  const METRO = {
    'los angeles': ['los angeles', 'inglewood'],
    inglewood: ['los angeles', 'inglewood'],
    'new york': ['new york', 'brooklyn'],
  };

  const PROFILE_DEFAULT_TYPE = { touring: 'show', creator_tour: 'show', film_production: 'work', convention: 'event', executive: 'event', other: 'show' };
  const PROFILE_BASE_KIND = { touring: 'venue', creator_tour: 'venue', film_production: 'set', convention: 'convention_center', executive: 'office', other: 'other' };

  /* ---------- small helpers ---------- */
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const norm = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  const cityKey = (s) => norm(s).replace(/^saint /, 'st ');
  const titleCase = (s) => String(s).toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bSt\b\.?/g, 'St.');
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/^[\s\-–—|,;:/@()]+|[\s\-–—|,;:/@()]+$/g, '').trim();
  /* alias → regex that tolerates punctuation between words and "&" for "and" */
  const aliasRe = (alias, flags = 'i') => new RegExp('(?<![A-Za-z0-9])' + alias.split(/\s+/).map((w) => (w === 'and' ? '(?:and|&)' : reEsc(w))).join('[^A-Za-z0-9]{0,3}') + '(?![A-Za-z0-9])', flags);

  const CITY_PATTERNS = [];
  CITIES.forEach(([name, region, ...aliases]) => {
    [name, ...aliases].forEach((a) => CITY_PATTERNS.push({ name, region, alias: a, re: new RegExp('(?<![A-Za-z])' + reEsc(a).replace(/\\\./g, '\\.?').replace(/ /g, '[\\s,]+') + '(?![A-Za-z])', 'i') }));
  });
  CITY_PATTERNS.sort((a, b) => b.alias.length - a.alias.length);
  const CITY_BY_KEY = Object.fromEntries(CITIES.map(([name, region]) => [cityKey(name), { name, region }]));

  /* ---------- dates ---------- */
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
  const WD_RE = /(?<![A-Za-z])(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\.?,?(?![A-Za-z])/i;
  const DATE_PATTERNS = [
    { re: /(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/, get: (m) => [+m[2], +m[3], +m[1]] },
    { re: /(?<![\d:])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\d:])/, get: (m) => [+m[1], +m[2], m[3] ? +m[3] : null] },
    { re: new RegExp('(?<![A-Za-z])' + MON + '\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d|:)(?:,?\\s+(\\d{4}))?', 'i'), get: (m) => [MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2], m[3] ? +m[3] : null] },
    { re: new RegExp('(?<![\\d:])(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+' + MON + '(?![A-Za-z])(?:[\\s-]+(\\d{4}|\\d{2}(?!:)))?', 'i'), get: (m) => [MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1], m[3] ? +m[3] : null] },
  ];
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const toUTC = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const DAY_MS = 86400000;

  function resolveYear(m, d, y, ctx) {
    if (y != null) return y < 100 ? 2000 + y : y;
    const anchor = ctx.lastDate ? toUTC(ctx.lastDate) : ctx.refUTC;
    const grace = ctx.lastDate ? 14 * DAY_MS : 120 * DAY_MS;
    let yr = new Date(anchor).getUTCFullYear();
    if (Date.UTC(yr, m - 1, d) < anchor - grace) yr += 1;
    return yr;
  }
  function validDate(y, m, d) {
    if (!m || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCMonth() === m - 1;
  }
  /** Find a date anywhere in text. Returns { iso, text (rest with date removed) } or null. */
  function extractDate(text, ctx) {
    for (const p of DATE_PATTERNS) {
      const m = text.match(p.re);
      if (!m) continue;
      const [mo, d, y0] = p.get(m);
      const y = resolveYear(mo, d, y0, ctx);
      if (!validDate(y, mo, d)) continue;
      let rest = text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length);
      const before = text.slice(0, m.index);
      // drop a weekday word that sits right before or right after the date
      const wdBefore = before.match(new RegExp(WD_RE.source + '\\s*$', 'i'));
      if (wdBefore) rest = before.slice(0, wdBefore.index) + ' ' + text.slice(m.index + m[0].length);
      else rest = rest.replace(new RegExp('^\\s*[,\\-]?\\s*' + WD_RE.source, 'i'), ' ');
      return { iso: iso(y, mo, d), text: rest };
    }
    return null;
  }
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dateLabels(isoDate) {
    if (!isoDate) return { date: 'Date?', short: 'Date?' };
    const dt = new Date(toUTC(isoDate));
    const short = `${MONTH_NAMES[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
    return { date: `${WEEKDAYS[dt.getUTCDay()]} ${short}`, short };
  }

  /* ---------- times ---------- */
  const TIME_LABELS = [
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
  function normTime(s) {
    if (!s) return null;
    s = String(s).trim().toLowerCase().replace(/\./g, '');
    let m = s.match(/^(\d{1,2}):(\d{2})\s*([ap])?m?$/) || s.match(/^(\d{1,2})()\s*([ap])m?$/) || s.match(/^(\d{2})(\d{2})h?$/);
    if (!m) return null;
    let h = +m[1]; const min = m[2] ? +m[2] : 0; const ap = m[3];
    if (ap === 'p' && h < 12) h += 12;
    if (ap === 'a' && h === 12) h = 0;
    if (h > 23 || min > 59) return null;
    return `${pad(h)}:${pad(min)}`;
  }
  const TIME_TEXT = { load_in: 'Load-in', show: 'Show', load_out: 'Load-out', arrival: 'Arrive', checkout: 'Checkout', bus_call: 'Bus call', doors: 'Doors', soundcheck: 'Soundcheck' };
  function extractTimes(text) {
    const times = {};
    const hints = [];
    const rest = text.replace(TIME_RE, (all, label, t) => {
      const key = (TIME_LABELS.find(([re]) => re.test(label.trim())) || [null, 'other'])[1];
      const nt = normTime(t);
      if (!nt) return all;
      if (!times[key]) times[key] = nt;
      if (/^call|crew call/i.test(label)) hints.push('work');
      if (/^wrap/i.test(label)) hints.push('work');
      if (/^show|^set/i.test(label)) hints.push('show');
      times['_label_' + key] = label.trim();
      return ' ';
    });
    return { times, hints, text: rest };
  }

  /* ---------- day type / travel mode ---------- */
  const TYPE_RULES = [
    ['off', /(?<![A-Za-z])(day off|off day|day-off|dark day|rest day|off|dark)(?![A-Za-z])/i],
    ['travel', /(?<![A-Za-z])(travel(?:\s+day)?(?:\s+to)?|drive\s+day|bus\s+day|fly\s+day|drive\s+to|fly\s+to|flight\s+to|bus\s+to|travel)(?![A-Za-z])/i],
    ['work', /(?<![A-Za-z])(shoot(?:ing)?(?:\s+day)?|filming|film(?:\s+day)?|work(?:\s+day)?|prep(?:\s+day)?|rehearsals?|tech day)(?![A-Za-z])/i],
    ['event', /(?<![A-Za-z])(event(?:\s+day)?|convention|conference|expo|summit|trade show|keynote|meetings?)(?![A-Za-z])(?!\s+(?:center|centre|hall|ctr|room))/i],
    ['show', /(?<![A-Za-z])(show(?:\s+day)?|gig|concert|performance)(?![A-Za-z])/i],
  ];
  const MODE_RULES = [
    ['bus', /(?<![A-Za-z])(tour bus|bus|coach|sleeper)(?![A-Za-z])/i],
    ['fly', /(?<![A-Za-z])(fly(?:ing)?|flight|flies|plane)(?![A-Za-z])/i],
    ['drive', /(?<![A-Za-z])(drive|driving|van|sprinter)(?![A-Za-z])/i],
  ];
  /** Returns { type, matches[] } — "off" wins; a working type (show/work/event) beats "travel" (fly-in shoot day). */
  function classifyType(s) {
    if (!s) return null;
    const found = [];
    for (const [type, re] of TYPE_RULES) {
      const g = new RegExp(re.source, 'gi');
      let m;
      while ((m = g.exec(String(s)))) { found.push({ type, index: m.index, match: m[0] }); if (!m[0]) break; }
    }
    if (!found.length) return null;
    found.sort((a, b) => a.index - b.index);
    const off = found.find((f) => f.type === 'off' && f.match.length > 2) || found.find((f) => f.type === 'off');
    const working = found.find((f) => f.type === 'show' || f.type === 'work' || f.type === 'event');
    const pick = off || working || found[0];
    return { type: pick.type, index: pick.index, match: pick.match, matches: found.map((f) => f.match) };
  }
  function classifyMode(s) {
    if (!s) return null;
    for (const [mode, re] of MODE_RULES) { const m = String(s).match(re); if (m) return { mode, match: m[0] }; }
    if (/^(none|n\/a|-)$/i.test(String(s).trim())) return { mode: 'none', match: s };
    return null;
  }

  /* ---------- cities ---------- */
  function findCity(text) {
    for (const p of CITY_PATTERNS) {
      const m = text.match(p.re);
      if (m) return { name: p.name, region: p.region, index: m.index, length: m[0].length };
    }
    const codeRe = new RegExp('(?<![A-Za-z])(' + Object.keys(CODES).filter((k) => CODES[k]).join('|') + ')(?![A-Za-z])');
    const m = text.match(codeRe);
    if (m) { const name = CODES[m[1]]; return { name, region: CITY_BY_KEY[cityKey(name)].region, index: m.index, length: m[0].length, code: m[1] }; }
    return null;
  }
  function findState(text, afterCity) {
    if (afterCity != null) {
      const m = text.slice(afterCity).match(/^\s*,?\s*(D\.C\.|[A-Za-z]{2})(?![A-Za-z])/);
      if (m) {
        const code = m[1].replace(/\./g, '').toUpperCase();
        if (STATES[code]) return { code, index: afterCity + m.index, length: m[0].length };
      }
      return null;
    }
    const g = /(?<![A-Za-z])([A-Z]{2})(?![A-Za-z])/g;
    let m;
    while ((m = g.exec(text))) if (STATES[m[1]]) return { code: m[1], index: m.index, length: 2 };
    return null;
  }
  /** Parse a city cell / fragment: "Austin, TX" → {city:'Austin', region:'TX'}; unknown text is kept as-is. */
  function parseCityCell(cell) {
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
  function venueIndex(venues) {
    const list = [];
    (venues || []).forEach((v) => {
      const names = new Set([norm(v.official_name), ...(VENUE_ALIASES[v.id] || [])]);
      (v.alt_names || []).forEach((a) => { const n = norm(String(a).replace(/\(.*?\)/g, '')); if (n && !/\d/.test(n)) names.add(n); });
      names.forEach((n) => list.push({ id: v.id, alias: n, re: aliasRe(n) }));
    });
    return list.sort((a, b) => b.alias.length - a.alias.length);
  }
  function venueCityGroup(venues, city) {
    const k = cityKey(city);
    if (!k) return [];
    const keys = METRO[k] || [k];
    return (venues || []).filter((v) => keys.includes(cityKey(v.address && v.address.city)));
  }
  function findVenue(text, venues, idx) {
    idx = idx || venueIndex(venues);
    for (const e of idx) { const m = String(text).match(e.re); if (m) return { id: e.id, index: m.index, length: m[0].length }; }
    return null;
  }
  /**
   * Match a stop to the 13 sourced venues.
   * status: matched | suggested | choose | custom | none
   */
  function matchVenue({ venueText, city }, venues) {
    const vt = clean(venueText);
    const byName = vt ? findVenue(vt, venues) : null;
    if (byName) return { status: 'matched', venue_id: byName.id, candidates: [byName.id] };
    const group = venueCityGroup(venues, city);
    if (group.length && !vt) {
      if (group.length === 1) return { status: 'suggested', venue_id: group[0].id, candidates: [group[0].id] };
      return { status: 'choose', venue_id: null, candidates: group.map((v) => v.id) };
    }
    if (city) return { status: 'custom', venue_id: null, candidates: group.map((v) => v.id) };
    return { status: 'none', venue_id: null, candidates: [] };
  }

  /* ---------- line parser ---------- */
  function finalizeStop(stop, ctx) {
    const profile = ctx.profile || 'touring';
    // venue / base
    if (stop.venue_id_hint) {
      stop.match = { status: 'matched', venue_id: stop.venue_id_hint, candidates: [stop.venue_id_hint] };
    } else {
      stop.match = matchVenue({ venueText: stop.venue_text, city: stop.city }, ctx.venues);
    }
    delete stop.venue_id_hint;
    const v = stop.match.venue_id && (ctx.venues || []).find((x) => x.id === stop.match.venue_id);
    if (v && !stop.city) { stop.city = v.address.city; }
    if (v && !stop.region) stop.region = v.address.region;
    if (!stop.region && stop.city) { const c = CITY_BY_KEY[cityKey(stop.city)]; if (c) stop.region = c.region; }
    if (stop.match.status === 'custom') {
      stop.custom_base = {
        name: clean(stop.venue_text) || `${stop.city || 'Unknown'} base`,
        city: stop.city || '', region: stop.region || '', kind: PROFILE_BASE_KIND[profile] || 'other',
      };
    }
    // day type default: a stop with a venue/base is a show/work/event day per trip type; otherwise travel
    if (!stop.type) {
      const hint = stop._hints && stop._hints[0];
      if (hint === 'show' && (profile === 'touring' || profile === 'creator_tour')) stop.type = 'show';
      else if (stop.match.status === 'matched' || clean(stop.venue_text) || hint) stop.type = PROFILE_DEFAULT_TYPE[profile] || 'show';
      else stop.type = 'travel';
      stop.type_guessed = true;
    }
    delete stop._hints;
    if (!stop.travel) stop.travel = ctx.defaultTravel || 'none';
    // unreadable?
    const issues = [];
    if (!stop.date) issues.push('No date found');
    if (!stop.city && stop.match.status === 'none') issues.push('No city or venue found');
    stop.issues = issues;
    stop.needs_look = issues.length > 0;
    if (stop.date) ctx.lastDate = stop.date;
    return stop;
  }

  function blankStop(lineNo, raw) {
    return { line: lineNo, raw, date: null, city: '', region: '', venue_text: '', type: null, travel: null, times: {}, notes: '' };
  }

  function parseTextLine(line, lineNo, ctx) {
    const stop = blankStop(lineNo, line);
    let text = ' ' + line.replace(/\t/g, ' | ') + ' ';
    const d = extractDate(text, ctx);
    if (d) { stop.date = d.iso; text = d.text; }
    const t = extractTimes(text);
    text = t.text;
    Object.keys(t.times).forEach((k) => { if (!k.startsWith('_')) stop.times[k] = t.times[k]; });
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
    // venue / base text = what's left, minus filler
    const pieces = text.split(/\s*(?:\||\s[-–—]{1,2}\s|^[-–—]+|[-–—]+$|,|;|\(|\))\s*/).map((p) => clean(p.replace(/^(to|at|in|@|day)\s+/i, '').replace(/^(to|at|in|@|day|and)$/i, ''))).filter(Boolean);
    if (!v) {
      const leftover = pieces.filter((p) => p.length > 1 && !/^[?!.#*]+$/.test(p));
      // if the city was not recognised, the first leftover piece may be the city (custom city outside our list)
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
  const HEADER_MAP = {
    date: ['date', 'day', 'show date', 'dates'],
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
  function splitCsvLine(line, delim) {
    const out = []; let cur = ''; let q = false;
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
  /** Generic CSV/TSV → array of rows (handles quoted fields, CRLF, BOM). */
  function parseCsv(text) {
    const src = String(text || '').replace(/^\uFEFF/, '');
    const lines = src.split(/\r?\n/);
    const first = lines.find((l) => l.trim()) || '';
    const delim = first.includes('\t') ? '\t' : first.split(';').length > first.split(',').length ? ';' : ',';
    // join lines that end inside quotes
    const rows = []; let buf = null;
    for (const l of lines) {
      buf = buf == null ? l : buf + '\n' + l;
      if ((buf.match(/"/g) || []).length % 2 === 0) { rows.push(splitCsvLine(buf, delim)); buf = null; }
    }
    if (buf != null) rows.push(splitCsvLine(buf, delim));
    return rows.filter((r) => r.some((c) => c !== ''));
  }
  const normHeader = (h) => String(h || '').toLowerCase().replace(/[_\-/]+/g, ' ').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
  function mapHeaders(headers) {
    const map = {};
    headers.forEach((h, i) => {
      const n = normHeader(h);
      for (const [key, names] of Object.entries(HEADER_MAP)) if (map[key] == null && names.includes(n)) { map[key] = i; return; }
    });
    return map;
  }
  function looksLikeCsv(text) {
    const first = (String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).find((l) => l.trim()) || '');
    if (!/[\t,;]/.test(first)) return false;
    const rows = parseCsv(first);
    const map = mapHeaders(rows[0] || []);
    return map.date != null && (map.city != null || map.venue != null);
  }

  function parseCsvRows(rows, ctx) {
    const map = mapHeaders(rows[0]);
    const get = (r, k) => (map[k] != null ? String(r[map[k]] || '').trim() : '');
    const stops = [];
    rows.slice(1).forEach((r, i) => {
      const raw = r.join(' | ');
      const stop = blankStop(i + 2, raw);
      const dateCell = get(r, 'date');
      const d = dateCell ? extractDate(' ' + dateCell + ' ', ctx) : null;
      if (d) stop.date = d.iso;
      const cc = parseCityCell(get(r, 'city'));
      stop.city = cc.city; stop.region = get(r, 'region').toUpperCase().replace(/\./g, '') || cc.region;
      stop.venue_text = get(r, 'venue');
      const ty = classifyType(get(r, 'type'));
      if (ty) stop.type = ty.type;
      const mo = classifyMode(get(r, 'travel'));
      if (mo) stop.travel = mo.mode;
      ['load_in', 'show', 'load_out', 'arrival', 'checkout'].forEach((k) => { const t = normTime(get(r, k)); if (t) stop.times[k] = t; });
      stop.notes = get(r, 'notes');
      if (stop.notes) {
        const t = extractTimes(' ' + stop.notes + ' ');
        Object.keys(t.times).forEach((k) => { if (!k.startsWith('_') && !stop.times[k]) stop.times[k] = t.times[k]; });
        if (!stop.type) { const nt = classifyType(stop.notes); if (nt) stop.type = nt.type; }
      }
      if (!stop.city && !stop.venue_text) {
        // maybe the venue column holds both, or row is junk
        const c = findCity(raw);
        if (c) { stop.city = c.name; stop.region = c.region; }
      }
      if (map.load_in != null && /call/.test(normHeader(rows[0][map.load_in]))) stop._hints = ['work'];
      stops.push(finalizeStop(stop, ctx));
    });
    return stops;
  }

  /* ---------- public: parse ---------- */
  /**
   * parse(text, { profile, venues, refDate:'YYYY-MM-DD', format:'auto'|'text'|'csv' })
   * → { format, name, stops[], counts }
   */
  function parse(text, opts = {}) {
    const venues = opts.venues || root.NOMADIC_VENUES || [];
    const ref = opts.refDate || new Date().toISOString().slice(0, 10);
    const ctx = { profile: opts.profile || 'touring', venues, venueIdx: venueIndex(venues), refUTC: toUTC(ref), lastDate: null, defaultTravel: opts.defaultTravel || null };
    const src = String(text || '').replace(/^\uFEFF/, '');
    const format = opts.format && opts.format !== 'auto' ? opts.format : looksLikeCsv(src) ? 'csv' : 'text';
    let name = '';
    let stops = [];
    if (format === 'csv') {
      const rows = parseCsv(src);
      stops = rows.length > 1 ? parseCsvRows(rows, ctx) : [];
    } else {
      src.split(/\r?\n/).forEach((line, i) => {
        if (!line.trim()) return;
        if (/^\s*(#|\/\/)/.test(line)) return; // comment lines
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
    if (modes.length && new Set(modes).size === 1 && modes[0] === 'bus') stops.forEach((s) => { if (!s.travel || s.travel === 'none') { s.travel = modes[0]; s.travel_inferred = true; } });
    const counts = { total: stops.length, matched: 0, suggested: 0, choose: 0, custom: 0, needs_look: 0 };
    stops.forEach((s) => { if (s.match.status in counts) counts[s.match.status]++; if (s.needs_look) counts.needs_look++; });
    return { format, name, stops, counts };
  }

  /* ---------- sample routings (also used by tests) ---------- */
  const SAMPLES = {
    touring: {
      label: 'Touring', profile: 'touring', has_bus: true,
      text: [
        'Halyard Lights — Midwest run',
        'Thu Dec 10 - Nashville, TN - Bridgestone Arena - Show - Load-in 08:00 - Show 20:30 - Load-out 23:00',
        '12/11 St. Louis MO - Day off - Arrive 08:30',
        'Sat 12/12 | St. Louis | Enterprise Center | Show | Bus | Load-in 08:00 | Show 20:15 | Load-out 22:45',
        '12/13 Travel to Chicago (bus) - Arrive 08:00',
        'Mon Dec 14 Chicago United Center SHOW Load-in 08:00 Show 20:30 Load-out 23:00',
      ].join('\n'),
    },
    touring_csv: {
      label: 'Touring CSV', profile: 'touring', has_bus: true,
      text: [
        'date,city,state,venue,type,travel,load_in,show,load_out,notes',
        '2027-01-15,Washington,DC,Capital One Arena,show,bus,09:00,20:00,23:30,',
        '2027-01-16,New York,NY,,off,bus,,,,"Day off, hotel near the Garden"',
        '2027-01-17,New York,NY,Madison Square Garden,show,bus,08:00,20:00,23:30,',
        '2027-01-18,Brooklyn,NY,Barclays Center,show,bus,08:00,19:30,23:00,Arrive 06:30',
      ].join('\n'),
    },
    film: {
      label: 'Film shoot', profile: 'film_production', has_bus: true,
      text: [
        'Northbound — Unit B shoot block',
        'Tue Jan 12 - Atlanta GA - Pinewood Studios - Shoot - Call 06:00 - Wrap 19:00',
        'Wed Jan 13 - Atlanta GA - Pinewood Studios - Shoot - Call 06:00 - Wrap 20:00',
        'Thu Jan 14 - Atlanta GA - Day off',
        'Fri Jan 15 - Fly to Los Angeles - Hollywood Bowl - Shoot - Call 05:30 - Wrap 18:00',
      ].join('\n'),
    },
    convention: {
      label: 'Convention', profile: 'convention', has_bus: false,
      text: [
        'Date\tCity\tVenue\tType\tTravel\tCall\tNotes',
        '3/2\tAustin, TX\t\ttravel\tfly\t\tArrive 14:00',
        '3/3\tAustin, TX\tMoody Center\tevent\t\t07:00\tExhibit hall load-in',
        '3/4\tAustin, TX\tMoody Center\tevent\t\t07:30\t',
        '3/5\tSeattle, WA\tClimate Pledge Arena\tevent\tfly\t08:00\tArrive 06:45',
      ].join('\n'),
    },
    messy: {
      label: 'Messy', profile: 'touring', has_bus: true,
      text: [
        'NOMADIC TEST RUN',
        'Fri 12/4 nashville tn ryman load-in 9am show 8pm',
        '12/5 Nashville - show',
        '???? call the promoter about parking',
        'Sun Dec 6 -- LA -- day off',
        '12/7 Kia Forum, Inglewood CA, Show',
        '12/8 Denver CO - Mission Ballroom - Show - Load in 10:00',
        '12/9 Kansas City - drive day',
        'Atlanta - show',
      ].join('\n'),
    },
  };

  return {
    parse, parseCsv, looksLikeCsv, matchVenue, findVenue, venueCityGroup, parseCityCell, classifyType, classifyMode,
    normTime, extractDate, dateLabels, norm, STATES, CITIES, SAMPLES, PROFILE_BASE_KIND, PROFILE_DEFAULT_TYPE, TIME_TEXT,
  };
});
