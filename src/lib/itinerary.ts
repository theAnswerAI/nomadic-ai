/* Nomadic AI — day-off itinerary builder.
   Anthropic (ANTHROPIC_API_KEY) → OpenAI (OPENAI_API_KEY) → deterministic stub preview. */
import Anthropic from '@anthropic-ai/sdk';
import type { ItineraryBlock, ItineraryPrefs, ItineraryResult, TourStop } from './types';

export const ANTHROPIC_MODEL = 'claude-opus-5-5';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

const INTERESTS = ['food', 'coffee', 'music', 'museums', 'outdoors', 'fitness', 'shopping', 'nightlife', 'rest', 'laundry', 'sightseeing'];

export function normalizePrefs(input: Record<string, unknown>, stop: TourStop | null): ItineraryPrefs {
  const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const time = (v: unknown, d: string) => (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v) ? v.padStart(5, '0') : d);
  const interests = Array.isArray(input.interests)
    ? [...new Set(input.interests.filter((x): x is string => typeof x === 'string').map((x) => x.trim().toLowerCase()).filter(Boolean))].slice(0, 8)
    : [];
  const party = Math.min(Math.max(Math.trunc(Number(input.party_size) || 1), 1), 60);
  return {
    stop_id: stop?.id ?? null,
    city: str(input.city, 120) || stop?.city || '',
    region: str(input.region, 60) || stop?.region || '',
    date_iso: str(input.date_iso, 10) || stop?.date_iso || '',
    base_address: str(input.base_address, 300) || stop?.venue_address || '',
    interests: interests.length ? interests : ['food', 'coffee', 'rest'],
    budget: (['low', 'mid', 'high'] as const).find((b) => b === input.budget) || 'mid',
    pace: (['chill', 'balanced', 'packed'] as const).find((b) => b === input.pace) || 'balanced',
    start_time: time(input.start_time, '11:00'),
    end_time: time(input.end_time, '22:00'),
    party_size: party,
    dietary: str(input.dietary, 200) || undefined,
    notes: str(input.notes, 1000) || undefined,
  };
}

