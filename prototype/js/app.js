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
  };
  const icon = (name, size = 18, stroke = 'currentColor', sw = 2) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  const qs = (k) => new URLSearchParams(location.search).get(k);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function topbar({ title, meta, back }) {
    const el = document.getElementById('topbar');
    if (!el) return;
    const left = back
      ? `<a class="back-btn" href="${back}" aria-label="Back">${icon('back')}</a>
         <div class="page-head"><div class="page-title">${title}</div>${meta ? `<div class="page-meta">${meta}</div>` : ''}</div>`
      : `<div class="logo"><div class="logo-mark">${icon('logo', 18, 'white')}</div>
           <div class="logo-text"><span class="logo-name">Nomadic AI</span><span class="logo-tag">Show-day layer</span></div></div>`;
    el.className = 'topbar reveal';
    el.innerHTML = `${left}<span class="sample-pill" title="Everything on this screen except sourced venue facts is fictional sample data">Sample data</span>`;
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

  function download(filename, text) {
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function footer(extra = '') {
    const f = document.createElement('p');
    f.className = 'foot';
    f.innerHTML = `Prototype. People, party, hotels, stays, rides, runner requests and itineraries are <b>sample data</b>. Venue facts come from official sources listed on the venue screen; anything unverified is marked unknown. No live booking. ${extra}`;
    document.querySelector('.app').appendChild(f);
  }

  window.NA = { icon, qs, esc, topbar, tabbar, toast, download, footer };
})();
