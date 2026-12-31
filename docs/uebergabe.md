# Übergabe – Stand 31.12.2026

Diese Datei ist für die Weiterarbeit in einem neuen Chat gedacht. Sie nennt
den aktuellen Stand, die letzten Änderungen, die Prüfergebnisse und die
offenen Punkte. Der Code und die übrige Doku stehen im **öffentlichen**
Repository `randominstavibe-stack/runenlegion` (Branch `main`):

```sh
git clone https://github.com/randominstavibe-stack/runenlegion.git
```

## Projekt in Kürze

- **Runenlegion – Schattenkrone**: Fantasy-Roguelike-Auto-Battler (Vertical
  Slice). React 18, TypeScript, Vite; die Arena zeichnet auf Canvas
  (1000 × 560).
- Acht spielbare Klassen mit je vier Entwicklungsstufen, 15 Gegnerarten,
  Ultimaten für jede Klasse und Stufe.
- Kern: `src/game/` (Daten, deterministische Kampfsimulation in 50-ms-Schritten,
  Testfälle). Darstellung: `src/ui/` mit `src/ui/arena/` (Renderer, Timeline,
  Bühnen, FX, Sprites).
- Grafiken: `public/assets/characters/` (8 Klassen × 4 Stufen, Frames),
  `public/assets/enemies/` (Standbilder und Frames), `public/assets/ui/`.
  Quellen und Werkzeuge: `assets-source/`, `tools/`.

## Schnellstart

Im geklonten Repository:

```sh
npm ci
npm run dev          # Vite auf http://localhost:3000
npm run typecheck    # tsc --noEmit
npm test             # Vitest (TypeScript + Python-Guards)
npm run build        # tsc --noEmit + vite build
npm run check:pixels # Pixeltreue gegen die Baselines
```

Python-Seite: Pillow 13.0.0 und numpy 2.5.5 (`requirements.txt`). Die Skripte
nehmen `.venv/bin/python`, sonst `python3` (`tools/py.sh`). Auf einem frischen
Rechner:

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

## Was zuletzt geändert wurde

1. **Einschlags-Lebensdauern** (`src/ui/arena/classFx/index.ts`,
   `IMPACT_LIFE_MS`):
   - `r3_raptor`: 787 → **815 ms**
   - `r4_primal`: 810 → **818 ms**
   - Grund: Beide Rezepte zeichnen nach kurzen Lücken noch spät Pixel
     (r3 bei 786 / 796–798 / 814 ms, r4 bei 780 / 803–809 / 816–817 ms). Die
     neuen Werte sind die erste ganze ms, ab der nie wieder Pixel kommen.
     Geprüft an 17 Positionen; die Werte gelten dort stabil.
   - Tests: `src/ui/arena/stage-flash.test.ts` (Tail-Pixel 814/817 zählen, 815/818
     nicht; Budgets und Lebensdauern aller Fähigkeiten),
     `src/ui/arena/classFx.test.ts` (Renderprobe an fünf Positionen für beide
     Rezepte).
2. **Überlappung von Bühnen ohne jüngeres FX-Fenster**
   (`src/ui/arena/timeline.ts`, `src/ui/arena/renderer.ts`,
   `src/ui/arena/stageDrawing.ts`):
   - `FX_WINDOW` ist jetzt exportiert und auf die längste Bühne bezogen
     (2400 ms > 2100 ms). Eine ältere Bühne bleibt damit nie länger in der
     FX-Liste als eine jüngere.
   - Überlappungsbudget: Die neueste Bühne bleibt voll, ältere werden gedimmt
     und laufen mit `STAGE_OVERLAP_TIME_SCALE = 1.25` schneller aus. Die
     kürzeste Dauer × 1,25 = 2125 ms ≥ längste Dauer 2100 ms; eine beschleunigte
     ältere Bühne ist also vor dem Ende der jüngeren visuell fertig.
   - Tests: `src/ui/arena/fxOnly.test.ts` spielt die echte Pipeline mit der
     ältesten längsten Bühne (2100 ms, Start 0) und der jüngsten kürzesten
     (1700 ms, Start 300 ms): Die ältere ist nie ohne die jüngere in
     `view.fx`, beide bleiben bis kurz nach dem Ende der jüngeren, danach ist
     kein Ultimate-FX mehr da, und am visuellen Ende der jüngeren ist der
     Rahmen wieder Hintergrund (`pixelDiff` 0). `stage-flash.test.ts` prüft die
     Invarianten für alle 16 Bühnen.
3. **Altzeichner entfernt bzw. abgegrenzt**:
   - Von den 16 Bühnen der Stufen 3/4 liegen 15 als Pixel-Frame-Rezepte in
     `src/ui/arena/classFx/`. Nur die Magier-T3-Bühne `mage_spacefold` zeichnet
     noch der Altzeichner in `src/ui/arena/mageT3Fx.ts`.
   - `drawStageFx` in `stageDrawing.ts` wählt allein über die `StageId`.
   - Doku korrigiert: `docs/ultimates.md`, `docs/sprite-pipeline.md`;
     Kommentar in `src/game/data/stages.ts`.
