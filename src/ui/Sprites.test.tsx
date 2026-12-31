// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UnitSprite } from './Sprites';

// Die Pixel-Konvertierung braucht Canvas; hier interessiert nur, ob der
// Komponenten-Zustand beim Wechsel der Einheit korrekt mitgeht.
vi.mock('./arena/pixel', () => ({
  pixelPortraitUrl: vi.fn(async (url: string) =>
    url.includes('/warrior/') ? 'data:image/png;base64,AAA' : null,
  ),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function render(classId: 'warrior' | 'mage' | 'ranger'): Promise<void> {
  await act(async () => {
    root.render(<UnitSprite classId={classId} tier={2} size={96} />);
  });
  // Effekt-Promise der Pixel-Konvertierung abwarten.
  await act(async () => {});
}

const placeholder = () => container.querySelector('span.sheet-sprite');

describe('UnitSprite beim Wechsel der Einheit', () => {
  it('setzt Porträt und Fehlerzustand derselben Instanz zurück', async () => {
    await render('warrior');
    const warrior = container.querySelector('img');
    expect(warrior?.getAttribute('src')).toBe('data:image/png;base64,AAA');
    expect(warrior?.getAttribute('alt')).toBe('Ritter');

    // Fehlschlag für den Krieger: Platzhalter in Porträtgröße statt Bild.
    await act(async () => {
      warrior!.dispatchEvent(new Event('error'));
    });
    expect(container.querySelector('img')).toBeNull();
    expect(placeholder()?.getAttribute('aria-label')).toBe('Ritter');
    expect((placeholder() as HTMLElement).style.height).toBe('111px');

    // Dieselbe Instanz zeigt jetzt den Magier – ohne Krieger-Porträt und
    // ohne dessen Fehlerzustand.
    await render('mage');
    const mage = container.querySelector('img');
    expect(mage).not.toBeNull();
    expect(mage?.getAttribute('src')).toBe('/assets/characters/mage/tier_2/base.png');
    expect(mage?.getAttribute('alt')).toBe('Elementarmagier');
    expect(placeholder()).toBeNull();

    // Ein Fehler des Magiers darf den nächsten Wechsel nicht blockieren.
    await act(async () => {
      mage!.dispatchEvent(new Event('error'));
    });
    expect(placeholder()?.getAttribute('aria-label')).toBe('Elementarmagier');

    await render('ranger');
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/assets/characters/ranger/tier_2/base.png',
    );
    expect(placeholder()).toBeNull();
  });
});
