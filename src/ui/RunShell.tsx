import { useEffect, useRef, useState, type ReactNode } from 'react';
import { REGION_MAP } from '../game/data/enemies';
import { gameStore } from '../game/store';
import type { RunState, Screen } from '../game/types';
import { Icon, type IconName } from './icons';
import {
  RUN_NAV,
  isRunMachineLocked,
  isRunNavigable,
  isRunWindowScreen,
  type RunWindowScreen,
} from './runNav';
import { PHASE_INFO, PHASE_ORDER, phaseOf } from './runPhase';
import { AbsorbScreen } from './screens/AbsorbScreen';
import { InventoryScreen } from './screens/InventoryScreen';
import { MapScreen } from './screens/MapScreen';
import { RosterScreen } from './screens/RosterScreen';
import { SlotScreen } from './screens/SlotScreen';
import { TeamScreen } from './screens/TeamScreen';

const WINDOW_META: Record<RunWindowScreen, { title: string; subtitle: string; icon: IconName }> = {
  map: { title: 'Karte', subtitle: 'Wähle deinen Weg', icon: 'map' },
  roster: { title: 'Gruppe', subtitle: 'Deine Legion', icon: 'shield' },
  team: { title: 'Aufstellung', subtitle: 'Die Legion formieren', icon: 'sword' },
  inventory: { title: 'Inventar', subtitle: 'Ausrüstung, Relikte und Cores', icon: 'chest' },
  absorb: { title: 'Absorption', subtitle: 'Stärke durch Opfer', icon: 'blood' },
};

function WindowScreen({ id }: { id: RunWindowScreen }) {
  switch (id) {
    case 'map':
      return <MapScreen />;
    case 'roster':
      return <RosterScreen />;
    case 'team':
      return <TeamScreen />;
    case 'inventory':
      return <InventoryScreen />;
    case 'absorb':
      return <AbsorbScreen />;
    default:
      return null;
  }
}

/** Auf schmalen Fenstern wandert der Automat in die Mitte; die Leiste öffnet ihn. */
function useCompactRunLayout() {
  const [compact, setCompact] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1199px)').matches,
  );
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1199px)');
    const sync = () => setCompact(media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  return compact;
}

