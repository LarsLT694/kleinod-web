// Kleinod – Kartenfarben für hell und dunkel. Genutzt von Startseite und Karte.
'use strict';
function kleinodTint(map) {
  const set = (id, prop, val) => { try { if (map.getLayer(id)) map.setPaintProperty(id, prop, val); } catch (e) {} };
  if (matchMedia('(prefers-color-scheme: dark)').matches) { // alle Ebenen nach Typ umfärben, sonst bleiben helle Reste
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

// Orte ohne Koordinaten (gerade neu angelegt, Workflow läuft noch) bleiben unsichtbar.
const hasPos = p => typeof p.lat === 'number' && typeof p.lon === 'number';
