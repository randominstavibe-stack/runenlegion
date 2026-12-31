# Arena-Messung: FPS und Pixeltreue

Dauerhafte Skripte für den festen Prüfkampf **t4a** (fünf Stufen-4-Helden
gegen den Vulkan-Boss und Gefolge, Startwert 12345, 1×). Der Prüfkampf wird
bei jedem Lauf aus dem Spielcode erzeugt (`fixture.ts`); es gibt keine
separate Spielstanddatei, die veralten kann. Der erzeugte Kampfverlauf ist
identisch mit dem bisherigen Prüfkampf (13,85 s, 673 Ereignisse, sechs
Ultimaten).

## FPS

### `npm run measure:fps` – Renderer-Bildzeit unter Node

Misst die reine Rechenzeit pro Bild (`buildArenaView` + `renderArena`) bei
60 Schritten pro Sekunde auf einer 1000×560-Leinwand. Ausgegeben werden
Bildzeit in ms und die entsprechende Bildrate (1000 / ms) für die Abschnitte
Ruhig, Doppel-Ult, Dicht und Gesamt sowie pro Sekunde.

Das ist eine wiederholbare Renderer-Messung ohne Browserdarstellung. Sie eignet
sich gut, um Änderungen am Renderer auf demselben Rechner zu vergleichen:

```sh
npm run measure:fps -- --json .cache/arena-measure/vorher.json
# ... Code ändern ...
npm run measure:fps -- --compare .cache/arena-measure/vorher.json
```

Mit `--width 800` lässt sich die Leinwandbreite ändern. Einzelne Läufe
schwanken je nach Auslastung des Rechners; für einen belastbaren Vorher/
Nachher-Vergleich jeweils zwei- bis dreimal messen.

### `npm run measure:fps:live` – echte Bildrate im Browser

Startet einen eigenen Vite-Server auf Port 4317 und öffnet
`/tools/arena-measure/fps.html`. Der Server läuft weiter, bis du im Terminal
Strg+C drückst. Die Seite legt den Prüfkampf in `localStorage` (getrennt vom
Dev-Server auf Port 3000), startet die echte App über „Run fortsetzen“ und
misst 15,5 s lang die echten Browserbilder (`requestAnimationFrame`) bei 1×.
Danach wird der ursprüngliche Spielstand wiederhergestellt. „Erneut messen“
lädt die Seite für einen weiteren Lauf neu.

Die Seite zeigt:

- Bildrate, Ø ms, p95 ms und Bildanzahl für Ruhig, Doppel-Ult, Dicht und Gesamt,
- Bildrate pro Sekunde,
- Anteil der Bilder über 33 ms und über 50 ms,
- den letzten Lauf auf demselben Browser und die Änderung in Prozent,
- historische Referenzwerte (`baselines/fps-reference.json`),
- einen Knopf für den JSON-Download.

Die drei Prüfungen bei 1 s, 6 s und 11 s stellen sicher, dass wirklich der
laufende Kampf gemessen wird und nicht Aufstellung oder Ergebnisanzeige.

**Referenzwerte:** „Vorher“ ist der Stand vor der Optimierung, „Nachher“ ein
Zwischenstand der Optimierung (nicht der letzte Stand). Beide stammen aus einer
früheren Messung in einem Cloud-Browser mit Software-Darstellung (1440×900),
bei der zusätzlich jedes `drawImage` einzeln gestoppt wurde. Die Live-Seite
misst dagegen einfache Bildabstände ohne diese Zusatzmessung. Die Zahlen sind
deshalb nur ein Anhaltspunkt und nicht eins zu eins vergleichbar. Der
Vorher-Lauf endete nach 11,8 s; der Abschnitt „Dicht“ deckt dort nur
10,5–11,8 s ab.

Die absoluten Werte hängen von Rechner, Browser, Fenstergröße und
Gerätepixelverhältnis ab. Für einen Vorher/Nachher-Vergleich auf demselben
Gerät sollte das Fenster gleich groß bleiben und zwei- bis dreimal gemessen
werden. Der Tab muss sichtbar sein, sonst drosselt der Browser die Bildrate.

## Pixeltreue

### `npm run check:pixels`

Vergleicht die aktuelle Ausgabe mit festen Referenzwerten und endet bei
Abweichungen mit Exit-Code 1:

1. **Pixel-Primitive** – `beam`, `glow`, `glowLine`, `arc`, `ellipseRing`
   gegen einfache Referenzimplementierungen; Farbpuffer, Lichtpuffer und
   Dirty-Bereich müssen exakt gleich sein (240 Prüfungen).
2. **Klassen-FX** – Wirken und Einschläge aller Fähigkeiten (477
   SHA-256-Fingerabdrücke). Die Baseline `baselines/fx.json` stammt aus der
   Zeit vor der Optimierung.
3. **Ultimate-Einzelbühnen** – alle T3/T4-Ultimaten bei je vier
   Altersstufen (64 Fingerabdrücke). Die Baseline `baselines/ult-single.json`
   stammt aus der Zeit vor der Optimierung.
4. **Figuren-Tint** – enge Ink-Box muss pixelgleich zur großen Box sein; nach
   zwei Figuren hintereinander darf die Maske keine Reste zeigen.
5. **Vollbild-Szenen** – sechs Zeitpunkte des Prüfkampfs t4a und alle sechs
   Hintergrundthemen. Diese Baseline `baselines/scenes.json` wurde nach der
   Optimierung erhoben und sichert den aktuellen Stand gegen spätere
   unbeabsichtigte Änderungen (u. a. Hintergrund-Cache und `fillRect`-Bündelung).
   Sie enthält auch gezeichnete Schadenszahlen; deren Schriftdarstellung kann
   sich zwischen Betriebssystemen und installierten Schriften unterscheiden.

Die Prüfung läuft unter Node mit `@napi-rs/canvas`. Die reinen Browserpfade
(Canvas-Filter-Ersatz, Kontur, Status-Tint, FX-only) werden zusätzlich von
`npm test` auf ihr Verhalten geprüft (`src/ui/arena/draw-outline.test.ts`,
`figure-tint.test.ts`, `fxOnly.test.ts`, `classFx.test.ts`). Eine bitgenaue
Alt-Pixel-Baseline für diese Browserpfade gibt es in `check:pixels` nicht.

### Baselines aktualisieren

- `npm run check:pixels -- --update-scenes` schreibt nur `scenes.json` neu.
  Das ist der richtige Weg, wenn ausschließlich die Vollbild-Szenen wegen
  abweichender Schriftdarstellung auf einem anderen Rechner fehlschlagen und
  alle anderen Prüfungen bestehen.
- `npm run check:pixels:update` schreibt alle Baselines neu. Nur nach einer
  **beabsichtigten** Bildänderung verwenden. Danach die Änderungen an
  `tools/arena-measure/baselines/*.json` prüfen und mit committen.

## Dateien

- `fixture.ts` – erzeugt den Prüfkampf t4a deterministisch.
- `fixture-assets.ts` – lädt die Sprite- und Gegnerbilder für den Prüfkampf.
- `shared.ts` – gemeinsame Zeitfenster und Statistik für Node und Browser.
- `fps.ts` – Node-Renderer-Messung (`measure:fps`).
- `fps.html`, `fps-page.ts` – Browser-Harness (`measure:fps:live`).
- `check-pixels.ts` – Pixeltreue-Prüfung (`check:pixels`).
- `primitives-check.ts` – Referenzvergleich der Pixel-Primitive.
- `baselines/` – feste Referenzwerte.
