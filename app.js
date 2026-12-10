// Kleinod Düsseldorf – Karte, Blatt, Standort und Entfernung.
// Die Orte stehen in data/places.json.
(function () {
'use strict';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const WIDE = matchMedia('(min-width: 761px)');
const DARK = matchMedia('(prefers-color-scheme: dark)');
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

// ---------- Physik: Federn (Damping/Response wie bei Apple), Momentum, Gummiband ----------
function makeSpring(apply, x0, eps) {
  const s = {x: x0, v: 0, target: x0, raf: 0, k: 1, c: 1, last: 0};
  eps = eps || 0.3;
  function frame(t) {
    const dt = Math.min(0.064, (t - s.last) / 1000); s.last = t;
    const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
    for (let i = 0; i < n; i++) { const a = -s.k * (s.x - s.target) - s.c * s.v; s.v += a * h; s.x += s.v * h; }
    if (Math.abs(s.v) < eps * 6 && Math.abs(s.x - s.target) < eps) { s.x = s.target; s.v = 0; s.raf = 0; apply(s.x); return; }
    apply(s.x); s.raf = requestAnimationFrame(frame);
  }
  s.to = (target, o) => {
    o = o || {};
    s.target = target;
    if (o.velocity !== undefined) s.v = o.velocity;
    if (RM.matches || o.instant) { s.set(target); return; }
    const resp = o.response || 0.35, damp = o.damping === undefined ? 1 : o.damping;
    s.k = (2 * Math.PI / resp) ** 2; s.c = 4 * Math.PI * damp / resp;
    if (!s.raf) { s.last = performance.now(); s.raf = requestAnimationFrame(frame); }
  };
  s.stop = () => { if (s.raf) cancelAnimationFrame(s.raf); s.raf = 0; };
  s.set = x => { s.stop(); s.x = x; s.target = x; s.v = 0; apply(x); };
  return s;
}
const project = (v, d) => (v / 1000) * d / (1 - d);
const rubber = (over, dim) => (over * dim * 0.55) / (dim + 0.55 * Math.abs(over));
const banded = (raw, lo, hi, dim) => raw < lo ? lo - rubber(lo - raw, dim) : raw > hi ? hi + rubber(raw - hi, dim) : raw;
function tracker() {
  const h = [];
  return {
    add(y) { const t = performance.now(); h.push({y, t}); while (h.length > 2 && t - h[0].t > 100) h.shift(); },
    vel() {
      if (h.length < 2 || performance.now() - h[h.length - 1].t > 60) return 0;
      const a = h[0], b = h[h.length - 1];
      return (b.y - a.y) / Math.max(0.008, (b.t - a.t) / 1000);
    }
  };
}

// ---------- Entfernung ----------
function distance(a, b) { // Meter, Luftlinie
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function fmtDist(m) {
  const d = m < 1000 ? `${Math.round(m / 10) * 10} m` : m < 10000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 1000)} km`;
  if (m > 5000) return d;
  const min = Math.max(1, Math.round(m * 1.25 / 80)); // Umweg-Faktor 1,25, 80 m pro Minute
  return `${d} · ${min} Min.`;
}

// ---------- Zustand ----------
let CATS = [], CITIES = [], ALL = [], PLACES = [], city = '', SUGGEST = ''; // PLACES: nur die Orte der gewählten Stadt
let filter = 'Alle', query = '', current = 0;
let saved = new Set(store.get('kleinod-saved', []));
let visited = new Set(store.get('kleinod-visited', []));
const notes = store.get('kleinod-notes', {}); // {id: Text}, nur auf diesem Gerät
let me = null; // {lat, lon, acc}
const catColor = id => (CATS.find(c => c.id === id) || {color: '#555'}).color;
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const OPTS = () => ['Alle', 'Editor’s Choice', 'Merkliste', 'Besucht', ...CATS.map(c => c.id)];
const matches = p => {
  if (filter === 'Editor’s Choice' && !p.ec) return false;
  if (filter === 'Merkliste' && !saved.has(p.id)) return false;
  if (filter === 'Besucht' && !visited.has(p.id)) return false;
  if (CATS.some(c => c.id === filter) && p.cat !== filter) return false;
  if (query && !norm([p.name, p.hood, p.cat, p.type, p.addr].join(' ')).includes(norm(query))) return false;
  return true;
};
const shown = () => {
  const items = PLACES.filter(matches);
  return me ? items.slice().sort((a, b) => a.dist - b.dist) : items;
};
const byN = n => PLACES.find(p => p.n === n);

const chips = $('chips'), listEl = $('list'), detailEl = $('detail'), sheet = $('sheet'), scroller = $('scroller'), top = $('top'), locate = $('locate');

// ---------- Panel / Blatt: Inhalt ----------
function countFor(id) {
  if (id === 'Alle') return PLACES.length;
  if (id === 'Editor’s Choice') return PLACES.filter(p => p.ec).length;
  if (id === 'Merkliste') return PLACES.filter(p => saved.has(p.id)).length;
  if (id === 'Besucht') return PLACES.filter(p => visited.has(p.id)).length;
  return PLACES.filter(p => p.cat === id).length;
}
function renderChips() {
  chips.innerHTML = OPTS().map(id => {
    const c = CATS.find(x => x.id === id);
    return `<button class="chip" type="button" data-f="${esc(id)}" aria-pressed="${id === filter}" style="--c:${c ? c.color : 'var(--ink)'}">${c ? '<i></i>' : ''}${esc(id)} <small>${countFor(id)}</small></button>`;
  }).join('');
}
// Link zum Vorschlagsformular, mit der Stadt als Parameter; ohne eingetragenen Link kein Knopf
const suggestLink = () => SUGGEST ? `<a data-suggest href="${esc(SUGGEST + (SUGGEST.includes('?') ? '&' : '?') + 'stadt=' + encodeURIComponent(city))}" target="_blank" rel="noopener">Ort vorschlagen</a>` : '';
// ---------- Eigene Vorschläge: Code im Browser, Status in data/submissions.json ----------
let mine = store.get('kleinod-mine', []), subs = null; // mine: [{code, city, date}]
const STATUS = {eingereicht: 'Eingereicht', angenommen: 'Angenommen', abgelehnt: 'Abgelehnt'};
function newCode() { // 6 Zeichen ohne verwechselbare wie 0/O, 1/I
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(r, x => abc[x % abc.length]).join('');
}
function renderMine() {
  if (!mine.length) { $('mine').innerHTML = ''; return; }
  if (!subs) {
    subs = {};
    fetch('data/submissions.json', {cache: 'no-cache'}).then(r => r.ok ? r.json() : {items: []}).catch(() => ({items: []}))
      .then(d => { (d.items || []).forEach(s => { subs[s.code] = s; }); renderMine(); });
  }
  $('mine').innerHTML = `<h3>Deine Vorschläge</h3><ul>${mine.slice().reverse().map(m => {
    const s = subs[m.code], st = s && STATUS[s.status] ? s.status : 'eingereicht';
    const text = s && s.besucht ? (st === 'angenommen' ? 'Besucht und angenommen' : st === 'abgelehnt' ? 'Besucht, leider abgelehnt' : 'Besucht, Entscheidung folgt') : STATUS[st];
    return `<li><span><b>${esc(s && s.name || 'Vorschlag')}</b><span>${esc(m.city)} · ${new Date(m.date).toLocaleDateString('de-DE')} · Code ${esc(m.code)}</span></span>
      <em data-st="${st}">${text}</em>${st === 'angenommen' && s.place ? `<a href="#${esc(s.place)}">Ansehen</a>` : ''}${!s ? `<button type="button" data-remove="${esc(m.code)}" aria-label="Vorschlag ${esc(m.code)} entfernen">Entfernen</button>` : ''}</li>`;
  }).join('')}</ul><p class="hint">Nicht abgeschickt? Dann entferne den Eintrag. Deine Vorschläge sind nur auf diesem Gerät gespeichert.</p>`;
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-suggest]');
  if (a) { // Code an Tally mitgeben und hier merken
    const code = newCode();
    a.href = a.href.replace(/&code=[^&]*$/, '') + '&code=' + code;
    mine.push({code, city, date: new Date().toISOString()}); store.set('kleinod-mine', mine); renderMine();
  }
  const rm = e.target.closest('[data-remove]');
  if (rm) { mine = mine.filter(m => m.code !== rm.dataset.remove); store.set('kleinod-mine', mine); renderMine(); }
});
function renderList() {
  const items = shown();
  $('suggest').innerHTML = SUGGEST && PLACES.length ? `<p>Kennt ihr schon einen Ort, der hier fehlt?</p><div class="links">${suggestLink()}</div>` : '';
  $('count').textContent = `${items.length} von ${PLACES.length} Orten.`;
  $('listTitle').textContent = me ? 'Nach Entfernung' : 'Alle Orte';
  listEl.innerHTML = items.map(p => `<li><button type="button" data-n="${p.n}" aria-current="${p.n === current}" style="--c:${catColor(p.cat)}"><span class="num">${p.n}</span><span><b>${esc(p.name)}</b><span>${esc(p.cat)} · ${esc(p.hood)}${saved.has(p.id) ? ' · gemerkt' : ''}${visited.has(p.id) ? ' · besucht' : ''}</span></span>${me ? `<em>${fmtDist(p.dist)}</em>` : ''}</button></li>`).join('');
}
function renderDetail() {
  const p = shown().find(x => x.n === current);
  if (p && document.activeElement && document.activeElement.id === 'note' && detailEl.dataset.n === String(p.n)) return; // nicht neu zeichnen, während jemand schreibt
  detailEl.dataset.n = p ? p.n : '';
  if (!p) {
    const msg = !PLACES.length ? `In ${esc(city)} gibt es noch keine Orte.${SUGGEST ? ' Kennst du einen?' : ' Sie kommen bald.'}` : filter === 'Merkliste' && !query ? 'Noch nichts gemerkt. Öffne einen Ort und tippe auf „Merken“.' : filter === 'Besucht' && !query ? 'Noch nichts besucht. Öffne einen Ort und tippe auf „War ich da“.' : 'Für diese Auswahl gibt es keine Orte.';
    detailEl.innerHTML = `<div class="head"><h2>Keine Orte</h2></div><p class="empty">${msg}</p>${!PLACES.length && SUGGEST ? `<div class="links empty-links">${suggestLink()}</div>` : ''}`;
    return;
  }
  const rows = [['Adresse', p.addr], p.type ? ['Art', p.type] : null, me ? ['Entfernung', fmtDist(p.dist) + ' zu Fuß'] : null].filter(Boolean);
  const isSaved = saved.has(p.id);
  const links = [
    `<a href="https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${encodeURIComponent(p.name + ', ' + p.addr)}" target="_blank" rel="noopener">Route</a>`,
    p.ig ? `<a href="${esc(p.ig)}" target="_blank" rel="noopener">Instagram</a>` : '',
    p.web ? `<a href="${esc(p.web)}" target="_blank" rel="noopener">Website</a>` : '',
    `<button type="button" id="save" aria-pressed="${isSaved}">${isSaved ? 'Gemerkt' : 'Merken'}</button>`,
    `<button type="button" id="visit" aria-pressed="${visited.has(p.id)}">${visited.has(p.id) ? 'Besucht' : 'War ich da'}</button>`
  ].join('');
  detailEl.innerHTML = `<div class="head"><span class="cat" style="--c:${catColor(p.cat)}"><i></i>${esc(p.cat)} · ${esc(p.hood)}${me ? ` <span class="dist">· ${fmtDist(p.dist)}</span>` : ''}</span>
    <h2>${esc(p.name)}${p.ec ? '<span class="badge">Editor’s Choice</span>' : ''}</h2></div>
    <div class="body">${p.img ? `<img class="photo" src="${esc(p.img)}" alt="${esc(p.name)}" loading="lazy">` : ''}<p class="why">${esc(p.why)}</p>
    <dl class="meta">${rows.map(r => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>
    <div class="links">${links}</div>
    <div class="notes"><label for="note">Deine Notizen</label>
    <textarea id="note" rows="3" placeholder="Deine Eindrücke, was du gegessen oder entdeckt hast …">${esc(notes[p.id] || '')}</textarea>
    <small>Nur auf diesem Gerät gespeichert.</small></div></div>`;
}

// ---------- Karte ----------
let map = null;
const markers = {}, pinSprings = {};
let meMarker = null;

function tintStyle() {
  const set = (id, prop, val) => { try { if (map.getLayer(id)) map.setPaintProperty(id, prop, val); } catch (e) {} };
  if (DARK.matches) { // alle Ebenen nach Typ umfärben, sonst bleiben helle Reste
    map.getStyle().layers.forEach(l => {
      if (l.type === 'background') set(l.id, 'background-color', '#141c24');
      else if (l.type === 'fill') { set(l.id, 'fill-color', /water/.test(l.id) ? '#1c3347' : /park|wood/.test(l.id) ? '#1b2a22' : /building/.test(l.id) ? '#1f2934' : '#18212a'); set(l.id, 'fill-outline-color', '#141c24'); }
      else if (l.type === 'line') set(l.id, 'line-color', /water/.test(l.id) ? '#1c3347' : /casing/.test(l.id) ? '#141c24' : /highway_(major|motorway)/.test(l.id) ? '#34414f' : '#28323d');
      else if (l.type === 'symbol') { set(l.id, 'text-color', /water/.test(l.id) ? '#7f9cc0' : '#9aa7b2'); set(l.id, 'text-halo-color', '#141c24'); }
    });
    return;
  }
  set('background', 'background-color', '#f6f4ee');
  set('water', 'fill-color', '#9cc5e1');
  set('waterway', 'line-color', '#9cc5e1');
  set('park', 'fill-color', '#d3e6c6');
  set('park', 'fill-opacity', 0.9);
  set('landcover_wood', 'fill-color', '#d3e6c6');
  set('landuse_residential', 'fill-color', '#efece4');
  set('building', 'fill-color', '#e7e2d8');
  ['highway_minor', 'highway_major_inner', 'highway_major_subtle', 'highway_motorway_inner', 'highway_motorway_subtle'].forEach(id => set(id, 'line-color', '#ffffff'));
  ['highway_major_casing', 'highway_motorway_casing'].forEach(id => set(id, 'line-color', '#ddd7cb'));
  ['label_other', 'label_village', 'label_town', 'label_city', 'label_city_capital', 'highway-name-minor', 'highway-name-major', 'highway-name-path', 'water_name_point_label', 'water_name_line_label', 'waterway_line_label'].forEach(id => {
    set(id, 'text-color', '#5b6670'); set(id, 'text-halo-color', '#f6f4ee');
  });
}

// sichtbarer Bereich der Karte: ohne Kopf und ohne Panel bzw. Blatt
function padding(sheetY) {
  const hh = top.offsetHeight, m = 40;
  if (WIDE.matches) return {top: hh + m, bottom: m, left: m, right: sheet.offsetWidth + 32 + m};
  const covered = sheet.offsetHeight - (sheetY === undefined ? sh.target : sheetY);
  return {top: hh + m, bottom: Math.max(m, covered + m), left: m, right: m};
}
function fitAll(instant) {
  if (!map) return;
  const items = shown().length ? shown() : PLACES;
  if (!items.length) { const c = CITIES.find(x => x.id === city); map.easeTo({center: [c.lon, c.lat], zoom: 13, duration: instant || RM.matches ? 0 : 700}); return; }
  const b = new maplibregl.LngLatBounds();
  items.forEach(p => b.extend([p.lon, p.lat]));
  map.fitBounds(b, {padding: padding(WIDE.matches ? undefined : sheetState.snaps.peek), maxZoom: 16, duration: instant || RM.matches ? 0 : 700});
}
function ensureVisible(p, sheetY) {
  if (!map || !p) return;
  const pad = padding(sheetY), pt = map.project([p.lon, p.lat]), c = map.getContainer();
  const inside = pt.x > pad.left - 20 && pt.x < c.clientWidth - pad.right + 20 && pt.y > pad.top - 20 && pt.y < c.clientHeight - pad.bottom + 20;
  if (!inside) map.easeTo({center: [p.lon, p.lat], padding: pad, duration: RM.matches ? 0 : 550, easing: t => 1 - Math.pow(1 - t, 3)});
}

function buildMarkers() {
  PLACES.forEach(p => {
    const el = document.createElement('div');
    el.className = 'marker';
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', p.name);
    el.style.setProperty('--c', catColor(p.cat));
    el.innerHTML = `<span class="pi">${p.n}</span>`;
    const pi = el.firstChild;
    pinSprings[p.n] = makeSpring(v => { pi.style.transform = `scale(${v.toFixed(4)})`; }, 1, 0.002);
    let down = null;
    el.addEventListener('pointerdown', e => { down = {x: e.clientX, y: e.clientY}; pinSprings[p.n].to(0.86, {response: 0.18}); });
    el.addEventListener('pointermove', e => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; restPin(p.n); }
    });
    const up = e => {
      const wasTap = down && e.type === 'pointerup';
      down = null;
      if (wasTap) select(p.n, {open: true, reveal: true}); else restPin(p.n);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', () => { if (down) { down = null; restPin(p.n); } });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(p.n, {open: true, reveal: true}); } });
    markers[p.n] = new maplibregl.Marker({element: el, anchor: 'center'}).setLngLat([p.lon, p.lat]).addTo(map);
  });
}
const restPin = n => pinSprings[n].to(n === current ? 1.15 : 1, {response: 0.3});
function applyPins() {
  const items = PLACES.filter(matches);
  PLACES.forEach(p => {
    const m = markers[p.n]; if (!m) return;
    const el = m.getElement(), on = items.includes(p), sel = on && p.n === current;
    el.classList.toggle('off', !on);
    el.classList.toggle('sel', sel);
    el.tabIndex = on ? 0 : -1;
    el.style.zIndex = sel ? 2 : 1;
    const sp = pinSprings[p.n], goal = sel ? 1.15 : 1;
    if (sp.target !== goal) sp.to(goal, sel ? {response: 0.38, damping: 0.55} : {response: 0.3});
  });
}

// ---------- Blatt am Telefon: drei Stufen, ziehen, werfen ----------
const sheetState = {snap: 'peek', snaps: {full: 0, half: 0, peek: 0}};
function placeLocate(y) { // am Telefon verschwindet der Knopf, wenn das Blatt ihn erreicht
  if (WIDE.matches) { locate.style.opacity = ''; locate.style.pointerEvents = ''; return; }
  const gap = sheet.offsetTop + y - (top.offsetHeight + 12 + 44);
  locate.style.opacity = Math.max(0, Math.min(1, gap / 40));
  locate.style.pointerEvents = gap < 10 ? 'none' : '';
}
const sh = makeSpring(v => {
  sheet.style.transform = WIDE.matches ? '' : `translate3d(0,${v.toFixed(2)}px,0)`;
  placeLocate(v);
}, 0);
function layoutSheet() {
  document.documentElement.style.setProperty('--hh', top.offsetHeight + 'px');
  if (WIDE.matches) {
    sh.stop(); sheet.style.transform = ''; sheet.style.top = (top.offsetHeight + 16) + 'px'; sheet.classList.add('full'); placeLocate(0); return;
  }
  sheet.style.top = '';
  const H = sheet.offsetHeight, head = detailEl.querySelector('.head');
  const peekH = $('grab').offsetHeight + (head ? head.offsetHeight : 60) + 14;
  sheetState.snaps = {full: 0, half: Math.max(0, H - Math.round(window.innerHeight * 0.5)), peek: Math.max(0, H - peekH)};
  setSnap(sheetState.snap, {instant: true});
}
function setSnap(name, o) {
  sheetState.snap = name;
  $('grab').setAttribute('aria-label', name === 'full' ? 'Liste verkleinern' : 'Liste vergrößern');
  sheet.classList.toggle('full', name === 'full' || WIDE.matches);
  if (name !== 'full') scroller.scrollTop = 0;
  if (!WIDE.matches) sh.to(sheetState.snaps[name], Object.assign({response: 0.3}, o));
}

let sDrag = null, suppressClick = false;
sheet.addEventListener('pointerdown', e => {
  suppressClick = false;
  if (WIDE.matches || e.button > 0) return;
  const inHead = e.target.closest('#grab, .head');
  if (sheetState.snap === 'full' && !inHead && scroller.scrollTop > 0) return;
  sh.stop();
  sDrag = {id: e.pointerId, y0: e.clientY, start: sh.x, moved: false, inHead, t: tracker(), full: sheetState.snap === 'full'};
  sDrag.t.add(e.clientY);
});
window.addEventListener('pointermove', e => {
  if (!sDrag || e.pointerId !== sDrag.id) return;
  const dy = e.clientY - sDrag.y0;
  if (!sDrag.moved) {
    if (Math.abs(dy) < 8) return;
    if (sDrag.full && !sDrag.inHead && dy < 0) { sDrag = null; return; } // nach oben bleibt Scrollen
    sDrag.moved = true; sheet.setPointerCapture(e.pointerId);
  }
  sDrag.t.add(e.clientY);
  const s = sheetState.snaps;
  sh.set(banded(sDrag.start + dy, s.full, s.peek, window.innerHeight));
});
function endSheet(e) {
  if (!sDrag || e.pointerId !== sDrag.id) return;
  const d = sDrag; sDrag = null;
  if (!d.moved) {
    if (d.inHead && e.type === 'pointerup' && !e.target.closest('a, button:not(#grab)')) {
      suppressClick = true;
      setSnap(sheetState.snap === 'peek' ? 'half' : sheetState.snap === 'half' ? 'full' : 'half');
    } else setSnap(sheetState.snap);
    return;
  }
  suppressClick = true;
  const v = d.t.vel(), end = sh.x + project(v, 0.99), s = sheetState.snaps;
  const name = Object.keys(s).reduce((a, b) => Math.abs(s[b] - end) < Math.abs(s[a] - end) ? b : a);
  setSnap(name, {velocity: v, damping: Math.abs(v) > 400 ? 0.8 : 1});
}
window.addEventListener('pointerup', endSheet);
window.addEventListener('pointercancel', endSheet);
sheet.addEventListener('click', e => {
  if (!suppressClick) return;
  suppressClick = false;
  if (e.target.closest('a, button')) { e.preventDefault(); e.stopPropagation(); }
}, true);

// Tastatur und VoiceOver: Griff antippen schaltet die Stufen wie beim Ziehen
$('grab').addEventListener('click', () => setSnap(sheetState.snap === 'peek' ? 'half' : sheetState.snap === 'half' ? 'full' : 'half'));

// ---------- Auswahl ----------
function fixCurrent() { const items = shown(); if (items.length && !items.some(p => p.n === current)) current = items[0].n; }
function renderAll() { renderChips(); renderList(); renderDetail(); applyPins(); if (!WIDE.matches) layoutSheet(); }
function select(n, o) {
  o = o || {};
  current = n;
  renderList(); renderDetail(); applyPins();
  if (!WIDE.matches) {
    layoutSheet();
    if (o.open && sheetState.snap === 'peek') setSnap('half');
    if (o.fromList && sheetState.snap === 'full') setSnap('half');
  }
  if (o.reveal) ensureVisible(byN(n), WIDE.matches ? undefined : sheetState.snaps[sheetState.snap]);
  const p = byN(n);
  if (p && location.hash !== '#' + p.id) history.replaceState(null, '', '#' + p.id);
}
function setCity(c) {
  city = CITIES.some(x => x.id === c) ? c : CITIES[0].id;
  store.set('kleinod-city', city);
  PLACES = ALL.filter(p => p.city === city);
  PLACES.forEach((p, i) => { p.n = i + 1; }); // Nummern zählen je Stadt ab 1
  current = PLACES.length ? PLACES[0].n : 0;
  $('city').value = city; $('cityName').textContent = city; document.title = 'Kleinod ' + city;
  if (map) { Object.keys(markers).forEach(n => { markers[n].remove(); delete markers[n]; }); buildMarkers(); applyPins(); }
}
function fromHash() {
  const p = ALL.find(x => '#' + x.id === location.hash);
  if (p && p.city !== city) setCity(p.city);
  if (p) { if (!matches(p)) { filter = 'Alle'; query = ''; $('q').value = ''; } current = p.n; }
  return p;
}

chips.addEventListener('click', e => {
  const b = e.target.closest('[data-f]'); if (!b) return;
  filter = b.dataset.f; store.set('kleinod-filter', filter);
  fixCurrent(); renderAll();
  ensureVisible(byN(current));
});
listEl.addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) select(+b.dataset.n, {reveal: true, fromList: true}); });
detailEl.addEventListener('click', e => {
  const b = e.target.closest('#save, #visit'); if (!b) return;
  const p = byN(current), set = b.id === 'save' ? saved : visited;
  if (set.has(p.id)) set.delete(p.id); else set.add(p.id);
  store.set(b.id === 'save' ? 'kleinod-saved' : 'kleinod-visited', [...set]);
  fixCurrent(); renderAll();
});
detailEl.addEventListener('input', e => {
  if (e.target.id !== 'note') return;
  const id = byN(current).id, t = e.target.value;
  if (t.trim()) notes[id] = t; else delete notes[id];
  store.set('kleinod-notes', notes);
});
detailEl.addEventListener('focusin', e => { if (e.target.id === 'note' && !WIDE.matches && sheetState.snap !== 'full') setSnap('full'); }); // sonst verdeckt die Tastatur das Feld
$('city').addEventListener('change', e => {
  setCity(e.target.value);
  history.replaceState(null, '', location.pathname + location.search); // alter Ort gehört nicht zur neuen Stadt
  fixCurrent(); renderAll(); fitAll();
});
$('q').addEventListener('input', e => { query = e.target.value.trim(); fixCurrent(); renderAll(); });
window.addEventListener('hashchange', () => { const p = fromHash(); renderAll(); if (p) ensureVisible(p); });

// ---------- Standort ----------
let watchId = null, firstFix = true;
function setLocMsg(text) { $('locmsg').innerHTML = text ? `<p class="msg">${esc(text)}</p>` : ''; if (!WIDE.matches) layoutSheet(); }
function onPosition(pos) {
  me = {lat: pos.coords.latitude, lon: pos.coords.longitude, acc: pos.coords.accuracy};
  ALL.forEach(p => { p.dist = distance(me, p); }); // alle Städte, damit ein Stadtwechsel gleich sortiert ist
  locate.dataset.state = 'active';
  $('locateLabel').textContent = 'Mein Standort';
  if (!meMarker) {
    const el = document.createElement('div'); el.className = 'me'; el.setAttribute('aria-label', 'Dein Standort');
    meMarker = new maplibregl.Marker({element: el, anchor: 'center'}).setLngLat([me.lon, me.lat]).addTo(map);
  } else meMarker.setLngLat([me.lon, me.lat]);
  const nearest = Math.min(...PLACES.map(p => p.dist));
  setLocMsg(PLACES.length && nearest > 20000 ? `Du bist gerade ${fmtDist(nearest)} vom nächsten Ort entfernt. Die Liste ist trotzdem nach Entfernung sortiert.` : '');
  if (firstFix) {
    firstFix = false;
    const items = shown();
    if (items.length) current = items[0].n; // nächster Ort zuerst
    renderAll();
    if (nearest <= 20000) {
      const b = new maplibregl.LngLatBounds([me.lon, me.lat], [me.lon, me.lat]);
      b.extend([byN(current).lon, byN(current).lat]);
      map.fitBounds(b, {padding: padding(), maxZoom: 16, duration: RM.matches ? 0 : 800});
    }
  } else { renderList(); renderDetail(); }
}
function onPosError(err) {
  locate.dataset.state = 'idle';
  $('locateLabel').textContent = 'In der Nähe';
  if (watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
  setLocMsg(err && err.code === 1
    ? 'Standort nicht freigegeben. Du kannst ihn in den Einstellungen deines Browsers für diese Seite erlauben.'
    : 'Dein Standort ließ sich gerade nicht bestimmen. Versuch es gleich noch einmal.');
}
locate.addEventListener('click', () => {
  if (!('geolocation' in navigator)) { setLocMsg('Dein Browser kann keinen Standort bestimmen.'); return; }
  if (me && locate.dataset.state === 'active') { map.easeTo({center: [me.lon, me.lat], zoom: Math.max(map.getZoom(), 15), padding: padding(), duration: RM.matches ? 0 : 600}); return; }
  locate.dataset.state = 'searching';
  $('locateLabel').textContent = 'Suche …';
  firstFix = true;
  watchId = navigator.geolocation.watchPosition(onPosition, onPosError, {enableHighAccuracy: true, maximumAge: 15000, timeout: 15000});
});

// ---------- Start ----------
function start(data) {
  CATS = data.categories;
  CITIES = data.cities;
  SUGGEST = data.suggest || '';
  renderMine();
  ALL = data.places.map(p => Object.assign({}, p));
  $('city').innerHTML = CITIES.map(c => `<option>${esc(c.id)}</option>`).join('');
  setCity(store.get('kleinod-city', CITIES[0].id));
  filter = store.get('kleinod-filter', 'Alle');
  if (!OPTS().includes(filter)) filter = 'Alle';
  const startPlace = fromHash();
  fixCurrent();
  renderChips(); renderList(); renderDetail();
  layoutSheet();
  if (startPlace && !WIDE.matches) setSnap('half', {instant: true});

  if (!window.maplibregl || (typeof maplibregl.supported === 'function' && !maplibregl.supported())) {
    $('status').textContent = 'Die Karte lässt sich auf diesem Gerät nicht anzeigen. Die Liste funktioniert trotzdem.';
    locate.hidden = true;
    return;
  }
  map = new maplibregl.Map({
    container: 'map', style: STYLE_URL,
    center: [CITIES.find(c => c.id === city).lon, CITIES.find(c => c.id === city).lat], zoom: 13,
    attributionControl: {compact: true},
    dragRotate: false, pitchWithRotate: false, maxZoom: 19, minZoom: 10
  });
  map.touchZoomRotate.disableRotation();
  fitAll(true);
  map.on('style.load', tintStyle);
  DARK.addEventListener('change', () => map.setStyle(STYLE_URL)); // Stil neu laden setzt helle Farben zurück; style.load färbt passend ein
  map.on('load', () => { $('status').hidden = true; document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'); }); // zugeklappt starten, sonst verdeckt sie am Telefon Pins und Standort-Knopf
  map.on('error', e => { if (!map.loaded()) $('status').textContent = 'Die Karte konnte nicht geladen werden. Die Liste funktioniert trotzdem.'; console.warn(e && e.error); });
  buildMarkers();
  applyPins();
  if (startPlace) ensureVisible(startPlace);

  let lastWide = WIDE.matches;
  new ResizeObserver(() => {
    if (lastWide !== WIDE.matches) { lastWide = WIDE.matches; setSnap('peek', {instant: true}); }
    layoutSheet();
  }).observe(document.body);
}

fetch('data/places.json', {cache: 'no-cache'})
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(start)
  .catch(() => { $('status').textContent = 'Die Orte konnten nicht geladen werden. Bitte lade die Seite neu.'; });
})();
