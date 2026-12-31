import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ALL_CLASSES, CLASSES, SUPPORT_CLASSES } from '../../game/data/classes';
import { CORES } from '../../game/data/relics';
import { gameStore, useGame } from '../../game/store';
import {
  RARITY,
  RARITY_ORDER,
  normalizeRarity,
  rarityRank,
  type Rarity,
  type RunState,
} from '../../game/types';
import { automatonTierCap, PAYLINES, WILD, type SlotSymbol } from '../../game/systems/slot';
import { canSpin, spinPrice, teamUnits } from '../../game/systems/run';
import { Icon, ClassEmblem } from '../icons';
import { LastWinPanel } from './LastWinPanel';
import { slotWinEffect } from '../slotWinEffect';
import { Panel, RarityTag } from '../components';
import { Tooltip } from '../Tooltip';
import { CoreTip } from '../Tooltips';

const PLACEHOLDER = [
  ['warrior', 'mage', 'assassin'],
  ['ranger', 'warrior', 'mage'],
  ['assassin', 'ranger', 'warrior'],
] as const;

/** Partikel um das Gehäuse; die Anzahl wächst mit Seltenheit und High-Lines. */
const MACHINE_PARTICLES = [
  { x: '2%', y: '20%', delay: '0s', duration: '3.8s', size: 4, drift: 8, rise: 34 },
  { x: '5%', y: '32%', delay: '0.5s', duration: '4.4s', size: 3, drift: 6, rise: 42 },
  { x: '1%', y: '46%', delay: '1.1s', duration: '4.1s', size: 5, drift: 11, rise: 38 },
  { x: '7%', y: '61%', delay: '1.7s', duration: '5.2s', size: 3, drift: 5, rise: 46 },
  { x: '3%', y: '74%', delay: '0.8s', duration: '4.7s', size: 4, drift: 9, rise: 32 },
  { x: '9%', y: '86%', delay: '2.2s', duration: '5.5s', size: 2, drift: 7, rise: 40 },
  { x: '13%', y: '15%', delay: '1.3s', duration: '4.9s', size: 3, drift: 4, rise: 30 },
  { x: '10%', y: '55%', delay: '2.8s', duration: '4.2s', size: 4, drift: 10, rise: 44 },
  { x: '16%', y: '70%', delay: '0.3s', duration: '5.8s', size: 2, drift: 6, rise: 36 },
  { x: '4%', y: '92%', delay: '3.2s', duration: '4.6s', size: 3, drift: 8, rise: 50 },
  { x: '86%', y: '22%', delay: '1s', duration: '4.3s', size: 4, drift: -7, rise: 38 },
  { x: '91%', y: '34%', delay: '0.2s', duration: '5.1s', size: 3, drift: -9, rise: 44 },
  { x: '97%', y: '47%', delay: '1.6s', duration: '4.8s', size: 5, drift: -6, rise: 32 },
  { x: '93%', y: '63%', delay: '2.4s', duration: '4s', size: 3, drift: -11, rise: 40 },
  { x: '88%', y: '77%', delay: '0.7s', duration: '5.4s', size: 4, drift: -5, rise: 46 },
  { x: '95%', y: '89%', delay: '1.9s', duration: '4.5s', size: 2, drift: -8, rise: 34 },
  { x: '82%', y: '14%', delay: '2.7s', duration: '5.2s', size: 3, drift: -10, rise: 42 },
  { x: '78%', y: '58%', delay: '0.4s', duration: '4.1s', size: 4, drift: -4, rise: 48 },
  { x: '84%', y: '72%', delay: '3s', duration: '5s', size: 2, drift: -7, rise: 36 },
  { x: '90%', y: '94%', delay: '1.4s', duration: '4.9s', size: 3, drift: -6, rise: 50 },
  { x: '23%', y: '3%', delay: '0.9s', duration: '4.6s', size: 3, drift: 5, rise: 28 },
  { x: '43%', y: '1%', delay: '2.1s', duration: '5.6s', size: 2, drift: -4, rise: 30 },
  { x: '61%', y: '4%', delay: '1.2s', duration: '4.4s', size: 4, drift: 7, rise: 32 },
  { x: '79%', y: '2%', delay: '3.4s', duration: '5.3s', size: 3, drift: -5, rise: 28 },
  { x: '32%', y: '96%', delay: '0.6s', duration: '5s', size: 2, drift: 8, rise: 44 },
  { x: '54%', y: '98%', delay: '2.5s', duration: '4.7s', size: 4, drift: -3, rise: 46 },
  { x: '70%', y: '93%', delay: '1.8s', duration: '5.7s', size: 2, drift: 5, rise: 42 },
  { x: '19%', y: '42%', delay: '3.1s', duration: '4.2s', size: 3, drift: 10, rise: 38 },
  { x: '93%', y: '53%', delay: '2.9s', duration: '4.9s', size: 2, drift: -6, rise: 40 },
  { x: '65%', y: '87%', delay: '0.2s', duration: '4.4s', size: 3, drift: 4, rise: 48 },
  { x: '12%', y: '10%', delay: '1.5s', duration: '4.8s', size: 3, drift: 6, rise: 30 },
  { x: '26%', y: '8%', delay: '0.2s', duration: '5.4s', size: 4, drift: 7, rise: 32 },
  { x: '39%', y: '7%', delay: '2.6s', duration: '4.3s', size: 2, drift: -5, rise: 28 },
  { x: '58%', y: '6%', delay: '1.4s', duration: '5.1s', size: 3, drift: 5, rise: 31 },
  { x: '74%', y: '12%', delay: '3.3s', duration: '4.6s', size: 4, drift: -8, rise: 36 },
  { x: '95%', y: '8%', delay: '0.6s', duration: '5s', size: 2, drift: -6, rise: 29 },
  { x: '17%', y: '98%', delay: '2.3s', duration: '4.5s', size: 4, drift: 6, rise: 42 },
  { x: '47%', y: '95%', delay: '1s', duration: '5.6s', size: 3, drift: -4, rise: 38 },
  { x: '76%', y: '97%', delay: '2.8s', duration: '4.9s', size: 2, drift: -7, rise: 44 },
  { x: '98%', y: '80%', delay: '1.8s', duration: '4.2s', size: 3, drift: -9, rise: 35 },
] as const;

