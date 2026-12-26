import { error, handle, json, readJson, requireTour, type IdParams } from '@/lib/http';
import { parseRouting, type ParsedStop } from '@/lib/parser';
import { createStops, listHotels, listVenues, type StopInput } from '@/lib/repo';

export const runtime = 'nodejs';

/** POST { text, commit?: boolean, replace?: boolean, refDate?: 'YYYY-MM-DD', stops?: ParsedStop[] }
 *  Without commit: returns a parse preview. With commit: saves the readable stops (or the edited `stops` you send back). */
export const POST = handle(async (req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  const b = await readJson<{ text?: string; commit?: boolean; replace?: boolean; refDate?: string; stops?: ParsedStop[] }>(req);
  const venues = await listVenues();
  let parsed: ParsedStop[];
  let preview = null;
  if (Array.isArray(b.stops) && b.commit) {
    parsed = b.stops;
  } else {
    const text = String(b.text || '');
    if (!text.trim()) return error('Paste a routing (text, CSV or TSV) in "text"');
    if (text.length > 100_000) return error('Routing text is too long (100k chars max)');
    preview = parseRouting(text, venues, { profile: tour.profile, refDate: b.refDate });
    parsed = preview.stops;
    if (!b.commit) return json(preview);
  }
  const usable = parsed.filter((s) => s.date_iso && s.city);
  const skipped = parsed.length - usable.length;
  const inputs: StopInput[] = [];
  for (const s of usable) {
    const hotels = s.venue_id ? await listHotels({ venueId: s.venue_id, limit: 3 }) : [];
    inputs.push({
      date_iso: s.date_iso, end_date_iso: s.end_date_iso, city: s.city, region: s.region, venue_id: s.venue_id,
      venue_name: s.venue_name, venue_address: s.venue_address, day_type: s.day_type, travel_mode: s.travel_mode,
      load_in_time: s.load_in_time, show_time: s.show_time, load_out_time: s.load_out_time, notes: s.notes || null,
      shortlisted_hotel_ids: hotels.map((h) => h.id),
    });
  }
  const stops = await createStops(tour.id, inputs, { replace: !!b.replace });
  return json({ ...(preview || {}), saved: inputs.length, skipped, stops }, 201);
});
