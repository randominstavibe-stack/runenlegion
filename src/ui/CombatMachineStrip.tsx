import type { CSSProperties } from 'react';
import { CLASSES } from '../game/data/classes';
import { useGame } from '../game/store';
import { automatonTierCap, WILD, type SlotSymbol } from '../game/systems/slot';
import { ClassEmblem, Icon } from './icons';

const PLACEHOLDER: SlotSymbol[][] = [
  ['warrior', 'mage', 'assassin'],
  ['ranger', 'warrior', 'mage'],
  ['assassin', 'ranger', 'warrior'],
];

/**
 * Der Automat im Kampf: ein schmaler, hoher Streifen. Er zeigt weiterhin
 * Walzenbild, Gold, Drehungen und Stufe, ist während des Kampfes aber wie
 * der gesperrte Automat links nur Anzeige.
 */
export function CombatMachineStrip() {
  const { save } = useGame();
  const run = save.run;
  if (!run) return null;

  const spin = run.lastSpin;
  const winCells = new Set<string>();
  spin?.lines.forEach((line) =>
    line.cells.forEach(([row, column]) => winCells.add(`${row}-${column}`)),
  );
  const grid = spin?.grid ?? PLACEHOLDER;
  const tierCap = automatonTierCap(run.regionId);

  return (
    <div className="combat-strip" role="group" aria-label="Schattenautomat als schmaler Streifen">
      <div className="strip-main">
        <div className="strip-head">
          <Icon name="crown" />
          <div>
            <div className="strip-kicker">Runenlegion</div>
            <div className="strip-title">Schattenautomat</div>
          </div>
        </div>

        <span className="strip-state">Kampf läuft</span>

        <div className="strip-reels" role="img" aria-label="Letztes Walzenergebnis">
          {grid.map((row, rowIndex) =>
            row.map((symbol, columnIndex) => {
              const wild = symbol === WILD;
              const classId = wild ? null : symbol;
              const color = classId ? CLASSES[classId].palette.glow : '#ffd76a';
              const win = winCells.has(`${rowIndex}-${columnIndex}`);
              return (
                <span
                  key={`${rowIndex}-${columnIndex}`}
                  className={`strip-cell${win ? ' is-win' : ''}`}
                  style={{ ['--cell-color' as string]: color } as CSSProperties}
                  title={classId ? CLASSES[classId].name : 'Stern (Wildcard)'}
                >
                  <ClassEmblem classId={wild ? 'wild' : classId ?? 'warrior'} />
                </span>
              );
            }),
          )}
        </div>

        <div className="strip-ornament" aria-hidden="true">
          <span>Schattenkrone</span>
        </div>

        <div className="strip-meters">
          <div className="strip-meter">
            <span>Gold</span>
            <b>{run.gold}</b>
          </div>
          <div className="strip-meter">
            <span>Drehungen</span>
            <b>{run.spinsTotal}</b>
          </div>
          <div className="strip-meter">
            <span>Stufe bis</span>
            <b>T{tierCap}</b>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-ghost strip-spin"
          disabled
          title="Während des Kampfes nicht verfügbar"
        >
          <Icon name="lever" /> Drehen
        </button>
        <span className="strip-note">Im Kampf pausiert</span>
      </div>

      <div className="strip-lever" aria-hidden="true">
        <span className="strip-lever-cap" />
        <span className="strip-lever-channel" />
        <span className="strip-lever-grip" />
        <span className="strip-lever-base" />
      </div>
    </div>
  );
}