// Nach dem Walzenstopp federt der Hebel zurück (620 ms Zug).
// Das Ende der Rückfederung meldet transitionend; der Fallback greift nur,
// wenn das Event ausbleibt (z. B. bei stark reduzierten Animationen).
const LEVER_SETTLE_FALLBACK_MS = 700;
const LEVER_SETTLE_REDUCED_MS = 80;

/** Die drei Walzen stoppen nacheinander; erst danach wird das Ergebnis gezeigt. */
const REEL_STOP_MS = [620, 760, 900] as const;
const REVEAL_MS = REEL_STOP_MS[REEL_STOP_MS.length - 1] + 40;

/** Ab Episch bekommen Gewinne die dauerhafte Aura und den Shiny-Sweep. */
const EPIC_RANK = rarityRank('epic');

/** Gespeicherte Gewinnlinie; ältere Spielstände kennen die Seltenheit noch nicht. */
type SlotLineView = Omit<NonNullable<RunState['lastSpin']>['lines'][number], 'rarity'> & {
  rarity: Rarity;
};

function reelGroupsFor(grid: SlotSymbol[][], column: number): SlotSymbol[][] {
  const target = [0, 1, 2].map((row) => grid[row][column]);
  const decoy = (shift: number) =>
    [0, 1, 2].map((row) => PLACEHOLDER[(row + shift) % 3][(column + shift) % 3]);
  // Ziel oben und an der Stopp-Position; dazwischen laufen zwei Decoy-Gruppen.
  // Die fünfte Gruppe fängt den kleinen Auslauf ab.
  return [target, decoy(1), decoy(2), target, decoy(1)];
}

