# Ultimative Fähigkeiten

Jede spielbare Klasse besitzt **vier Ultimaten – eine je Entwicklungsstufe**.
Sie laufen im Auto-Battler von selbst und sind im Kampf deutlich größer
inszeniert als Grundangriffe und normale Fähigkeiten. Höhere Stufen erhalten
keine stärker skalierte Kopie der Vorstufe, sondern eine eigene Ultimate mit
eigenem Namen, eigener Wirkung und eigener Abklingzeit.

## Daten (`src/game/data/ultimates.ts`)

- 32 Vorlagen: acht Klassen × vier Stufen.
- IDs: `ult_<klasse>_<stufe>`; daraus erkennt die Darstellung eine Ultimate.
- Jede Vorlage bringt eigene Effekte, Werte und eine eigene Abklingzeit mit.
  Es gibt keine zusätzliche Stufen-Skalierung – die Machtsteigerung steckt in
  der jeweiligen Vorlage.
- `abilityIdsFor(classId, tier)` liefert die Fähigkeitenliste einer Einheit:
  normale Fähigkeiten der Stufe **plus** die Ultimate dieser Stufe. Engine und
  UI nutzen diese eine Quelle, damit Anzeige und Kampf nicht auseinanderlaufen.
- Die Ultimaten werden beim Laden in `ABILITIES` registriert
  (`data/abilities.ts`), weil die Engine Fähigkeiten über ihre ID nachschlägt.

| Klasse | Stufe 1 | Stufe 2 | Stufe 3 | Stufe 4 |
| --- | --- | --- | --- | --- |
| Krieger | Bollwerk (8 s) | Schildsturm (9 s) | Runenbresche (10 s) | Himmelssturm (11 s) |
| Berserker | Blutorkan (6,5 s) | Kriegsbrüllen (7 s) | Blutduell (8 s) | Höllensturz (9 s) |
| Paladin | Heilige Aura (8,5 s) | Morgenwacht (9 s) | Morgenschild (10 s) | Seraphs Urteil (11 s) |
| Magier | Sternenfall (10 s) | Elementarkollaps (10,5 s) | Gravitationskern (11 s) | Kosmische Krone (11,5 s) |
| Assassine | Schattentanz (5 s) | Klingenschleier (6 s) | Klingenregen (7 s) | Schattenthron (8 s) |
| Waldläufer | Naturzorn (6 s) | Adlerauge (7 s) | Wurzelkäfig (8 s) | Weltbaumzorn (9 s) |
| Heiler | Morgenlicht (7,5 s) | Quellwunder (8,5 s) | Lebensstrom (9,5 s) | Ewiges Licht (11 s) |
| Beschwörer | Seelenheer (11 s) | Knochenhorde (11,5 s) | Doppelruf (12 s) | Dämonenthron (12 s) |

## Engine (`src/game/systems/combat.ts`)

- Spieler erhalten beim Aufbau der Arena ihre Ultimate-Liste. Die Startbereitschaft
  ist **gestaffelt**: Platz *i* in der Gruppe startet bei `2,4 s + i × 1,3 s`
  (gedeckelt auf die eigene Abklingzeit). Dadurch feuert jeder Held seine
  Ultimate zu einem anderen Zeitpunkt. Danach gilt die eigene Abklingzeit der
  Vorlage – kurze Ultimaten kommen also schneller wieder. Normale Fähigkeiten
  starten weiterhin bei 60 % ihrer Abklingzeit.
- Eine **bereite Ultimate löst sofort aus**, ohne auf den nächsten Grundangriff
  zu warten (`combat.ts`, Angriffsschleife). Dadurch liegt die Auslösung
  planbar bei ihrer Startzeit und die Helden überlagern sich nicht.
- Die Fähigkeitswahl bevorzugt eine **bereite Ultimate** vor allen normalen
  Fähigkeiten. Danach läuft die normale Rotation weiter.
- Das ausgelöste `ability`-Ereignis trägt `ultimate: true`; der Zeitstempel
  liegt bis zu 340 ms vor dem Treffer (normale Fähigkeiten: bis zu 220 ms,
  jeweils höchstens die Flugzeit), damit die Ankündigung nicht vom Schaden
  überholt wird.

## Darstellung (`src/ui/arena/renderer.ts`, `src/ui/arena/stageDrawing.ts`)

Jede Klasse hat eine **eigene Inszenierung** (`drawUltimateFx`, `ULT_MS = 1300`).
Das Ereignis liefert Klasse **und Stufe** des Auslösers (`ArenaFx.classId`,
`ArenaFx.tier`, in `timeline.ts` aus dem Kämpfer-Snapshot ergänzt); ohne
Klassenbezug greift ein Element-Fallback. Alle Formen bestehen aus gesetzten
Blöcken und werden **hinter ihrem Wirker** gezeichnet (`sourceUid` in
`ArenaFx`): Ringe und Säulen bilden eine Aura, ohne Gesicht oder Hut zu
verdecken; die Ikone steht über dem Kopf und damit über dem Lebensbalken.
Ultimaten ohne sichtbaren Wirker erscheinen vor allen Figuren.

