# Runenlegion – Arena, Sprites und Animations-Pipeline

Diese Datei beschreibt, wie die Kampfarena aufgebaut ist, woher die Figuren kommen
und welche Animationsframes noch ergänzt werden können.

## 1. Herkunft der Figuren

Quelle der Stufen 2–4 der vier Sheet-Klassen ist das 4×4-Evolutions-Sheet. Es
wird mit `tools/slice_sheet.py` in 16 Einzelbilder zerlegt:

```
assets-source/sheet.webp                (Original, 1536 × 1024)
public/assets/characters/<klasse>/tier_<n>/base.png
public/assets/characters/<klasse>/tier_<n>/<klasse>_t<n>_idle_0.png
public/assets/characters/index.json     (Übersicht aller vorhandenen Designs – 32 – mit Maßen und Quelle)
public/assets/characters/overview.png   (Kontrollübersicht mit Beschriftung)
```

Der Hintergrund wird per Flood-Fill von den Zellrändern entfernt. Dadurch bleiben
weiße Rüstungs- und Federdetails im Inneren der Figur erhalten. Die vier
Support-Klassen (Berserker, Paladin, Heiler, Beschwörer) kommen aus eigenen
Reihen im selben Stil – siehe „Support-Klassen im selben Stil".

| Zeile | Spalte | Klasse | Stufe | Datei |
|---|---|---|---|---|
| 1 | 1 | Krieger | 1 | `warrior/tier_1/base.png` |
| 1 | 2 | Krieger | 2 | `warrior/tier_2/base.png` |
| 1 | 3 | Krieger | 3 | `warrior/tier_3/base.png` |
| 1 | 4 | Krieger | 4 | `warrior/tier_4/base.png` |
| 2 | 1 | Magier | 1 | `mage/tier_1/base.png` |
| 2 | 2 | Magier | 2 | `mage/tier_2/base.png` |
| 2 | 3 | Magier | 3 | `mage/tier_3/base.png` |
| 2 | 4 | Magier | 4 | `mage/tier_4/base.png` |
| 3 | 1 | Assassine | 1 | `assassin/tier_1/base.png` |
| 3 | 2 | Assassine | 2 | `assassin/tier_2/base.png` |
| 3 | 3 | Assassine | 3 | `assassin/tier_3/base.png` |
| 3 | 4 | Assassine | 4 | `assassin/tier_4/base.png` |
| 4 | 1 | Bogenschütze | 1 | `ranger/tier_1/base.png` |
| 4 | 2 | Bogenschütze | 2 | `ranger/tier_2/base.png` |
| 4 | 3 | Bogenschütze | 3 | `ranger/tier_3/base.png` |
| 4 | 4 | Bogenschütze | 4 | `ranger/tier_4/base.png` |

Die Entwicklungsstufe einer Einheit wählt automatisch die passende Datei – eine
Entwicklung wechselt also tatsächlich das Design im Kampf und in den Kartenansichten
(`UnitSprite` verwendet für alle Klassen dieselben Originale).

Die Stufe-1- und Stufe-2-Zeilen der Tabelle beschreiben nur die ursprüngliche
Herkunft: Diese Bilder wurden inzwischen neu im Design-Sheet-Stil gezeichnet
(nächster Abschnitt); Zeile und Spalte gelten für sie nicht mehr.
`index.json` führt alle Designs mit Datei, Maßen und Quelle (`generated`,
`sheet`, `row`) – die Arena liest die Datei nicht, sie dient der Übersicht und
wird mit `.venv/bin/python tools/build_index.py` neu erzeugt.

Neu schneiden: `.venv/bin/python tools/slice_sheet.py` – danach
`.venv/bin/python tools/build_index.py` laufen lassen, denn `index.json`
schreibt ausschließlich dieses Tool (der Sheet-Schnitt kennt nur die
Kernklassen).

### Alle Stufen im Design-Sheet-Stil

Alle Evolutionsstufen wurden neu gezeichnet, damit sie exakt dem Stil des
Design-Sheets entsprechen: kräftige, dicke dunkle Konturen, wenige harte
Farbstufen, satte Paletten und Goldkanten. Alle acht Klassen (Krieger, Magier,
Assassine, Waldläufer, Heiler, Paladin, Berserker, Beschwörer) haben vier
Stufen. Die Rohbilder liegen unter
`artifacts/sprite-src/<klasse>-tier<n>-gen.jpg`; Sonderfassungen sind
`healer-tier1-gen-v2.jpg` und `paladin-tier2-gen-v2.jpg` (letztere ohne den
hellen Scheinring, der bei 90 px wie ein Ball wirkte).

