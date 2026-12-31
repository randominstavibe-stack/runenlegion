import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

const run = promisify(execFile);

/**
 * Der Bildgenerator ist Python (Pillow/Numpy). Dieser Vitest-Test startet die
 * Besitzprüfung für alle 47 Varianten, damit `npx vitest run` einen
 * zurückgebliebenen Ärmel oder eine abgerissene Hand sofort meldet.
 *
 * Das Projekt nutzt für die Sprite-Pipeline die lokale `.venv`; fehlt sie,
 * wird der System-Python verwendet und der Test schlägt mit dessen Fehler
 * fehl, statt still zu überspringen.
 */
const python = existsSync('.venv/bin/python') ? '.venv/bin/python' : 'python3';

describe('Sprite-Rig: Körper- und Waffenbesitz', () => {
  it('alle 47 Varianten halten die bewegte Gliedmaße aus dem Körper', async () => {
    try {
      const { stdout } = await run(python, ['tools/check_sprite_ownership.py'], {
        encoding: 'utf8',
        timeout: 180_000,
      });
      expect(stdout).toContain('47/47 Varianten');
    } catch (error) {
      const failure = error as { stdout?: string; stderr?: string; message?: string };
      throw new Error(
        [
          'Sprite-Besitzprüfung fehlgeschlagen:',
          failure.stdout?.trim(),
          failure.stderr?.trim(),
          failure.message,
        ]
          .filter(Boolean)
          .join('\n'),
      );
    }
  }, 180_000);
});
