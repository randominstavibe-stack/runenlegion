import type { CSSProperties } from 'react';
import { CLASSES } from '../../game/data/classes';
import { RARITY, normalizeRarity, type RunState } from '../../game/types';
import { Icon } from '../icons';
import { UnitSprite } from '../Sprites';
import { Panel, RarityTag } from '../components';

/**
 * Der letzte Automaten-Gewinn unter dem linken Automaten. Die Zeile hat die
 * Größe eines Truppenfelds: Figur, Name, Stufe, Seltenheit, Ziel und ein
 * farbiger Balken. Während die Walzen laufen, bleibt der alte Gewinn verdeckt.
 */
export function LastWinPanel({
  spin,
  spinning,
}: {
  spin: RunState['lastSpin'];
  spinning: boolean;
}) {
  const results = spin?.results ?? [];
  return (
    <Panel
      className="last-win"
      title={
        <span className="last-win-title">
          <Icon name="spark" /> Letzter Gewinn
        </span>
      }
      actions={
        <span className="tiny dim">{spinning ? 'Dreht…' : spin ? 'Letzter Dreh' : 'Bereit'}</span>
      }
    >
      {spinning ? (
        <div className="last-win-pending">Die Walzen drehen…</div>
      ) : !spin ? (
        <div className="last-win-empty">
          <Icon name="spark" />
          <div>
            <b>Noch kein Gewinn</b>
            <span>Drehe den Automaten für eine Einheit.</span>
          </div>
        </div>
      ) : results.length === 0 ? (
        <div className="last-win-empty">
          <Icon name="crown" />
          <div>
            <b>Kein Gewinn</b>
            <span>{spin.refunded ? 'Erstattung gutgeschrieben.' : 'Der nächste Dreh wartet.'}</span>
          </div>
        </div>
      ) : (
        <>
          <div className="last-win-list">
            {results.map((result, index) => {
              const rarity = normalizeRarity(result.rarity);
              const cls = CLASSES[result.classId];
              const name = cls.evolutions[result.tier - 1]?.name ?? cls.name;
              const level = result.level ?? 1;
              return (
                <div
                  key={`${result.classId}-${result.tier}-${result.destination}-${index}`}
                  className="side-unit last-win-unit"
                  style={{ ['--win-color' as string]: RARITY[rarity].color } as CSSProperties}
                >
                  <UnitSprite classId={result.classId} tier={result.tier} size={34} animate={false} />
                  <div className="side-unit-info">
                    <div className="side-unit-name">
                      {name} <span className="tiny dim">Lv. {level}</span>
                    </div>
                    <div className="last-win-meta">
                      <RarityTag rarity={rarity} />
                      <span>Stufe {result.tier}</span>
                      <span>· {result.destination === 'team' ? 'Gruppe' : 'Reserve'}</span>
                    </div>
                    <div className="last-win-bar" aria-hidden="true">
                      <i />
                    </div>
                  </div>
                  <div className="last-win-side">
                    <b>×{result.count}</b>
                    <span title="Volle Lebenspunkte">100 %</span>
                  </div>
                </div>
              );
            })}
          </div>
          {spin.refunded ? (
            <div className="last-win-refund">
              <span className="tag good">Erstattung</span>
            </div>
          ) : null}
        </>
      )}
    </Panel>
  );
}