Die T4-Fassungen von Heiler und Paladin wurden nach dem Import zusätzlich
nachbearbeitet, weil ihre hellen Flächen bei 58–108 px ausfransen:

- **Heiler T4:** Der opake Heiligenschein hinter der Figur wird nur außen
  weichgezeichnet. Ein Flood-Fill ab dem transparenten Rand erfasst den
  Außenkranz; die Deckkraft läuft von 220 nahe der Figur auf 70 am Rand aus.
  Der Charakter, seine Flügel und der kleine Kopfhalo bleiben unverändert.
- **Paladin T4:** Ein Highlight-Roll-off oberhalb von 190 reduziert Weißwerte
  auf 65 %, damit Federn, Gesicht und Rüstungsgold auch im kleinen Raster
  getrennt bleiben.

Bei einer Neuerzeugung aus den Rohbildern müssen beide Schritte erneut
angewendet werden; die bearbeiteten PNGs unter `public/assets/characters/`
sind der aktuelle Stand.

```bash
for c in warrior mage assassin ranger healer paladin berserker summoner; do
  for t in 1 2 3 4; do
    src=artifacts/sprite-src/$c-tier$t-gen.jpg
    .venv/bin/python tools/import_sprite.py "$src" \
      public/assets/characters/$c/tier_$t/base.png --height 250 --largest --drop-shadow
    .venv/bin/python tools/build_frames.py $c:$t
  done
done
```

Jede Stufe entstand als Bildbearbeitung der vorherigen Vorlage: gleiche Pose,
gleiches Gesicht, sichtbar aufwendigere Ausrüstung. So zeigt die Entwicklung
dieselbe Person, und Arena, Teamansicht, Klassenselect und Belohnungen greifen
auf dieselbe Grafik zurück. Das ist wichtig, weil seltene und epische
Belohnungen Stufe 2 und legendäre sowie mythische Belohnungen Stufe 3 ausgeben
(`src/game/systems/rewards.ts`). `tools/build_frames.py` liest die Stufen je
Klasse aus `src/game/data/classes.ts` (eine Quelle der Wahrheit), und der
Frame-Test prüft genau die Stufen, die dort in
`CLASSES[classId].evolutions` stehen.

Die Vorlagen liefern einen hellen Bodenschatten mit. `import_sprite.py`
entfernt ihn mit `--drop-shadow`: Ein Flood-Fill startet an der Unterkante der
Figur und läuft nur über helle, neutrale Pixel, sodass dunkle Stiefel- und
Saumkonturen stehen bleiben. Scheitert das Kriterium (etwa weil weiße Kleidung
bis zum Boden reicht), bleibt die Maske unverändert.

`import_sprite.py` entfernt den weißen Grund per Flood-Fill von den Rändern,
schneidet weiche JPEG-Säume ab und normalisiert die Figur auf 250 px Höhe.
`build_frames.py` backt daraus 107 Frames je Klasse und Stufe. Der Manifest-Merge im
Werkzeug sorgt dafür, dass ein Lauf für eine einzelne Klasse/Stufe die übrigen
Einträge in `anim_frames.json` unangetastet lässt; ein Kontrollblatt der
gebauten Variante landet unter `artifacts/frames/`.

Damit teilen alle im Spiel sichtbaren Figuren – Helden wie Gegner – eine
gemeinsame, gröbere Pixelsprache mit denselben Konturen und Farbstufen.

### Gegner

Alle fünfzehn Gegnerarten (`EnemySpriteKind`) haben eine eigene, freigestellte
Figur unter `public/assets/enemies/<art>.png`; eine gezeichnete Ersatzfigur
gibt es nicht mehr:

```
goblin  shaman  wolf  spider  treant  skeleton
darkmage  knight  imp  golem  dragon  slime
bone_colossus  wraith_devourer  demon_tyrant
```

Die Rohbilder haben zwei Quellen: Goblin und Wolf stammen aus den früheren
Design-Sheet-Gegnern (die alte Designauswahl wurde entfernt), alle übrigen aus
derselben Bilderzeugung wie die Helden (`artifacts/sprite-src/<art>-gen.jpg`;
Schleim `slime-gen-v3.jpg`, Treant `treant-gen-v2.jpg`). Aufbereitet mit:

```bash
.venv/bin/python tools/import_sprite.py artifacts/sprite-src/<art>-gen.jpg \
  public/assets/enemies/<art>.png --height 220 --largest --drop-shadow
```

