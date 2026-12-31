/**
 * Zentrales Datenmodell für Runenlegion.
 * Alles, was im Run gespeichert wird, besteht ausschließlich aus serialisierbaren
 * Primitiven (keine Klasseninstanzen, keine Funktionen), damit Speichern/Laden
 * verlustfrei funktioniert.
 */

export type Rarity =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'mythic'
  | 'mystic';

export const RARITY_ORDER: Rarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
  'mythic',
  'mystic',
];

export interface RarityInfo {
  id: Rarity;
  label: string;
  /** Grundfarbe der Seltenheit */
  color: string;
  /** Weichere Farbe für Flächen */
  tint: string;
  /** CSS-Klasse für animierte Rahmen */
  frame: string;
  weight: number;
}

export const RARITY: Record<Rarity, RarityInfo> = {
  common: { id: 'common', label: 'Gewöhnlich', color: '#a9b1c4', tint: '#2a2f3d', frame: 'r-common', weight: 100 },
  uncommon: { id: 'uncommon', label: 'Ungewöhnlich', color: '#63d38a', tint: '#173327', frame: 'r-uncommon', weight: 58 },
  rare: { id: 'rare', label: 'Selten', color: '#5aa9ff', tint: '#132741', frame: 'r-rare', weight: 30 },
  epic: { id: 'epic', label: 'Episch', color: '#b478ff', tint: '#26143d', frame: 'r-epic', weight: 14 },
  legendary: { id: 'legendary', label: 'Legendär', color: '#ffc247', tint: '#33240a', frame: 'r-legendary', weight: 6 },
  mythic: { id: 'mythic', label: 'Mythisch', color: '#ff5a5a', tint: '#360f0f', frame: 'r-mythic', weight: 2.2 },
  mystic: { id: 'mystic', label: 'Mystisch', color: '#e5a6ff', tint: '#2b1533', frame: 'r-mystic', weight: 0.6 },
};

export const rarityRank = (r: Rarity): number => RARITY_ORDER.indexOf(r);

/**
 * Seltenheiten kommen auch aus Spielständen und damit aus ungeprüften Daten.
 * Unbekannte Werte fallen auf Gewöhnlich zurück, statt die Anzeige zu sprengen.
 */
export function normalizeRarity(value: unknown, fallback: Rarity = 'common'): Rarity {
  return typeof value === 'string' && RARITY_ORDER.includes(value as Rarity)
    ? (value as Rarity)
    : fallback;
}

/** Die vier spielbaren Grundklassen plus vier Unterstützungsklassen. */
export type ClassId =
  | 'warrior'
  | 'mage'
  | 'assassin'
  | 'ranger'
  | 'berserker'
  | 'paladin'
  | 'healer'
  | 'summoner';

export const CORE_CLASSES: ClassId[] = ['warrior', 'mage', 'assassin', 'ranger'];
export const SUPPORT_CLASSES: ClassId[] = ['berserker', 'paladin', 'healer', 'summoner'];
export const ALL_CLASSES: ClassId[] = [...CORE_CLASSES, ...SUPPORT_CLASSES];

export type Element =
  | 'physical'
  | 'fire'
  | 'ice'
  | 'lightning'
  | 'shadow'
  | 'holy'
  | 'nature'
  | 'arcane';

export const ELEMENT_LABEL: Record<Element, string> = {
  physical: 'Physisch',
  fire: 'Feuer',
  ice: 'Eis',
  lightning: 'Blitz',
  shadow: 'Schatten',
  holy: 'Heilig',
  nature: 'Natur',
  arcane: 'Arkan',
};

export const ELEMENT_COLOR: Record<Element, string> = {
  physical: '#d6d9e4',
  fire: '#ff8a4c',
  ice: '#7fd9ff',
  lightning: '#ffe36e',
  shadow: '#c07bff',
  holy: '#ffe9a8',
  nature: '#7ee08a',
  arcane: '#9aa6ff',
};

export type Row = 'front' | 'back';
export type EquipSlot = 'weapon' | 'armor' | 'ring' | 'amulet';

export const EQUIP_SLOTS: EquipSlot[] = ['weapon', 'armor', 'ring', 'amulet'];
export const EQUIP_SLOT_LABEL: Record<EquipSlot, string> = {
  weapon: 'Waffe',
  armor: 'Brustpanzer',
  ring: 'Ring',
  amulet: 'Amulett',
};

/* ------------------------------------------------------------------ */
/* Werte und Modifikatoren                                             */
/* ------------------------------------------------------------------ */

