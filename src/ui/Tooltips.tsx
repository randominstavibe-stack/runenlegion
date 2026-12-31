import { ABILITIES } from '../game/data/abilities';
import { abilityIdsFor, isUltimate } from '../game/data/ultimates';
import { CLASSES, maxTier } from '../game/data/classes';
import { hasSelfMarkBeforePayoff, isMarkPayoffEffect } from '../game/data/markRoles';
import { ENEMIES, REGION_MAP } from '../game/data/enemies';
import { ITEMS } from '../game/data/items';
import { CORES, IMPRINTS, RELICS } from '../game/data/relics';
import { STATUSES } from '../game/data/statuses';
import { NODE_INFO } from '../game/systems/map';
import { computeUnit } from '../game/systems/stats';
import { damageRange } from '../game/systems/damage';
import { teamUnits, relicSlotsUsed } from '../game/systems/run';
import { TIER_THRESHOLDS } from '../game/systems/progression';
import { enemyScale } from '../game/systems/combat';
import type {
  AbilityEffect,
  EnemyDef,
  MapNode,
  Rarity,
  RewardOffer,
  RunState,
  ShopOffer,
  StatusId,
  TargetKind,
} from '../game/types';
import { ELEMENT_LABEL, RARITY } from '../game/types';
import { effectLine, kindLabel, modLines, number, pct, rarityLabel } from './format';

export function TipTitle({ name, rarity, sub }: { name: string; rarity?: Rarity; sub?: string }) {
  return (
    <div>
      <h4 style={{ color: rarity ? RARITY[rarity].color : 'var(--text)' }}>{name}</h4>
      {rarity || sub ? (
        <div className="tip-sub">
          {rarity ? <span className="rarity-text">{rarityLabel(rarity)}</span> : null}
          {rarity && sub ? ' · ' : null}
          {sub}
        </div>
      ) : null}
    </div>
  );
}

export function ItemTip({ itemId, unitClass }: { itemId: string; unitClass?: string }) {
  const item = ITEMS[itemId];
  if (!item) return <div className="tooltip">Unbekannter Gegenstand.</div>;
  const req = item.classReq;
  const allowed = !req || (unitClass ? req.includes(unitClass as never) : true);
  return (
    <div style={{ ['--rarity' as string]: RARITY[item.rarity].color }}>
      <TipTitle name={item.name} rarity={item.rarity} sub={SLOT_LABEL[item.slot]} />
      {modLines(item.stats).map((l) => (
        <div className="tip-row" key={l.label + l.value}>
          <span>{l.label}</span>
          <span style={{ color: l.positive ? 'var(--good)' : 'var(--danger)' }}>{l.value}</span>
        </div>
      ))}
      {item.effects?.map((e, i) => (
        <div className="tip-desc" key={i} style={{ color: 'var(--gold-dim)' }}>
          ✦ {effectLine(e)}
        </div>
      ))}
      <div className="tip-warn" style={{ color: req ? (allowed ? 'var(--muted)' : 'var(--danger)') : 'var(--muted)' }}>
        {req ? `Nur für: ${req.map((c) => CLASSES[c].name).join(', ')}` : 'Alle Klassen'}
        {req && !allowed ? ' – diese Einheit ist nicht berechtigt.' : ''}
      </div>
      <div className="tip-desc" style={{ fontStyle: 'italic', opacity: 0.85 }}>
        {item.flavor ?? item.desc}
      </div>
    </div>
  );
}

const SLOT_LABEL: Record<string, string> = {
  weapon: 'Waffe',
  armor: 'Brustpanzer',
  ring: 'Ring',
  amulet: 'Amulett',
};

export function RelicTip({ relicId }: { relicId: string }) {
  const relic = RELICS[relicId];
  if (!relic) return null;
  return (
    <div style={{ ['--rarity' as string]: RARITY[relic.rarity].color }}>
      <TipTitle name={relic.name} rarity={relic.rarity} sub={`${relic.slotCost} Reliktplatz${relic.slotCost > 1 ? 'e' : ''}`} />
      <div className="tip-desc" style={{ color: 'var(--text)' }}>
        {relic.desc}
      </div>
      <div className="tip-desc" style={{ fontStyle: 'italic' }}>
        {relic.flavor}
      </div>
    </div>
  );
}