`--largest` lässt frei stehende Schatten- und Splitterinseln fallen,
`--drop-shadow` nimmt einen an den Füßen hängenden Bodenschatten mit.

Sechs Sprites (Ritter, Wolf, Dunkler Magier, Imp, Drache, Golem) waren nach dem
Import deutlich dunkler als der Arena-Boden. Sie werden mit `--gamma 0.8`
importiert, was dieselbe mittlere Helligkeit wie bei den übrigen Gegnern
ergibt, ohne Farben oder Konturen zu verändern:

```bash
for e in knight wolf darkmage imp dragon golem; do
  .venv/bin/python tools/import_sprite.py artifacts/sprite-src/$e-gen.jpg \
    public/assets/enemies/$e.png --height 220 --largest --drop-shadow --gamma 0.8
done
```

Aus denselben Standbildern backt `tools/build_frames.py` auch für alle fünfzehn
Gegnerarten Frame-Sätze: **107 Frames je Art**, zusammen **1605 Monsterframes**.
Sie liegen unter `public/assets/enemies/frames/<art>/` und nutzen dieselben elf
Zustände wie die Helden. Humanoide Gegner teilen sich das Arm-/Waffen-Rig,
Golem bewegt beide schweren Arme gegenläufig, Treant läuft als kompaktes
Ganzkörper-Rig (seine Astarme fransen in einem humanoiden Ausschnitt aus),
der Golem ebenfalls als kompaktes Brute-Rig (der humanoide Ausschnitt zerteilte
ihm Kopf und Brustkorb), Wolf, Spinne und Drache haben getrennte Kopf-, Bein-
und Flügelgruppen; der Schwanz bleibt am Körper, damit keine harte Naht
entsteht. Der Schleim arbeitet mit Squash-and-Stretch.

`src/ui/arena/enemyAssets.ts` bildet die Art auf Standbild und Frame-Ordner ab,
cached die `HTMLImageElement`s und lädt über `preloadAllEnemyArt(kinds)` beim
Kampfstart das Standbild, den Ruhe-Satz aller fünfzehn Arten und alle Frame-Sätze
der Arten in der aktuellen Begegnung. So zeigt schon der erste Angriff, Zauber
oder Treffer dieser Gegner eine Animation, ohne über 1.700 Bilder für alle
Arten zu laden. `drawEnemy` setzt den Frame rastertreu
auf das Arena-Raster (kein Smoothing) und spiegelt ihn für die Blickrichtung;
solange ein Satz noch lädt, zeigt der Renderer das pixelierte Standbild. Alle
fünfzehn Arten haben beides, und `sprites.test.ts` prüft Standbilder, Frames und
Manifest; eine gezeichnete Ersatzfigur gibt es nicht mehr.

### Support-Klassen im selben Stil

Berserker, Paladin, Heiler und Beschwörer stehen nicht im 4×4-Sheet. Ihre
Stufen 1 und 2 wurden im selben Durchgang neu gezeichnet wie die übrigen
Klassen (siehe oben). Stufe 3 und 4 wurden anschließend als Bildbearbeitung der
jeweils vorherigen Stufe erzeugt (`<klasse>-tier3-gen.jpg`,
`<klasse>-tier4-gen.jpg`) und mit `import_sprite.py` aufbereitet. Die alten
1×4-Reihen unter `assets-source/rows/` (Stufe 1–4) bleiben als Archiv liegen
und werden nicht mehr gebacken. Aufbereitet wurden sie mit
`tools/import_row.py` wie die Sheet-Zellen: Hintergrund per Flood-Fill von den
Rändern entfernen, abgelöste Teile (Halo, Glanz) der Figur zuordnen, Figur auf
250 px Höhe normalisieren.

```
assets-source/rows/paladin.jpg           je eine 1×4-Reihe (Stufe 1–4), gleicher Stil
assets-source/rows/healer.jpg
assets-source/rows/summoner.jpg
assets-source/rows/berserker.jpg
public/assets/characters/<klasse>/tier_<n>/base.png
```

Die Reihen haben einen flachen Hintergrund (RGB 95,59,105); der Import ist
deterministisch und erzeugt aus denselben Dateien byte-identische `base.png`:

```bash
for c in paladin healer summoner berserker; do
  .venv/bin/python tools/import_row.py assets-source/rows/$c.jpg $c --bg 95,59,105
done
```

