/**
 * Bühnen-IDs und Kantenmetadaten. Die 15 Pixel-Frame-Bühnen liegen als Rezepte
 * in `classFx/`, `mage_spacefold` bleibt als Altbühne in `mageT3Fx.ts`.
 */
export const STAGE_IDS = [
  'warrior_runebreach',
  'warrior_skyblades',
  'mage_spacefold',
  'mage_galaxy',
  'assassin_bladecircle',
  'assassin_nightthrone',
  'ranger_thorncage',
  'ranger_worldtree',
  'berserker_bloodring',
  'berserker_hellfall',
  'paladin_bulwark',
  'paladin_sevenjudgment',
  'healer_lifestream',
  'healer_lightcrown',
  'summoner_doublegrave',
  'summoner_hellthrone',
] as const;

export type StageId = (typeof STAGE_IDS)[number];

/**
 * Kantenmetadaten der Bühnen. Die Verankerung (`caster` oder `field`) steht in
 * der Bühnenbeschreibung selbst; hier liegt nur die tatsächliche halbe Breite
 * der Inszenierung für die Kantenkorrektur.
 */
export interface StageMeta {
  /** Halbe Breite der Inszenierung in Arena-Pixeln. */
  half: number;
}

export const STAGE_META: Record<StageId, StageMeta> = {
  warrior_runebreach: { half: 230 },
  warrior_skyblades: { half: 240 },
  mage_spacefold: { half: 230 },
  mage_galaxy: { half: 230 },
  assassin_bladecircle: { half: 200 },
  assassin_nightthrone: { half: 150 },
  ranger_thorncage: { half: 180 },
  ranger_worldtree: { half: 240 },
  berserker_bloodring: { half: 220 },
  berserker_hellfall: { half: 220 },
  paladin_bulwark: { half: 200 },
  paladin_sevenjudgment: { half: 240 },
  healer_lifestream: { half: 220 },
  healer_lightcrown: { half: 120 },
  summoner_doublegrave: { half: 220 },
  summoner_hellthrone: { half: 220 },
};