export interface Stats {
  hp: number;
  atk: number;
  def: number;
  /** Angriffe pro Sekunde */
  speed: number;
  /** Kritische Trefferchance 0..1 */
  crit: number;
  /** Kritischer Schadensmultiplikator, z. B. 1.5 */
  critDmg: number;
  /** Lebensraub als Anteil des verursachten Schadens 0..1 */
  lifesteal: number;
  /** Verstärkung von Heilung, 0.25 = +25 % */
  healPower: number;
}

export const STAT_LABEL: Record<keyof Stats, string> = {
  hp: 'Leben',
  atk: 'Angriff',
  def: 'Verteidigung',
  speed: 'Tempo',
  crit: 'Krit-Chance',
  critDmg: 'Krit-Schaden',
  lifesteal: 'Lebensraub',
  healPower: 'Heilung',
};

export type StatKey = keyof Stats;

export type PercentStat =
  | 'hpPct'
  | 'atkPct'
  | 'defPct'
  | 'speedPct'
  | 'critFlat'
  | 'critDmgFlat'
  | 'lifestealFlat'
  | 'healPowerFlat';

/** Additive Modifikatoren; werden in `stats.ts` zentral zusammengeführt. */
export interface StatMods {
  hpFlat?: number;
  atkFlat?: number;
  defFlat?: number;
  speedPct?: number;
  critFlat?: number;
  critDmgFlat?: number;
  lifestealFlat?: number;
  healPowerFlat?: number;
  hpPct?: number;
  atkPct?: number;
  defPct?: number;
}

/* ------------------------------------------------------------------ */
/* Fähigkeiten und Status                                              */
/* ------------------------------------------------------------------ */

export type TargetKind =
  | 'enemyMelee'
  | 'enemyLowest'
  | 'enemyHighestAtk'
  | 'enemyBackline'
  | 'enemyBacklineAll'
  | 'allEnemies'
  | 'randomEnemies2'
  | 'randomEnemies3'
  | 'self'
  | 'allyLowest'
  | 'allAllies';

export type StatusId =
  | 'burn'
  | 'poison'
  | 'bleed'
  | 'stun'
  | 'slow'
  | 'weaken'
  | 'vulnerable'
  | 'regen'
  | 'frost'
  | 'shock'
  | 'fortify'
  | 'sunder'
  | 'mark'
  | 'haste'
  | 'empower'
  | 'hex';

export interface StatusDef {
  id: StatusId;
  name: string;
  glyph: string;
  color: string;
  desc: string;
  /** Schaden über Zeit als Anteil des Angreifer-Angriffs pro Sekunde */
  dot?: number;
  /** Heilung pro Sekunde als Anteil der max. HP */
  hot?: number;
  debuff?: boolean;
  /** Maximale Stapel; Standard 1 (DoTs: 5). */
  maxStacks?: number;
  /** Wirkung je Stapel für Markierung (zusätzlicher Schaden). */
  perStack?: number;
}

export interface AbilityEffect {
  kind: 'damage' | 'heal' | 'shield' | 'status' | 'buff' | 'cleanse';
  target: TargetKind;
  /** bei damage: Multiplikator auf Angriff; bei heal/shield: Multiplikator auf Heilkraft */
  power?: number;
  element?: Element;
  status?: StatusId;
  duration?: number;
  stacks?: number;
  hits?: number;
  /** buff: Angriff/Verteidigung/Tempo für X Sekunden */
  buff?: 'atk' | 'def' | 'speed';
  /** damage: Bonus gegen Ziele unter der Lebensschwelle */
  execute?: { threshold: number; bonus: number };
  /** damage: Bonus gegen Ziele, die den Status tragen (z. B. Marke). */
  bonusVs?: { status: StatusId; bonus: number };
  /** damage: verbraucht alle Stapel des Status und rechnet je Stapel Bonus an. */
  detonate?: { status: StatusId; perStack: number };
  /**
   * damage: heilt den Wirker je Ziel der Fähigkeit (auch bei Block) um diesen
   * Anteil seines Angriffs. Bewusst Lifesteal, kein Heilzauber: skaliert mit
   * Angriff statt mit Heilung (`healPower`, Heilungsrelikt); die
   * Heilungsannahme des Ziels (z. B. Verhexung) gilt trotzdem.
   */
  healPerTarget?: number;
  /** damage: springt nach dem Primärziel auf ein weiteres Ziel über. */
  chain?: { power: number; statuses?: StatusId[]; duration?: number };
}

/* ------------------------------------------------------------------ */
/* Animationsbeschreibung                                              */
/* ------------------------------------------------------------------ */