Die Reihen wurden mit dem Charakter-Sheet als Stilreferenz erzeugt. Ein neuer
Lauf von `import_row.py` reproduziert die alten Stufen 1–2; eine neue
Bilderzeugung würde die Designs ändern.

Damit haben alle acht Klassen vier Designstufen. Die Arena zeichnet sie über
denselben Pfad wie die Sheet-Klassen.

### T2-Silhouettenanker und Art-Pass

Stufe 2 trägt zusätzlich einen eigenen Silhouettenpass. Jede Klasse hat eine
Primärsilhouette (Schild, Hut, Dolche, Bogen, Doppeläxte, Sonnenschild,
Sonnenstab, Totenkopfstab) mit **acht Ankern** auf der Außenkontur. Jeder Anker
ist an eine bestehende Rig-Ebene gebunden: Schilde an `torso`, Hut und
Kopfschmuck an `head`, Waffen an `weapon_f`/`weapon_b`. Der Pass legt ein
schmales Klassen-Konturlicht und ein Fokaljuwel auf diese Kontur.

Die Anker, Koordinaten und die Layerbindung stehen in
[`src/game/data/t2SilhouetteAnchors.json`](../src/game/data/t2SilhouetteAnchors.json);
Details, Skizze und Art-Pass:
[T2-Silhouettenanker](t2-silhouette-anchors.md).

```bash
.venv/bin/python tools/build_t2_silhouette.py --init
.venv/bin/python tools/build_t2_silhouette.py --write
.venv/bin/python tools/build_t2_silhouette.py --check
```

Der Pass verändert nur RGB-Werte vorhandener Pixel; Alpha und Rig-Masken
bleiben unverändert. Die unbearbeiteten Quellen liegen unter
`artifacts/sprite-src/t2-bases/`. Nach einer beabsichtigten Änderung werden die
T2-Frames mit `build_frames.py` neu gebacken; ein voller Lauf aktualisiert auch
das Manifest.

## 2. Animationen (echte Frame-Sätze)

### Darstellungsgröße

In der Arena ist die Figur auf Stufe 1 **90 px** hoch (rund 30 % kleiner als zuvor) und wächst je Stufe um 4 px bis **102 px** auf Stufe 4 (Gegner 76 px, Bosse 128 px), damit die Figuren im Verhältnis zur 1000 × 560 großen Arena nicht zu dominant wirken. Der Maßstab ergibt sich aus `unitDisplayHeight` (`src/ui/arena/unitVisuals.ts`); die Frame-Leinwand selbst bleibt in nativer Auflösung, der Renderer skaliert nur beim Zeichnen. Der Bodenring trägt einen klassengefärbten Innenring und 1–4 Stufen-Pips; beides ist rein darstellerisch und ändert keine Kampfwerte. Die Klickfläche der Aufstellung folgt der gezeichneten Figur.

Die Figuren sind auf die **Bildlinke** hin gezeichnet (Waffe in der vorderen
Hand). `facing` in der Figurenzeichnung (`src/ui/arena/sprites.ts`) beschreibt
die physische Richtung (1 = nach rechts); gezeichnet wird deshalb spiegelverkehrt
dazu (`artFacing`), sodass die Legion im Kampf nach rechts und die Gegner nach
links schauen.

Die Blickrichtung folgt dem **Kampfgeschehen**, nicht dem nächsten Schritt: Die
Figur schaut zuerst ihr zuletzt angegriffenes Ziel an und sonst den nächsten
lebenden Gegner (`timeline.ts`), damit Vorstöße hinter die feindliche Linie
mitgehen und der Blick zwischen zwei gleich nahen Zielen nicht flackert. Früher
setzte jedes Bewegungssegment die Richtung – schon ein kleiner Ausweichschritt
drehte die Figur, und Heiler (23 %) wie Berserker (39 % der Kampfframes, davon
11,6 % mitten im Angriff) standen mit dem Rücken zum Gegner. Zusätzlich neigt der
Generator Kopf und Oberkörper grundsätzlich zur Waffenseite (`head_bias`): Die
Support-Designs sind frontaler gezeichnet als das Evolutions-Sheet und blicken
sonst an ihrem Ziel vorbei.

Elf Zustände sind in der Figurenzeichnung implementiert (`src/ui/arena/sprites.ts`):
Idle, Walk, Run, Attack, Cast, Ultimate, Hit, Dodge, Block, Death, Victory.
Ultimaten haben einen eigenen, längeren Satz (820 ms) und werden nicht mehr
als gewöhnlicher Zauber abgespielt. Ein Treffer unterbricht die laufende Pose
für 300 ms (`hit` in `timeline.ts`) und kehrt danach zur ursprünglichen Aktion
zurück, sofern deren Zeitfenster noch läuft.