4. **Performance (früher in derselben Sitzung, schon im Stand enthalten)**:
   - `figureTint.ts` cached Tint-Masken; `sprites.ts` schreibt den Frame-Record
     nur bei `flash <= 0`; Messinstrumentierung im Renderer entfernt;
     `pixelfx.ts` mit schnelleren Hot-Loops und 32-px-Tile-Cache; `timeline.ts`
     mit Binärsuche und `spawnAtCache`; Farbberechnung im `classFx`-Shader von
     `hypot` auf `sqrt` umgestellt; Tests dazu in `figure-tint.test.ts`.

Spielmechanik und Spieldaten wurden in diesen Änderungen nicht angepasst.

## Prüfstand (zuletzt gelaufen)

| Prüfung | Ergebnis |
| --- | --- |
| `tsc --noEmit` | grün |
| `npm test` | 445 von 445 grün (auch im frischen Clone geprüft) |
| `npm run test:tools` | 8 von 8 grün |
| `npm run check:pixels` | Primitive 240/240, Tint 3/3, Klassen-FX 477/477, Einzelbühnen 64/64 grün; Vollbild-Szenen 12 geprüft, **3 abweichend** |
| `npm run build` | grün |

Die Abweichungen in `check:pixels` betreffen genau drei Vollbild-Szenen des
Prüfkampfs t4a: `t4a:5000`, `t4a:8200`, `t4a:9000`. Einzelheiten im nächsten
Abschnitt.

## Offene Punkte

### 1. Drei Vollbild-Szenen weichen von der Baseline ab

- `npm run check:pixels` endet mit Exit-Code 1. Alle anderen Prüfungen bestehen.
- Betroffen sind nur Szenen mit **zwei überlappenden Ultimaten**. Szenen mit 0
  oder 1 Bühne stimmen.
- Die Abweichung ist reproduzierbar, auch mit den alten Dauerwerten 787/810.
  Sie bleibt bestehen, wenn man Überlappungsbeschleunigung, `FX_WINDOW = 1400`,
  Bühnenpositionierung, Impact-Dimmung oder die Wirker-Sortierung abschaltet.
  Schriften sind es nicht: Die textreichen Szenen `t4a:7600` und `t4a:12000`
  stimmen.
- Die Baseline `tools/arena-measure/baselines/scenes.json` ist älter als
  spätere Renderer- und Timeline-Änderungen. Die Ursache ist nicht abschließend
  geklärt; die letzten Änderungen an Dauerwerten und Überlappung sind es nicht.
- Die Baseline wurde bewusst **nicht** verändert. Wenn der aktuelle Stand
  gewollt ist: `npm run check:pixels -- --update-scenes` ausführen und danach
  `npm run check:pixels` komplett laufen lassen (alle 5 Szenen-Hashes müssen
  dann grün sein). Die Szenen-Baselines enthalten gezeichnete Schadenszahlen;
  die Schrift kann sich zwischen Systemen unterscheiden
  (`tools/arena-measure/README.md`).

### 2. Messfallen

- `@napi-rs/canvas`: `ctx.getImageData` gibt nativen Speicher nicht frei
  (etwa 2,7 MB je 1000×560-Aufruf). Jede Rezeptmessung in einem kurzen, eigenen
  Prozess laufen lassen.
- Einschlags-Lebensdauer = erste ganze ms, ab der ein Rezept nie wieder Pixel
  zeichnet. Wegen später Pixel nach kurzen Lücken ab 1120 ms abwärts scannen,
  nicht binär suchen.
- Renderer-Bildzeit unter Node: `npm run measure:fps`; echte Bildrate im
  Browser: `npm run measure:fps:live` (eigener Vite-Server auf Port 4317).
  Absolute Werte hängen vom Rechner und Browser ab; zwei- bis dreimal messen.

### 3. Arbeitsmaterial nicht im Repository

- Fast alles unter `artifacts/` (1,4 GB: Screenshots, Prüfblätter, Rohbilder)
  ist nicht eingecheckt, ebenso `dist/`, `freebuff-sites-build/`, `.cache/`,
  `.venv/` und `node_modules/`.
- **Eingecheckt** sind die Eingaben und Prüfblätter des T2-Silhouettenpasses:
  `artifacts/sprite-src/t2-bases/` (8 PNGs) sowie
  `artifacts/frames/t2-silhouette-anchors.png` und
  `artifacts/frames/t2-silhouette-art-pass.png`. `npm test` und
  `npm run test:tools` brauchen sie; `.gitignore` nimmt genau diese Pfade aus.
- Die übrigen Rohbilder für die Neuerzeugung von Sprites (z. B.
  `artifacts/sprite-src/<klasse>-tier<n>-gen.jpg`, `chest-*-gen.jpg`) fehlen
  im Repository. Die fertigen Sprites, Frames und Manifeste sind vollständig
  in `public/assets/` und `src/game/data/` enthalten; ohne die Rohbilder lässt
  sich das bestehende Design nicht neu ableiten, aber normal weiterarbeiten.

### 4. Skills

- Die Freebuff-Skill-Liste des Kontos war beim Verfassen dieser Übergabe leer.
- Im Projekt gibt es keine Skill-Dateien. Skills liegen am Freebuff-Konto und
  gelten in allen Chats; falls welche gebraucht werden, im Konto installieren.

## Herkunft dieses Stands

Der Stand stammt aus dem Chat-Arbeitsordner mit dem Branch
`freebuff/b97fac14554d31a3d6fa66ae`. Dort waren alle Dateien unversioniert.
Zur Übergabe wurde das Repository `randominstavibe-stack/runenlegion`
eingerichtet und der Stand auf `main` veröffentlicht.
