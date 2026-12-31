/**
 * Gemeinsame Beschriftungsregeln für das Animationssheet (build-sheet.ts) und
 * für tools/mage-t3-sheet.ts, damit Zielnamen und Tags der Magier-T3-Clips
 * nicht von den übrigen Clips auseinanderlaufen.
 */
import { STATUSES } from '../../src/game/data/statuses';
import type { AbilityDef } from '../../src/game/types';

export const TARGET_LABEL: Record<string, string> = {
  enemyMelee: 'Vorderster Gegner',
  enemyLowest: 'Schwächster Gegner',
  enemyHighestAtk: 'Stärkster Gegner',
  enemyBackline: 'Hinterlinie',
  allEnemies: 'Alle Gegner',
  randomEnemies2: '2 zufällige Gegner',
  randomEnemies3: '3 zufällige Gegner',
  self: 'Selbst',
  allyLowest: 'Verwundeter Verbündeter',
  allAllies: 'Gesamte Gruppe',
};

export function tagsFor(ability: Pick<AbilityDef, 'effects' | 'summon' | 'summons'>): string[] {
  const tags: string[] = [];
  const add = (tag: string) => {
    if (!tags.includes(tag)) tags.push(tag);
  };
  for (const effect of ability.effects) {
    if (effect.kind === 'damage') add(effect.hits && effect.hits > 1 ? `Schaden ×${effect.hits}` : 'Schaden');
    if (effect.kind === 'heal') add('Heilung');
    if (effect.kind === 'shield') add('Schild');
    if (effect.kind === 'cleanse') add('Reinigung');
    if (effect.kind === 'buff') add(effect.buff === 'atk' ? 'Angriff +' : effect.buff === 'def' ? 'Verteidigung +' : 'Tempo +');
    if (effect.kind === 'status') {
      const name = effect.status ? STATUSES[effect.status]?.name : undefined;
      if (name) add(name);
    }
  }
  if (ability.summon || ability.summons?.length) add('Beschwörung');
  return tags;
}

export function targetLabelFor(ability: Pick<AbilityDef, 'effects'>): string {
  const labels = [...new Set(ability.effects.map((e) => TARGET_LABEL[e.target]).filter(Boolean))];
  return labels.length ? labels.join(' · ') : 'Beschwörung';
}