/**
 * Bausteine der Fähigkeits-Animationen. Jede Fähigkeit und jeder Grundangriff
 * trägt eine eigene Kombination aus Form, Farbe, Anzahl und Bewegung; der
 * Renderer setzt daraus Wirker-Aufladung und Einschlag am Ziel zusammen.
 */
export type VfxForm =
  | 'slash'
  | 'thrust'
  | 'shockwave'
  | 'nova'
  | 'beam'
  | 'orb'
  | 'rain'
  | 'pillar'
  | 'chain'
  | 'blades'
  | 'sigil'
  | 'bloom'
  | 'quake'
  | 'vortex'
  | 'souls'
  | 'sanctuary'
  | 'frost'
  | 'blood'
  | 'holy'
  | 'arrow'
  /** Neue Tier-3/4-Signaturen */
  | 'runes'
  | 'constellation'
  | 'clones'
  | 'roots'
  | 'void'
  /** Bausteine des T3/T4-Neuaufbaus */
  | 'blade'
  | 'fissure'
  | 'banner'
  | 'dome'
  | 'fallblade'
  | 'crown'
  | 'lightwall'
  /** Bausteine der übrigen sieben Klassen */
  | 'well'
  | 'rift'
  | 'prismfan'
  /** Magier T3 – neues Kit */
  | 'prismcage'
  | 'conjunction'
  | 'cometlance'
  | 'eventhorizon'
  | 'hourglass'
  | 'afterimage'
  | 'wire'
  | 'volley'
  | 'grove'
  | 'hawk'
  | 'bloodring'
  | 'warcry'
  | 'dawn'
  | 'sundisc'
  | 'mercy'
  | 'halo'
  | 'soulscythe'
  | 'soulstream'
  | 'plaguelance'
  | 'bonechain'
  | 'bonewall'
  | 'ritual'
  | 'spring'
  | 'dawnsweep';

/** Wo eine Lage einer Fähigkeit verankert ist. */
export type VfxAnchor = 'caster' | 'group' | 'target' | 'front' | 'field' | 'sky';

/**
 * Eine Lage der neuen Bildsprache. Die Hauptform trägt die Silhouette, die
 * weiteren Lagen bauen Ort, Boden und Nachhall. `at` entscheidet, ob die Lage
 * am Wirker, an der Gruppe, am Ziel oder über dem Feld erscheint.
 */
export interface VfxLayer {
  form: VfxForm;
  at: VfxAnchor;
  /** Verzögerung in Sekunden innerhalb des Effekts. */
  delay?: number;
  color?: string;
  accent?: string;
  count?: number;
  size?: number;
  mirror?: boolean;
}

/** Grammatik einer Ultimate-Bühne. */
export type VfxStageGrammar = 'rise' | 'open' | 'descend' | 'encircle';

/** Ein Beat der Bühnen-Timeline; `at` ist der Anteil 0..1 der Bühne. */
export interface VfxStageBeat {
  at: number;
  label: string;
}

/**
 * Eigene Bühne einer Ultimate. Der Renderer schaltet über `id`, nicht über die
 * Klasse; dadurch können T3 und T4 derselben Klasse verschiedene Bühnen haben.
 */
export interface VfxStage {
  id: string;
  grammar: VfxStageGrammar;
  anchor: VfxAnchor;
  /**
   * Ausrichtung: am ersten Ziel (Standard) oder an der gegnerischen Front.
   * Heil- und Schildultimaten treffen zuerst einen Verbündeten; ihre Bühne
   * gehört trotzdem zur Gegnerseite.
   */
  aim?: 'target' | 'front';
  /** Das eine Requisit, das nur diese Bühne benutzt. */
  prop: string;
  /** Was nach der Bühne auf dem Feld bleibt. */
  residue: string;
  beats: VfxStageBeat[];
  /** Dauer in Millisekunden. */
  duration: number;
}

export interface VfxSpec {
  form: VfxForm;
  /** Hauptfarbe des Effekts */
  color: string;
  /** Kontrastfarbe für Kern und Splitter */
  accent?: string;
  /** Zweiter Effekt am Ziel (z. B. Blüten nach einem Hieb) */
  follow?: VfxForm;
  /** Anzahl gezeichneter Elemente (Splitter, Pfeile, Klingen) */
  count?: number;
  /** Ausbreitung/Radius in Pixeln */
  size?: number;
  /** Projektilsorte für Grundangriff oder Zauber */
  projectile?: ProjectileKind;
  /** Effekt beginnt am Himmel und fällt herab */
  sky?: boolean;
  /** Neue, geschichtete Bildsprache. Wenn gesetzt, zeichnet der Renderer Lagen. */
  layers?: VfxLayer[];
  /** Eigene Ultimate-Bühne. Nur für Ultimaten gedacht. */
  stage?: VfxStage;
}

