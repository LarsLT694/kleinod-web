// Kleinod – Startseite: Kartenvorschau, Kategorien und Orte als Kacheln.
(function () {
'use strict';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
const getCity = () => { try { return JSON.parse(localStorage.getItem('kleinod-city')); } catch (e) { return null; } };
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
let data, city, map = null, dots = [], cat = 'Alle', query = '';
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Suche über alle Felder eines Ortes der gewählten Stadt
const hit = p => !query || norm([p.name, p.hood, p.cat, p.type, p.addr, p.why, p.hours].join(' ')).includes(norm(query));

function render() {
  const all = data.places.filter(p => p.city === city && hasPos(p));
  all.forEach((p, i) => { p.n = i + 1; }); // Nummer wie auf der Karte
  const cats = data.categories.filter(c => all.some(p => p.cat === c.id));
  if (cat !== 'Alle' && !cats.some(c => c.id === cat)) cat = 'Alle';
  const ps = all.filter(p => (cat === 'Alle' || p.cat === cat) && hit(p));
  document.title = 'Kleinod ' + city; $('cityName').textContent = city; $('city').value = city;
  $('catsSec').hidden = !cats.length;
  $('cats').innerHTML = [{id: 'Alle'}, ...cats].map(c => {
    const n = c.id === 'Alle' ? all.length : all.filter(p => p.cat === c.id).length;
    return `<li><button type="button" data-cat="${esc(c.id)}" aria-pressed="${c.id === cat}"${c.color ? ` style="--c:${c.color}"` : ''}><i></i>${esc(c.id)}<small>${n}<span class="vh"> ${n === 1 ? 'Ort' : 'Orte'}</span></small></button></li>`;
  }).join('');
  $('layout').classList.toggle('searching', !!query);
  $('spotsTitle').textContent = query ? `${ps.length} Treffer` : cat === 'Alle' ? 'Orte' : cat;
  const href = 'karte.html' + (cat === 'Alle' ? '' : '?f=' + encodeURIComponent(cat));
  $('toMap').href = $('preview').href = href;
  const color = id => (data.categories.find(c => c.id === id) || {color: '#555'}).color;
  $('spots').innerHTML = ps.length ? ps.map(p => `<a class="tile spot" href="karte.html#${esc(p.id)}" style="--c:${color(p.cat)}">
      ${p.img ? `<img class="pic" src="${esc(p.img)}" alt="" loading="lazy">` : ''}
      <span class="txt"><span class="hd"><span class="num">${p.n}</span><b>${esc(p.name)}</b></span><span class="meta">${esc(p.cat)} · ${esc(p.hood)}</span><span class="why">${esc(p.why)}</span></span></a>`).join('')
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
  $('cats').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { cat = b.dataset.cat; render(); } });
  $('city').addEventListener('change', e => { city = e.target.value; localStorage.setItem('kleinod-city', JSON.stringify(city)); render(); });
  if (window.maplibregl && (typeof maplibregl.supported !== 'function' || maplibregl.supported())) {
    map = new maplibregl.Map({container: 'map', style: STYLE_URL, interactive: false, attributionControl: false, center: [6.77, 51.22], zoom: 12});
    map.on('style.load', () => kleinodTint(map));
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => map.setStyle(STYLE_URL));
  }
  render();
}).catch(() => { $('spots').innerHTML = '<p class="empty">Die Orte konnten nicht geladen werden. Bitte lade die Seite neu.</p>'; });
})();
