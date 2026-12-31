import { gameStore, useGame } from '../../game/store';
import { Panel } from '../components';
import { RewardCard } from '../RewardCard';

export function RewardScreen() {
  const { save } = useGame();
  const run = save.run;
  if (!run) return null;
  const offers = run.rewardOffers;
  const picked = run.rewardPicked;
  const source = run.rewardSource;
  const sourceLabel =
    source === 'boss'
      ? 'Bossbelohnung'
      : source === 'elite'
        ? 'Elitebelohnung'
        : source === 'treasure'
          ? 'Schatzkammer'
          : source === 'event'
            ? 'Ereignisbelohnung'
            : source === 'secret'
              ? 'Geheime Belohnung'
              : 'Kampfbelohnung';

  return (
    <div className="screen-enter reward-screen">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">{sourceLabel}</div>
          <h1 className="screen-title">Wähle eine Belohnung</h1>
          <p className="screen-sub">
            Nur eine der Optionen kann gewählt werden. Relikte und Cores benötigen freie Plätze –
            ihre Verfügbarkeit wird direkt geprüft.
          </p>
        </div>
        <div className="row">
          {picked ? (
            <button className="btn btn-gold" onClick={() => gameStore.continueReward()}>
              Weiter zur Karte
            </button>
          ) : (
            <button className="btn btn-ghost" onClick={() => gameStore.skipReward()}>
              Belohnung überspringen
            </button>
          )}
        </div>
      </div>

      {offers.length === 0 ? (
        <Panel>
          <div className="center muted">Keine Belohnungen verfügbar.</div>
          <button className="btn btn-gold btn-block" style={{ marginTop: 10 }} onClick={() => gameStore.continueReward()}>
            Weiter
          </button>
        </Panel>
      ) : (
        <div className="reward-grid">
          {offers.map((offer) => (
            <RewardCard
              key={offer.id}
              offer={offer}
              pickedId={picked}
              onTake={() => {
                if (picked) return;
                gameStore.claimReward(offer.id);
              }}
            />
          ))}
        </div>
      )}
      <div className="tiny dim" style={{ marginTop: 12 }}>
        Hinweis: Ausrüstung, Relikte und Cores sind pro Run einzigartig. Ist ein Platz belegt oder ein
        Gegenstand bereits vorhanden, wird die Option gesperrt.
      </div>
    </div>
  );
}