export function CoreTip({ coreId }: { coreId: string }) {
  const core = CORES[coreId];
  if (!core) return null;
  return (
    <div style={{ ['--rarity' as string]: RARITY[core.rarity].color }}>
      <TipTitle name={core.name} rarity={core.rarity} sub="Core · 1 Platz" />
      <div className="tip-desc" style={{ color: 'var(--text)' }}>
        {core.desc}
      </div>
      {core.effect.kind === 'classFocus' ? (
        <div className="tip-desc">Fokus: {CLASSES[core.effect.classId].name}</div>
      ) : null}
      <div className="tip-desc" style={{ fontStyle: 'italic' }}>
        {core.flavor}
      </div>
    </div>
  );
}

export function ImprintTip({ imprintId }: { imprintId: string }) {
  const imp = IMPRINTS[imprintId];
  if (!imp) return null;
  return (
    <div style={{ ['--rarity' as string]: RARITY[imp.rarity].color }}>
      <TipTitle name={imp.name} rarity={imp.rarity} sub="Imprint" />
      {modLines(imp.stats).map((l) => (
        <div className="tip-row" key={l.label}>
          <span>{l.label}</span>
          <span style={{ color: 'var(--good)' }}>{l.value}</span>
        </div>
      ))}
      <div className="tip-desc">{imp.desc}</div>
    </div>
  );
}

export function UnitTip({ run, unitId }: { run: RunState; unitId: string }) {
  const unit = run.roster.find((u) => u.id === unitId);
  if (!unit) return null;
  const computed = computeUnit(unit, { relicIds: run.relicIds, team: teamUnits(run) });
  const evo = computed.evolution;
  const nextThreshold = unit.tier < maxTier(unit.classId) ? TIER_THRESHOLDS[unit.tier] : null;
  // Referenzgegner derselben Abenteuerstufe für einen ehrlichen Grundangriffs-
  // Richtwert. Der Tooltip nennt die Annahme, statt eine feste Zahl zu zeigen.
  const refLevel = Math.max(1, (run.regionId - 1) * 10 + run.depth);
  const refEnemyId = REGION_MAP[run.regionId]?.enemyPool[0] ?? REGION_MAP[1].enemyPool[0];
  const refEnemy = ENEMIES[refEnemyId];
  // `enemyScale().def` ist ein Multiplikator, kein Verteidigungswert; erst
  // Basis-Def des Referenzgegners × Skalierung ergibt eine echte Zahl.
  const refDef = Math.max(
    1,
    Math.round((refEnemy?.def ?? 10) * enemyScale(refLevel, false).def),
  );
  const basicRange = damageRange(
    computed.stats,
    { ...computed.stats, def: refDef },
    evo.basic.power,
    { attackerRow: CLASSES[unit.classId].row, defenderRow: 'front' },
  );
  return (
    <div>
      <TipTitle name={evo.name} rarity={CLASSES[unit.classId].rarity} sub={`${CLASSES[unit.classId].name} · Level ${unit.level}`} />
      <div className="tip-desc" style={{ color: 'var(--muted)' }}>{CLASSES[unit.classId].role}</div>
      <div className="tip-heading">Werte</div>
      <div className="tip-row"><span>Leben</span><span>{number(unit.hp > computed.maxHp ? computed.maxHp : unit.hp)} / {number(computed.maxHp)}</span></div>
      <div className="tip-row"><span>Angriff</span><span>{number(computed.stats.atk)}</span></div>
      <div className="tip-row"><span>Verteidigung</span><span>{number(computed.stats.def)}</span></div>
      <div className="tip-row"><span>Tempo</span><span>{computed.stats.speed.toFixed(2)}</span></div>
      <div className="tip-row"><span>Krit / Schaden</span><span>{pct(computed.stats.crit)} / {Math.round(computed.stats.critDmg * 100)} %</span></div>
      <div className="tip-row"><span>Lebensraub</span><span>{pct(computed.stats.lifesteal)}</span></div>
      <div className="tip-heading">Entwicklung</div>
      <div className="tip-row">
        <span>Stufe {unit.tier} von {maxTier(unit.classId)}</span>
        <span>{nextThreshold ? `${unit.absorbPoints}/${nextThreshold} Absorptionspunkte` : 'Maximal'}</span>
      </div>
      <div className="tip-heading">Grundangriff</div>
      <div className="tip-row">
        <span>{evo.basic.name}</span>
        <span>
          {Math.round(evo.basic.power * 100)} %{evo.basic.hits && evo.basic.hits > 1 ? ` × ${evo.basic.hits}` : ''}
        </span>
      </div>
      <div className="tip-desc">
        Richtwert gegen {refEnemy?.name ?? 'einen Gegner gleicher Stufe'}: {number(basicRange.min)}–{number(basicRange.max)} Schaden,
        Ø {number(basicRange.average)} mit Krit. Ohne Kampf-Buffs und Marken; Ausrüstung und Relikte sind eingerechnet.
      </div>
      {evo.basic.secondary ? (
        <div className="tip-desc">Zweitziel: {Math.round(evo.basic.secondary.power * 100)} % des Angriffs.</div>
      ) : null}
      {evo.basic.onHit ? (
        <div className="tip-desc">
          Bei Treffer: {Math.round(evo.basic.onHit.chance * 100)} % {STATUSES[evo.basic.onHit.status].name} für{' '}
          {evo.basic.onHit.duration} s{evo.basic.onHit.stacks && evo.basic.onHit.stacks > 1 ? ` (${evo.basic.onHit.stacks} Stapel)` : ''}.
        </div>
      ) : null}
      <div className="tip-heading">Fähigkeiten</div>
      {abilityIdsFor(unit.classId, unit.tier).map((id) => (
        <div className="tip-row" key={id}>
          <span>
            {ABILITIES[id]?.name}
            {isUltimate(id) ? ' · Ultimativ' : ''}
          </span>
          <span>{ABILITIES[id]?.cooldown.toFixed(1)} s</span>
        </div>
      ))}
      <div className="tip-desc">Passiv: {evo.passive}</div>
      {unit.imprints.length > 0 && <div className="tip-desc">Imprints: {unit.imprints.map((i) => IMPRINTS[i]?.name).join(', ')}</div>}
      {computed.synergies.length > 0 && (
        <div className="tip-desc">Synergie: {computed.synergies.map((s) => `${s.def.name} (${s.count})`).join(', ')}</div>
      )}
    </div>
  );
}

