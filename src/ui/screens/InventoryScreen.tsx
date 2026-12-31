import { useState } from 'react';
import { CLASSES } from '../../game/data/classes';
import { ITEMS } from '../../game/data/items';
import { CORES, IMPRINTS, RELICS } from '../../game/data/relics';
import { gameStore, useGame } from '../../game/store';
import { canEquip } from '../../game/systems/items';
import { teamUnits } from '../../game/systems/run';
import { EQUIP_SLOTS, EQUIP_SLOT_LABEL, RARITY } from '../../game/types';
import { Icon } from '../icons';
import { UnitSprite } from '../Sprites';
import { RarityTag, Panel } from '../components';
import { UnitPicker } from '../UnitPicker';
import { Tooltip } from '../Tooltip';
import { CoreTip, ImprintTip, ItemTip, RelicTip, UnitTip } from '../Tooltips';
import { modLines, rarityLabel } from '../format';

type Tab = 'equipment' | 'imprints' | 'relics' | 'cores';

export function InventoryScreen() {
  const { save, ui } = useGame();
  const run = save.run;
  const [tab, setTab] = useState<Tab>('equipment');
  if (!run) return null;
  const unit = run.roster.find((u) => u.id === ui.selectedUnitId) ?? teamUnits(run)[0] ?? run.roster[0];
  const teamIds = run.team.filter(Boolean).map((s) => s!.unitId);
  const chooseUnit = (id: string) => gameStore.setSelectedUnit(id);

  return (
    <div className="screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">Inventar &amp; Ausrüstung</div>
          <h1 className="screen-title">Ausrüstung der Legion</h1>
          <p className="screen-sub">
            Waffe, Brustpanzer, Ring und Amulett pro Einheit. Klassengebundene Gegenstände sind
            deutlich stärker, aber nur für ihre Klasse zugänglich.
          </p>
        </div>
        <div className="row">
          <span className="pill"><span className="pill-label">Ausrüstung</span> {run.inventory.length}</span>
          <span className="pill"><span className="pill-label">Imprints</span> {run.imprintInventory.length}</span>
          <button className="btn btn-gold" onClick={() => gameStore.setScreen('map')}>
            Zur Karte
          </button>
        </div>
      </div>

      <div className="tabs">
        {([
          ['equipment', 'Ausrüstung'],
          ['imprints', 'Imprints'],
          ['relics', 'Relikte'],
          ['cores', 'Cores'],
        ] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className={`tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'equipment' ? (
        <div className="roster-layout">
          <div className="col">
            <Panel title="Tragbare Ausrüstung" actions={<span className="tiny dim">{run.inventory.length} {run.inventory.length === 1 ? 'Gegenstand' : 'Gegenstände'}</span>}>
              {run.inventory.length === 0 ? (
                <div className="small muted">Keine Ausrüstung im Inventar. Kämpfe, Truhen und Händler liefern Nachschub.</div>
              ) : (
                <div className="inv-list">
                  {run.inventory.map((id) => {
                    const item = ITEMS[id];
                    if (!item) return null;
                    const check = unit ? canEquip(unit, id) : { ok: false, reason: 'Keine Einheit gewählt.' };
                    return (
                      <div
                        key={id}
                        className="inv-card"
                        style={{ ['--rarity' as string]: RARITY[item.rarity].color, borderColor: `color-mix(in srgb, ${RARITY[item.rarity].color} 40%, #0a0703)` }}
                      >
                        <Tooltip content={<ItemTip itemId={id} unitClass={unit?.classId} />}>
                          <span><Icon name={item.icon} /></span>
                        </Tooltip>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="row-between" style={{ gap: 6 }}>
                            <b style={{ fontSize: 12.5 }}>{item.name}</b>
                            <RarityTag rarity={item.rarity} />
                          </div>
                          <div className="tiny dim">{EQUIP_SLOT_LABEL[item.slot]}{item.classReq ? ` · nur ${item.classReq.map((c) => CLASSES[c].name).join(', ')}` : ' · alle Klassen'}</div>
                          <div className="tiny" style={{ marginTop: 3, color: 'var(--muted)' }}>
                            {modLines(item.stats).map((m) => `${m.label} ${m.value}`).join(' · ') || item.desc}
                          </div>
                          <div className="row" style={{ gap: 5, marginTop: 6 }}>
                            <button
                              className="btn btn-sm btn-gold"
                              disabled={!check.ok}
                              title={check.reason}
                              onClick={() => unit && gameStore.equipItem(unit.id, id)}
                            >
                              Ausrüsten
                            </button>
                            <button className="btn btn-sm btn-ghost" onClick={() => gameStore.sellItem(id)}>
                              Verkaufen
                            </button>
                          </div>
                          {!check.ok && unit ? <div className="tiny bad" style={{ marginTop: 3 }}>{check.reason}</div> : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>
          </div>

          <div className="col">
            <Panel title="Einheit wählen">
              <UnitPicker
                units={run.roster}
                value={unit?.id ?? null}
                onChange={chooseUnit}
                label="Einheit für Ausrüstung"
                teamIds={teamIds}
                renderTip={(u) => <UnitTip run={run} unitId={u.id} />}
              />
            </Panel>

            {unit ? (
              <Panel>
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <UnitSprite classId={unit.classId} tier={unit.tier} size={72} animate={false} />
                  <div style={{ flex: 1 }}>
                    <Tooltip content={<UnitTip run={run} unitId={unit.id} />}>
                      <b>{CLASSES[unit.classId].evolutions[unit.tier - 1].name}</b>
                    </Tooltip>
                    <div className="tiny dim">Lv. {unit.level} · Stufe {unit.tier} · {CLASSES[unit.classId].role}</div>
                  </div>
                </div>
                <div className="hr" />
                <div className="equip-grid">
                  {EQUIP_SLOTS.map((slot) => {
                    const itemId = unit.equipment[slot];
                    const item = itemId ? ITEMS[itemId] : undefined;
                    return (
                      <div key={slot} className={`equip-slot ${itemId ? 'filled' : ''}`}>
                        <Icon name={item?.icon ?? (slot === 'weapon' ? 'sword' : slot === 'armor' ? 'plate' : slot === 'ring' ? 'ring' : 'amulet')} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="equip-slot-label">{EQUIP_SLOT_LABEL[slot]}</div>
                          <div className="equip-slot-name">{item?.name ?? 'Leer'}</div>
                          {itemId ? (
                            <button className="btn btn-sm btn-ghost" style={{ marginTop: 3, padding: '2px 6px' }} onClick={() => gameStore.unequipItem(unit.id, slot)}>
                              Ablegen
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="hr" />
                <div className="row-between small">
                  <span className="muted">Imprints</span>
                  <span>{unit.imprints.length} / 3</span>
                </div>
                {unit.imprints.map((id) => (
                  <div key={id} className="small" style={{ color: 'var(--gold-dim)' }}>{IMPRINTS[id]?.name}</div>
                ))}
              </Panel>
            ) : null}
          </div>
        </div>
      ) : null}

      {tab === 'imprints' ? (
        <div className="roster-layout">
          <Panel title="Imprint-Vorrat">
            {run.imprintInventory.length === 0 ? (
              <div className="small muted">Keine unzugewiesenen Imprints.</div>
            ) : (
              <div className="inv-list">
                {run.imprintInventory.map((id, i) => {
                  const imp = IMPRINTS[id];
                  if (!imp) return null;
                  const full = (unit?.imprints.length ?? 3) >= 3;
                  return (
                    <div key={`${id}-${i}`} className="inv-card" style={{ ['--rarity' as string]: RARITY[imp.rarity].color }}>
                      <Tooltip content={<ImprintTip imprintId={id} />}>
                        <span><Icon name={imp.icon as never} /></span>
                      </Tooltip>
                      <div style={{ flex: 1 }}>
                        <div className="row-between"><b style={{ fontSize: 12.5 }}>{imp.name}</b><RarityTag rarity={imp.rarity} /></div>
                        <div className="tiny dim">{imp.desc}</div>
                        <button
                          className="btn btn-sm btn-gold"
                          style={{ marginTop: 5 }}
                          disabled={!unit || full}
                          onClick={() => unit && gameStore.applyImprint(unit.id, id)}
                        >
                          {full ? 'Alle Plätze belegt' : unit ? `Auf ${CLASSES[unit.classId].evolutions[unit.tier - 1].name} anwenden` : 'Einheit wählen'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="hr" />
            <div className="small muted">Imprints sind dauerhaft an eine Einheit gebunden und belegen einen von drei Plätzen.</div>
          </Panel>
          <Panel title="Ziel-Einheit">
            <UnitPicker
              units={run.roster}
              value={unit?.id ?? null}
              onChange={chooseUnit}
              label="Einheit für Imprints"
              meta={(u) => `${u.imprints.length}/3 Imprints`}
              teamIds={teamIds}
              renderTip={(u) => <UnitTip run={run} unitId={u.id} />}
            />
            {unit ? (
              <div className="col" style={{ gap: 4, marginTop: 10 }}>
                {unit.imprints.length === 0 ? <span className="small dim">Noch keine Imprints.</span> : null}
                {unit.imprints.map((id) => (
                  <div key={id} className="small">{IMPRINTS[id]?.name} <span className="tiny dim">— {IMPRINTS[id]?.desc}</span></div>
                ))}
              </div>
            ) : null}
          </Panel>
        </div>
      ) : null}

      {tab === 'relics' ? (
        <Panel title="Relikte" actions={<span className="tiny dim">{run.relicIds.length} aktiv</span>}>
          <div className="card-grid">
            {run.relicIds.map((id) => {
              const relic = RELICS[id];
              if (!relic) return null;
              return (
                <Tooltip key={id} content={<RelicTip relicId={id} />}>
                  <div className="card" data-rarity={relic.rarity} style={{ ['--rarity' as string]: RARITY[relic.rarity].color, padding: 12 }}>
                    <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                      <Icon name={relic.icon as never} />
                      <div>
                        <b style={{ fontSize: 13 }}>{relic.name}</b>
                        <div className="tiny dim">{relic.slotCost} {relic.slotCost === 1 ? 'Platz' : 'Plätze'} · {rarityLabel(relic.rarity)}</div>
                        <div className="small" style={{ marginTop: 4, color: 'var(--muted)' }}>{relic.desc}</div>
                      </div>
                    </div>
                  </div>
                </Tooltip>
              );
            })}
            {run.relicIds.length === 0 ? <div className="small muted">Keine Relikte aktiv.</div> : null}
          </div>
          <div className="hr" />
          <div className="small muted">Relikte wirken auf den gesamten Run. Es gibt keine Möglichkeit, sie abzulegen – wähle beim Fund bewusst.</div>
        </Panel>
      ) : null}

      {tab === 'cores' ? (
        <Panel title="Cores" actions={<span className="tiny dim">{run.coreIds.length} / {run.coreSlots}</span>}>
          <div className="card-grid">
            {run.coreIds.map((id) => {
              const core = CORES[id];
              if (!core) return null;
              return (
                <Tooltip key={id} content={<CoreTip coreId={id} />}>
                  <div className="card" data-rarity={core.rarity} style={{ ['--rarity' as string]: RARITY[core.rarity].color, padding: 12 }}>
                    <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                      <Icon name={core.icon as never} />
                      <div>
                        <b style={{ fontSize: 13 }}>{core.name}</b>
                        <div className="tiny dim">{rarityLabel(core.rarity)} · 1 Platz</div>
                        <div className="small" style={{ marginTop: 4, color: 'var(--muted)' }}>{core.desc}</div>
                      </div>
                    </div>
                  </div>
                </Tooltip>
              );
            })}
            {run.coreIds.length === 0 ? <div className="small muted">Keine Cores aktiv.</div> : null}
          </div>
          <div className="hr" />
          <div className="small muted">Cores verändern Wahrscheinlichkeiten und Regeln des Beschwörungsautomaten.</div>
        </Panel>
      ) : null}
    </div>
  );
}
