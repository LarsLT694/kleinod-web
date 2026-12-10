// Ergänzt fehlende Koordinaten (lat/lon) der Orte aus ihrer Adresse, über OpenStreetMap (Nominatim).
// Aufruf: node scripts/geocode.mjs [pfad]   (Standard: data/places.json)
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2] || 'data/places.json';
const data = JSON.parse(readFileSync(file, 'utf8'));
const missing = data.places.filter(p => typeof p.lat !== 'number' || typeof p.lon !== 'number');
const failed = [];

for (const p of missing) {
  const q = p.addr.includes(p.city) ? p.addr : `${p.addr}, ${p.city}`;
  const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=' + encodeURIComponent(q);
  // Nominatim verlangt eine erkennbare Anwendung und höchstens eine Anfrage pro Sekunde.
  const res = await fetch(url, { headers: { 'User-Agent': 'kleinod-web-geocoder/1.0' } });
  const hit = res.ok ? (await res.json())[0] : null;
  if (hit) {
    p.lat = +(+hit.lat).toFixed(5);
    p.lon = +(+hit.lon).toFixed(5);
    console.log(`${p.name}: ${p.lat}, ${p.lon}`);
  } else {
    failed.push(p);
    console.log(`::error::Adresse nicht gefunden: ${p.name} (${q}). Adresse prüfen oder lat/lon von Hand eintragen.`);
  }
  await new Promise(r => setTimeout(r, 1100));
}

if (missing.length > failed.length) writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
if (failed.length) process.exit(1);
