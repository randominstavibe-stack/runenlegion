import { useState } from 'react';
import { CLASSES, CORE_CLASSES } from '../../game/data/classes';
import { ABILITIES } from '../../game/data/abilities';
import { abilityIdsFor } from '../../game/data/ultimates';
import { gameStore, useGame } from '../../game/store';
import type { ClassId } from '../../game/types';
import { RARITY } from '../../game/types';
import { Icon } from '../icons';
import { UnitSprite } from '../Sprites';
import { Modal } from '../components';
import { pct } from '../format';

export function MainMenu() {
  const { save } = useGame();
  const [help, setHelp] = useState(false);
  const run = save.run;
  return (
    <div className="menu-wrap">
      <div className="menu-content">
        <Icon name="crown" className="title-rune" />
        <h1 className="game-title">
          Runenlegion
          <span>Schattenkrone</span>
        </h1>
        <p className="game-tagline">
          Beschwöre deine Legion am 3×3-Automaten, entwickle vier Klassen über je vier Stufen und
          erobere drei Gebiete – ein Run, ein Aufbau, ein Endboss.
        </p>
        <div className="menu-actions">
          <button className="btn btn-gold btn-lg" onClick={() => gameStore.setMode('classSelect')}>
            <Icon name="spark" className="icon" /> Neuer Run
          </button>
          {run ? (
            <button className="btn btn-arcane btn-lg" onClick={() => gameStore.continueRun()}>
              <Icon name="map" /> Run fortsetzen
            </button>
          ) : null}
          <button
            className="btn btn-ghost"
            onClick={() => {
              if (run && !window.confirm('Der Arena-Testkampf startet einen eigenen Run und ersetzt den aktuellen Run. Fortfahren?')) return;
              gameStore.startArenaDemo();
            }}
          >
            <Icon name="sword" /> Arena-Testkampf (4 Klassen)
          </button>
          <button className="btn btn-ghost" onClick={() => setHelp(true)}>
            Anleitung &amp; Systeme
          </button>
        </div>
        <div className="menu-meta">
          <span>
            Runs gestartet: <b>{save.meta.runsStarted}</b>
          </span>
          <span>
            Siege: <b>{save.meta.runsWon}</b>
          </span>
          <span>
            Bestes Gebiet: <b>{save.meta.bestRegion}</b>
          </span>
        </div>
        {run ? (
          <div className="small dim" style={{ marginTop: 14 }}>
            Aktiver Run: {run.roster.length} {run.roster.length === 1 ? 'Einheit' : 'Einheiten'} · Gebiet{' '}
            {run.regionId} · {run.gold} Gold
          </div>
        ) : null}
      </div>
      <Modal
        open={help}
        title="So funktioniert Runenlegion"
        onClose={() => setHelp(false)}
        wide
        actions={
          <>
            <button
              className="btn btn-danger btn-sm"
              onClick={() => {
                if (save.run && !window.confirm('Aktuellen Run wirklich löschen?')) return;
                gameStore.abandonRun();
                setHelp(false);
              }}
            >
              Run löschen
            </button>
            <button className="btn btn-gold" onClick={() => setHelp(false)}>
              Verstanden
            </button>
          </>
        }
      >
        <div className="col" style={{ gap: 12, fontSize: 13, color: 'var(--muted)' }}>
          <div>
            <b style={{ color: 'var(--gold)' }}>1 · Beschwören.</b> Jede Drehung am 3×3-Automaten
            kostet Gold. Drei gleiche Symbole auf einer der acht Linien beschwören eine Einheit.
            Mehrere Linien gleichzeitig sind möglich; gleiche Klassen auf mehreren Linien bringen
            zusätzliche Einheiten.
          </div>
          <div>
            <b style={{ color: 'var(--gold)' }}>2 · Entwickeln.</b> Opfere eine Einheit, um eine
            andere zu absorbieren: Level, Absorptionspunkte und bei genug Punkten die nächste
            Entwicklungsstufe. Jede Klasse hat vier optisch und spielmechanisch unterschiedliche
            Stufen.
          </div>
          <div>
            <b style={{ color: 'var(--gold)' }}>3 · Ausrüsten.</b> Waffe, Brustpanzer, Ring und
            Amulett pro Einheit. Klassengebundene Gegenstände sind stärker, dürfen aber nur von der
            passenden Klasse getragen werden.
          </div>
          <div>
            <b style={{ color: 'var(--gold)' }}>4 · Kämpfen.</b> Die Kämpfe laufen automatisch.
            Positionierung zählt: Die vordere Reihe fängt Angriffe ab und nimmt 15 % weniger Schaden,
            die hintere Reihe teilt 10 % mehr aus. Assassinen erreichen die gegnerische Hinterreihe.
          </div>
          <div>
            <b style={{ color: 'var(--gold)' }}>5 · Entscheiden.</b> Auf der Karte führen drei Wege
            durch zehn Schritte. Elitekämpfe, Schatzkammern, Händler, Rastplätze, Schmieden und
            Altäre bieten Risiko und Belohnung. Relikte, Cores, Imprints und Synergien formen den
            Build.
          </div>
          <div className="tiny dim">
            Tipp: Der Spielstand wird nach jeder Aktion automatisch gespeichert. Ein Run kann über
            das Hauptmenü fortgesetzt werden.
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function ClassSelect() {
  const [selected, setSelected] = useState<ClassId | null>(null);
  const chosen = selected ? CLASSES[selected] : null;

  return (
    <div className="shell screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">Charakterauswahl</div>
          <h1 className="screen-title">Wähle deine Grundklasse</h1>
          <p className="screen-sub">
            Deine Startklasse bestimmt die erste Einheit und deine Startaufstellung. Alle Klassen
            können später über den Automaten beschworen und bis zur vierten Stufe entwickelt werden.
          </p>
        </div>
        <button className="btn btn-ghost" onClick={() => gameStore.setMode('menu')}>
          Zurück
        </button>
      </div>

      <div className="class-grid">
        {CORE_CLASSES.map((id) => {
          const cls = CLASSES[id];
          const first = cls.evolutions[0];
          return (
            <button
              key={id}
              className={`card class-card ${selected === id ? 'selected' : ''}`}
              data-rarity={cls.rarity}
              onClick={() => setSelected(id)}
              aria-pressed={selected === id}
              style={{ ['--rarity' as string]: RARITY[cls.rarity].color }}
            >
              <div className="sprite-hero">
                <img
                  className="class-portrait"
                  src={`/assets/characters/${id}/tier_1/base.png`}
                  alt={cls.name}
                  draggable={false}
                />
              </div>
              <div style={{ padding: '8px 12px 10px' }}>
                <div className="row-between" style={{ marginBottom: 4 }}>
                  <b className="class-name">{cls.name}</b>
                  <span className="rarity-text">{cls.element}</span>
                </div>
                <div className="small muted" style={{ marginBottom: 8 }}>
                  {cls.role}
                </div>
                <div className="class-stats">
                  <div>
                    <span>Leben</span>
                    <b>{first.stats.hp}</b>
                  </div>
                  <div>
                    <span>Angriff</span>
                    <b>{first.stats.atk}</b>
                  </div>
                  <div>
                    <span>Verteidigung</span>
                    <b>{first.stats.def}</b>
                  </div>
                  <div>
                    <span>Tempo</span>
                    <b>{first.stats.speed.toFixed(2)}</b>
                  </div>
                  <div>
                    <span>Krit</span>
                    <b>{pct(first.stats.crit)}</b>
                  </div>
                  <div>
                    <span>Reihe</span>
                    <b>{cls.row === 'front' ? 'Vorne' : 'Hinten'}</b>
                  </div>
                </div>
                <div className="small" style={{ marginTop: 8, color: 'var(--muted)' }}>
                  {first.passive}
                </div>
                <div className="tiny dim" style={{ marginTop: 6 }}>
                  {abilityIdsFor(id, first.tier).map((a) => ABILITIES[a]?.name).join(' · ')}
                </div>
              </div>
              <div className="evo-strip">
                {cls.evolutions.map((evo) => (
                  <div className="evo" key={evo.tier}>
                    <UnitSprite classId={id} tier={evo.tier} size={38} animate={false} />
                    <b>{evo.name}</b>
                  </div>
                ))}
              </div>
            </button>
          );
        })}
      </div>

      <div className="panel" style={{ marginTop: 18 }}>
        <div className="row-between">
          <div>
            <div className="panel-title" style={{ marginBottom: 4 }}>
              {chosen ? `${chosen.name} · Entwicklungsweg` : 'Entwicklungsweg'}
            </div>
            <div className="small muted">
              {chosen
                ? `Stufe 1 startet mit ${chosen.evolutions[0].name}. Absorbiere Einheiten, um ${chosen.evolutions[3].name} zu erreichen.`
                : 'Wähle eine Klasse, um ihren vollständigen Entwicklungsweg zu sehen.'}
            </div>
          </div>
          <button
            className="btn btn-gold btn-lg"
            disabled={!selected}
            onClick={() => selected && gameStore.startRun(selected)}
          >
            Run starten <Icon name="spark" />
          </button>
        </div>
        {chosen ? (
          <div className="row" style={{ marginTop: 14, alignItems: 'stretch', flexWrap: 'nowrap', overflowX: 'auto' }}>
            {chosen.evolutions.map((evo) => (
              <div
                key={evo.tier}
                className="panel flat"
                style={{ flex: '1 0 200px', padding: 12 }}
              >
                <div className="row-between" style={{ marginBottom: 6 }}>
                  <span className="tag gold">Stufe {evo.tier}</span>
                  <span className="tiny dim">Level &amp; Absorptionspunkte</span>
                </div>
                <div style={{ display: 'grid', placeItems: 'center', padding: '4px 0 8px' }}>
                  <UnitSprite classId={chosen.id} tier={evo.tier} size={84} />
                </div>
                <b style={{ fontSize: 13 }}>{evo.name}</b>
                <div className="tiny dim" style={{ marginBottom: 6 }}>
                  {evo.title}
                </div>
                <div className="small muted">{evo.desc}</div>
                <div className="tiny" style={{ marginTop: 6, color: 'var(--gold-dim)' }}>
                  {abilityIdsFor(chosen.id, evo.tier).map((a) => ABILITIES[a]?.name).join(' · ')}
                </div>
                <div className="tiny dim" style={{ marginTop: 2 }}>
                  Grundangriff: {evo.basic.name}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
