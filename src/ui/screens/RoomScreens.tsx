import { useState } from 'react';
import { CLASSES } from '../../game/data/classes';
import { EVENTS, REGION_MAP } from '../../game/data/enemies';
import { IMPRINT_LIST } from '../../game/data/relics';
import { gameStore, useGame } from '../../game/store';
import { teamUnits } from '../../game/systems/run';
import { MAX_IMPRINTS } from '../../game/systems/progression';
import { Icon } from '../icons';
import { RarityTag, Panel } from '../components';
import { Tooltip } from '../Tooltip';
import { UnitTip } from '../Tooltips';
import { UnitPicker } from '../UnitPicker';
import { modLines } from '../format';

export function RestScreen() {
  const { save } = useGame();
  const run = save.run;
  const [selected, setSelected] = useState<string | null>(null);
  if (!run) return null;
  const team = teamUnits(run);
  const target = run.roster.find((u) => u.id === selected) ?? team[0] ?? run.roster[0];

  return (
    <div className="screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">Heilungsstätte</div>
          <h1 className="screen-title">Lagerfeuer der Legion</h1>
          <p className="screen-sub">
            Ein ruhiger Ort zwischen den Kämpfen. Heile die Gruppe oder stärke eine einzelne Einheit
            für den weiteren Weg.
          </p>
        </div>
        <button className="btn btn-ghost" onClick={() => gameStore.finishNode()}>
          Weiter zur Karte
        </button>
      </div>

      <div className="room-layout">
        <Panel title="Was möchtest du tun?" className="col" >
          <div className="row" style={{ alignItems: 'flex-start', gap: 18 }}>
            <div className="room-art"><Icon name="cross" /></div>
            <div style={{ flex: 1, minWidth: 240 }}>
              <button
                className="choice"
                disabled={run.restUsed}
                onClick={() => gameStore.rest('heal')}
              >
                <b>Gruppe ausruhen</b>
                <div className="small">Heilt alle Einheiten um 45 % ihrer maximalen Lebenspunkte. Gefallene kehren mit 45 % zurück.</div>
              </button>
              <div className="choice" style={{ cursor: 'default' }}>
                <b>Einzelne Einheit stärken</b>
                <div className="small">Gibt der gewählten Einheit +3 Absorptionspunkte (und damit ggf. die nächste Entwicklungsstufe).</div>
                <div style={{ marginTop: 8 }}>
                  <UnitPicker
                    units={run.roster}
                    value={target?.id ?? null}
                    onChange={setSelected}
                    label="Einheit zum Stärken wählen"
                    meta={(u) => `${u.absorbPoints} AP`}
                    teamIds={run.team.filter(Boolean).map((s) => s!.unitId)}
                    disabledReason={run.restUsed ? () => 'Diese Stätte wurde bereits genutzt.' : undefined}
                    renderTip={(u) => <UnitTip run={run} unitId={u.id} />}
                  />
                  <button
                    className="btn btn-sm btn-gold"
                    style={{ marginTop: 8 }}
                    disabled={run.restUsed || !target}
                    onClick={() => target && gameStore.rest('empower', target.id)}
                  >
                    Stärken
                  </button>
                </div>
              </div>
              {run.restUsed ? (
                <div className="outcome">Diese Stätte wurde bereits genutzt. Die Legion zieht weiter.</div>
              ) : null}
              <button className="btn btn-gold btn-block" style={{ marginTop: 10 }} onClick={() => gameStore.finishNode()}>
                Weiter zur Karte
              </button>
            </div>
          </div>
        </Panel>

        <Panel title="Zustand der Gruppe">
          <div className="side-team">
            {team.map((u) => (
              <Tooltip key={u.id} content={<UnitTip run={run} unitId={u.id} />}>
                <div className="side-unit">
                  <div className="side-unit-info">
                    <div className="side-unit-name">{CLASSES[u.classId].evolutions[u.tier - 1].name}</div>
                    <div className="tiny dim">Lv. {u.level} · Stufe {u.tier} · {u.absorbPoints} AP</div>
                  </div>
                  <span className="tiny">{u.hp}</span>
                </div>
              </Tooltip>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

export function ForgeScreen() {
  const { save } = useGame();
  const run = save.run;
  const [selected, setSelected] = useState<string | null>(null);
  if (!run) return null;
  const target = run.roster.find((u) => u.id === selected) ?? run.roster[0];
  const splitters = run.materials.runensplitter ?? 0;

  return (
    <div className="screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">Schmiede</div>
          <h1 className="screen-title">Esse der Runen</h1>
          <p className="screen-sub">
            Runensplitter formen Einheiten und prägen Imprints ein. Beides kostet zwei Splitter pro
            Anwendung.
          </p>
        </div>
        <div className="row">
          <span className="pill"><span className="pill-label">Splitter</span> {splitters}</span>
          <button className="btn btn-ghost" onClick={() => gameStore.finishNode()}>
            Weiter zur Karte
          </button>
        </div>
      </div>

      <div className="room-layout">
        <Panel title="Einheit wählen" className="col" >
          <UnitPicker
            units={run.roster}
            value={target?.id ?? null}
            onChange={setSelected}
            label="Einheit für die Schmiede wählen"
            meta={(u) => `Stufe ${u.tier} · ${u.absorbPoints} AP`}
            badge={(u) => <span className="tiny dim">{u.imprints.length}/3 Imprints</span>}
            teamIds={run.team.filter(Boolean).map((s) => s!.unitId)}
            disabledReason={splitters < 2 ? () => 'Nicht genug Runensplitter (2 benötigt).' : undefined}
            renderTip={(u) => <UnitTip run={run} unitId={u.id} />}
          />
        </Panel>

        <div className="col" style={{ flex: 1 }}>
          <Panel title="Bearbeiten">
            <div className="row">
              <div className="room-art"><Icon name="hammer" /></div>
              <div className="col" style={{ flex: 1, minWidth: 220 }}>
                <button
                  className="choice"
                  disabled={!target || splitters < 2}
                  onClick={() => target && gameStore.forge('upgrade', target.id)}
                >
                  <b>Einheit härten — 2 Splitter</b>
                  <div className="small">+4 Absorptionspunkte für {target ? CLASSES[target.classId].evolutions[target.tier - 1].name : 'die Einheit'}. Kann die nächste Entwicklungsstufe freischalten.</div>
                </button>
                <button
                  className="choice"
                  disabled={!target || splitters < 2 || (target?.imprints.length ?? 3) >= MAX_IMPRINTS}
                  onClick={() => target && gameStore.forge('imprint', target.id)}
                >
                  <b>Imprint einprägen — 2 Splitter</b>
                  <div className="small">
                    {target && target.imprints.length >= MAX_IMPRINTS
                      ? 'Alle Imprint-Plätze sind belegt.'
                      : 'Erhält einen zufälligen neuen Imprint (maximal 3 pro Einheit).'}
                  </div>
                </button>
                {splitters < 2 ? <div className="small bad">Nicht genug Runensplitter.</div> : null}
              </div>
            </div>
          </Panel>
          <Panel title="Imprints der Einheit">
            {target?.imprints.length ? (
              <div className="col" style={{ gap: 6 }}>
                {target.imprints.map((id) => {
                  const imp = IMPRINT_LIST.find((i) => i.id === id);
                  return (
                    <div key={id} className="row-between small">
                      <span>{imp?.name}</span>
                      <span className="tiny dim">{modLines(imp?.stats).map((m) => `${m.label} ${m.value}`).join(' · ')}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="small muted">Noch keine Imprints.</div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

export function AltarScreen() {
  const { save } = useGame();
  const run = save.run;
  if (!run) return null;
  return (
    <div className="screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">Mystischer Altar</div>
          <h1 className="screen-title">Der schwarze Altar</h1>
          <p className="screen-sub">
            Ein Splitter der Schattenkrone schwebt über schwarzem Stein. Er nimmt Gold oder Blut –
            und gibt Imprints zurück.
          </p>
        </div>
        <button className="btn btn-ghost" onClick={() => gameStore.finishNode()}>
          Weiter zur Karte
        </button>
      </div>

      <div className="room-layout">
        <Panel className="col">
          <div className="row">
            <div className="room-art"><Icon name="crystal" /></div>
            <div className="col" style={{ flex: 1, minWidth: 260 }}>
              <button className="choice" disabled={run.altarUsed} onClick={() => gameStore.altar('blood')}>
                <b>Blutopfer</b>
                <div className="small">Alle Einheiten verlieren 15 % Leben. Dafür: 2 Runensplitter und ein zufälliger Imprint.</div>
              </button>
              <button className="choice" disabled={run.altarUsed || run.gold < 60} onClick={() => gameStore.altar('gold')}>
                <b>Goldopfer — 60 Gold</b>
                <div className="small">Der Altar gibt dir einen zufälligen Imprint. {run.gold < 60 ? 'Nicht genug Gold.' : ''}</div>
              </button>
              {run.altarUsed ? <div className="outcome">Der Altar hat seine Gabe bereits gewährt. Die Legion zieht weiter.</div> : null}
            </div>
          </div>
        </Panel>
        <Panel title="Deine Imprint-Vorräte">
          {run.imprintInventory.length === 0 ? (
            <div className="small muted">Keine unzugewiesenen Imprints. Imprints lassen sich im Inventar auf Einheiten anwenden.</div>
          ) : (
            <div className="col" style={{ gap: 5 }}>
              {run.imprintInventory.map((id, i) => {
                const imp = IMPRINT_LIST.find((x) => x.id === id);
                return (
                  <div key={`${id}-${i}`} className="row-between small">
                    <span>{imp?.name}</span>
                    <RarityTag rarity={imp?.rarity ?? 'common'} />
                  </div>
                );
              })}
            </div>
          )}
          <div className="hr" />
          <div className="small muted">Imprints werden im Inventar zugewiesen (max. 3 pro Einheit).</div>
        </Panel>
      </div>
    </div>
  );
}

export function EventScreen() {
  const { save } = useGame();
  const run = save.run;
  if (!run || !run.eventId) return null;
  const event = EVENTS[run.eventId];
  if (!event) return <div className="panel">Ereignis nicht gefunden.</div>;
  const region = REGION_MAP[run.regionId];
  const chosen = !!run.eventOutcome;

  return (
    <div className="screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">Ereignis · {region?.name}</div>
          <h1 className="screen-title">{event.title}</h1>
          <p className="screen-sub">Deine Entscheidung verändert den Run. Es gibt kein Zurück.</p>
        </div>
      </div>

      <div className="room-layout">
        <Panel className="col" >
          <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
            <div className="room-art"><Icon name={event.icon as never} /></div>
            <div style={{ flex: 1, minWidth: 250 }}>
              <p className="small" style={{ color: 'var(--ink)', fontSize: 13 }}>{event.intro}</p>
              <div className="hr" />
              {event.choices.map((choice, i) => {
                const locked = !!choice.requires?.gold && run.gold < choice.requires.gold;
                return (
                  <button
                    key={i}
                    className="choice"
                    disabled={chosen || locked}
                    onClick={() => gameStore.eventChoice(i)}
                  >
                    <b>{choice.label}</b>
                    <div className="small">{choice.hint}{locked ? ' — zu wenig Gold.' : ''}</div>
                  </button>
                );
              })}
              {run.eventOutcome ? (
                <>
                  <div className="outcome">{run.eventOutcome}</div>
                  <button className="btn btn-gold btn-block" onClick={() => gameStore.finishNode()}>
                    Weiter zur Karte
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </Panel>
        <Panel title="Deine Lage">
          <div className="row-between small"><span className="muted">Gold</span><b className="gold">{run.gold}</b></div>
          <div className="row-between small"><span className="muted">Splitter</span><b>{run.materials.runensplitter ?? 0}</b></div>
          <div className="row-between small"><span className="muted">Gruppe</span><b>{run.team.filter(Boolean).length} / {run.teamSize}</b></div>
          <div className="hr" />
          <div className="small muted">
            Relikte: {run.relicIds.length} · Cores: {run.coreIds.length} · Imprints im Vorrat: {run.imprintInventory.length}
          </div>
          <div className="small muted" style={{ marginTop: 8 }}>
            Tipp: Entscheidungen mit Lebensverlust können eine Einheit kampfunfähig machen – die
            Heilungsstätte ist oft nur einen Weg entfernt.
          </div>
        </Panel>
      </div>
    </div>
  );
}
