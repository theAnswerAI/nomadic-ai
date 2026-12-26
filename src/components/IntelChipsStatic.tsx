/* Server-safe road-intel chips (same look as the client IntelChips). */
import type { RoadIntel, Tri } from '@/lib/types';

const st = (t: Tri) => (t === 'yes' ? 'ok' : t === 'no' ? 'miss' : 'unk');
const q = (t: Tri) => (t === 'unknown' ? '?' : '');
const has = (s: string) => !!s && s !== 'unknown';

export function IntelChipsStatic({ intel: ri }: { intel: RoadIntel }) {
  const chips: [string, string, string][] = [
    ['bus', `Bus parking${q(ri.bus_parking)}`, st(ri.bus_parking)],
    ['day', `Day rooms${ri.day_rooms === 'yes' && has(ri.day_rooms_from) ? ` from ${ri.day_rooms_from}` : q(ri.day_rooms)}`, st(ri.day_rooms)],
    ['quiet', `Quiet floors${q(ri.quiet_floors)}`, st(ri.quiet_floors)],
    ['early', `Early check-in${q(ri.early_checkin)}`, st(ri.early_checkin)],
    ['late', `Late checkout${ri.late_checkout === 'yes' && has(ri.late_checkout_time) ? ` ${ri.late_checkout_time}` : q(ri.late_checkout)}`, st(ri.late_checkout)],
    ['food', `Late food${q(ri.late_food)}`, st(ri.late_food)],
    ['laundry', `Laundry${q(ri.laundry)}`, st(ri.laundry)],
    ['shop', `Shopping${q(ri.shopping)}`, st(ri.shopping)],
  ];
  return (
    <div className="chips">
      {chips.map(([k, label, cls]) => <span key={k} className={`chip ${cls}`}><span>{label}</span></span>)}
      {typeof ri.rate_usd === 'number' ? <span className="chip ok"><span>${ri.rate_usd}/night</span></span> : <span className="chip unk"><span>Rate?</span></span>}
    </div>
  );
}
