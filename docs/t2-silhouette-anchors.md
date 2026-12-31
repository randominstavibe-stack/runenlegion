# T2-Silhouettenanker und Art-Pass

Die Stufe 2 jeder Klasse besitzt eine **Primärsilhouette**: Turmschild, Spitzhut,
Doppelklingen, Bogen, Doppeläxte, Sonnenschild, Sonnenstab oder Totenkopfstab.
Auf ihrer Außenkontur liegen je Klasse **acht Anker**. Jeder Anker ist über die
Alpha-Maske einer bestehenden Rig-Ebene zugeordnet und wird vor dem Frame-Bake
als Konturlicht und Fokaljuwel ausgeführt.

![T2-Silhouettenanker: acht Klassen mit je acht Ankern](../artifacts/frames/t2-silhouette-anchors.png)

Die Skizze wird aus denselben Python-Daten erzeugt wie der Art-Pass. Die
Nummerierung läuft entlang der Außenkontur von oben; bei zwei Waffen (Assassine,
Berserker) verbindet sie Vorder- und Rückhand. Abgelöste Funken, Schleier und
Flammen zählen nicht zur Primärsilhouette: Beim Assassinen werden die beiden
Klingen über eigene Polygone gefasst, beim Beschwörer nur Schädel und Schaft.

## Anker und Layerbindung

| Klasse | Primärsilhouette | Rig-Ebene(n) | Anker 1–8 (x/y in der Quelle) |
|---|---|---|---|
| `warrior` | Turmschild | `torso` | 185/107 · 192/114 · 196/123 · 197/133 · 203/141 · 204/164 · 200/171 · 201/180 |
| `mage` | Spitzhut | `head` | 112/0 · 139/5 · 163/18 · 164/45 · 134/44 · 161/73 · 51/48 · 78/19 |
| `assassin` | Doppelklingen | `weapon_f`, `weapon_b` | 18/65 · 183/146 · 192/161 · 205/183 · 188/178 · 211/200 · 51/114 · 40/86 |
| `ranger` | Bogen | `weapon_f` | 19/25 · 37/128 · 39/172 · 22/153 · 9/131 · 2/102 · 3/62 · 16/46 |
| `paladin` | Sonnenschild | `torso` | 201/106 · 205/114 · 209/122 · 207/131 · 210/140 · 212/146 · 209/166 · 211/175 |
| `berserker` | Doppeläxte | `weapon_f`, `weapon_b` | 3/28 · 63/61 · 196/100 · 248/136 · 230/199 · 174/161 · 64/129 · 8/91 |
| `healer` | Sonnenstab | `weapon_f` | 13/15 · 28/15 · 42/21 · 29/44 · 30/79 · 9/73 · 4/52 · 0/31 |
| `summoner` | Totenkopfstab | `weapon_f` | 19/30 · 31/41 · 41/54 · 32/80 · 32/96 · 31/120 · 19/91 · 17/77 |

Die **generierte** Ankerdatei ist der Vertrag für Spiel und Tests:
[`src/game/data/t2SilhouetteAnchors.json`](../src/game/data/t2SilhouetteAnchors.json).
Dort stehen zusätzlich die normalisierten Koordinaten (`nx`, `ny`), der
Quell-Hash und die Canvas-Größe. Die Pixelkoordinaten beziehen sich auf das
jeweilige unbearbeitete `base.png` unter
`artifacts/sprite-src/t2-bases/`.

Die Tabelle oben ist eine Lesefassung. Maßgeblich ist die JSON; manuelle
Änderungen werden beim nächsten `--write` aus den Quellen und den
Feature-Definitionen in `tools/build_t2_silhouette.py` neu erzeugt.

Die Masken behalten nur die Primärobjekte: Komponenten unter 20 % der größten
Fläche (Funken, Splitter, einzelne Schleier) fallen weg. Die Layerprüfung
akzeptiert nur Ebenen, die `sprite_rig.extract_rig` tatsächlich erzeugt. Schilde bleiben am Rumpf (`torso`); Hut und Kopfschmuck folgen `head`;
Waffen und Fokuspunkte an Waffen folgen `weapon_f` bzw. `weapon_b`.

## Art-Pass

Der Pass läuft **vor** dem Frame-Bake auf dem Basisbild und verändert
ausschließlich RGB-Werte bereits vorhandener, sichtbarer Pixel:

- **Konturlicht:** Ein schmaler, klassenfarbener Saum liegt auf der
  Außenkontur der Primärsilhouette. Die acht Anker gewichten die Helligkeit;
  der Rand bleibt eine echte Silhouettenkante, keine künstliche Regionsgrenze.
- **Fokaljuwel:** Jede Klasse erhält einen kleinen, zur Palette passenden
  Akzent: blauer Saphir im Turmschild, goldener Stern am Spitzhut,
  Violettjuwel an der Assassinenklinge, goldene Griffwicklung am Bogen,
  Goldband an der Axt, blauer Saphir im Sonnenschild, Türkisjuwel im
  Sonnenstab und türkisfarbene Augen im Totenkopfstab.
- **Alpha bleibt unverändert.** Es werden keine Pixel hinzugefügt oder
  entfernt; Rig-Masken, Frame-Ausschnitt und Ownership-Prüfung bleiben damit
  identisch. Die Wirkung steckt in allen 107 Frames je Variante, weil die
  Basen vor dem Bake bearbeitet werden.

![T2-Art-Pass: Vorher und Nachher je Klasse](../artifacts/frames/t2-silhouette-art-pass.png)

Die Kontrollblätter transliterieren Umlaute (`Waldlaeufer`, `Doppel-Aexte`),
weil die in Pillow eingebettete Schrift keine deutschen Glyphen enthält. Im
JSON und in allen Spieltexten bleiben die Umlaute unverändert.

## Quellen und Regeneration

Die aktuellen T2-Basen wurden einmalig als unbearbeitete Quellen gesichert:

```bash
.venv/bin/python tools/build_t2_silhouette.py --init
```

Danach erzeugt ein Lauf Anker-JSON, Basen und beide Kontrollblätter
idempotent aus diesen Quellen:

```bash
.venv/bin/python tools/build_t2_silhouette.py --write
```

Der Art-Pass wird danach wie jede andere Basisänderung gebacken:

```bash
.venv/bin/python tools/build_frames.py
.venv/bin/python tools/build_frames.py --update-manifest
```

`build_frames.py` erkennt geänderte T2-Basen über den Cache-Key und rendert nur
diese neu (nach einem vollständigen `--write` bis zu 8 × 107 Frames).
`--update-manifest` schreibt anschließend `src/game/data/spriteManifest.json`
sowie beide `anim_frames.json` kanonisch neu.

Prüfen, ob Basen, Anker und Quellen zueinander passen:

```bash
.venv/bin/python tools/build_t2_silhouette.py --check
npm run test:tools
npm test
```

`--check` berechnet Anker und Pass neu, vergleicht die Basen pixelgenau über
ihre RGBA-Werte und prüft, ob Skizze und Art-Pass-Kontrollblatt noch zu den
Quellen passen. Wenn
eine T2-Basis absichtlich neu aus einer Bildquelle importiert wurde, müssen die
Quellen mit `--init --reset-source` neu gesichert und der Pass erneut
geschrieben werden.
