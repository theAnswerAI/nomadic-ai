/* Shared chrome: topbar, tab bar, toast, icons, tiny helpers. No framework, no build. */
(function () {
  const ICONS = {
    logo: '<path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>',
    back: '<path d="M15 18l-6-6 6-6"/>',
    day: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/>',
    venue: '<path d="M3 21h18M5 21V10l7-5 7 5v11"/><path d="M10 21v-5h4v5"/>',
    stays: '<path d="M3 20V8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12"/><path d="M3 15h18M7 11h3"/>',
    rooming: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    rides: '<path d="M5 17h14M6 17l1.5-6h9L18 17"/><circle cx="8" cy="18.5" r="1.5"/><circle cx="16" cy="18.5" r="1.5"/><path d="M9 11V8h6v3"/>',
    runner: '<path d="M3 7h11v10H3zM14 10h4l3 3v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    itinerary: '<path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    export: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>',
    regen: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>',
    paste: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M8 12h8M8 16h5"/>',
    sheet: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    up: '<path d="M18 15l-6-6-6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
    upload: '<path d="M12 21V9M7 14l5-5 5 5"/><path d="M5 3h14"/>',
    map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
    close: '<path d="M18 6L6 18M6 6l12 12"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    print: '<path d="M6 9V2h12v7"/><rect x="2" y="9" width="20" height="9" rx="2"/><path d="M6 14h12v8H6z"/>',
  };
  const icon = (name, size = 18, stroke = 'currentColor', sw = 2) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  const qs = (k) => new URLSearchParams(location.search).get(k);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Active trip label: sample vs the user's own saved trip */
  function tripLabel() {
    try {
      const t = window.NomadicStore && window.NomadicStore.load();
      if (t && !t.is_sample) return `<a class="sample-pill trip-pill" href="index.html" title="Your saved trip (stored in this browser)">${esc(t.name.length > 16 ? t.name.slice(0, 15) + '…' : t.name)}</a>`;
      if (t) return '<span class="sample-pill" title="Sample trip: people, rooming, rides and schedules are fictional. Hotels and venue facts are real and sourced.">Sample trip</span>';
    } catch (e) { /* fall through */ }
    return '<span class="sample-pill" title="Everything on this screen except sourced venue facts is fictional sample data">Sample data</span>';
  }

  function topbar({ title, meta, back }) {
    const el = document.getElementById('topbar');
    if (!el) return;
    const left = back
      ? `<a class="back-btn" href="${back}" aria-label="Back">${icon('back')}</a>
         <div class="page-head"><div class="page-title">${title}</div>${meta ? `<div class="page-meta">${meta}</div>` : ''}</div>`
      : `<div class="logo"><div class="logo-mark">${icon('logo', 18, 'white')}</div>
           <div class="logo-text"><span class="logo-name">Nomadic AI</span><span class="logo-tag">Show-day layer</span></div></div>`;
    const here = location.pathname.split('/').pop();
    const tools = `<div class="top-tools">
        <a class="top-tool ${here === 'routing.html' ? 'active' : ''}" href="routing.html" aria-label="Paste a routing" title="Paste a routing">${icon('paste', 17)}</a>
        <a class="top-tool ${here === 'exports.html' ? 'active' : ''}" href="exports.html" aria-label="Exports" title="Exports: one-sheet, rooming CSV">${icon('sheet', 17)}</a>
      </div>`;
    el.className = 'topbar reveal';
    el.innerHTML = `${left}${tools}${tripLabel()}`;
  }

  function tabbar(active) {
    const tabs = [
      ['day', 'Day', 'index.html', 'day'],
      ['venue', 'Venue', 'venue.html', 'venue'],
      ['stays', 'Stays', 'search.html', 'stays'],
      ['rooming', 'Rooming', 'rooming.html', 'rooming'],
      ['rides', 'Rides', 'rides.html', 'rides'],
    ];
    const nav = document.createElement('nav');
    nav.className = 'tabbar';
    nav.setAttribute('aria-label', 'Main');
    nav.innerHTML = `<div class="tabbar-inner">${tabs
      .map(([k, label, href, ic]) => `<a class="tab ${k === active ? 'active' : ''}" href="${href}" ${k === active ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`)
      .join('')}</div>`;
    document.body.appendChild(nav);
  }

  let toastTimer;
  function toast(msg) {
    let t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function download(filename, text, type = 'text/csv;charset=utf-8') {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /** Read a File (from <input type=file>) as text. */
  function readFile(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(r.error);
      r.readAsText(file);
    });
  }

  /** Copy text to clipboard; falls back to a hidden textarea (works on file://). */
  async function copyText(text) {
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* fallback */ }
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  /* Bottom sheet / modal. Returns the sheet body element. */
  function openSheet(title, html) {
    closeSheet();
    const wrap = document.createElement('div');
    wrap.className = 'sheet-overlay';
    wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-head"><h2 class="h2">${esc(title)}</h2><button class="back-btn" data-close aria-label="Close">${icon('close', 16)}</button></div>
      <div class="sheet-body">${html}</div></div>`;
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) closeSheet(); });
    document.addEventListener('keydown', sheetKey);
    document.body.appendChild(wrap);
    document.body.classList.add('sheet-open');
    const f = wrap.querySelector('input, select, textarea, button:not([data-close])');
    if (f) setTimeout(() => f.focus(), 30);
    return wrap.querySelector('.sheet-body');
  }
  function sheetKey(e) { if (e.key === 'Escape') closeSheet(); }
  function closeSheet() {
    document.querySelectorAll('.sheet-overlay').forEach((x) => x.remove());
    document.body.classList.remove('sheet-open');
    document.removeEventListener('keydown', sheetKey);
  }

  /* yes / no / unknown segmented control */
  function triSeg(name, value) {
    const v = value === 'yes' || value === 'no' ? value : 'unknown';
    return `<div class="tri" role="radiogroup" data-tri="${name}">${['yes', 'no', 'unknown'].map((o) =>
      `<button type="button" role="radio" aria-checked="${o === v}" class="${o === v ? 'active ' + o : ''}" data-v="${o}">${o === 'unknown' ? 'Unknown' : o === 'yes' ? 'Yes' : 'No'}</button>`).join('')}</div>`;
  }
  function wireTri(root) {
    root.addEventListener('click', (e) => {
      const b = e.target.closest('.tri button'); if (!b) return;
      const g = b.parentElement;
      g.querySelectorAll('button').forEach((x) => { const on = x === b; x.className = on ? 'active ' + x.dataset.v : ''; x.setAttribute('aria-checked', on); });
    });
  }
  const triValue = (root, name) => { const b = root.querySelector(`[data-tri="${name}"] button.active`); return b ? b.dataset.v : 'unknown'; };

  function footer(extra = '') {
    const f = document.createElement('p');
    f.className = 'foot';
    f.innerHTML = `Prototype. <b>Hotels</b> shown with a Google Maps or web-search badge are real (name, address, phone, rating); their road-intel facts stay <b>unverified</b> until someone confirms them. People, rooming, rides, runner requests, itineraries and the starter run are <b>sample data</b>. Venue facts come from official sources listed on the venue screen; anything unverified is marked unknown. No live booking. Your trip is saved only in this browser. ${extra}`;
    document.querySelector('.app').appendChild(f);
  }

  /** Active trip + stop (if the store is loaded on this page). */
  function activeDay() {
    try {
      const S = window.NomadicStore; if (!S) return null;
      const trip = S.load(); const day = S.getDay(trip, qs('day'));
      return day ? { trip, day } : null;
    } catch (e) { return null; }
  }
  /** On Stage 2 sample-only screens: say plainly which stop the sample is for, vs the user's current stop. */
  function sampleScreenNote(sampleLabel) {
    const a = activeDay();
    const el = document.createElement('section');
    el.className = 'section reveal d1';
    el.style.marginTop = '0';
    const cur = a ? `${a.day.city || 'Stop'}, ${a.day.short}` : '';
    el.innerHTML = `<div class="note"><strong>SAMPLE screen.</strong> This flow shows fictional sample data for ${esc(sampleLabel)}${cur && !cur.startsWith(sampleLabel.split(',')[0]) ? `; your current stop is <b style="color:var(--steel-pale);font-weight:500">${esc(cur)}</b>` : ''}. Live booking and dispatch come in a later stage.</div>`;
    const tb = document.getElementById('topbar');
    tb.parentNode.insertBefore(el, tb.nextSibling);
    return a;
  }

  window.NA = { activeDay, sampleScreenNote, icon, qs, esc, topbar, tabbar, toast, download, readFile, copyText, openSheet, closeSheet, triSeg, wireTri, triValue, footer };
})();