export function EnemyTip({
  enemyId,
  advLevel = 1,
  elite = false,
}: {
  enemyId: string;
  advLevel?: number;
  elite?: boolean;
}) {
  const def: EnemyDef | undefined = ENEMIES[enemyId];
  if (!def) return null;
  // Dieselbe Skalierung wie im Kampf – sonst zeigt der Tooltip andere Werte
  // als der Gegner tatsächlich hat.
  const scale = enemyScale(advLevel, elite, !!def.boss);
  const hp = Math.round(def.hp * scale.hp);
  const atk = Math.round(def.atk * scale.atk);
  const defense = Math.round(def.def * scale.def);
  return (
    <div style={{ ['--rarity' as string]: RARITY[def.rarity].color }}>
      <TipTitle name={def.name} rarity={def.rarity} sub={`${def.row === 'front' ? 'Frontlinie' : 'Hintere Reihe'} · ${ELEMENT_LABEL[def.element]}`} />
      <div className="tip-row"><span>Stufe</span><span>{advLevel}{elite ? ' · Elite' : ''}</span></div>
      <div className="tip-row"><span>Leben</span><span>{number(hp)}</span></div>
      <div className="tip-row"><span>Angriff</span><span>{number(atk)}</span></div>
      <div className="tip-row"><span>Verteidigung</span><span>{number(defense)}</span></div>
      <div className="tip-row"><span>Tempo</span><span>{def.speed.toFixed(2)}</span></div>
      <div className="tip-row"><span>Krit-Chance</span><span>{pct(def.crit)}</span></div>
      <div className="tip-heading">Fähigkeiten</div>
      {def.abilityIds.length ? (
        def.abilityIds.map((id) => (
          <div className="tip-row" key={id}>
            <span>{ABILITIES[id]?.name}</span>
            <span>{ABILITIES[id]?.cooldown.toFixed(1)} s</span>
          </div>
        ))
      ) : (
        <div className="tip-desc">Nur Grundangriffe.</div>
      )}
      {def.boss && <div className="tip-warn">Boss: wechselt unter 50 % Leben in eine zweite Phase.</div>}
      <div className="tip-desc">{def.desc}</div>
    </div>
  );
}

export function NodeTip({ node, regionId }: { node: MapNode; regionId: number }) {
  const info = NODE_INFO[node.type];
  const region = REGION_MAP[regionId];
  const elite = node.type === 'elite';
  const boss = node.type === 'boss';
  return (
    <div>
      <TipTitle name={info.label} sub={region?.name} />
      <div className="tip-desc" style={{ color: 'var(--text)' }}>{info.desc}</div>
      <div className="tip-row"><span>Schwierigkeit</span><span>{boss ? 'Sehr hoch' : elite ? 'Hoch' : node.type === 'battle' ? 'Mittel' : 'Gering'}</span></div>
      <div className="tip-row"><span>Belohnung</span><span>{boss ? 'Legendär / Mythisch' : elite ? 'Sehr gut' : node.type === 'battle' ? 'Standard' : 'Speziell'}</span></div>
      {node.type === 'battle' && <div className="tip-desc">Eine Gruppe Gegner versperrt den Weg.</div>}
      {elite && <div className="tip-desc">Besonders starke Gegner – höheres Risiko, deutlich bessere Beute.</div>}
      {boss && <div className="tip-desc">Der Gebietsabschluss. Nur ein Sieg öffnet den Weg weiter.</div>}
    </div>
  );
}