Für alle acht Klassen und vier Stufen liegen **fertige Frames als PNGs** vor:
107 Bilder je Variante, bei 32 Heldenvarianten **3424** Heldenframes. Dazu
kommen **1605** Monsterframes für die fünfzehn Gegnerarten. Der Renderer lädt sie
zur Laufzeit und zeichnet sie; fehlt ein Satz, fällt er auf das pixelierte
Standbild (`base.png`) zurück.

### Erzeugung

```bash
.venv/bin/python tools/build_frames.py                 # Helden + Monster
.venv/bin/python tools/build_frames.py warrior:1       # einzelne Stufe
.venv/bin/python tools/build_frames.py enemy:goblin    # einzelnes Monster
.venv/bin/python tools/build_frames.py --workers 8     # Parallelität
.venv/bin/python tools/build_frames.py --force         # Cache ignorieren
.venv/bin/python tools/build_frames.py --prune         # verwaiste Frame-Dateien entfernen
.venv/bin/python tools/build_frames.py --update-manifest  # Asset-/Golden-Hashes neu schreiben
.venv/bin/python tools/build_frames.py --verify --batch 1/2  # Parity-Batch (2/2 separat)
.venv/bin/python tools/build_frames.py --verify        # alle Frames neu rendern und vergleichen
.venv/bin/python tools/build_frames.py --write-catalog # gemeinsamen Katalog neu schreiben
.venv/bin/python tools/build_frames.py --manifests-only  # anim_frames.json aus vorhandenen Frames
```

Ein normaler Lauf überspringt Targets, deren Cache-Key aus `base.png`,
Rig-Config, Frame-Tabelle, Katalog und dem Hash von `sprite_rig.py` /
`build_frames.py` sowie den numpy-/Pillow-Versionen unverändert ist. Der Cache
liegt in `.cache/sprite-build.json` (nicht eingecheckt); `--force` erzwingt
einen vollständigen Lauf. Ändert sich eine Quelle, werden bewusst alle Targets
neu gebaut. So bleibt ein No-op-Lauf bei rund einer Sekunde, während ein
echter Rig-Change nicht still veralten kann.

Der Generator zeichnet **kein neues Design**. Er nimmt `base.png`, zerlegt die
Figur in überlappende Ebenen und setzt jeden Frame über Gelenkpunkte neu
zusammen (`tools/sprite_rig.py`):

- **Kopf** dreht um den Hals, **Torso** um die Hüfte, **Beine** werden
  links/rechts getrennt angehoben.
- **Vorderer Arm und Waffe** drehen um die vordere Schulter; die Waffe folgt
  zusätzlich leicht dem Handgelenk. Hand und gehaltener Gegenstand liegen als
  eigene `hand_f`/`hand_b`-Ebene am Handgelenk-Pivot und schwingen unabhängig
  vom Oberarm; Arme und Hände sind damit getrennt animierbar. Eine mitwandernde
  **Schulterkappe** aus Panzer/Pelz schließt die Lücke zum Rumpf; ohne sie wirkt
  der Arm abgehackt.
- **Hinterer Arm und Zweitwaffe** laufen analog um die hintere Schulter, die
  Zweitwaffe mit eigenem Handgelenksanteil. Schilde bleiben am Rumpf
  festgeschnallt und schwingen mit ihm mit, statt eine große Lücke aufzureißen.
- Der Rumpf wird **ausgeschnitten statt aufgefüllt**: Nur eine kleine,
  körperfeste Schulterfassung bleibt stehen. Eine aufgefüllte Armfläche würde
  die Gliedmaße als zweite Kopie im Torso belassen und beim Ausholen als
  Geist sichtbar werden.
- Bei **Robenträgern** bleibt der Rock geschlossen und dreht mit dem Torso.
- **Monster** nutzen je nach Körperbau eigene Rigs: humanoide Gegner dieselben
  Arm-/Waffenschichten, Treant und Golem ein kompaktes Ganzkörper-Rig mit
  Hüft-, Kopf- und Gewichtsbewegung (ihr breiter Körper franst in einem
  humanoiden Armausschnitt aus), Wolf/Spinne/Drache getrennte Kopf-, Bein- und
  Flügelgruppen (der Schwanz bleibt am Körper), der Schleim eine
  Squash-and-Stretch-Hülle.

