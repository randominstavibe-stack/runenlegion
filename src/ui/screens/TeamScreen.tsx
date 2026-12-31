import { useEffect, useMemo, useRef, useState } from 'react';
import { CLASSES } from '../../game/data/classes';
import { markRoleFor, markRoleLabel } from '../../game/data/markRoles';
import { RELICS } from '../../game/data/relics';
import { gameStore, useGame } from '../../game/store';
import {
  absorbPreview,
  canAutoTeam,
  formationOf,
  maxHpOf,
  previewSlotChange,
  teamUnits,
  ultimateStartSeconds,
  type AutoTeamProposal,
  type SlotChangePreview,
} from '../../game/systems/run';
import { rowFromX } from '../../game/systems/arena';
import { computeSynergies, computeUnit } from '../../game/systems/stats';
import type { UnitInstance } from '../../game/types';
import { FormationEditor } from '../FormationEditor';
import { AbsorbPreviewPanel } from '../AbsorbPreview';
import { Icon } from '../icons';
import { UnitSprite } from '../Sprites';
import { UnitPicker } from '../UnitPicker';
import { HpBar, Modal, Panel } from '../components';
import { Tooltip } from '../Tooltip';
import { UnitTip } from '../Tooltips';

interface AbsorbDraft {
  targetId: string;
  donorId: string;
}

interface DragState {
  donorId: string;
  targetIndex: number | null;
  moved: boolean;
}

const TAG_LABEL: Record<string, string> = {
  krieger: 'Krieger',
  magier: 'Magier',
  schatten: 'Schatten',
  jaeger: 'Jäger',
  paladin: 'Paladin',
  heiler: 'Heiler',
};

const seconds = (value: number) => value.toFixed(1).replace('.', ',');

const PLAN_LABEL: Record<string, string> = {
  assign: 'Einsetzen',
  move: 'Verschieben',
  swap: 'Tausch',
  replace: 'Ersetzen',
  remove: 'Entfernen',
  noop: 'Keine Änderung',
};

function SlotChangePreviewCard({ preview }: { preview: SlotChangePreview }) {
  return (
    <div className="slot-preview-live" aria-live="polite">
      <div className="row-between">
        <b className="small">
          {PLAN_LABEL[preview.plan.mode] ?? 'Änderung'}:{' '}
          {CLASSES[preview.unit.classId].evolutions[preview.unit.tier - 1].name}
        </b>
        <span className="tiny dim">Vorschau · noch nicht angewendet</span>
      </div>
      <div className="preview-grid">
        <div>
          <span className="muted">Reihe</span>
          <b>
            {preview.rowBefore ? (preview.rowBefore === 'front' ? 'Vorne' : 'Hinten') : 'Reserve'}
            {' → '}
            {preview.rowAfter ? (preview.rowAfter === 'front' ? 'Vorne' : 'Hinten') : 'Reserve'}
          </b>
        </div>
        <div>
          <span className="muted">Gesamtleben</span>
          <b>{preview.hpBefore} → {preview.hpAfter}</b>
        </div>
        <div>
          <span className="muted">Vorderreihe</span>
          <b>{preview.frontBefore} → {preview.frontAfter}</b>
        </div>
        <div>
          <span className="muted">Besetzer</span>
          <b>
            {preview.occupant
              ? preview.plan.mode === 'swap'
                ? `${CLASSES[preview.occupant.classId].name} tauscht mit`
                : `${CLASSES[preview.occupant.classId].name} → Reserve`
              : 'Platz frei'}
          </b>
        </div>
      </div>
      {preview.synergyChanges.length ? (
        <div className="preview-synergies">
          {preview.synergyChanges.map((change) => (
            <div key={change.id} className="small">
              <span className="gold">{change.icon} {change.name}</span>{' '}
              {change.countBefore} → {change.countAfter}
              {change.tierAfter && change.tierAfter !== change.tierBefore
                ? ` · Stufe ${change.tierAfter}: ${change.descAfter}`
                : change.descAfter
                  ? ` · ${change.descAfter}`
                  : ''}
            </div>
          ))}
        </div>
      ) : (
        <div className="tiny dim">Keine Synergie-Änderung.</div>
      )}
      {preview.warnings.length ? (
        <div className="preview-warnings">
          {preview.warnings.map((warning) => <div key={warning} className="small bad">⚠ {warning}</div>)}
        </div>
      ) : null}
    </div>
  );
}

