'use client';
import { useRef, useState } from 'react';
import { Braces, Download, FileDown, FileText, Printer, Share2 } from 'lucide-react';
import { slug } from '@/lib/exports';
import { downloadText, fmtDate, place, printElement } from './client';
import OneSheet from './OneSheet';
import { SharePanel } from './ShareModal';
import type { AppCtx } from './NomadicApp';

export default function ExportsView({ ctx }: { ctx: AppCtx }) {
  const { bundle } = ctx;
  const tid = bundle.tour.id;
  const [scope, setScope] = useState<string>('all');
  const sheetRef = useRef<HTMLDivElement>(null);
  const stops = scope === 'all' ? bundle.stops : bundle.stops.filter((s) => s.id === scope);
  const exp = (type: string, extra = '') => `/api/tours/${tid}/export?type=${type}${extra}`;

  const backup = () => {
    const data = { exported_at: new Date().toISOString(), app: 'nomadic-ai', version: '0.4.0', ...bundle };
    downloadText(`${slug(bundle.tour.name)}-backup.json`, JSON.stringify(data, null, 2), 'application/json');
  };

  return (
    <div className="view">
      <div className="view-head">
        <div><div className="field-label">Exports</div><h1 className="h1">Sheets & files</h1></div>
      </div>

      <div className="grid-main">
        <div className="stack">
          <div className="card card-pad stack">
            <div className="row-between">
              <div className="h3">Tour Manager One-Sheet</div>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <select className="select" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="One-sheet scope" style={{ maxWidth: 230 }}>
                  <option value="all">Whole tour ({bundle.stops.length} stops)</option>
                  {bundle.stops.map((s) => <option key={s.id} value={s.id}>{fmtDate(s.date_iso)} · {place(s)}</option>)}
                </select>
                <button className="btn primary" onClick={() => printElement(sheetRef.current)}><Printer size={15} /><span className="only-desktop">Print / Save PDF</span></button>
              </div>
            </div>
            <div ref={sheetRef}>
              <OneSheet tour={bundle.tour} stops={stops} hotels={bundle.hotels} members={bundle.members} bagCount={bundle.bags.length} />
            </div>
          </div>
        </div>

        <div className="stack">
          <div className="card card-pad stack">
            <div className="h3">Downloads</div>
            <a className="btn block" style={{ justifyContent: 'flex-start' }} href={exp('rooming')} download><Download size={15} /> Rooming list (.csv)</a>
            <a className="btn block" style={{ justifyContent: 'flex-start' }} href={exp('bags', ctx.stop ? `&stopId=${ctx.stop.id}` : '')} download><FileDown size={15} /> Bag-to-Room list (.csv)</a>
            <a className="btn block" style={{ justifyContent: 'flex-start' }} href={exp('markdown')} download><FileText size={15} /> One-sheet Markdown (.md)</a>
            <button className="btn block" style={{ justifyContent: 'flex-start' }} onClick={backup}><Braces size={15} /> Full JSON backup</button>
            <div className="small muted">CSV files open in Excel, Numbers or Google Sheets and are ready to email to hotel group sales.</div>
          </div>
          <div className="card card-pad">
            <div className="field-label"><Share2 size={11} /> Team share link</div>
            <SharePanel tourId={tid} onChange={(enabled) => ctx.setBundle((b) => ({ ...b, tour: { ...b.tour, share_enabled: enabled } }))} />
          </div>
        </div>
      </div>
    </div>
  );
}