export interface BasicAttackDef {
  name: string;
  desc: string;
  element: Element;
  /** Multiplikator auf den Angriff */
  power: number;
  hits?: number;
  /** Ein zweites Ziel wird mit einem Anteil des Angriffs getroffen. */
  secondary?: { power: number };
  /** Chance, beim Treffer einen Statuseffekt auszulösen */
  onHit?: { status: StatusId; chance: number; duration: number; stacks?: number };
  vfx: VfxSpec;
}

export interface AbilityDef {
  id: string;
  name: string;
  desc: string;
  /** Abklingzeit in Sekunden */
  cooldown: number;
  element: Element;
  effects: AbilityEffect[];
  /** Beschwörung von Dienern (Gegner oder Beschwörer). */
  summon?: { enemyId: string; count: number; scale?: number };
  /** Mehrere verschiedene Beschwörungen in einer Fähigkeit (Tier-3-Ultimate). */
  summons?: { enemyId: string; count: number; scale?: number }[];
  /** Eigene Animation dieser Fähigkeit */
  vfx?: VfxSpec;
  /** Selbstkosten als Anteil der maximalen Lebenspunkte, vor den Effekten bezahlt. */
  cost?: number;
}

/* ------------------------------------------------------------------ */
/* Klassen und Einheiten                                               */
/* ------------------------------------------------------------------ */

export interface EvolutionDef {
  tier: 1 | 2 | 3 | 4;
  name: string;
  title: string;
  desc: string;
  stats: Stats;
  abilityIds: string[];
  /** Eigener Grundangriff dieser Stufe */
  basic: BasicAttackDef;
  passive: string;
}

/** Mechanisch wirksame Passive (in Kampf-Engine und Werteberechnung implementiert). */
export type PassiveHook =
  | { kind: 'teamShieldStart'; value: number }
  | { kind: 'cleaveChance'; chance: number; factor: number }
  | { kind: 'healOnAbility'; value: number }
  | { kind: 'abilityEcho'; chance: number; factor: number }
  | { kind: 'lowHpAtk'; threshold: number; value: number }
  | { kind: 'executeMastery'; threshold: number; value: number }
  | { kind: 'critBleed'; duration: number }
  | { kind: 'attackEveryThird'; factor: number }
  | { kind: 'pierceShot'; factor: number }
  | { kind: 'healEveryThird'; value: number }
  | { kind: 'cleanseOnHeal'; count: number }
  | { kind: 'autoSummon'; seconds: number; enemyId: string; scale?: number }
  /** Anteil der max. HP als Schild pro besiegtem Gegner (0.04 = 4 %). */
  | { kind: 'shieldOnKill'; value: number }
  | { kind: 'abilityCdReduction'; value: number }
  | { kind: 'poisonBonusStack'; value: number };

export interface PassiveSet {
  hooks: PassiveHook[];
  mods?: StatMods;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  role: string;
  element: Element;
  row: Row;
  /** Gruppen-Tag für Synergien */
  tags: string[];
  rarity: Rarity;
  /** Symbol auf dem Automaten */
  symbol: string;
  /** Gewichtung auf den Walzen (zentral konfigurierbar) */
  symbolWeight: number;
  /** Farbpalette für Sprite & Symbol; `ring` ist der Innenring im Kampf. */
  palette: { base: string; accent: string; skin: string; hair: string; glow: string; ring: string };
  evolutions: EvolutionDef[];
}

export interface UnitInstance {
  id: string;
  classId: ClassId;
  /** Anzeigename, kann durch Ereignisse verändert werden */
  name: string;
  level: number;
  xp: number;
  /** Entwicklungsstufe 1..(evolutions.length) */
  tier: number;
  absorbPoints: number;
  /** aktuelle Lebenspunkte zwischen Kämpfen */
  hp: number;
  equipment: Partial<Record<EquipSlot, string>>;
  imprints: string[];
  /** true, wenn die Einheit im aktuellen Run bereits absorbiert wurde (Statistik) */
  absorbs: number;
}

export interface TeamSlot {
  unitId: string;
}

/* ------------------------------------------------------------------ */
/* Gegenstände, Relikte, Cores, Imprints                               */
/* ------------------------------------------------------------------ */

export type EquipEffect =
  | { kind: 'burnOnHit'; chance: number; power: number; duration: number }
  | { kind: 'poisonOnHit'; chance: number; power: number; duration: number }
  | { kind: 'thorns'; power: number }
  | { kind: 'healOnKill'; power: number }
  | { kind: 'execute'; threshold: number; power: number }
  | { kind: 'firstStrike'; power: number };

