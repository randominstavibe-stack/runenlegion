import { describe, expect, it } from 'vitest';

/**
 * Die Truhe ist ein Zustandspaar: geschlossen und offen zeigen dieselbe
 * Vorlage. Beide Bilder müssen existieren und exakt gleich groß sein, sonst
 * springt der Crossfade. Der Test liest die Maße direkt aus den WebP-Köpfen
 * und vergleicht sie mit dem Manifest, das `tools/build_chest.py` schreibt.
 */
type ChestEntry = { file: string; width: number; height: number; bytes: number };

const inlined = import.meta.glob('/public/assets/ui/chest-*.webp', {
  eager: true,
  query: '?inline',
  import: 'default',
}) as Record<string, string>;
const manifests = import.meta.glob('/public/assets/ui/chest.json', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;
const manifest = Object.values(manifests)[0];
const chest = manifest ? (JSON.parse(manifest) as Record<'closed' | 'open', ChestEntry>) : null;

function webpSize(dataUrl: string | undefined): { width: number; height: number } | null {
  if (!dataUrl) return null;
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const byte = (i: number) => bytes[i] ?? 0;
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  if (bytes.length < 30 || ascii(0, 4) !== 'RIFF' || ascii(8, 12) !== 'WEBP') return null;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const chunk = ascii(offset, offset + 4);
    const size = byte(offset + 4) | (byte(offset + 5) << 8) | (byte(offset + 6) << 16) | (byte(offset + 7) << 24);
    if (chunk === 'VP8X') {
      return {
        width: 1 + (byte(offset + 12) | (byte(offset + 13) << 8) | (byte(offset + 14) << 16)),
        height: 1 + (byte(offset + 15) | (byte(offset + 16) << 8) | (byte(offset + 17) << 16)),
      };
    }
    if (chunk === 'VP8 ') {
      return {
        width: (byte(offset + 14) | (byte(offset + 15) << 8)) & 0x3fff,
        height: (byte(offset + 16) | (byte(offset + 17) << 8)) & 0x3fff,
      };
    }
    offset += 8 + size + (size % 2);
  }
  return null;
}

function inlineFor(file: string): string | undefined {
  const path = `/public/assets/ui/${file}`;
  return inlined[path];
}

describe('Schatzkammer-Truhe', () => {
  it('beide Zustände liegen als WebP vor', () => {
    expect(chest, 'chest.json fehlt – tools/build_chest.py ausführen').not.toBeNull();
    for (const entry of [chest!.closed, chest!.open]) {
      expect(inlineFor(entry.file), `${entry.file} fehlt – tools/build_chest.py ausführen`).toBeTruthy();
    }
  });

  it('WebP-Kopf bestätigt die Maße aus dem Manifest', () => {
    const closed = webpSize(inlineFor(chest!.closed.file));
    const open = webpSize(inlineFor(chest!.open.file));
    expect(closed, 'chest-closed.webp ist kein lesbares WebP').not.toBeNull();
    expect(open, 'chest-open.webp ist kein lesbares WebP').not.toBeNull();
    expect(closed).toEqual({ width: chest!.closed.width, height: chest!.closed.height });
    expect(open).toEqual({ width: chest!.open.width, height: chest!.open.height });
  });

  it('beide Zustände haben dieselben Maße', () => {
    expect(chest!.closed.width).toBeGreaterThan(400);
    expect(chest!.closed.height).toBeGreaterThan(300);
    expect(chest!.open.width).toBe(chest!.closed.width);
    expect(chest!.open.height).toBe(chest!.closed.height);
  });

  it('bleibt beim Laden leichtgewichtig', () => {
    expect(chest!.closed.bytes + chest!.open.bytes).toBeLessThan(200 * 1024);
  });
});
