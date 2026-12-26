import { error, handle, json, requireTour, type IdParams } from '@/lib/http';
import {
  buildLyftLink, buildRunnerLinks, buildUberLink, generateBagListCsv, generateGroupBlockEmail, generateRoomingCsv,
  generateTourMarkdown, slug,
} from '@/lib/exports';
import { getHotel, hotelsForStops, listBags, listMembers, listStops, listVenues } from '@/lib/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const file = (body: string, filename: string, type: string) =>
  new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8`, 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store' } });

/** GET ?type=rooming|bags|markdown|group_email|rides|runner [&stopId=…] [&format=json] */
export const GET = handle(async (req: Request, { params }: IdParams) => {
  const { tour } = await requireTour((await params).id);
  const q = new URL(req.url).searchParams;
  const type = q.get('type') || 'markdown';
  const asJson = q.get('format') === 'json';
  const [stops, members, bags] = await Promise.all([listStops(tour.id), listMembers(tour.id), listBags(tour.id)]);
  const hotels = await hotelsForStops(stops);
  const stopId = q.get('stopId');
  const stop = stopId ? stops.find((s) => s.id === stopId) : stops.find((s) => s.selected_hotel_id) || stops[0];
  if (stopId && !stop) return error('Stop not found', 404);
  const hotel = stop?.selected_hotel_id ? hotels[stop.selected_hotel_id] ?? (await getHotel(stop.selected_hotel_id)) : null;
  const base = slug(tour.name);

  switch (type) {
    case 'rooming': {
      const csv = generateRoomingCsv(tour, stops, members, hotels, bags);
      return asJson ? json({ filename: `${base}-rooming.csv`, content: csv }) : file(csv, `${base}-rooming.csv`, 'text/csv');
    }
    case 'bags': {
      const csv = generateBagListCsv(tour, bags, members, hotel);
      return asJson ? json({ filename: `${base}-bag-list.csv`, content: csv }) : file(csv, `${base}-bag-list.csv`, 'text/csv');
    }
    case 'markdown': {
      const venues = Object.fromEntries((await listVenues()).map((v) => [v.id, v]));
      const md = generateTourMarkdown(tour, stops, hotels, members, venues);
      return asJson ? json({ filename: `${base}-one-sheet.md`, content: md }) : file(md, `${base}-one-sheet.md`, 'text/markdown');
    }
    case 'group_email': {
      if (!stop) return error('Tour has no stops yet');
      return json(generateGroupBlockEmail(tour, stop, hotel, members, { to: q.get('to') || undefined }));
    }
    case 'rides': {
      if (!stop) return error('Tour has no stops yet');
      const venueAddr = stop.venue_address || [stop.venue_name, stop.city, stop.region].filter(Boolean).join(', ');
      const hotelAddr = hotel?.address || null;
      return json({
        stop_id: stop.id,
        to_venue: { uber: buildUberLink({ pickupAddress: hotelAddr, dropoffAddress: venueAddr, dropoffNickname: stop.venue_name }), lyft: buildLyftLink({ pickupAddress: hotelAddr, dropoffAddress: venueAddr }) },
        to_hotel: hotelAddr ? { uber: buildUberLink({ pickupAddress: venueAddr, dropoffAddress: hotelAddr, dropoffNickname: hotel?.name }), lyft: buildLyftLink({ pickupAddress: venueAddr, dropoffAddress: hotelAddr }) } : null,
      });
    }
    case 'runner': {
      const items = (q.get('items') || '').split(/[,\n;]/).map((s) => s.trim()).filter(Boolean);
      const delivery = q.get('address') || hotel?.address || stop?.venue_address || '';
      if (!delivery) return error('No delivery address: select a hotel or pass address');
      return json(buildRunnerLinks({ deliveryAddress: delivery, items }));
    }
    default:
      return error('Unknown export type (rooming | bags | markdown | group_email | rides | runner)');
  }
});
