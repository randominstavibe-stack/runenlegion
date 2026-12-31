import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Der T2-Pass verbindet acht Anker je Klasse mit einer bestehenden Rig-Ebene.
 * Der Python-Check rendert den Art-Pass neu und vergleicht ihn pixelgenau
 * (RGBA-Werte) mit den öffentlichen Basen; hier wird zusätzlich der
 * JSON-Vertrag geprüft.
 */
const python = existsSync('.venv/bin/python') ? '.venv/bin/python' : 'python3';

interface Anchor {
  index: number;
  x: number;
  y: number;
  nx: number;
  ny: number;
  layer: string;
}

interface AnchorClass {
  classId: string;
  feature: string;
  label: string;
  layers: string[];
  anchors: Anchor[];
}

interface AnchorFile {
  version: number;
  tier: number;
  classes: AnchorClass[];
}

const allowedLayers = new Set(['torso', 'head', 'weapon_f', 'weapon_b']);

describe('T2-Silhouettenanker: acht Anker pro Klasse', () => {
  it('prüft 64 Anker, ihre Layerbindung und den reproduzierbaren Art-Pass', () => {
    const result = spawnSync(python, ['tools/build_t2_silhouette.py', '--check'], {
      encoding: 'utf8',
      timeout: 120_000,
    });
    if (result.status !== 0) {
      throw new Error(
        [
          'T2-Silhouettenpass fehlgeschlagen:',
          result.stdout?.trim(),
          result.stderr?.trim(),
          result.error?.message,
        ]
          .filter(Boolean)
          .join('\n'),
      );
    }
    expect(result.stdout).toContain('T2-Silhouettenpass OK');

    for (const sheet of [
      'artifacts/frames/t2-silhouette-anchors.png',
      'artifacts/frames/t2-silhouette-art-pass.png',
    ]) {
      expect(existsSync(sheet)).toBe(true);
      expect(statSync(sheet).size).toBeGreaterThan(10_000);
    }

    const payload = JSON.parse(
      readFileSync('src/game/data/t2SilhouetteAnchors.json', 'utf8'),
    ) as AnchorFile;
    expect(payload.version).toBe(1);
    expect(payload.tier).toBe(2);
    expect(payload.classes).toHaveLength(8);

    for (const entry of payload.classes) {
      expect(entry.anchors).toHaveLength(8);
      expect(entry.anchors.map((anchor) => anchor.index)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8,
      ]);
      expect(new Set(entry.anchors.map((anchor) => `${anchor.x}/${anchor.y}`)).size).toBe(8);
      for (const anchor of entry.anchors) {
        expect(allowedLayers.has(anchor.layer)).toBe(true);
        expect(entry.layers).toContain(anchor.layer);
        expect(anchor.nx).toBeGreaterThanOrEqual(0);
        expect(anchor.nx).toBeLessThanOrEqual(1);
        expect(anchor.ny).toBeGreaterThanOrEqual(0);
        expect(anchor.ny).toBeLessThanOrEqual(1);
      }
    }
  });
});