Jeder Frame wird mit 96 Farben quantisiert und als PNG mit transparenter
Palette gespeichert. Alle Frames einer Variante teilen eine Leinwand: Körper
waagerecht zentriert, Füße auf der Unterkante. Der Renderer skaliert deshalb nur
mit `Zielhöhe / Höhe(base.png)`.

Der separate T2-Silhouettenpass zeichnet ebenfalls kein neues Design: Er färbt
nur vorhandene Pixel der Primärsilhouette und lässt Alpha, Proportionen und
Rig-Masken unangetastet.

### Zustände und Frame-Zahlen

| Zustand | Frames | Inhalt |
|---|---|---|
| idle | 8 | Atmen, Kopf-, Schulter- und Waffenschwanken |
| walk | 10 | Schrittzyklus, Beine abwechselnd, Arme gegenschwingend |
| run | 10 | große Schritte, Vorderlage, weitere Arm- und Waffenbögen |
| attack | 12 | Ausholen, Treffer, Nachschwung (klassenspezifisch) |
| cast | 10 | Schweben, Torso zurück, Kopf nach oben, Waffe hebt |
| ultimate | 16 | große Ausholbewegung, Körperöffnung, Nachbeben |
| hit | 5 | Zurückweichen und Federn |
| dodge | 8 | seitliches Ausweichen mit Körperverlagerung |
| block | 6 | Deckung, Körper nach vorn, Waffe/Schild hoch |
| death | 12 | Umfallen um den Fußpunkt |
| victory | 10 | Hüpfer mit gehobenem Körper und Waffe |

Die Zahlen stehen in `src/game/data/spriteFrames.json`; der Baker und der
Renderer importieren dieselbe Tabelle (`src/ui/arena/frameCounts.ts`). Die
Frames eines Zustands werden beim ersten Bedarf geladen.

`src/game/data/spriteCatalog.json` ist die gemeinsame Ziel-Liste: acht Klassen
mit ihren Stufen und fünfzehn Gegnerarten samt Laufzeitbild. Python validiert den
Katalog gegen `classes.ts` und `ENEMY_CFG`; TypeScript leitet `ENEMY_ART`
daraus ab. Wird eine Klasse oder ein Gegner nur auf einer Seite ergänzt, bricht
`npm test` mit einem Katalogfehler ab. Nach einer beabsichtigten Änderung wird
der Katalog mit `--write-catalog` neu geschrieben.

`src/game/data/spriteManifest.json` ist der eingecheckte Vertrag über alle
**5.076 Pipeline-PNGs** (5.029 Frames plus 47 Bases; `overview.png` ist kein
Frame): pro Target Base-Hash, Canvas und SHA-256 jedes Frames. Der schnelle
Contract prüft Existenz, Dimensionen, Alpha und Hashes; `--verify` rendert
dagegen alle Frames in einen Temp-Ordner und vergleicht sie mit dem Manifest,
ohne Assets zu schreiben. Der volle `--verify`-Lauf dauert Minuten und ist
deshalb nicht Teil der Default-Tests. Auf einem 4-Kern-Host wird er mit
`--batch 1/2` und `--batch 2/2` ausgeführt; jeder Batch bleibt unter dem
Host-Zeitlimit. `npm run verify:sprites` startet beide Batches nacheinander.

### Kontrollblätter

Der Generator schreibt je Variante ein Prüfbild nach
`artifacts/frames/<klasse>_t<n>-preview.jpg` (nicht in `public/`, damit es nicht
ausgeliefert wird).

### Besitzprüfung

`tools/check_sprite_ownership.py` prüft für alle 47 Varianten (32 Helden,
15 Monster) die Ebenen des Rigs: Der Körper darf außerhalb der Schulterfassung
keine Fläche der bewegten Gliedmaße enthalten, eine breite vordere Armspur
muss frei von zurückgebliebenen Ärmeln sein, und Hand/Waffe müssen den Arm im
Ruhezustand sowie in der maximal ausgelenkten Pose **jedes der elf Zustände**
berühren. Bei Kreaturen dürfen Körper und bewegte Gruppen keine gemeinsame
Fläche besitzen; zusätzlich wird jeder der elf Zustände in seiner stärksten
Pose gerendert, damit kein Zustand leer oder nicht ausführbar bleibt. Der Lauf
dauert dadurch etwa eine Minute; der 180-s-Timeout im Vitest-Wrapper bleibt
reserviert.