export function StatusTip({ id }: { id: StatusId }) {
  const s = STATUSES[id];
  return (
    <div>
      <TipTitle name={`${s.glyph} ${s.name}`} />
      <div className="tip-desc" style={{ color: 'var(--text)' }}>{s.desc}</div>
      {s.dot ? <div className="tip-desc">Schaden pro Sekunde: {Math.round(s.dot * 100)} % des Angreifer-Angriffs pro Stapel.</div> : null}
    </div>
  );
}

const TARGET_LABEL: Record<TargetKind, string> = {
  enemyMelee: 'vorderster Gegner',
  enemyLowest: 'schwächster Gegner',
  enemyHighestAtk: 'stärkster Gegner',
  enemyBackline: 'Hinterlinie',
  enemyBacklineAll: 'ganze Hinterlinie',
  allEnemies: 'alle Gegner',
  randomEnemies2: '2 zufällige Gegner',
  randomEnemies3: '3 zufällige Gegner',
  self: 'selbst',
  allyLowest: 'verwundetster Verbündeter',
  allAllies: 'alle Verbündeten',
};

const statusName = (id: StatusId) => STATUSES[id]?.name ?? id;

/**
 * Mechanikzeilen einer Fähigkeit. Bewusst aus denselben Effect-Feldern
 * generiert, die die Engine liest – kein zweiter Regeltext.
 */
function effectMechanicLines(e: AbilityEffect): string[] {
  const target = TARGET_LABEL[e.target];
  if (e.kind === 'damage') {
    const lines = [
      `Schaden: ${Math.round((e.power ?? 1) * 100)} % des Angriffs${e.hits && e.hits > 1 ? ` × ${e.hits} Treffer` : ''} · ${target}`,
    ];
    if (e.execute) lines.push(`Hinrichtung: +${Math.round(e.execute.bonus * 100)} % unter ${Math.round(e.execute.threshold * 100)} % Leben`);
    if (e.bonusVs) lines.push(`Bonus: +${Math.round(e.bonusVs.bonus * 100)} % gegen ${statusName(e.bonusVs.status)}`);
    if (e.detonate) {
      const maxStacks = STATUSES[e.detonate.status]?.maxStacks ?? 3;
      lines.push(`Detonation: verbraucht ${statusName(e.detonate.status)} (max. ${maxStacks} Stapel) für +${Math.round(e.detonate.perStack * 100)} % je Stapel`);
    }
    if (e.healPerTarget) lines.push(`Lifesteal: heilt den Wirker um ${Math.round(e.healPerTarget * 100)} % des Angriffs je Ziel`);
    if (e.chain) {
      const statuses = e.chain.statuses?.map(statusName).join(', ');
      lines.push(`Kette: springt mit ${Math.round(e.chain.power * 100)} % auf ein weiteres Ziel${statuses ? ` (${statuses})` : ''}`);
    }
    return lines;
  }
  if (e.kind === 'heal') return [`Heilung: ${Math.round((e.power ?? 1) * 100)} % der Heilkraft · ${target}`];
  if (e.kind === 'shield') return [`Schild: ${Math.round((e.power ?? 1) * 100)} % des Angriffs · ${target}`];
  if (e.kind === 'status' && e.status) {
    return [`${statusName(e.status)}: ${e.duration ?? 4} s${(e.stacks ?? 1) > 1 ? ` · ${e.stacks} Stapel` : ''} · ${target}`];
  }
  if (e.kind === 'buff') {
    const stat = e.buff === 'atk' ? 'Angriff' : e.buff === 'def' ? 'Verteidigung' : 'Tempo';
    return [`${stat} +${Math.round((e.power ?? 0.2) * 100)} % für ${e.duration ?? 5} s · ${target}`];
  }
  if (e.kind === 'cleanse') return [`Reinigung: ${e.stacks ?? 1} negative${(e.stacks ?? 1) === 1 ? 'r Effekt' : ' Effekte'} · ${target}`];
  return [];
}

