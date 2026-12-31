import { useEffect, type CSSProperties } from 'react';
import { CLASSES } from '../../game/data/classes';
import { ENEMIES, REGION_MAP } from '../../game/data/enemies';
import { CORES, RELICS } from '../../game/data/relics';
import { gameStore, useGame } from '../../game/store';
import { NODE_INFO } from '../../game/systems/map';
import { maxHpOf, regionMap as regionMapOf, spinPrice, teamUnits } from '../../game/systems/run';
import { computeSynergies } from '../../game/systems/stats';
import type { MapNode, Screen } from '../../game/types';
import { BOARD_HEIGHT, BOARD_WIDTH, STACKED_NODE, boardHeight, positionOf } from '../mapLayout';
import { useMapLayout } from '../useMapLayout';
import { Icon, NodeIcon } from '../icons';
import { UnitSprite } from '../Sprites';
import { HpBar, Panel } from '../components';
import { Tooltip } from '../Tooltip';
import { CoreTip, NodeTip, RelicTip, UnitTip } from '../Tooltips';

export function MapScreen() {
  const { save } = useGame();
  const run = save.run;
  const { ref: boardRef, mode, scale } = useMapLayout<HTMLDivElement>();

  // Ein alter Spielstand kann auf der Karte liegen, obwohl die Begegnung noch
  // offen ist (früher konnte die Navigation den laufenden Kampf überdecken).
  // Dann zurück in den tatsächlichen Raum springen, statt eine tote Karte zu zeigen.
  useEffect(() => {
    if (!run || !run.currentNodeId || run.nodeResolved || run.screen !== 'map') return;
    if (run.activeCombat) {
      gameStore.setScreen('combat');
      return;
    }
    if (run.rewardOffers.length > 0) {
      gameStore.setScreen('reward');
      return;
    }
    if (run.chest) {
      gameStore.setScreen('treasure');
      return;
    }
    if (run.shopOffers.length > 0) {
      gameStore.setScreen('shop');
      return;
    }
    if (run.eventId) {
      gameStore.setScreen('event');
      return;
    }
    const node = regionMapOf(run).nodes.find((n) => n.id === run.currentNodeId);
    if (node && (node.type === 'rest' || node.type === 'forge' || node.type === 'altar')) {
      gameStore.setScreen(node.type as Screen);
    }
  }, [run]);

  if (!run) return null;
  const map = regionMapOf(run);
  const boardStyle = {
    height: boardHeight(map.columns, mode),
    ['--map-node' as string]: `${STACKED_NODE}px`,
    ...(mode === 'fit'
      ? { width: BOARD_WIDTH, transform: `scale(${scale})`, transformOrigin: 'top left' }
      : {}),
  } as CSSProperties;
  const region = REGION_MAP[run.regionId];
  const team = teamUnits(run);
  const synergies = computeSynergies(team);
  const activeSynergies = synergies.filter((s) => s.tier);
  const boss = ENEMIES[region?.bossId ?? ''];
  // Ein Eigentümer für die Geometrie: breit, verkleinert oder senkrecht.
  const stacked = mode === 'stacked';
  const posOf = (node: MapNode) => positionOf(node, map.columns, mode);

  const stateOf = (node: MapNode): 'available' | 'visited' | 'current' | 'locked' => {
    if (node.visited) return 'visited';
    if (run.currentNodeId === node.id && !run.nodeResolved) return 'current';
    if (run.available.includes(node.id)) return 'available';
    return 'locked';
  };

  return (
    <div className="screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">{region?.subtitle} · Schritt {run.depth + 1} von 10</div>
          <h1 className="screen-title">{region?.name}</h1>
          <p className="screen-sub">{region?.desc}</p>
        </div>
        <div className="row">
          <button className="btn btn-gold" onClick={() => gameStore.setScreen('slot')}>
            <Icon name="spark" /> Beschwören · {spinPrice(run)} Gold
          </button>
        </div>
      </div>

      <div className="map-layout">
        <Panel title="Wähle deinen Weg" actions={<span className="tiny dim">Nur verbundene Knoten sind erreichbar</span>}>
          <div className={`map-scroll${stacked ? ' is-compact' : ''}`} ref={boardRef}>
            <div style={mode === 'fit' ? { width: BOARD_WIDTH * scale, height: BOARD_HEIGHT * scale } : undefined}>
              <div className={`map-board${stacked ? ' is-compact' : ''}${mode === 'fit' ? ' is-fit' : ''}`} style={boardStyle}>
                <svg className="map-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  {map.nodes.flatMap((node) =>
                    node.next.map((nextId) => {
                      const next = map.nodes.find((n) => n.id === nextId);
                      if (!next) return null;
                      const reachable = run.available.includes(next.id) || node.visited;
                      const current = run.currentNodeId === node.id && !run.nodeResolved;
                      const fromHere = current || node.visited;
                      const lit = fromHere && (next.visited || run.available.includes(next.id));
                      const from = posOf(node);
                      const to = posOf(next);
                      return (
                        <line
                          key={`${node.id}-${nextId}`}
                          x1={from.left}
                          y1={from.top}
                          x2={to.left}
                          y2={to.top}
                          stroke={lit ? 'rgba(255,223,159,1)' : reachable ? 'rgba(240,196,106,0.55)' : 'rgba(160,134,86,0.42)'}
                          strokeWidth={lit ? 2 : 1.2}
                          strokeDasharray={next.visited || node.visited ? undefined : '3 3'}
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    }),
                  )}
                </svg>
                {map.nodes.map((node) => {
                  const state = stateOf(node);
                  const info = NODE_INFO[node.type];
                  const spot = posOf(node);
                  return (
                    <div
                      key={node.id}
                      style={{
                        position: 'absolute',
                        left: `${spot.left}%`,
                        top: `${spot.top}%`,
                        transform: 'translate(-50%, -50%)',
                        zIndex: 2,
                      }}
                    >
                      <Tooltip content={<NodeTip node={node} regionId={run.regionId} />}>
                        <button
                          className={`map-node ${node.type === 'boss' ? 'boss' : ''}`}
                          data-state={state}
                          disabled={state !== 'available'}
                          onClick={() => gameStore.enterNode(node.id)}
                          aria-label={`${info.label} in Schritt ${node.depth + 1}`}
                        >
                          <NodeIcon name={node.type} />
                          {state === 'visited' ? (
                            <span className="node-dot" style={{ background: '#6e9a7c' }} />
                          ) : null}
                          {state === 'current' ? (
                            <span className="node-dot" style={{ background: '#ffd76a', boxShadow: '0 0 8px #ffd76a' }} />
                          ) : null}
                        </button>
                      </Tooltip>
                      <div className="node-lane-label" style={{ left: '50%', transform: 'translateX(-50%)', textAlign: 'center' }}>
                        {state === 'available' ? info.label : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="map-legend">
            <span><i className="legend-swatch" style={{ background: '#d3a044', borderColor: 'var(--gold)' }} /> Wählbar</span>
            <span><i className="legend-swatch" style={{ background: '#182010', borderColor: '#4a6a2a' }} /> Besucht</span>
            <span><i className="legend-swatch" style={{ background: '#1a140c', borderColor: 'var(--line)' }} /> Gesperrt</span>
            <span style={{ marginLeft: 'auto' }}>Boss: {boss?.name}</span>
          </div>
        </Panel>

        <div className="map-side">
          <Panel title="Deine Legion" className="map-team">
            <div className="side-team">
              {team.map((unit) => {
                const cls = CLASSES[unit.classId];
                const hp = Math.min(unit.hp, maxHpOf(run, unit));
                const max = maxHpOf(run, unit);
                return (
                  <Tooltip key={unit.id} content={<UnitTip run={run} unitId={unit.id} />}>
                    <div className="side-unit">
                      <UnitSprite classId={unit.classId} tier={unit.tier} size={34} animate={false} />
                      <div className="side-unit-info">
                        <div className="side-unit-name">
                          {cls.evolutions[unit.tier - 1].name}
                          <span className="tiny dim"> · Lv. {unit.level}</span>
                        </div>
                        <HpBar value={hp} max={max} thin label="" showNumbers={false} />
                      </div>
                      <span className="tiny dim">{Math.max(0, Math.round((hp / max) * 100))} %</span>
                    </div>
                  </Tooltip>
                );
              })}
              {team.length === 0 ? <div className="small muted">Keine Einheiten in der Gruppe.</div> : null}
            </div>
            <div className="map-synergies">
              <div className="hr" />
              <div className="row-between">
                <span className="tiny dim">Synergien</span>
                <button className="btn btn-sm btn-ghost" onClick={() => gameStore.setScreen('team')}>
                  Aufstellung
                </button>
              </div>
              {activeSynergies.length === 0 ? (
                <div className="small dim" style={{ marginTop: 6 }}>Keine aktive Synergie.</div>
              ) : (
                activeSynergies.map((s) => (
                  <div key={s.def.id} className="small" style={{ marginTop: 4 }}>
                    <span className="gold">{s.def.icon} {s.def.name}</span>{' '}
                    <span className="dim">({s.count})</span> – {s.tier?.desc}
                  </div>
                ))
              )}
            </div>
          </Panel>

          <Panel title="Ausrüstung des Runs" className="map-equipment">
            <div className="row-between">
              <span className="tiny dim">Relikte {run.relicIds.length}</span>
              <span className="tiny dim">Cores {run.coreIds.length}</span>
            </div>
            <div className="relic-mini" style={{ marginTop: 8 }}>
              {run.relicIds.map((id) => (
                <Tooltip key={id} content={<RelicTip relicId={id} />}>
                  <span className="mini-icon"><Icon name={(RELICS[id]?.icon ?? 'crown') as never} /></span>
                </Tooltip>
              ))}
              {run.coreIds.map((id) => (
                <Tooltip key={id} content={<CoreTip coreId={id} />}>
                  <span className="mini-icon"><Icon name={(CORES[id]?.icon ?? 'prism') as never} /></span>
                </Tooltip>
              ))}
            </div>
            <div className="hr" />
            <div className="row-between small">
              <span className="muted">Gold</span>
              <b className="gold">{run.gold}</b>
            </div>
            <div className="row-between small">
              <span className="muted">Drehkosten</span>
              <b>{spinPrice(run)}</b>
            </div>
            <div className="row-between small">
              <span className="muted">Runensplitter</span>
              <b>{run.materials.runensplitter ?? 0}</b>
            </div>
          </Panel>

          <div className="boss-banner">
            <Icon name="skull" />
            <span>Gebietsboss: {boss?.name ?? 'Unbekannt'}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
