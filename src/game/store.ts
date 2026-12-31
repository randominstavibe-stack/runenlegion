import { useSyncExternalStore } from 'react';
import type { ClassId, EquipSlot, RunState, SaveData, Screen, Settings } from './types';
import { defaultSave, loadSave, persistSave } from './save';
import {
  absorbPreview,
  afterCombat,
  altarAction,
  applyAutoTeamProposal,
  applyOwnedImprint,
  buyShopOffer,
  canClaimReward,
  chooseEvent,
  claimReward,
  continueFromReward,
  createRun,
  createArenaDemoRun,
  devGrant,
  doAbsorb,
  enterNode,
  equip,
  finishNode,
  forgeAction,
  leaveShop,
  openChest,
  performSpin,
  planAutoTeam,
  moveFormationRow,
  resetFormation,
  restoreTeam,
  sell,
  setTeamSlot,
  setFormation,
  snapshotTeam,
  startFight,
  unequip,
  useRest,
  type AutoTeamProposal,
  type TeamSnapshot,
} from './systems/run';
import { CLASSES } from './data/classes';

/**
 * Zentraler Store. Er hält den kompletten Spielstand, die UI-Navigation und
 * speichert nach jeder Aktion automatisch.
 */

export type UiScreen = 'menu' | 'classSelect' | 'run';

export interface UiState {
  mode: UiScreen;
  toast: string | null;
  selectedUnitId: string | null;
  selectedDonorId: string | null;
  selectedReward: string | null;
  battleSpeed: 1 | 2 | 4;
  showDevPanel: boolean;
}

export interface Snapshot {
  save: SaveData;
  ui: UiState;
  version: number;
}

export class GameStore {
  private listeners = new Set<() => void>();
  private version = 0;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  save: SaveData;
  ui: UiState;
  private snapshot: Snapshot;
  private teamUndo: TeamSnapshot | null = null;

  constructor(save?: SaveData) {
    this.save = save ?? loadSave();
    this.ui = {
      mode: 'menu',
      toast: null,
      selectedUnitId: null,
      selectedDonorId: null,
      selectedReward: null,
      battleSpeed: this.save.settings.speed,
      showDevPanel: false,
    };
    this.snapshot = { save: this.save, ui: this.ui, version: 0 };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): Snapshot => this.snapshot;

  private emit(message?: string, remember = true) {
    if (remember) persistSave(this.save);
    if (message) {
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.ui = { ...this.ui, toast: message };
      this.toastTimer = setTimeout(() => {
        this.ui = { ...this.ui, toast: null };
        this.bump();
      }, 3600);
    }
    this.bump();
  }

  private bump() {
    this.version += 1;
    this.snapshot = { save: this.save, ui: this.ui, version: this.version };
    for (const l of this.listeners) l();
  }

  get run(): RunState | null {
    return this.save.run;
  }

  currentScreen(): Screen | 'menu' | 'classSelect' {
    if (this.ui.mode !== 'run') return this.ui.mode;
    return this.run?.screen ?? 'menu';
  }

  setMode(mode: UiScreen) {
    this.ui = { ...this.ui, mode };
    this.emit();
  }

  setScreen(screen: Screen) {
    if (!this.run) return;
    this.run.screen = screen;
    this.emit();
  }

  toast(message: string) {
    this.emit(message, false);
  }

  startRun(classId: ClassId) {
    this.teamUndo = null;
    this.save.run = createRun(classId);
    this.save.meta.runsStarted += 1;
    this.ui = { ...this.ui, mode: 'run' };
    this.run!.screen = 'map';
    this.ui.selectedUnitId = this.run!.roster[0]?.id ?? null;
    this.emit(`Run gestartet: ${CLASSES[classId].name}.`);
  }

  continueRun() {
    if (!this.run) return;
    this.ui = { ...this.ui, mode: 'run' };
    this.emit();
  }

  abandonRun() {
    this.teamUndo = null;
    this.save.run = null;
    this.ui = { ...this.ui, mode: 'menu' };
    this.emit('Run aufgegeben.');
  }

  private syncMeta() {
    const run = this.run;
    if (!run || !run.finished || run.metaRecorded) return;
    run.metaRecorded = true;
    this.save.meta.bestDepth = Math.max(this.save.meta.bestDepth, run.depth + 1);
    this.save.meta.bestRegion = Math.max(this.save.meta.bestRegion, run.regionId);
    if (run.finished === 'victory') this.save.meta.runsWon += 1;
  }

  private afterAction(message: string | undefined, ok: boolean) {
    this.syncMeta();
    this.emit(message, ok);
  }

