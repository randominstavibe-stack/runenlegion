import { CLASSES } from '../game/data/classes';
import { CORES, IMPRINTS, RELICS } from '../game/data/relics';
import { ITEMS } from '../game/data/items';
import { useGame } from '../game/store';
import { canClaimReward } from '../game/systems/run';
import type { RewardOffer } from '../game/types';
import { RARITY } from '../game/types';
import { Icon } from './icons';
import { UnitSprite } from './Sprites';
import { RarityTag } from './components';
import { Tooltip } from './Tooltip';
import { RewardTip } from './Tooltips';
import { kindLabel, modLines } from './format';

/**
 * Eine Belohnungskarte – geteilt von Kampfbelohnung und Schatzkammer.
 *
 * Beide Oberflächen zeigen dieselben Angebote (Einheit, Ausrüstung, Relikt,
 * Core, Imprint, Gold) und dieselben Sperrgründe. Vorher lagen hier zwei
 * Kopien mit abweichender Beschreibung; jetzt gibt es eine Karte, einen
 * Rahmen und eine Fußzeile.
 */

function offerIcon(offer: RewardOffer) {
  if (offer.kind === 'item' && offer.itemId) return <Icon name={ITEMS[offer.itemId]?.icon ?? 'sword'} />;
  if (offer.kind === 'relic' && offer.relicId) return <Icon name={(RELICS[offer.relicId]?.icon ?? 'crown') as never} />;
  if (offer.kind === 'core' && offer.coreId) return <Icon name={(CORES[offer.coreId]?.icon ?? 'prism') as never} />;
  if (offer.kind === 'imprint' && offer.imprintId) return <Icon name={(IMPRINTS[offer.imprintId]?.icon ?? 'heart') as never} />;
  if (offer.kind === 'gold') return <Icon name="coin" />;
  return <Icon name="spark" />;
}

function OfferDetails({ offer }: { offer: RewardOffer }) {
  if (offer.kind === 'unit' && offer.unit) {
    const cls = CLASSES[offer.unit.classId];
    return (
      <div>
        <div className="small muted">{cls.role}</div>
        <div className="tiny dim" style={{ marginTop: 3 }}>
          Stufe {offer.unit.tier} · Level {offer.unit.level}
        </div>
        <div className="tiny" style={{ marginTop: 5, color: cls.palette.glow }}>
          {cls.evolutions[offer.unit.tier - 1].title}
        </div>
      </div>
    );
  }
  if (offer.kind === 'item' && offer.itemId) {
    const item = ITEMS[offer.itemId];
    return (
      <div>
        <div className="small muted">{item?.desc}</div>
        <div className="tiny dim" style={{ marginTop: 4 }}>
          {modLines(item?.stats).map((m) => m.value).join(' · ') || 'Sondereffekt'}
        </div>
        {item?.classReq ? <div className="tiny bad">Nur: {item.classReq.map((c) => CLASSES[c].name).join(', ')}</div> : null}
      </div>
    );
  }
  if (offer.kind === 'relic' && offer.relicId) {
    const relic = RELICS[offer.relicId];
    return (
      <div>
        <div className="small muted">{relic?.desc}</div>
        <div className="tiny dim" style={{ marginTop: 4 }}>
          {(relic?.slotCost ?? 1) === 1 ? '1 Reliktplatz' : `${relic?.slotCost} Reliktplätze`}
        </div>
      </div>
    );
  }
  if (offer.kind === 'core' && offer.coreId) {
    return <div className="small muted">{CORES[offer.coreId]?.desc}</div>;
  }
  if (offer.kind === 'imprint' && offer.imprintId) {
    const imp = IMPRINTS[offer.imprintId];
    // Die Beschreibung nennt den Wert bereits („+7 % Lebensraub“) – keine
    // zweite, abweichend formatierte Zeile darunter.
    return <div className="small muted">{imp?.desc}</div>;
  }
  return <div className="small muted">{offer.desc}</div>;
}

export function RewardCard({
  offer,
  onTake,
  pickedId = null,
}: {
  offer: RewardOffer;
  onTake: () => void;
  /** ID der bereits gewählten Karte; alle anderen werden dann gesperrt. */
  pickedId?: string | null;
}) {
  const { save } = useGame();
  const run = save.run;
  if (!run) return null;
  const claim = canClaimReward(run, offer);
  const isPicked = pickedId === offer.id;
  const blocked = pickedId ? !isPicked : !claim.ok;

  return (
    <Tooltip content={<RewardTip offer={offer} />}>
      <button
        className="card reward-card"
        data-rarity={offer.rarity}
        style={{ ['--rarity' as string]: RARITY[offer.rarity].color }}
        disabled={blocked}
        onClick={onTake}
        aria-pressed={pickedId ? isPicked : undefined}
      >
        {['epic', 'legendary', 'mythic', 'mystic'].includes(offer.rarity) ? (
          <div className="aura-particles" aria-hidden="true"><span /><span /><span /><span /><span /></div>
        ) : null}
        <span className="reward-kind">{kindLabel(offer.kind)}</span>
        <div className="reward-art">
          {offer.kind === 'unit' && offer.unit ? (
            <UnitSprite classId={offer.unit.classId} tier={offer.unit.tier} size={116} />
          ) : (
            offerIcon(offer)
          )}
        </div>
        <div className="card-body">
          <div className="row-between" style={{ marginBottom: 4 }}>
            <h4>{offer.label}</h4>
            <RarityTag rarity={offer.rarity} />
          </div>
          <OfferDetails offer={offer} />
          <div className="reward-foot">
            <span>{pickedId ? 'Belohnung gesichert' : 'Eine Wahl'}</span>
            <span>
              {isPicked
                ? 'Gewählt ✓'
                : pickedId
                  ? 'Nicht gewählt'
                  : claim.ok
                    ? 'Klicken zum Nehmen'
                    : claim.reason}
            </span>
          </div>
        </div>
        {isPicked ? <span className="selected-badge" /> : null}
      </button>
    </Tooltip>
  );
}