/* ---------- deterministic stub ---------- */
const TEMPLATES: Record<string, { title: string; description: string; category: string; cost: Record<'low' | 'mid' | 'high', string> }> = {
  coffee: { title: 'Coffee at a local roaster', description: 'Find an independent café near the hotel; ask the desk for their favourite.', category: 'coffee', cost: { low: '$5', mid: '$8', high: '$12' } },
  food: { title: 'Sit-down meal at a local favourite', description: 'Pick a spot known for the city\'s signature dish; book ahead for groups over 4.', category: 'food', cost: { low: '$15', mid: '$35', high: '$80' } },
  music: { title: 'Live music or record shopping', description: 'Check local listings for an early set or browse a record store.', category: 'music', cost: { low: '$0', mid: '$20', high: '$50' } },
  museums: { title: 'Museum or gallery visit', description: 'Pick one museum and give it two hours; many have free or reduced days.', category: 'museums', cost: { low: '$0', mid: '$20', high: '$35' } },
  outdoors: { title: 'Walk in the nearest big park or riverfront', description: 'Daylight, fresh air and steps after days indoors.', category: 'outdoors', cost: { low: '$0', mid: '$0', high: '$0' } },
  fitness: { title: 'Workout', description: 'Hotel gym or a day pass at a nearby gym / climbing wall.', category: 'fitness', cost: { low: '$0', mid: '$20', high: '$40' } },
  shopping: { title: 'Pharmacy, grocery and essentials run', description: 'Restock toiletries, snacks and anything for the bus.', category: 'shopping', cost: { low: '$20', mid: '$40', high: '$80' } },
  nightlife: { title: 'Early drinks somewhere low-key', description: 'Pick a bar within walking distance of the hotel; keep it early before travel.', category: 'nightlife', cost: { low: '$15', mid: '$35', high: '$70' } },
  rest: { title: 'Protected rest block', description: 'Phone on DND, blackout curtains, no plans. Recovery is the priority on a day off.', category: 'rest', cost: { low: '$0', mid: '$0', high: '$0' } },
  laundry: { title: 'Laundry', description: 'Use guest laundry or a wash-and-fold service near the hotel; drop off early, pick up by evening.', category: 'laundry', cost: { low: '$10', mid: '$25', high: '$40' } },
  sightseeing: { title: 'One signature landmark', description: 'See the thing the city is known for, then get back to the hotel.', category: 'sightseeing', cost: { low: '$0', mid: '$15', high: '$40' } },
};
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function buildStubItinerary(p: ItineraryPrefs): ItineraryResult {
  const city = [p.city, p.region].filter(Boolean).join(', ') || 'your city';
  const picks = p.interests.filter((i) => TEMPLATES[i]);
  // rest first (sleepers), then the other picks in order, with a meal always last
  const middle = picks.filter((i) => i !== 'rest' && i !== 'food');
  const slots = p.pace === 'chill' ? 3 : p.pace === 'packed' ? 6 : 4;
  const head = picks.includes('rest') ? ['rest'] : [];
  const chosen = [...head, ...middle.slice(0, Math.max(slots - head.length - 1, 0)), 'food'];
  const start = toMin(p.start_time), end = Math.max(toMin(p.end_time), start + 120);
  const step = Math.floor((end - start) / Math.max(chosen.length, 1));
  const blocks: ItineraryBlock[] = chosen.map((k, i) => {
    const t = TEMPLATES[k];
    const q = `${t.category} near ${p.base_address || city}`;
    return {
      time: fromMin(start + i * step), title: t.title, description: t.description, category: t.category,
      location: city, map_url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`, est_cost: t.cost[p.budget],
    };
  });
  return {
    title: `Day off in ${city}`,
    summary: `A ${p.pace} ${p.budget}-budget day for ${p.party_size} built from your preferences (${p.interests.join(', ')}). Preview only: add an AI key for specific places.`,
    city, date_iso: p.date_iso || null, blocks,
    tips: [
      'Confirm late checkout or a day room with the desk if you arrived overnight.',
      p.dietary ? `Dietary needs noted: ${p.dietary}. Check menus before you go.` : 'Ask the front desk which places are open late near the hotel.',
      'Share your plan with the TM and keep your phone charged for bus call changes.',
    ],
    provider: 'stub', generated_at: new Date().toISOString(),
  };
}

/* ---------- LLM providers ---------- */
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'summary', 'blocks', 'tips'],
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['time', 'title', 'description', 'category', 'location', 'est_cost'],
        properties: {
          time: { type: 'string', description: '24h HH:MM' },
          title: { type: 'string' },
          description: { type: 'string' },
          category: { type: 'string' },
          location: { type: 'string', description: 'Place name and neighbourhood or street' },
          est_cost: { type: 'string', description: 'Per-person estimate, e.g. "$15"' },
        },
      },
    },
    tips: { type: 'array', items: { type: 'string' } },
  },
} as const;

const SYSTEM = `You plan day-off itineraries for touring crews (musicians, production, drivers) who often work overnight.
Return a realistic plan for the given city and preferences: well-known, long-established places that are likely to still be open, near the given base address when one is provided.
Respect the time window, pace, budget and dietary notes. Mention when something should be verified (hours, reservations). Keep descriptions to one or two sentences.`;

const userPrompt = (p: ItineraryPrefs) =>
  `City: ${[p.city, p.region].filter(Boolean).join(', ')}\nDate: ${p.date_iso || 'unspecified'}\nBase / hotel address: ${p.base_address || 'unspecified'}\n` +
  `Time window: ${p.start_time}–${p.end_time}\nPace: ${p.pace}\nBudget: ${p.budget}\nParty size: ${p.party_size}\nInterests: ${p.interests.join(', ')}\n` +
  `${p.dietary ? `Dietary: ${p.dietary}\n` : ''}${p.notes ? `Notes: ${p.notes}\n` : ''}`;

interface LlmShape { title: string; summary: string; blocks: Omit<ItineraryBlock, 'map_url'>[]; tips: string[] }

function finish(p: ItineraryPrefs, raw: LlmShape, provider: 'anthropic' | 'openai', model: string): ItineraryResult {
  const city = [p.city, p.region].filter(Boolean).join(', ');
  return {
    title: String(raw.title || `Day off in ${city}`),
    summary: String(raw.summary || ''),
    city, date_iso: p.date_iso || null,
    blocks: (Array.isArray(raw.blocks) ? raw.blocks : []).slice(0, 12).map((b) => ({
      time: String(b.time || ''), title: String(b.title || ''), description: String(b.description || ''), category: String(b.category || ''),
      location: b.location ? String(b.location) : undefined, est_cost: b.est_cost ? String(b.est_cost) : undefined,
      map_url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.location || b.title} ${city}`)}`,
    })),
    tips: (Array.isArray(raw.tips) ? raw.tips : []).slice(0, 8).map(String),
    provider, model, generated_at: new Date().toISOString(),
  };
}

async function viaAnthropic(p: ItineraryPrefs): Promise<ItineraryResult> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 90_000, maxRetries: 1 });
  const res = await client.beta.messages.create({
    model: ANTHROPIC_MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA as unknown as Record<string, unknown> } },
    system: SYSTEM,
    messages: [{ role: 'user', content: userPrompt(p) }],
  });
  if (res.stop_reason === 'refusal') throw new Error('The model declined this request');
  if (res.stop_reason === 'max_tokens') throw new Error('Itinerary was cut off; try a shorter time window');
  const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  return finish(p, JSON.parse(text) as LlmShape, 'anthropic', res.model);
}

async function viaOpenAI(p: ItineraryPrefs): Promise<ItineraryResult> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      model: OPENAI_MODEL,
      response_format: { type: 'json_schema', json_schema: { name: 'itinerary', strict: true, schema: SCHEMA } },
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: userPrompt(p) }],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI responded ${res.status}`);
  const data = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('OpenAI returned no content');
  return finish(p, JSON.parse(content) as LlmShape, 'openai', data.model || OPENAI_MODEL);
}

export async function generateItinerary(p: ItineraryPrefs): Promise<{ itinerary: ItineraryResult; needsApiKey: boolean; provider: ItineraryResult['provider']; notice?: string }> {
  const providers: [string | undefined, (p: ItineraryPrefs) => Promise<ItineraryResult>][] = [
    [process.env.ANTHROPIC_API_KEY, viaAnthropic],
    [process.env.OPENAI_API_KEY, viaOpenAI],
  ];
  const errors: string[] = [];
  for (const [key, run] of providers) {
    if (!key) continue;
    try {
      const itinerary = await run(p);
      return { itinerary, needsApiKey: false, provider: itinerary.provider };
    } catch (e) {
      errors.push(e instanceof Error ? e.message : 'provider error');
    }
  }
  const itinerary = buildStubItinerary(p);
  return {
    itinerary, needsApiKey: errors.length === 0, provider: 'stub',
    notice: errors.length ? `AI provider failed (${errors.join('; ')}); showing a preference-matched preview.` : 'Needs API key: set ANTHROPIC_API_KEY or OPENAI_API_KEY for a place-specific plan. Showing a preference-matched preview.',
  };
}

export { INTERESTS };