export function SlotScreen({
  locked = false,
  primary = true,
  showRecentWin = false,
}: {
  locked?: boolean;
  primary?: boolean;
  showRecentWin?: boolean;
}) {
  const { save } = useGame();
  const run = save.run;
  const [spinning, setSpinning] = useState(false);
  const [settling, setSettling] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Nur die gerade aufgedeckte Drehung bekommt den einmaligen Gewinnblitz.
  // Beim Zurückkehren auf den Bildschirm bleibt das alte Ergebnis ruhig.
  const [revealedSpin, setRevealedSpin] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leverCarriageRef = useRef<HTMLSpanElement | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [],
  );
  // Das Ende der Rückfederung direkt am Griff abwarten; der Timer ist nur der
  // Fallback, falls die Animation (z. B. bei reduzierter Bewegung) ausbleibt.
  useEffect(() => {
    if (!settling) return;
    const carriage = leverCarriageRef.current;
    if (!carriage) return;
    const onEnd = (event: TransitionEvent) => {
      if (event.target !== carriage || event.propertyName !== 'transform') return;
      // Ein verspätet eintreffendes transitionend des Herunterziehens (0,2 s)
      // darf die Rückfederung (0,62 s) nicht vorzeitig freigeben.
      if (event.elapsedTime < 0.4) return;
      if (settleTimer.current) {
        clearTimeout(settleTimer.current);
        settleTimer.current = null;
      }
      setSettling(false);
    };
    carriage.addEventListener('transitionend', onEnd);
    return () => carriage.removeEventListener('transitionend', onEnd);
  }, [settling]);
  if (!run) return null;

  const spin = run.lastSpin;
  const cost = spinPrice(run);
  const tierCap = automatonTierCap(run.regionId);
  const available = canSpin(run);
  // Während der Drehung bleibt das Ergebnis verdeckt: keine Embleme, keine
  // Gewinnlinien, keine Beschwörungen. Erst nach dem Walzenstopp wird der
  // neue Spin sichtbar.
  const shownSpin = spinning ? null : spin;
  const reelGrid: SlotSymbol[][] = spin?.grid ?? PLACEHOLDER.map((row) => [...row]);
  // Jede Gewinnzelle merkt sich ihre stärkste Linie: Kreuzt eine seltene Linie
  // eine gewöhnliche, leuchtet die Zelle in der höheren Seltenheit.
  const winCellLines = new Map<string, SlotLineView>();
  // Die Seltenheit ist erst seit der Automaten-Erweiterung im Spielstand;
  // alte Linien werden wie Gewöhnlich behandelt, statt das Licht zu verlieren.
  const winLines: SlotLineView[] = (shownSpin?.lines ?? []).map((line) => ({
    ...line,
    rarity: normalizeRarity(line.rarity),
  }));
  winLines.forEach((line) => {
    line.cells.forEach(([r, c]) => {
      const key = `${r}-${c}`;
      const current = winCellLines.get(key);
      if (!current || rarityRank(line.rarity) > rarityRank(current.rarity)) {
        winCellLines.set(key, line);
      }
    });
  });
  const topWinLine = winLines.reduce<SlotLineView | null>(
    (best, line) => (!best || rarityRank(line.rarity) > rarityRank(best.rarity) ? line : best),
    null,
  );
  // Auch die Beschwörungszeilen kommen aus dem Spielstand und können alte oder
  // beschädigte Seltenheitswerte enthalten; hier wird einmal zentral geprüft.
  const shownResults = (shownSpin?.results ?? []).map((result) => ({
    ...result,
    rarity: result.rarity == null ? undefined : normalizeRarity(result.rarity),
  }));
  const topRarity = topWinLine?.rarity ?? null;
  const topRank = topRarity ? rarityRank(topRarity) : 0;
  const { highWin, highLevel, highLineCount, topHighRarity, auraColors, particleCount } =
    slotWinEffect(winLines);
  const auraStyle =
    highWin && topHighRarity && auraColors
      ? ({
          ['--high-color' as string]: RARITY[topHighRarity].color,
          ['--high-level' as string]: highLevel,
          ['--high-lines' as string]: highLineCount,
          ['--aura-color' as string]: auraColors[0],
          ['--aura-color-2' as string]: auraColors[1],
          ['--aura-color-3' as string]: auraColors[2],
        } as CSSProperties)
      : undefined;
  const machineParticles = highWin ? MACHINE_PARTICLES.slice(0, particleCount) : [];
  const isFreshWin =
    revealedSpin !== null && revealedSpin === run.spinsTotal && winLines.length > 0;
  const lineByIndex = new Map(winLines.map((l) => [l.index, l]));
  const gridClass = [
    'slot-grid',
    spinning ? 'spinning' : '',
    winLines.length > 0 ? 'has-win' : '',
    isFreshWin ? 'is-fresh-win' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const leverClass = ['lever', spinning ? 'pulled' : ''].filter(Boolean).join(' ');

  const doSpin = () => {
    if (spinning || locked) return;
    if (!available) {
      setMessage('Nicht genug Gold – kämpfe weiter oder verkaufe Ausrüstung.');
      return;
    }
    setMessage(null);
    if (settleTimer.current) {
      clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
    setSettling(false);
    setSpinning(true);
    // Der Store dreht sofort (Spiellogik unverändert), unterdrückt aber den
    // Ergebnis-Toast. Der wird erst nach dem Walzenstopp eingeblendet.
    const result = gameStore.spin(true);
    if (!result) {
      setSpinning(false);
      return;
    }
    if (!result.ok) {
      setSpinning(false);
      gameStore.toast(result.message);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setSpinning(false);
      setSettling(true);
      // Erst jetzt – nach dem Walzenstopp – darf der Gewinnblitz einmalig laufen.
      setRevealedSpin(run.spinsTotal);
      const reducedMotion =
        typeof window !== 'undefined' &&
        !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (settleTimer.current) clearTimeout(settleTimer.current);
      settleTimer.current = setTimeout(() => {
        settleTimer.current = null;
        setSettling(false);
      }, reducedMotion ? LEVER_SETTLE_REDUCED_MS : LEVER_SETTLE_FALLBACK_MS);
      gameStore.toast(result.message);
    }, REVEAL_MS);
  };

  return (
    <div className="screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">3 × 3 Beschwörungsautomat</div>
          <h1 className="screen-title">Der Schattenautomat</h1>
          <p className="screen-sub">
            Drei gleiche Symbole auf einer Linie beschwören eine Einheit. Acht Linien, mehrere
            Gewinne gleichzeitig möglich. Jede Gewinnlinie würfelt eine Seltenheit von Gewöhnlich
            bis Mystisch – je höher die Seltenheit, desto höher das Level. Die Stufe ist an das
            Gebiet gebunden: Gebiet I bis Stufe 2, Gebiet II bis Stufe 3, Gebiet III bis Stufe 4.
            Die vier Support-Klassen Berserker, Paladin, Heiler und Beschwörer gibt es
            ausschließlich hier.
          </p>
        </div>
        <div className="col" style={{ alignItems: 'flex-end', marginLeft: 'auto' }}>
          <span className="pill goldpill"><Icon name="coin" /> {run.gold} Gold</span>
          <span className="tiny dim">Drehung: {cost} Gold · {run.spinsTotal} Drehungen · Stufe bis T{tierCap}</span>
        </div>
      </div>

      <div className="slot-layout">
        <div className="slot-machine-column">
          <div
            className={`machine-stage${highWin ? ' has-high-win' : ''}${isFreshWin ? ' is-fresh' : ''}${
              save.settings.reducedMotion ? ' is-reduced' : ''
            }`}
            style={auraStyle}
          >
            {highWin && topHighRarity ? (
              <>
                <div className="machine-aura" data-rarity={topHighRarity} aria-hidden="true" />
                <div className="machine-aura-particles" aria-hidden="true">
                  {machineParticles.map((particle, index) => (
                    <span
                      key={index}
                      style={
                        {
                          ['--p-x' as string]: particle.x,
                          ['--p-y' as string]: particle.y,
                          ['--p-delay' as string]: particle.delay,
                          ['--p-duration' as string]: particle.duration,
                          ['--p-size' as string]: `${particle.size}px`,
                          ['--p-drift' as string]: `${particle.drift}px`,
                          ['--p-rise' as string]: `${particle.rise}px`,
                        } as CSSProperties
                      }
                    />
                  ))}
                </div>
              </>
            ) : null}
            <div className="machine cabinet">
            <div className="cabinet-crown" aria-hidden="true">
              <span className="crown-gem" />
            </div>
            <div className="cabinet-marquee">
              <div className="marquee-plate">
                <span className="marquee-kicker">Runenlegion</span>
                <span className="marquee-title">Schattenautomat</span>
              </div>
              <span className="marquee-bulbs" aria-hidden="true" />
            </div>
            <div className="cabinet-body">
              <div className="cabinet-wing cabinet-wing--left" aria-hidden="true">
                <span className="wing-inner">
                  <span className="wing-rays" />
                  <span className="wing-medallion" />
                </span>
              </div>
              <div className="cabinet-face">
                <div className="cabinet-status">
                  <span className="cabinet-name">Walzen der Legion</span>
                  <div className="cabinet-status-right">
                    <span className={`tag ${!locked && (available || spinning) ? 'gold' : 'danger'}`}>
                      {spinning ? 'Dreht…' : locked ? 'Gesperrt' : available ? 'Bereit' : 'Zu wenig Gold'}
                    </span>
                  </div>
                </div>
                <div className={`reel-frame${highWin ? ' has-high-win' : ''}`} style={auraStyle}>
                  <div className={gridClass}>
              {[0, 1, 2].map((column) => (
                <div
                  className="reel"
                  key={column}
                  style={{ ['--reel-duration' as string]: `${REEL_STOP_MS[column]}ms` }}
                >
                  <div className="reel-strip">
                    {reelGroupsFor(reelGrid, column).map((group, groupIndex) => (
                      <div
                        className="reel-group"
                        key={groupIndex}
                        aria-hidden={groupIndex === 0 && !spinning ? undefined : true}
                      >
                        {group.map((value, row) => {
                          const wild = value === WILD;
                          const classId = wild ? null : value;
                          const winLine =
                            groupIndex === 0 && shownSpin
                              ? winCellLines.get(`${row}-${column}`)
                              : undefined;
                          const isWin = !!winLine;
                          const winRank = winLine ? rarityRank(winLine.rarity) : 0;
                          const color = classId ? CLASSES[classId].palette.glow : '#ffd76a';
                          // Stärke und Farbe des Lichts hängen an der Seltenheit:
                          // höhere Raritäten bekommen einen weiteren, helleren Saum.
                          const highBoost =
                            winRank >= EPIC_RANK ? (winRank - EPIC_RANK + 1) * 4 : 0;
                          const winStyle = (winLine
                            ? {
                                '--win-color': RARITY[winLine.rarity].color,
                                '--win-glow': `${12 + winRank * 3 + highBoost}px`,
                                '--win-glow-strong': `${19 + winRank * 5 + highBoost * 1.6}px`,
                                '--win-delay': `${90 + column * 55}ms`,
                              }
                            : {}) as CSSProperties;
                          return (
                            <div
                              key={row}
                              role={groupIndex === 0 ? 'img' : undefined}
                              className={`slot-cell ${wild ? 'wild' : ''}`}
                              data-win={isWin ? 'true' : undefined}
                              data-win-rarity={winLine?.rarity}
                              style={{ ['--cell-color' as string]: color, ...winStyle } as CSSProperties}
                              aria-label={
                                groupIndex === 0
                                  ? `${
                                      classId ? CLASSES[classId].name : 'Stern (Wildcard)'
                                    }${
                                      winLine
                                        ? ` – Gewinnzelle (${RARITY[winLine.rarity].label})`
                                        : ''
                                    }`
                                  : undefined
                              }
                            >
                              <ClassEmblem classId={wild ? 'wild' : (classId ?? 'warrior')} />
                              <span className="cell-name">
                                {wild ? 'Stern' : classId ? CLASSES[classId].name : '—'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
                  {winLines.length > 0 ? (
                    <div
                      className={`slot-win-lines${isFreshWin ? ' is-fresh' : ''}`}
                      aria-hidden="true"
                    >
                      {winLines.map((line) => {
                        const lineColor = RARITY[line.rarity].color;
                        const lineRank = rarityRank(line.rarity);
                        const highLine = lineRank >= EPIC_RANK;
                        const frameStyle = {
                          '--line-color': lineColor,
                          '--line-glow': `${8 + lineRank * 2}px`,
                          ...(highLine
                            ? { ['--high-level' as string]: lineRank - EPIC_RANK + 1 }
                            : {}),
                        };
                        const lineClass = `slot-win-line${highLine ? ' is-high' : ''}`;
                        const [r0, c0] = line.cells[0];
                        const [r2, c2] = line.cells[2];
                        if (r0 === r2) {
                          return (
                            <span
                              key={line.index}
                              className={`${lineClass} slot-win-line--row`}
                              style={{ ...frameStyle, gridRow: `${r0 + 1}`, gridColumn: '1 / -1' } as CSSProperties}
                            />
                          );
                        }
                        if (c0 === c2) {
                          return (
                            <span
                              key={line.index}
                              className={`${lineClass} slot-win-line--col`}
                              style={{ ...frameStyle, gridRow: '1 / -1', gridColumn: `${c0 + 1}` } as CSSProperties}
                            />
                          );
                        }
                        // Diagonale: ein Lichtstrahl von Zellmitte zu Zellmitte.
                        const down = r0 < r2;
                        return (
                          <svg
                            key={line.index}
                            className={`${lineClass} slot-win-line--diag`}
                            style={{ ...frameStyle, gridRow: '1 / -1', gridColumn: '1 / -1' } as CSSProperties}
                            viewBox="0 0 100 100"
                            preserveAspectRatio="none"
                          >
                            <line
                              x1={down ? 16 : 84}
                              y1="16"
                              x2={down ? 84 : 16}
                              y2="84"
                              pathLength={100}
                              vectorEffect="non-scaling-stroke"
                              strokeLinecap="round"
                            />
                          </svg>
                        );
                      })}
                    </div>
                  ) : null}
                  </div>
                  <span className="reel-glass" aria-hidden="true" />
                  {topRarity && isFreshWin ? (
                    <div
                      key={`win-flare-${revealedSpin}`}
                      className="win-flare"
                      data-rarity={topRarity}
                      style={
                        {
                          '--flare-color': RARITY[topRarity].color,
                          '--flare-duration': `${1000 + topRank * 110}ms`,
                          '--flare-alpha': `${0.34 + topRank * 0.06}`,
                        } as CSSProperties
                      }
                      aria-hidden="true"
                    >
                      <span className="win-flare-sweep" />
                      {topRank >= 4 ? (
                        <>
                          <span className="win-flare-spark win-flare-spark--a" />
                          <span className="win-flare-spark win-flare-spark--b" />
                          <span className="win-flare-spark win-flare-spark--c" />
                        </>
                      ) : null}
                      {topRank >= 5 ? (
                        <>
                          <span className="win-flare-spark win-flare-spark--d" />
                          <span className="win-flare-spark win-flare-spark--e" />
                        </>
                      ) : null}
                      {topRank >= 6 ? (
                        <>
                          <span className="win-flare-spark win-flare-spark--f" />
                          <span className="win-flare-spark win-flare-spark--g" />
                        </>
                      ) : null}
                    </div>
                  ) : null}
                  {topRarity && highWin ? (
                    <div
                      key={`win-aura-${revealedSpin ?? 'saved'}-${topRarity}`}
                      className={`win-aura${isFreshWin ? ' is-fresh' : ''}`}
                      data-rarity={topRarity}
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
                <div className="meterbank" aria-hidden="true">
                  <div className="meter">
                    <span className="meter-label">Drehungen</span>
                    <span className="meter-value">{run.spinsTotal}</span>
                  </div>
                  <div className="meter">
                    <span className="meter-label">Gold</span>
                    <span className="meter-value">{run.gold}</span>
                  </div>
                  <div className="meter">
                    <span className="meter-label">Stufe bis</span>
                    <span className="meter-value">T{tierCap}</span>
                  </div>
                </div>
                <div
                  className="rarity-legend"
                  role="list"
                  aria-label="Seltenheitslegende: Farbe des Gewinnrahmens"
                >
                  <span className="rarity-legend-kicker" aria-hidden="true">
                    Seltenheit
                  </span>
                  {RARITY_ORDER.map((rarity) => (
                    <span
                      className="rarity-legend-item"
                      key={rarity}
                      role="listitem"
                      style={{ ['--legend-color' as string]: RARITY[rarity].color }}
                    >
                      <span className="rarity-legend-dot" aria-hidden="true" />
                      <span className="rarity-legend-label">{RARITY[rarity].label}</span>
                    </span>
                  ))}
                </div>
              </div>
              <div
                className={`cabinet-wing cabinet-wing--right${
                  spinning ? ' is-pulling' : ''
                }`}
                aria-hidden="true"
              >
                <span className="wing-inner">
                  <span className="wing-rays" />
                </span>
                <div className={leverClass}>
                  <span className="lever-carriage" ref={leverCarriageRef}>
                    <span className="lever-grip" />
                  </span>
                </div>
              </div>
            </div>
            <div className="cabinet-console">
            <button
              className={`btn ${primary ? 'btn-gold' : 'btn-ghost'} btn-lg`}
              onClick={doSpin}
              disabled={!available || spinning || locked}
            >
              <Icon name="lever" /> {spinning ? 'Walzen drehen…' : `Drehen · ${cost} Gold`}
            </button>
            <button className="btn btn-ghost" onClick={() => gameStore.setScreen('team')}>
              Aufstellung
            </button>
            <button className="btn btn-ghost" onClick={() => gameStore.setScreen('map')}>
              Zur Karte
            </button>
            </div>
            {locked ? (
              <div className="small dim cabinet-message">Der Automat ist in diesem Raum gesperrt.</div>
            ) : message ? (
              <div className="small bad cabinet-message">{message}</div>
            ) : null}
            <div className="cabinet-tray" aria-hidden="true">
              <span className="tray-lip" />
              <span className="tray-label">Münzausgabe</span>
            </div>
            <div className="cabinet-plinth" aria-hidden="true" />
            </div>
          </div>
          <div className="machine-readout">
            <div className="paylines">
            {PAYLINES.map((line) => {
              const winningLine = lineByIndex.get(line.index);
              return (
                <Tooltip
                  key={line.index}
                  content={
                    <div>
                      <b>{line.name}</b>
                      <div className="tip-desc">
                        {spinning
                          ? 'Walzen drehen…'
                          : winningLine
                            ? `Gewinn: ${CLASSES[winningLine.classId].name} · ${RARITY[winningLine.rarity].label}`
                            : 'Keine Kombination auf dieser Linie.'}
                      </div>
                    </div>
                  }
                >
                  <div
                    className={`payline ${winningLine ? 'win' : ''}`}
                    data-rarity={winningLine?.rarity}
                    style={
                      winningLine
                        ? { ['--line-color' as string]: RARITY[winningLine.rarity].color }
                        : undefined
                    }
                  >
                    <span className="payline-cells">
                      {line.cells.map(([r, c]) => `${r + 1}.${c + 1}`).join(' · ')}
                    </span>
                  </div>
                </Tooltip>
              );
            })}
          </div>

          {spinning ? (
            <div className="spin-pending">Die Walzen drehen…</div>
          ) : shownSpin ? (
            <div className="spin-result">
              <div className="row-between" style={{ marginBottom: 8 }}>
                <b style={{ fontSize: 13 }}>
                  {winLines.length > 0
                    ? `${winLines.length} Gewinnlinie${winLines.length > 1 ? 'n' : ''}`
                    : 'Kein Gewinn'}
                </b>
                {shownSpin.refunded ? <span className="tag good">Erstattung</span> : null}
              </div>
              {winLines.map((line) => (
                <div
                  className="spin-result-line"
                  key={line.index}
                  data-rarity={line.rarity}
                  style={{ ['--line-color' as string]: RARITY[line.rarity].color }}
                >
                  <span>{PAYLINES[line.index]?.name ?? `Linie ${line.index + 1}`}</span>
                  <span className="spin-result-win">
                    <span className="gold">
                      {CLASSES[line.classId].name} · {shownSpin.grid[line.cells[0][0]][line.cells[0][1]] === WILD ? 'mit Wildcard' : '3× Symbol'}
                    </span>
                    <RarityTag rarity={line.rarity} />
                  </span>
                </div>
              ))}
              {shownResults.length > 0 ? (
                <div style={{ marginTop: 10 }}>
                  <div className="tiny dim" style={{ marginBottom: 5 }}>Beschworen</div>
                  {shownResults.map((result, i) => (
                    <Tooltip key={i} content={<div><b>{CLASSES[result.classId].name}</b><div className="tip-sub">{result.rarity ? `${RARITY[result.rarity].label} · ` : ''}Stufe {result.tier} · Level {result.level ?? 1}</div><div className="tip-desc">Landet in: {result.destination === 'team' ? 'aktive Gruppe' : 'Reserve'}</div>{result.count > 1 ? <div className="tip-desc">Mehrfachbeschwörung: {result.count}×</div> : null}</div>}>
                      <span className="summon-chip">
                        <ClassEmblem classId={result.classId} />
                        <span style={{ color: CLASSES[result.classId].palette.glow }}>{CLASSES[result.classId].name}</span>
                        {result.rarity ? <RarityTag rarity={result.rarity} /> : null}
                        <span className="tiny dim">Stufe {result.tier} · Lv. {result.level ?? 1}</span>
                        <b>×{result.count}</b>
                        <span className="tiny dim">{result.destination === 'team' ? 'Gruppe' : 'Reserve'}</span>
                      </span>
                    </Tooltip>
                  ))}
                </div>
              ) : (
                <div className="small dim">Die Walzen waren gnadenlos. Der nächste Dreh wartet.</div>
              )}
            </div>
          ) : (
            <div className="small dim" style={{ marginTop: 12 }}>
              Bereit für den ersten Dreh. Gold erhältst du aus Kämpfen, Truhen und Ereignissen.
            </div>
          )}
          </div>
        </div>

        <div className="col">
          <Panel title="Aktive Cores" actions={<span className="tiny dim">{run.coreIds.length}/{run.coreSlots}</span>}>
            {run.coreIds.length === 0 ? (
              <div className="small muted">Keine Cores aktiv. Cores findest du bei Händlern, in Truhen und als Belohnung.</div>
            ) : (
              <div className="col" style={{ gap: 8 }}>
                {run.coreIds.map((id) => (
                  <Tooltip key={id} content={<CoreTip coreId={id} />}>
                    <div className="side-unit">
                      <span className="mini-icon"><Icon name={(CORES[id]?.icon ?? 'prism') as never} /></span>
                      <div className="side-unit-info">
                        <div className="side-unit-name">{CORES[id]?.name}</div>
                        <div className="tiny dim">{CORES[id]?.desc}</div>
                      </div>
                    </div>
                  </Tooltip>
                ))}
              </div>
            )}
            <div className="hr" />
            <div className="small muted">
              Cores verändern nur den Automaten – Relikte wirken auf den gesamten Run.
            </div>
          </Panel>

          <Panel title="Symbolübersicht">
            <div className="col" style={{ gap: 6 }}>
              {ALL_CLASSES.map((id) => {
                const cls = CLASSES[id];
                return (
                  <div key={id} className="row-between" style={{ fontSize: 12 }}>
                    <span className="row" style={{ gap: 7 }}>
                      <ClassEmblem classId={id} />
                      <span style={{ color: 'var(--ink)' }}>{cls.name}</span>
                      {SUPPORT_CLASSES.includes(id) ? <span className="tag gold">Nur Automat</span> : null}
                    </span>
                    <span className="tiny dim">{cls.role}</span>
                  </div>
                );
              })}
              {run.coreIds.includes('core_prism') ? (
                <div className="row-between" style={{ fontSize: 12 }}>
                  <span className="row" style={{ gap: 7 }}>
                    <ClassEmblem classId="wild" />
                    <span className="gold">Stern</span>
                  </span>
                  <span className="tiny dim">Wildcard</span>
                </div>
              ) : null}
            </div>
            <div className="hr" />
            <div className="tiny dim">
              Jede Gewinnlinie fällt in einer Seltenheit von Gewöhnlich bis Mystisch. Höhere
              Seltenheit beschwört höhere Level; die Stufe ist im Gebiet gedeckelt (I: 2, II: 3,
              III: 4). Die vier Support-Klassen erhältst du nur an diesem Automaten.
            </div>
          </Panel>

          <Panel title="Deine Gruppe">
            <div className="side-team">
              {teamUnits(run).map((u) => (
                <div className="side-unit" key={u.id}>
                  <span className="side-unit-info">
                    <span className="side-unit-name">{CLASSES[u.classId].evolutions[u.tier - 1].name}</span>
                    <span className="tiny dim">Stufe {u.tier} · Level {u.level}</span>
                  </span>
                  <span className="tiny gold">{CLASSES[u.classId].name}</span>
                </div>
              ))}
            </div>
            <button className="btn btn-ghost btn-block" style={{ marginTop: 10 }} onClick={() => gameStore.setScreen('roster')}>
              Alle Einheiten ansehen
            </button>
          </Panel>
        </div>
      </div>
      {showRecentWin ? <LastWinPanel spin={shownSpin} spinning={spinning} /> : null}
    </div>
  );
}

