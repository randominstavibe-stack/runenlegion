/**
 * Die Schatztruhe in der Schatzkammer.
 *
 * Zwei gezeichnete Zustände derselben Truhe (geschlossen / geöffnet mit Beute)
 * liegen übereinander. Beide Bilder sind auf dieselbe Kastenbreite und
 * Unterkante ausgerichtet (`tools/build_chest.py`), damit die Truhe beim
 * Öffnen nicht springt: nur der Deckel und das Gold kommen dazu.
 */

const STATES = {
  closed: '/assets/ui/chest-closed.webp',
  open: '/assets/ui/chest-open.webp',
} as const;

export function Chest({
  state,
  color,
}: {
  state: 'idle' | 'awake' | 'unlocked' | 'open';
  color: string;
}) {
  const classes = ['chest'];
  if (state === 'awake' || state === 'unlocked') classes.push('awake');
  if (state === 'unlocked') classes.push('unlocked');
  if (state === 'open') classes.push('is-open');

  return (
    <div className={classes.join(' ')} style={{ ['--chest-color' as string]: color }}>
      <img className="chest-state chest-closed" src={STATES.closed} alt="" draggable={false} />
      <img className="chest-state chest-open" src={STATES.open} alt="" draggable={false} />
    </div>
  );
}
