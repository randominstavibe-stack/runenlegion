/**
 * Minimal browser shim so the game's arena renderer can run under Node.
 *
 * Only the pieces the renderer touches are provided: `document.createElement`
 * for offscreen canvases, an `Image` that loads files from `public/`, and the
 * canvas 2D context. Nothing here is used by the shipped game.
 */
import { createCanvas, Image as CanvasImage } from '@napi-rs/canvas';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');

function assetPath(src: string): string {
  if (src.startsWith('file:')) return src;
  const clean = src.split('?')[0];
  if (clean.startsWith('/')) return join(ROOT, 'public', clean);
  return resolve(ROOT, clean);
}

class NodeImage extends CanvasImage {
  private listeners = new Map<string, Set<() => void>>();
  private currentSrc = '';

  constructor() {
    super();
    this.onload = () => {
      this.emit('load');
    };
  }

  private emit(type: string): void {
    for (const fn of this.listeners.get(type) ?? []) fn();
  }

  override get src(): string {
    return this.currentSrc;
  }

  override set src(value: string) {
    this.currentSrc = value;
    const path = assetPath(value);
    if (!existsSync(path)) {
      this.emit('error');
      return;
    }
    super.src = path;
  }

  addEventListener(type: string, fn: () => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }
}

Object.defineProperty(NodeImage.prototype, 'naturalWidth', {
  get() {
    return this.width;
  },
});
Object.defineProperty(NodeImage.prototype, 'naturalHeight', {
  get() {
    return this.height;
  },
});

const g = globalThis as unknown as {
  Image: typeof NodeImage;
  document: { createElement: (tag: string) => unknown };
  window: unknown;
};

g.Image = NodeImage;
g.document = {
  createElement(tag: string) {
    if (tag !== 'canvas') throw new Error(`Unsupported element: ${tag}`);
    return createCanvas(1, 1);
  },
};
g.window = globalThis;

export function makeCanvas(width: number, height: number) {
  return createCanvas(width, height);
}
