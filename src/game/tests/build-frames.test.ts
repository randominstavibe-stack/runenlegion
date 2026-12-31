import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Der eigentliche Frame-Baker ist Python. Dieser Wrapper hält den billigen
 * Einmal-Render-Test im normalen `npm test`-Lauf, ohne den teuren Voll-Bake
 * oder die 44er-Ownership-Prüfung zu duplizieren.
 *
 * Fehlt die Projekt-`.venv`, wird der System-Python verwendet; fehlt dort
 * Pillow, schlägt der Test mit der Python-Fehlermeldung fehl, statt still
 * zu überspringen.
 */
const python = existsSync('.venv/bin/python') ? '.venv/bin/python' : 'python3';

describe('Frame-Baker: ein Render pro Frame', () => {
  it('rendert 107 Frames genau einmal und verwendet die BBoxes erneut', () => {
    const result = spawnSync(
      python,
      ['-m', 'unittest', 'discover', '-s', 'tools', '-p', 'test_build_frames.py', '-v'],
      {
        encoding: 'utf8',
        timeout: 30_000,
      },
    );
    if (result.status !== 0) {
      throw new Error(
        [
          'Einmal-Render-Test fehlgeschlagen:',
          result.stdout?.trim(),
          result.stderr?.trim(),
          result.error?.message,
        ]
          .filter(Boolean)
          .join('\n'),
      );
    }
    expect(result.stderr).toContain('OK');
  });
});
