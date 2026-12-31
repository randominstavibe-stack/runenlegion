import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Schneller Vertrag über alle 5.076 Pipeline-PNGs: Dimensionen, Alpha,
 * Hashes und Manifest-Konsistenz. Der Test rendert nichts und braucht nur
 * wenige Sekunden; die eigentliche Pixel-Parität ist ein opt-in-Bake.
 */
const python = existsSync('.venv/bin/python') ? '.venv/bin/python' : 'python3';

describe('Sprite-Assets: Manifest-Vertrag', () => {
  it(
    '47 Targets, 5.029 Frames und 47 Bases stimmen mit dem Manifest überein',
    () => {
      const result = spawnSync(python, ['tools/check_sprite_assets.py'], {
        encoding: 'utf8',
        timeout: 60_000,
      });
      if (result.status !== 0) {
        throw new Error(
          [
            'Sprite-Asset-Vertrag fehlgeschlagen:',
            result.stdout?.trim(),
            result.stderr?.trim(),
            result.error?.message,
          ]
            .filter(Boolean)
            .join('\n'),
        );
      }
      expect(result.stdout).toContain('Asset-Vertrag OK');
    },
    15_000,
  );
});
