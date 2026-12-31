import { useGame } from './game/store';
import { MainMenu, ClassSelect } from './ui/screens/MenuScreens';
import { MapScreen } from './ui/screens/MapScreen';
import { SlotScreen } from './ui/screens/SlotScreen';
import { ArenaScreen } from './ui/screens/ArenaScreen';
import { RewardScreen } from './ui/screens/RewardScreen';
import { TreasureScreen } from './ui/screens/TreasureScreen';
import { ShopScreen } from './ui/screens/ShopScreen';
import { AltarScreen, EventScreen, ForgeScreen, RestScreen } from './ui/screens/RoomScreens';
import { RosterScreen } from './ui/screens/RosterScreen';
import { TeamScreen } from './ui/screens/TeamScreen';
import { AbsorbScreen } from './ui/screens/AbsorbScreen';
import { InventoryScreen } from './ui/screens/InventoryScreen';
import { RunEndScreen } from './ui/screens/RunEndScreen';
import { RunHud } from './ui/RunHud';
import { RunShell } from './ui/RunShell';

export default function App() {
  const { save, ui } = useGame();

  let content: JSX.Element;
  if (ui.mode === 'menu' || !save.run) {
    content = ui.mode === 'classSelect' ? <ClassSelect /> : <MainMenu />;
  } else if (ui.mode === 'classSelect') {
    content = <ClassSelect />;
  } else {
    const runScreen = save.run.screen;
    switch (runScreen) {
      case 'map':
        content = <MapScreen />;
        break;
      case 'slot':
        content = <SlotScreen primary={false} />;
        break;
      case 'combat':
        content = <ArenaScreen />;
        break;
      case 'reward':
        content = <RewardScreen />;
        break;
      case 'treasure':
        content = <TreasureScreen />;
        break;
      case 'shop':
        content = <ShopScreen />;
        break;
      case 'rest':
        content = <RestScreen />;
        break;
      case 'forge':
        content = <ForgeScreen />;
        break;
      case 'altar':
        content = <AltarScreen />;
        break;
      case 'event':
        content = <EventScreen />;
        break;
      case 'roster':
        content = <RosterScreen />;
        break;
      case 'team':
        content = <TeamScreen />;
        break;
      case 'absorb':
        content = <AbsorbScreen />;
        break;
      case 'inventory':
        content = <InventoryScreen />;
        break;
      case 'runEnd':
        content = <RunEndScreen />;
        break;
      default:
        content = <MapScreen />;
    }
  }

  const run = ui.mode === 'run' ? save.run : null;
  const runEnd = !!run && run.screen === 'runEnd';
  const showRunShell = !!run && !runEnd;

  return (
    <div className={`app${showRunShell ? ' app-run' : ''}`}>
      {run ? <RunHud showNav={!showRunShell} /> : null}
      {showRunShell && run ? (
        <RunShell run={run} content={content} />
      ) : runEnd ? (
        content
      ) : (
        <main className={`shell ${save.run?.screen === 'combat' ? 'shell-arena' : ''}`.trim()}>{content}</main>
      )}
      {ui.toast ? <div className="toast" role="status">{ui.toast}</div> : null}
    </div>
  );
}