export interface ItemDef {
  id: string;
  name: string;
  slot: EquipSlot;
  rarity: Rarity;
  stats: StatMods;
  /** Klassenanforderung; leer = für alle Klassen */
  classReq?: ClassId[];
  effects?: EquipEffect[];
  desc: string;
  price: number;
  /** Icon-Variante für die prozedurale Icon-Zeichnung */
  icon: 'sword' | 'staff' | 'dagger' | 'bow' | 'heavy' | 'robe' | 'plate' | 'ring' | 'amulet' | 'tome';
  flavor?: string;
}

export type RelicEffect =
  | { kind: 'stat'; stat: keyof StatMods; value: number; scope: 'all' | ClassId[] }
  | { kind: 'goldMult'; value: number }
  | { kind: 'spinCostMult'; value: number }
  | { kind: 'reviveOnce'; value: number }
  | { kind: 'teamSize'; value: number }
  | { kind: 'damageVsBoss'; value: number }
  | { kind: 'healingMult'; value: number }
  | { kind: 'startShield'; value: number }
  | { kind: 'extraAbsorbPoints'; value: number };

export interface RelicDef {
  id: string;
  name: string;
  rarity: Rarity;
  /** belegte Reliktplätze */
  slotCost: number;
  desc: string;
  flavor: string;
  effects: RelicEffect[];
  icon: 'phoenix' | 'coin' | 'blood' | 'crystal' | 'crown' | 'colossus' | 'curse' | 'forest' | 'dragon' | 'shield';
  price: number;
}

export interface CoreDef {
  id: string;
  name: string;
  rarity: Rarity;
  desc: string;
  flavor: string;
  price: number;
  effect:
    | { kind: 'weights'; multiplier: number; tier: 'high' | 'low' }
    | { kind: 'classFocus'; classId: ClassId; multiplier: number }
    | { kind: 'wild'; weight: number }
    | { kind: 'reelReroll'; count: number }
    | { kind: 'duplicateLine'; extra: number }
    | { kind: 'badLuckRefund'; fraction: number };
  icon: 'lever' | 'dice' | 'prism' | 'focus' | 'double' | 'luck';
}

export interface ImprintDef {
  id: string;
  name: string;
  rarity: Rarity;
  desc: string;
  stats: StatMods;
  icon: 'fang' | 'venom' | 'blood' | 'feather' | 'iron' | 'heart' | 'eye' | 'leaf';
  price: number;
}

export interface SynergyTier {
  count: number;
  desc: string;
  stats?: StatMods;
  scope?: 'all' | Row | ClassId[];
  extra?: 'lifesteal' | 'critDmg' | 'shieldStart' | 'healPower';
  value?: number;
}

export interface SynergyDef {
  id: string;
  name: string;
  tags: string[];
  desc: string;
  tiers: SynergyTier[];
  icon: string;
}

/* ------------------------------------------------------------------ */
/* Gegner, Begegnungen, Gebiete                                        */
/* ------------------------------------------------------------------ */

export type EnemySpriteKind =
  | 'goblin'
  | 'shaman'
  | 'wolf'
  | 'spider'
  | 'treant'
  | 'skeleton'
  | 'darkmage'
  | 'knight'
  | 'imp'
  | 'golem'
  | 'dragon'
  | 'slime'
  | 'bone_colossus'
  | 'wraith_devourer'
  | 'demon_tyrant';

export interface EnemyDef {
  id: string;
  name: string;
  sprite: EnemySpriteKind;
  rarity: Rarity;
  element: Element;
  row: Row;
  hp: number;
  atk: number;
  def: number;
  speed: number;
  crit: number;
  critDmg: number;
  abilityIds: string[];
  boss?: boolean;
  /** Zweite Phase: ab 50 % Leben */
  phase2?: { atkPct: number; speedPct: number; abilityIds?: string[]; summon?: { enemyId: string; count: number }; shout: string };
  desc: string;
}

export type EventEffectKind =
  | 'gold'
  | 'damageTeam'
  | 'healTeam'
  | 'relic'
  | 'item'
  | 'imprint'
  | 'core'
  | 'absorb'
  | 'material'
  | 'unit';

export interface EventEffect {
  kind: EventEffectKind;
  value?: number;
  rarity?: Rarity;
  label?: string;
}

export interface EventChoice {
  label: string;
  hint: string;
  /** Nur auswählbar, wenn das Gold reicht / Einheiten bereitstehen */
  requires?: { gold?: number; unit?: boolean };
  effects: EventEffect[];
  outcome: string;
}