  /* ---------------------------- Automat ---------------------------- */
  /**
   * Dreht den Automaten. Mit `silent` wird die Ergebnis-Meldung nicht sofort
   * als Toast gezeigt; die Slot-Ansicht blendet sie erst nach dem Walzenstopp
   * ein. Die Spiellogik bleibt in `performSpin`.
   */
  spin(silent = false) {
    if (!this.run) return null;
    this.teamUndo = null;
    const result = performSpin(this.run);
    if (silent) {
      if (this.toastTimer) {
        clearTimeout(this.toastTimer);
        this.toastTimer = null;
      }
      this.ui = { ...this.ui, toast: null };
      this.emit();
    } else {
      this.afterAction(result.message, result.ok);
    }
    return result;
  }

  /* ---------------------------- Karte ---------------------------- */
  enterNode(nodeId: string) {
    if (!this.run) return;
    const result = enterNode(this.run, nodeId);
    this.afterAction(result.ok ? undefined : result.message, result.ok);
  }

  fight() {
    if (!this.run) return;
    const result = startFight(this.run);
    if (!result) {
      this.toast('Deine Gruppe ist leer – stelle zuerst Einheiten auf.');
      return;
    }
    this.emit();
  }

  /** Verschiebt eine Einheit auf dem Kampffeld (Aufstellungsphase). */
  moveFormation(unitId: string, pos: { x: number; y: number }) {
    if (!this.run) return;
    this.teamUndo = null;
    this.run.formation = setFormation(this.run, unitId, pos);
    this.emit();
  }

  moveFormationRow(unitId: string, row: 'front' | 'back') {
    if (!this.run) return;
    this.teamUndo = null;
    moveFormationRow(this.run, unitId, row);
    this.emit(`Reihe geändert: ${row === 'front' ? 'vorne' : 'hinten'}.`);
  }

  resetFormation() {
    if (!this.run) return;
    this.teamUndo = null;
    resetFormation(this.run);
    this.emit();
  }

  /** Startet den eigenständigen Arena-Testkampf mit allen vier Grundklassen. */
  startArenaDemo() {
    this.teamUndo = null;
    this.save.run = createArenaDemoRun();
    this.ui = { ...this.ui, mode: 'run', selectedUnitId: null, selectedDonorId: null };
    this.emit('Testkampf gestartet: Krieger, Magier, Assassine, Bogenschütze.');
  }

  finishCombat() {
    if (!this.run) return;
    afterCombat(this.run);
    this.syncMeta();
    this.emit();
  }

  claimReward(offerId: string) {
    if (!this.run) return;
    this.teamUndo = null;
    const result = claimReward(this.run, offerId);
    if (result.ok) this.ui = { ...this.ui, selectedReward: offerId };
    this.afterAction(result.message, result.ok);
  }

  skipReward() {
    if (!this.run) return;
    continueFromReward(this.run);
    this.syncMeta();
    this.emit();
  }

  continueReward() {
    if (!this.run) return;
    continueFromReward(this.run);
    this.syncMeta();
    this.emit();
  }

  /* ---------------------------- Truhe ---------------------------- */
  openTreasure() {
    if (!this.run) return;
    openChest(this.run);
    this.emit();
  }

  claimTreasure(offerId: string) {
    if (!this.run) return;
    this.teamUndo = null;
    const result = claimReward(this.run, offerId);
    if (!result.ok) {
      this.toast(result.message);
      return;
    }
    continueFromReward(this.run);
    this.syncMeta();
    this.emit(`Truhe geöffnet: ${result.message}`);
  }

  /* ---------------------------- Händler ---------------------------- */
  buy(offerId: string) {
    if (!this.run) return;
    this.teamUndo = null;
    const result = buyShopOffer(this.run, offerId);
    this.afterAction(result.message, result.ok);
  }

  leaveShop() {
    if (!this.run) return;
    leaveShop(this.run);
    this.emit();
  }

  /* ---------------------------- Rast / Schmiede / Altar ---------------------------- */
  rest(mode: 'heal' | 'empower', unitId?: string) {
    if (!this.run) return;
    const result = useRest(this.run, mode, unitId);
    this.afterAction(result.message, result.ok);
  }

  forge(mode: 'upgrade' | 'imprint', unitId: string) {
    if (!this.run) return;
    const result = forgeAction(this.run, mode, unitId);
    this.afterAction(result.message, result.ok);
  }

  altar(mode: 'blood' | 'gold') {
    if (!this.run) return;
    const result = altarAction(this.run, mode);
    this.afterAction(result.message, result.ok);
  }

  finishNode() {
    if (!this.run) return;
    finishNode(this.run);
    this.emit();
  }