export function RunShell({ run, content }: { run: RunState; content: ReactNode }) {
  const [openWindow, setOpenWindow] = useState<RunWindowScreen | null>(null);
  const compact = useCompactRunLayout();
  const stageRef = useRef<HTMLElement | null>(null);
  const navigable = isRunNavigable(run);
  const current = run.screen;
  const foreground = openWindow ?? current;
  const phase = phaseOf(foreground);
  const phaseInfo = PHASE_INFO[phase];
  // Die breite Arena mit dem schmalen Automatenstreifen gilt für den ganzen
  // Kampf-Screen – auch wenn ein Fenster darüber geöffnet ist.
  const combatLayout = current === 'combat';

  // Sobald der Spieler den Raum wechselt, gehört die Bühne wieder dem Screen.
  useEffect(() => {
    setOpenWindow(null);
  }, [current]);

  useEffect(() => {
    stageRef.current?.scrollTo({ top: 0 });
  }, [current]);

  useEffect(() => {
    if (!openWindow) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenWindow(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openWindow]);

  const close = () => setOpenWindow(null);
  const activeRail: Screen =
    openWindow ?? (current === 'combat' ? 'combat' : isRunWindowScreen(current) ? current : 'slot');
  const railItems: { screen: Screen; label: string; icon: IconName }[] = [
    ...RUN_NAV,
    ...(run.activeCombat
      ? [{ screen: 'combat' as Screen, label: 'Kampf', icon: 'skull' as IconName }]
      : []),
  ];
  const meta = openWindow ? WINDOW_META[openWindow] : null;
  const subtitle =
    openWindow === 'map'
      ? REGION_MAP[run.regionId]?.name ?? meta?.subtitle
      : meta?.subtitle;

  const select = (screen: Screen) => {
    if (screen === 'slot') {
      setOpenWindow(null);
      if (compact && current !== 'slot' && navigable) gameStore.setScreen('slot');
      return;
    }
    if (screen === 'combat') {
      // Wie bisher bleibt der Rückweg in einen laufenden Kampf auch dann frei,
      // wenn die übrige Navigation gerade gesperrt ist.
      setOpenWindow(null);
      gameStore.setScreen('combat');
      return;
    }
    if (!navigable) return;
    if (screen === 'map' && run.activeCombat) return;
    if (!isRunWindowScreen(screen)) return;
    if (current === screen) {
      setOpenWindow(null);
      return;
    }
    setOpenWindow((open) => (open === screen ? null : screen));
  };

  return (
    <div
      className={`run-shell${combatLayout ? ' is-combat' : ''}${current === 'slot' ? ' is-slot' : ''}`}
      data-phase={phase}
    >
      {!combatLayout ? (
        <aside className="run-machine" aria-label="Automat">
          <SlotScreen locked={isRunMachineLocked(run)} primary showRecentWin />
        </aside>
      ) : null}

      <div className="run-center">
        <div className="run-phase" aria-label={`Phase ${phaseInfo.index}: ${phaseInfo.label}`}>
          <div className="run-phase-steps" role="list">
            {PHASE_ORDER.map((entry) => {
              const info = PHASE_INFO[entry];
              return (
                <span
                  key={entry}
                  role="listitem"
                  className={`run-phase-step${entry === phase ? ' is-current' : ''}`}
                  aria-current={entry === phase ? 'step' : undefined}
                >
                  <b>{info.index}</b>
                  {info.label}
                </span>
              );
            })}
          </div>
          <span className="run-phase-hint">{phaseInfo.hint}</span>
          <span className={`run-phase-main${foreground === 'absorb' ? ' is-danger' : ''}`}>
            <i aria-hidden="true" /> Hauptaktion
          </span>
        </div>

        <div className="run-stage-wrap">
          <main className="run-stage" ref={stageRef}>
            <div className="run-stage-screen" key={current}>
              {content}
            </div>
          </main>

          {openWindow && meta ? (
          <div className="run-window-layer">
            <div className="run-window-scrim" onClick={close} aria-hidden="true" />
            <section key={openWindow} className="run-window" role="dialog" aria-label={meta.title}>
              <header className="run-window-head">
                <Icon name={meta.icon} />
                <div className="run-window-heading">
                  <div className="run-window-kicker">Fenster</div>
                  <div className="run-window-title">{meta.title}</div>
                  <div className="run-window-sub">{subtitle}</div>
                </div>
                <button
                  type="button"
                  className="run-window-close"
                  onClick={close}
                  aria-label="Fenster schließen"
                >
                  ✕
                </button>
              </header>
              <div className="run-window-body">
                <WindowScreen id={openWindow} />
              </div>
            </section>
          </div>
          ) : null}
        </div>
      </div>

      <nav className="run-rail" aria-label="Fenster">
        {railItems.map((item) => {
          const active = activeRail === item.screen;
          const machineHidden = item.screen === 'slot' && combatLayout;
          const blocked =
            machineHidden ||
            (item.screen !== 'slot' &&
              item.screen !== 'combat' &&
              (!navigable || (item.screen === 'map' && !!run.activeCombat)));
          const blockedReason = machineHidden
            ? 'Der Automat ist im Kampf ausgeblendet.'
            : item.screen === 'map' && run.activeCombat
              ? 'Die Karte ist im Kampf gesperrt.'
              : 'Schließe zuerst den aktuellen Raum ab.';
          return (
            <button
              key={item.screen}
              type="button"
              className={`run-rail-tab${active ? ' is-active' : ''}`}
              onClick={() => select(item.screen)}
              disabled={blocked}
              aria-pressed={active}
              title={blocked ? blockedReason : item.label}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
