# Runenlegion – Schattenkrone

Fantasy-Roguelike-Auto-Battler (Vertical Slice). React 18, TypeScript und Vite;
die Arena wird auf Canvas gezeichnet.

Öffentliches Repository:
<https://github.com/randominstavibe-stack/runenlegion> (Branch `main`).

```sh
git clone https://github.com/randominstavibe-stack/runenlegion.git
```

## Start

```sh
npm ci
npm run dev
```

## Prüfen

```sh
npm run typecheck
npm test
npm run check:pixels
npm run build
```

Die Python-Werkzeuge brauchen Pillow und numpy (`requirements.txt`); Details
stehen in [docs/sprite-pipeline.md](docs/sprite-pipeline.md).

## Übergabe

Aktueller Stand, letzte Änderungen, Prüfergebnisse und offene Punkte stehen in
[docs/uebergabe.md](docs/uebergabe.md).

Weitere Doku:

- [docs/ultimates.md](docs/ultimates.md) – Ultimaten, Bühnen und Überlappung
- [docs/sprite-pipeline.md](docs/sprite-pipeline.md) – Arena, Sprites, Animationen
- [docs/combat-rules.md](docs/combat-rules.md) – Heilung, Lifesteal, Lebenskosten
- [tools/arena-measure/README.md](tools/arena-measure/README.md) – FPS- und Pixelmessung

Nicht im Repository liegen `artifacts/` (Screenshots und Arbeitsblätter),
`dist/`, `freebuff-sites-build/`, `.cache/`, `.venv/` und `node_modules/`.
Sie lassen sich neu erzeugen oder werden nur für die Arbeit gebraucht.