`src/game/tests/sprite-ownership.test.ts` startet die Prüfung aus Vitest. Sie
nutzt die Projekt-`.venv` (oder `python3`); fehlt Pillow, schlägt der Test mit
der Python-Fehlermeldung fehl, statt still zu überspringen. Damit finden
grüne Tests künftig zurückgebliebene Arme oder abgerissene Hände.

Weitere schnelle Guards:

- `src/game/tests/build-frames.test.ts` mockt den Renderer und verlangt exakt
  **107 Renderaufrufe**: Die Einmal-Render-Optimierung kann nicht unbemerkt
  wieder zu zwei Läufen zurückkehren.
- `src/game/tests/sprite-assets.test.ts` startet den Manifest-Contract aus
  `tools/check_sprite_assets.py` (Dimensionen, Alpha, Hashes, 47 Targets).
- `src/game/tests/sprite-catalog.test.ts` gleicht den gemeinsamen Katalog mit
  `classes.ts` und `ENEMY_ART` ab.
- `src/ui/arena/enemyAssets.test.ts` deckt Fehler, Retry und Duplikat-Requests
  des Gegner-Caches ab.
- `npm run test:tools` führt die Python-Unit-Tests direkt aus; `npm test`
  bindet den Einmal-Render- und den Asset-Contract zusätzlich in Vitest ein.

Frisches Checkout der Python-Seite:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

### Dateien

```
public/assets/characters/<klasse>/tier_<n>/<klasse>_t<n>_<zustand>_<index>.png
public/assets/characters/anim_frames.json    (gemeinsame Frame-Tabelle, Klassen-Canvas)
public/assets/enemies/frames/<art>/<art>_<zustand>_<index>.png
public/assets/enemies/anim_frames.json       (gemeinsame Frame-Tabelle, Monster-Canvas)
src/game/data/spriteCatalog.json             (gemeinsame Ziel-Liste)
src/game/data/spriteManifest.json            (Hashes, Canvas, Golden-Vertrag)
```

Die öffentlichen `anim_frames.json`-Dateien werden atomar geschrieben; ein
abgebrochener Manifest-Schreibvorgang kann keinen halben JSON-Stand
hinterlassen. `spriteManifest.json` und die beiden `anim_frames.json` werden
nach jedem erfolgreich gebauten Target fortgeschrieben; ein Einzellauf lässt
die übrigen Einträge unangetastet, ein vollständiger Bake schreibt sie
kanonisch neu. Mit `--update-manifest` lässt sich das Manifest separat aus
den vorhandenen Frames neu erzeugen.

`src/ui/arena/enemyAssets.ts` bildet die Gegnerart auf ihren Frame-Ordner ab.
Beim Kampfstart werden die Zustände der Gegner in der aktuellen Begegnung
vollständig vorgeladen; die übrigen Arten bekommen ihren Ruhezustand. Helden
laden ihre Sätze über `preloadFrames` bereits in der Aufstellung.

### Projektile und Treffereffekte

Jede Geschossart hat eine eigene Silhouette (`drawProjectile` in
`src/ui/arena/renderer.ts`): gefiederter Pfeil mit flatternder Energieschleife,
großer Feuerball mit rotierenden Flammenzungen, facettierte Eislanze, Arkanorb
mit kreisenden Runen, Schattenblitz mit Augen und Tentakeln, heiliges Kreuz mit
Strahlenkranz, gezackter Blitz mit Verästelungen, Naturdorn mit Blattwerk und
Ranke, taumelnder Felsbrocken. Zauber am Wirker (`cast`/`nova`) nutzen
elementspezifische Partikel (`drawElementBurst`), Kugelzauber gab es nicht mehr
als Einheitsorb.

Der Trefferbogen im Nahkampf besteht ebenfalls aus gesetzten Blöcken statt einer
weichen Linie; Farbe und Reichweite richten sich nach der Klasse, dazu kommen
Funken und ein Kreuzblitz am Einschlag (`drawSlashFx`). Maßgeblich ist die
Stilvorgabe des Charakter-Sheets: hochwertige Chibi-Fantasy-Pixelart mit kleinen,
sauberen Pixeln, kräftigen Farben, klaren Konturen und magischen Leuchteffekten –
keine weichen Vektorgradienten.

### Ausbau

Weitere Stufen und Designs brauchen nur einen Lauf des Generators:
`build_frames.py` schreibt dieselben Dateinamen, die Pipeline lädt sie sofort.
Fehlt ein Satz, nutzt der Renderer automatisch das pixelierte Standbild – es gibt
keine dauerhaften Platzhalter.

## 3. Arena-Architektur