function proposalSummary(run: NonNullable<ReturnType<typeof useGame>['save']['run']>, proposal: AutoTeamProposal) {
  const beforeUnits = teamUnits(run);
  const afterUnits = proposal.team
    .slice(0, run.teamSize)
    .filter((slot): slot is NonNullable<typeof slot> => !!slot)
    .map((slot) => run.roster.find((u) => u.id === slot.unitId))
    .filter((u): u is UnitInstance => !!u);
  const active = (units: UnitInstance[]) => computeSynergies(units).filter((s) => s.tier).length;
  const hp = (units: UnitInstance[]) =>
    units.reduce((sum, unit) => sum + computeUnit(unit, { relicIds: run.relicIds, team: units }).maxHp, 0);
  return {
    activeBefore: active(beforeUnits),
    activeAfter: active(afterUnits),
    hpBefore: hp(beforeUnits),
    hpAfter: hp(afterUnits),
  };
}

export function TeamScreen() {
  const { save, version } = useGame();
  const run = save.run;
  const autoStatus = useMemo(
    () => (save.run ? canAutoTeam(save.run) : { ok: false, reason: 'Kein Run.' }),
    [save.run, version],
  );
  const [slotPicker, setSlotPicker] = useState<number | null>(null);
  const [unitPicker, setUnitPicker] = useState<UnitInstance | null>(null);
  const [placementSlot, setPlacementSlot] = useState(0);
  const [previewCandidate, setPreviewCandidate] = useState<UnitInstance | null>(null);
  const [formationOpen, setFormationOpen] = useState(false);
  const [absorbDraft, setAbsorbDraft] = useState<AbsorbDraft | null>(null);
  const [autoProposal, setAutoProposal] = useState<AutoTeamProposal | null>(null);
  const [reserveExpanded, setReserveExpanded] = useState(false);
  const [showInactiveSynergies, setShowInactiveSynergies] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<{ donorId: string; pointerId: number; startX: number; startY: number; startedAt: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const focusTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
  }, []);

  if (!run) return null;

  const team = teamUnits(run);
  const formation = formationOf(run);
  const inTeam = new Set(run.team.slice(0, run.teamSize).filter(Boolean).map((s) => s!.unitId));
  const reserve = run.roster.filter((u) => !inTeam.has(u.id));
  const reserveSorted = [...reserve].reverse();
  const visibleReserve = reserveExpanded ? reserveSorted : reserveSorted.slice(0, 8);
  const newestId = reserve[reserve.length - 1]?.id ?? null;
  const synergies = computeSynergies(team);
  const activeSynergies = synergies.filter((s) => s.tier);
  const nearSynergies = synergies.filter((s) => {
    if (s.tier) return false;
    return s.count > 0;
  });
  const visibleSynergies = showInactiveSynergies
    ? synergies
    : synergies.filter((s) => !!s.tier || s.count > 0);
  const hiddenSynergies = synergies.length - visibleSynergies.length;
  const sizeRelic = run.relicIds
    .map((id) => RELICS[id])
    .find((relic) => relic?.effects.some((effect) => effect.kind === 'teamSize'));
  const occupant = slotPicker !== null ? run.team[slotPicker] : null;
  const occupantUnit = occupant ? run.roster.find((u) => u.id === occupant.unitId) ?? null : null;
  const activeCandidates = slotPicker !== null
    ? team.filter((u) => u.id !== occupantUnit?.id)
    : [];
  const preview =
    slotPicker !== null && previewCandidate
      ? previewSlotChange(run, slotPicker, previewCandidate.id)
      : null;
  const placementPreview = unitPicker
    ? previewSlotChange(run, placementSlot, unitPicker.id)
    : null;
  const dragDonor = drag ? run.roster.find((u) => u.id === drag.donorId) ?? null : null;
  const absorbTarget = absorbDraft ? run.roster.find((u) => u.id === absorbDraft.targetId) ?? null : null;
  const absorbDonor = absorbDraft ? run.roster.find((u) => u.id === absorbDraft.donorId) ?? null : null;
  const absorb = absorbTarget && absorbDonor ? absorbPreview(run, absorbTarget.id, absorbDonor.id) : null;
  const front = team.filter((u) => rowFromX(formation[u.id]?.x ?? 200) === 'front');
  const backClassInFront = team.filter(
    (u) => CLASSES[u.classId].row === 'back' && rowFromX(formation[u.id]?.x ?? 200) === 'front',
  );

  const rows: { label: string; indices: number[]; desc: string }[] = [
    { label: 'Plätze 1–3', indices: [0, 1, 2], desc: 'Gruppenreihenfolge · Kampfreihe steht auf jeder Karte' },
    { label: 'Plätze 4–6', indices: [3, 4, 5], desc: 'Anker bleiben bei der Einheit, nicht am Slot' },
  ];

  const openSlot = (index: number) => {
    setSlotPicker(index);
    setPreviewCandidate(null);
  };

  const focusUnitSlot = (unitId: string) => {
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    focusTimerRef.current = window.setTimeout(() => {
      // Ein inzwischen geöffneter Dialog darf den Fokus nicht wieder verlieren.
      if (document.querySelector('[role="dialog"]')) return;
      document
        .querySelector<HTMLElement>(`[data-slot-unit="${unitId}"], [data-reserve-unit="${unitId}"]`)
        ?.focus();
    }, 60);
  };

  const openUnitPlacement = (unit: UnitInstance) => {
    const free = run.team.findIndex((slot, index) => index < run.teamSize && !slot);
    setPlacementSlot(free >= 0 ? free : 0);
    setUnitPicker(unit);
  };

  const commitSlot = (unitId: string) => {
    if (slotPicker === null) return;
    gameStore.setTeamSlot(slotPicker, unitId);
    setSlotPicker(null);
    setPreviewCandidate(null);
  };

  const slotBadge = (unit: UnitInstance) => {
    if (slotPicker === null) return null;
    const candidate = previewSlotChange(run, slotPicker, unit.id);
    if (!candidate) return null;
    return `${candidate.rowAfter === 'front' ? 'Vorne' : 'Hinten'}${
      candidate.synergyChanges.length ? ` · ${candidate.synergyChanges.length} Syn.` : ''
    }`;
  };

  const openAutoProposal = () => {
    const proposal = gameStore.proposeAutoTeam();
    if (!proposal?.ok) {
      gameStore.toast(proposal?.reason ?? 'Kein Vorschlag möglich.');
      return;
    }
    setAutoProposal(proposal);
  };

  const suppressNextClick = () => {
    suppressClickRef.current = true;
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 450);
  };

  const targetIndexAt = (clientX: number, clientY: number): number | null => {
    if (typeof document === 'undefined') return null;
    const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    const slotElement = hit?.closest<HTMLElement>('[data-slot-index]');
    if (!slotElement) return null;
    const index = Number(slotElement.dataset.slotIndex);
    return Number.isInteger(index) && index >= 0 && index < run.teamSize ? index : null;
  };

  const beginDrag = (e: React.PointerEvent<HTMLButtonElement>, donorId: string) => {
    if (e.button !== 0) return;
    suppressClickRef.current = false;
    dragRef.current = {
      donorId,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startedAt: performance.now(),
      moved: false,
    };
    setDrag({ donorId, targetIndex: null, moved: false });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer-Capture ist optional; der Klickpfad funktioniert weiterhin.
    }
  };

  const moveDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const current = dragRef.current;
    if (!current || current.pointerId !== e.pointerId) return;
    const moved =
      current.moved || Math.hypot(e.clientX - current.startX, e.clientY - current.startY) > 7;
    if (!moved) return;
    current.moved = true;
    setDrag({ donorId: current.donorId, targetIndex: targetIndexAt(e.clientX, e.clientY), moved: true });
  };

  const endDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const current = dragRef.current;
    if (!current || current.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // optional
    }
    const targetIndex = targetIndexAt(e.clientX, e.clientY);
    const wasMoved = current.moved;
    const wasLongPress = !wasMoved && performance.now() - current.startedAt > 450;
    setDrag(null);
    if (wasLongPress) suppressNextClick();
    if (!wasMoved) return;
    suppressNextClick();
    if (targetIndex === null) return;
    const targetSlot = run.team[targetIndex];
    if (targetSlot && targetSlot.unitId === current.donorId) return;
    if (targetSlot) {
      setAbsorbDraft({ targetId: targetSlot.unitId, donorId: current.donorId });
      return;
    }
    // Auf einen freien Platz ziehen setzt die Einheit ein (aktive Einheit zieht um).
    const placedId = current.donorId;
    gameStore.setTeamSlot(targetIndex, placedId);
    focusUnitSlot(placedId);
  };

  const dropPreview =
    drag?.moved && drag.targetIndex !== null && dragDonor
      ? (() => {
          const target = run.team[drag.targetIndex!];
          if (!target || target.unitId === dragDonor.id) return null;
          return absorbPreview(run, target.unitId, dragDonor.id);
        })()
      : null;

  const memberChips = (synergyId: string) => {
    const def = synergies.find((s) => s.def.id === synergyId)?.def;
    if (!def) return [];
    return team.filter((u) => CLASSES[u.classId].tags.some((tag) => def.tags.includes(tag)));
  };

  const checks: { key: string; text: string; action: string; run: () => void }[] = [];
  if (team.length < run.teamSize && reserve.length > 0) {
    checks.push({
      key: 'open',
      text: `${run.teamSize - team.length} ${run.teamSize - team.length === 1 ? 'Platz' : 'Plätze'} frei · ${reserve.length} in Reserve`,
      action: 'Vorschlag ansehen',
      run: openAutoProposal,
    });
  }
  if (team.length > 0 && front.length === 0) {
    const frontCandidate = team.find((u) => CLASSES[u.classId].row === 'front');
    checks.push({
      key: 'nofront',
      text: 'Keine Einheit in der vorderen Reihe',
      action: frontCandidate ? 'Nach vorne' : 'Formation öffnen',
      run: () => {
        if (frontCandidate) gameStore.moveFormationRow(frontCandidate.id, 'front');
        else setFormationOpen(true);
      },
    });
  }
  for (const unit of backClassInFront.slice(0, Math.max(0, 3 - checks.length))) {
    checks.push({
      key: `back-${unit.id}`,
      text: `${CLASSES[unit.classId].evolutions[unit.tier - 1].name} steht vorne`,
      action: 'Nach hinten',
      run: () => gameStore.moveFormationRow(unit.id, 'back'),
    });
  }

  return (
    <div className="screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">Gruppenaufstellung</div>
          <h1 className="screen-title">Die Legion formieren</h1>
          <p className="screen-sub">
            {run.teamSize} aktive Plätze{sizeRelic ? ` (${sizeRelic.name})` : ''}. Die Position im
            Kampf kommt ausschließlich aus der Formation – die Karten zeigen sie live. Klicke auf
            einen Platz, um ihn zu besetzen oder zu tauschen, oder ziehe Figuren direkt.
          </p>
        </div>
        <div className="row">
          {gameStore.canUndoTeam() ? (
            <button className="btn btn-ghost" onClick={() => gameStore.undoTeamChange()}>
              <Icon name="spark" /> Rückgängig
            </button>
          ) : null}
          <button
            className="btn btn-ghost"
            disabled={!autoStatus.ok}
            title={autoStatus.reason}
            onClick={openAutoProposal}
          >
            <Icon name="spark" /> Aufstellung vorschlagen
          </button>
          <button className="btn btn-ghost" onClick={() => gameStore.setScreen('map')}>
            Zur Karte
          </button>
        </div>
      </div>

      <div className="roster-layout">
        <div className="col">
          <Panel
            title="Schlachtordnung"
            actions={
              <div className="row" style={{ gap: 8 }}>
                <span className="tiny dim">{team.length} / {run.teamSize} aktiv</span>
                <button className="btn btn-sm btn-gold phase-primary" onClick={() => setFormationOpen(true)}>
                  Formation bearbeiten
                </button>
              </div>
            }
          >
            <div className="team-board">
              {drag?.moved ? (
                <div className="team-drag-hint" role="status">
                  <b>{dragDonor ? CLASSES[dragDonor.classId].evolutions[dragDonor.tier - 1].name : 'Einheit'}</b>
                  {' '}auf eine andere Figur ziehen, um sie zu absorbieren · auf einen freien Platz ziehen, um sie einzusetzen
                </div>
              ) : null}
              {rows.map((row) => (
                <div key={row.label}>
                  <div className="row-between" style={{ marginBottom: 5 }}>
                    <span className="tag">{row.label}</span>
                    <span className="tiny dim">{row.desc}</span>
                  </div>
                  <div className="team-row">
                    {row.indices.map((index) => {
                      const locked = index >= run.teamSize;
                      const slot = run.team[index];
                      const unit = slot ? run.roster.find((u) => u.id === slot.unitId) : null;
                      const markRole = unit ? markRoleFor(unit.classId, unit.tier) : null;
                      const unitFormation = unit ? formation[unit.id] : null;
                      const isFront = unitFormation ? rowFromX(unitFormation.x) === 'front' : false;
                      const isDropTarget = drag?.moved && drag.targetIndex === index;
                      const dropForThisSlot = isDropTarget ? dropPreview : null;
                      return (
                        <button
                          key={index}
                          type="button"
                          className={`team-slot ${unit ? 'filled' : ''} ${locked ? 'locked' : ''} ${isDropTarget ? 'drop-target' : ''} ${unit && drag?.donorId === unit.id ? 'drag-source' : ''}`}
                          data-slot-index={index}
                          data-slot-unit={unit?.id}
                          onClick={() => {
                            if (suppressClickRef.current) {
                              suppressClickRef.current = false;
                              return;
                            }
                            if (locked) return;
                            openSlot(index);
                          }}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            suppressClickRef.current = false;
                            if (!unit || locked) return;
                            beginDrag(e, unit.id);
                          }}
                          onPointerMove={moveDrag}
                          onPointerUp={endDrag}
                          onPointerCancel={() => {
                            dragRef.current = null;
                            setDrag(null);
                          }}
                          disabled={locked}
                          aria-label={
                            locked
                              ? `Gesperrter Platz ${index + 1}`
                              : `Platz ${index + 1}${unit ? `, ${CLASSES[unit.classId].evolutions[unit.tier - 1].name}, ${isFront ? 'vorne' : 'hinten'}` : ', frei'}`
                          }
                        >
                          {locked ? (
                            <>
                              <span className="slot-hint">Gesperrt</span>
                              <span className="tiny dim">Durch ein Teamgrößen-Relikt freigeschaltet</span>
                            </>
                          ) : unit ? (
                            <>
                              <div className="row team-slot-head">
                                <UnitSprite classId={unit.classId} tier={unit.tier} size={58} animate={false} />
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div className="side-unit-name">{CLASSES[unit.classId].evolutions[unit.tier - 1].name}</div>
                                  <div className="tiny dim">Lv. {unit.level} · Stufe {unit.tier}</div>
                                  <div className="tiny team-slot-role" style={{ color: CLASSES[unit.classId].palette.glow }}>
                                    {CLASSES[unit.classId].role}
                                  </div>
                                  {markRole ? (
                                    <div className="tiny" style={{ color: '#c8a8ff' }} title="Marken-Rolle dieses Kits">
                                      Marken: {markRoleLabel(markRole)}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                              <div className="row" style={{ gap: 4, marginTop: 6 }}>
                                <span className={`tag ${isFront ? 'gold' : ''}`}>
                                  <span className="wide-only">Im Kampf: </span>{isFront ? 'Vorne' : 'Hinten'}
                                </span>
                                <span className="tag" title="Ultimative Fähigkeit startet nach dieser Zeit">
                                  <span className="wide-only">Ulti </span>~{seconds(ultimateStartSeconds(run, unit))} s
                                </span>
                              </div>
                              <div style={{ marginTop: 6 }}>
                                <HpBar value={Math.min(unit.hp, maxHpOf(run, unit))} max={maxHpOf(run, unit)} thin />
                              </div>
                              <div className="row-between tiny dim" style={{ marginTop: 4 }}>
                                <span>{unit.imprints.length} Imprints</span>
                                <span>Platz {index + 1}</span>
                              </div>
                            </>
                          ) : (
                            <>
                              <span className="slot-hint">Leerer Platz</span>
                              <span className="tiny dim">Klicken zum Besetzen · Figur zum Einsetzen hierher ziehen</span>
                            </>
                          )}
                          {dropForThisSlot ? (
                            <span className={`absorb-drop-badge ${dropForThisSlot.valid ? '' : 'bad'}`} aria-live="polite">
                              {dropForThisSlot.valid
                                ? `Absorbieren: +${dropForThisSlot.gain} AP · Lv. ${dropForThisSlot.levelAfter}`
                                : dropForThisSlot.reason ?? 'Nicht möglich'}
                            </span>
                          ) : null}
                          {isDropTarget && !dropForThisSlot ? (
                            <span className="absorb-drop-badge">Hier einsetzen</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            title={`Reserve (${reserve.length})`}
            actions={
              reserve.length === 0 ? null : reserve.length > 8 ? (
                <button className="btn btn-sm btn-ghost" onClick={() => setReserveExpanded((v) => !v)}>
                  {reserveExpanded ? 'Weniger anzeigen' : `Alle anzeigen (${reserve.length})`}
                </button>
              ) : (
                <span className="tiny dim">Klicken für Platzwahl · Ziehen: auf Figur absorbieren, auf freien Platz einsetzen</span>
              )
            }
          >
            {reserve.length === 0 ? (
              <div className="small muted reserve-empty">
                Keine Einheiten in der Reserve. Neue Einheiten erscheinen hier.
              </div>
            ) : (
              <div className="reserve-strip">
                {visibleReserve.map((u) => (
                  <Tooltip key={u.id} content={<UnitTip run={run} unitId={u.id} />}>
                    <button
                      type="button"
                      className={`reserve-unit ${newestId === u.id ? 'newest' : ''} ${drag?.donorId === u.id ? 'drag-source' : ''}`}
                      data-reserve-unit={u.id}
                      onClick={() => {
                        if (suppressClickRef.current) {
                          suppressClickRef.current = false;
                          return;
                        }
                        openUnitPlacement(u);
                      }}
                      onPointerDown={(e) => beginDrag(e, u.id)}
                      onPointerMove={moveDrag}
                      onPointerUp={endDrag}
                      onPointerCancel={() => {
                        dragRef.current = null;
                        setDrag(null);
                      }}
                    >
                      <div className="row" style={{ gap: 6 }}>
                        <UnitSprite classId={u.classId} tier={u.tier} size={38} animate={false} />
                        <div style={{ minWidth: 0 }}>
                          <div className="side-unit-name">{CLASSES[u.classId].evolutions[u.tier - 1].name}</div>
                          <div className="tiny dim">Lv. {u.level}</div>
                        </div>
                      </div>
                      {newestId === u.id ? <span className="tag arcane reserve-new">Neu</span> : null}
                    </button>
                  </Tooltip>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Formationscheck">
            {checks.length === 0 ? (
              <div className="small check-ok">
                <span className="good">✓</span> Die Aufstellung ist stimmig: Reihe, Rollen und Plätze passen.
              </div>
            ) : (
              <div className="team-checks">
                {checks.slice(0, 3).map((check) => (
                  <div key={check.key} className="team-check">
                    <span>{check.text}</span>
                    <button className="btn btn-sm btn-ghost" onClick={check.run}>
                      {check.action}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>

        <div className="col">
          <Panel
            title="Synergien"
            actions={
              <span className="tiny dim">
                {activeSynergies.length} aktiv{nearSynergies.length ? ` · ${nearSynergies.length} knapp davor` : ''}
              </span>
            }
          >
            <div className="synergy-list">
              {visibleSynergies
                .slice()
                .sort((a, b) => Number(!!b.tier) - Number(!!a.tier) || b.count - a.count)
                .map((s) => {
                  const next = s.def.tiers.find((tier) => tier.count > s.count);
                  const members = memberChips(s.def.id);
                  return (
                    <div key={s.def.id} className={`synergy-line ${s.tier ? 'active' : 'inactive'}`}>
                      <span className="synergy-icon">{s.def.icon}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="row-between">
                          <b style={{ fontSize: 12 }}>{s.def.name}</b>
                          <span className="tiny dim">{s.count} {s.count === 1 ? 'Einheit' : 'Einheiten'}</span>
                        </div>
                        <div className="tiny dim">{s.tier ? s.tier.desc : s.def.desc}</div>
                        <div className="row" style={{ gap: 4, marginTop: 4 }}>
                          {s.def.tiers.map((tier) => (
                            <span key={tier.count} className={`tag ${s.count >= tier.count ? 'gold' : ''}`}>
                              {tier.count}
                            </span>
                          ))}
                        </div>
                        {next ? (
                          <div className="synergy-next">
                            Noch {next.count - s.count} Einheit{next.count - s.count === 1 ? '' : 'en'} mit{' '}
                            {s.def.tags.map((tag) => TAG_LABEL[tag] ?? tag).join(' / ')} bis {next.count}: {next.desc}
                          </div>
                        ) : s.tier ? (
                          <div className="tiny good" style={{ marginTop: 4 }}>Höchste Stufe erreicht</div>
                        ) : null}
                        {members.length ? (
                          <div className="synergy-members">
                            {members.map((u) => (
                              <span key={u.id} className="synergy-member" title={CLASSES[u.classId].evolutions[u.tier - 1].name}>
                                <UnitSprite classId={u.classId} tier={u.tier} size={18} animate={false} />
                                {CLASSES[u.classId].evolutions[u.tier - 1].name}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              {hiddenSynergies > 0 ? (
                <button className="btn btn-sm btn-ghost btn-block" onClick={() => setShowInactiveSynergies(true)}>
                  Alle {synergies.length} Synergien anzeigen (+{hiddenSynergies} inaktiv)
                </button>
              ) : showInactiveSynergies ? (
                <button className="btn btn-sm btn-ghost btn-block" onClick={() => setShowInactiveSynergies(false)}>
                  Inaktive ausblenden
                </button>
              ) : null}
            </div>
          </Panel>

          <Panel title="Gruppenwerte">
            <div className="stat-line"><span>Einheiten</span><b>{team.length} / {run.teamSize}</b></div>
            <div className="stat-line"><span>Gesamtleben</span><b>{team.reduce((sum, u) => sum + maxHpOf(run, u), 0)}</b></div>
            <div className="stat-line"><span>Vorderreihe</span><b>{front.length}</b></div>
            <div className="stat-line"><span>Hinterreihe</span><b>{team.length - front.length}</b></div>
            <div className="stat-line"><span>Durchschnittslevel</span><b>{team.length ? (team.reduce((sum, u) => sum + u.level, 0) / team.length).toFixed(1) : '–'}</b></div>
            <div className="stat-line"><span>Aktive Synergien</span><b>{activeSynergies.length}</b></div>
            <div className="tiny dim" style={{ marginTop: 8 }}>
              Reihe und Rollen werden aus der gespeicherten Formation gelesen, nicht aus dem Slot-Index.
            </div>
          </Panel>
        </div>
      </div>

      <Modal
        open={slotPicker !== null}
        title="Platz besetzen"
        wide
        onClose={() => {
          setSlotPicker(null);
          setPreviewCandidate(null);
        }}
      >
        {slotPicker !== null ? (
          <div className="slot-modal">
            <div className="slot-occupant-head">
              <div>
                <div className="tiny dim">Platz {slotPicker + 1} · {slotPicker < 3 ? 'Gruppenreihe 1' : 'Gruppenreihe 2'}</div>
                {occupantUnit ? (
                  <div className="row" style={{ marginTop: 4 }}>
                    <UnitSprite classId={occupantUnit.classId} tier={occupantUnit.tier} size={42} animate={false} />
                    <div>
                      <b>{CLASSES[occupantUnit.classId].evolutions[occupantUnit.tier - 1].name}</b>
                      <div className="tiny dim">
                        Lv. {occupantUnit.level} · Im Kampf: {rowFromX(formation[occupantUnit.id]?.x ?? 200) === 'front' ? 'Vorne' : 'Hinten'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="small muted" style={{ marginTop: 4 }}>Dieser Platz ist frei.</div>
                )}
              </div>
              {occupantUnit ? (
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    gameStore.setTeamSlot(slotPicker, null);
                    setSlotPicker(null);
                    setPreviewCandidate(null);
                  }}
                >
                  Platz leeren
                </button>
              ) : null}
            </div>

            {activeCandidates.length > 0 ? (
              <div className="slot-picker-section">
                <div className="picker-section-title">
                  Aktive Einheiten{' '}
                  <span className="tiny dim">
                    · {occupantUnit ? 'Tausch mit dem Besetzer' : 'hierher verschieben'}
                  </span>
                </div>
                <UnitPicker
                  units={activeCandidates}
                  value={null}
                  onChange={commitSlot}
                  label={occupantUnit ? 'Aktive Einheit tauschen' : 'Aktive Einheit hierher verschieben'}
                  teamIds={[...inTeam]}
                  controls={false}
                  autoFocus
                  previewAction
                  badge={slotBadge}
                  meta={(u) => `Ulti ~${seconds(ultimateStartSeconds(run, u))} s`}
                  onPreview={setPreviewCandidate}
                  renderTip={(u) => <UnitTip run={run} unitId={u.id} />}
                />
              </div>
            ) : null}

            <div className="slot-picker-section">
              <div className="picker-section-title">
                Reserve <span className="tiny dim">· {reserve.length} verfügbar</span>
              </div>
              {reserve.length > 0 ? (
                <UnitPicker
                  units={reserve}
                  value={null}
                  onChange={commitSlot}
                  label={`Reserve-Einheit für Platz ${slotPicker + 1}`}
                  teamIds={[...inTeam]}
                  autoFocus={activeCandidates.length === 0}
                  previewAction
                  badge={slotBadge}
                  onPreview={setPreviewCandidate}
                  renderTip={(u) => <UnitTip run={run} unitId={u.id} />}
                />
              ) : (
                <div className="small muted">Keine Einheiten in der Reserve.</div>
              )}
            </div>

            {preview ? (
              <SlotChangePreviewCard preview={preview} />
            ) : (
              <div className="slot-preview-live">
                {occupantUnit ? (
                  <div className="small muted">
                    Wähle eine aktive Einheit zum Tauschen oder eine Reserve-Einheit zum Ersetzen.
                    {' '}Aktuell: {CLASSES[occupantUnit.classId].evolutions[occupantUnit.tier - 1].name}.
                  </div>
                ) : (
                  <div className="small muted">Wähle eine Einheit. Die Auswirkungen erscheinen hier vor dem Einsetzen.</div>
                )}
              </div>
            )}
            {preview ? (
              <div className="tiny dim">Klicke die Einheit, um diese Änderung anzuwenden. Fokus/Hover zeigt die Vorschau.</div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={formationOpen}
        title="Formation bearbeiten"
        wide
        onClose={() => setFormationOpen(false)}
      >
        <p className="small muted" style={{ marginBottom: 10 }}>
          Diese Positionen sind die Wahrheit im Kampf. Die Gruppenplätze ordnen nur die Verwaltung;
          sie ändern die Reihe nicht.
        </p>
        <FormationEditor
          run={run}
          onChange={(unitId, pos) => gameStore.moveFormation(unitId, pos)}
          onReset={() => gameStore.resetFormation()}
        />
      </Modal>

      <Modal
        open={!!unitPicker}
        title={unitPicker ? `${CLASSES[unitPicker.classId].evolutions[unitPicker.tier - 1].name} platzieren` : ''}
        wide
        onClose={() => setUnitPicker(null)}
      >
        {unitPicker ? (
          <div className="slot-modal">
            <p className="small muted">
              Wähle einen Platz. Die Vorschau nutzt denselben Plan wie das Einsetzen und zeigt
              Reihe, Gruppenleben, Synergie und den bisherigen Besetzer.
            </p>
            <div className="slot-placement-list" role="group" aria-label="Platz für die Einheit wählen">
              {Array.from({ length: run.teamSize }, (_, index) => {
                const target = run.team[index];
                const targetUnit = target ? run.roster.find((u) => u.id === target.unitId) : null;
                const slotPreview = previewSlotChange(run, index, unitPicker.id);
                const rowAfter = slotPreview?.rowAfter;
                return (
                  <button
                    key={index}
                    type="button"
                    className={`choice slot-choice ${placementSlot === index ? 'active' : ''}`}
                    data-autofocus={placementSlot === index ? 'true' : undefined}
                    aria-pressed={placementSlot === index}
                    onFocus={() => setPlacementSlot(index)}
                    onMouseEnter={() => setPlacementSlot(index)}
                    onClick={() => {
                      const placedId = unitPicker.id;
                      gameStore.setTeamSlot(index, placedId);
                      setUnitPicker(null);
                      focusUnitSlot(placedId);
                    }}
                  >
                    <div className="row-between">
                      <b>Platz {index + 1}</b>
                      <span className="tag">{targetUnit ? 'belegt' : 'frei'}</span>
                    </div>
                    <div className="small">
                      {targetUnit
                        ? `${CLASSES[targetUnit.classId].evolutions[targetUnit.tier - 1].name} geht in die Reserve.`
                        : 'Die Einheit zieht hierher.'}
                    </div>
                    <div className="tiny dim">
                      Im Kampf: {rowAfter === 'front' ? 'Vorne' : 'Hinten'}
                      {slotPreview ? ` · Gesamtleben ${slotPreview.hpBefore} → ${slotPreview.hpAfter}` : ''}
                    </div>
                  </button>
                );
              })}
            </div>
            {placementPreview ? (
              <SlotChangePreviewCard preview={placementPreview} />
            ) : (
              <div className="slot-preview-live">
                <div className="small muted">
                  Für diesen Platz ändert sich nichts. Wähle einen anderen Platz.
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={!!autoProposal}
        title="Aufstellungsvorschlag"
        wide
        onClose={() => setAutoProposal(null)}
        actions={
          <>
            <button className="btn btn-ghost" onClick={() => setAutoProposal(null)}>Abbrechen</button>
            <button
              className="btn btn-gold"
              disabled={!autoProposal?.ok}
              onClick={() => {
                if (autoProposal) {
                  gameStore.applyAutoTeam(autoProposal);
                  setAutoProposal(null);
                }
              }}
            >
              Vorschlag anwenden
            </button>
          </>
        }
      >
        {autoProposal ? (
          <div>
            <p className="small muted">
              Deterministischer Vorschlag für freie Plätze. Es werden keine aktiven Einheiten
              verdrängt; du kannst ihn nach dem Anwenden rückgängig machen.
            </p>
            <div className="auto-diff">
              {autoProposal.changes.map((change) => {
                const unit = run.roster.find((u) => u.id === change.unitId);
                if (!unit) return null;
                return (
                  <div key={change.slotIndex} className="auto-diff-row">
                    <span className="tag">Platz {change.slotIndex + 1}</span>
                    <UnitSprite classId={unit.classId} tier={unit.tier} size={28} animate={false} />
                    <b>{CLASSES[unit.classId].evolutions[unit.tier - 1].name}</b>
                    <span className="tiny dim">
                      {rowFromX(autoProposal.formation[unit.id]?.x ?? 200) === 'front' ? 'Vorne' : 'Hinten'}
                    </span>
                  </div>
                );
              })}
            </div>
            {(() => {
              const summary = proposalSummary(run, autoProposal);
              return (
                <div className="preview-grid" style={{ marginTop: 12 }}>
                  <div><span className="muted">Gesamtleben</span><b>{summary.hpBefore} → {summary.hpAfter}</b></div>
                  <div><span className="muted">Aktive Synergien</span><b>{summary.activeBefore} → {summary.activeAfter}</b></div>
                  <div><span className="muted">Freie Plätze vorher</span><b>{autoProposal.openSlots.length}</b></div>
                  <div><span className="muted">Reserve danach</span><b>{autoProposal.reserveCount - autoProposal.changes.length}</b></div>
                </div>
              );
            })()}
            <div className="tiny dim" style={{ marginTop: 10 }}>
              Regeln: Rollenbalance, Synergie-Schwellen, Klassenabdeckung und Stufe. Bei Gleichstand
              entscheidet die Reihenfolge im Roster.
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={!!absorbDraft}
        title="Absorption bestätigen"
        wide
        onClose={() => setAbsorbDraft(null)}
        actions={
          <>
            <button className="btn btn-ghost" onClick={() => setAbsorbDraft(null)}>Abbrechen</button>
            <button
              className="btn btn-danger"
              disabled={!absorb?.valid}
              onClick={() => {
                if (!absorbDraft) return;
                const targetId = absorbDraft.targetId;
                gameStore.absorb(absorbDraft.targetId, absorbDraft.donorId);
                setAbsorbDraft(null);
                focusUnitSlot(targetId);
              }}
            >
              Endgültig absorbieren
            </button>
          </>
        }
      >
        {absorb && absorbTarget && absorbDonor ? (
          <AbsorbPreviewPanel preview={absorb} target={absorbTarget} donor={absorbDonor} compact />
        ) : absorbDraft ? (
          <div className="small bad">Absorption nicht möglich.</div>
        ) : null}
      </Modal>

      <div className="tiny dim" style={{ marginTop: 12 }}>
        Tipp: Ziehe eine Figur auf eine andere, um die Absorption vorzubereiten. Der Donor wird
        dauerhaft verbraucht; die Vorschau zeigt Werte, Entwicklung und Imprint-Chance vorher.
      </div>
    </div>
  );
}
