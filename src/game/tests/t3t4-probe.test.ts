import { describe, expect, it } from 'vitest';
import { CLASSES } from '../data/classes';
import { ABILITIES } from '../data/abilities';
import { ultimateFor } from '../data/ultimates';
import { damageAt } from '../systems/damage';
import { simulateCombat } from '../systems/combat';
import { createUnit } from '../systems/rewards';
import { createRng } from '../rng';
import type { ActiveStatus, VfxSpec } from '../types';

/**
 * Probe für den T3/T4-Neuaufbau des Kriegers: elf Clips, elf eigene
 * Lagen-Silhouetten, zwei eigene Bühnen und der zusätzliche Schaden gegen
 * markierte Ziele. Der Test hält die Absprachen des Probe-Passes fest, nicht
 * die Balance.
 */
describe('Krieger-Probe T3/T4', () => {
  const warrior = CLASSES.warrior;
  const evolution = (tier: number) => warrior.evolutions.find((evo) => evo.tier === tier)!;
  const t3 = evolution(3);
  const t4 = evolution(4);
  const ult3 = ultimateFor('warrior', 3);
  const ult4 = ultimateFor('warrior', 4);

  const clips = [
    { name: t3.basic.name, vfx: t3.basic.vfx, id: `basic_warrior_3` },
    { name: t4.basic.name, vfx: t4.basic.vfx, id: `basic_warrior_4` },
    ...[...t3.abilityIds, ...t4.abilityIds].map((id) => ({
      name: ABILITIES[id].name,
      vfx: ABILITIES[id].vfx,
      id,
    })),
    { name: ult3.name, vfx: ult3.vfx, id: ult3.id },
    { name: ult4.name, vfx: ult4.vfx, id: ult4.id },
  ];

  const signature = (vfx: VfxSpec) =>
    vfx.layers?.length ? vfx.layers.map((layer) => layer.form).join('+') : vfx.form;

  it('liefert elf Clips mit elf eigenen Namen und elf eigenen Lagen-Silhouetten', () => {
    expect(clips).toHaveLength(11);
    expect(new Set(clips.map((clip) => clip.name)).size).toBe(11);
    expect(new Set(clips.map((clip) => signature(clip.vfx!))).size).toBe(11);
  });

  it('gibt T3 und T4 je eine eigene Bühne mit eigener Grammatik', () => {
    expect(ult3.vfx?.stage).toMatchObject({
      id: 'warrior_runebreach',
      grammar: 'rise',
      anchor: 'field',
      duration: 1800,
    });
    expect(ult4.vfx?.stage).toMatchObject({
      id: 'warrior_skyblades',
      grammar: 'descend',
      anchor: 'field',
      duration: 1900,
    });
    expect(ult3.vfx?.stage?.id).not.toBe(ult4.vfx?.stage?.id);
    expect(ult3.vfx?.stage?.grammar).not.toBe(ult4.vfx?.stage?.grammar);
    for (const ult of [ult3, ult4]) {
      expect(ult.vfx?.stage?.prop.length).toBeGreaterThan(0);
      expect(ult.vfx?.stage?.residue.length).toBeGreaterThan(0);
      expect(ult.vfx?.stage?.beats.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('rechnet bonusVs als eigenen Multiplikator auf markierte Ziele', () => {
    const judgment = ABILITIES['w4_judgment'];
    const hit = judgment.effects.find(
      (effect) => effect.kind === 'damage' && effect.target === 'enemyBackline',
    );
    expect(hit?.kind).toBe('damage');
    if (hit?.kind !== 'damage') return;
    expect(hit.bonusVs).toEqual({ status: 'mark', bonus: 0.5 });

    const base = { attackerRow: 'front' as const, defenderRow: 'front' as const };
    const plain = damageAt(120, 40, 1, base, 0);
    const marked = damageAt(120, 40, 1, { ...base, bonusVs: 0.5 }, 0);
    expect(marked / plain).toBeCloseTo(1.5, 1);
  });

  it('reicht bonusVs im echten Kampf bis in den Schadenswurf durch', () => {
    const judgment = ABILITIES['w4_judgment'];
    const hit = judgment.effects.find(
      (effect) => effect.kind === 'damage' && effect.target === 'enemyBackline',
    );
    expect(hit?.kind).toBe('damage');
    if (hit?.kind !== 'damage') return;

    const originalBonus = hit.bonusVs;
    const originalCooldown = judgment.cooldown;
    const mark: ActiveStatus = { id: 'mark', remaining: 30, stacks: 1, power: 0 };

    const run = (marked: boolean) => {
      const unit = createUnit('warrior', 4, 12, createRng(9));
      const result = simulateCombat({
        players: [{ unit, row: 'front', slot: 0, abilityIds: ['w4_judgment', 'ult_warrior_4'] }],
        relicIds: [],
        team: [unit],
        enemies: ['goblin_king'],
        advLevel: 5,
        elite: false,
        boss: true,
        seed: 11,
        intro: 'Bonus-Test',
        enemyStatuses: marked ? [[{ ...mark }]] : [[]],
      });
      const firstHit = result.events.find(
        (event) => event.type === 'damage' && event.abilityId === 'w4_judgment',
      );
      return firstHit?.type === 'damage' ? firstHit.amount ?? 0 : 0;
    };

    try {
      judgment.cooldown = 0.1;
      const withBonus = run(true);
      hit.bonusVs = undefined;
      const withoutBonus = run(true);
      hit.bonusVs = originalBonus;
      const unmarkedWithBonus = run(false);
      hit.bonusVs = undefined;
      const unmarkedWithoutBonus = run(false);
      expect(withBonus).toBeGreaterThan(0);
      expect(withBonus).toBeGreaterThan(withoutBonus * 1.3);
      expect(unmarkedWithBonus).toBe(unmarkedWithoutBonus);
    } finally {
      hit.bonusVs = originalBonus;
      judgment.cooldown = originalCooldown;
    }
  });
});
