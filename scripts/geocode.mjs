// Ergänzt bei Orten ohne Koordinaten lat/lon aus der Adresse und, falls leer, Öffnungszeiten, Telefon und
// Website aus OpenStreetMap (Nominatim). Aufruf: node scripts/geocode.mjs [pfad]  (Standard: data/places.json)
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2] || 'data/places.json';
const data = JSON.parse(readFileSync(file, 'utf8'));
const missing = data.places.filter(p => typeof p.lat !== 'number' || typeof p.lon !== 'number');
const failed = [];

// Nominatim verlangt eine erkennbare Anwendung und höchstens eine Anfrage pro Sekunde.
async function search(q, limit) {
  await new Promise(r => setTimeout(r, 1100));
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&extratags=1&limit=${limit}&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'kleinod-web-geocoder/1.0' } });
  return res.ok ? res.json() : [];
}

// Unter einer Adresse liegen oft mehrere Läden: Ein Treffer zählt nur, wenn ein Wort (ab 4 Buchstaben) im Namen übereinstimmt.
const words = s => (s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 4);
const sameName = (a, b) => words(a).some(w => words(b).includes(w));
const metres = (p, h) => Math.hypot((p.lat - h.lat) * 111000, (p.lon - h.lon) * 111000 * Math.cos(p.lat * Math.PI / 180));

// OSM-Schreibweise auf Deutsch: „Mo-Fr 09:00-18:00; Su off“ → „Mo–Fr 09:00–18:00; So geschlossen“.
const DAYS = { Mo: 'Mo', Tu: 'Di', We: 'Mi', Th: 'Do', Fr: 'Fr', Sa: 'Sa', Su: 'So', PH: 'Feiertage' };
export const deHours = s => s === '24/7' ? 'Rund um die Uhr' :
  s.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, d => DAYS[d]).replace(/\b(off|closed)\b/g, 'geschlossen').replace(/(\S)-(\S)/g, '$1–$2');

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const p of missing) {
    // Ohne Adresse bleibt der Ort unsichtbar, bis sie in Pages CMS nachgetragen ist.
    if (!p.addr) { console.log(`::warning::Keine Adresse: ${p.name}. Ort bleibt ausgeblendet.`); continue; }
    // Zusätze wie „79/Im Hinterhof“ oder „(2. OG)“ findet Nominatim nicht; nur für die Suche weglassen.
    const a = p.addr.replace(/\s*\/[^,]*/, '').replace(/\s*\([^)]*\)/g, '');
    const q = a.includes(p.city) ? a : `${a}, ${p.city}`;
    const hits = await search(q, 10);
    if (!hits[0]) {
      failed.push(p);
      console.log(`::error::Adresse nicht gefunden: ${p.name} (${q}). Adresse prüfen oder lat/lon von Hand eintragen.`);
      continue;
    }
    p.lat = +(+hits[0].lat).toFixed(5);
    p.lon = +(+hits[0].lon).toFixed(5);
    let poi = hits.find(h => sameName(h.name, p.name));
    if (!poi) poi = (await search(`${p.name}, ${p.city}`, 5)).find(h => sameName(h.name, p.name) && metres(p, h) < 150);
    const t = poi?.extratags || {};
    if (!p.hours && t.opening_hours) p.hours = deHours(t.opening_hours);
    if (!p.phone && (t.phone || t['contact:phone'])) p.phone = (t.phone || t['contact:phone']).split(';')[0].trim();
    if (!p.web && (t.website || t['contact:website'])) p.web = t.website || t['contact:website'];
    console.log(`${p.name}: ${p.lat}, ${p.lon}${poi ? ` · OSM „${poi.name}“` : ' · kein OSM-Eintrag mit passendem Namen'}`);
  }
  if (missing.length > failed.length) writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  if (failed.length) process.exit(1);
}
