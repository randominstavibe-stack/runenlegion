import { useEffect, useRef, useState } from 'react';
import { CLASSES } from '../game/data/classes';
import { formationOf, teamUnits } from '../game/systems/run';
import {
  PLAYER_ZONE,
  clampToPlayerZone,
  moveUnit,
  type FormationUnit,
} from '../game/systems/arena';
import type { RunState, Vec2 } from '../game/types';
import { UnitSprite } from './Sprites';

/**
 * Gemeinsamer Formationseditor für TeamScreen und Arena-Deploy.
 *
 * Er arbeitet direkt auf `run.formation` (über onChange) und zeigt dieselbe
 * Geometrie wie der Kampf: links hinten, rechts vorne. Maus/Pointer ziehen,
 * Pfeiltasten verschieben, Home/End wechseln die Reihe.
 */
export function FormationEditor({
  run,
  onChange,
  onReset,
  compact = false,
}: {
  run: RunState;
  onChange: (unitId: string, pos: Vec2) => void;
  onReset?: () => void;
  compact?: boolean;
}) {
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    unitId: string;
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const draftRef = useRef<Record<string, Vec2> | null>(null);
  const [draft, setDraft] = useState<Record<string, Vec2> | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const team = teamUnits(run);
  const formation = draft ?? formationOf(run);
  const selected = team.find((u) => u.id === selectedId) ?? null;
  const zoneWidth = PLAYER_ZONE.x1 - PLAYER_ZONE.x0;
  const zoneHeight = PLAYER_ZONE.y1 - PLAYER_ZONE.y0;

  useEffect(() => {
    draftRef.current = null;
    setDraft(null);
  }, [run.formation]);

  useEffect(() => {
    if (selectedId && !team.some((u) => u.id === selectedId)) setSelectedId(null);
  }, [selectedId, team]);

  const toLogical = (clientX: number, clientY: number): Vec2 => {
    const field = fieldRef.current;
    if (!field) return { x: PLAYER_ZONE.x0, y: PLAYER_ZONE.y0 };
    const rect = field.getBoundingClientRect();
    return clampToPlayerZone(
      PLAYER_ZONE.x0 + ((clientX - rect.left) / Math.max(1, rect.width)) * zoneWidth,
      PLAYER_ZONE.y0 + ((clientY - rect.top) / Math.max(1, rect.height)) * zoneHeight,
    );
  };

  const units: FormationUnit[] = team.map((u) => ({ id: u.id, classId: u.classId }));

  const updateAt = (unitId: string, pos: Vec2) => {
    const base = draftRef.current ?? formation;
    const next = moveUnit(base, unitId, pos, units);
    draftRef.current = next;
    setDraft(next);
  };

  const commit = (unitId: string) => {
    const pos = (draftRef.current ?? formation)[unitId];
    if (pos) onChange(unitId, pos);
    draftRef.current = null;
    setDraft(null);
  };

  const moveBy = (unitId: string, dx: number, dy: number) => {
    const current = formation[unitId];
    if (!current) return;
    onChange(unitId, clampToPlayerZone(current.x + dx, current.y + dy));
    setSelectedId(unitId);
  };

  const setRow = (unitId: string, row: 'front' | 'back') => {
    const current = formation[unitId];
    if (!current) return;
    onChange(unitId, {
      x: row === 'front' ? PLAYER_ZONE.x1 - 26 : PLAYER_ZONE.x0 + 24,
      y: current.y,
    });
    setSelectedId(unitId);
  };

  return (
    <div className={`formation-editor ${compact ? 'compact' : ''}`}>
      <div className="formation-zone-labels" aria-hidden="true">
        <span>HINTEN · +10 % Schaden</span>
        <span>VORNE · −15 % erlittener Schaden</span>
      </div>
      <div
        className="formation-field"
        ref={fieldRef}
        onPointerDown={(e) => {
          if (e.button !== 0 || e.target !== e.currentTarget) return;
          setSelectedId(null);
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) <= 3) return;
          drag.moved = true;
          updateAt(drag.unitId, toLogical(e.clientX, e.clientY));
        }}
        onPointerUp={(e) => {
          const drag = dragRef.current;
          if (!drag) return;
          dragRef.current = null;
          try {
            fieldRef.current?.releasePointerCapture(e.pointerId);
          } catch {
            // Pointer-Capture ist optional (synthetische Events, ältere Browser).
          }
          if (drag.moved) commit(drag.unitId);
          else {
            draftRef.current = null;
            setDraft(null);
          }
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          draftRef.current = null;
          setDraft(null);
        }}
      >
        <div className="formation-line" aria-hidden="true">
          <span>Vorne</span>
        </div>
        {team.map((unit) => {
          const pos = formation[unit.id];
          if (!pos) return null;
          const left = ((pos.x - PLAYER_ZONE.x0) / zoneWidth) * 100;
          const top = ((pos.y - PLAYER_ZONE.y0) / zoneHeight) * 100;
          const front = pos.x >= (PLAYER_ZONE.x0 + PLAYER_ZONE.x1) / 2;
          return (
            <button
              key={unit.id}
              type="button"
              className={`formation-figure ${selectedId === unit.id ? 'selected' : ''} ${dragRef.current?.unitId === unit.id ? 'dragging' : ''}`}
              style={{ left: `${left}%`, top: `${top}%` }}
              aria-label={`${CLASSES[unit.classId].evolutions[unit.tier - 1].name}, ${front ? 'vorne' : 'hinten'}. Pfeiltasten verschieben, Home/End wechseln die Reihe.`}
              aria-pressed={selectedId === unit.id}
              onFocus={() => setSelectedId(unit.id)}
              onClick={() => setSelectedId(unit.id)}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                setSelectedId(unit.id);
                dragRef.current = {
                  unitId: unit.id,
                  pointerId: e.pointerId,
                  startX: e.clientX,
                  startY: e.clientY,
                  moved: false,
                };
                try {
                  fieldRef.current?.setPointerCapture(e.pointerId);
                } catch {
                  // optional
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  moveBy(unit.id, -12, 0);
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  moveBy(unit.id, 12, 0);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  moveBy(unit.id, 0, -12);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  moveBy(unit.id, 0, 12);
                } else if (e.key === 'Home') {
                  e.preventDefault();
                  setRow(unit.id, 'back');
                } else if (e.key === 'End') {
                  e.preventDefault();
                  setRow(unit.id, 'front');
                }
              }}
            >
              <UnitSprite classId={unit.classId} tier={unit.tier} size={compact ? 38 : 48} animate={false} />
              <span className="formation-figure-name">
                {CLASSES[unit.classId].evolutions[unit.tier - 1].name}
              </span>
              <span className={`formation-row-badge ${front ? 'front' : 'back'}`}>
                {front ? 'Vorne' : 'Hinten'}
              </span>
            </button>
          );
        })}
        {team.length === 0 ? (
          <div className="formation-empty">Keine aktiven Einheiten. Setze zuerst Plätze.</div>
        ) : null}
      </div>
      <div className="formation-editor-foot">
        <span className="tiny dim">
          Ziehen oder Pfeiltasten · Home = hinten, Ende = vorne
        </span>
        <div className="row" style={{ gap: 6 }}>
          {selected ? (
            <>
              <span className="tiny gold">{CLASSES[selected.classId].evolutions[selected.tier - 1].name}</span>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRow(selected.id, 'back')}>
                Nach hinten
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRow(selected.id, 'front')}>
                Nach vorne
              </button>
            </>
          ) : null}
          {onReset ? (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { draftRef.current = null; setDraft(null); onReset(); }}>
              Standard
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
