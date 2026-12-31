import counts from '../../game/data/spriteFrames.json';

/**
 * Die elf Animationszustände und ihre Frame-Zahlen.
 *
 * Die Zahlen liegen bewusst als JSON vor: `tools/build_frames.py` backt genau
 * diese Sätze, und der Renderer lädt genau diese Anzahl. Eine zweite Kopie in
 * Python oder TypeScript würde sonst beim nächsten Zustand auseinanderlaufen.
 */
export type SpriteState = keyof typeof counts;

export const SPRITE_FRAMES: Record<SpriteState, number> = counts;
