import { useEffect, useRef, useState } from 'react';
import { gameStore, useGame } from '../../game/store';
import { RARITY } from '../../game/types';
import { Icon } from '../icons';
import { Chest } from '../Chest';
import { RarityTag } from '../components';
import { RewardCard } from '../RewardCard';

type Phase = 'idle' | 'awake' | 'unlocked' | 'open';

export function TreasureScreen() {
  const { save } = useGame();
  const run = save.run;
  const [phase, setPhase] = useState<Phase>('idle');
  const [sparks, setSparks] = useState<{ id: number; dx: number; dy: number }[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    return () => {
      timers.current.forEach(clearTimeout);
    };
  }, []);

  if (!run || !run.chest) return null;
  const chest = run.chest;
  const color = RARITY[chest.rarity].color;
  const opened = chest.opened;
  const displayPhase: Phase = opened ? 'open' : phase;
  const offers = run.rewardOffers;

  const openChest = () => {
    if (phase !== 'idle' || opened) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setPhase('awake');
    setSparks(Array.from({ length: 10 }).map((_, i) => ({ id: i, dx: (Math.random() - 0.5) * 220, dy: -60 - Math.random() * 90 })));
    if (reduced) {
      setPhase('open');
      gameStore.openTreasure();
      return;
    }
    timers.current.push(setTimeout(() => setPhase('unlocked'), 900));
    timers.current.push(setTimeout(() => {
      setPhase('open');
      gameStore.openTreasure();
    }, 1700));
  };

  return (
    <div className="screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">Schatzkammer</div>
          <h1 className="screen-title">Die verschlossene Truhe</h1>
          <p className="screen-sub">
            Das Licht im Inneren verrät die höchste Seltenheit des Inhalts. Die Beute steht bereits
            fest – sie wird beim Öffnen nicht neu ausgewürfelt.
          </p>
        </div>
      </div>

      <div className={`treasure-stage ${displayPhase === 'open' ? 'open' : ''}`} style={{ ['--chest-color' as string]: color }}>
        <div className="chest-glow" />
        <div className="treasure-badge">
          <RarityTag rarity={chest.rarity} />
        </div>
        {sparks.map((s) => (
          <span
            key={s.id}
            className="spark"
            style={{ left: '50%', top: '55%', ['--dx' as string]: `${s.dx}px`, ['--dy' as string]: `${s.dy}px` }}
          />
        ))}
        <Chest state={displayPhase} color={color} />
        <div className="treasure-caption">
          {displayPhase === 'idle'
            ? 'Die Runen sind erloschen. Öffne die Truhe.'
            : displayPhase === 'awake'
              ? 'Die Runen erwachen, das Schloss leuchtet…'
              : displayPhase === 'unlocked'
                ? 'Das Schloss fällt. Der Deckel schwingt auf…'
                : `Seltenheit des Inhalts: ${RARITY[chest.rarity].label}`}
        </div>
      </div>

      {!opened ? (
        <div className="center" style={{ marginTop: 16 }}>
          <button className="btn btn-gold btn-lg" onClick={openChest} disabled={phase !== 'idle'}>
            <Icon name="chest" /> Truhe öffnen
          </button>
        </div>
      ) : (
        <div style={{ marginTop: 18 }}>
          <div className="row-between" style={{ marginBottom: 10 }}>
            <h2 style={{ fontSize: 19, color: 'var(--gold)' }}>Inhalt der Truhe</h2>
            <span className="small muted">Wähle eine Belohnung – oder überspringe.</span>
          </div>
          <div className="reward-grid">
            {offers.map((offer) => (
              <RewardCard key={offer.id} offer={offer} onTake={() => gameStore.claimTreasure(offer.id)} />
            ))}
          </div>
          <div className="center" style={{ marginTop: 12 }}>
            <button className="btn btn-ghost" onClick={() => gameStore.finishNode()}>
              Alles liegen lassen und weiterziehen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
