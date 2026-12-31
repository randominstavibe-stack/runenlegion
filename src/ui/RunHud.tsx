import { useState } from 'react';
import { CLASSES } from '../game/data/classes';
import { CORES, RELICS } from '../game/data/relics';
import { REGION_MAP } from '../game/data/enemies';
import { gameStore, useGame } from '../game/store';
import { relicSlotsUsed, teamUnits, maxHpOf } from '../game/systems/run';
import { Icon } from './icons';
import { RUN_NAV, isRunNavigable } from './runNav';
import { Modal, HpBar } from './components';
import { Tooltip } from './Tooltip';
import { CoreTip, RelicTip } from './Tooltips';

export function RunHud({ showNav = true }: { showNav?: boolean }) {
  const { save, ui } = useGame();
  const run = save.run;
  const [menu, setMenu] = useState(false);
  const [dev, setDev] = useState(false);
  if (!run) return null;
  const region = REGION_MAP[run.regionId];
  const active = teamUnits(run);
  const current = gameStore.currentScreen();
  // In Räumen mit Auswahl (Belohnung, Truhe, Händler, Ereignis, Rast, Schmiede, Altar)
  // bleibt die Navigation gesperrt, damit kein Raum verlassen oder doppelt betreten wird.
  const navigable = isRunNavigable(run);
  const actions = (
    <>
      <button className="nav-btn" onClick={() => setDev(true)} title="Interner Testmodus">
        Test
      </button>
      <button className="nav-btn" onClick={() => setMenu(true)}>
        Menü
      </button>
    </>
  );

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <Icon name="crown" className="brand-mark" />
            <div>
              <div className="brand-name">Runenlegion</div>
              <div className="brand-sub">Schattenkrone</div>
            </div>
          </div>

          <div className="hud">
            <Tooltip
              content={
                <div>
                  <b>{region?.name}</b>
                  <div className="tip-desc">{region?.desc}</div>
                  <div className="tip-row">
                    <span>Fortschritt</span>
                    <span>Schritt {run.depth + 1} / 10</span>
                  </div>
                </div>
              }
            >
              <span className="pill">
                <span className="pill-label">Gebiet</span> {run.regionId} · {region?.name}
              </span>
            </Tooltip>
            <span className="pill goldpill">
              <Icon name="coin" className="icon" /> {run.gold}
            </span>
            <Tooltip content={<div><b>Runensplitter</b><div className="tip-desc">Ressource für die Schmiede.</div></div>}>
              <span className="pill">
                <span className="pill-label">Splitter</span> {run.materials.runensplitter ?? 0}
              </span>
            </Tooltip>
            <Tooltip content={<div><b>Gruppe</b><div className="tip-desc">Aktive Einheiten und ihre Lebenspunkte.</div>{active.map((u) => <div className="tip-row" key={u.id}><span>{CLASSES[u.classId].evolutions[u.tier - 1].name}</span><span>{u.hp} / {maxHpOf(run, u)}</span></div>)}</div>}>
              <span className="pill">
                <span className="pill-label">Gruppe</span> {active.length} / {run.teamSize}
              </span>
            </Tooltip>
            <Tooltip content={<RelicSlotList />}>
              <span className="pill">
                <span className="pill-label">Relikte</span> {relicSlotsUsed(run)} / {run.relicSlots}
              </span>
            </Tooltip>
            <span className="pill">
              <span className="pill-label">Cores</span> {run.coreIds.length} / {run.coreSlots}
            </span>
          </div>

          {showNav ? (
            <nav className="nav" aria-label="Spielnavigation">
              {RUN_NAV.map((item) => {
                const blocked = !navigable;
                return (
                  <button
                    key={item.screen}
                    className={`nav-btn ${current === item.screen ? 'active' : ''}`}
                    onClick={() => gameStore.setScreen(item.screen)}
                    disabled={blocked}
                    title={blocked ? 'Schließe zuerst den aktuellen Raum ab.' : undefined}
                  >
                    <Icon name={item.icon} /> {item.label}
                  </button>
                );
              })}
              {run.activeCombat ? (
                <button className={`nav-btn ${current === 'combat' ? 'active' : ''}`} onClick={() => gameStore.setScreen('combat')}>
                  <Icon name="skull" /> Kampf
                </button>
              ) : null}
              {actions}
            </nav>
          ) : (
            <div className="topbar-actions">{actions}</div>
          )}
        </div>
      </header>

      <Modal open={menu} title="Run-Menü" onClose={() => setMenu(false)}>
        <p className="small muted">
          Der Spielstand wird automatisch nach jeder Aktion gespeichert. Du kannst jederzeit ins
          Hauptmenü wechseln und den Run später fortsetzen.
        </p>
        <div className="col" style={{ marginTop: 14 }}>
          <button className="btn btn-ghost btn-block" onClick={() => { setMenu(false); gameStore.setMode('menu'); }}>
            Zum Hauptmenü (Run bleibt gespeichert)
          </button>
          <button
            className="btn btn-danger btn-block"
            onClick={() => {
              if (!window.confirm('Aktuellen Run endgültig aufgeben und löschen?')) return;
              gameStore.abandonRun();
              setMenu(false);
            }}
          >
            Run aufgeben und löschen
          </button>
        </div>
        <div style={{ marginTop: 16 }}>
          <div className="panel-title" style={{ fontSize: 12 }}>Aktive Einheiten</div>
          <div className="side-team">
            {active.map((u) => (
              <div className="side-unit" key={u.id}>
                <div style={{ flex: 1 }}>
                  <div className="side-unit-name">
                    {CLASSES[u.classId].evolutions[u.tier - 1].name}
                    <span className="tiny dim"> · Lv. {u.level}</span>
                  </div>
                  <HpBar value={u.hp} max={maxHpOf(run, u)} thin label="" showNumbers={false} />
                </div>
                <span className="tiny dim">{Math.round((u.hp / maxHpOf(run, u)) * 100)} %</span>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      <Modal open={dev} title="Testmodus (Balancing)" onClose={() => setDev(false)}>
        <p className="small muted">
          Nur für interne Tests. Diese Aktionen verändern den aktuellen Run dauerhaft und sind
          bewusst hinter einem eigenen Dialog verborgen.
        </p>
        <div className="dev-panel" style={{ marginTop: 12 }}>
          <button className="btn btn-sm btn-ghost" onClick={() => gameStore.dev('gold')}>+500 Gold</button>
          <button className="btn btn-sm btn-ghost" onClick={() => gameStore.dev('units')}>4 Einheiten</button>
          <button className="btn btn-sm btn-ghost" onClick={() => gameStore.dev('items')}>Ausrüstung</button>
          <button className="btn btn-sm btn-ghost" onClick={() => gameStore.dev('relics')}>Relikte</button>
          <button className="btn btn-sm btn-ghost" onClick={() => gameStore.dev('cores')}>Cores</button>
          <button className="btn btn-sm btn-ghost" onClick={() => gameStore.dev('spins')}>+200 Gold</button>
        </div>
        <div className="tiny dim" style={{ marginTop: 12 }}>
          Tipp: Für einen schnellen Boss-Test einfach Karte → Elite/Boss wählen. Der Run bleibt
          dabei normal spielbar.
        </div>
      </Modal>
      {ui.showDevPanel ? null : null}
    </>
  );
}

function RelicSlotList() {
  const { save } = useGame();
  const run = save.run;
  if (!run) return null;
  return (
    <div>
      <b>Relikte</b>
      <div className="tip-sub">{relicSlotsUsed(run)} / {run.relicSlots} Plätze belegt</div>
      {run.relicIds.length === 0 ? <div className="tip-desc">Noch keine Relikte.</div> : null}
      {run.relicIds.map((id) => (
        <div className="tip-row" key={id}>
          <span>{RELICS[id]?.name}</span>
          <span>{RELICS[id]?.slotCost}</span>
        </div>
      ))}
      <div className="tip-heading">Cores</div>
      {run.coreIds.map((id) => (
        <div className="tip-row" key={id}>
          <span>{CORES[id]?.name}</span>
          <span>1</span>
        </div>
      ))}
    </div>
  );
}

export function RelicStrip({ variant = 'relic' }: { variant?: 'relic' | 'core' }) {
  const { save } = useGame();
  const run = save.run;
  if (!run) return null;
  const ids = variant === 'relic' ? run.relicIds : run.coreIds;
  const defs = variant === 'relic' ? RELICS : CORES;
  return (
    <div className="relic-mini">
      {ids.length === 0 ? <span className="tiny dim">Keine</span> : null}
      {ids.map((id) => {
        const def = defs[id];
        if (!def) return null;
        return (
          <Tooltip key={id} content={variant === 'relic' ? <RelicTip relicId={id} /> : <CoreTip coreId={id} />}>
            <span className="mini-icon">
              <Icon name={def.icon as never} />
            </span>
          </Tooltip>
        );
      })}
    </div>
  );
}
