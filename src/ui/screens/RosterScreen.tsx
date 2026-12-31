import { useState } from 'react';
import { ABILITIES } from '../../game/data/abilities';
import { CLASSES, maxTier } from '../../game/data/classes';
import { abilityIdsFor, isUltimate } from '../../game/data/ultimates';
import { ITEMS } from '../../game/data/items';
import { IMPRINTS } from '../../game/data/relics';
import { gameStore, useGame } from '../../game/store';
import { teamUnits } from '../../game/systems/run';
import { computeUnit } from '../../game/systems/stats';
import { TIER_THRESHOLDS, xpNeeded } from '../../game/systems/progression';
import { EQUIP_SLOTS, EQUIP_SLOT_LABEL } from '../../game/types';
import { Icon } from '../icons';
import { UnitSprite } from '../Sprites';
import { HpBar, Panel } from '../components';
import { Tooltip } from '../Tooltip';
import { AbilityTip, ItemTip, UnitTip } from '../Tooltips';
import { pct } from '../format';

export function RosterScreen() {
  const { save, ui } = useGame();
  const run = save.run;
  const [fallback, setFallback] = useState<string | null>(null);
  if (!run) return null;
  const selectedId = ui.selectedUnitId ?? fallback ?? run.roster[0]?.id ?? null;
  const unit = run.roster.find((u) => u.id === selectedId) ?? run.roster[0];
  if (!unit) return null;
  const computed = computeUnit(unit, { relicIds: run.relicIds, team: teamUnits(run) });
  const evo = computed.evolution;
  const max = maxTier(unit.classId);
  const nextThreshold = unit.tier < max ? TIER_THRESHOLDS[unit.tier] : null;
  const prevThreshold = unit.tier > 1 ? TIER_THRESHOLDS[unit.tier - 1] : 0;
  const inTeam = run.team.some((s) => s?.unitId === unit.id);
  const hp = Math.min(unit.hp, computed.maxHp);

  return (
    <div className="screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">Einheitenübersicht</div>
          <h1 className="screen-title">Deine Legion</h1>
          <p className="screen-sub">
            {run.roster.length} {run.roster.length === 1 ? 'Einheit' : 'Einheiten'} · {teamUnits(run).length} aktiv · Reserve {run.roster.length - teamUnits(run).length}
          </p>
        </div>
        <div className="row">
          <button className="btn btn-gold" onClick={() => gameStore.setScreen('slot')}>
            <Icon name="spark" /> Beschwören
          </button>
          <button className="btn btn-ghost" onClick={() => gameStore.setScreen('map')}>
            Zur Karte
          </button>
        </div>
      </div>

      <div className="roster-layout">
        <div className="unit-list">
          {run.roster.map((u) => {
            const c = computeUnit(u, { relicIds: run.relicIds, team: teamUnits(run) });
            const isActive = run.team.some((s) => s?.unitId === u.id);
            return (
              <Tooltip key={u.id} content={<UnitTip run={run} unitId={u.id} />}>
                <button
                  className={`unit-card ${u.id === unit.id ? 'selected' : ''}`}
                  onClick={() => {
                    setFallback(u.id);
                    gameStore.setSelectedUnit(u.id);
                  }}
                >
                  <UnitSprite classId={u.classId} tier={u.tier} size={58} animate={false} />
                  <div className="unit-card-body">
                    <div className="row-between">
                      <span className="unit-card-name">{c.evolution.name}</span>
                      {isActive ? <span className="tag gold">Aktiv</span> : <span className="tag">Reserve</span>}
                    </div>
                    <div className="unit-meta-line">
                      <span>Lv. {u.level}</span>
                      <span>·</span>
                      <span>Stufe {u.tier}/{maxTier(u.classId)}</span>
                      <span>·</span>
                      <span>{CLASSES[u.classId].name}</span>
                    </div>
                    <div style={{ marginTop: 5 }}>
                      <HpBar value={Math.min(u.hp, c.maxHp)} max={c.maxHp} thin showNumbers={false} />
                    </div>
                    <div className="row-between tiny dim" style={{ marginTop: 3 }}>
                      <span>{u.absorbPoints} AP</span>
                      <span>{u.imprints.length}/3 Imprints</span>
                    </div>
                  </div>
                </button>
              </Tooltip>
            );
          })}
        </div>

        <div className="col">
          <Panel>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <div style={{ display: 'grid', placeItems: 'center', minWidth: 110 }}>
                <UnitSprite classId={unit.classId} tier={unit.tier} size={108} />
                <span className="tag gold" style={{ marginTop: 4 }}>Stufe {unit.tier}</span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={{ fontSize: 20, color: '#f0e2bd' }}>{evo.name}</h3>
                <div className="small muted">{evo.title} · {CLASSES[unit.classId].role}</div>
                <div className="row" style={{ gap: 6, marginTop: 6 }}>
                  <span className="tag">{CLASSES[unit.classId].name}</span>
                  <span className="tag">Lv. {unit.level}</span>
                  {inTeam ? <span className="tag good">In Gruppe</span> : <span className="tag">Reserve</span>}
                </div>
                <div style={{ marginTop: 8 }}>
                  <HpBar value={hp} max={computed.maxHp} />
                </div>
                <div className="row-between tiny dim" style={{ marginTop: 3 }}>
                  <span>EP {unit.xp} / {xpNeeded(unit.level)}</span>
                  <span>{nextThreshold ? `Nächste Stufe: ${unit.absorbPoints}/${nextThreshold} AP` : 'Maximale Stufe'}</span>
                </div>
                {nextThreshold ? (
                  <div className="bar xp thin" style={{ marginTop: 3 }}>
                    <i style={{ width: `${Math.min(100, ((unit.absorbPoints - prevThreshold) / Math.max(1, nextThreshold - prevThreshold)) * 100)}%` }} />
                  </div>
                ) : null}
              </div>
            </div>

            <div className="hr" />
            <div className="stat-grid">
              <div className="stat-line"><span>Angriff</span><b>{computed.stats.atk}</b></div>
              <div className="stat-line"><span>Verteidigung</span><b>{computed.stats.def}</b></div>
              <div className="stat-line"><span>Tempo</span><b>{computed.stats.speed.toFixed(2)}</b></div>
              <div className="stat-line"><span>Krit-Chance</span><b>{pct(computed.stats.crit)}</b></div>
              <div className="stat-line"><span>Krit-Schaden</span><b>{Math.round(computed.stats.critDmg * 100)} %</b></div>
              <div className="stat-line"><span>Lebensraub</span><b>{pct(computed.stats.lifesteal)}</b></div>
              <div className="stat-line"><span>Heilung</span><b>{pct(computed.stats.healPower)}</b></div>
              <div className="stat-line"><span>Absorptionen</span><b>{unit.absorbs}</b></div>
            </div>

            <div className="hr" />
            <div className="panel-title" style={{ fontSize: 12 }}>Fähigkeiten</div>
            {abilityIdsFor(unit.classId, unit.tier).map((id) => (
              <Tooltip key={id} content={<AbilityTip id={id} />}>
                <div className={isUltimate(id) ? 'ability-block ability-ult' : 'ability-block'}>
                  <b>
                    {ABILITIES[id]?.name}
                    {isUltimate(id) ? ' · Ultimativ' : ''}
                  </b>
                  <span className="ability-cd">{ABILITIES[id]?.cooldown.toFixed(1)} s</span>
                  <div className="small">{ABILITIES[id]?.desc}</div>
                </div>
              </Tooltip>
            ))}
            <div className="panel-title" style={{ fontSize: 12, marginTop: 10 }}>Passiv</div>
            <div className="small muted">{evo.passive}</div>

            <div className="hr" />
            <div className="row">
              <button className="btn btn-sm btn-ghost" onClick={() => gameStore.setScreen('team')}>
                Aufstellung
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => { gameStore.setSelectedUnit(unit.id); gameStore.setScreen('inventory'); }}>
                Ausrüsten
              </button>
              <button className="btn btn-sm btn-arcane" onClick={() => { gameStore.setSelectedUnit(unit.id); gameStore.setScreen('absorb'); }}>
                Absorbieren
              </button>
            </div>
          </Panel>

          <Panel title="Entwicklungsweg">
            <div className="row" style={{ alignItems: 'flex-end', gap: 6 }}>
              {CLASSES[unit.classId].evolutions.map((e) => (
                <Tooltip key={e.tier} content={<div><b>{e.name}</b><div className="tip-sub">Stufe {e.tier}</div><div className="tip-desc">{e.desc}</div><div className="tip-desc">Grundangriff: <b>{e.basic.name}</b> – {e.basic.desc}</div><div className="tip-desc">{abilityIdsFor(unit.classId, e.tier).map((a) => ABILITIES[a]?.name).join(' · ')}</div></div>}>
                  <div style={{ textAlign: 'center', opacity: e.tier <= unit.tier ? 1 : 0.4, flex: 1 }}>
                    <UnitSprite classId={unit.classId} tier={e.tier} size={54} animate={false} />
                    <div className="tiny" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.name}</div>
                  </div>
                </Tooltip>
              ))}
            </div>
          </Panel>

          <Panel title="Ausrüstung & Imprints">
            <div className="equip-grid">
              {EQUIP_SLOTS.map((slot) => {
                const itemId = unit.equipment[slot];
                const itemDef = itemId ? ITEMS[itemId] : undefined;
                return (
                  <div key={slot} className={`equip-slot ${itemId ? 'filled' : ''}`}>
                    {itemId ? (
                      <Tooltip content={<ItemTip itemId={itemId} unitClass={unit.classId} />}>
                        <span><Icon name={itemId.startsWith('a_') ? 'plate' : itemId.startsWith('ri_') ? 'ring' : itemId.startsWith('am_') ? 'amulet' : 'sword'} /></span>
                      </Tooltip>
                    ) : (
                      <Icon name={slot === 'weapon' ? 'sword' : slot === 'armor' ? 'plate' : slot === 'ring' ? 'ring' : 'amulet'} />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div className="equip-slot-label">{EQUIP_SLOT_LABEL[slot]}</div>
                      <div className="equip-slot-name">{itemDef ? itemDef.name : 'Leer'}</div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hr" />
            <div className="row-between">
              <span className="tiny dim">Imprints ({unit.imprints.length}/3)</span>
              <button className="btn btn-sm btn-ghost" onClick={() => gameStore.setScreen('inventory')}>Verwalten</button>
            </div>
            {unit.imprints.length ? (
              <div className="col" style={{ gap: 3, marginTop: 5 }}>
                {unit.imprints.map((id) => (
                  <div key={id} className="small">{IMPRINTS[id]?.name} <span className="tiny dim">— {IMPRINTS[id]?.desc}</span></div>
                ))}
              </div>
            ) : (
              <div className="small dim" style={{ marginTop: 4 }}>Noch keine Imprints.</div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

