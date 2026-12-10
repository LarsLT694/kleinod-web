// Kleinod – Startseite: Kartenvorschau, Kategorien und Orte als Kacheln.
(function () {
'use strict';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
const getCity = () => { try { return JSON.parse(localStorage.getItem('kleinod-city')); } catch (e) { return null; } };
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
let data, city, map = null, dots = [];

function render() {
  const ps = data.places.filter(p => p.city === city && hasPos(p));
  const cats = data.categories.filter(c => ps.some(p => p.cat === c.id));
  document.title = 'Kleinod ' + city; $('cityName').textContent = city; $('city').value = city;
  $('catsSec').hidden = !cats.length;
  $('cats').innerHTML = cats.map(c => {
    const n = ps.filter(p => p.cat === c.id).length;
    return `<a class="chip" href="karte.html?f=${encodeURIComponent(c.id)}" style="--c:${c.color}"><i></i>${esc(c.id)} <small>${n}<span class="vh"> ${n === 1 ? 'Ort' : 'Orte'}</span></small></a>`;
  }).join('');
  const color = id => (data.categories.find(c => c.id === id) || {color: '#555'}).color;
  $('spots').innerHTML = ps.length ? ps.map((p, i) => `<a class="tile spot" href="karte.html#${esc(p.id)}" style="--c:${color(p.cat)}">
      ${p.img ? `<img class="pic" src="${esc(p.img)}" alt="" loading="lazy">` : ''}
      <span class="txt"><span class="hd"><span class="num">${i + 1}</span><b>${esc(p.name)}</b></span><span class="meta">${esc(p.cat)} · ${esc(p.hood)}</span><span class="why">${esc(p.why)}</span></span></a>`).join('')
    : `<p class="empty">In ${esc(city)} gibt es noch keine Orte.</p>`;
  if (!map) return;
  dots.forEach(d => d.remove());
  dots = ps.map((p, i) => {
    const el = document.createElement('div'); el.className = 'dot'; el.style.setProperty('--c', color(p.cat)); el.textContent = i + 1;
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
  $('city').addEventListener('change', e => { city = e.target.value; localStorage.setItem('kleinod-city', JSON.stringify(city)); render(); });
  if (window.maplibregl && (typeof maplibregl.supported !== 'function' || maplibregl.supported())) {
    map = new maplibregl.Map({container: 'map', style: STYLE_URL, interactive: false, attributionControl: false, center: [6.77, 51.22], zoom: 12});
    map.on('style.load', () => kleinodTint(map));
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => map.setStyle(STYLE_URL));
  }
  render();
}).catch(() => { $('spots').innerHTML = '<p class="empty">Die Orte konnten nicht geladen werden. Bitte lade die Seite neu.</p>'; });
})();
