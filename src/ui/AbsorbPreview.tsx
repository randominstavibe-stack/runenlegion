import { CLASSES } from '../game/data/classes';
import { IMPRINTS } from '../game/data/relics';
import type { AbsorbPreview } from '../game/systems/progression';
import type { UnitInstance } from '../game/types';
import { pct } from './format';
import { UnitSprite } from './Sprites';

/**
 * Vollständige Absorptionsvorschau – geteilt zwischen AbsorbScreen und dem
 * direkten Drag auf dem Aufstellungsboard, damit beide Wege exakt dieselben
 * Auswirkungen zeigen.
 */
export function AbsorbPreviewPanel({
  preview,
  target,
  donor,
  compact = false,
}: {
  preview: AbsorbPreview;
  target: UnitInstance;
  donor: UnitInstance;
  compact?: boolean;
}) {
  const hpDelta = preview.statsAfter.maxHp - preview.statsBefore.maxHp;
  const atkDelta = preview.statsAfter.stats.atk - preview.statsBefore.stats.atk;
  const defDelta = preview.statsAfter.stats.def - preview.statsBefore.stats.def;

  return (
    <div className={`absorb-preview ${compact ? 'compact' : ''}`}>
      <div className="absorb-preview-head">
        <div className="row">
          <UnitSprite classId={target.classId} tier={preview.tierAfter} size={compact ? 54 : 64} animate={false} />
          <div>
            <b className="gold">{preview.targetName}</b>
            <div className="tiny dim">
              Stufe {preview.tierBefore} → {preview.tierAfter}
              {preview.evolves ? ` · ${CLASSES[target.classId].evolutions[preview.tierAfter - 1].name}` : ''}
            </div>
          </div>
        </div>
        <span className="absorb-arrow" aria-hidden="true">←</span>
        <div className="row">
          <UnitSprite classId={donor.classId} tier={donor.tier} size={compact ? 38 : 44} animate={false} />
          <div>
            <b className="bad">{preview.donorName}</b>
            <div className="tiny dim">wird dauerhaft verbraucht</div>
          </div>
        </div>
        <span className="tag gold absorb-gain">+{preview.gain} AP</span>
      </div>

      <div className="comparison absorb-comparison">
        <div>
          <div className="tiny dim">Vorher</div>
          <div className="small">Leben {preview.statsBefore.maxHp}</div>
          <div className="small">Angriff {preview.statsBefore.stats.atk}</div>
          <div className="small">Verteidigung {preview.statsBefore.stats.def}</div>
        </div>
        <span className="arrow">→</span>
        <div>
          <div className="tiny dim">Nachher</div>
          <div className={`small ${hpDelta >= 0 ? 'delta-up' : 'delta-down'}`}>
            Leben {preview.statsAfter.maxHp} ({hpDelta >= 0 ? '+' : ''}{hpDelta})
          </div>
          <div className={`small ${atkDelta >= 0 ? 'delta-up' : 'delta-down'}`}>
            Angriff {preview.statsAfter.stats.atk} ({atkDelta >= 0 ? '+' : ''}{atkDelta})
          </div>
          <div className={`small ${defDelta >= 0 ? 'delta-up' : 'delta-down'}`}>
            Verteidigung {preview.statsAfter.stats.def} ({defDelta >= 0 ? '+' : ''}{defDelta})
          </div>
        </div>
      </div>

      <div className="hr" />
      <div className="row-between small">
        <span className="muted">Level</span>
        <span>{preview.levelBefore} → <b className="good">{preview.levelAfter}</b></span>
      </div>
      <div className="row-between small">
        <span className="muted">Absorptionspunkte</span>
        <span>
          {preview.pointsBefore} → <b className="good">{preview.pointsAfter}</b>
          {preview.threshold ? ` / ${preview.threshold}` : ''}
        </span>
      </div>
      <div className="row-between small">
        <span className="muted">Entwicklung</span>
        <span>
          {preview.evolves ? (
            <b className="gold">Neue Stufe: {CLASSES[target.classId].evolutions[preview.tierAfter - 1].name}</b>
          ) : (
            `Stufe ${preview.tierAfter} (max. ${preview.maxTier})`
          )}
        </span>
      </div>
      {preview.lostAbilities.length > 0 ? (
        <div className="small bad absorb-abilities">
          Entfällt: {preview.lostAbilities.map((a) => a.name).join(', ')}
        </div>
      ) : null}
      {preview.newAbilities.length > 0 ? (
        <div className="small absorb-abilities">
          Neue Fähigkeiten: {preview.newAbilities.map((a) => a.name).join(', ')}
        </div>
      ) : (
        <div className="tiny dim" style={{ marginTop: 6 }}>Keine neue Fähigkeit durch diese Absorption.</div>
      )}
      {preview.comboHint ? (
        <div className="tiny dim" style={{ marginTop: 4 }}>{preview.comboHint}</div>
      ) : null}
      {preview.imprintChance > 0 ? (
        <div className="small" style={{ marginTop: 4, color: 'var(--muted)' }}>
          Chance auf einen Imprint: {pct(preview.imprintChance)}
        </div>
      ) : (
        <div className="tiny dim" style={{ marginTop: 4 }}>Imprint-Plätze belegt – kein neuer Imprint möglich.</div>
      )}
      {preview.donorEquipment.length > 0 ? (
        <div className="small" style={{ marginTop: 4, color: 'var(--muted)' }}>
          Ausrüstung des Opfers ({preview.donorEquipment.length}) wandert ins Inventar.
        </div>
      ) : null}
      {donor.imprints.length > 0 ? (
        <div className="small bad" style={{ marginTop: 4 }}>
          Die Imprints des Opfers ({donor.imprints.map((i) => IMPRINTS[i]?.name).filter(Boolean).join(', ')}) gehen verloren.
        </div>
      ) : null}
      <div className="small bad absorb-warning">
        Das Opfer wird dauerhaft entfernt. Diese Aktion kann nicht rückgängig gemacht werden.
      </div>
    </div>
  );
}
