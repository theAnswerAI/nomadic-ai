'use client';
import { useEffect, useState } from 'react';
import { ExternalLink, Link2, RefreshCw } from 'lucide-react';
import { api, errMsg } from './client';
import { CopyButton, Modal, Spinner, useToast } from './ui';

export interface ShareInfo { share_enabled: boolean; share_token: string | null; share_url: string | null }

/** Shared logic for the topbar modal and the Exports panel. */
export function useShare(tourId: string, onChange?: (enabled: boolean) => void) {
  const toast = useToast();
  const [info, setInfo] = useState<ShareInfo | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    api<ShareInfo>(`/api/tours/${tourId}/share`).then((r) => { if (live) setInfo(r); }).catch((e) => toast(errMsg(e), 'error'));
    return () => { live = false; };
  }, [tourId, toast]);
  const set = async (enabled: boolean, rotate = false) => {
    setBusy(true);
    try {
      const r = await api<ShareInfo>(`/api/tours/${tourId}/share`, { body: { enabled, rotate } });
      setInfo(r);
      onChange?.(r.share_enabled);
      toast(r.share_enabled ? (rotate ? 'New link created — old link no longer works' : 'Team share link is on') : 'Sharing turned off', 'success');
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };
  return { info, busy, set };
}

export function SharePanel({ tourId, onChange }: { tourId: string; onChange?: (enabled: boolean) => void }) {
  const { info, busy, set } = useShare(tourId, onChange);
  if (!info) return <div className="empty"><Spinner /></div>;
  return (
    <div className="stack">
      <div className="row-between">
        <div className="grow">
          <div className="h3">Read-only team link</div>
          <div className="sub small">Anyone with the link sees stops, hotels, road intel and crew room numbers. No login, no editing.</div>
        </div>
        <div className="seg">
          <button className={info.share_enabled ? 'on yes' : ''} onClick={() => !info.share_enabled && set(true)} disabled={busy}>On</button>
          <button className={!info.share_enabled ? 'on' : ''} onClick={() => info.share_enabled && set(false)} disabled={busy}>Off</button>
        </div>
      </div>
      {info.share_enabled && info.share_url ? (
        <>
          <div className="search-wrap"><Link2 size={15} /><input className="input mono" readOnly value={info.share_url} onFocus={(e) => e.target.select()} /></div>
          <div className="btn-row">
            <CopyButton className="btn primary sm" text={info.share_url} label="Copy link" />
            <a className="btn sm" href={info.share_url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open share page</a>
            <button className="btn sm ghost" onClick={() => set(true, true)} disabled={busy}><RefreshCw size={14} /> New link</button>
          </div>
        </>
      ) : (
        <div className="note">Sharing is off. Turn it on to create a link for crew, drivers and promoters.</div>
      )}
    </div>
  );
}

export default function ShareModal({ tourId, onClose, onChange }: { tourId: string; onClose: () => void; onChange?: (enabled: boolean) => void }) {
  return (
    <Modal title="Share with team" sub="Read-only tour sheet — safe to drop in the crew group chat." onClose={onClose}>
      <SharePanel tourId={tourId} onChange={onChange} />
    </Modal>
  );
}