Ab Stufe 2 legt der Renderer einen Funkenkranz und vier kurze Strahlen um die
Ikone. Ab Stufe 3 kommt ein eigenes Klassenmotiv hinzu (Runenkreis, Orrery,
Schattenkopien, Weltbaum, Höllenpforte, Seraphschwerter, Halo, Seelenportale),
ab Stufe 4 eine zweite, größere Ebene mit Flügeln aus Licht. Die Inszenierung
wächst also sichtbar mit der Stufe, ohne die Grundform der Klasse zu verlieren.

| Klasse | Inszenierung |
| --- | --- |
| Krieger | Bodenrisse, Schildwall aus sieben Platten, Schild-Schwert-Ikone, aufsteigende Schildsplitter |
| Berserker | dreiarmiger Klingenwirbel, zwei umlaufende Äxte als Ikone, Blutstropfen, Staubring |
| Paladin | drei herabgefahrene Lichtsäulen, geflügeltes Schild als Ikone, Funken und Kreuze |
| Magier | Sternenkreis mit Runen, fünf gestaffelte Kometen mit Schweif und Einschlag, Stern-Ikone |
| Beschwörer | Seelenportal mit Runenkranz, vier Knochenhände, großer Totenkopf, Irrlichter |
| Assassine | vier versetzte Schattendurchläufe mit Kreuzhieben, gekreuzte Klingen als Ikone |
| Waldläufer | acht Pfeile im Hagel, drei Ranken, wirbelnde Blätter, große Pfeil-Ikone |
| Heiler | Sonnenaufgang mit Strahlenkranz, Federn und Lichtstaub, Halo |

Gemeinsame Bausteine: kurzer Farbblitz beim Auslösen (max. 180 ms), Bodenringe
als zeilenweise gefüllte Blockbänder (`ultRing`), Rauten (`ultGlyph`), Sterne
(`ultStar`) und gezackte Linien (`ultBolt`). Klassische Ultimaten ohne eigene
Bühne werden nach 1,3 s ausgeblendet; das Anzeigefenster `FX_WINDOW` in
`timeline.ts` richtet sich nach der längsten Bühne (2,4 s), damit die
Wiedergabe die komplette Dauer zeigt.

Die **16 Bühnen** der Stufen 3 und 4: 15 liegen als Pixel-Frame-Rezepte in
`src/ui/arena/classFx/` (über die `StageId` registriert), nur die
Magier-T3-Bühne `mage_spacefold` zeichnet noch der Altzeichner in
`mageT3Fx.ts`. `drawStageFx` in `src/ui/arena/stageDrawing.ts` wählt allein
über die `StageId`, lagert an Wirker bzw. Feld an und verteilt das gemeinsame
Budget: Die neueste Bühne bleibt voll, ältere überlappende Bühnen werden
gedimmt und laufen 25 % schneller aus. Die gemeinsamen Formen (`ultFill`,
`ultRing`, `ultStar`, `ultBolt`, `ultGlyph`, `vfxArcRing`) liegen in
`fxShapes.ts`, die Rezeptformen in `vfxForm.ts`.

## Magie-Geschosse

Die Geschosse sind eigenständige Pixelsprites (`drawProjectile`): Feuerball aus
vier Farbstufen mit Flammenzungen, Eislanze mit Facetten, Arkanorb mit Ringen
und Runen, Schattenblitz mit Augen, heiliges Kreuz, gezackter Blitz, Naturdorn
mit Ranke, Felsbrocken. `cast`/`nova` nutzen elementspezifische Partikel
(`drawElementBurst`); der Nahkampf-Hieb hat einen klassenfarbenen Klingenbogen
und einen Funken-Einschlag (`drawSlashFx`).

## Anzeige

Einheitenübersicht, Tooltip und Arena-Auswahl zeigen die Ultimate mit dem Zusatz
„· Ultimativ" (in der Übersicht zusätzlich golden hervorgehoben). Die
Arena-Auswahl listet außerdem den **Grundangriff** der aktuellen Stufe mit
eigenem Tooltip.

## Justieren

- Stärke: `power`-Werte der jeweiligen Vorlage in `ultimates.ts`.
- Häufigkeit: `cooldown` je Vorlage; Startbereitschaft in `combat.ts`
  (`ULTIMATE_FIRST_DELAY`/`ULTIMATE_STAGGER`, normale Fähigkeiten 60 %).
- Optik: `drawUltimateFx` (Blockgröße, Radien, Säulenhöhe, Dauer) und die
  Stufen-Aufwertung (`tier`-Parameter); die Bühnen der Stufen 3/4 in
  `classFx/` (Altbühne `mage_spacefold` in `mageT3Fx.ts`).