- **Berechnung** (`src/game/systems/combat.ts`, `arena.ts`): deterministische
  Simulation in 50-ms-Schritten. Sie erzeugt Ereignisse, Positionsproben,
  Bewegungssegmente (Alt-Save-Fallback) und Projektile – inklusive Reichweiten,
  Zielauswahl, Blocken/Ausweichen, Bossphasen,
  Beschwörungen, Relikten, Ausrüstung und Statuszuständen.
- **Wiedergabe** (`src/ui/arena/timeline.ts`): liest ausschließlich diese Daten und
  berechnet für einen Zeitpunkt Positionen (Interpolation der Positionsproben),
  LP, Status, Aktionen, Projektile und Effekte.
- **Darstellung** (`src/ui/arena/renderer.ts`): Canvas. Der Hintergrund wird
  weich vor- und dann im Pixel-Raster gezeichnet (`BACKDROP_PIXEL = 3`):
  herunterrechnen, Farben stufen, hart hochskalieren – keine weichen Verläufe,
  dieselbe Bildsprache wie die Figuren. Umgebungen je Gebiet
  (Flüsterwald, Alte Ruinen, Schmelzender Schlund, Goblinfestung, Eiswüste,
  dämonische Dimension), Figuren, Lebensbalken, Status, Schadenszahlen, Partikel.
  Die 15 Ultimate-Bühnen der Stufen 3/4 liegen als Pixel-Frame-Rezepte in
  `classFx/`, die Altbühne `mage_spacefold` in `mageT3Fx.ts`; `stageDrawing.ts`
  hält Budget, Kantenkorrektur und Überlappung. Die VFX-Rezepte liegen in
  `vfxForm.ts`, gemeinsame Formen in `fxShapes.ts`.
- **Bedienung** (`src/ui/screens/ArenaScreen.tsx`): Aufstellungsphase mit
  Drag & Drop (linker Bereich), Kampfsteuerung (Tempo, Pause, Überspringen),
  Tooltips per Mauszeiger, Boss-Lebensleiste, Kampfprotokoll.

Die Aufstellung wird als `RunState.formation` gespeichert und über
`resolveFormation` / `moveUnit` validiert (Bereich, Kollisionen, Standardwerte).
Die X-Position bestimmt die Reihe: vorne = −15 % erlittener Schaden,
hinten = +10 % verursachter Schaden. Wer vorne steht, wird früher erreicht.

## Schatzkammer-Truhe

Die Truhe in der Schatzkammer ist kein gezeichnetes Canvas-Objekt mehr, sondern
ein Paar UI-Bilder (`public/assets/ui/chest-closed.webp`, `chest-open.webp`).
Beide entstehen aus derselben Bildvorlage (geschlossen und geöffnet,
`artifacts/sprite-src/chest-*-gen.jpg`) und werden mit
`.venv/bin/python tools/build_chest.py` freigestellt und ausgerichtet:

- Der Maßstab richtet sich nach der Breite des Truhenkastens (unterer
  Bildbereich), nicht nach der Gesamthöhe – der offene Deckel ragt nach oben.
- Beide Zustände sitzen auf derselben Unterkante und Bildmitte, damit die
  Truhe beim Öffnen nicht springt; nur Deckel und Gold kommen dazu.
- Nach dem Ausrichten schneidet das Skript beide Zustände auf den
  gemeinsamen Inhaltsbereich zu (576×538 statt 760×700) und schreibt WebP
  (Qualität 88, Alphakanal): zusammen rund 117 kB statt 830 kB PNG.
- `src/ui/Chest.tsx` blendet die beiden Bilder übereinander; die Etappen
  (`awake`, `unlocked`, `open`) steuern Schütteln, Schlossglühen und
  Überblendung. Die Seltenheitsfarbe fließt als `--chest-color` in Glühen,
  Lichtkegel und Funken.
- `src/game/tests/chest-assets.test.ts` prüft, dass beide Dateien existieren,
  gleiche Maße haben und zusammen unter 200 kB bleiben.

Große Symbole in den Belohnungskarten (Ring, Rüstung, Trank/Relikt) liegen als
16×16-Raster in `src/ui/icons.tsx`, werden aber mit 64 px im 82-px-Rahmen
gezeichnet – ganzzahliges 4×-Raster ohne krumme Pixel und mit gefasster Platte
statt freiem Schweben. Der Ring ist bewusst in Schrägsicht gezeichnet: als
aufrechter Reif mit Stein las er sich auf 40 px wie ein Vorhängeschloss.
