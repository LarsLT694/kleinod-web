// Kleinod – Startseite: Kartenvorschau, Kategorien und Orte als Kacheln.
(function () {
'use strict';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
const getCity = () => { try { return JSON.parse(localStorage.getItem('kleinod-city')); } catch (e) { return null; } };
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
let data, city, map = null, dots = [], cat = 'Alle', query = '';
// Merkliste teilt sich den Speicher mit der Karte
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const saved = new Set(store.get('kleinod-saved', []));
const BOOKMARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.5.87l-4.5-2.58a2 2 0 0 0-2 0l-4.5 2.58A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z"/></svg>';
const saveBtn = p => `<button class="save" type="button" data-save="${esc(p.id)}" aria-pressed="${saved.has(p.id)}" aria-label="${esc(p.name)} merken">${BOOKMARK}</button>`;
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Suche über alle Felder eines Ortes der gewählten Stadt
const hit = p => !query || norm([p.name, p.hood, p.cat, p.type, p.addr, p.why, p.hours].join(' ')).includes(norm(query));

// Telefon: Kategorien-Menü öffnen und schließen; am Desktop ist es die Seitenleiste
const PHONE = matchMedia('(max-width: 899px)');
function setMenu(open) {
  const root = document.documentElement;
  if (root.classList.contains('menu-open') === open || (open && !PHONE.matches)) return;
  root.classList.toggle('menu-open', open);
  $('menuBtn').setAttribute('aria-expanded', open);
  document.querySelectorAll('.side header, .bar, main').forEach(el => { el.inert = open; }); // nur Menü und Knopf bedienbar
  if (open) $('cats').querySelector('[aria-pressed=true]').focus({preventScroll: true}); else $('menuBtn').focus({preventScroll: true});
}
PHONE.addEventListener('change', () => setMenu(false));

function render() {
  const all = data.places.filter(p => p.city === city && hasPos(p));
  all.forEach((p, i) => { p.n = i + 1; }); // Nummer wie auf der Karte
  const cats = data.categories.filter(c => all.some(p => p.cat === c.id));
  if (cat !== 'Alle' && !cats.some(c => c.id === cat)) cat = 'Alle';
  const ps = all.filter(p => (cat === 'Alle' || p.cat === cat) && hit(p));
  document.title = 'Kleinod ' + city; $('cityName').textContent = city; $('city').value = city;
  $('catsSec').hidden = $('menuBtn').hidden = !cats.length;
  $('cats').innerHTML = [{id: 'Alle', icon: 'layout-grid', color: NEUTRAL}, ...cats].map(c =>
    `<li><button type="button" data-cat="${esc(c.id)}" aria-pressed="${c.id === cat}">${catIcon(c.icon, c.color)}${esc(c.id)}</button></li>`).join('');
  $('menuLabel').textContent = cat === 'Alle' ? 'Kategorien' : cat;
  $('layout').classList.toggle('searching', !!query);
  $('spotsTitle').textContent = query ? `${ps.length} Treffer` : cat === 'Alle' ? 'Orte' : cat;
  const href = 'karte.html' + (cat === 'Alle' ? '' : '?f=' + encodeURIComponent(cat));
  $('toMap').href = $('preview').href = href;
  const color = id => (data.categories.find(c => c.id === id) || {color: '#555'}).color;
  const cOf = id => data.categories.find(c => c.id === id) || {};
  $('spots').innerHTML = ps.length ? ps.map(p => `<article class="spot" style="--c:${color(p.cat)}">
      <span class="pin" aria-hidden="true">${p.n}</span>
      ${p.img ? `<img class="pic" src="${esc(p.img)}" alt="" loading="lazy">` : ''}
      <h3><a href="karte.html#${esc(p.id)}">${esc(p.name)}</a></h3>
      <p class="sub">${esc([p.hood, p.type].filter(Boolean).join(' · '))}</p>
      <div class="tags"><span>${catIcon(cOf(p.cat).icon, color(p.cat))}${esc(p.cat)}</span>${p.ec ? '<span>Editor’s Choice</span>' : ''}</div>
      ${p.why ? `<p class="why">${esc(p.why)}</p>` : ''}
      <div class="actions"><span class="go" aria-hidden="true">Auf der Karte</span>${saveBtn(p)}</div></article>`).join('')
    : `<p class="empty">${!all.length ? `In ${esc(city)} gibt es noch keine Orte.` : query ? `Nichts gefunden für „${esc(query)}“ in ${esc(city)}.` : 'Hier gibt es noch keine Orte.'}</p>`;
  if (!map) return;
  dots.forEach(d => d.remove());
  dots = ps.map(p => {
    const el = document.createElement('div'); el.className = 'dot'; el.style.setProperty('--c', color(p.cat)); el.textContent = p.n;
    return new maplibregl.Marker({element: el}).setLngLat([p.lon, p.lat]).addTo(map);
  });
  if (ps.length) {
    const b = new maplibregl.LngLatBounds(); ps.forEach(p => b.extend([p.lon, p.lat]));
    map.fitBounds(b, {padding: {top: 30, left: 30, right: 30, bottom: 70}, maxZoom: 15, duration: 0}); // unten Platz für „Karte öffnen“
  } else {
    const c = data.cities.find(x => x.id === city); map.jumpTo({center: [c.lon, c.lat], zoom: 12.5});
  }
}

fetch('data/places.json', {cache: 'no-cache'}).then(r => r.json()).then(d => {
  data = d;
  city = data.cities.some(c => c.id === getCity()) ? getCity() : data.cities[0].id;
  $('city').innerHTML = data.cities.map(c => `<option>${esc(c.id)}</option>`).join('');
  $('q').addEventListener('input', e => { query = e.target.value.trim(); render(); });
  $('cats').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { cat = b.dataset.cat; render(); setMenu(false); } });
  $('menuDone').addEventListener('click', () => setMenu(false));
  $('menuBtn').addEventListener('click', () => setMenu(!document.documentElement.classList.contains('menu-open')));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
  $('catsSec').addEventListener('click', e => { if (e.target === e.currentTarget) setMenu(false); }); // Tipp neben das Fenster schließt
  $('spots').addEventListener('click', e => {
    const b = e.target.closest('[data-save]'); if (!b) return;
    saved.has(b.dataset.save) ? saved.delete(b.dataset.save) : saved.add(b.dataset.save);
    store.set('kleinod-saved', [...saved]); b.setAttribute('aria-pressed', saved.has(b.dataset.save));
  });
  // Lichtschein der Karten folgt dem Mauszeiger
  $('spots').addEventListener('pointermove', e => {
    const c = e.target.closest('.spot'); if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--x', e.clientX - r.left + 'px'); c.style.setProperty('--y', e.clientY - r.top + 'px');
  });
  $('city').addEventListener('change', e => { city = e.target.value; localStorage.setItem('kleinod-city', JSON.stringify(city)); render(); });
  if (window.maplibregl && (typeof maplibregl.supported !== 'function' || maplibregl.supported())) {
    map = new maplibregl.Map({container: 'map', style: STYLE_URL, interactive: false, attributionControl: false, center: [6.77, 51.22], zoom: 12});
    map.on('style.load', () => kleinodTint(map));
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => map.setStyle(STYLE_URL));
  }
  render();
}).catch(() => { $('spots').innerHTML = '<p class="empty">Die Orte konnten nicht geladen werden. Bitte lade die Seite neu.</p>'; });
})();