export interface EventDef {
  id: string;
  title: string;
  intro: string;
  /** Symbol im Ereignis-Kopf (Pixelraster aus src/ui/icons.tsx). */
  icon: string;
  regionIds: number[];
  choices: EventChoice[];
}

export interface RegionDef {
  id: number;
  name: string;
  subtitle: string;
  desc: string;
  /** CSS-Farben für Hintergrund und Akzente */
  palette: { deep: string; mid: string; glow: string; fog: string };
  enemyPool: string[];
  elitePool: string[];
  bossId: string;
  eventIds: string[];
}

export interface EncounterDef {
  id: string;
  regionId: number;
  depth: number;
  enemies: string[];
  elite?: boolean;
  boss?: boolean;
  intro: string;
}

/* ------------------------------------------------------------------ */
/* Abenteuerkarte                                                      */
/* ------------------------------------------------------------------ */

export type NodeType =
  | 'battle'
  | 'elite'
  | 'boss'
  | 'treasure'
  | 'event'
  | 'shop'
  | 'rest'
  | 'forge'
  | 'altar'
  | 'secret'
  | 'portal';

export interface MapNode {
  id: string;
  /** Spalte (0-basiert) */
  depth: number;
  /** Fahrspur 0..2 */
  lane: number;
  type: NodeType;
  /** IDs erreichbarer Knoten in der nächsten Spalte */
  next: string[];
  visited: boolean;
  /** Nur Boss-/Sonderfälle */
  encounterId?: string;
  /** Seed für Begegnung, Loot und Belohnungen dieses Knotens */
  seed: number;
  /** Kartenbeschriftung (z. B. Bossname) */
  label?: string;
}

export interface RegionMap {
  regionId: number;
  nodes: MapNode[];
  columns: number;
  startNodeIds: string[];
}

/* ------------------------------------------------------------------ */
/* Beute, Belohnungen, Händler                                         */
/* ------------------------------------------------------------------ */

export type RewardKind = 'unit' | 'item' | 'relic' | 'core' | 'imprint' | 'gold' | 'material';

export interface RewardOffer {
  id: string;
  kind: RewardKind;
  rarity: Rarity;
  label: string;
  desc: string;
  gold?: number;
  unit?: { classId: ClassId; tier: number; level: number; absorbPoints: number };
  itemId?: string;
  relicId?: string;
  coreId?: string;
  imprintId?: string;
  material?: string;
}

export interface ShopOffer {
  id: string;
  kind: RewardKind;
  price: number;
  label: string;
  desc: string;
  rarity: Rarity;
  itemId?: string;
  relicId?: string;
  coreId?: string;
  imprintId?: string;
  unit?: { classId: ClassId; tier: number; level: number };
  sold?: boolean;
}

/* ------------------------------------------------------------------ */
/* Kampf                                                               */
/* ------------------------------------------------------------------ */

export interface ActiveStatus {
  id: StatusId;
  /** verbleibende Sekunden */
  remaining: number;
  stacks: number;
  /** Schaden/Heilung pro Sekunde */
  power: number;
  sourceName?: string;
}