export function AbilityTip({ id }: { id: string }) {
  const a = ABILITIES[id];
  if (!a) return null;
  const hasMarkPayoff = a.effects.some(isMarkPayoffEffect);
  const hasSelfMark = hasSelfMarkBeforePayoff(a.effects);
  return (
    <div>
      <TipTitle name={a.name} sub={`${ELEMENT_LABEL[a.element]} · ${a.cooldown.toFixed(1)} s Abklingzeit`} />
      <div className="tip-desc" style={{ color: 'var(--text)' }}>{a.desc}</div>
      {a.cost ? (
        <div className="tip-desc">
          Kosten: {Math.round(a.cost * 100)} % max. Leben (mindestens 1 LP bleiben).
        </div>
      ) : null}
      {a.effects.map((e, i) =>
        effectMechanicLines(e).map((line, j) => (
          <div className="tip-desc" key={`${i}-${j}`}>{line}</div>
        )),
      )}
      {hasMarkPayoff ? (
        <div className="tip-desc" style={{ color: '#c8a8ff' }}>
          {hasSelfMark
            ? 'Marken-Payoff: setzt seine Marke vor dem Treffer selbst und liest sie im selben Cast.'
            : 'Marken-Payoff: braucht Marken auf dem Ziel; ohne Marke zündet nur der Basisschaden.'}
        </div>
      ) : null}
      {a.summon ? <div className="tip-desc">Beschwört {a.summon.count}× {ENEMIES[a.summon.enemyId]?.name}.</div> : null}
      {(a.summons ?? []).map((summon, i) => (
        <div className="tip-desc" key={`summon-${i}`}>
          Beschwört {summon.count}× {ENEMIES[summon.enemyId]?.name}.
        </div>
      ))}
    </div>
  );
}

export function RewardTip({ offer }: { offer: RewardOffer | ShopOffer }) {
  if (offer.kind === 'item' && offer.itemId) return <ItemTip itemId={offer.itemId} />;
  if (offer.kind === 'relic' && offer.relicId) return <RelicTip relicId={offer.relicId} />;
  if (offer.kind === 'core' && offer.coreId) return <CoreTip coreId={offer.coreId} />;
  if (offer.kind === 'imprint' && offer.imprintId) return <ImprintTip imprintId={offer.imprintId} />;
  if (offer.kind === 'unit' && offer.unit) {
    const evo = CLASSES[offer.unit.classId].evolutions[offer.unit.tier - 1];
    return (
      <div>
        <TipTitle name={evo.name} rarity={offer.rarity} sub={`${CLASSES[offer.unit.classId].name} · Stufe ${offer.unit.tier}`} />
        <div className="tip-desc">{evo.desc}</div>
        <div className="tip-desc">Rolle: {CLASSES[offer.unit.classId].role}</div>
        <div className="tip-desc">Passiv: {evo.passive}</div>
        <div className="tip-desc">
          Grundangriff: <b>{evo.basic.name}</b> – {evo.basic.desc}
        </div>
        <div className="tip-desc">Fähigkeiten: {abilityIdsFor(offer.unit.classId, offer.unit.tier).map((id) => ABILITIES[id]?.name).join(', ')}</div>
      </div>
    );
  }
  return (
    <div>
      <TipTitle name={offer.label} rarity={offer.rarity} sub={kindLabel(offer.kind)} />
      <div className="tip-desc" style={{ color: 'var(--text)' }}>{offer.desc}</div>
      {offer.kind === 'relic' && offer.relicId ? <div className="tip-desc">Plätze: {RELICS[offer.relicId]?.slotCost ?? 1}</div> : null}
    </div>
  );
}

export function RelicSlotTip({ run }: { run: RunState }) {
  return (
    <div>
      <TipTitle name="Relikte" sub={`${relicSlotsUsed(run)} / ${run.relicSlots} Plätze belegt`} />
      <div className="tip-desc">Relikte wirken auf den gesamten Run. Starke Relikte belegen mehrere Plätze.</div>
      {run.relicIds.map((id) => (
        <div className="tip-row" key={id}>
          <span>{RELICS[id]?.name ?? id}</span>
          <span>{RELICS[id]?.slotCost ?? 1}</span>
        </div>
      ))}
    </div>
  );
}

export function CoreSlotTip({ run }: { run: RunState }) {
  return (
    <div>
      <TipTitle name="Cores" sub={`${run.coreIds.length} / ${run.coreSlots} Plätze belegt`} />
      <div className="tip-desc">Cores verändern den 3×3-Beschwörungsautomaten.</div>
      {run.coreIds.map((id) => (
        <div className="tip-row" key={id}>
          <span>{CORES[id]?.name ?? id}</span>
          <span>1</span>
        </div>
      ))}
    </div>
  );
}
