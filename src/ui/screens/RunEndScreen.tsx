import { CLASSES } from '../../game/data/classes';
import { REGIONS } from '../../game/data/enemies';
import { gameStore, useGame } from '../../game/store';
import { Icon } from '../icons';
import { UnitSprite } from '../Sprites';
import { Panel } from '../components';

export function RunEndScreen() {
  const { save } = useGame();
  const run = save.run;
  if (!run) return null;
  const victory = run.finished === 'victory';
  const region = REGIONS.find((r) => r.id === run.regionId);

  return (
    <div className="screen-enter end-wrap">
      <div>
        <div className="screen-kicker">{victory ? 'Run abgeschlossen' : 'Run beendet'}</div>
        <h1 className={`end-title ${victory ? '' : 'defeat'}`}>
          {victory ? 'Die Schattenkrone zerbricht' : 'Die Legion ist gefallen'}
        </h1>
        <p className="screen-sub center" style={{ margin: '0 auto' }}>
          {victory
            ? 'Drei Gebiete, drei Bosse – die Legion hat ihren Weg bis zum Ende gekämpft.'
            : `Der Run endete in ${region?.name ?? 'der Wildnis'}. Neue Beschwörungen, neue Builds, neuer Versuch.`}
        </p>

        <div className="end-stats">
          <div className="end-stat"><b>{run.regionCleared}</b><span>Gebiete</span></div>
          <div className="end-stat"><b>{run.stats.battlesWon}</b><span>Siege</span></div>
          <div className="end-stat"><b>{run.stats.elitesWon}</b><span>Eliten</span></div>
          <div className="end-stat"><b>{run.stats.bossesWon}</b><span>Bosse</span></div>
          <div className="end-stat"><b>{run.stats.unitsAbsorbed}</b><span>Absorptionen</span></div>
          <div className="end-stat"><b>{Math.round(run.stats.goldEarned)}</b><span>Gold verdient</span></div>
          <div className="end-stat"><b>{Math.round(run.stats.damageDealt)}</b><span>Schaden</span></div>
        </div>

        <Panel title="Letzte Legion" className="flat" >
          <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap', gap: 10 }}>
            {run.roster.map((u) => (
              <div key={u.id} className="col" style={{ alignItems: 'center', width: 90 }}>
                <UnitSprite classId={u.classId} tier={u.tier} size={64} animate={false} />
                <span className="tiny center">{CLASSES[u.classId].evolutions[u.tier - 1].name}</span>
                <span className="tiny dim">Lv. {u.level} · Stufe {u.tier}</span>
              </div>
            ))}
          </div>
        </Panel>

        <div className="row" style={{ justifyContent: 'center', marginTop: 20 }}>
          <button className="btn btn-gold btn-lg" onClick={() => gameStore.setMode('classSelect')}>
            <Icon name="spark" /> Neuer Run
          </button>
          <button className="btn btn-ghost" onClick={() => gameStore.setMode('menu')}>
            Hauptmenü
          </button>
        </div>
        <div className="small dim" style={{ marginTop: 14 }}>
          Meta: {save.meta.runsStarted} Runs gestartet · {save.meta.runsWon} gewonnen · bestes Gebiet {save.meta.bestRegion}
        </div>
      </div>
    </div>
  );
}