export interface CombatBuff {
  stat: 'atk' | 'def' | 'speed';
  pct: number;
  remaining: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Combatant {
  uid: string;
  side: 'player' | 'enemy';
  name: string;
  classId?: ClassId;
  enemyId?: string;
  sprite: EnemySpriteKind | null;
  tier: number;
  isBoss: boolean;
  /** Anführer einer Elitegruppe; rein darstellerisch. */
  isElite?: boolean;
  row: Row;
  slot: number;
  stats: Stats;
  maxHp: number;
  hp: number;
  shield: number;
  statuses: ActiveStatus[];
  abilityIds: string[];
  abilityCds: Record<string, number>;
  attackTimer: number;
  attacksMade: number;
  buffs: CombatBuff[];
  damageDealt: number;
  healingDone: number;
  unitId?: string;
  phase: number;
  /** Rein darstellerische Größe von Beschwörungen (1 = normale Gegnerhöhe). */
  scale?: number;
}

export interface CombatEvent {
  /** Simulationszeit in ms */
  t: number;
  type:
    | 'start'
    | 'attack'
    | 'ability'
    | 'damage'
    | 'heal'
    | 'shield'
    | 'status'
    | 'death'
    | 'revive'
    | 'phase'
    | 'summon'
    | 'move'
    | 'dodge'
    | 'block'
    | 'end';
  sourceUid?: string;
  targetUid?: string;
  text?: string;
  amount?: number;
  crit?: boolean;
  element?: Element;
  statusId?: StatusId;
  /** Erreichte Stapelzahl eines angewendeten Statuseffekts. */
  stacks?: number;
  /** Von einer Reinigung tatsächlich entfernte negative Effekte. */
  removedStatuses?: StatusId[];
  hpAfter?: number;
  shieldAfter?: number;
  targetName?: string;
  sourceName?: string;
  snapshot?: CombatantSnapshot;
  duration?: number;
  /** Position des Auslösers zum Ereigniszeitpunkt */
  x?: number;
  y?: number;
  /** Zielposition (Bewegung, Projektil) */
  toX?: number;
  toY?: number;
  /** Reisezeit eines Projektils in ms; der Treffer erfolgt genau bei t */
  travelMs?: number;
  /** Art des Geschosses für die Darstellung */
  projectile?: ProjectileKind;
  /** Ultimative Fähigkeit – eigene, deutlich größere Darstellung */
  ultimate?: boolean;
  /** Heilung/Schild/Buff auf Verbündete – Darstellung als Segen */
  support?: boolean;
  /** Auslösende Fähigkeit – für die Zuordnung von Darstellung und Treffer */
  abilityId?: string;
  /**
   * Explizite Mechanik-Attribution. Damit lassen sich Detonation, Kettensprung,
   * Lifesteal und Stun-Resistenz in Log, Tests und Balance-Auswertung
   * unterscheiden, ohne den Ereignistyp aufzublähen.
   */
  mechanic?: 'detonate' | 'chain' | 'lifesteal' | 'stun-resist';
}

export type ProjectileKind =
  | 'arrow'
  | 'shadowarrow'
  | 'fire'
  | 'ice'
  | 'lightning'
  | 'arcane'
  | 'shadow'
  | 'holy'
  | 'nature'
  | 'rock'
  | 'dagger'
  | 'axe'
  | 'hammer'
  | 'spear'
  | 'thorn'
  | 'spirit'
  | 'star'
  | 'soul'
  /** Magier T3 – Splitterstrahl */
  | 'prism';

export interface ArenaMove {
  uid: string;
  t0: number;
  t1: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  mode: 'walk' | 'run' | 'dash' | 'kite' | 'knock' | 'dodge' | 'shift';
}

/**
 * Positionsprobe eines Simulationsschritts. Die Wiedergabe interpoliert
 * zwischen diesen Proben; dadurch kann keine Überlappung von
 * Bewegungssegmenten mehr zu Sprüngen führen.
 */
export interface ArenaTrackPoint {
  t: number;
  x: number;
  y: number;
  /** Fortbewegungsart in diesem Schritt, null = steht. */
  mode: ArenaMove['mode'] | null;
}

export interface ArenaProjectile {
  uid: string;
  kind: ProjectileKind;
  t0: number;
  t1: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  sourceUid: string;
  targetUid: string;
}

/**
 * Zeitliche Hüllkurve der Arena. Die Positionen ergeben sich aus den
 * Positionsproben je Simulationsschritt (lineare Interpolation), alles andere
 * aus den Ereignissen. `moves` bleibt für die Kompatibilität mit älteren
 * Spielständen erhalten, die noch keine Proben enthalten.
 * Damit bleibt die Darstellung vollständig von der Berechnung getrennt.
 */
export interface ArenaTimeline {
  width: number;
  height: number;
  moves: ArenaMove[];
  /** Positionsproben je Einheit (eine pro Simulationsschritt). */
  tracks: Record<string, ArenaTrackPoint[]>;
  projectiles: ArenaProjectile[];
}

export interface CombatantSnapshot {
  uid: string;
  name: string;
  side: 'player' | 'enemy';
  classId?: ClassId;
  enemyId?: string;
  sprite: EnemySpriteKind | null;
  tier: number;
  isBoss: boolean;
  isElite?: boolean;
  /** 1 = normal, 2 = zweite Bossphase; bleibt bis zum Kampfende. */
  phase?: number;
  /** Darstellungsgröße von Beschwörungen; Helden bleiben bei ihren Stufenhöhen. */
  scale?: number;
  row: Row;
  slot: number;
  maxHp: number;
  /** Schild zu Beginn des Kampfes; fehlt in alten Spielständen. */
  shield?: number;
  unitId?: string;
  /** Startposition in der Arena (logische Einheiten) */
  x?: number;
  y?: number;
  /** Angriffsreichweite für Tooltip/Anzeige */
  range?: number;
}

export interface CombatUnitFinal {
  uid: string;
  hp: number;
  maxHp: number;
  shield: number;
}

export interface CombatResult {
  winner: 'player' | 'enemy';
  durationMs: number;
  events: CombatEvent[];
  combatants: CombatantSnapshot[];
  finalUnits: CombatUnitFinal[];
  playerDamage: number;
  enemyDamage: number;
  log: string[];
  arena?: ArenaTimeline;
}

/* ------------------------------------------------------------------ */
/* Run-Zustand                                                         */
/* ------------------------------------------------------------------ */

export type Screen =
  | 'menu'
  | 'classSelect'
  | 'map'
  | 'slot'
  | 'roster'
  | 'team'
  | 'absorb'
  | 'inventory'
  | 'combat'
  | 'reward'
  | 'treasure'
  | 'shop'
  | 'rest'
  | 'event'
  | 'altar'
  | 'forge'
  | 'runEnd';

export interface CombatSetup {
  enemyIds: string[];
  elite: boolean;
  /** Index des Elite-Anführers in `enemyIds`; fehlt in alten Spielständen. */
  eliteIndex?: number;
  boss: boolean;
  intro: string;
  nodeId: string;
  enemyName: string;
  regionId: number;
  /** Optionaler Arena-Hintergrund (Testkämpfe, Sonderbegegnungen) */
  theme?: string;
  /** Optionales Gegner-Level (überschreibt die Gebietsberechnung, z. B. Testkampf) */
  advLevel?: number;
}

/** Freie Aufstellung: Position je Einheit in Arena-Koordinaten. */
export type Formation = Record<string, Vec2>;

export interface RunState {
  seed: number;
  rng: number;
  heroClass: ClassId;
  regionId: number;
  /** 0-basiert: aktueller Knoten-Index in der Region */
  depth: number;
  maps: RegionMap[];
  currentNodeId: string | null;
  /** Knoten, die als Nächstes betreten werden können */
  available: string[];
  gold: number;
  materials: Record<string, number>;
  roster: UnitInstance[];
  team: (TeamSlot | null)[];
  teamSize: number;
  inventory: string[];
  /** Noch nicht zugewiesene Imprints */
  imprintInventory: string[];
  relicIds: string[];
  relicSlots: number;
  coreIds: string[];
  coreSlots: number;
  spinned: number;
  spinsTotal: number;
  /** Ergebnis des letzten Drehs (persistiert für Anzeige nach Reload) */
  lastSpin: SpinRecord | null;
  /** Aktuell ausstehende Belohnungen */
  rewardOffers: RewardOffer[];
  rewardSource: 'battle' | 'elite' | 'boss' | 'treasure' | 'event' | 'secret' | null;
  rewardPicked: string | null;
  shopOffers: ShopOffer[];
  shopNodeId: string | null;
  activeCombat: CombatSetup | null;
  /** Combat-Ergebnis zum Nachspielen/Anzeigen */
  combatLog: CombatResult | null;
  /** true, sobald das Kampfergebnis angewendet wurde */
  combatResolved: boolean;
  /** Vom Spieler festgelegte Arena-Aufstellung (Einheiten-ID -> Position) */
  formation: Formation;
  /** Ausstehende Truhenbelohnungen */
  chest: { offers: RewardOffer[]; opened: boolean; rarity: Rarity } | null;
  eventId: string | null;
  eventOutcome: string | null;
  restUsed: boolean;
  altarUsed: boolean;
  nodeResolved: boolean;
  screen: Screen;
  stats: { battlesWon: number; elitesWon: number; bossesWon: number; unitsAbsorbed: number; goldEarned: number; damageDealt: number };
  startedAt: number;
  finished: null | 'victory' | 'defeat';
  metaRecorded: boolean;
  regionCleared: number;
  log: string[];
}

export interface SpinRecord {
  grid: (ClassId | 'wild')[][];
  lines: { index: number; classId: ClassId; cells: [number, number][]; rarity?: Rarity }[];
  refunded: boolean;
  cost: number;
  results: {
    classId: ClassId;
    tier: number;
    count: number;
    destination: 'team' | 'reserve';
    /** Fehlt in Spielständen, die vor der Automaten-Seltenheit erstellt wurden. */
    rarity?: Rarity;
    level?: number;
  }[];
  duplicateBonus: number;
}

export interface MetaState {
  runsStarted: number;
  runsWon: number;
  bestDepth: number;
  bestRegion: number;
  unlocks: string[];
}

export interface Settings {
  speed: 1 | 2 | 4;
  reducedMotion: boolean;
  showTooltips: boolean;
}

export interface SaveData {
  version: number;
  meta: MetaState;
  settings: Settings;
  run: RunState | null;
}
