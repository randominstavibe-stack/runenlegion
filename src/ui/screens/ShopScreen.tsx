import { CLASSES } from '../../game/data/classes';
import { CORES, IMPRINTS, RELICS } from '../../game/data/relics';
import { ITEMS } from '../../game/data/items';
import { gameStore, useGame } from '../../game/store';
import { canClaimReward } from '../../game/systems/run';
import { RARITY } from '../../game/types';
import { Icon } from '../icons';
import { UnitSprite } from '../Sprites';
import { Panel, RarityTag } from '../components';
import { Tooltip } from '../Tooltip';
import { RewardTip } from '../Tooltips';
import { kindLabel } from '../format';

export function ShopScreen() {
  const { save } = useGame();
  const run = save.run;
  if (!run) return null;

  return (
    <div className="screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">Händler</div>
          <h1 className="screen-title">Der fahrende Reliquienhändler</h1>
          <p className="screen-sub">
            „Gold gegen Macht – ein fairer Handel, solange der Vorrat reicht.“ Der Bestand richtet
            sich nach Gebiet und Fortschritt.
          </p>
        </div>
        <div className="row">
          <span className="pill goldpill"><Icon name="coin" /> {run.gold} Gold</span>
          <button className="btn btn-gold" onClick={() => gameStore.leaveShop()}>
            Weiter zur Karte
          </button>
        </div>
      </div>

      <div className="shop-grid">
        {run.shopOffers.map((offer) => {
          const check = canClaimReward(run, {
            id: offer.id,
            kind: offer.kind,
            rarity: offer.rarity,
            label: offer.label,
            desc: offer.desc,
            itemId: offer.itemId,
            relicId: offer.relicId,
            coreId: offer.coreId,
            imprintId: offer.imprintId,
          });
          const affordable = run.gold >= offer.price;
          const disabled = !!offer.sold || !check.ok || !affordable;
          return (
            <div
              key={offer.id}
              className="card shop-card"
              data-rarity={offer.rarity}
              style={{ ['--rarity' as string]: RARITY[offer.rarity].color }}
            >
              {['epic', 'legendary', 'mythic', 'mystic'].includes(offer.rarity) ? (
                <div className="aura-particles" aria-hidden="true"><span /><span /><span /><span /><span /></div>
              ) : null}
              <div className="shop-head">
                {offer.kind === 'unit' && offer.unit ? (
                  <UnitSprite classId={offer.unit.classId} tier={offer.unit.tier} size={54} />
                ) : offer.kind === 'item' && offer.itemId ? (
                  <Icon name={ITEMS[offer.itemId]?.icon ?? 'sword'} />
                ) : offer.kind === 'relic' && offer.relicId ? (
                  <Icon name={(RELICS[offer.relicId]?.icon ?? 'crown') as never} />
                ) : offer.kind === 'core' && offer.coreId ? (
                  <Icon name={(CORES[offer.coreId]?.icon ?? 'prism') as never} />
                ) : offer.kind === 'imprint' && offer.imprintId ? (
                  <Icon name={(IMPRINTS[offer.imprintId]?.icon ?? 'heart') as never} />
                ) : (
                  <Icon name="spark" />
                )}
                <div style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <Tooltip content={<RewardTip offer={offer} />}>
                      <b style={{ fontSize: 13.5 }}>{offer.label}</b>
                    </Tooltip>
                  </div>
                  <div className="row" style={{ gap: 5, marginTop: 3 }}>
                    <RarityTag rarity={offer.rarity} />
                    <span className="tag">{kindLabel(offer.kind)}</span>
                  </div>
                  <div className="tiny dim" style={{ marginTop: 4, color: 'var(--muted)' }}>
                    {offer.desc}
                  </div>
                  {offer.kind === 'unit' && offer.unit ? (
                    <div className="tiny" style={{ marginTop: 3, color: CLASSES[offer.unit.classId].palette.glow }}>
                      Stufe {offer.unit.tier} · {CLASSES[offer.unit.classId].name}
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="shop-foot">
                <span className="price"><Icon name="coin" /> {offer.price}</span>
                <button
                  className={`btn btn-sm ${offer.sold ? 'btn-ghost' : 'btn-gold'}`}
                  disabled={disabled}
                  onClick={() => gameStore.buy(offer.id)}
                >
                  {offer.sold
                    ? 'Verkauft'
                    : !affordable
                      ? 'Zu wenig Gold'
                      : !check.ok
                        ? check.reason ?? 'Nicht verfügbar'
                        : 'Kaufen'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <Panel title="Hinweise" className="flat" >
        <div className="small muted">
          Ausrüstung ist pro Run einzigartig. Relikte belegen je nach Stärke ein bis zwei Plätze
          (aktuell {run.relicIds.length} aktiv). Cores verändern den Automaten und sind auf zwei
          Plätze begrenzt. Beim Verlassen des Ladens geht es zurück auf die Karte.
        </div>
      </Panel>
    </div>
  );
}
