# Kleinod Düsseldorf

Handverlesene unabhängige Läden, Cafés, Bars und Kunstorte in Düsseldorf, auf einer Karte.

Die Website besteht aus drei Dateien und braucht keinen Server und keinen Build-Schritt:

| Datei | Inhalt |
|---|---|
| `index.html`, `landing.js` | Startseite: Seitenleiste (am Telefon Menü) mit Suche und Kategorien, Kartenvorschau, Orte als Karten zum Merken |
| `icons.js` | Kategorie-Symbole (Lucide, ISC-Lizenz) |
| `karte.html`, `app.js` | Karte, Blatt, Filter, Suche, Merkliste, Standort und Entfernung |
| `base.css`, `tint.js` | Gemeinsame Grundstile und Kartenfarben beider Seiten |
| `data/places.json` | Die Orte und Kategorien |

## Orte bequem bearbeiten (Pages CMS)

1. [app.pagescms.org](https://app.pagescms.org) öffnen und mit GitHub anmelden.
2. Beim ersten Mal die GitHub-App für dein Konto installieren und das Repo `kleinod-web` auswählen.
3. Links „Orte“ öffnen. Jeder Ort ist ein Formular; „Foto“ lädt ein Bild in den Ordner `img` hoch.
4. Speichern. Das ist ein Commit, nach etwa einer Minute ist die Seite aktuell.

Unter „Vorschläge“ trägst du den Status eingereichter Orte ein. Die Felder stehen in `.pages.yml`; eine neue Stadt oder Kategorie muss dort in der Auswahlliste ergänzt werden. Eine neue Kategorie bekommt in `data/places.json` unter `categories` außerdem `"icon"`, einen der Namen oben in `icons.js` (fehlt er, erscheint eine Stecknadel).

## Einen Ort hinzufügen oder ändern

1. `data/places.json` auf GitHub öffnen und auf den Stift klicken.
2. Einen Eintrag kopieren und anpassen. Alle Felder:

   | Feld | Bedeutung |
   |---|---|
   | `id` | Kurzer Name ohne Leerzeichen, z. B. `wyno`. Wird zum Link `…/#wyno` |
   | `city` | Stadt, wie sie oben in `cities` steht, z. B. `Düsseldorf` |
   | `name` | Name des Ortes |
   | `cat` | Eine der Kategorien: `Shop`, `Coffee`, `Be inspired`, `Eat & Drink`, `Drink`, `Go out` |
   | `hood` | Viertel |
   | `why` | Warum hier |
   | `ec` | `true` für Editor's Choice, sonst `false` |
   | `addr` | Adresse |
   | `type` | Art des Ortes |
   | `ig`, `web` | Links zu Instagram und Website, leer lassen mit `""` |
   | `img` | Optional: Foto, z. B. `img/wyno.jpg`. Datei in den Ordner `img` hochladen, am besten etwa 1200 px breit im Querformat 3:2. Nur eigene Fotos oder mit Erlaubnis |
   | `hours`, `phone` | Öffnungszeiten (Tage mit `;` trennen, jeder Teil wird eine Zeile) und Telefon. Optional. Bei neuen Orten holt der Workflow sie aus OpenStreetMap, wenn dort ein Eintrag mit passendem Namen steht; leere Felder füllt er, eigene Einträge überschreibt er nie. Neu holen: Feld und Koordinaten leeren. |
   | `lat`, `lon` | Koordinaten. Leer lassen: Nach jedem Speichern ergänzt der Workflow „Koordinaten ergänzen“ (`.github/workflows/geocode.yml`) sie aus `addr` über OpenStreetMap, nach etwa einer Minute. Findet er eine Adresse nicht, schlägt er rot fehl und GitHub schickt eine Mail; dann Adresse korrigieren oder die Zahlen von Hand eintragen (Google Maps: Rechtsklick auf den Ort). Bis dahin ist der Ort nicht sichtbar. |

3. Auf „Commit changes“ klicken. Nach etwa einer Minute ist der Ort online.

Die Nummer auf der Karte ergibt sich aus der Reihenfolge in der Datei, je Stadt ab 1.

Den Link zum Vorschlagsformular (Tally) trägst du oben in `data/places.json` bei `suggest` ein, z. B. `"suggest": "https://tally.so/r/abc123"`. Solange dort `""` steht, ist der Knopf „Ort vorschlagen“ ausgeblendet. Die Seite hängt die gewählte Stadt als `?stadt=Köln` an den Link.

### Vorschläge und ihr Status

Beim Klick auf „Ort vorschlagen“ bekommt jeder Vorschlag einen Code (z. B. `K7Q4M2`). Die Seite gibt ihn an Tally weiter (`?code=…`); dafür braucht das Formular ein verstecktes Feld (Hidden field) mit dem Namen `code`. Unter „Deine Vorschläge“ sieht die Person ihre Codes mit Status.

Ohne Eintrag gilt ein Vorschlag als „Eingereicht“. Sobald du entschieden hast, trägst du ihn in `data/submissions.json` ein:

```json
{"items": [
  {"code": "K7Q4M2", "name": "Café Beispiel", "status": "angenommen", "besucht": true, "place": "cafebeispiel"}
]}
```

- `status`: `eingereicht`, `angenommen` oder `abgelehnt`
- `besucht`: `true`, wenn du vor Ort warst. Ergibt „Besucht und angenommen“ oder „Besucht, leider abgelehnt“
- `place`: optional, die `id` des neuen Ortes. Dann erscheint ein Link „Ansehen“

Die Datei ist öffentlich. Trag dort nur Code, Ortsname und Status ein, nie Namen oder E-Mails der Einsender.

Eine neue Stadt kommt in die Liste `cities` oben in `data/places.json`, mit Name und Koordinaten der Stadtmitte (`lat`, `lon`). Danach steht sie in der Auswahl im Titel.

## Veröffentlichung

Die Seite läuft über GitHub Pages: Repository → Settings → Pages → Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)`.
Adresse: https://larslt694.github.io/kleinod-web/

## Technik

- Karte: [MapLibre GL JS](https://maplibre.org/) 4.7.1 mit Kartenkacheln von [OpenFreeMap](https://openfreemap.org/), Daten © OpenStreetMap-Mitwirkende. Kein Konto und kein API-Schlüssel nötig.
- Standort: Der Browser fragt erst, wenn jemand auf „In der Nähe“ tippt. Die Entfernung wird auf dem Gerät berechnet (Luftlinie, Gehzeit mit Umweg-Faktor 1,25 bei 80 m pro Minute). Der Standort wird nirgends hingeschickt.
- Bewegung: Das Blatt am Telefon folgt dem Finger 1:1, lässt sich werfen und federt (Federn nach Apples Damping/Response-Modell). Bei „Bewegung reduzieren“ entfallen die Animationen.

## Vor dem öffentlichen Start

- Impressum und Datenschutzerklärung ergänzen (Pflicht für eine öffentliche Website in Deutschland). In die Datenschutzerklärung gehören die Kartenkacheln von OpenFreeMap, die Schriften von Google Fonts und das Skript von unpkg.com, weil dabei die IP-Adresse der Besucher an diese Dienste geht.

## Zwischenspeicher

GitHub Pages lässt Browser Dateien etwa 10 Minuten zwischenspeichern. Damit nach einer Änderung keine alte und neue Dateien gemischt werden, hängen CSS und JavaScript in `index.html` und `karte.html` mit `?v=…` an. Nach Änderungen an diesen Dateien die Zahl überall gleich erhöhen. Die Daten (`data/*.json`) werden ohnehin jedes Mal frisch geladen.
