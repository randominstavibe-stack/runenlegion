import { classMatches } from '../data/classes';
import { ITEMS } from '../data/items';
import { IMPRINTS } from '../data/relics';
import { sellPrice } from './rewards';
import type { EquipSlot, UnitInstance } from '../types';

/** Inventar- und Ausrüstungsoperationen (alle mutieren den Run-Zustand). */

export function canEquip(unit: UnitInstance, itemId: string): { ok: boolean; reason?: string } {
  const item = ITEMS[itemId];
  if (!item) return { ok: false, reason: 'Gegenstand unbekannt.' };
  if (!classMatches(unit.classId, item.classReq)) {
    return { ok: false, reason: 'Diese Klasse kann den Gegenstand nicht tragen.' };
  }
  return { ok: true };
}

export function equipItem(run: { inventory: string[]; roster: UnitInstance[] }, unitId: string, itemId: string): { ok: boolean; message: string } {
  const unit = run.roster.find((u) => u.id === unitId);
  const item = ITEMS[itemId];
  if (!unit || !item) return { ok: false, message: 'Einheit oder Gegenstand nicht gefunden.' };
  const check = canEquip(unit, itemId);
  if (!check.ok) return { ok: false, message: check.reason ?? 'Nicht ausrüstbar.' };

  // Gegenstände dürfen direkt von einer anderen Einheit übernommen werden.
  let available = run.inventory.includes(itemId);
  for (const other of run.roster) {
    for (const slot of Object.keys(other.equipment) as EquipSlot[]) {
      if (other.equipment[slot] === itemId) {
        available = true;
        if (other.id !== unit.id) delete other.equipment[slot];
      }
    }
  }
  if (!available) return { ok: false, message: 'Der Gegenstand ist nicht im Inventar.' };
  const previous = unit.equipment[item.slot];
  if (previous) {
    delete unit.equipment[item.slot];
    run.inventory.push(previous);
  }
  unit.equipment[item.slot] = itemId;
  run.inventory = run.inventory.filter((id) => id !== itemId);
  return { ok: true, message: `${item.name} ausgerüstet.` };
}

export function unequipItem(run: { inventory: string[]; roster: UnitInstance[] }, unitId: string, slot: EquipSlot): { ok: boolean; message: string } {
  const unit = run.roster.find((u) => u.id === unitId);
  if (!unit) return { ok: false, message: 'Einheit nicht gefunden.' };
  const itemId = unit.equipment[slot];
  if (!itemId) return { ok: false, message: 'Dieser Platz ist leer.' };
  delete unit.equipment[slot];
  run.inventory.push(itemId);
  return { ok: true, message: 'Gegenstand abgelegt.' };
}

export function sellItem(run: { inventory: string[]; gold: number }, itemId: string): { ok: boolean; message: string } {
  if (!run.inventory.includes(itemId)) return { ok: false, message: 'Nicht im Inventar.' };
  const price = sellPrice(itemId);
  run.inventory = run.inventory.filter((id) => id !== itemId);
  run.gold += price;
  return { ok: true, message: `Für ${price} Gold verkauft.` };
}

export function removeUnitFromTeam(team: ({ unitId: string } | null)[], unitId: string) {
  return team.map((slot) => (slot && slot.unitId === unitId ? null : slot));
}

export function addImprint(unit: UnitInstance, imprintId: string): boolean {
  if (!IMPRINTS[imprintId]) return false;
  if (unit.imprints.includes(imprintId)) return false;
  if (unit.imprints.length >= 3) return false;
  unit.imprints.push(imprintId);
  return true;
}