  /* ---------------------------- Ereignis ---------------------------- */
  eventChoice(index: number) {
    if (!this.run) return;
    this.teamUndo = null;
    const result = chooseEvent(this.run, index);
    this.afterAction(result.message, result.ok);
  }

  /* ---------------------------- Verwaltung ---------------------------- */
  setTeamSlot(index: number, unitId: string | null) {
    if (!this.run) return;
    const before = snapshotTeam(this.run);
    const result = setTeamSlot(this.run, index, unitId);
    if (result.ok && result.changed) {
      this.teamUndo = before;
      this.afterAction(result.message, true);
    } else if (!result.ok) {
      this.afterAction(result.message, false);
    } else {
      // Kein No-op-Toast, aber die Oberfläche soll den Dialog schließen können.
      this.bump();
    }
  }

  /** Vorschlag berechnen; die UI zeigt ihn vor dem Anwenden als Diff. */
  proposeAutoTeam(): AutoTeamProposal | null {
    if (!this.run) return null;
    return planAutoTeam(this.run);
  }

  applyAutoTeam(proposal: AutoTeamProposal) {
    if (!this.run || !proposal.ok) return;
    const before = snapshotTeam(this.run);
    applyAutoTeamProposal(this.run, proposal);
    this.teamUndo = before;
    this.afterAction(`${proposal.changes.length} Einheit${proposal.changes.length === 1 ? '' : 'en'} aufgestellt.`, true);
  }

  canUndoTeam(): boolean {
    return !!this.teamUndo && !!this.run;
  }

  undoTeamChange() {
    if (!this.run || !this.teamUndo) return;
    restoreTeam(this.run, this.teamUndo);
    this.teamUndo = null;
    this.emit('Aufstellung zurückgesetzt.');
  }


  equipItem(unitId: string, itemId: string) {
    if (!this.run) return;
    const result = equip(this.run, unitId, itemId);
    this.afterAction(result.message, result.ok);
  }

  unequipItem(unitId: string, slot: EquipSlot) {
    if (!this.run) return;
    const result = unequip(this.run, unitId, slot);
    this.afterAction(result.message, result.ok);
  }

  sellItem(itemId: string) {
    if (!this.run) return;
    const result = sell(this.run, itemId);
    this.afterAction(result.message, result.ok);
  }

  applyImprint(unitId: string, imprintId: string) {
    if (!this.run) return;
    const result = applyOwnedImprint(this.run, unitId, imprintId);
    this.afterAction(result.message, result.ok);
  }

  absorb(targetId: string, donorId: string) {
    if (!this.run) return;
    const preview = absorbPreview(this.run, targetId, donorId);
    if (!preview || !preview.valid) {
      this.toast(preview?.reason ?? 'Absorption nicht möglich.');
      return;
    }
    const result = doAbsorb(this.run, targetId, donorId);
    this.ui = { ...this.ui, selectedDonorId: null };
    // Absorption ist bewusst endgültig; ein alter Team-Undo darf sie nicht zurückholen.
    this.teamUndo = null;
    this.afterAction(result.message, result.ok);
  }

  /* ---------------------------- Einstellungen ---------------------------- */
  setSpeed(speed: 1 | 2 | 4) {
    this.save.settings.speed = speed;
    this.ui = { ...this.ui, battleSpeed: speed };
    this.emit();
  }

  setSettings(settings: Partial<Settings>) {
    this.save.settings = { ...this.save.settings, ...settings };
    this.emit();
  }

  setSelectedUnit(unitId: string | null) {
    this.ui = { ...this.ui, selectedUnitId: unitId };
    this.bump();
  }

  setSelectedDonor(unitId: string | null) {
    this.ui = { ...this.ui, selectedDonorId: unitId };
    this.bump();
  }

  toggleDevPanel(show: boolean) {
    this.ui = { ...this.ui, showDevPanel: show };
    this.bump();
  }

  dev(kind: 'gold' | 'units' | 'items' | 'relics' | 'cores' | 'spins') {
    if (!this.run) return;
    this.teamUndo = null;
    const message = devGrant(this.run, kind);
    this.emit(`Testmodus: ${message}`, false);
  }

  /** Für Tests/Reset */
  resetAll() {
    this.teamUndo = null;
    this.save = defaultSave();
    this.ui = { ...this.ui, mode: 'menu' };
    this.emit('Spielstand zurückgesetzt.');
  }

  canClaim(run: RunState, offerId: string) {
    const offer = run.rewardOffers.find((o) => o.id === offerId);
    return offer ? canClaimReward(run, offer) : { ok: false, reason: 'Unbekannt' };
  }

}

export const gameStore = new GameStore();

export function useGame(): Snapshot {
  return useSyncExternalStore(gameStore.subscribe, gameStore.getSnapshot, gameStore.getSnapshot);
}
