export type BreedId =
  | 'orange'
  | 'cow'
  | 'mainecoon'
  | 'ragdoll'
  | 'tabby'
  | 'sphynx'
  | 'calico'
  | 'siamese'
  | 'munchkin'
  | 'blackcat'
  | 'british'
  | 'bengal';

export type PatchId =
  | 'cucumber_jump'
  | 'liquid_cat'
  | 'knead_drain'
  | 'tail_rebellion'
  | 'push_cup';

export type SummonId =
  | 'dog_bite'
  | 'dayun_truck'
  | 'roomba'
  | 'box_drop'
  | 'laser_dot'
  | 'cucumber_rain'
  | 'catnip_cloud'
  | 'goose_charge'
  | 'shark_chomp';

export type ScrollId =
  | 'super_armor'
  | 'dispel'
  | 'frost_snow'
  | 'cyclone'
  | 'thunder_strike'
  | 'chakra_surge'
  | 'counter_paw';

export type ArenaId =
  | 'coder_desk'
  | 'living_room'
  | 'kitchen_counter'
  | 'midnight_alley'
  | 'winter_snow';

export type BodyType = 'chubby' | 'standard' | 'long' | 'munchkin' | 'giant';
export type FurPattern = 'solid' | 'bicolor' | 'cow' | 'calico' | 'tabby' | 'siamese' | 'smoke' | 'silver_shaded' | 'leopard';
export type EarStyle = 'pointed' | 'folded' | 'big' | 'notched' | 'lynx';
export type EyeStyle = 'round' | 'fierce' | 'heterochromia' | 'squint' | 'dot';
export type TailStyle = 'fluffy' | 'whip' | 'bobtail' | 'puffed';
export type AccessoryId =
  | 'none'
  | 'headband'
  | 'pharaoh_crown'
  | 'shades'
  | 'box_helmet'
  | 'duck'
  | 'bowtie'
  | 'monocle'
  | 'cone';

export interface CatAppearance {
  bodyType: BodyType;
  pattern: FurPattern;
  primaryColor: string;
  secondaryColor: string;
  earStyle: EarStyle;
  eyeStyle: EyeStyle;
  eyeColor: string;
  tailStyle: TailStyle;
  accessory: AccessoryId;
}

export interface CatStats {
  atk: number; // 攻击 1-100
  agi: number; // 敏捷 1-100
  def: number; // 防御 1-100
  sta: number; // 耐性 1-100
}

export interface SkillMeta {
  name: string;
  shortName: string;
  desc: string;
  slideName?: string; // 技能滑普攻 alternate move name!
  slideDesc?: string;
  tags?: string[];
  cooldown: number; // seconds
  staminaCost: number;
  accent: string;
}

export interface ScrollSpec {
  id: ScrollId;
  name: string;
  shortName: string;
  icon: string;
  desc: string;
  cooldown: number;
  accent: string;
}

export interface BreedSpec {
  id: BreedId;
  name: string;
  title: string;
  tag: string;
  stats: CatStats;
  passiveName: string;
  passiveDesc: string;
  codeSignature: string;
  codeName: string;
  codeDesc: string;
  skill1: SkillMeta;
  skill2: SkillMeta;
  comboSkillName: string; // 技能1+技能2 组合技名称!
  comboSkillDesc: string; // 组合技效果说明
  ultimate: SkillMeta;
  defaultAppearance: CatAppearance;
}

export interface PatchSpec {
  id: PatchId;
  code: string;
  name: string;
  desc: string;
  badge: string;
}

export interface SummonSpec {
  id: SummonId;
  name: string;
  shortName: string;
  desc: string;
  cooldown: number;
  accent: string;
}

export interface ArenaSpec {
  id: ArenaId;
  name: string;
  subtitle: string;
  gimmickDesc: string;
  buff: { name: string; desc: string };
  debuff: { name: string; desc: string };
  palette: {
    skyTop: string;
    skyBottom: string;
    wall: string;
    floorTop: string;
    floorBottom: string;
    line: string;
    accent: string;
  };
}

export type ArenaSize = 'small' | 'normal' | 'large';
export type GrabKind = 'none' | 'vine_bind' | 'water_bubble' | 'suplex' | 'pharaoh_coffin';
export type GameMode = 'ai' | 'arcade' | 'chaos' | 'practice' | 'pvp' | 'online';
export type PracticeDummyMode = 'stand' | 'sub' | 'fight';
export type AiDifficulty = 'easy' | 'normal' | 'hard' | 'insane';

export interface FighterLoadout {
  breedId: BreedId;
  patchId: PatchId;
  summonId: SummonId;
  scrollId?: ScrollId;
  appearance: CatAppearance;
  customName: string;
}

export interface SquadConfig {
  cats: [FighterLoadout, FighterLoadout, FighterLoadout];
  summons: [SummonId, SummonId, SummonId];
  scrollId: ScrollId;
}

export interface MatchConfig {
  mode: GameMode;
  aiDifficulty: AiDifficulty;
  arenaChoice: ArenaId | 'random';
  arenaSize?: ArenaSize;
  netRole?: 'none' | 'host' | 'guest';
  p1: FighterLoadout;
  p2: FighterLoadout;
  squadP1?: SquadConfig;
  squadP2?: SquadConfig;
}
