import {
  drawArenaBackground,
  drawUltimateCutIn,
  FLOOR_Z_MAX,
  FLOOR_Z_MIN,
  STAGE_H,
  STAGE_W,
  STAGE_X_MAX,
  STAGE_X_MIN,
} from './arenaRenderer';
import {
  drawBigDog,
  drawCardboardBox,
  drawCat,
  drawCatnipCloud,
  drawCucumber,
  drawDayunTruck,
  drawFloorShark,
  drawGiantGoose,
  drawRoomba,
  type CatPose,
} from './catRenderer';
import {
  ARENAS,
  BREEDS,
  cloneAppearance,
  getArena,
  getBreed,
  getBreedPASteps,
  getPatch,
  getScroll,
  getSummon,
  QUIRKY_PATCHES,
  SCROLLS,
  SUMMONS,
} from './data';
import type { RemoteInputPacket } from './net';
import { sound } from './sound';
import type {
  ArenaSpec,
  BreedId,
  BreedSpec,
  CatAppearance,
  FighterLoadout,
  GrabKind,
  MatchConfig,
  PatchSpec,
  PracticeDummyMode,
  ScrollId,
  ScrollSpec,
  SquadConfig,
  SummonId,
  SummonSpec,
} from './types';

const GRAVITY = 1580;
const ROUND_TIME = 60;
const MAX_CHAKRA = 4;
const SUB_COOLDOWN = 15.0;
const SUB_CHAKRA_COST = 1.0;

export interface MatchPlayerStats {
  damageDealt: number;
  maxCombo: number;
  beansFarmed: number;
  summonHits: number;
  gumHealed: number;
  gumSplats: number;
  subsUsed: number;
  dingDongCount: number;
}

export interface FighterHUDState {
  name: string;
  breedName: string;
  state: CatPose['state'];
  hp: number;
  maxHp: number;
  trailHp: number;
  stamina: number;
  maxStamina: number;
  chakra: number; // 0..4 float
  wins: number;
  cdSkill1: number;
  maxCdSkill1: number;
  cdSkill2: number;
  maxCdSkill2: number;
  cdScroll: number;
  maxCdScroll: number;
  cdSummon: number;
  maxCdSummon: number;
  summonQueue: [SummonId, SummonId, SummonId];
  summonIdx: number;
  summonsUsed: number;
  summonsTotal: number;
  cdSub: number;
  maxCdSub: number;
  cdGum: number;
  maxCdGum: number;
  cdDash: number;
  maxCdDash: number;
  comboCount: number;
  comboSkillReady: boolean;
  statusTag: string;
  breed: BreedSpec;
  patch: PatchSpec;
  summon: SummonSpec;
  scroll: ScrollSpec;
  appearance: CatAppearance;
  squadBreeds: [BreedId, BreedId, BreedId];
  activeSquadIdx: number;
}

export interface BattleHUDSnapshot {
  phase: 'intro' | 'fighting' | 'round_over' | 'pick_next' | 'match_over';
  round: number;
  timer: number;
  bannerText: string;
  bannerSub: string;
  arena: ArenaSpec;
  p1: FighterHUDState;
  p2: FighterHUDState;
  statsP1: MatchPlayerStats;
  statsP2: MatchPlayerStats;
  usedBreedsP1: string[];
  usedBreedsP2: string[];
  winner: 0 | 1 | 2 | null; // 0 draw, 1 p1, 2 p2
  practice?: {
    noCd: boolean;
    dummyMode: PracticeDummyMode;
    comboDamage: number;
    lastComboDamage: number;
    lastComboHits: number;
  };
  arcade?: {
    streak: number;
    aiLabel: string;
    perkText: string;
  };
  chaos?: boolean;
}

interface Fighter {
  id: 1 | 2;
  loadout: FighterLoadout;
  breed: BreedSpec;
  patch: PatchSpec;
  summon: SummonSpec;
  scroll: ScrollSpec;
  summonQueue: [SummonId, SummonId, SummonId];
  summonIdx: number;
  x: number;
  y: number; // altitude >= 0
  z: number; // depth FLOOR_Z_MIN..FLOOR_Z_MAX
  vx: number;
  vy: number;
  vz: number;
  facing: 1 | -1;

  hp: number;
  maxHp: number;
  trailHp: number;
  stamina: number;
  maxStamina: number;
  chakra: number;
  wins: number;

  state: CatPose['state'];
  stateTimer: number;
  animPhase: number;
  actionKind:
    | ''
    | 'combo1'
    | 'combo2'
    | 'combo3'
    | 'combo4'
    | 'combo5'
    | 'combo6'
    | 'skill1'
    | 'skill1_slide'
    | 'skill2'
    | 'skill2_slide'
    | 'combo_skill'
    | 'ultimate';
  actionHitDone: boolean;
  skillChakraGranted: boolean; // Ensures each skill cast grants exactly +1 chakra bean (蹭豆) once!
  actionTickTimer: number;
  comboStep: number;
  comboResetTimer: number;

  cdSkill1: number;
  cdSkill2: number;
  cdScroll: number;
  cdSummon: number;
  cdSub: number;
  cdGum: number;
  cdDash: number;
  gumTickTimer: number;
  gumProgress: number; // 0..1 bubble size
  gumSplatTimer: number;
  tabbySubBuffTimer: number; // Tabby passive: +16% ATK & +0.5 chakra for 3.5s after substitution!
  recentUltTimer: number; // Window for detecting "奥义蹭豆"!
  ultPostLockTimer: number; // Prevents skill-cancel after Ultimate (authentic Naruto rule!)
  skillStartWindow: number; // Window right after pressing Skill1/2 to allow Slide-PA or Combo Skill cancel!
  lastSkillCast: '' | 'skill1' | 'skill2';
  castColor: string;

  invulnTimer: number;
  superArmorTimer: number;
  parryStanceTimer: number; // True Guard/Parry Counter stance!
  parrySource: 'skill' | 'scroll' | 'british' | 'ragdoll' | 'calico';
  grabbedTimer: number; // Grab lock indicator!
  grabKind: GrabKind; // Typed restraint visual & release behavior!
  grabMaxDuration: number; // Original duration for countdown ring!
  grabAntiSubTimer: number; // Window during which substitution is blocked (0 for water_bubble!)
  frozenTimer: number; // Frozen solid by 秘卷·冻雪 / 暹罗冰河世纪!
  britishShieldCd: number; // British Shorthair auto plush shield!
  britishShieldUp: boolean;
  hitFlash: number;
  hitJitter: number; // Real-time recoil vibration during hit-stop!
  scaleX: number;
  scaleY: number;

  // Combo received tracking (for yellow-bar knockdown protection + cucumber escape)
  comboTakenHits: number;
  comboTakenDamage: number;
  comboTakenDuration: number; // Continuous time spent in combo (for 10s yellow-bar protection!)
  comboTakenReset: number;
  comboLanded: number;
  comboLandedTimer: number;

  // Arena Buff / Debuff timers
  shieldTimer: number; // Living room cardboard box 30% damage reduction
  atkBuffTimer: number; // Kitchen dried-fish +25% ATK frenzy
  vulnTimer: number; // Kitchen cucumber spook +25% damage taken
  lagTimer: number; // Coder desk 404 lag -25% speed
  wetTimer: number; // Living room puddle -20% speed + slippery
  frostTimer: number; // Winter snow frostbite -22% speed
  iceStandTimer: number; // Seconds spent standing on winter ice patch
  // Quirky cat code state
  orangeTimer: number;
  overclockCrit: boolean;
  cowPanicCd: number;
  staticCharge: number; // 0..1
  inBoxTimer: number;
  liquidTimer: number;
  slowTimer: number;
  cucumberUsed: boolean;
  tailTimer: number;
  bittenBySummonId: number | null;
  tauntedTo: { x: number; z: number } | null;
  pancakeTimer: number; // Squashed into a flat Cat Pancake (猫饼) by Dayun Truck!
  boxTrappedTimer: number; // Parcel box jammed on head by Box Drop summon!
  calicoSoul: 0 | 1 | 2; // 0: 橘魂(攻+12%), 1: 黑魂(速+17%), 2: 白魂(护盾)
  calicoFlipUsed: boolean;
  coalHeat: number; // Siamese 挖煤黑化 0..1 (higher ATK, full = guaranteed soot crit!)
  munchkinUnderflowCd: number; // Munchkin LegLength.underflow() 8s ICD
  shadowStealthTimer: number; // Black Cat Cat.render()==null stealth timer
  curseMarks: number; // Black Cat curse marks stacked on this fighter (explodes at 3!)
  catnipDizzyTimer: number; // High on Catnip Cloud (reversed/dizzy + hearts!)
  dashPerfectWindow: number; // 0.24s perfect-dodge bullet-time window!
  statusTag: string;

  // AI memory & manual directional steering for Minato-style mobility
  lastMoveX: number;
  lastMoveZ: number;
  comboStage: number;
  aiThinkTimer: number;
  aiIntent: 'approach' | 'retreat' | 'circle' | 'engage';
  aiStrafeDir: number;
}

interface Projectile {
  id: number;
  owner: 1 | 2;
  kind:
    | 'hairball'
    | 'wind_claw'
    | 'pharaoh_beam'
    | 'cup'
    | 'thunder_cloud'
    | 'lucky_coin'
    | 'mini_hairball'
    | 'mini_coin'
    | 'pharaoh_coffin'
    | 'meow_wave'
    | 'coal_bomb'
    | 'duck_bomb'
    | 'shadow_star'
    | 'shadow_trap'
    | 'silver_wave'
    | 'leopard_slash'
    | 'lava_meteor'
    | 'sky_thunder'
    | 'ball_lightning'
    | 'boulder_proj'
    | 'water_beam'
    | 'water_prison'
    | 'tsunami_wave'
    | 'tornado_proj'
    | 'talisman_bomb'
    | 'ice_shard'
    | 'ice_wall'
    | 'star_meteor'
    | 'ghost_fire'
    | 'black_hole'
    | 'tea_stream'
    | 'royal_sword'
    | 'venom_flower'
    | 'scroll_cyclone'
    | 'boomerang_fan'
    | 'talisman_mine'
    | 'orbit_sword'
    | 'shadow_clone'
    | 'bubble_homing'
    | 'venom_swamp';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  damage: number;
  stun: number;
  knockX: number;
  launchY: number;
  life: number;
  delay?: number;
  tickTimer?: number;
  bouncesLeft?: number;
  returning?: boolean;
  orbitAngle?: number;
  orbitTimer?: number;
  isGrab?: boolean;
  grabKind?: GrabKind;
  isComboSkill?: boolean;
  grantsBean?: boolean;
  castGroupId?: number;
  color: string;
  rot: number;
}

interface SummonEntity {
  id: number;
  owner: 1 | 2;
  kind: SummonId;
  x: number;
  y: number;
  z: number;
  vx: number;
  facing: 1 | -1;
  life: number;
  maxLife: number;
  state: 'seal' | 'active' | 'biting' | 'done';
  timer: number;
  biteTick: number;
  hitTargets: Set<number>;
}

interface ArenaHazard {
  id: number;
  kind: 'box' | 'cucumber' | 'wild_roomba' | 'keycap' | 'snowball' | 'fish' | 'puddle';
  x: number;
  y: number;
  z: number;
  vx: number;
  life: number;
  triggered: boolean;
  label?: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  kind: 'spark' | 'smoke' | 'ring' | 'slash' | 'fur' | 'decoy' | 'code_burst';
  angle?: number;
  text?: string;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  badge?: boolean;
}

interface CutInState {
  active: boolean;
  timer: number;
  duration: number;
  owner: 1 | 2;
  name: string;
  ultTitle: string;
  appearance: CatAppearance;
  accent: string;
}

interface SpecialVFX {
  kind:
    | 'giant_loaf'
    | 'zoomies_slashes'
    | 'lion_claws'
    | 'lightning_bolt'
    | 'paw_stamp'
    | 'pharaoh_pyramid'
    | 'sand_pillar'
    | 'coal_storm'
    | 'duck_storm'
    | 'eclipse_slash'
    | 'british_crown'
    | 'bengal_hunt'
    | 'scroll_burst'
    | 'scroll_pillar'
    | 'frost_pillar'
    | 'cyclone_vortex'
    | 'combo_flash'
    | 'flame_breath'
    | 'magma_pillar'
    | 'rock_spike'
    | 'sakura_vortex'
    | 'vine_whip'
    | 'rainbow_trail'
    | 'fire_wheel'
    | 'frost_nova'
    | 'vine_hook'
    | 'sword_pa_slash'
    | 'vine_pa_lash'
    | 'ice_shatter'
    | 'raijin_flash'
    | 'perfect_dodge'
    | 'cat_bowl'
    | 'lucky_coins'
    | 'impact_star'
    | 'afterimage';
  x: number;
  y: number;
  facing: 1 | -1;
  color: string;
  life: number;
  maxLife: number;
  angle?: number;
  len?: number;
  appearance?: CatAppearance;
}

interface PlayerInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  attack: boolean;
  skill1: boolean;
  skill2: boolean;
  skill1Slide: boolean;
  skill2Slide: boolean;
  comboSkill: boolean;
  scroll: boolean;
  sub: boolean;
  summon: boolean;
  ult: boolean;
  gum: boolean;
  dash: boolean;
}

export class DuelEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private config: MatchConfig;
  private arena: ArenaSpec;
  private arenaXMin = STAGE_X_MIN;
  private arenaXMax = STAGE_X_MAX;
  private arenaZMin = FLOOR_Z_MIN;
  private arenaZMax = FLOOR_Z_MAX;
  private catRenderScale = 1.15;
  private onHUD: (snapshot: BattleHUDSnapshot) => void;
  public onSyncFrame: ((frame: unknown) => void) | null = null;
  public onSendGuestInput: ((pkt: RemoteInputPacket) => void) | null = null;
  private syncAcc = 0;
  private guestInputAcc = 0;
  private remoteP2Input: RemoteInputPacket | null = null;
  private remoteP2Queue = new Set<string>();

  private p1!: Fighter;
  private p2!: Fighter;
  private projectiles: Projectile[] = [];
  private summons: SummonEntity[] = [];
  private hazards: ArenaHazard[] = [];
  private particles: Particle[] = [];
  private vfxList: SpecialVFX[] = [];
  private floats: FloatingText[] = [];
  private nextId = 1;
  private statsP1: MatchPlayerStats = emptyStats();
  private statsP2: MatchPlayerStats = emptyStats();

  private phase: BattleHUDSnapshot['phase'] = 'intro';
  private round = 1;
  private roundTimer = ROUND_TIME;
  private phaseTimer = 1.6;
  private bannerText = '第 1 回合';
  private bannerSub = 'READY...';
  private winner: 0 | 1 | 2 | null = null;

  private time = 0;
  private realTime = 0;
  private hitStopTimer = 0;
  private trauma = 0;
  private hitZoom = 0; // Subtle impact camera punch zoom (0..0.075), decays in real time!
  public shakeEnabled = false;
  public paused = false;

  private hazardTimer = 7.5;
  private cutIn: CutInState | null = null;

  private rafId = 0;
  private lastTs = 0;
  private hudAcc = 0;

  private keys = new Set<string>();
  private keyBuffer = new Map<string, number>(); // 160ms fighting-game input buffer!
  private joyX = 0; // Mobile virtual joystick -1..1
  private joyZ = 0; // Mobile virtual joystick -1..1
  private touchAttackHeld = false; // Hold attack button to auto-chain 4-hit Naruto combo!
  private usedBreedsP1: string[] = [];
  private usedBreedsP2: string[] = [];
  private grantedCastGroups = new Set<number>();

  private squadP1!: SquadConfig;
  private squadP2!: SquadConfig;
  private p1SummonIdx = 0;
  private p2SummonIdx = 0;
  private p1SummonsUsed = 0;
  private p2SummonsUsed = 0;

  // Low-latency online multiplayer sync + 60FPS Guest interpolation state!
  private netFrameSeq = 0;
  private lastRemoteSeq = -1;
  private lastSentMetaSig = '';
  private lastGuestInputSig = '';
  private guestHudAcc = 0;
  private guestLastHpSig = '';
  private guestTargets: Record<1 | 2, { x: number; y: number; z: number; vx: number; vz: number } | null> = {
    1: null,
    2: null,
  };
  public netSyncInterval = 1 / 24; // Adaptive: 1/30 LAN, 1/20 Cloud WSS!

  // Training Dojo state (mode === 'practice')
  private practiceNoCd = true;
  private practiceDummyMode: PracticeDummyMode = 'stand';
  private practiceIdleHealTimer = 0;
  private practiceLastComboDmg = 0;
  private practiceLastComboHits = 0;
  // Arcade Endless Streak state (mode === 'arcade')
  private arcadeStreak = 0;
  private arcadeAiDiff: MatchConfig['aiDifficulty'] = 'easy';

  constructor(
    canvas: HTMLCanvasElement,
    config: MatchConfig,
    onHUD: (snapshot: BattleHUDSnapshot) => void,
  ) {
    this.canvas = canvas;
    this.canvas.width = STAGE_W;
    this.canvas.height = STAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.config = config;
    this.onHUD = onHUD;
    this.arena =
      config.arenaChoice === 'random' || config.mode === 'chaos'
        ? ARENAS[Math.floor(Math.random() * ARENAS.length)]
        : getArena(config.arenaChoice);
    this.applyArenaSize(config.arenaSize ?? 'normal');

    this.squadP1 = this.normalizeSquad(config.squadP1, config.p1);
    this.squadP2 = this.normalizeSquad(config.squadP2, config.p2);
    this.p1SummonIdx = 0;
    this.p2SummonIdx = 0;
    this.p1SummonsUsed = 0;
    this.p2SummonsUsed = 0;

    if (config.mode === 'chaos') {
      const r1 = this.makeRandomLoadout();
      const r2 = this.makeRandomLoadout(r1.breedId);
      this.p1 = this.createFighter(1, r1, [r1.summonId, this.randSummon(), this.randSummon()]);
      this.p2 = this.createFighter(2, r2, [r2.summonId, this.randSummon(), this.randSummon()]);
    } else if (config.mode === 'arcade') {
      this.arcadeStreak = 0;
      this.arcadeAiDiff = 'easy';
      this.p1 = this.createFighter(1, this.squadP1.cats[0], this.squadP1.summons);
      const foeLoad = this.makeRandomLoadout(this.p1.breed.id);
      this.p2 = this.createFighter(2, foeLoad, [foeLoad.summonId, this.randSummon(), this.randSummon()]);
    } else {
      this.p1 = this.createFighter(1, this.squadP1.cats[0], this.squadP1.summons);
      this.p2 = this.createFighter(2, this.squadP2.cats[0], this.squadP2.summons);
    }
    this.usedBreedsP1 = [this.p1.breed.id];
    this.usedBreedsP2 = [this.p2.breed.id];
    this.startRound(1);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    // Expose safe read-only inspection / deterministic hook for playtesting
    (window as unknown as Record<string, unknown>).__CAT_DUEL__ = {
      getState: () => this.buildHUDSnapshot(),
      getPositions: () => ({
        p1: { x: Math.round(this.p1.x), y: Math.round(this.p1.y), z: Math.round(this.p1.z), state: this.p1.state },
        p2: { x: Math.round(this.p2.x), y: Math.round(this.p2.y), z: Math.round(this.p2.z), state: this.p2.state },
        summons: this.summons.length,
        hazards: this.hazards.length,
      }),
      triggerAction: (
        player: 1 | 2,
        action: 'attack' | 'skill1' | 'skill1_slide' | 'skill2' | 'skill2_slide' | 'combo_skill' | 'scroll' | 'summon' | 'sub' | 'ult' | 'gum',
      ) => {
        const f = player === 1 ? this.p1 : this.p2;
        const foe = player === 1 ? this.p2 : this.p1;
        if (action === 'ult') f.chakra = MAX_CHAKRA;
        this.executeAction(f, foe, action);
      },
      fastSimTicks: (ticks: number) => {
        for (let i = 0; i < ticks && this.phase !== 'match_over'; i++) {
          if (this.phase === 'round_over') {
            this.update(0.05);
          } else {
            this.stepHeadlessAiVsAi(1 / 30);
          }
        }
        this.emitHUD();
        return this.buildHUDSnapshot().phase;
      },
    };
  }

  private randSummon(): SummonId {
    return SUMMONS[Math.floor(Math.random() * SUMMONS.length)].id;
  }

  private normalizeSquad(sq: SquadConfig | undefined, fallback: FighterLoadout): SquadConfig {
    if (sq && sq.cats && sq.cats.length === 3 && sq.summons && sq.summons.length === 3) {
      return {
        cats: [
          { ...sq.cats[0], scrollId: sq.cats[0].scrollId ?? sq.scrollId ?? 'super_armor' },
          { ...sq.cats[1], scrollId: sq.cats[1].scrollId ?? sq.scrollId ?? 'super_armor' },
          { ...sq.cats[2], scrollId: sq.cats[2].scrollId ?? sq.scrollId ?? 'super_armor' },
        ],
        summons: [...sq.summons] as [SummonId, SummonId, SummonId],
        scrollId: sq.scrollId ?? 'super_armor',
      };
    }
    const s0 = fallback.summonId ?? 'dog_bite';
    const sc = fallback.scrollId ?? 'super_armor';
    return {
      cats: [
        { ...fallback, scrollId: sc },
        { ...fallback, scrollId: sc },
        { ...fallback, scrollId: sc },
      ],
      summons: [s0, s0, s0],
      scrollId: sc,
    };
  }

  private applyArenaSize(size: MatchConfig['arenaSize']): void {
    // True Naruto Mobile Character-to-Arena Scale (~35% larger, punchy & easy to read/juggle!)
    if (size === 'small') {
      this.arenaXMin = 205;
      this.arenaXMax = 995;
      this.arenaZMin = 398;
      this.arenaZMax = 568;
      this.catRenderScale = 1.66;
    } else if (size === 'large') {
      this.arenaXMin = 42;
      this.arenaXMax = 1158;
      this.arenaZMin = 352;
      this.arenaZMax = 616;
      this.catRenderScale = 1.32;
    } else {
      this.arenaXMin = STAGE_X_MIN;
      this.arenaXMax = STAGE_X_MAX;
      this.arenaZMin = FLOOR_Z_MIN + 14;
      this.arenaZMax = FLOOR_Z_MAX;
      this.catRenderScale = 1.54;
    }
  }

  private makeRandomLoadout(avoidBreedId?: BreedId): FighterLoadout {
    const pool = avoidBreedId ? BREEDS.filter((b) => b.id !== avoidBreedId) : BREEDS;
    const b = pool[Math.floor(Math.random() * pool.length)] ?? BREEDS[0];
    const p = QUIRKY_PATCHES[Math.floor(Math.random() * QUIRKY_PATCHES.length)];
    const s = SUMMONS[Math.floor(Math.random() * SUMMONS.length)];
    const sc = SCROLLS[Math.floor(Math.random() * SCROLLS.length)];
    return {
      breedId: b.id,
      patchId: p.id,
      summonId: s.id,
      scrollId: sc.id,
      appearance: cloneAppearance(b.defaultAppearance),
      customName: b.title,
    };
  }

  private createFighter(
    id: 1 | 2,
    loadout: FighterLoadout,
    summonQueue?: [SummonId, SummonId, SummonId],
    summonIdx = 0,
  ): Fighter {
    const breed = getBreed(loadout.breedId);
    const patch = getPatch(loadout.patchId);
    const q: [SummonId, SummonId, SummonId] = summonQueue
      ? [...summonQueue] as [SummonId, SummonId, SummonId]
      : [loadout.summonId, loadout.summonId, loadout.summonId];
    const activeSumId = q[summonIdx % 3] ?? loadout.summonId;
    const summon = getSummon(activeSumId);
    const scroll = getScroll(loadout.scrollId ?? 'super_armor');
    const maxHp = Math.round(2520 + breed.stats.def * 5.2);
    const maxStamina = Math.round(85 + breed.stats.sta * 0.65);

    return {
      id,
      loadout,
      breed,
      patch,
      summon,
      scroll,
      summonQueue: q,
      summonIdx: summonIdx % 3,
      x: id === 1 ? 310 : STAGE_W - 310,
      y: 0,
      z: (FLOOR_Z_MIN + FLOOR_Z_MAX) / 2,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: id === 1 ? 1 : -1,
      hp: maxHp,
      maxHp,
      trailHp: maxHp,
      stamina: maxStamina,
      maxStamina,
      chakra: 2.0, // Start with 2 chakra beans (Naruto style: can afford 1-bean substitution right away!)
      wins: 0,
      state: 'idle',
      stateTimer: 0,
      animPhase: 0,
      actionKind: '',
      actionHitDone: false,
      skillChakraGranted: false,
      actionTickTimer: 0,
      comboStep: 0,
      comboResetTimer: 0,
      cdSkill1: 0,
      cdSkill2: 0,
      cdScroll: 0,
      cdSummon: 0,
      cdSub: 0,
      cdGum: 0,
      cdDash: 0,
      gumTickTimer: 0,
      gumProgress: 0,
      gumSplatTimer: 0,
      tabbySubBuffTimer: 0,
      recentUltTimer: 0,
      ultPostLockTimer: 0,
      skillStartWindow: 0,
      lastSkillCast: '',
      castColor: '',
      invulnTimer: 0,
      superArmorTimer: 0,
      parryStanceTimer: 0,
      parrySource: 'skill',
      grabbedTimer: 0,
      grabKind: 'none',
      grabMaxDuration: 0.68,
      grabAntiSubTimer: 0,
      frozenTimer: 0,
      britishShieldCd: 0,
      britishShieldUp: breed.id === 'british',
      hitFlash: 0,
      hitJitter: 0,
      scaleX: 1,
      scaleY: 1,
      comboTakenHits: 0,
      comboTakenDamage: 0,
      comboTakenDuration: 0,
      comboTakenReset: 0,
      comboLanded: 0,
      comboLandedTimer: 0,
      shieldTimer: 0,
      atkBuffTimer: 0,
      vulnTimer: 0,
      lagTimer: 0,
      wetTimer: 0,
      frostTimer: 0,
      iceStandTimer: 0,
      orangeTimer: 7 + Math.random() * 4,
      overclockCrit: false,
      cowPanicCd: 0,
      staticCharge: 0,
      inBoxTimer: 0,
      liquidTimer: 0,
      slowTimer: 0,
      cucumberUsed: false,
      tailTimer: 6.5,
      bittenBySummonId: null,
      tauntedTo: null,
      pancakeTimer: 0,
      boxTrappedTimer: 0,
      calicoSoul: 0,
      calicoFlipUsed: false,
      coalHeat: 0,
      munchkinUnderflowCd: 0,
      shadowStealthTimer: 0,
      curseMarks: 0,
      catnipDizzyTimer: 0,
      dashPerfectWindow: 0,
      statusTag: '',
      lastMoveX: 0,
      lastMoveZ: 0,
      comboStage: 0,
      aiThinkTimer: 0.2,
      aiIntent: 'approach',
      aiStrafeDir: 1,
    };
  }

  private startRound(roundNum: number): void {
    this.round = roundNum;
    this.roundTimer = ROUND_TIME;
    const isPractice = this.config.mode === 'practice';
    const isArcade = this.config.mode === 'arcade';
    const isChaos = this.config.mode === 'chaos';
    this.phase = isPractice ? 'fighting' : 'intro';
    this.phaseTimer = isPractice ? 0 : 1.45;
    this.bannerText = isPractice
      ? ''
      : isArcade
        ? `🏆 第 ${this.arcadeStreak + 1} 战`
        : isChaos
          ? `🎲 盲盒第 ${roundNum} 回合`
          : `第 ${roundNum} 回合`;
    this.bannerSub = isPractice
      ? ''
      : isArcade
        ? `连胜挑战 · 对手：${this.p2.loadout.customName}！`
        : isChaos
          ? `${this.arena.name} · 极速CD + 1.8倍攒豆！`
          : `${this.arena.name} · 准备开战！`;

    this.projectiles = [];
    this.summons = [];
    this.hazards = [];
    this.particles = [];
    this.vfxList = [];
    this.floats = [];
    this.cutIn = null;
    this.hazardTimer = 6.5;

    this.resetFighterForRound(this.p1);
    this.resetFighterForRound(this.p2);
    if (isPractice) {
      this.p1.chakra = MAX_CHAKRA;
      this.p1.cdSummon = 0;
    }
    sound.gong();
    this.emitHUD();
  }

  private resetFighterForRound(f: Fighter): void {
    const span = this.arenaXMax - this.arenaXMin;
    f.x = f.id === 1 ? this.arenaXMin + span * 0.24 : this.arenaXMax - span * 0.24;
    f.y = 0;
    f.z = (this.arenaZMin + this.arenaZMax) / 2;
    f.vx = 0;
    f.vy = 0;
    f.vz = 0;
    f.facing = f.id === 1 ? 1 : -1;
    f.hp = f.maxHp;
    f.trailHp = f.maxHp;
    f.stamina = f.maxStamina;
    f.chakra = Math.min(MAX_CHAKRA, Math.max(2.0, f.chakra));
    f.state = 'idle';
    f.stateTimer = 0;
    f.actionKind = '';
    f.skillChakraGranted = false;
    f.comboStep = 0;
    f.cdSkill1 = 0;
    f.cdSkill2 = 0;
    f.cdScroll = 0;
    f.cdSummon = 2.0; // Ready quickly so players can unleash summon tempo!
    f.cdSub = 0;
    f.cdGum = 0;
    f.cdDash = 0;
    f.gumTickTimer = 0;
    f.gumProgress = 0;
    f.gumSplatTimer = 0;
    f.tabbySubBuffTimer = 0;
    f.recentUltTimer = 0;
    f.ultPostLockTimer = 0;
    f.skillStartWindow = 0;
    f.lastSkillCast = '';
    f.castColor = '';
    f.invulnTimer = 0;
    f.superArmorTimer = 0;
    f.parryStanceTimer = 0;
    f.grabbedTimer = 0;
    f.grabKind = 'none';
    f.grabMaxDuration = 0.68;
    f.grabAntiSubTimer = 0;
    f.frozenTimer = 0;
    f.britishShieldCd = 0;
    f.britishShieldUp = f.breed.id === 'british';
    f.hitFlash = 0;
    f.hitJitter = 0;
    f.comboTakenHits = 0;
    f.comboTakenDamage = 0;
    f.comboTakenDuration = 0;
    f.comboLanded = 0;
    f.overclockCrit = false;
    f.staticCharge = 0;
    f.inBoxTimer = 0;
    f.liquidTimer = 0;
    f.slowTimer = 0;
    f.cucumberUsed = false;
    f.shieldTimer = 0;
    f.atkBuffTimer = 0;
    f.vulnTimer = 0;
    f.lagTimer = 0;
    f.wetTimer = 0;
    f.frostTimer = 0;
    f.iceStandTimer = 0;
    f.bittenBySummonId = null;
    f.tauntedTo = null;
    f.pancakeTimer = 0;
    f.boxTrappedTimer = 0;
    f.calicoSoul = 0;
    f.calicoFlipUsed = false;
    f.coalHeat = this.arena.id === 'winter_snow' ? 0.35 : 0.1;
    f.munchkinUnderflowCd = 0;
    f.shadowStealthTimer = 0;
    f.curseMarks = 0;
    f.catnipDizzyTimer = 0;
    f.dashPerfectWindow = 0;
    f.lastMoveX = 0;
    f.lastMoveZ = 0;
    f.comboStage = 0;
    f.statusTag = '';
    f.orangeTimer = 7 + Math.random() * 4;
    f.tailTimer = 6.5;
  }

  public start(): void {
    sound.startBgm();
    this.lastTs = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      if (!this.paused) {
        this.update(rawDt);
      }
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    sound.stopBgm();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }

  public rematch(): void {
    if (this.config.arenaChoice === 'random' || this.config.mode === 'chaos' || this.config.mode === 'arcade') {
      this.arena = ARENAS[Math.floor(Math.random() * ARENAS.length)];
    }
    this.p1SummonIdx = 0;
    this.p2SummonIdx = 0;
    this.p1SummonsUsed = 0;
    this.p2SummonsUsed = 0;
    if (this.config.mode === 'chaos') {
      const r1 = this.makeRandomLoadout();
      const r2 = this.makeRandomLoadout(r1.breedId);
      this.p1 = this.createFighter(1, r1, [r1.summonId, this.randSummon(), this.randSummon()]);
      this.p2 = this.createFighter(2, r2, [r2.summonId, this.randSummon(), this.randSummon()]);
    } else if (this.config.mode === 'arcade') {
      this.arcadeStreak = 0;
      this.arcadeAiDiff = 'easy';
      this.p1 = this.createFighter(1, this.squadP1.cats[0], this.squadP1.summons);
      const foeLoad = this.makeRandomLoadout(this.p1.breed.id);
      this.p2 = this.createFighter(2, foeLoad, [foeLoad.summonId, this.randSummon(), this.randSummon()]);
    } else {
      this.p1 = this.createFighter(1, this.squadP1.cats[0], this.squadP1.summons);
      this.p2 = this.createFighter(2, this.squadP2.cats[0], this.squadP2.summons);
    }
    this.usedBreedsP1 = [this.p1.breed.id];
    this.usedBreedsP2 = [this.p2.breed.id];
    this.statsP1 = emptyStats();
    this.statsP2 = emptyStats();
    this.winner = null;
    this.startRound(1);
  }

  public confirmNextRoundLoadouts(nextP1: FighterLoadout, nextP2: FighterLoadout): void {
    if (this.phase !== 'pick_next') return;
    const p1Wins = this.p1.wins;
    const p2Wins = this.p2.wins;
    const p1Chakra = Math.min(MAX_CHAKRA, Math.max(2.0, this.p1.chakra));
    const p2Chakra = Math.min(MAX_CHAKRA, Math.max(2.0, this.p2.chakra));

    this.p1 = this.createFighter(1, nextP1);
    this.p2 = this.createFighter(2, nextP2);
    this.p1.wins = p1Wins;
    this.p2.wins = p2Wins;
    this.p1.chakra = p1Chakra;
    this.p2.chakra = p2Chakra;

    if (!this.usedBreedsP1.includes(nextP1.breedId)) this.usedBreedsP1.push(nextP1.breedId);
    if (!this.usedBreedsP2.includes(nextP2.breedId)) this.usedBreedsP2.push(nextP2.breedId);

    this.startRound(this.round + 1);
  }

  public setAiDifficulty(diff: MatchConfig['aiDifficulty']): void {
    this.config.aiDifficulty = diff;
  }

  // ==================== TRAINING DOJO LIVE CONTROLS ====================
  public setPracticeNoCd(enabled: boolean): void {
    this.practiceNoCd = enabled;
    if (enabled) {
      this.p1.cdSkill1 = 0;
      this.p1.cdSkill2 = 0;
      this.p1.cdScroll = 0;
      this.p1.cdSummon = 0;
      this.p1.cdSub = 0;
      this.p1.cdGum = 0;
      this.p1.cdDash = 0;
      this.p1.stamina = this.p1.maxStamina;
    }
    this.emitHUD();
  }

  public setPracticeDummyMode(mode: PracticeDummyMode): void {
    this.practiceDummyMode = mode;
    this.spawnFloat(
      this.p2.x,
      this.p2.z - 98,
      mode === 'stand' ? '🪵 木桩：站桩靶子' : mode === 'sub' ? '📦 木桩：4连自动替身' : '⚔ 木桩：实战陪练',
      '#38BDF8',
      17,
      true,
    );
    this.emitHUD();
  }

  public practiceFillChakra(): void {
    this.p1.chakra = MAX_CHAKRA;
    this.p1.stamina = this.p1.maxStamina;
    this.p1.hp = this.p1.maxHp;
    this.p1.cdSkill1 = 0;
    this.p1.cdSkill2 = 0;
    this.p1.cdScroll = 0;
    this.p1.cdSummon = 0;
    this.p1.cdSub = 0;
    this.p1.cdGum = 0;
    sound.uiClick(780);
    this.spawnRing(this.p1.x, this.p1.z - 25, '#FACC15', 110);
    this.spawnFloat(this.p1.x, this.p1.z - 102, '🔥 4豆已满 · 全技能刷新!', '#FACC15', 18, true);
    this.emitHUD();
  }

  public practiceSwitchP1Scroll(scrollId: ScrollId): void {
    const sc = getScroll(scrollId);
    this.p1.loadout.scrollId = sc.id;
    this.p1.scroll = sc;
    this.p1.cdScroll = 0;
    sound.scrollActivate();
    this.spawnFloat(this.p1.x, this.p1.z - 110, `${sc.icon} 切换秘卷：${sc.name}!`, sc.accent, 18, true);
    this.emitHUD();
  }

  public practiceResetPositions(): void {
    this.projectiles = [];
    this.summons = [];
    this.resetFighterForRound(this.p1);
    this.resetFighterForRound(this.p2);
    this.p1.chakra = MAX_CHAKRA;
    this.p1.cdSummon = 0;
    this.p2.cdSummon = 2.0;
    this.practiceLastComboDmg = 0;
    this.practiceLastComboHits = 0;
    this.spawnFloat(STAGE_W / 2, 210, '🔄 练习场复位完成!', '#22C55E', 18, true);
    this.emitHUD();
  }

  public practiceSwitchP1Breed(breedId: BreedId): void {
    const b = getBreed(breedId);
    const nextLoadout: FighterLoadout = {
      breedId: b.id,
      patchId: this.p1.loadout.patchId,
      summonId: this.p1.loadout.summonId,
      scrollId: this.p1.scroll.id,
      appearance: { ...b.defaultAppearance },
      customName: b.title,
    };
    const oldX = this.p1.x;
    const oldZ = this.p1.z;
    const oldFacing = this.p1.facing;
    this.config.p1 = nextLoadout;
    this.p1 = this.createFighter(1, nextLoadout, this.p1.summonQueue, this.p1.summonIdx);
    this.p1.x = oldX;
    this.p1.z = oldZ;
    this.p1.facing = oldFacing;
    this.p1.chakra = MAX_CHAKRA;
    this.p1.cdSummon = 0;
    sound.substitute();
    this.spawnSmoke(this.p1.x, this.p1.z - 24, 9);
    this.spawnFloat(this.p1.x, this.p1.z - 102, `🐾 切换角色：${b.name}!`, '#F59E0B', 19, true);
    this.emitHUD();
  }

  public practiceSwitchP1Summon(summonId: SummonId): void {
    const s = getSummon(summonId);
    this.p1.loadout.summonId = s.id;
    this.config.p1.summonId = s.id;
    this.p1.summonQueue = [s.id, s.id, s.id];
    this.p1.summonIdx = 0;
    this.p1.summon = s;
    this.p1.cdSummon = 0;
    if (s.id === 'dog_bite') sound.dogBark();
    else if (s.id === 'dayun_truck') sound.truckHorn();
    else if (s.id === 'goose_charge') sound.gooseHonk();
    else if (s.id === 'shark_chomp') sound.sharkSplash();
    else if (s.id === 'cucumber_rain') sound.cucumberBoing();
    else if (s.id === 'catnip_cloud') sound.catnipFizz();
    else sound.uiClick(640);
    this.spawnFloat(this.p1.x, this.p1.z - 102, `⚡ 切换通灵：${s.name}!`, s.accent, 18, true);
    this.emitHUD();
  }

  /** Headless AI-vs-AI tick for automated round-robin balance testing. */
  public stepHeadlessAiVsAi(dt: number): void {
    if (this.phase === 'intro') {
      this.phase = 'fighting';
      this.bannerText = '';
      this.bannerSub = '';
    }
    if (this.phase !== 'fighting') return;
    if (this.cutIn && this.cutIn.active) {
      this.cutIn.timer += dt;
      if (this.cutIn.timer >= this.cutIn.duration) {
        this.cutIn.active = false;
        this.cutIn = null;
      }
      return;
    }
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }
    this.time += dt;
    this.roundTimer = Math.max(0, this.roundTimer - dt);
    const p1In = this.computeAIInput(this.p1, this.p2, dt);
    const p2In = this.computeAIInput(this.p2, this.p1, dt);
    this.updateFighter(this.p1, this.p2, p1In, dt);
    this.updateFighter(this.p2, this.p1, p2In, dt);
    this.updateProjectiles(dt);
    this.updateSummons(dt);
    this.updateHazards(dt);
    if (this.p1.hp <= 0 || this.p2.hp <= 0 || this.roundTimer <= 0) {
      this.finishRound();
    }
  }

  public applyRemoteInput(pkt: RemoteInputPacket): void {
    this.remoteP2Input = pkt;
    if (pkt.attack) this.remoteP2Queue.add('attack');
    if (pkt.skill1) this.remoteP2Queue.add('skill1');
    if (pkt.skill2) this.remoteP2Queue.add('skill2');
    if (pkt.skill1Slide) this.remoteP2Queue.add('skill1_slide');
    if (pkt.skill2Slide) this.remoteP2Queue.add('skill2_slide');
    if (pkt.comboSkill) this.remoteP2Queue.add('combo_skill');
    if (pkt.scroll) this.remoteP2Queue.add('scroll');
    if (pkt.sub) this.remoteP2Queue.add('sub');
    if (pkt.summon) this.remoteP2Queue.add('summon');
    if (pkt.ult) this.remoteP2Queue.add('ult');
    if (pkt.gum) this.remoteP2Queue.add('gum');
    if (pkt.dash) this.remoteP2Queue.add('dash');
  }

  /**
   * Ultra-slim network frame (~1KB instead of ~12KB!) — strips all static Breed/Scroll/Arena
   * descriptions and sends Appearance only when round/breed changes so Guest NEVER lags!
   */
  public serializeFrame(): unknown {
    const seq = ++this.netFrameSeq;
    const packF = (f: Fighter) => [
      Math.round(f.x), // 0
      Math.round(f.y), // 1
      Math.round(f.z), // 2
      Math.round(f.vx), // 3
      Math.round(f.vz), // 4
      f.facing, // 5
      f.state, // 6
      Math.round(f.animPhase * 100), // 7
      f.comboStep, // 8
      Math.round(f.scaleX * 100), // 9
      Math.round(f.scaleY * 100), // 10
      Math.ceil(f.hp), // 11
      f.maxHp, // 12
      Math.round(f.trailHp), // 13
      Math.round(f.stamina), // 14
      f.maxStamina, // 15
      Math.round(f.chakra * 100), // 16
      f.wins, // 17
      Math.round(f.cdSkill1 * 10), // 18
      Math.round(f.cdSkill2 * 10), // 19
      Math.round(f.cdScroll * 10), // 20
      Math.round(f.cdSummon * 10), // 21
      Math.round(f.cdSub * 10), // 22
      Math.round(f.cdGum * 10), // 23
      Math.round(f.cdDash * 10), // 24
      f.summonIdx, // 25
      f.id === 1 ? this.p1SummonsUsed : this.p2SummonsUsed, // 26
      f.comboLanded, // 27
      f.breed.id, // 28
      f.scroll.id, // 29
      f.summon.id, // 30
      f.patch.id, // 31
      f.statusTag, // 32
      f.castColor, // 33
      Math.round(f.hitFlash * 100), // 34
      Math.round(f.hitJitter * 100), // 35
      Math.round(f.grabbedTimer * 100), // 36
      Math.round(f.gumProgress * 100), // 37
      Math.round(f.coalHeat * 100), // 38
      Math.round(f.staticCharge * 100), // 39
      f.calicoSoul, // 40
      // Compact visual flag bitmask (zero wasted keys!)
      (f.superArmorTimer > 0 ? 1 : 0) |
        (f.invulnTimer > 0 ? 2 : 0) |
        (f.overclockCrit ? 4 : 0) |
        (f.inBoxTimer > 0 ? 8 : 0) |
        (f.liquidTimer > 0 ? 16 : 0) |
        (f.gumSplatTimer > 0 ? 32 : 0) |
        (f.pancakeTimer > 0 ? 64 : 0) |
        (f.boxTrappedTimer > 0 ? 128 : 0) |
        (f.tauntedTo ? 256 : 0) |
        (f.shadowStealthTimer > 0 ? 512 : 0) |
        (f.catnipDizzyTimer > 0 ? 1024 : 0) |
        (f.parryStanceTimer > 0 ? 2048 : 0) |
        (f.frozenTimer > 0 ? 4096 : 0) |
        (f.cdSkill1 <= 0 && f.cdSkill2 <= 0 && f.ultPostLockTimer <= 0 ? 8192 : 0) |
        ((f.grabKind === 'vine_bind'
          ? 1
          : f.grabKind === 'water_bubble'
            ? 2
            : f.grabKind === 'suplex'
              ? 3
              : f.grabKind === 'pharaoh_coffin'
                ? 4
                : 0) << 14), // 41
    ];

    const metaSig = `${this.round}_${this.p1.breed.id}_${this.p2.breed.id}_${this.p1.loadout.customName}_${this.p2.loadout.customName}`;
    const sendMeta = metaSig !== this.lastSentMetaSig || seq % 45 === 1;
    if (sendMeta) this.lastSentMetaSig = metaSig;

    const pkt: Record<string, unknown> = {
      q: seq,
      t: Number(this.time.toFixed(2)),
      ar: this.arena.id,
      sz: this.config.arenaSize ?? 'normal',
      ph: this.phase,
      rd: this.round,
      tm: Math.ceil(this.roundTimer),
      tr: Number(this.trauma.toFixed(2)),
      hz: Number(this.hitZoom.toFixed(3)),
      p1: packF(this.p1),
      p2: packF(this.p2),
      pr: this.projectiles.map((p) => [
        p.kind,
        Math.round(p.x),
        Math.round(p.y),
        Math.round(p.z),
        Math.round(p.vx),
        Math.round(p.vz),
        p.radius,
        Number(p.rot.toFixed(2)),
        p.color,
        p.delay ? Number(p.delay.toFixed(2)) : 0,
      ]),
      sm: this.summons.map((s) => [s.kind, Math.round(s.x), Math.round(s.y), Math.round(s.z), Math.round(s.vx), s.facing, s.state]),
      ha: this.hazards.map((h) => [h.kind, Math.round(h.x), Math.round(h.y), Math.round(h.z), Math.round(h.vx), Number(h.life.toFixed(1)), h.label ?? '']),
      pa: this.particles.slice(-22).map((p) => [p.kind, Math.round(p.x), Math.round(p.y), Math.round(p.vx), Math.round(p.vy), Math.round(p.size), p.color, Number(p.life.toFixed(2)), Number(p.maxLife.toFixed(2)), p.angle ? Number(p.angle.toFixed(2)) : 0, p.text ?? '']),
      vf: this.vfxList
        .filter((v) => v.kind !== 'afterimage')
        .slice(-14)
        .map((v) => [v.kind, Math.round(v.x), Math.round(v.y), v.facing, v.color, Number(v.life.toFixed(2)), Number(v.maxLife.toFixed(2)), v.angle ? Number(v.angle.toFixed(2)) : 0]),
      fl: this.floats.slice(-10).map((fl) => [Math.round(fl.x), Math.round(fl.y), fl.text, fl.color, fl.size, Number(fl.life.toFixed(2)), Number(fl.maxLife.toFixed(2)), fl.badge ? 1 : 0]),
    };

    if (this.bannerText) {
      pkt.bn = this.bannerText;
      pkt.bs = this.bannerSub;
    }
    if (this.cutIn && this.cutIn.active) {
      pkt.ci = [this.cutIn.owner, this.cutIn.name, this.cutIn.ultTitle, this.cutIn.accent, Number(this.cutIn.timer.toFixed(2)), this.cutIn.duration];
    }
    if (sendMeta) {
      pkt.m = {
        n1: this.p1.loadout.customName,
        n2: this.p2.loadout.customName,
        a1: this.p1.loadout.appearance,
        a2: this.p2.loadout.appearance,
        sq1: [this.squadP1.cats[0].breedId, this.squadP1.cats[1].breedId, this.squadP1.cats[2].breedId],
        sq2: [this.squadP2.cats[0].breedId, this.squadP2.cats[1].breedId, this.squadP2.cats[2].breedId],
        qm1: this.p1.summonQueue,
        qm2: this.p2.summonQueue,
      };
    }
    if (this.phase === 'match_over') {
      pkt.w = this.winner;
      pkt.s1 = this.statsP1;
      pkt.s2 = this.statsP2;
    }
    return pkt;
  }

  public applyRemoteFrame(frame: unknown): void {
    if (this.config.netRole !== 'guest' || !frame || typeof frame !== 'object') return;
    const f = frame as Record<string, unknown>;
    const seq = Number(f.q ?? 0);
    if (seq > 0 && seq <= this.lastRemoteSeq) return; // Drop out-of-order / stale frames!
    this.lastRemoteSeq = seq;

    this.time = Number(f.t ?? this.time);
    const arId = String(f.ar ?? this.arena.id);
    if (this.arena.id !== arId) this.arena = getArena(arId);
    const sz = f.sz as MatchConfig['arenaSize'] | undefined;
    if (sz && sz !== this.config.arenaSize) {
      this.config.arenaSize = sz;
      this.applyArenaSize(sz);
    }
    this.trauma = Math.max(this.trauma, Number(f.tr ?? 0));
    this.hitZoom = Math.max(this.hitZoom, Number(f.hz ?? 0));
    this.phase = (f.ph as BattleHUDSnapshot['phase']) ?? this.phase;
    this.round = Number(f.rd ?? this.round);
    this.roundTimer = Number(f.tm ?? this.roundTimer);
    this.bannerText = String(f.bn ?? '');
    this.bannerSub = String(f.bs ?? '');
    if (f.w !== undefined) this.winner = f.w as 1 | 2 | null;
    if (f.s1) this.statsP1 = f.s1 as MatchPlayerStats;
    if (f.s2) this.statsP2 = f.s2 as MatchPlayerStats;

    // Optional meta sync (appearance / names / queues sent only on change)
    if (f.m && typeof f.m === 'object') {
      const m = f.m as {
        n1: string;
        n2: string;
        a1: FighterLoadout['appearance'];
        a2: FighterLoadout['appearance'];
        sq1: [BreedId, BreedId, BreedId];
        sq2: [BreedId, BreedId, BreedId];
        qm1: [SummonId, SummonId, SummonId];
        qm2: [SummonId, SummonId, SummonId];
      };
      this.p1.loadout.customName = m.n1;
      this.p2.loadout.customName = m.n2;
      this.p1.loadout.appearance = m.a1;
      this.p2.loadout.appearance = m.a2;
      for (let i = 0; i < 3; i++) {
        this.squadP1.cats[i].breedId = m.sq1[i];
        this.squadP2.cats[i].breedId = m.sq2[i];
      }
      this.p1.summonQueue = m.qm1;
      this.p2.summonQueue = m.qm2;
    }

    const unpackF = (dst: Fighter, arr: unknown[]) => {
      const tx = Number(arr[0]);
      const ty = Number(arr[1]);
      const tz = Number(arr[2]);
      const tvx = Number(arr[3]);
      const tvz = Number(arr[4]);
      // Snap immediately on big teleport / round start; otherwise smooth 60FPS glide!
      if (!this.guestTargets[dst.id] || Math.hypot(tx - dst.x, tz - dst.z) > 145) {
        dst.x = tx;
        dst.y = ty;
        dst.z = tz;
      }
      this.guestTargets[dst.id] = { x: tx, y: ty, z: tz, vx: tvx, vz: tvz };
      dst.vx = tvx;
      dst.vz = tvz;
      dst.facing = (Number(arr[5]) >= 0 ? 1 : -1) as 1 | -1;
      dst.state = arr[6] as Fighter['state'];
      dst.animPhase = Number(arr[7]) / 100;
      dst.comboStep = Number(arr[8]);
      dst.scaleX = Number(arr[9]) / 100;
      dst.scaleY = Number(arr[10]) / 100;
      const prevHp = dst.hp;
      dst.hp = Number(arr[11]);
      dst.maxHp = Number(arr[12]);
      dst.trailHp = Number(arr[13]);
      if (dst.hp < prevHp) {
        // Play crisp local hit sound on Guest whenever damage lands!
        const drop = prevHp - dst.hp;
        sound.hit(drop >= 90, drop >= 165);
      }
      dst.stamina = Number(arr[14]);
      dst.maxStamina = Number(arr[15]);
      dst.chakra = Number(arr[16]) / 100;
      dst.wins = Number(arr[17]);
      dst.cdSkill1 = Number(arr[18]) / 10;
      dst.cdSkill2 = Number(arr[19]) / 10;
      dst.cdScroll = Number(arr[20]) / 10;
      dst.cdSummon = Number(arr[21]) / 10;
      dst.cdSub = Number(arr[22]) / 10;
      dst.cdGum = Number(arr[23]) / 10;
      dst.cdDash = Number(arr[24]) / 10;
      dst.summonIdx = Number(arr[25]);
      if (dst.id === 1) this.p1SummonsUsed = Number(arr[26]);
      else this.p2SummonsUsed = Number(arr[26]);
      dst.comboLanded = Number(arr[27]);
      const bid = arr[28] as BreedId;
      if (dst.breed.id !== bid) {
        dst.breed = getBreed(bid);
        dst.loadout.breedId = bid;
      }
      const scId = arr[29] as ScrollId;
      if (dst.scroll.id !== scId) dst.scroll = getScroll(scId);
      const smId = arr[30] as SummonId;
      if (dst.summon.id !== smId) dst.summon = getSummon(smId);
      const ptId = arr[31] as FighterLoadout['patchId'];
      if (dst.patch.id !== ptId) dst.patch = getPatch(ptId);
      dst.statusTag = String(arr[32] ?? '');
      dst.castColor = String(arr[33] ?? '');
      dst.hitFlash = Number(arr[34]) / 100;
      dst.hitJitter = Number(arr[35]) / 100;
      dst.grabbedTimer = Number(arr[36]) / 100;
      dst.gumProgress = Number(arr[37]) / 100;
      dst.coalHeat = Number(arr[38]) / 100;
      dst.staticCharge = Number(arr[39]) / 100;
      dst.calicoSoul = Number(arr[40]) as 0 | 1 | 2;
      const flags = Number(arr[41] ?? 0);
      dst.superArmorTimer = flags & 1 ? 1 : 0;
      dst.invulnTimer = flags & 2 ? 1 : 0;
      dst.overclockCrit = Boolean(flags & 4);
      dst.inBoxTimer = flags & 8 ? 1 : 0;
      dst.liquidTimer = flags & 16 ? 1 : 0;
      dst.gumSplatTimer = flags & 32 ? 1 : 0;
      dst.pancakeTimer = flags & 64 ? 1 : 0;
      dst.boxTrappedTimer = flags & 128 ? 1 : 0;
      dst.tauntedTo = flags & 256 ? { x: dst.x, z: dst.z } : null;
      dst.shadowStealthTimer = flags & 512 ? 1 : 0;
      dst.catnipDizzyTimer = flags & 1024 ? 1 : 0;
      dst.parryStanceTimer = flags & 2048 ? 1 : 0;
      dst.frozenTimer = flags & 4096 ? 1 : 0;
      const gkCode = (flags >> 14) & 7;
      dst.grabKind =
        gkCode === 1
          ? 'vine_bind'
          : gkCode === 2
            ? 'water_bubble'
            : gkCode === 3
              ? 'suplex'
              : gkCode === 4
                ? 'pharaoh_coffin'
                : 'none';
      dst.grabMaxDuration =
        dst.grabKind === 'water_bubble'
          ? 0.78
          : dst.grabKind === 'pharaoh_coffin'
            ? 0.72
            : dst.grabKind === 'vine_bind'
              ? 0.68
              : dst.grabKind === 'suplex'
                ? 0.42
                : 0.68;
      dst.ultPostLockTimer = flags & 8192 ? 0 : dst.cdSkill1 <= 0 && dst.cdSkill2 <= 0 ? 0.5 : 0;
    };

    if (Array.isArray(f.p1)) unpackF(this.p1, f.p1);
    if (Array.isArray(f.p2)) unpackF(this.p2, f.p2);

    this.projectiles = ((f.pr as unknown[][]) ?? []).map((p, idx) => ({
      id: idx,
      owner: 1,
      kind: p[0] as Projectile['kind'],
      x: Number(p[1]),
      y: Number(p[2]),
      z: Number(p[3]),
      vx: Number(p[4]),
      vy: 0,
      vz: Number(p[5]),
      radius: Number(p[6]),
      damage: 0,
      stun: 0,
      knockX: 0,
      launchY: 0,
      life: 1,
      color: String(p[8]),
      rot: Number(p[7]),
      delay: Number(p[9] ?? 0),
    }));
    this.summons = ((f.sm as unknown[][]) ?? []).map((s, idx) => ({
      id: idx,
      owner: 1,
      kind: s[0] as SummonId,
      x: Number(s[1]),
      y: Number(s[2]),
      z: Number(s[3]),
      vx: Number(s[4]),
      facing: (Number(s[5]) >= 0 ? 1 : -1) as 1 | -1,
      life: 1,
      maxLife: 1,
      state: s[6] as SummonEntity['state'],
      timer: 0,
      biteTick: 0,
      hitTargets: new Set(),
    }));
    this.hazards = ((f.ha as unknown[][]) ?? []).map((h, idx) => ({
      id: idx,
      kind: h[0] as ArenaHazard['kind'],
      x: Number(h[1]),
      y: Number(h[2]),
      z: Number(h[3]),
      vx: Number(h[4]),
      life: Number(h[5]),
      triggered: false,
      label: String(h[6] ?? ''),
    }));
    this.particles = ((f.pa as unknown[][]) ?? []).map((p) => ({
      kind: p[0] as Particle['kind'],
      x: Number(p[1]),
      y: Number(p[2]),
      vx: Number(p[3]),
      vy: Number(p[4]),
      size: Number(p[5]),
      color: String(p[6]),
      life: Number(p[7]),
      maxLife: Number(p[8]),
      angle: Number(p[9] ?? 0),
      text: String(p[10] ?? ''),
    }));
    this.vfxList = ((f.vf as unknown[][]) ?? []).map((v) => ({
      kind: v[0] as SpecialVFX['kind'],
      x: Number(v[1]),
      y: Number(v[2]),
      facing: (Number(v[3]) >= 0 ? 1 : -1) as 1 | -1,
      color: String(v[4]),
      life: Number(v[5]),
      maxLife: Number(v[6]),
      angle: Number(v[7] ?? 0),
    }));
    this.floats = ((f.fl as unknown[][]) ?? []).map((fl) => ({
      x: Number(fl[0]),
      y: Number(fl[1]),
      vy: -38,
      text: String(fl[2]),
      color: String(fl[3]),
      size: Number(fl[4]),
      life: Number(fl[5]),
      maxLife: Number(fl[6]),
      badge: Boolean(fl[7]),
    }));

    if (Array.isArray(f.ci)) {
      const ci = f.ci as [1 | 2, string, string, string, number, number];
      this.cutIn = {
        active: true,
        owner: ci[0],
        name: ci[1],
        ultTitle: ci[2],
        appearance: ci[0] === 1 ? this.p1.loadout.appearance : this.p2.loadout.appearance,
        accent: ci[3],
        timer: ci[4],
        duration: ci[5],
      };
    } else {
      this.cutIn = null;
    }

    sound.setBgmUrgent(this.roundTimer <= 15 && this.phase === 'fighting');

    // Throttle Guest DOM HUD updates to ~15Hz (instant on HP/phase/round/summon change) to prevent mobile DOM jank!
    const hpSig = `${this.phase}_${this.round}_${this.p1.hp}_${this.p2.hp}_${this.p1SummonsUsed}_${this.p2SummonsUsed}_${Math.floor(this.p1.chakra)}_${Math.floor(this.p2.chakra)}`;
    if (hpSig !== this.guestLastHpSig || this.guestHudAcc >= 0.065) {
      this.guestLastHpSig = hpSig;
      this.guestHudAcc = 0;
      this.emitHUD();
    }
  }

  public setVirtualJoystick(x: number, z: number): void {
    this.joyX = Math.max(-1, Math.min(1, x));
    this.joyZ = Math.max(-1, Math.min(1, z));
  }

  public setTouchAttackHeld(held: boolean): void {
    this.touchAttackHeld = held;
    if (held) {
      if (this.config.netRole === 'guest') {
        this.emitGuestInput({ attack: true });
      } else {
        this.keyBuffer.set('TouchAttack', 0.16);
      }
    }
  }

  public triggerMobileOrClickAction(
    action:
      | 'attack'
      | 'skill1'
      | 'skill1_slide'
      | 'skill2'
      | 'skill2_slide'
      | 'combo_skill'
      | 'scroll'
      | 'summon'
      | 'sub'
      | 'ult'
      | 'gum'
      | 'dash',
  ): void {
    if (this.config.netRole === 'guest') {
      if (action === 'skill1_slide') this.emitGuestInput({ skill1Slide: true });
      else if (action === 'skill2_slide') this.emitGuestInput({ skill2Slide: true });
      else if (action === 'combo_skill') this.emitGuestInput({ comboSkill: true });
      else this.emitGuestInput({ [action]: true });
      return;
    }
    if (this.phase !== 'fighting' || this.cutIn?.active) return;
    if (action === 'dash') {
      const dx = Math.abs(this.joyX) > 0.2 ? Math.sign(this.joyX) : this.p1.facing;
      const dz = Math.abs(this.joyZ) > 0.2 ? Math.sign(this.joyZ) : 0;
      this.tryDash(this.p1, dx, dz);
      return;
    }
    // Check early-window Slide-PA or Fusion Combo Skill cancel even when already in Skill startup!
    if (this.p1.state === 'skill' && this.p1.skillStartWindow > 0) {
      if (action === 'attack' && (this.p1.lastSkillCast === 'skill1' || this.p1.lastSkillCast === 'skill2')) {
        this.executeAction(this.p1, this.p2, this.p1.lastSkillCast === 'skill1' ? 'skill1_slide' : 'skill2_slide', true);
        return;
      }
      if (
        (action === 'skill2' && this.p1.lastSkillCast === 'skill1' && this.p1.cdSkill2 <= 0) ||
        (action === 'skill1' && this.p1.lastSkillCast === 'skill2' && this.p1.cdSkill1 <= 0)
      ) {
        this.executeAction(this.p1, this.p2, 'combo_skill', true);
        return;
      }
    }
    this.executeAction(this.p1, this.p2, action);
  }

  private emitGuestInput(pulse?: Partial<RemoteInputPacket>): void {
    if (!this.onSendGuestInput) return;
    const p = this.readP1Input();
    this.onSendGuestInput({
      up: p.up,
      down: p.down,
      left: p.left,
      right: p.right,
      joyX: Number(this.joyX.toFixed(2)),
      joyZ: Number(this.joyZ.toFixed(2)),
      attack: Boolean(pulse?.attack || p.attack),
      attackHeld: this.touchAttackHeld,
      skill1: Boolean(pulse?.skill1 || p.skill1),
      skill2: Boolean(pulse?.skill2 || p.skill2),
      skill1Slide: Boolean(pulse?.skill1Slide || p.skill1Slide),
      skill2Slide: Boolean(pulse?.skill2Slide || p.skill2Slide),
      comboSkill: Boolean(pulse?.comboSkill || p.comboSkill),
      scroll: Boolean(pulse?.scroll || p.scroll),
      sub: Boolean(pulse?.sub || p.sub),
      summon: Boolean(pulse?.summon || p.summon),
      ult: Boolean(pulse?.ult || p.ult),
      gum: Boolean(pulse?.gum || p.gum),
      dash: Boolean(pulse?.dash || p.dash),
    });
  }

  private readRemoteP2Input(): PlayerInput {
    const r = this.remoteP2Input;
    const take = (k: string) => {
      const has = this.remoteP2Queue.has(k);
      if (has) this.remoteP2Queue.delete(k);
      return has;
    };
    const sk1 = take('skill1');
    const sk2 = take('skill2');
    return {
      up: Boolean(r?.up || (r && r.joyZ < -0.22)),
      down: Boolean(r?.down || (r && r.joyZ > 0.22)),
      left: Boolean(r?.left || (r && r.joyX < -0.22)),
      right: Boolean(r?.right || (r && r.joyX > 0.22)),
      attack: take('attack') || Boolean(r?.attackHeld),
      skill1: sk1,
      skill2: sk2,
      skill1Slide: take('skill1_slide'),
      skill2Slide: take('skill2_slide'),
      comboSkill: take('combo_skill') || (sk1 && sk2),
      scroll: take('scroll'),
      sub: take('sub'),
      summon: take('summon'),
      ult: take('ult'),
      gum: take('gum'),
      dash: take('dash'),
    };
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      [
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Space',
      ].includes(code)
    ) {
      e.preventDefault();
    }
    if (!this.keys.has(code)) {
      this.keyBuffer.set(code, 0.16);
    }
    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private hasBuffered(...codes: string[]): boolean {
    return codes.some((c) => (this.keyBuffer.get(c) ?? 0) > 0);
  }

  private consumeBuffered(...codes: string[]): void {
    codes.forEach((c) => this.keyBuffer.delete(c));
  }

  private tickKeyBuffer(dt: number): void {
    for (const [k, ttl] of this.keyBuffer.entries()) {
      if (ttl - dt <= 0) this.keyBuffer.delete(k);
      else this.keyBuffer.set(k, ttl - dt);
    }
  }

  private readP1Input(): PlayerInput {
    const solo =
      this.config.mode === 'ai' ||
      this.config.mode === 'practice' ||
      this.config.mode === 'arcade' ||
      this.config.mode === 'chaos';
    const atkBuf = this.hasBuffered('KeyJ', 'TouchAttack') || (solo && this.hasBuffered('Space'));
    const sk1 = this.hasBuffered('KeyK');
    const sk2 = this.hasBuffered('KeyL');
    return {
      up: this.keys.has('KeyW') || (solo && this.keys.has('ArrowUp')) || this.joyZ < -0.22,
      down: this.keys.has('KeyS') || (solo && this.keys.has('ArrowDown')) || this.joyZ > 0.22,
      left: this.keys.has('KeyA') || (solo && this.keys.has('ArrowLeft')) || this.joyX < -0.22,
      right: this.keys.has('KeyD') || (solo && this.keys.has('ArrowRight')) || this.joyX > 0.22,
      attack: atkBuf || this.touchAttackHeld,
      skill1: sk1,
      skill2: sk2,
      skill1Slide: sk1 && (atkBuf || this.keys.has('KeyJ')),
      skill2Slide: sk2 && (atkBuf || this.keys.has('KeyJ')),
      comboSkill: this.hasBuffered('Semicolon', 'KeyN') || (sk1 && sk2),
      scroll: this.hasBuffered('KeyE'),
      sub: this.hasBuffered('KeyU'),
      summon: this.hasBuffered('KeyI'),
      ult: this.hasBuffered('KeyO'),
      gum: this.hasBuffered('KeyH'),
      dash: this.hasBuffered('ShiftLeft', 'ShiftRight', 'KeyQ'),
    };
  }

  private readP2Input(): PlayerInput {
    const atk = this.hasBuffered('Numpad1', 'Digit1');
    const sk1 = this.hasBuffered('Numpad2', 'Digit2');
    const sk2 = this.hasBuffered('Numpad3', 'Digit3');
    return {
      up: this.keys.has('ArrowUp'),
      down: this.keys.has('ArrowDown'),
      left: this.keys.has('ArrowLeft'),
      right: this.keys.has('ArrowRight'),
      attack: atk,
      skill1: sk1,
      skill2: sk2,
      skill1Slide: sk1 && (atk || this.keys.has('Digit1') || this.keys.has('Numpad1')),
      skill2Slide: sk2 && (atk || this.keys.has('Digit1') || this.keys.has('Numpad1')),
      comboSkill: this.hasBuffered('Numpad9', 'Digit9') || (sk1 && sk2),
      scroll: this.hasBuffered('Numpad4', 'Digit4'),
      sub: this.hasBuffered('Numpad5', 'Digit5'),
      summon: this.hasBuffered('Numpad6', 'Digit6'),
      gum: this.hasBuffered('Numpad7', 'Digit7'),
      ult: this.hasBuffered('Numpad8', 'Digit8'),
      dash: this.hasBuffered('Numpad0', 'Digit0'),
    };
  }

  private update(dt: number): void {
    // Guest mode: 60FPS smooth motion interpolation + change-driven zero-delay input streaming!
    if (this.config.netRole === 'guest') {
      this.realTime += dt;
      this.time += dt;
      this.guestHudAcc += dt;
      this.trauma = Math.max(0, this.trauma - 2.2 * dt);
      this.hitZoom = Math.max(0, this.hitZoom - 0.42 * dt);
      this.p1.hitJitter = Math.max(0, this.p1.hitJitter - 4.8 * dt);
      this.p2.hitJitter = Math.max(0, this.p2.hitJitter - 4.8 * dt);

      // Smoothly glide both cats, projectiles, summons & particles at true 60FPS between server snapshots!
      const alpha = 1 - Math.exp(-22 * dt);
      ([this.p1, this.p2] as const).forEach((f) => {
        const tgt = this.guestTargets[f.id];
        if (tgt) {
          tgt.x = Math.max(this.arenaXMin, Math.min(this.arenaXMax, tgt.x + tgt.vx * dt * 0.55));
          tgt.z = Math.max(this.arenaZMin, Math.min(this.arenaZMax, tgt.z + tgt.vz * dt * 0.55));
          f.x += (tgt.x - f.x) * alpha;
          f.y += (tgt.y - f.y) * alpha;
          f.z += (tgt.z - f.z) * alpha;
        }
      });
      this.projectiles.forEach((p) => {
        p.x += p.vx * dt;
        p.z += p.vz * dt;
      });
      this.summons.forEach((s) => {
        s.x += s.vx * dt;
      });
      this.updateParticles(dt);
      this.updateVfx(dt);
      this.updateFloats(dt);

      // Send input IMMEDIATELY on any button press or movement change; slow heartbeat when idle!
      this.guestInputAcc += dt;
      const p = this.readP1Input();
      const hasAction =
        p.attack ||
        p.skill1 ||
        p.skill2 ||
        p.skill1Slide ||
        p.skill2Slide ||
        p.comboSkill ||
        p.scroll ||
        p.sub ||
        p.summon ||
        p.ult ||
        p.gum ||
        p.dash;
      const moving = p.up || p.down || p.left || p.right || Math.hypot(this.joyX, this.joyZ) > 0.16 || this.touchAttackHeld;
      const inputSig = `${p.up ? 1 : 0}${p.down ? 1 : 0}${p.left ? 1 : 0}${p.right ? 1 : 0}_${Math.round(this.joyX * 5)}_${Math.round(this.joyZ * 5)}_${this.touchAttackHeld ? 1 : 0}`;
      const changed = inputSig !== this.lastGuestInputSig;
      const minInterval = moving ? 1 / 16 : 1 / 6;
      if (hasAction || changed || this.guestInputAcc >= minInterval) {
        this.guestInputAcc = 0;
        this.lastGuestInputSig = inputSig;
        this.emitGuestInput();
        this.keyBuffer.clear();
      }
      return;
    }

    // Trauma, camera punch zoom & hit recoil vibration decay in REAL TIME even during hit-stop!
    this.realTime += dt;
    this.trauma = Math.max(0, this.trauma - 2.2 * dt);
    this.hitZoom = Math.max(0, this.hitZoom - 0.42 * dt);
    this.p1.hitJitter = Math.max(0, this.p1.hitJitter - 4.8 * dt);
    this.p2.hitJitter = Math.max(0, this.p2.hitJitter - 4.8 * dt);

    // Host broadcasts ultra-slim state frames to Guest (20Hz Cloud WSS / 30Hz LAN)!
    if (this.config.netRole === 'host' && this.onSyncFrame) {
      this.syncAcc += dt;
      if (this.syncAcc >= this.netSyncInterval) {
        this.syncAcc = 0;
        this.onSyncFrame(this.serializeFrame());
      }
    }

    // Handle Ultimate manga cut-in freeze
    if (this.cutIn && this.cutIn.active) {
      this.cutIn.timer += dt;
      if (this.cutIn.timer >= this.cutIn.duration) {
        this.cutIn.active = false;
        this.cutIn = null;
      }
      return;
    }

    // Handle Hit-stop (preserve input buffer during freeze!)
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }

    this.time += dt;

    // Phase state machine
    if (this.phase === 'intro') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0.45 && this.bannerText !== '开战！') {
        this.bannerText = '开战！';
        this.bannerSub = 'FIGHT!!';
        sound.meow(true);
      }
      if (this.phaseTimer <= 0) {
        this.phase = 'fighting';
        this.bannerText = '';
        this.bannerSub = '';
      }
      this.tickKeyBuffer(dt);
      this.emitHUD();
      return;
    }

    if (this.phase === 'round_over') {
      this.updateParticles(dt);
      this.updateFloats(dt);
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        if (this.config.mode === 'arcade') {
          if (this.p1.hp / this.p1.maxHp > this.p2.hp / this.p2.maxHp) {
            // Endless Cat Emperor Arcade Streak!! Keep remaining HP + 35% recovery & escalate AI!
            this.arcadeStreak += 1;
            const prevHp = this.p1.hp;
            const prevChakra = this.p1.chakra;
            this.arcadeAiDiff =
              this.arcadeStreak >= 6
                ? 'insane'
                : this.arcadeStreak >= 3
                  ? 'hard'
                  : this.arcadeStreak >= 1
                    ? 'normal'
                    : 'easy';
            if (this.config.arenaChoice === 'random') {
              this.arena = ARENAS[Math.floor(Math.random() * ARENAS.length)];
            }
            this.p1SummonIdx = 0;
            this.p2SummonIdx = 0;
            this.p1SummonsUsed = 0;
            this.p2SummonsUsed = 0;
            this.p1.summonIdx = 0;
            this.p1.summon = getSummon(this.p1.summonQueue[0]);
            this.p2 = this.createFighter(2, this.makeRandomLoadout(this.p1.breed.id));
            this.startRound(this.arcadeStreak + 1);
            // Carry over HP + 35% recovery (at least 45% MaxHP so deep runs stay thrilling!)
            const restored = Math.min(
              this.p1.maxHp,
              Math.max(Math.round(this.p1.maxHp * 0.45), Math.round(prevHp + this.p1.maxHp * 0.35)),
            );
            this.p1.hp = restored;
            this.p1.trailHp = restored;
            this.p1.chakra = Math.min(MAX_CHAKRA, Math.max(2.0, prevChakra));
            this.spawnFloat(
              this.p1.x,
              this.p1.z - 108,
              `🏆 ${this.arcadeStreak}连胜! 战后回血至 ${Math.round((restored / this.p1.maxHp) * 100)}%`,
              '#FACC15',
              18,
              true,
            );
          } else {
            this.phase = 'match_over';
            this.winner = 2;
            this.bannerText = `🏆 止步 ${this.arcadeStreak} 连胜！`;
            this.bannerSub = `挑战止步于 ${this.p2.loadout.customName} · 再次冲击猫皇登基！`;
            sound.gong();
          }
        } else if (this.p1.wins >= 2 || this.p2.wins >= 2) {
          this.phase = 'match_over';
          this.winner = this.p1.wins > this.p2.wins ? 1 : 2;
          const winCat = this.winner === 1 ? this.p1 : this.p2;
          this.bannerText = `${winCat.loadout.customName} 称霸吴斗赛！`;
          this.bannerSub = `最终比分 ${this.p1.wins} : ${this.p2.wins}`;
          sound.gong();
        } else if (this.config.mode === 'chaos') {
          // Chaos Blind-Box Mode: auto-unbox brand-new random cats & arena for next round!
          const p1Wins = this.p1.wins;
          const p2Wins = this.p2.wins;
          this.arena = ARENAS[Math.floor(Math.random() * ARENAS.length)];
          const r1 = this.makeRandomLoadout(this.p1.breed.id);
          const r2 = this.makeRandomLoadout(r1.breedId);
          this.p1 = this.createFighter(1, r1, [r1.summonId, this.randSummon(), this.randSummon()]);
          this.p2 = this.createFighter(2, r2, [r2.summonId, this.randSummon(), this.randSummon()]);
          this.p1.wins = p1Wins;
          this.p2.wins = p2Wins;
          this.startRound(this.round + 1);
        } else {
          // Authentic Naruto Mobile 3-Cat Pre-Drafted Squad Relay: seamlessly deploy Cat ② then Cat ③!
          const nextIdx = Math.min(2, this.round);
          const p1Wins = this.p1.wins;
          const p2Wins = this.p2.wins;
          const p1Chakra = Math.min(MAX_CHAKRA, Math.max(2.0, this.p1.chakra));
          const p2Chakra = Math.min(MAX_CHAKRA, Math.max(2.0, this.p2.chakra));
          const nextP1 = this.squadP1.cats[nextIdx];
          const nextP2 = this.squadP2.cats[nextIdx];
          this.p1 = this.createFighter(1, nextP1, this.squadP1.summons, this.p1SummonIdx);
          this.p2 = this.createFighter(2, nextP2, this.squadP2.summons, this.p2SummonIdx);
          this.p1.wins = p1Wins;
          this.p2.wins = p2Wins;
          this.p1.chakra = p1Chakra;
          this.p2.chakra = p2Chakra;
          if (!this.usedBreedsP1.includes(nextP1.breedId)) this.usedBreedsP1.push(nextP1.breedId);
          if (!this.usedBreedsP2.includes(nextP2.breedId)) this.usedBreedsP2.push(nextP2.breedId);
          this.startRound(this.round + 1);
        }
      }
      this.tickKeyBuffer(dt);
      this.emitHUD();
      return;
    }

    if (this.phase === 'pick_next' || this.phase === 'match_over') {
      this.updateParticles(dt);
      this.updateFloats(dt);
      this.keyBuffer.clear();
      return;
    }

    // Active fighting!
    const isPractice = this.config.mode === 'practice';
    if (!isPractice) {
      this.roundTimer = Math.max(0, this.roundTimer - dt);
      sound.setBgmUrgent(this.roundTimer <= 15);
    } else {
      sound.setBgmUrgent(false);
    }

    const p1In = this.readP1Input();
    const p2In =
      this.config.mode === 'online'
        ? this.readRemoteP2Input()
        : this.config.mode === 'pvp'
          ? this.readP2Input()
          : isPractice
            ? this.computePracticeDummyInput(this.p2, this.p1, dt)
            : this.computeAIInput(this.p2, this.p1, dt);

    this.updateFighter(this.p1, this.p2, p1In, dt);
    this.updateFighter(this.p2, this.p1, p2In, dt);

    this.updateProjectiles(dt);
    this.updateSummons(dt);
    this.updateHazards(dt);
    this.updateParticles(dt);
    this.updateVfx(dt);
    this.updateFloats(dt);

    if (isPractice) {
      this.updatePracticeRules(dt);
    } else if (this.p1.hp <= 0 || this.p2.hp <= 0 || this.roundTimer <= 0) {
      // Check KO or Timeout in real matches
      this.finishRound();
    }

    this.tickKeyBuffer(dt);

    this.hudAcc += dt;
    if (this.hudAcc >= 0.05) {
      this.hudAcc = 0;
      this.emitHUD();
    }
  }

  private updatePracticeRules(dt: number): void {
    // Keep dummy & player alive in Training Dojo!
    if (this.p2.hp < 1) this.p2.hp = 1;
    if (this.p1.hp < this.p1.maxHp * 0.25) {
      this.p1.hp = this.p1.maxHp;
      this.spawnFloat(this.p1.x, this.p1.z - 96, '💚 练习场自动满血!', '#22C55E', 15);
    }

    // Track current combo damage cleanly
    if (this.p2.comboTakenDamage > 0) {
      this.practiceLastComboDmg = this.p2.comboTakenDamage;
      this.practiceLastComboHits = Math.max(this.p1.comboLanded, this.p2.comboTakenHits);
      this.practiceIdleHealTimer = 0;
    } else if (this.p2.hp < this.p2.maxHp && this.p2.state !== 'hurt' && this.p2.state !== 'bitten' && this.p2.state !== 'stun') {
      this.practiceIdleHealTimer += dt;
      if (this.practiceIdleHealTimer >= 2.2) {
        this.practiceIdleHealTimer = 0;
        this.p2.hp = this.p2.maxHp;
        this.p2.trailHp = this.p2.maxHp;
        this.spawnFloat(this.p2.x, this.p2.z - 96, '🔄 木桩满血复位', '#4ADE80', 15);
      }
    }

    // Ultra-fast skill CDs & full stamina when No-CD training toggle is enabled!
    if (this.practiceNoCd) {
      this.p1.cdSkill1 = Math.min(this.p1.cdSkill1, 0.35);
      this.p1.cdSkill2 = Math.min(this.p1.cdSkill2, 0.35);
      this.p1.cdScroll = Math.min(this.p1.cdScroll, 0.8);
      this.p1.cdSummon = Math.min(this.p1.cdSummon, 0.8);
      this.p1.cdSub = Math.min(this.p1.cdSub, 0.8);
      this.p1.cdGum = Math.min(this.p1.cdGum, 0.8);
      this.p1.cdDash = Math.min(this.p1.cdDash, 0.35);
      this.p1.stamina = Math.min(this.p1.maxStamina, this.p1.stamina + dt * 60);
    }
  }

  private computePracticeDummyInput(dummy: Fighter, foe: Fighter, dt: number): PlayerInput {
    const empty: PlayerInput = {
      up: false,
      down: false,
      left: false,
      right: false,
      attack: false,
      skill1: false,
      skill2: false,
      skill1Slide: false,
      skill2Slide: false,
      comboSkill: false,
      scroll: false,
      sub: false,
      summon: false,
      ult: false,
      gum: false,
      dash: false,
    };
    if (this.practiceDummyMode === 'fight') {
      return this.computeAIInput(dummy, foe, dt);
    }
    if (this.practiceDummyMode === 'sub') {
      // Auto-substitute after 4 hits or dog bite so player can practice baiting/tracking substitution!
      if ((dummy.comboTakenHits >= 4 || dummy.state === 'bitten') && dummy.cdSub <= 0) {
        dummy.chakra = Math.max(dummy.chakra, SUB_CHAKRA_COST);
        empty.sub = true;
      }
    }
    return empty;
  }

  private finishRound(): void {
    this.phase = 'round_over';
    this.phaseTimer = 2.4;
    this.addTrauma(0.75);
    this.hitStopTimer = 0.14;
    sound.gong();

    const p1Pct = this.p1.hp / this.p1.maxHp;
    const p2Pct = this.p2.hp / this.p2.maxHp;
    const isWinter = this.arena.id === 'winter_snow';

    if (p1Pct > p2Pct) {
      this.p1.wins += 1;
      this.p1.state = 'victory';
      this.p2.state = this.p2.hp <= 0 ? 'ko' : 'knockdown';
      if (this.p2.hp <= 0) {
        this.statsP2.dingDongCount += 1;
        sound.freezeDingDong();
        this.spawnRing(this.p2.x, this.p2.z - 25, '#38BDF8', 150);
        this.spawnFloat(
          this.p2.x,
          this.p2.z - 122,
          isWinter ? '❄ 速冻变僵硬·叮咚基!!' : '变僵硬了·叮咚基!!',
          '#38BDF8',
          22,
          true,
        );
        this.bannerText = isWinter ? 'K.O. · 速冻叮咚基!!' : 'K.O. · 僵硬叮咚基!!';
        this.bannerSub = `${this.p2.loadout.customName} 变僵硬成了叮咚基！${this.p1.loadout.customName} 胜！`;
      } else {
        this.bannerText = '时间到！';
        this.bannerSub = `${this.p1.loadout.customName} 拿下第 ${this.round} 局！`;
      }
    } else if (p2Pct > p1Pct) {
      this.p2.wins += 1;
      this.p2.state = 'victory';
      this.p1.state = this.p1.hp <= 0 ? 'ko' : 'knockdown';
      if (this.p1.hp <= 0) {
        this.statsP1.dingDongCount += 1;
        sound.freezeDingDong();
        this.spawnRing(this.p1.x, this.p1.z - 25, '#38BDF8', 150);
        this.spawnFloat(
          this.p1.x,
          this.p1.z - 122,
          isWinter ? '❄ 速冻变僵硬·叮咚基!!' : '变僵硬了·叮咚基!!',
          '#38BDF8',
          22,
          true,
        );
        this.bannerText = isWinter ? 'K.O. · 速冻叮咚基!!' : 'K.O. · 僵硬叮咚基!!';
        this.bannerSub = `${this.p1.loadout.customName} 变僵硬成了叮咚基！${this.p2.loadout.customName} 胜！`;
      } else {
        this.bannerText = '时间到！';
        this.bannerSub = `${this.p2.loadout.customName} 拿下第 ${this.round} 局！`;
      }
    } else {
      this.bannerText = '平局！';
      this.bannerSub = '双方残血互挠不相上下！';
    }
    this.emitHUD();
  }

  private updateFighter(f: Fighter, foe: Fighter, input: PlayerInput, dt: number): void {
    // Smooth damage trail bar
    if (f.trailHp > f.hp) {
      f.trailHp = Math.max(f.hp, f.trailHp - f.maxHp * 0.45 * dt);
    } else {
      f.trailHp = f.hp;
    }

    // Recover spring scale
    f.scaleX += (1 - f.scaleX) * Math.min(1, dt * 14);
    f.scaleY += (1 - f.scaleY) * Math.min(1, dt * 14);
    f.hitFlash = Math.max(0, f.hitFlash - dt * 4.5);

    // Cooldowns & timers (Coder Desk BUFF: +15% faster CD; Sphynx Passive: +20% faster CD when close; Chaos Mode: +45% CD speed; Arcade Perk!)
    const distToFoePre = Math.hypot(f.x - foe.x, (f.z - foe.z) * 1.4);
    let cdRate = this.arena.id === 'coder_desk' ? 1.15 : 1.0;
    if (this.config.mode === 'chaos') cdRate *= 1.45;
    if (this.config.mode === 'arcade' && f.id === 1 && this.arcadeStreak > 0) {
      cdRate *= 1 + Math.min(0.2, this.arcadeStreak * 0.04);
    }
    if (f.breed.id === 'sphynx' && distToFoePre < 195) cdRate *= 1.2;
    f.cdSkill1 = Math.max(0, f.cdSkill1 - dt * cdRate);
    f.cdSkill2 = Math.max(0, f.cdSkill2 - dt * cdRate);
    f.cdScroll = Math.max(0, f.cdScroll - dt * cdRate);
    f.cdSummon = Math.max(0, f.cdSummon - dt * cdRate);
    // Substitution cooldown is strictly 15s real-time (Naruto Mobile standard!)
    f.cdSub = Math.max(0, f.cdSub - dt);
    f.cdGum = Math.max(0, f.cdGum - dt);
    f.cdDash = Math.max(0, f.cdDash - dt);
    f.gumSplatTimer = Math.max(0, f.gumSplatTimer - dt);
    f.tabbySubBuffTimer = Math.max(0, f.tabbySubBuffTimer - dt);
    f.recentUltTimer = Math.max(0, f.recentUltTimer - dt);
    f.ultPostLockTimer = Math.max(0, f.ultPostLockTimer - dt);
    f.skillStartWindow = Math.max(0, f.skillStartWindow - dt);
    f.shieldTimer = Math.max(0, f.shieldTimer - dt);
    f.atkBuffTimer = Math.max(0, f.atkBuffTimer - dt);
    f.vulnTimer = Math.max(0, f.vulnTimer - dt);
    f.lagTimer = Math.max(0, f.lagTimer - dt);
    f.wetTimer = Math.max(0, f.wetTimer - dt);
    f.frostTimer = Math.max(0, f.frostTimer - dt);
    f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    f.superArmorTimer = Math.max(0, f.superArmorTimer - dt);
    f.parryStanceTimer = Math.max(0, f.parryStanceTimer - dt);
    const prevGrab = f.grabbedTimer;
    const prevGrabKind = f.grabKind;
    f.grabbedTimer = Math.max(0, f.grabbedTimer - dt);
    f.grabAntiSubTimer = Math.max(0, f.grabAntiSubTimer - dt);
    if (f.grabbedTimer === 0 && prevGrab > 0) {
      f.grabKind = 'none';
    }
    f.frozenTimer = Math.max(0, f.frozenTimer - dt);
    if (f.breed.id === 'british' && !f.britishShieldUp) {
      f.britishShieldCd = Math.max(0, f.britishShieldCd - dt);
      if (f.britishShieldCd <= 0) {
        f.britishShieldUp = true;
        this.spawnFloat(f.x, f.z - 110, '🎩 贵族圆脸盾已刷新!', '#64748B', 14);
      }
    }
    f.cowPanicCd = Math.max(0, f.cowPanicCd - dt);
    f.inBoxTimer = Math.max(0, f.inBoxTimer - dt);
    f.liquidTimer = Math.max(0, f.liquidTimer - dt);
    f.slowTimer = Math.max(0, f.slowTimer - dt);
    f.munchkinUnderflowCd = Math.max(0, f.munchkinUnderflowCd - dt);
    f.shadowStealthTimer = Math.max(0, f.shadowStealthTimer - dt);
    f.catnipDizzyTimer = Math.max(0, f.catnipDizzyTimer - dt);
    f.dashPerfectWindow = Math.max(0, f.dashPerfectWindow - dt);
    const wasPancake = f.pancakeTimer > 0;
    f.pancakeTimer = Math.max(0, f.pancakeTimer - dt);
    if (wasPancake && f.pancakeTimer === 0) {
      f.scaleX = 0.75;
      f.scaleY = 1.35;
      sound.cucumberBoing();
      this.spawnFloat(f.x, f.z - 88, '🫧 嘭! 猫饼充气复原!', '#38BDF8', 15);
    }
    f.boxTrappedTimer = Math.max(0, f.boxTrappedTimer - dt);

    if (f.comboResetTimer > 0) {
      f.comboResetTimer -= dt;
      if (f.comboResetTimer <= 0) f.comboStep = 0;
    }
    if (f.comboLandedTimer > 0) {
      f.comboLandedTimer -= dt;
      if (f.comboLandedTimer <= 0) f.comboLanded = 0;
    }
    if (f.comboTakenReset > 0) {
      f.comboTakenReset -= dt;
      if (f.state === 'hurt' || f.state === 'stun' || f.state === 'bitten' || f.frozenTimer > 0 || f.grabbedTimer > 0) {
        f.comboTakenDuration += dt;
      }
      if (f.comboTakenReset <= 0) {
        f.comboTakenHits = 0;
        f.comboTakenDamage = 0;
        f.comboTakenDuration = 0;
      }
    }

    // Low passive chakra drip so SKILL HITS (蹭豆) are the real Naruto way to earn beans! (Chaos mode x1.8!)
    const chaosCk = this.config.mode === 'chaos' ? 1.8 : 1.0;
    const chakraRate = (this.arena.id === 'living_room' ? 0.045 : 0.02) * chaosCk;
    f.chakra = Math.min(MAX_CHAKRA, f.chakra + dt * chakraRate);

    // Stamina regeneration (Coder Desk warm zone BUFF / Midnight Alley rain DEBUFF!)
    let staRegen = 12.5 + f.breed.stats.sta * 0.16;
    if (this.arena.id === 'midnight_alley') {
      staRegen *= 0.78;
    }
    const distToFoe = Math.hypot(f.x - foe.x, (f.z - foe.z) * 1.4);

    if (this.arena.id === 'coder_desk' && Math.abs(f.x - STAGE_W / 2) < 130 && f.z < FLOOR_Z_MIN + 90) {
      staRegen += 16;
    }

    // Winter Snow: standing on center ice builds frostbite DEBUFF; standing by side braziers thaws!
    const onWinterIce =
      this.arena.id === 'winter_snow' &&
      Math.abs(f.x - STAGE_W / 2) < 210 &&
      Math.abs(f.z - ((FLOOR_Z_MIN + FLOOR_Z_MAX) / 2 + 12)) < 62 &&
      f.y <= 4;
    if (onWinterIce) {
      f.iceStandTimer += dt;
      if (f.iceStandTimer >= 2.2) {
        f.iceStandTimer = 0;
        f.frostTimer = 2.6;
        sound.freezeDingDong();
        this.spawnFloat(f.x, f.z - 94, '❄ 冰面冻爪! 移速-22%', '#38BDF8', 16, true);
      }
    } else {
      f.iceStandTimer = Math.max(0, f.iceStandTimer - dt * 1.5);
    }
    if (
      this.arena.id === 'winter_snow' &&
      f.z < FLOOR_Z_MIN + 70 &&
      (Math.abs(f.x - 135) < 62 || Math.abs(f.x - (STAGE_W - 135)) < 62)
    ) {
      f.frostTimer = 0;
      staRegen += 10;
    }

    if (f.state === 'bitten') {
      f.statusTag = '🌪 布鲁斯大旋风狂甩中!!';
    } else if (f.frozenTimer > 0) {
      f.statusTag = '❄️ 秘卷·冻雪冰封中!!';
    } else if (f.parryStanceTimer > 0) {
      f.statusTag = '🛡 完美格挡防反架势!';
    } else if (f.grabbedTimer > 0) {
      f.statusTag =
        f.grabKind === 'vine_bind'
          ? '🌿 藤蔓缠绕锁定中!'
          : f.grabKind === 'water_bubble'
            ? '🫧 水牢气泡浮空中 (可替身!)'
            : f.grabKind === 'suplex'
              ? '🦁 霸王过肩摔抓取!'
              : f.grabKind === 'pharaoh_coffin'
                ? '⚱ 法老黄金绷带封印!'
                : '抓取锁定中!';
    } else if (f.pancakeTimer > 0) {
      f.statusTag = `🫓 被大运压成猫饼! (${f.pancakeTimer.toFixed(1)}s)`;
    } else if (f.boxTrappedTimer > 0) {
      f.statusTag = '📦 纸箱套头晕头转向!';
    } else if (f.tauntedTo) {
      f.statusTag = '🔴 瞳孔放大·发癫追红点!';
    } else if (f.catnipDizzyTimer > 0) {
      f.statusTag = '🌿 吸猫薄荷上头😵 晕乎乎!';
    } else if (f.shadowStealthTimer > 0) {
      f.statusTag = '🌑 Cat.render()==null 隐身!';
    } else if (f.state === 'chewing') {
      f.statusTag = '🫧 嚼口香糖回血中...';
    } else if (f.atkBuffTimer > 0) {
      f.statusTag = '🐟 BUFF: 小鱼干狂暴 攻+25%';
    } else if (f.shieldTimer > 0) {
      f.statusTag =
        f.breed.id === 'calico' && f.calicoSoul === 2
          ? '⚪ 三花·白魂 (招财护盾)'
          : '📦 BUFF: 纸箱护盾 减伤30%';
    } else if (f.vulnTimer > 0) {
      f.statusTag = '🥒 DEBUFF: 黄瓜惊魂 易伤+25%';
    } else if (f.frostTimer > 0) {
      f.statusTag = '❄ DEBUFF: 冻爪减速 -22%';
    } else if (f.lagTimer > 0) {
      f.statusTag = '💻 DEBUFF: 404卡顿 -25%';
    } else if (f.wetTimer > 0) {
      f.statusTag = '💧 DEBUFF: 湿身打滑 -20%';
    } else if (f.tabbySubBuffTimer > 0) {
      f.statusTag = '🐾 被动: 田园武魂 攻+25% 蹭豆+';
    } else if (f.breed.id === 'calico') {
      f.statusTag =
        f.calicoSoul === 0
          ? '🟠 三花·橘魂 (攻+12%)'
          : f.calicoSoul === 1
            ? '⚫ 三花·黑魂 (移速+17%)'
            : '⚪ 三花·白魂 (招财护盾)';
    } else if (f.breed.id === 'siamese') {
      const pct = Math.round(f.coalHeat * 100);
      f.statusTag = f.coalHeat >= 0.99 ? '🖤 焦炭满黑化! 下击暴击!' : `🖤 挖煤黑化 ${pct}%`;
    } else if (f.breed.id === 'munchkin' && f.liquidTimer > 0) {
      f.statusTag = '🐥 LegLength.underflow() 底盘漂移!';
    } else if (f.breed.id === 'blackcat' && (f.hp < f.maxHp * 0.7 || f.comboLanded >= 3)) {
      f.statusTag = `🌑 暗影潜行态 (厄运标记 ${foe.curseMarks}/4)`;
    } else if (f.breed.id === 'british' && f.britishShieldUp) {
      f.statusTag = '🎩 贵族圆脸盾 (下击减伤30%)';
    } else if (f.breed.id === 'bengal' && (foe.y > 10 || foe.grabbedTimer > 0)) {
      f.statusTag = '🐆 猎手血统 (浮空/抓取伤+13%)';
    } else if (f.breed.id === 'sphynx' && distToFoe < 195) {
      staRegen *= 1.85;
      f.statusTag = '👑 被动: 法老神佑 CD+20% 回耐+';
    } else if (f.liquidTimer > 0) {
      f.statusTag = 'cat.state="liquid"';
    } else if (f.overclockCrit) {
      f.statusTag = '大脑过载·必暴!';
    } else if (f.inBoxTimer > 0) {
      f.statusTag = 'Box.obsess() 钻箱子';
    } else if (f.gumSplatTimer > 0) {
      f.statusTag = '口香糖糊脸了!!';
    } else if (f.state === 'panting') {
      f.statusTag = '耐力耗尽·瘫成猫饼';
    } else {
      f.statusTag = '';
    }

    if (f.state !== 'attack' && f.state !== 'skill' && f.state !== 'ultimate') {
      f.stamina = Math.min(f.maxStamina, f.stamina + staRegen * dt);
    }

    // Always allow Substitution (替身术) to break out of hurt / stun / bitten!
    if (input.sub) {
      this.trySubstitution(f, foe);
    }

    // Innate quirky cat codes ticking
    this.updateQuirkyCodes(f, foe, dt);

    // Gravity & 2.5D movement integration
    if (f.y > 0 || f.vy > 0) {
      f.vy -= GRAVITY * dt;
      f.y += f.vy * dt;
      if (f.y <= 0) {
        f.y = 0;
        if (f.vy < -320 && (f.state === 'hurt' || f.state === 'knockdown')) {
          // Ground bounce! Munchkin spring-chassis passive bounces up cleanly with +10 stamina!
          if (f.breed.id === 'munchkin' && f.state === 'hurt') {
            f.vy = 230;
            f.vx = f.facing * 240;
            f.stamina = Math.min(f.maxStamina, f.stamina + 10);
            f.invulnTimer = Math.max(f.invulnTimer, 0.24);
            sound.cucumberBoing();
            this.spawnFloat(f.x, f.z - 88, '🐥 弹簧底盘反冲! +10耐', '#F59E0B', 15);
          } else {
            f.vy = Math.abs(f.vy) * 0.32;
            if (f.vy < 140) f.vy = 0;
            this.spawnDust(f.x, f.z, 6);
            sound.hit(false);
          }
        } else {
          f.vy = 0;
        }
      }
    }

    f.x += f.vx * dt;
    f.z += f.vz * dt;
    // Wall clamp & Maine Coon Gravity.push wall-bounce (high velocity only so corner PA stays tight!)
    if (f.x < this.arenaXMin) {
      f.x = this.arenaXMin;
      if (f.vx < -290 && f.state === 'hurt') {
        f.vx = 140;
        f.vy = Math.max(f.vy, 240);
        this.spawnFloat(f.x + 20, f.z - 60, '撞墙弹飞!', '#F59E0B', 20);
        this.addTrauma(0.3);
      }
    } else if (f.x > this.arenaXMax) {
      f.x = this.arenaXMax;
      if (f.vx > 290 && f.state === 'hurt') {
        f.vx = -140;
        f.vy = Math.max(f.vy, 240);
        this.spawnFloat(f.x - 20, f.z - 60, '撞墙弹飞!', '#F59E0B', 20);
        this.addTrauma(0.3);
      }
    }
    f.z = Math.max(this.arenaZMin, Math.min(this.arenaZMax, f.z));

    // Friction (slippery on winter ice OR when wet in living room!)
    const drag = f.y > 0 ? 1.8 : onWinterIce || f.wetTimer > 0 ? 3.5 : 9.5;
    f.vx *= Math.max(0, 1 - drag * dt);
    f.vz *= Math.max(0, 1 - drag * dt);

    // State handling
    if (f.state === 'bitten') {
      // Held tightly by the big dog summon!
      f.vx = 0;
      f.vz = 0;
      const dog = this.summons.find((s) => s.id === f.bittenBySummonId && s.state === 'biting');
      if (!dog) {
        f.bittenBySummonId = null;
        f.state = 'idle';
      }
      return;
    }

    if (f.tauntedTo) {
      // Chasing laser dot uncontrollably!
      const dx = f.tauntedTo.x - f.x;
      const dz = f.tauntedTo.z - f.z;
      const d = Math.hypot(dx, dz) || 1;
      const spd = 280;
      f.vx = (dx / d) * spd;
      f.vz = (dz / d) * spd * 0.65;
      f.facing = dx >= 0 ? 1 : -1;
      f.state = 'run';
      f.stateTimer -= dt;
      if (f.stateTimer <= 0) {
        f.tauntedTo = null;
        f.state = 'idle';
      }
      return;
    }

    if (f.state === 'chewing') {
      // Channeling bubblegum heal! Player can move/cancel early or finish for big POP heal!
      f.vx *= 0.7;
      f.vz *= 0.7;
      f.stateTimer -= dt;
      f.gumProgress = Math.min(1, 1 - f.stateTimer / 2.2);
      f.gumTickTimer -= dt;
      if (f.gumTickTimer <= 0 && f.stateTimer > 0.1) {
        f.gumTickTimer = 0.48;
        const tickHeal = Math.round(f.maxHp * 0.045);
        f.hp = Math.min(f.maxHp, f.hp + tickHeal);
        this.statsOf(f.id).gumHealed += tickHeal;
        sound.gumChew();
        this.spawnFloat(f.x, f.z - 88, `嚼嚼 +${tickHeal}HP`, '#4ADE80', 17);
      }
      // Allow emergency cancel into movement/attack if player holds direction + attack
      if (input.attack || input.skill1 || input.skill2 || input.dash) {
        f.gumProgress = 0;
        f.state = 'idle';
        f.stateTimer = 0;
      } else if (f.stateTimer <= 0) {
        const finalHeal = Math.round(f.maxHp * 0.06);
        f.hp = Math.min(f.maxHp, f.hp + finalHeal);
        this.statsOf(f.id).gumHealed += finalHeal;
        f.gumProgress = 0;
        f.state = 'idle';
        sound.gumPop(false);
        this.spawnRing(f.x + f.facing * 26, f.z - 42, '#F472B6', 75);
        this.spawnFloat(f.x, f.z - 98, `🫧 啪! 口香糖大回血 +${finalHeal}HP!`, '#F472B6', 18, true);
      }
      return;
    }

    if (f.frozenTimer > 0) {
      f.vx = 0;
      f.vz = 0;
      return;
    }

    // Typed Grab Hold Animation -> Distinct Release per GrabKind!
    if (f.grabbedTimer > 0 && f.hp > 0 && f.state !== 'ko') {
      const prog = Math.max(0, Math.min(1, 1 - f.grabbedTimer / Math.max(0.01, f.grabMaxDuration)));
      if (f.grabKind === 'water_bubble') {
        f.y = 48 + Math.sin(this.time * 10) * 8;
      } else if (f.grabKind === 'suplex') {
        f.y = Math.sin(prog * Math.PI) * 95;
      } else if (f.grabKind === 'vine_bind' || f.grabKind === 'pharaoh_coffin') {
        f.y = 0;
      } else {
        f.y = 28 + Math.sin(this.time * 28) * 6;
      }
      f.vx = 0;
      f.vz = 0;
      f.vy = 0;
      f.state = 'stun';
      f.stateTimer = Math.max(f.stateTimer, f.grabbedTimer);
      return;
    }
    if (prevGrab > 0 && f.grabbedTimer === 0 && f.hp > 0 && f.state !== 'ko') {
      const pushDir = f.x >= foe.x ? 1 : -1;
      f.state = 'hurt';
      if (prevGrabKind === 'vine_bind') {
        f.stateTimer = 0.68;
        f.vy = 260;
        f.vx = pushDir * 75;
        this.spawnRing(f.x, f.z, '#22C55E', 140);
        this.spawnFloat(f.x, f.z - 94, '🌿 藤蔓松开!', '#4ADE80', 16, true);
      } else if (prevGrabKind === 'water_bubble') {
        f.stateTimer = 0.72;
        f.vy = 320;
        f.vx = pushDir * 70;
        sound.waterBlast();
        this.spawnRing(f.x, f.z - 20, '#38BDF8', 155);
        this.spawnFloat(f.x, f.z - 96, '🫧 水泡爆裂!', '#7DD3FC', 16, true);
      } else if (prevGrabKind === 'suplex') {
        f.stateTimer = 0.76;
        f.vy = 430;
        f.vx = pushDir * 240;
        sound.rockSmash();
        this.spawnRing(f.x, f.z, '#DC2626', 210);
        this.spawnDust(f.x, f.z, 10);
        this.addTrauma(0.55);
        this.spawnFloat(f.x, f.z - 98, '🦁 霸王过肩重摔!', '#FEF08A', 18, true);
      } else if (prevGrabKind === 'pharaoh_coffin') {
        f.stateTimer = 0.72;
        f.vy = 340;
        f.vx = pushDir * 90;
        sound.rockSmash();
        this.spawnRing(f.x, f.z, '#EAB308', 165);
        this.spawnFloat(f.x, f.z - 96, '⚱ 石棺破封!', '#FACC15', 17, true);
      } else {
        f.stateTimer = 0.7;
        f.vy = 380;
        f.vx = pushDir * 130;
        this.spawnRing(f.x, f.z, '#A855F7', 160);
      }
      return;
    }

    if (f.state === 'hurt' || f.state === 'stun' || f.state === 'knockdown' || f.state === 'panting') {
      f.stateTimer -= dt;
      if (f.stateTimer <= 0 && f.y <= 1) {
        if (f.state === 'knockdown') {
          f.invulnTimer = 0.85; // Naruto-style wakeup protection!
          f.comboTakenHits = 0;
          f.comboTakenDamage = 0;
        }
        f.state = 'idle';
      }
      return;
    }

    if (f.state === 'attack' || f.state === 'skill' || f.state === 'ultimate') {
      // Allow seamless PA chaining in the last 0.05s of any PA swing so 10s loops feel buttery-smooth!
      if (f.state === 'attack' && f.stateTimer <= 0.05 && input.attack) {
        f.state = 'idle';
        f.actionKind = '';
        this.executeAction(f, foe, 'attack');
        return;
      }
      // Allow responsive Naruto-style early-window Slide-PA & Combo Skill cancels during Skill 1/2 startup!
      if (f.state === 'skill' && f.skillStartWindow > 0) {
        if (input.comboSkill || (f.lastSkillCast === 'skill1' && input.skill2 && f.cdSkill2 <= 0) || (f.lastSkillCast === 'skill2' && input.skill1 && f.cdSkill1 <= 0)) {
          this.executeAction(f, foe, 'combo_skill', true);
          return;
        }
        if (input.attack && (f.lastSkillCast === 'skill1' || f.lastSkillCast === 'skill2')) {
          this.executeAction(f, foe, f.lastSkillCast === 'skill1' ? 'skill1_slide' : 'skill2_slide', true);
          return;
        }
      }
      this.updateActiveAttack(f, foe, dt);
      return;
    }

    // Record continuous manual steering vector every frame so Minato-style multi-blinks steer cleanly!
    {
      let smx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      let smz = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      if (f.id === 1 && Math.hypot(this.joyX, this.joyZ) > 0.16) {
        smx = this.joyX;
        smz = this.joyZ;
      } else if (
        f.id === 2 &&
        this.config.mode === 'online' &&
        this.remoteP2Input &&
        Math.hypot(this.remoteP2Input.joyX, this.remoteP2Input.joyZ) > 0.16
      ) {
        smx = this.remoteP2Input.joyX;
        smz = this.remoteP2Input.joyZ;
      }
      const slen = Math.hypot(smx, smz);
      if (slen > 0.12) {
        f.lastMoveX = smx / Math.max(1, slen);
        f.lastMoveZ = smz / Math.max(1, slen);
      } else {
        f.lastMoveX = 0;
        f.lastMoveZ = 0;
      }
    }

    // Free neutral movement & action triggers!
    let mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let mz = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    // Use smooth continuous analog vector from mobile virtual joystick when active!
    if (f.id === 1 && Math.hypot(this.joyX, this.joyZ) > 0.16) {
      mx = this.joyX;
      mz = this.joyZ;
    } else if (
      f.id === 2 &&
      this.config.mode === 'online' &&
      this.remoteP2Input &&
      Math.hypot(this.remoteP2Input.joyX, this.remoteP2Input.joyZ) > 0.16
    ) {
      mx = this.remoteP2Input.joyX;
      mz = this.remoteP2Input.joyZ;
    }
    if (mx !== 0 || mz !== 0) {
      // High on Catnip Cloud? Wobbly reversed movement!
      if (f.catnipDizzyTimer > 0) {
        mx = -mx;
        mz = -mz;
      }
      const len = Math.max(1, Math.hypot(mx, mz));
      mx /= len;
      mz /= len;
      let speed = 205 + f.breed.stats.agi * 1.95;
      if (this.arena.id === 'midnight_alley') speed *= 1.18; // Night hunter BUFF!
      // Cow Passive: 癫狂连击 (up to +15% speed from combo hits!)
      if (f.breed.id === 'cow' && f.comboLanded > 0) {
        speed *= 1 + Math.min(0.15, f.comboLanded * 0.025);
      }
      // Calico Passive 【三色基因轮转】: Black Soul -> +17% movement speed!
      if (f.breed.id === 'calico' && f.calicoSoul === 1) {
        speed *= 1.17;
      }
      // Black Cat Passive 【夜幕厄运】: +10% speed under 70% HP or >=3 combo, +25% in stealth!
      if (f.breed.id === 'blackcat' && (f.hp < f.maxHp * 0.7 || f.comboLanded >= 3)) {
        speed *= 1.1;
      }
      if (f.shadowStealthTimer > 0) speed *= 1.25;
      if (f.superArmorTimer > 0) speed *= 1.18; // Warrior Super Armor Scroll speed surge!
      if (f.liquidTimer > 0) speed *= 1.28;
      if (f.pancakeTimer > 0) speed *= 0.72; // Flat cat pancake drags along ground!
      if (f.catnipDizzyTimer > 0) speed *= 0.62; // Stumbling high on catnip!
      if (f.breed.id !== 'sphynx') {
        if (f.slowTimer > 0) speed *= 0.65;
        if (f.lagTimer > 0) speed *= 0.75;
        if (f.wetTimer > 0) speed *= 0.8;
        if (f.frostTimer > 0) speed *= 0.78;
      } else if (f.wetTimer > 0) {
        // Sphynx hates water -> zoomies speedup instead!
        speed *= 1.22;
      }
      f.vx = mx * speed;
      f.vz = mz * speed * 0.62;
      if (mx !== 0) f.facing = mx > 0 ? 1 : -1;
      f.state = 'run';

      // Ragdoll static charge builds while moving!
      if (f.breed.id === 'ragdoll') {
        f.staticCharge = Math.min(1, f.staticCharge + dt * 0.28);
      }
    } else {
      f.state = 'idle';
    }

    // Z/X Quick Dash (瞬步闪避 — dodge Dayun Truck & chase bubblegum healers!)
    if (input.dash) {
      this.tryDash(f, mx !== 0 ? Math.sign(mx) : f.facing, Math.sign(mz));
    }

    // Action priority: Ult -> ComboSkill -> Scroll -> Summon -> Gum -> Slide Skills -> Skills -> Attack
    if (input.ult) this.executeAction(f, foe, 'ult');
    else if (input.comboSkill) this.executeAction(f, foe, 'combo_skill');
    else if (input.scroll) this.executeAction(f, foe, 'scroll');
    else if (input.summon) this.executeAction(f, foe, 'summon');
    else if (input.gum) this.executeAction(f, foe, 'gum');
    else if (input.skill2Slide) this.executeAction(f, foe, 'skill2_slide');
    else if (input.skill1Slide) this.executeAction(f, foe, 'skill1_slide');
    else if (input.skill2) this.executeAction(f, foe, 'skill2');
    else if (input.skill1) this.executeAction(f, foe, 'skill1');
    else if (input.attack) this.executeAction(f, foe, 'attack');
  }

  private updateQuirkyCodes(f: Fighter, foe: Fighter, dt: number): void {
    // 1. Orange Cat: OrangeBrain.share() // 404
    if (f.breed.id === 'orange' && !f.overclockCrit && f.state === 'idle' || (f.breed.id === 'orange' && !f.overclockCrit && f.state === 'run')) {
      f.orangeTimer -= dt;
      if (f.orangeTimer <= 0) {
        f.orangeTimer = 13 + Math.random() * 4;
        f.state = 'stun';
        f.stateTimer = 0.35;
        f.overclockCrit = true;
        sound.glitch();
        this.spawnFloat(f.x, f.z - 88, 'OrangeBrain 404 -> 下击必暴!', '#F59E0B', 16, true);
      }
    }

    // 2. Ragdoll: StaticFur.discharge()
    if (f.breed.id === 'ragdoll' && f.staticCharge >= 1) {
      const dist = Math.hypot(f.x - foe.x, (f.z - foe.z) * 1.4);
      if (dist < 145 && foe.invulnTimer <= 0) {
        f.staticCharge = 0;
        sound.glitch();
        this.spawnRing(f.x, f.z - 25, '#38BDF8', 135);
        this.spawnFloat(f.x, f.z - 90, 'StaticFur.discharge() 静电啪!', '#38BDF8', 17, true);
        const dir = foe.x >= f.x ? 1 : -1;
        this.applyHit(f, foe, {
          damage: 118,
          knockX: dir * 320,
          launchY: 220,
          stun: 0.6,
          heavy: true,
          tag: '静电麻痹!',
        });
      }
    }

    // 3. Patch: Tail.rebellion()
    if (f.patch.id === 'tail_rebellion' && f.state !== 'ko' && f.state !== 'knockdown') {
      f.tailTimer -= dt;
      if (f.tailTimer <= 0) {
        f.tailTimer = 8.2;
        sound.swipe(1.4);
        this.spawnRing(f.x, f.z - 22, '#EC4899', 88);
        this.spawnFloat(f.x, f.z - 86, 'Err404: 尾巴叛变! (-1)', '#EC4899', 16, true);
        f.hp = Math.max(1, f.hp - 1);
        const dist = Math.hypot(f.x - foe.x, (f.z - foe.z) * 1.35);
        if (dist < 118) {
          const dir = foe.x >= f.x ? 1 : -1;
          this.applyHit(f, foe, {
            damage: 58,
            knockX: dir * 340,
            launchY: 260,
            stun: 0.5,
            heavy: true,
            tag: '尾鞭暴抽!',
          });
        }
      }
    }
  }

  private trySubstitution(f: Fighter, foe: Fighter): void {
    if (f.cdSub > 0 || f.state === 'ko' || f.state === 'victory') return;
    if (f.grabAntiSubTimer > 0) {
      const msg =
        f.grabKind === 'vine_bind'
          ? '🌿 藤蔓缠绕中 · 暂不可替身!'
          : f.grabKind === 'suplex'
            ? '🦁 霸王过肩摔中 · 不可替身!'
            : f.grabKind === 'pharaoh_coffin'
              ? '⚱ 法老封印中 · 暂不可替身!'
              : '🔒 强抓取锁定中 · 不可替身!';
      this.spawnFloat(f.x, f.z - 94, msg, '#C084FC', 16, true);
      return;
    }
    if (f.id === 1) this.consumeBuffered('KeyU', 'ShiftLeft');
    else this.consumeBuffered('Numpad5', 'Digit5');

    // Authentic Naruto Mobile rule: Substitution costs 1 Chakra Bean (扣1个奥义点) & has 15s CD!
    if (f.chakra < SUB_CHAKRA_COST) {
      this.spawnFloat(f.x, f.z - 84, '奥义豆不足! 替身需扣1豆', '#EF4444', 15, true);
      return;
    }

    f.chakra = Math.max(0, f.chakra - SUB_CHAKRA_COST);
    f.cdSub = SUB_COOLDOWN;
    this.statsOf(f.id).subsUsed += 1;
    sound.substitute();

    // Release dog bite or frozen ice if substituting out!
    if (f.bittenBySummonId !== null) {
      const dog = this.summons.find((s) => s.id === f.bittenBySummonId);
      if (dog) {
        dog.state = 'done';
        dog.life = 0;
      }
      f.bittenBySummonId = null;
    }
    f.frozenTimer = 0;
    f.grabbedTimer = 0;
    f.grabKind = 'none';
    f.grabAntiSubTimer = 0;
    f.comboTakenDuration = 0;
    f.tauntedTo = null;

    // Leave comic cardboard/log decoy at old position
    this.particles.push({
      x: f.x,
      y: f.z - f.y,
      vx: 0,
      vy: -20,
      size: 36,
      color: '#C99660',
      life: 0.75,
      maxLife: 0.75,
      kind: 'decoy',
    });
    this.spawnSmoke(f.x, f.z - 25, 10);

    // Teleport behind opponent (respecting active arena size bounds)!
    const behindX = foe.x - foe.facing * 95;
    f.x = Math.max(this.arenaXMin + 20, Math.min(this.arenaXMax - 20, behindX));
    f.z = foe.z;
    f.y = 18;
    f.vy = 0;
    f.vx = 0;
    f.vz = 0;
    f.facing = foe.x >= f.x ? 1 : -1;
    f.state = 'idle';
    f.stateTimer = 0;
    f.invulnTimer = 0.85;
    f.comboTakenHits = 0;
    f.comboTakenDamage = 0;

    this.spawnSmoke(f.x, f.z - 25, 8);
    this.spawnFloat(f.x, f.z - 88, '纸箱替身术!! (-1豆 · 15sCD)', '#14B8A6', 19, true);

    // Tabby passive & innate code: 田园武魂 (+16% ATK & bonus chakra for 3.5s) + Box.obsess() heal!
    if (f.breed.id === 'tabby') {
      const heal = Math.round(f.maxHp * 0.06);
      f.hp = Math.min(f.maxHp, f.hp + heal);
      f.inBoxTimer = 0.55;
      f.tabbySubBuffTimer = 3.5;
      this.spawnFloat(f.x, f.z - 115, `田园武魂! 攻+16% +${heal}HP`, '#10B981', 16, true);
    }

    // Black Cat code: Cat.render() == null on substitution!
    if (f.breed.id === 'blackcat') {
      f.shadowStealthTimer = Math.max(f.shadowStealthTimer, 0.65);
      this.spawnFloat(f.x, f.z - 114, '🌑 Cat.render() == null 关灯隐身!', '#10B981', 16, true);
    }

    // Patch: cat.state = "liquid"
    if (f.patch.id === 'liquid_cat') {
      f.liquidTimer = 2.5;
      sound.glitch();
      this.spawnFloat(f.x, f.z - 116, 'cat.state = "liquid"!', '#06B6D4', 16, true);
    }
  }

  private tryDash(f: Fighter, dirX: number, dirZ: number): void {
    if (f.cdDash > 0 || f.stamina < 12 || (f.state !== 'idle' && f.state !== 'run')) return;
    if (f.id === 1) this.consumeBuffered('ShiftLeft', 'ShiftRight', 'KeyQ');
    else this.consumeBuffered('Numpad0', 'Digit0');

    f.cdDash = 1.8;
    this.spendStamina(f, 14);
    f.invulnTimer = Math.max(f.invulnTimer, 0.22);
    f.dashPerfectWindow = 0.24; // Perfect Dodge bullet-time window!
    if (f.breed.id === 'munchkin' && f.munchkinUnderflowCd <= 0) {
      f.munchkinUnderflowCd = 8.0;
      f.liquidTimer = Math.max(f.liquidTimer, 2.4);
      this.spawnFloat(f.x, f.z - 96, '🐥 LegLength.underflow() 底盘漂移!', '#F59E0B', 16, true);
    }
    f.scaleX = 1.3;
    f.scaleY = 0.78;
    const len = Math.hypot(dirX, dirZ) || 1;
    f.vx = (dirX / len) * 760;
    f.vz = (dirZ / len) * 520;
    if (dirX !== 0) f.facing = dirX > 0 ? 1 : -1;
    sound.dash();
    this.spawnDust(f.x, f.z, 5);
    this.vfxList.push({
      kind: 'afterimage',
      x: f.x,
      y: f.z - f.y,
      facing: f.facing,
      color: f.id === 1 ? '#E84A27' : '#2255D4',
      life: 0.28,
      maxLife: 0.28,
      appearance: f.loadout.appearance,
    });
  }

  private spendStamina(f: Fighter, amount: number): boolean {
    if (f.stamina <= 0) return false;
    f.stamina = Math.max(0, f.stamina - amount);
    if (f.stamina <= 0) {
      // Exhaustion penalty -> brief panting cat-loaf after action or immediately if insufficient
      return true;
    }
    return true;
  }

  private executeScroll(f: Fighter, foe: Fighter): void {
    if (f.cdScroll > 0) return;
    const sc = f.scroll;
    f.cdScroll = sc.cooldown;
    sound.scrollActivate();
    this.addTrauma(0.55);
    this.vfxList.push({
      kind: 'scroll_burst',
      x: f.x,
      y: f.z - 28,
      facing: f.facing,
      color: sc.accent,
      life: 0.56,
      maxLife: 0.56,
    });

    if (sc.id === 'super_armor') {
      // 战神霸体：5.2秒霸体 + 减伤30% + 攻+22% + 移速+18% + 冲天金光柱!
      f.superArmorTimer = Math.max(f.superArmorTimer, 5.2);
      f.atkBuffTimer = Math.max(f.atkBuffTimer, 5.2);
      f.shieldTimer = Math.max(f.shieldTimer, 5.2);
      this.vfxList.push({ kind: 'scroll_pillar', x: f.x, y: f.z + 8, facing: f.facing, color: '#FACC15', life: 0.65, maxLife: 0.65 });
      this.spawnRing(f.x, f.z - 22, '#FACC15', 240);
      this.spawnFloat(f.x, f.z - 128, '🟡 秘卷·战神霸体!! 5.2s霸体+减伤+狂攻!', '#FACC15', 22, true);
    } else if (sc.id === 'dispel') {
      // 380px 全屏级紫金破邪八卦阵：粉碎一切霸体/护盾/隐身/弹道 + 185高伤 + 破防!
      this.vfxList.push({ kind: 'scroll_pillar', x: f.x, y: f.z + 8, facing: f.facing, color: '#A855F7', life: 0.58, maxLife: 0.58 });
      this.spawnRing(f.x, f.z - 22, '#9333EA', 380);
      this.spawnRing(f.x, f.z - 22, '#FACC15', 260);
      sound.rockSmash();
      this.addTrauma(0.75);
      this.projectiles = this.projectiles.filter((p) => p.owner === f.id);
      this.spawnFloat(f.x, f.z - 128, '🟣 秘卷·散!! 380px破邪清弹道!', '#C084FC', 22, true);
      if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.1) < 380) {
        const hadBuff = foe.superArmorTimer > 0 || foe.shieldTimer > 0 || foe.shadowStealthTimer > 0 || foe.parryStanceTimer > 0;
        foe.superArmorTimer = 0;
        foe.shieldTimer = 0;
        foe.atkBuffTimer = 0;
        foe.shadowStealthTimer = 0;
        foe.parryStanceTimer = 0;
        foe.britishShieldUp = false;
        foe.vulnTimer = Math.max(foe.vulnTimer, 3.5);
        foe.slowTimer = Math.max(foe.slowTimer, 2.2);
        this.applyHit(f, foe, {
          damage: hadBuff ? 215 : 185,
          knockX: (foe.x >= f.x ? 1 : -1) * 320,
          launchY: 500,
          stun: 1.05,
          heavy: true,
          isGrab: true,
          tag: hadBuff ? '💥 秘卷·散 彻底粉碎霸体护盾!!' : '🟣 破邪震波重创+破防!',
        });
      }
    } else if (sc.id === 'frost_snow') {
      // 5 根巨型凛冬冰柱连环升起 + 2.2s 冰雕冻僵 + 175高伤!
      sound.freezeDingDong();
      this.addTrauma(0.65);
      for (let k = 0; k < 5; k++) {
        this.vfxList.push({
          kind: 'frost_pillar',
          x: f.x + f.facing * (70 + k * 74),
          y: f.z + 6 + (k % 2 === 0 ? -18 : 18),
          facing: f.facing,
          color: '#38BDF8',
          life: 0.72,
          maxLife: 0.72,
        });
      }
      this.spawnFloat(f.x, f.z - 128, '❄️ 秘卷·极寒冻雪!! 5冰山冻僵 2.2s!', '#38BDF8', 22, true);
      const dx = (foe.x - f.x) * f.facing;
      if (dx > -40 && dx < 410 && Math.abs(foe.z - f.z) < 150) {
        if (foe.superArmorTimer <= 0) {
          foe.frozenTimer = 1.65;
          foe.frostTimer = 3.2;
          foe.vx = 0;
          foe.vz = 0;
        }
        this.applyHit(f, foe, {
          damage: 160,
          knockX: f.facing * 40,
          launchY: 120,
          stun: 1.65,
          heavy: true,
          isFreezeCast: true,
          tag: foe.superArmorTimer > 0 ? '❄️ 冻雪被霸体抵挡冰封!' : '❄️ 冻成冰雕 1.65s!!',
        });
      }
    } else if (sc.id === 'cyclone') {
      // 2.6s 巨型 320px 翡翠吸附龙卷 + 40% 极速狂风步!
      sound.windHowl();
      f.liquidTimer = Math.max(f.liquidTimer, 3.5);
      this.vfxList.push({
        kind: 'cyclone_vortex',
        x: f.x,
        y: f.z - 18,
        facing: f.facing,
        color: '#14B8A6',
        life: 0.85,
        maxLife: 0.85,
      });
      this.projectiles.push({
        id: this.nextId++,
        owner: f.id,
        kind: 'scroll_cyclone',
        x: f.x,
        y: 10,
        z: f.z,
        vx: f.facing * 115,
        vy: 0,
        vz: 0,
        radius: 310,
        damage: 32,
        stun: 0.65,
        knockX: 0,
        launchY: 360,
        life: 2.5,
        tickTimer: 0.05,
        color: '#14B8A6',
        rot: 0,
      });
      this.spawnFloat(f.x, f.z - 128, '🌪 秘卷·巨型吸猫气旋!! 持续吸附+狂风加速!', '#2DD4BF', 22, true);
    } else if (sc.id === 'thunder_strike') {
      // 前方三连推进天雷 (纯手动面向直线轰落，无强制索敌!)
      sound.thunderCrack();
      this.addTrauma(0.62);
      this.spawnFloat(f.x, f.z - 128, '⚡ 秘卷·前方三连推进天雷!!', '#FACC15', 22, true);
      [0.04, 0.2, 0.36].forEach((dly, idx) => {
        const tx = Math.max(this.arenaXMin + 30, Math.min(this.arenaXMax - 30, f.x + f.facing * (125 + idx * 130)));
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'sky_thunder',
          x: tx,
          y: 180,
          z: f.z,
          vx: 0,
          vy: 0,
          vz: 0,
          radius: 145,
          damage: idx === 2 ? 68 : 44,
          stun: idx === 2 ? 1.2 : 0.7,
          knockX: f.facing * 75,
          launchY: idx === 2 ? 340 : 120,
          life: dly + 0.35,
          delay: dly,
          color: '#FACC15',
          rot: 0,
        });
      });
    } else if (sc.id === 'chakra_surge') {
      // 炽红金焰光柱冲天：+280HP + 2.5豆 + 满耐 + 减 2.5s CD!
      f.chakra = Math.min(MAX_CHAKRA, f.chakra + 2.5);
      f.stamina = f.maxStamina;
      f.hp = Math.min(f.maxHp, f.hp + 280);
      f.cdSkill1 = Math.max(0, f.cdSkill1 - 2.5);
      f.cdSkill2 = Math.max(0, f.cdSkill2 - 2.5);
      this.vfxList.push({ kind: 'scroll_pillar', x: f.x, y: f.z + 8, facing: f.facing, color: '#EF4444', life: 0.65, maxLife: 0.65 });
      this.spawnRing(f.x, f.z - 22, '#EF4444', 250);
      this.spawnFloat(f.x, f.z - 128, '🔥 秘卷·查克拉爆发!! +2.5豆 +280血 CD-2.5s!', '#F97316', 22, true);
    } else if (sc.id === 'counter_paw') {
      // 1.15s 超明显太极六边形防反结界!
      f.parryStanceTimer = 1.15;
      f.parrySource = 'scroll';
      f.vx = 0;
      f.vz = 0;
      this.spawnRing(f.x, f.z - 22, '#10B981', 210);
      this.spawnFloat(f.x, f.z - 128, '🛡 秘卷·太极防反结界 (1.15s 必反230伤)!!', '#10B981', 22, true);
    }
  }

  private executeAction(
    f: Fighter,
    foe: Fighter,
    kind:
      | 'attack'
      | 'skill1'
      | 'skill1_slide'
      | 'skill2'
      | 'skill2_slide'
      | 'combo_skill'
      | 'scroll'
      | 'summon'
      | 'sub'
      | 'ult'
      | 'gum',
    allowSkillCancel = false,
  ): void {
    if (kind === 'sub') {
      this.trySubstitution(f, foe);
      return;
    }
    if (kind === 'scroll') {
      if (f.state !== 'idle' && f.state !== 'run') return;
      if (f.id === 1) this.consumeBuffered('KeyE');
      else this.consumeBuffered('Numpad4', 'Digit4');
      this.executeScroll(f, foe);
      return;
    }
    if (!allowSkillCancel && f.state !== 'idle' && f.state !== 'run') return;

    // Consume buffered key cleanly for player input
    if (f.id === 1) {
      if (kind === 'attack') this.consumeBuffered('KeyJ', 'Space', 'TouchAttack');
      if (kind === 'skill1' || kind === 'skill1_slide') this.consumeBuffered('KeyK', 'KeyJ', 'TouchAttack');
      if (kind === 'skill2' || kind === 'skill2_slide') this.consumeBuffered('KeyL', 'KeyJ', 'TouchAttack');
      if (kind === 'combo_skill') this.consumeBuffered('Semicolon', 'KeyN', 'KeyK', 'KeyL');
      if (kind === 'summon') this.consumeBuffered('KeyI');
      if (kind === 'ult') this.consumeBuffered('KeyO');
      if (kind === 'gum') this.consumeBuffered('KeyH');
    } else {
      if (kind === 'attack') this.consumeBuffered('Numpad1', 'Digit1');
      if (kind === 'skill1' || kind === 'skill1_slide') this.consumeBuffered('Numpad2', 'Digit2', 'Numpad1', 'Digit1');
      if (kind === 'skill2' || kind === 'skill2_slide') this.consumeBuffered('Numpad3', 'Digit3', 'Numpad1', 'Digit1');
      if (kind === 'combo_skill') this.consumeBuffered('Numpad9', 'Digit9', 'Numpad2', 'Numpad3');
      if (kind === 'summon') this.consumeBuffered('Numpad6', 'Digit6');
      if (kind === 'ult') this.consumeBuffered('Numpad8', 'Digit8');
      if (kind === 'gum') this.consumeBuffered('Numpad7', 'Digit7');
    }

    if (kind === 'gum') {
      if (f.cdGum > 0) return;
      if (f.hp >= f.maxHp) {
        this.spawnFloat(f.x, f.z - 80, '满血不用嚼口香糖!', '#F472B6', 14);
        return;
      }
      f.cdGum = 13.0;
      f.state = 'chewing';
      f.stateTimer = 2.2;
      f.gumTickTimer = 0.28;
      f.gumProgress = 0.08;
      f.vx = 0;
      f.vz = 0;
      sound.gumChew();
      this.spawnFloat(f.x, f.z - 94, '🫧 掏出口香糖狂嚼回血!', '#F472B6', 17, true);
      return;
    }

    // Respect manual steering direction for Minato-style freedom; only auto-face if neutral!
    if (Math.abs(f.lastMoveX) >= 0.2) {
      f.facing = f.lastMoveX > 0 ? 1 : -1;
    } else if (Math.abs(foe.x - f.x) > 10) {
      f.facing = foe.x >= f.x ? 1 : -1;
    }

    if (kind === 'ult') {
      if (f.chakra < MAX_CHAKRA) {
        this.spawnFloat(f.x, f.z - 85, '奥义豆不足 (需4豆)', '#94A3B8', 15);
        return;
      }
      f.chakra = 0;
      f.recentUltTimer = 2.6; // Enables classic Naruto "奥义蹭豆" when pre-cast delayed skills hit during ult!
      f.state = 'ultimate';
      f.actionKind = 'ultimate';
      f.stateTimer = 0.95;
      f.animPhase = 0;
      f.actionHitDone = false;
      f.actionTickTimer = 0;
      f.invulnTimer = 1.05;
      f.superArmorTimer = 1.05;
      f.castColor = f.breed.ultimate.accent;
      sound.ultimate();
      this.cutIn = {
        active: true,
        timer: 0,
        duration: 0.72,
        owner: f.id,
        name: f.loadout.customName,
        ultTitle: f.breed.ultimate.name,
        appearance: f.loadout.appearance,
        accent: f.breed.ultimate.accent,
      };
      return;
    }

    if (kind === 'summon') {
      const isPractice = this.config.mode === 'practice';
      const used = f.id === 1 ? this.p1SummonsUsed : this.p2SummonsUsed;
      if (!isPractice && used >= 3) {
        this.spawnFloat(f.x, f.z - 102, '⚡ 全队 3 只共用通灵已全部用完!', '#94A3B8', 16, true);
        return;
      }
      if (f.cdSummon > 0) return;
      const activeSum = getSummon(f.summonQueue[f.summonIdx % 3] ?? f.summon.id);
      f.summon = activeSum;
      f.cdSummon = activeSum.cooldown;
      this.spawnSummon(f, foe);
      // Shared 3-Cat Team Summon Pool: consume 1 team charge & advance ① -> ② -> ③!
      if (!isPractice) {
        if (f.id === 1) {
          this.p1SummonsUsed += 1;
          this.p1SummonIdx = Math.min(2, this.p1SummonsUsed);
          f.summonIdx = this.p1SummonIdx;
        } else {
          this.p2SummonsUsed += 1;
          this.p2SummonIdx = Math.min(2, this.p2SummonsUsed);
          f.summonIdx = this.p2SummonIdx;
        }
      } else {
        f.summonIdx = (f.summonIdx + 1) % 3;
        if (f.id === 1) this.p1SummonIdx = f.summonIdx;
        else this.p2SummonIdx = f.summonIdx;
      }
      f.summon = getSummon(f.summonQueue[f.summonIdx]);
      return;
    }

    // Authentic Naruto Rule: Cannot chain skills right after Ultimate finishes!
    if (
      f.ultPostLockTimer > 0 &&
      (kind === 'skill1' || kind === 'skill1_slide' || kind === 'skill2' || kind === 'skill2_slide' || kind === 'combo_skill')
    ) {
      this.spawnFloat(f.x, f.z - 102, '⚠ 奥义后摇保护 · 不可直接接技能!', '#94A3B8', 15);
      return;
    }

    // 🔥 FUSION COMBO SKILL (技能1 + 技能2 组合技!)
    if (kind === 'combo_skill') {
      const canCast =
        allowSkillCancel
          ? (f.lastSkillCast === 'skill1' && f.cdSkill2 <= 0) || (f.lastSkillCast === 'skill2' && f.cdSkill1 <= 0)
          : f.cdSkill1 <= 0 && f.cdSkill2 <= 0;
      if (!canCast || f.stamina < 12) {
        if (!allowSkillCancel) this.spawnFloat(f.x, f.z - 96, '组合技需技1与技2同时就绪!', '#F59E0B', 15);
        return;
      }
      f.cdSkill1 = f.breed.skill1.cooldown * 0.75;
      f.cdSkill2 = f.breed.skill2.cooldown * 0.75;
      this.spendStamina(f, 20);
      f.state = 'skill';
      f.actionKind = 'combo_skill';
      f.stateTimer = 0.72;
      f.animPhase = 0;
      f.actionHitDone = false;
      f.skillChakraGranted = false;
      f.actionTickTimer = 0;
      f.comboStage = 0;
      f.skillStartWindow = 0;
      f.lastSkillCast = '';
      f.invulnTimer = Math.max(f.invulnTimer, 0.42);
      f.superArmorTimer = Math.max(f.superArmorTimer, 0.78);
      f.castColor = '#F59E0B';
      f.scaleX = 1.3;
      f.scaleY = 0.76;
      if (this.shakeEnabled) this.hitZoom = Math.max(this.hitZoom, 0.055);
      if (f.breed.id === 'calico') this.cycleCalicoSoul(f);
      if (f.breed.id === 'siamese') this.addSiameseCoal(f, 0.6);
      if (f.breed.id === 'blackcat') f.shadowStealthTimer = Math.max(f.shadowStealthTimer, 0.7);
      f.vx = f.facing * (f.breed.id === 'ragdoll' || f.breed.id === 'sphynx' ? 220 : 520);
      sound.ultimate();
      this.vfxList.push({
        kind: 'combo_flash',
        x: f.x,
        y: f.z - 34,
        facing: f.facing,
        color: f.breed.skill1.accent,
        life: 0.52,
        maxLife: 0.52,
      });
      this.spawnFloat(f.x, f.z - 126, `🔥 融合技 · ${f.breed.comboSkillName}!!`, '#FEF08A', 21, true);
      if (f.patch.id === 'push_cup') this.spawnCupProjectile(f);
      return;
    }

    if (kind === 'skill1' || kind === 'skill1_slide') {
      const isSlide = kind === 'skill1_slide';
      if (!allowSkillCancel && (f.cdSkill1 > 0 || f.stamina < 8)) return;
      if (!allowSkillCancel) {
        f.cdSkill1 = f.breed.skill1.cooldown;
        this.spendStamina(f, f.breed.skill1.staminaCost);
      }
      f.state = 'skill';
      f.actionKind = isSlide ? 'skill1_slide' : 'skill1';
      f.stateTimer = isSlide ? 0.5 : 0.48;
      f.animPhase = 0;
      f.actionHitDone = false;
      f.skillChakraGranted = false;
      f.actionTickTimer = 0;
      f.comboStage = 0;
      f.skillStartWindow = isSlide ? 0 : 0.24;
      f.lastSkillCast = isSlide ? '' : 'skill1';
      f.castColor = isSlide ? '#22D3EE' : f.breed.skill1.accent;
      f.scaleX = 1.2;
      f.scaleY = 0.84;
      if (f.breed.id === 'orange' && f.hp < f.maxHp * 0.4) {
        f.superArmorTimer = Math.max(f.superArmorTimer, 0.52);
      }
      // Startup movement & stances for 12 Zero-Overlap Unique Skill 1 & Slide-PA!
      const bid = f.breed.id;
      if (bid === 'orange') {
        if (isSlide) { f.vx = -f.facing * 50; }
        else { f.vx = 0; f.stateTimer = 0.58; f.superArmorTimer = Math.max(f.superArmorTimer, 0.45); }
      } else if (bid === 'cow') {
        f.invulnTimer = Math.max(f.invulnTimer, 0.22);
        f.vx = 0;
      } else if (bid === 'mainecoon') {
        f.vx = f.facing * (isSlide ? 60 : 120);
        f.superArmorTimer = Math.max(f.superArmorTimer, 0.42);
      } else if (bid === 'ragdoll') {
        f.vx = -f.facing * 70;
      } else if (bid === 'tabby') {
        if (isSlide) { f.vx = f.facing * 420; f.vy = 200; }
        else { f.vx = f.facing * 120; }
      } else if (bid === 'sphynx') {
        if (isSlide) {
          f.vx = f.facing * 720;
          f.vz = f.lastMoveZ * 220;
          f.invulnTimer = Math.max(f.invulnTimer, 0.28);
          f.liquidTimer = Math.max(f.liquidTimer, 0.42);
        } else { f.vx = -f.facing * 60; }
      } else if (bid === 'calico') {
        this.cycleCalicoSoul(f);
        f.vx = -f.facing * 70;
      } else if (bid === 'siamese') {
        this.addSiameseCoal(f, 0.28);
        f.vx = -f.facing * 70;
      } else if (bid === 'munchkin') {
        if (isSlide) { f.vx = f.facing * 560; f.vy = 210; }
        else { f.vx = -f.facing * 70; sound.duckQuack(); }
      } else if (bid === 'blackcat') {
        f.vx = -f.facing * 180;
        f.shadowStealthTimer = Math.max(f.shadowStealthTimer, isSlide ? 0.55 : 1.05);
        f.invulnTimer = Math.max(f.invulnTimer, 0.3);
        this.spawnSmoke(f.x, f.z - 22, 6);
      } else if (bid === 'british') {
        f.vx = -f.facing * 40;
        f.stateTimer = 0.5;
      } else if (bid === 'bengal') {
        f.vx = isSlide ? -f.facing * 70 : f.facing * 80;
      }
      sound.meow(true);
      this.spawnFloat(
        f.x,
        f.z - 114,
        isSlide ? `⚡ 滑普攻 · ${f.breed.skill1.slideName ?? f.breed.skill1.shortName}!` : `${f.breed.skill1.shortName}!`,
        isSlide ? '#22D3EE' : f.breed.skill1.accent,
        19,
        true,
      );
      if (!allowSkillCancel && f.patch.id === 'push_cup') this.spawnCupProjectile(f);
      return;
    }

    if (kind === 'skill2' || kind === 'skill2_slide') {
      const isSlide = kind === 'skill2_slide';
      if (!allowSkillCancel && (f.cdSkill2 > 0 || f.stamina < 8)) return;
      if (!allowSkillCancel) {
        f.cdSkill2 = f.breed.skill2.cooldown;
        this.spendStamina(f, f.breed.skill2.staminaCost);
      }
      f.state = 'skill';
      f.actionKind = isSlide ? 'skill2_slide' : 'skill2';
      f.stateTimer = isSlide ? 0.52 : 0.54;
      f.animPhase = 0;
      f.actionHitDone = false;
      f.skillChakraGranted = false;
      f.actionTickTimer = 0;
      f.comboStage = 0;
      f.skillStartWindow = isSlide ? 0 : 0.24;
      f.lastSkillCast = isSlide ? '' : 'skill2';
      f.castColor = isSlide ? '#22D3EE' : f.breed.skill2.accent;
      f.scaleX = 1.22;
      f.scaleY = 0.82;
      if (f.breed.id === 'orange' && f.hp < f.maxHp * 0.4) {
        f.superArmorTimer = Math.max(f.superArmorTimer, 0.58);
      }
      const bid = f.breed.id;
      if (bid === 'orange') {
        if (isSlide) { f.vx = f.facing * 520; f.superArmorTimer = 0.55; }
        else { f.vx = f.facing * 640; f.stateTimer = 0.72; f.superArmorTimer = 0.72; } // Blazing rolling fire-wheel!
      } else if (bid === 'cow') {
        if (isSlide) {
          f.vx = f.facing * 680;
          f.vz = f.lastMoveZ * 260;
          f.stateTimer = 0.56;
          f.invulnTimer = Math.max(f.invulnTimer, 0.24);
        } else {
          f.stateTimer = 0.6;
          f.invulnTimer = Math.max(f.invulnTimer, 0.42); // Minato 3-Blink Flying Raijin!
        }
      } else if (bid === 'mainecoon') {
        if (!isSlide) { f.vx = f.facing * 520; f.superArmorTimer = 0.5; }
      } else if (bid === 'ragdoll') {
        if (isSlide) { f.vx = -f.facing * 60; }
        else { f.vx = f.facing * 560; f.stateTimer = 0.68; f.superArmorTimer = 0.45; } // Surfing ON TOP of tsunami wave!
      } else if (bid === 'tabby') {
        if (!isSlide) {
          // The ONLY pure Kung Fu Tai Chi Parry Counter in the roster!
          f.vx = 0;
          f.stateTimer = 0.8;
          f.parryStanceTimer = 0.8;
          f.parrySource = 'skill';
        } else {
          f.vx = f.facing * 480;
        }
      } else if (bid === 'calico') {
        this.cycleCalicoSoul(f);
        f.vx = isSlide ? 0 : -f.facing * 110;
      } else if (bid === 'siamese') {
        this.addSiameseCoal(f, 0.28);
        f.vx = isSlide ? f.facing * 540 : 0;
      } else if (bid === 'munchkin') {
        if (isSlide) { f.vx = f.facing * 440; f.vy = 420; sound.duckQuack(); }
        else {
          const zDir =
            Math.abs(f.lastMoveZ) > 0.15
              ? Math.sign(f.lastMoveZ)
              : f.z > (this.arenaZMin + this.arenaZMax) * 0.5
                ? -1
                : 1;
          f.vx = f.facing * 600;
          f.vz = zDir * 115;
          f.stateTimer = 0.64;
          f.liquidTimer = Math.max(f.liquidTimer, 0.72);
        } // S-curve rainbow drift!
      } else if (bid === 'blackcat') {
        if (isSlide) {
          // Pure manual directional long-range shadow flash (handled in runSkill2Logic via blinkFighter!)
          f.shadowStealthTimer = Math.max(f.shadowStealthTimer, 0.6);
          f.invulnTimer = Math.max(f.invulnTimer, 0.3);
        } else {
          f.vx = -f.facing * 140;
          f.shadowStealthTimer = Math.max(f.shadowStealthTimer, 0.65);
        }
      } else if (bid === 'british') {
        if (isSlide) { f.vx = f.facing * 480; f.superArmorTimer = Math.max(f.superArmorTimer, 0.45); }
        else { f.vx = -f.facing * 40; f.stateTimer = 0.56; }
      } else if (bid === 'bengal') {
        if (isSlide) { f.vx = f.facing * 580; f.stateTimer = 0.54; }
        else {
          // Huge manual directional 380px aerial predator leap (ZERO auto-aim!)
          f.stateTimer = 0.62;
          f.vy = 520;
          f.vx = f.facing * 660;
          f.vz = f.lastMoveZ * 260;
          f.invulnTimer = Math.max(f.invulnTimer, 0.28);
        }
      }
      sound.hiss();
      this.spawnFloat(
        f.x,
        f.z - 114,
        isSlide ? `⚡ 滑普攻 · ${f.breed.skill2.slideName ?? f.breed.skill2.shortName}!` : `${f.breed.skill2.shortName}!`,
        isSlide ? '#22D3EE' : f.breed.skill2.accent,
        19,
        true,
      );
      if (!allowSkillCancel && f.patch.id === 'push_cup') this.spawnCupProjectile(f);
      return;
    }

    // Choreographed 4A/5A/6A bespoke martial-arts PA per cat breed (10s STABLE Naruto juggle loops!)
    if (f.stamina < 1.4) {
      f.state = 'panting';
      f.stateTimer = 1.15;
      this.spawnFloat(f.x, f.z - 95, '耐力耗尽...瘫了!', '#94A3B8', 16);
      return;
    }
    this.spendStamina(f, 1.4);
    const bid = f.breed.id;
    const totalSteps = getBreedPASteps(bid);
    f.comboStep = (f.comboStep % totalSteps) + 1;
    f.comboResetTimer = 1.15;
    f.state = 'attack';
    f.actionKind = `combo${f.comboStep}` as Fighter['actionKind'];
    const isFinalPA = f.comboStep === totalSteps;

    // Step durations tuned per breed so every cat flows crisply and chains past 10s!
    const paDurations: Record<BreedId, number[]> = {
      orange: [0.18, 0.2, 0.22, 0.28],
      cow: [0.13, 0.14, 0.15, 0.17, 0.18, 0.25],
      mainecoon: [0.18, 0.2, 0.22, 0.28],
      ragdoll: [0.16, 0.17, 0.19, 0.21, 0.26],
      tabby: [0.15, 0.17, 0.19, 0.21, 0.26],
      sphynx: [0.15, 0.16, 0.18, 0.2, 0.25],
      calico: [0.15, 0.17, 0.19, 0.2, 0.26],
      siamese: [0.15, 0.16, 0.18, 0.2, 0.26],
      munchkin: [0.14, 0.14, 0.16, 0.17, 0.19, 0.25],
      blackcat: [0.14, 0.16, 0.18, 0.19, 0.25],
      british: [0.18, 0.2, 0.22, 0.28],
      bengal: [0.13, 0.14, 0.16, 0.18, 0.19, 0.25],
    };
    const durs = paDurations[bid] ?? paDurations.tabby;
    const speedFactor = bid === 'sphynx' && Math.hypot(f.x - foe.x, f.z - foe.z) < 200 ? 0.9 : 1.0;
    f.stateTimer = (durs[f.comboStep - 1] ?? 0.18) * speedFactor;
    f.animPhase = 0;
    f.actionHitDone = false;

    // PA Magnetic Auto-Tracking: locks smoothly onto stunned/juggled foe so 10s loops NEVER whiff!
    const foeTrapped =
      foe.state === 'hurt' || foe.state === 'stun' || foe.frozenTimer > 0 || foe.grabbedTimer > 0;
    const absDx = Math.abs(foe.x - f.x);
    const absDz = Math.abs(foe.z - f.z);
    if (foeTrapped && absDx < 240 && absDz < 125) {
      f.facing = foe.x >= f.x ? 1 : -1;
      const zDiff = foe.z - f.z;
      f.z = Math.max(this.arenaZMin, Math.min(this.arenaZMax, f.z + Math.max(-28, Math.min(28, zDiff))));
      if (absDx > 85) {
        f.vx = f.facing * Math.min(360, (absDx - 65) * 4.5);
      } else {
        f.vx = f.facing * 55;
      }
      if (isFinalPA) f.vy = Math.max(f.vy, 110);
    } else {
      // Free neutral PA forward momentum per breed (never hops backward during PA!)
      if (bid === 'orange') {
        f.vx = f.facing * (isFinalPA ? 190 : 120 + f.comboStep * 18);
        if (isFinalPA) { f.vy = Math.max(f.vy, 180); f.superArmorTimer = Math.max(f.superArmorTimer, 0.18); }
      } else if (bid === 'cow') {
        if (f.comboStep === 5 && absDx < 195 && absDz < 90) {
          this.spawnSmoke(f.x, f.z - 18, 3);
          f.x = Math.max(this.arenaXMin + 20, Math.min(this.arenaXMax - 20, foe.x - foe.facing * 64));
          f.facing = foe.x >= f.x ? 1 : -1;
        } else {
          f.vx = f.facing * (120 + f.comboStep * 16);
        }
      } else if (bid === 'blackcat' && f.comboStep === 5 && absDx < 195 && absDz < 95) {
        this.spawnSmoke(f.x, f.z - 18, 3);
        f.x = Math.max(this.arenaXMin + 20, Math.min(this.arenaXMax - 20, foe.x + f.facing * 64));
        f.facing = foe.x >= f.x ? 1 : -1;
        f.shadowStealthTimer = Math.max(f.shadowStealthTimer, 0.22);
      } else if (bid === 'sphynx' && (f.comboStep === 2 || f.comboStep === 3)) {
        f.vx = f.facing * 205;
        f.liquidTimer = Math.max(f.liquidTimer, 0.24);
      } else if (bid === 'munchkin' && f.comboStep === 3) {
        f.vx = f.facing * 185;
        f.liquidTimer = Math.max(f.liquidTimer, 0.26);
      } else if (bid === 'munchkin' && f.comboStep === 4) {
        f.vx = f.facing * 200;
        sound.duckQuack();
      } else {
        f.vx = f.facing * (isFinalPA ? 185 : 105 + f.comboStep * 16);
      }
      if (isFinalPA && (bid === 'orange' || bid === 'calico' || bid === 'siamese' || bid === 'munchkin' || bid === 'bengal')) {
        f.vy = Math.max(f.vy, 165);
      }
    }
    f.scaleX = isFinalPA ? 1.28 : 1.15;
    f.scaleY = isFinalPA ? 0.8 : 0.88;
    sound.swipe(0.86 + (f.comboStep / totalSteps) * 0.58);
  }

  private updateActiveAttack(f: Fighter, foe: Fighter, dt: number): void {
    f.stateTimer -= dt;
    f.animPhase = Math.min(1, f.animPhase + dt * 4.5);

    const dx = (foe.x - f.x) * f.facing;
    const dz = Math.abs(foe.z - f.z);
    const dy = Math.abs(foe.y - f.y);
    const reachBoost = f.breed.id === 'mainecoon' ? 32 : 0;

    if (f.actionKind.startsWith('combo') && f.actionKind !== 'combo_skill' && !f.actionHitDone && f.animPhase > 0.25) {
      f.actionHitDone = true;
      this.runBespokeComboHit(f, foe, dx, dz, dy, reachBoost);
    } else if (f.actionKind === 'skill1' || f.actionKind === 'skill1_slide') {
      this.runSkill1Logic(f, foe, dx, dz, dt, f.actionKind === 'skill1_slide');
    } else if (f.actionKind === 'skill2' || f.actionKind === 'skill2_slide') {
      this.runSkill2Logic(f, foe, dx, dz, dt, f.actionKind === 'skill2_slide');
    } else if (f.actionKind === 'combo_skill') {
      this.runComboSkillLogic(f, foe, dx, dz, dt);
    } else if (f.actionKind === 'ultimate') {
      this.runUltimateLogic(f, foe, dt);
    }

    if (f.stateTimer <= 0) {
      // If Ultimate just finished, enforce authentic Naruto post-ult skill lock!
      if (f.actionKind === 'ultimate') {
        f.ultPostLockTimer = 0.75;
      }
      f.actionKind = '';
      f.castColor = '';
      if (f.stamina <= 0) {
        f.state = 'panting';
        f.stateTimer = 1.25;
        this.spawnFloat(f.x, f.z - 95, '喘气中...瘫成猫饼', '#94A3B8', 15);
      } else {
        f.state = 'idle';
      }
    }
  }

  private rewardFiveAHit(f: Fighter): void {
    // Reward completing a full 5A string during skill downtime: -1.2s CD on both skills + 0.28 bean!
    f.cdSkill1 = Math.max(0, f.cdSkill1 - 1.2);
    f.cdSkill2 = Math.max(0, f.cdSkill2 - 1.2);
    f.chakra = Math.min(MAX_CHAKRA, f.chakra + 0.28);
  }

  private runBespokeComboHit(
    f: Fighter,
    foe: Fighter,
    dx: number,
    dz: number,
    dy: number,
    reachBoost: number,
  ): void {
    const bid = f.breed.id;
    const step = f.comboStep;
    const totalSteps = getBreedPASteps(bid);
    const isFinalPA = step === totalSteps;

    // Ranged PA 4A specials (Ragdoll mini-hairball & Calico mini-coin — tight stun & low pushback so 10s loops stay seamless!)
    if (bid === 'ragdoll' && step === 4) {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.id,
        kind: 'mini_hairball',
        x: f.x + f.facing * 36,
        y: f.y + 30,
        z: f.z,
        vx: f.facing * 640,
        vy: 0,
        vz: 0,
        radius: 30,
        damage: 24,
        stun: 0.78,
        knockX: f.facing * 48,
        launchY: 270,
        life: 0.48,
        color: '#E0F2FE',
        rot: 0,
      });
      sound.uiClick(740);
      return;
    }
    if (bid === 'calico' && step === 4) {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.id,
        kind: 'mini_coin',
        x: f.x + f.facing * 36,
        y: f.y + 30,
        z: f.z,
        vx: f.facing * 660,
        vy: 0,
        vz: 0,
        radius: 28,
        damage: 22,
        stun: 0.78,
        knockX: f.facing * 46,
        launchY: 265,
        life: 0.46,
        color: '#FACC15',
        rot: 0,
      });
      sound.uiClick(880);
      return;
    }

    // Generous 10s-Stable Naruto 2.5D PA hitboxes per cat breed!
    const isSpinAoe =
      (bid === 'cow' && step === 4) ||
      (bid === 'mainecoon' && step === 3) ||
      (bid === 'ragdoll' && step === 3) ||
      (bid === 'tabby' && step === 3) ||
      (bid === 'siamese' && step === 3) ||
      (bid === 'munchkin' && step === 3) ||
      (bid === 'blackcat' && step === 3) ||
      (bid === 'british' && step === 3) ||
      (bid === 'bengal' && step === 3) ||
      (isFinalPA && (bid === 'orange' || bid === 'ragdoll' || bid === 'munchkin'));
    const range =
      (bid === 'sphynx' && step === 4
        ? 215
        : bid === 'bengal' && step === 4
          ? 210
          : isSpinAoe
            ? 192
            : isFinalPA
              ? 185
              : 168) + reachBoost;
    const hitZ = isSpinAoe ? 115 : 102;
    const hitY = 230;
    const minDx = isSpinAoe ? -130 : -65;

    if (!(dx > minDx && dx < range && dz < hitZ && dy < hitY)) return;

    // Consistent air-juggle float so 10s pure PA loops NEVER drop!
    const airJuggleLift = foe.y > 6 ? 320 : 120;
    const ratio = step / totalSteps;
    const paBaseDmg = totalSteps === 4 ? [22, 26, 30, 42] : totalSteps === 6 ? [14, 15, 16, 18, 22, 32] : [18, 20, 22, 24, 34];
    const dmg = paBaseDmg[Math.min(paBaseDmg.length - 1, step - 1)] ?? 20;

    // Per-breed special PA signature hooks (pull-ins, sword cleave, vine lash, bean & stamina bonuses!)
    let knockX = f.facing * (isFinalPA ? 78 : Math.round(34 + ratio * 24));
    let launchY = isFinalPA ? 430 : Math.max(airJuggleLift, step >= totalSteps - 1 ? 295 : 135);
    const stun = isFinalPA ? 0.92 : 0.74 + ratio * 0.14;

    if (bid === 'mainecoon' && step === 3) {
      knockX = -f.facing * 20; // Tail sweep pulls enemy gently inward!
    } else if (bid === 'sphynx' && step === 4) {
      knockX = -f.facing * 15; // Horus eye flash draws target closer!
    } else if (bid === 'bengal' && step === 4) {
      knockX = -f.facing * 40; // Mini thorny vine lash yanks target into 5A/6A!
      this.vfxList.push({ kind: 'vine_pa_lash', x: f.x + f.facing * 36, y: f.z - f.y - 30, facing: f.facing, color: '#22C55E', life: 0.24, maxLife: 0.24 });
    } else if (bid === 'british' && isFinalPA) {
      this.vfxList.push({ kind: 'sword_pa_slash', x: f.x + f.facing * 68, y: f.z - f.y - 38, facing: f.facing, color: '#FACC15', life: 0.28, maxLife: 0.28 });
    }

    const finColor: Record<string, string> = {
      orange: '#EA580C',
      cow: '#38BDF8',
      mainecoon: '#DC2626',
      ragdoll: '#0EA5E9',
      tabby: '#10B981',
      sphynx: '#FACC15',
      calico: '#FACC15',
      siamese: '#38BDF8',
      munchkin: '#FACC15',
      blackcat: '#10B981',
      british: '#FACC15',
      bengal: '#16A34A',
    };
    const swingColor = isFinalPA ? finColor[bid] ?? '#F97316' : step === 2 ? finColor[bid] ?? '#FFFFFF' : '#FFFFFF';
    if (isSpinAoe) {
      this.spawnRing(f.x + f.facing * 24, f.z - f.y - 24, finColor[bid] ?? '#FACC15', 135);
    } else {
      this.spawnSlashArc(f.x + f.facing * 60, f.z - f.y - 38, f.facing, swingColor);
    }

    let tag: string | undefined;
    if (isFinalPA) {
      this.rewardFiveAHit(f);
      if (bid === 'calico') {
        f.chakra = Math.min(MAX_CHAKRA, f.chakra + 0.3);
        tag = '🌸 爆金币踢! (+0.3豆 CD-1.2s)';
      } else if (bid === 'siamese') {
        f.stamina = Math.min(f.maxStamina, f.stamina + 12);
        foe.slowTimer = Math.max(foe.slowTimer, 1.2);
        tag = '❄️ 极寒升龙爪! (+12耐 CD-1.2s)';
      } else if (bid === 'british') {
        tag = '⚔ 皇家骑士剑斩! (CD-1.2s)';
      } else if (bid === 'orange') {
        tag = '🔥 4A烈焰滚砸! (CD-1.2s)';
      } else if (bid === 'cow') {
        tag = '⚡ 6A午夜雷劈! (CD-1.2s)';
      } else if (bid === 'munchkin') {
        tag = '🌈 6A雪球弹簧砸! (CD-1.2s)';
      } else if (bid === 'bengal') {
        tag = '🌿 6A猎王裂空斩! (CD-1.2s)';
      } else if (bid === 'mainecoon') {
        tag = '🪨 4A百兽裂地劈! (CD-1.2s)';
      } else if (bid === 'blackcat') {
        tag = '🌑 5A月下居合断! (CD-1.2s)';
      } else {
        tag = `✨ ${totalSteps}A收尾! (CD-1.2s)`;
      }
      this.spawnRing(foe.x, foe.z - foe.y - 24, finColor[bid] ?? '#F97316', 148);
    }

    this.applyHit(f, foe, {
      damage: dmg,
      knockX,
      launchY,
      stun,
      heavy: isFinalPA,
      isPA: true,
      tag,
    });
  }

  /**
   * True Minato-style (波风水门) Flying Raijin long-range directional blink:
   * Leaves an afterimage at origin, draws a bright flash streak across the blink path,
   * and optionally slashes any enemy positioned along the actual traversed line!
   */
  private blinkFighter(
    f: Fighter,
    dx: number,
    dz: number,
    color: string,
    slashEnemy?: Fighter,
    hitOpts?: Parameters<DuelEngine['applyHit']>[2],
  ): { oldX: number; oldZ: number; newX: number; newZ: number } {
    const oldX = f.x;
    const oldZ = f.z;
    const newX = Math.max(this.arenaXMin + 18, Math.min(this.arenaXMax - 18, oldX + dx));
    const newZ = Math.max(this.arenaZMin + 8, Math.min(this.arenaZMax - 8, oldZ + dz));
    const segLen = Math.hypot(newX - oldX, newZ - oldZ);

    this.vfxList.push({
      kind: 'afterimage',
      x: oldX,
      y: oldZ - f.y,
      facing: f.facing,
      color,
      life: 0.34,
      maxLife: 0.34,
      appearance: f.loadout.appearance,
    });
    this.vfxList.push({
      kind: 'raijin_flash',
      x: (oldX + newX) * 0.5,
      y: (oldZ + newZ) * 0.5 - 30,
      facing: dx >= 0 ? 1 : -1,
      color,
      life: 0.3,
      maxLife: 0.3,
      angle: Math.atan2(newZ - oldZ, newX - oldX),
      len: Math.max(80, segLen),
    });
    this.spawnRing(newX, newZ - 16, color, 115);

    f.x = newX;
    f.z = newZ;
    f.invulnTimer = Math.max(f.invulnTimer, 0.16);

    if (slashEnemy && hitOpts && slashEnemy.invulnTimer <= 0) {
      const vx = newX - oldX;
      const vz = newZ - oldZ;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 1 ? Math.max(-0.15, Math.min(1.15, ((slashEnemy.x - oldX) * vx + (slashEnemy.z - oldZ) * vz) / lenSq)) : 0;
      const cx = oldX + t * vx;
      const cz = oldZ + t * vz;
      const distToSeg = Math.hypot(slashEnemy.x - cx, (slashEnemy.z - cz) * 1.15);
      if (distToSeg < 118) {
        this.spawnSlashArc(slashEnemy.x, slashEnemy.z - 34, f.facing, color);
        this.applyHit(f, slashEnemy, hitOpts);
      }
    }
    return { oldX, oldZ, newX, newZ };
  }

  private runSkill1Logic(f: Fighter, foe: Fighter, dx: number, dz: number, dt: number, isSlide: boolean): void {
    const id = f.breed.id;
    if (id === 'orange') {
      if (isSlide) {
        // 滑普攻：🌋 火山岩浆三连柱 (身前连续喷发 3 道冲天岩浆柱!)
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.14;
          const idx = Math.min(2, Math.floor(f.animPhase * 3));
          const px = f.x + f.facing * (96 + idx * 96);
          if (idx === 0) sound.gong();
          sound.fireWhoosh();
          this.vfxList.push({ kind: 'magma_pillar', x: px, y: f.z + 6, facing: f.facing, color: '#DC2626', life: 0.48, maxLife: 0.48 });
          this.addTrauma(0.38);
          if (!f.actionHitDone && Math.abs(foe.x - px) < 118 && dz < 118) {
            f.actionHitDone = true;
            this.applyHit(f, foe, {
              damage: 180,
              knockX: -f.facing * 150,
              launchY: 495,
              stun: 0.88,
              heavy: true,
              isSkill: true,
              tag: '🌋 火山岩浆柱冲天喷发!!',
            });
          }
        }
      } else {
        // 技1：🔥 熔岩吐火炮 (350px 霸体持续扇形烈焰喷火龙火柱!)
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.13;
          sound.fireWhoosh();
          this.vfxList.push({
            kind: 'flame_breath',
            x: f.x + f.facing * 52,
            y: f.z - 36,
            facing: f.facing,
            color: '#EA580C',
            life: 0.22,
            maxLife: 0.22,
          });
          if (dx > -20 && dx < 355 && dz < 118) {
            const last = f.stateTimer < 0.16;
            this.applyHit(f, foe, {
              damage: last ? 62 : 42,
              knockX: f.facing * (last ? 210 : 72),
              launchY: last ? 440 : 160,
              stun: last ? 0.72 : 0.48,
              heavy: last,
              isSkill: true,
              tag: last ? '🔥 熔岩烈焰吐息灼烧!!' : undefined,
            });
          }
        }
      }
    } else if (id === 'cow') {
      if (isSlide) {
        // 滑普攻：⚡ 飞雷神·折返闪回 (掷出直线电球同时向后瞬闪240px原地落雷!)
        if (!f.actionHitDone && f.animPhase > 0.2) {
          f.actionHitDone = true;
          sound.thunderCrack();
          const grp = this.nextId++;
          const oldX = f.x;
          const oldZ = f.z;
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'ball_lightning',
            x: f.x + f.facing * 42,
            y: 36,
            z: f.z,
            vx: f.facing * 720,
            vy: 0,
            vz: 0,
            radius: 44,
            damage: 112,
            stun: 0.76,
            knockX: f.facing * 150,
            launchY: 320,
            life: 1.5,
            grantsBean: true,
            castGroupId: grp,
            color: '#38BDF8',
            rot: 0,
          });
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'sky_thunder',
            x: oldX,
            y: 180,
            z: oldZ,
            vx: 0,
            vy: 0,
            vz: 0,
            radius: 135,
            damage: 88,
            stun: 0.82,
            knockX: f.facing * 110,
            launchY: 380,
            life: 0.52,
            delay: 0.16,
            grantsBean: true,
            castGroupId: grp,
            color: '#FACC15',
            rot: 0,
          });
          this.blinkFighter(f, -f.facing * 240, f.lastMoveZ * 85, '#FACC15');
          this.spawnFloat(f.x, f.z - 125, '⚡ 飞雷神·折返闪回!', '#FACC15', 18, true);
        }
      } else if (!f.actionHitDone && f.animPhase > 0.18) {
        // 技1：⚡ 飞雷神·雷光苦无 (水门式360px纯手动方向超长距瞬闪斩 + 直线雷光苦无!)
        f.actionHitDone = true;
        sound.thunderCrack();
        const grp = this.nextId++;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'wind_claw',
          x: f.x + f.facing * 42,
          y: 34,
          z: f.z,
          vx: f.facing * 920,
          vy: 0,
          vz: 0,
          radius: 46,
          damage: 72,
          stun: 0.65,
          knockX: f.facing * 140,
          launchY: 260,
          life: 0.9,
          grantsBean: true,
          castGroupId: grp,
          color: '#FACC15',
          rot: 0,
        });
        const blk = this.blinkFighter(f, f.facing * 360, f.lastMoveZ * 110, '#FACC15', foe, {
          damage: 172,
          knockX: f.facing * 165,
          launchY: 420,
          stun: 0.82,
          heavy: true,
          isSkill: true,
          castGroupId: grp,
          tag: '⚡ 飞雷神·雷光苦无瞬闪!',
        });
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'sky_thunder',
          x: blk.newX,
          y: 180,
          z: blk.newZ,
          vx: 0,
          vy: 0,
          vz: 0,
          radius: 145,
          damage: 68,
          stun: 0.72,
          knockX: f.facing * 110,
          launchY: 340,
          life: 0.48,
          delay: 0.14,
          grantsBean: true,
          castGroupId: grp,
          color: '#FACC15',
          rot: 0,
        });
      }
    } else if (id === 'mainecoon') {
      if (isSlide) {
        // 滑普攻：🪨 巨岩崩山抛物投掷!
        if (!f.actionHitDone && f.animPhase > 0.28) {
          f.actionHitDone = true;
          sound.rockSmash();
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'boulder_proj',
            x: f.x + f.facing * 58,
            y: 44,
            z: f.z,
            vx: f.facing * 640,
            vy: 140,
            vz: 0,
            radius: 56,
            damage: 185,
            stun: 0.9,
            knockX: f.facing * 260,
            launchY: 470,
            life: 1.35,
            grantsBean: true,
            castGroupId: this.nextId++,
            color: '#78716C',
            rot: 0,
          });
        }
      } else {
        // 技1：🪨 崩山地裂石刺波 (依次顶出 4 座尖锐巨岩!)
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.11;
          const idx = Math.min(3, Math.floor(f.animPhase * 4));
          const sx = f.x + f.facing * (95 + idx * 78);
          sound.rockSmash();
          this.vfxList.push({ kind: 'rock_spike', x: sx, y: f.z + 6, facing: f.facing, color: '#78716C', life: 0.44, maxLife: 0.44 });
          this.addTrauma(0.35);
          if (!f.actionHitDone && Math.abs(foe.x - sx) < 115 && dz < 115) {
            f.actionHitDone = true;
            this.applyHit(f, foe, {
              damage: 188,
              knockX: f.facing * 185,
              launchY: 515,
              stun: 0.86,
              heavy: true,
              isSkill: true,
              tag: '🪨 崩山巨岩地裂穿刺!!',
            });
          }
        }
      }
    } else if (id === 'ragdoll') {
      if (isSlide) {
        // 滑普攻：🌊 凌波水闪炮 (260px 灵动水闪位移 + 直线高压水柱!)
        if (!f.actionHitDone && f.animPhase > 0.2) {
          f.actionHitDone = true;
          sound.waterBlast();
          this.blinkFighter(f, f.facing * 260, f.lastMoveZ * 85, '#38BDF8');
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'water_beam',
            x: f.x + f.facing * 42,
            y: 36,
            z: f.z,
            vx: f.facing * 920,
            vy: 0,
            vz: 0,
            radius: 56,
            damage: 205,
            stun: 0.85,
            knockX: f.facing * 255,
            launchY: 380,
            life: 1.05,
            grantsBean: true,
            castGroupId: this.nextId++,
            color: '#0284C7',
            rot: 0,
          });
          this.spawnFloat(f.x, f.z - 125, '🌊 凌波水闪炮!', '#38BDF8', 18, true);
        }
      } else if (!f.actionHitDone && f.animPhase > 0.22) {
        // 技1：🫧 碧波水牢泡泡 (纯手动直线吹出，非追踪，柔和浮空0.78s可替身!)
        f.actionHitDone = true;
        sound.waterBlast();
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'bubble_homing',
          x: f.x + f.facing * 58,
          y: 36,
          z: f.z,
          vx: f.facing * 660,
          vy: 0,
          vz: f.lastMoveZ * 140,
          radius: 68,
          damage: 190,
          stun: 0.78,
          knockX: f.facing * 95,
          launchY: 320,
          life: 1.45,
          isGrab: true,
          grabKind: 'water_bubble',
          grantsBean: true,
          castGroupId: this.nextId++,
          color: '#38BDF8',
          rot: 0,
        });
        this.spawnFloat(f.x + f.facing * 80, f.z - 125, '🫧 碧波水牢泡泡出击!', '#38BDF8', 18, true);
      }
    } else if (id === 'tabby') {
      if (isSlide) {
        // 滑普攻：🌪 真空风刃三连踢!
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0 && f.stateTimer > 0.1) {
          f.actionTickTimer = 0.13;
          sound.windHowl();
          const grp = Math.floor(this.time * 2) * 10 + f.id;
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'wind_claw',
            x: f.x + f.facing * 52,
            y: 34,
            z: f.z,
            vx: f.facing * 790,
            vy: 0,
            vz: 0,
            radius: 52,
            damage: 66,
            stun: 0.56,
            knockX: f.facing * 155,
            launchY: 260,
            life: 1.05,
            grantsBean: true,
            castGroupId: grp,
            color: '#10B981',
            rot: 0,
          });
        }
      } else if (!f.actionHitDone && f.animPhase > 0.24) {
        // 技1：🌪 青翠飓风龙卷风 (唯一慢速推进吸附龙卷!)
        f.actionHitDone = true;
        sound.windHowl();
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'tornado_proj',
          x: f.x + f.facing * 75,
          y: 10,
          z: f.z,
          vx: f.facing * 350,
          vy: 0,
          vz: 0,
          radius: 135,
          damage: 62,
          stun: 0.7,
          knockX: f.facing * 110,
          launchY: 420,
          life: 1.55,
          tickTimer: 0.05,
          grantsBean: true,
          castGroupId: this.nextId++,
          color: '#10B981',
          rot: 0,
        });
      }
    } else if (id === 'sphynx') {
      if (isSlide) {
        // 滑普攻：流沙潜行破土黄金沙柱!
        if (!f.actionHitDone && (f.animPhase > 0.36 || (Math.abs(foe.x - f.x) < 155 && dz < 98))) {
          f.actionHitDone = true;
          sound.rockSmash();
          const gx = f.x + f.facing * 55;
          this.spawnRing(gx, f.z - 14, '#F59E0B', 215);
          this.vfxList.push({ kind: 'sand_pillar', x: gx, y: f.z + 4, facing: f.facing, color: '#F59E0B', life: 0.48, maxLife: 0.48 });
          this.addTrauma(0.62);
          if (Math.hypot(foe.x - gx, (foe.z - f.z) * 1.15) < 210) {
            this.applyHit(f, foe, {
              damage: 178,
              knockX: f.facing * 175,
              launchY: 485,
              stun: 0.82,
              heavy: true,
              isSkill: true,
              tag: '🏜 黄金沙柱冲天!!',
            });
          }
        }
      } else if (!f.actionHitDone && f.animPhase > 0.26) {
        // 技1：☀️ 荷鲁斯黄金审判射线 (唯一石化激光!)
        f.actionHitDone = true;
        sound.swordRing();
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'pharaoh_beam',
          x: f.x + f.facing * 52,
          y: 36,
          z: f.z,
          vx: f.facing * 980,
          vy: 0,
          vz: 0,
          radius: 58,
          damage: 176,
          stun: 1.12,
          knockX: f.facing * 75,
          launchY: 0,
          life: 0.96,
          grantsBean: true,
          castGroupId: this.nextId++,
          color: '#FACC15',
          rot: 0,
        });
      }
    } else if (id === 'calico') {
      if (isSlide) {
        // 滑普攻：🪙 五连扇形招财金币阵!
        if (!f.actionHitDone && f.animPhase > 0.24) {
          f.actionHitDone = true;
          sound.uiClick(880);
          const grp = this.nextId++;
          [-160, -80, 0, 80, 160].forEach((vz) => {
            this.projectiles.push({
              id: this.nextId++,
              owner: f.id,
              kind: 'lucky_coin',
              x: f.x + f.facing * 48,
              y: 34,
              z: f.z,
              vx: f.facing * 680,
              vy: 0,
              vz,
              radius: 40,
              damage: 66,
              stun: 0.56,
              knockX: f.facing * 145,
              launchY: 220,
              life: 1.38,
              grantsBean: true,
              castGroupId: grp,
              color: '#FACC15',
              rot: 0,
            });
          });
        }
      } else if (!f.actionHitDone && f.animPhase > 0.22) {
        // 技1：🪭 樱花回旋招财扇 (唯一往返折返拉回飞扇!)
        f.actionHitDone = true;
        sound.windHowl();
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'boomerang_fan',
          x: f.x + f.facing * 56,
          y: 36,
          z: f.z,
          vx: f.facing * 720,
          vy: 0,
          vz: 0,
          radius: 54,
          damage: 96,
          stun: 0.72,
          knockX: f.facing * 110,
          launchY: 360,
          life: 1.65,
          returning: false,
          tickTimer: 0,
          grantsBean: true,
          castGroupId: this.nextId++,
          color: '#EC4899',
          rot: 0,
        });
        this.spawnFloat(f.x + f.facing * 70, f.z - 125, '🪭 樱花回旋扇·往返拉回!!', '#EC4899', 18, true);
      }
    } else if (id === 'siamese') {
      if (isSlide) {
        // 滑普攻：🔊 双蓝焰抛物煤球!
        if (!f.actionHitDone && f.animPhase > 0.24) {
          f.actionHitDone = true;
          const grp = this.nextId++;
          [
            { spd: 280, vy: 285 },
            { spd: 510, vy: 300 },
          ].forEach(({ spd, vy }) => {
            this.projectiles.push({
              id: this.nextId++,
              owner: f.id,
              kind: 'coal_bomb',
              x: f.x + f.facing * 44,
              y: 48,
              z: f.z,
              vx: f.facing * spd,
              vy,
              vz: 0,
              radius: 48,
              damage: 110,
              stun: 0.74,
              knockX: f.facing * 175,
              launchY: 410,
              life: 1.5,
              grantsBean: true,
              castGroupId: grp,
              color: '#0EA5E9',
              rot: 0,
            });
          });
          sound.fireWhoosh();
        }
      } else if (!f.actionHitDone && f.animPhase > 0.22) {
        // 技1：❄️ 扇形五连极寒冰锥一次齐射!
        f.actionHitDone = true;
        sound.freezeDingDong();
        const grp = this.nextId++;
        [-190, -95, 0, 95, 190].forEach((vz) => {
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'ice_shard',
            x: f.x + f.facing * 52,
            y: 34,
            z: f.z,
            vx: f.facing * 810,
            vy: 0,
            vz,
            radius: 40,
            damage: 58,
            stun: 0.62,
            knockX: f.facing * 150,
            launchY: 220,
            life: 0.95,
            grantsBean: true,
            castGroupId: grp,
            color: '#38BDF8',
            rot: 0,
          });
        });
      }
    } else if (id === 'munchkin') {
      if (isSlide) {
        // 滑普攻：🦆 弹簧巨鸭头槌 (非抓取！撞击后弹簧后空翻拉开身位)
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 188 && dz < 105) {
          f.actionHitDone = true;
          sound.duckQuack();
          f.vy = 240;
          f.vx = -f.facing * 260;
          this.spawnRing(foe.x, foe.z - 22, '#FACC15', 180);
          this.applyHit(f, foe, {
            damage: 164,
            knockX: f.facing * 210,
            launchY: 430,
            stun: 0.78,
            heavy: true,
            isSkill: true,
            tag: '🦆 弹簧巨鸭头槌·回弹脱身!',
          });
        }
      } else if (!f.actionHitDone && f.animPhase > 0.22) {
        // 技1：🦆 弹簧巨鸭迫击炮 (连弹 3 次越弹越大!)
        f.actionHitDone = true;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'duck_bomb',
          x: f.x + f.facing * 44,
          y: 52,
          z: f.z,
          vx: f.facing * 350,
          vy: 265,
          vz: 0,
          radius: 48,
          damage: 98,
          stun: 0.72,
          knockX: f.facing * 175,
          launchY: 380,
          life: 2.1,
          bouncesLeft: 3,
          grantsBean: true,
          castGroupId: this.nextId++,
          color: '#FACC15',
          rot: 0,
        });
      }
    } else if (id === 'blackcat') {
      if (isSlide) {
        // 滑普攻：🔮 幽冥三路鬼火扇 (固定扇形非追踪 + 向后隐身瞬闪180px!)
        if (!f.actionHitDone && f.animPhase > 0.2) {
          f.actionHitDone = true;
          sound.glitch();
          const grp = this.nextId++;
          [-135, 0, 135].forEach((vz) => {
            this.projectiles.push({
              id: this.nextId++,
              owner: f.id,
              kind: 'ghost_fire',
              x: f.x + f.facing * 42,
              y: 38,
              z: f.z,
              vx: f.facing * 600,
              vy: 0,
              vz,
              radius: 42,
              damage: 78,
              stun: 0.65,
              knockX: f.facing * 135,
              launchY: 260,
              life: 1.35,
              grantsBean: true,
              castGroupId: grp,
              color: '#10B981',
              rot: 0,
            });
          });
          this.blinkFighter(f, -f.facing * 180, f.lastMoveZ * 80, '#10B981');
        }
      } else if (!f.actionHitDone && f.animPhase > 0.18) {
        // 技1：👻 暗影飞雷神·瞬身斩 (原地留直线冲锋自爆分身，本体360px手动方向瞬闪!)
        f.actionHitDone = true;
        sound.substitute();
        const oldX = f.x;
        const oldZ = f.z;
        const grp = this.nextId++;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'shadow_clone',
          x: oldX + f.facing * 24,
          y: 0,
          z: oldZ,
          vx: f.facing * 560,
          vy: 0,
          vz: 0,
          radius: 58,
          damage: 132,
          stun: 0.85,
          knockX: f.facing * 175,
          launchY: 420,
          life: 1.1,
          grantsBean: true,
          castGroupId: grp,
          color: '#10B981',
          rot: 0,
        });
        this.blinkFighter(f, f.facing * 360, f.lastMoveZ * 115, '#10B981', foe, {
          damage: 112,
          knockX: f.facing * 120,
          launchY: 360,
          stun: 0.78,
          heavy: true,
          isSkill: true,
          castGroupId: grp,
          tag: '👻 暗影飞雷神·瞬身斩!',
        });
        this.spawnFloat(f.x, f.z - 125, '👻 暗影飞雷神·分身冲锋!', '#10B981', 18, true);
      }
    } else if (id === 'british') {
      if (isSlide) {
        // 滑普攻：⚔ 四剑齐发穿云斩!
        if (!f.actionHitDone && f.animPhase > 0.22) {
          f.actionHitDone = true;
          sound.swordRing();
          const grp = this.nextId++;
          [-66, -22, 22, 66].forEach((oz, idx) => {
            this.projectiles.push({
              id: this.nextId++,
              owner: f.id,
              kind: 'orbit_sword',
              x: f.x + f.facing * 52,
              y: 36,
              z: f.z + oz,
              vx: f.facing * (860 + idx * 35),
              vy: 0,
              vz: 0,
              radius: 40,
              damage: 64,
              stun: 0.65,
              knockX: f.facing * 165,
              launchY: 280,
              life: 1.15,
              orbitTimer: 0, // immediate launch!
              grantsBean: true,
              castGroupId: grp,
              color: '#FACC15',
              rot: f.facing > 0 ? 0 : Math.PI,
            });
          });
        }
      } else if (!f.actionHitDone && f.animPhase > 0.22) {
        // 技1：⚔ 皇家御剑环绕剑阵 (全游唯一4把护体旋转飞剑自动锁敌飞刺!)
        f.actionHitDone = true;
        sound.swordRing();
        const grp = this.nextId++;
        for (let k = 0; k < 4; k++) {
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'orbit_sword',
            x: f.x,
            y: 38,
            z: f.z,
            vx: 0,
            vy: 0,
            vz: 0,
            radius: 42,
            damage: 84,
            stun: 0.72,
            knockX: f.facing * 150,
            launchY: 340,
            life: 3.1,
            orbitAngle: (k * Math.PI) / 2,
            orbitTimer: 0.22 + k * 0.28, // launches staggered one by one!
            grantsBean: true,
            castGroupId: grp,
            color: '#FACC15',
            rot: 0,
          });
        }
        this.spawnFloat(f.x, f.z - 128, '⚔ 皇家御剑四剑护体自动寻敌!!', '#FACC15', 18, true);
      }
    } else if (id === 'bengal') {
      if (isSlide) {
        // 滑普攻：☠️ 剧毒荆棘沼泽 (持久 4s 毒刺陷阱区!)
        if (!f.actionHitDone && f.animPhase > 0.22) {
          f.actionHitDone = true;
          sound.catnipFizz();
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'venom_swamp',
            x: Math.max(this.arenaXMin + 40, Math.min(this.arenaXMax - 40, f.x + f.facing * 180)),
            y: 0,
            z: f.z,
            vx: 0,
            vy: 0,
            vz: 0,
            radius: 155,
            damage: 42,
            stun: 0.55,
            knockX: 0,
            launchY: 180,
            life: 4.0,
            tickTimer: 0.05,
            grantsBean: true,
            castGroupId: this.nextId++,
            color: '#16A34A',
            rot: 0,
          });
          this.spawnFloat(f.x + f.facing * 160, f.z - 120, '☠️ 剧毒荆棘沼泽铺场 4s!!', '#22C55E', 18, true);
        }
      } else if (!f.actionHitDone && f.animPhase > 0.22) {
        // 技1：🌿 360px 荆棘藤蔓钩锁 (专属藤蔓缠绕抓取 0.68s 落地减速!)
        f.actionHitDone = true;
        sound.windHowl();
        this.vfxList.push({
          kind: 'vine_hook',
          x: f.x + f.facing * 44,
          y: f.z - 32,
          facing: f.facing,
          color: '#16A34A',
          life: 0.48,
          maxLife: 0.48,
        });
        if (dx > -20 && dx < 375 && dz < 118) {
          foe.x = Math.max(this.arenaXMin + 24, Math.min(this.arenaXMax - 24, f.x + f.facing * 72));
          foe.z = f.z;
          this.applyHit(f, foe, {
            damage: 145,
            knockX: 0,
            launchY: 0,
            stun: 0.68,
            heavy: true,
            isSkill: true,
            isGrab: true,
            grabKind: 'vine_bind',
            tag: '🌿 荆棘藤蔓钩锁·缠绕拉回!',
          });
        }
      }
    }
  }

  private runSkill2Logic(f: Fighter, foe: Fighter, dx: number, dz: number, dt: number, isSlide: boolean): void {
    const id = f.breed.id;
    if (id === 'orange') {
      if (isSlide) {
        // 滑普攻：🔥 泰山烈焰压顶 (非抓取！霸体飞扑烈焰重砸!)
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 182 && dz < 108) {
          f.actionHitDone = true;
          sound.fireWhoosh();
          this.spawnRing(foe.x, foe.z - 12, '#EA580C', 210);
          this.vfxList.push({ kind: 'magma_pillar', x: foe.x, y: foe.z + 6, facing: f.facing, color: '#EA580C', life: 0.4, maxLife: 0.4 });
          this.applyHit(f, foe, {
            damage: 168,
            knockX: f.facing * 205,
            launchY: 455,
            stun: 0.78,
            heavy: true,
            isSkill: true,
            tag: '🔥 泰山烈焰压顶!!',
          });
        }
      } else {
        // 技2：☄️ 烈焰风火滚球 (全游唯一撞墙反弹回滚的霸体燃烧橘球!)
        if (f.x <= this.arenaXMin + 12 && f.vx < 0) {
          f.vx = 680;
          f.facing = 1;
          sound.rockSmash();
          this.addTrauma(0.35);
          f.actionHitDone = false; // can hit again on bounce-back!
        } else if (f.x >= this.arenaXMax - 12 && f.vx > 0) {
          f.vx = -680;
          f.facing = -1;
          sound.rockSmash();
          this.addTrauma(0.35);
          f.actionHitDone = false;
        }
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.1;
          sound.fireWhoosh();
          this.vfxList.push({ kind: 'fire_wheel', x: f.x, y: f.z - 28, facing: f.facing, color: '#F97316', life: 0.22, maxLife: 0.22 });
          if (Math.abs(foe.x - f.x) < 125 && dz < 105) {
            this.applyHit(f, foe, {
              damage: 58,
              knockX: f.facing * 240,
              launchY: 360,
              stun: 0.68,
              heavy: true,
              isSkill: true,
              tag: '☄️ 大橘烈焰风火轮碾压!!',
            });
          }
        }
      }
    } else if (id === 'cow') {
      if (isSlide) {
        // 滑普攻：⚡ 暴走雷电陀螺 (非抓取！3段穿梭电弧连斩!)
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0 && Math.abs(foe.x - f.x) < 195 && dz < 104) {
          f.actionTickTimer = 0.14;
          const isLast = f.stateTimer < 0.18;
          sound.thunderCrack();
          this.spawnRing(foe.x, foe.z - 24, '#38BDF8', isLast ? 190 : 120);
          this.applyHit(f, foe, {
            damage: isLast ? 64 : 52,
            knockX: f.facing * (isLast ? 225 : 95),
            launchY: isLast ? 450 : 180,
            stun: isLast ? 0.8 : 0.52,
            heavy: isLast,
            isSkill: true,
            tag: isLast ? '⚡ 暴走雷电陀螺连斩!' : undefined,
          });
        }
      } else {
        // 技2：⚡ 飞雷神·螺旋三段闪 (波风水门式 3 段超长距灵活折线瞬闪，总位移超 500px，无索敌!)
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0 && f.stateTimer > 0.06) {
          f.actionTickTimer = 0.17;
          const stepIdx = f.comboStage;
          f.comboStage += 1;
          const isLast = stepIdx >= 2;
          const dxStep = f.facing * (isLast ? 175 : 195);
          const dzStep =
            Math.abs(f.lastMoveZ) > 0.15
              ? f.lastMoveZ * (isLast ? 75 : 95)
              : stepIdx === 0
                ? -65
                : stepIdx === 1
                  ? 110
                  : -45;
          sound.thunderCrack();
          this.blinkFighter(f, dxStep, dzStep, isLast ? '#FACC15' : '#38BDF8', foe, {
            damage: isLast ? 102 : 70,
            knockX: f.facing * (isLast ? 190 : 185),
            launchY: isLast ? 450 : 210,
            stun: isLast ? 0.82 : 0.62,
            heavy: isLast,
            isSkill: true,
            tag: isLast ? '⚡ 飞雷神·螺旋三段闪终结!' : undefined,
          });
        }
      }
    } else if (id === 'mainecoon') {
      if (isSlide) {
        // 滑普攻：🦁 狮王怒吼震碎波 (震飞+清空全场敌方弹道!)
        if (!f.actionHitDone && f.animPhase > 0.28) {
          f.actionHitDone = true;
          sound.rockSmash();
          this.spawnRing(f.x + f.facing * 115, f.z - 28, '#DC2626', 270);
          this.projectiles = this.projectiles.filter((p) => p.owner === f.id);
          if (dx > -40 && dx < 310 && dz < 125) {
            this.applyHit(f, foe, {
              damage: 175,
              knockX: f.facing * 360,
              launchY: 420,
              stun: 0.82,
              heavy: true,
              isSkill: true,
              tag: '🦁 狮王怒吼震碎全场弹道!!',
            });
          }
        }
      } else if (!f.actionHitDone && Math.abs(foe.x - f.x) < 185 && dz < 105) {
        // 技2：🦁 霸王反手过肩摔 (唯一将对手举起狠摔向身后的反抛真抓取!)
        f.actionHitDone = true;
        sound.rockSmash();
        // Flip opponent BEHIND Maine Coon into the opposite wall!
        f.facing = (f.facing * -1) as 1 | -1;
        foe.x = Math.max(this.arenaXMin + 24, Math.min(this.arenaXMax - 24, f.x + f.facing * 78));
        this.spawnRing(foe.x, foe.z - 10, '#A855F7', 235);
        this.vfxList.push({ kind: 'rock_spike', x: foe.x, y: foe.z + 6, facing: f.facing, color: '#78716C', life: 0.45, maxLife: 0.45 });
        this.addTrauma(0.8);
        this.applyHit(f, foe, {
          damage: 172,
          knockX: f.facing * 240,
          launchY: 420,
          stun: 0.42,
          heavy: true,
          isSkill: true,
          isGrab: true,
          grabKind: 'suplex',
          tag: '🦁 霸王反手过肩摔!!',
        });
      }
    } else if (id === 'ragdoll') {
      if (isSlide) {
        // 滑普攻：🌊 水幕扩散震荡环 (原地清近身弹道+震飞!)
        if (!f.actionHitDone && f.animPhase > 0.24) {
          f.actionHitDone = true;
          sound.waterBlast();
          this.spawnRing(f.x, f.z - 22, '#38BDF8', 260);
          this.projectiles = this.projectiles.filter((p) => p.owner === f.id || Math.hypot(p.x - f.x, p.z - f.z) > 260);
          if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.15) < 255) {
            this.applyHit(f, foe, {
              damage: 170,
              knockX: (foe.x >= f.x ? 1 : -1) * 320,
              launchY: 430,
              stun: 0.8,
              heavy: true,
              isSkill: true,
              tag: '🌊 水幕扩散震荡环!!',
            });
          }
        }
      } else {
        // 技2：🌊 沧海怒涛大冲浪 (唯一亲自踏浪冲锋的位移海啸!)
        f.y = Math.max(f.y, 26); // visibly surfing high on top of the curling wave!
        if (!f.actionHitDone) {
          f.actionHitDone = true;
          sound.waterBlast();
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'tsunami_wave',
            x: f.x + f.facing * 32,
            y: 0,
            z: f.z,
            vx: f.facing * 560,
            vy: 0,
            vz: 0,
            radius: 175,
            damage: 106,
            stun: 0.72,
            knockX: f.facing * 200,
            launchY: 360,
            life: 1.0,
            tickTimer: 0.04,
            grantsBean: true,
            castGroupId: this.nextId++,
            color: '#0284C7',
            rot: 0,
          });
        }
        f.vx = f.facing * 540;
      }
    } else if (id === 'tabby') {
      if (isSlide) {
        // 滑普攻：🥋 八极崩山铁山靠 (非抓取！短暂霸体贴身重靠撞飞)
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 188 && dz < 102) {
          f.actionHitDone = true;
          f.superArmorTimer = Math.max(f.superArmorTimer, 0.32);
          sound.rockSmash();
          this.spawnRing(foe.x, foe.z - 26, '#10B981', 195);
          this.applyHit(f, foe, {
            damage: 168,
            knockX: f.facing * 285,
            launchY: 465,
            stun: 0.8,
            heavy: true,
            isSkill: true,
            tag: '🥋 八极崩山铁山靠!',
          });
        }
      } else if (!f.actionHitDone && f.stateTimer < 0.14) {
        // 技2：🥋 咏春太极化劲防反 (全游唯一纯正功夫当身防反!)
        f.actionHitDone = true;
        f.vx = f.facing * 420;
        sound.windHowl();
        this.spawnSlashArc(f.x + f.facing * 72, f.z - 34, f.facing, '#10B981');
        if (dx > -30 && dx < 240 && dz < 105) {
          this.applyHit(f, foe, {
            damage: 148,
            knockX: f.facing * 215,
            launchY: 430,
            stun: 0.76,
            heavy: true,
            isSkill: true,
            tag: '🌪 咏春太极风劲反掌!',
          });
        }
      }
    } else if (id === 'sphynx') {
      if (isSlide) {
        // 滑普攻：近身沙漠金柱护体!
        if (!f.actionHitDone && f.animPhase > 0.25) {
          f.actionHitDone = true;
          sound.rockSmash();
          this.spawnRing(f.x, f.z - 14, '#F59E0B', 240);
          this.vfxList.push({ kind: 'sand_pillar', x: f.x, y: f.z + 4, facing: f.facing, color: '#F59E0B', life: 0.48, maxLife: 0.48 });
          if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.15) < 240) {
            this.applyHit(f, foe, {
              damage: 176,
              knockX: (foe.x >= f.x ? 1 : -1) * 280,
              launchY: 480,
              stun: 0.82,
              heavy: true,
              isSkill: true,
              tag: '🏜 黄金沙暴护体!!',
            });
          }
        }
      } else if (!f.actionHitDone && f.animPhase > 0.2) {
        // 技2：⚱ 流沙瞬步·法老石棺 (水门式金色流沙闪现320px，落点前方95px砸落石棺，无索敌!)
        f.actionHitDone = true;
        sound.dash();
        const grp = this.nextId++;
        this.blinkFighter(f, f.facing * 320, f.lastMoveZ * 105, '#FACC15', foe, {
          damage: 72,
          knockX: f.facing * 120,
          launchY: 160,
          stun: 0.65,
          heavy: false,
          isSkill: true,
          castGroupId: grp,
        });
        const cx = Math.max(this.arenaXMin + 35, Math.min(this.arenaXMax - 35, f.x + f.facing * 45));
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'pharaoh_coffin',
          x: cx,
          y: 150,
          z: f.z,
          vx: 0,
          vy: 0,
          vz: 0,
          radius: 175,
          damage: 140,
          stun: 0.72,
          knockX: f.facing * 90,
          launchY: 320,
          life: 0.84,
          delay: 0.28,
          isGrab: true,
          grabKind: 'pharaoh_coffin',
          grantsBean: true,
          castGroupId: grp,
          color: '#EAB308',
          rot: 0,
        });
        this.spawnFloat(cx, f.z - 138, '⚱ 流沙瞬步·法老石棺落印!', '#EAB308', 18, true);
      }
    } else if (id === 'calico') {
      if (isSlide) {
        // 滑普攻：🌸 樱花风暴结界 (粉金樱花旋风吸附!)
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.15;
          sound.windHowl();
          this.vfxList.push({ kind: 'sakura_vortex', x: f.x, y: f.z - 22, facing: f.facing, color: '#EC4899', life: 0.36, maxLife: 0.36 });
          if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.1) < 265) {
            const last = f.stateTimer < 0.18;
            const pull = f.x >= foe.x ? 1 : -1;
            this.applyHit(f, foe, {
              damage: last ? 76 : 54,
              knockX: pull * (last ? -180 : 120),
              launchY: last ? 465 : 220,
              stun: last ? 0.8 : 0.52,
              heavy: last,
              isSkill: true,
              tag: last ? '🌸 樱花风暴漫天绽放!!' : undefined,
            });
          }
        }
      } else if (!f.actionHitDone && f.animPhase > 0.22) {
        // 技2：🏮 爆裂起爆地雷阵 (全游唯一 5s 持久踩踏引爆地雷陷阱!!)
        f.actionHitDone = true;
        sound.uiClick(720);
        const grp = this.nextId++;
        [95, 215].forEach((off, idx) => {
          const mx = Math.max(this.arenaXMin + 30, Math.min(this.arenaXMax - 30, f.x + f.facing * off));
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'talisman_mine',
            x: mx,
            y: 0,
            z: f.z + (idx === 0 ? -24 : 24),
            vx: 0,
            vy: 0,
            vz: 0,
            radius: 135,
            damage: 145,
            stun: 0.84,
            knockX: f.facing * 175,
            launchY: 460,
            life: 5.0,
            grantsBean: true,
            castGroupId: grp,
            color: '#EF4444',
            rot: 0,
          });
        });
        this.spawnFloat(f.x + f.facing * 140, f.z - 125, '🏮 埋下 2 枚 5s 起爆地雷符!!', '#EF4444', 18, true);
      }
    } else if (id === 'siamese') {
      if (isSlide) {
        // 滑普攻：❄️ 极冰滑铲霜斩 (非抓取！低身滑铲附带减速挑飞)
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 192 && dz < 102) {
          f.actionHitDone = true;
          sound.freezeDingDong();
          foe.frostTimer = Math.max(foe.frostTimer, 2.2);
          foe.slowTimer = Math.max(foe.slowTimer, 2.2);
          this.spawnSmoke(foe.x, foe.z - 28, 7);
          this.spawnRing(foe.x, foe.z - 22, '#38BDF8', 195);
          this.applyHit(f, foe, {
            damage: 162,
            knockX: f.facing * 185,
            launchY: 445,
            stun: 0.8,
            heavy: true,
            isSkill: true,
            tag: '❄️ 极冰滑铲霜斩!',
          });
        }
      } else if (!f.actionHitDone && f.animPhase > 0.24) {
        // 技2：🧊 冰河世纪真冰雕 (270px 多面冰雕 1.05s，可被霸体抵挡，重击碎冰增伤!)
        f.actionHitDone = true;
        sound.freezeDingDong();
        this.addTrauma(0.55);
        this.vfxList.push({ kind: 'frost_nova', x: f.x, y: f.z - 14, facing: f.facing, color: '#38BDF8', life: 0.56, maxLife: 0.56 });
        this.spawnRing(f.x, f.z - 10, '#38BDF8', 270);
        this.spawnFloat(f.x, f.z - 130, '🧊 冰河世纪寒潮波!', '#38BDF8', 19, true);
        if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.1) < 270 && foe.invulnTimer <= 0) {
          const blockedByArmor = foe.superArmorTimer > 0;
          if (!blockedByArmor) {
            foe.frozenTimer = Math.max(foe.frozenTimer, 1.05);
            foe.frostTimer = Math.max(foe.frostTimer, 2.8);
            foe.vx = 0;
            foe.vz = 0;
          }
          this.applyHit(f, foe, {
            damage: 152,
            knockX: f.facing * 35,
            launchY: 90,
            stun: 1.05,
            heavy: true,
            isSkill: true,
            isFreezeCast: true,
            tag: blockedByArmor ? '🧊 冰封被霸体抵挡!' : '🧊 冻成多面冰雕 1.05s!',
          });
        }
      }
    } else if (id === 'munchkin') {
      if (isSlide) {
        // 滑普攻：🌟 弹簧跳水重压砸地!
        if (!f.actionHitDone && f.y <= 18 && f.animPhase > 0.35) {
          f.actionHitDone = true;
          sound.cucumberBoing();
          this.spawnRing(f.x, f.z, '#F472B6', 235);
          this.addTrauma(0.58);
          if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.15) < 235) {
            this.applyHit(f, foe, {
              damage: 162,
              knockX: f.facing * 185,
              launchY: 500,
              stun: 0.85,
              heavy: true,
              isSkill: true,
              tag: '🌟 弹簧跳水流星砸地!!',
            });
          }
        }
      } else {
        // 技2：🌈 S形彩虹底盘往返漂移 (先冲过去再折返漂移回来撞 2 段!)
        const isSecondLeg = f.stateTimer < 0.32;
        if (isSecondLeg && f.comboStage === 0) {
          f.comboStage = 1;
          f.facing = (f.facing * -1) as 1 | -1;
          f.vx = f.facing * 590;
          f.vz = -(Math.sign(f.vz) || -1) * 125;
          f.actionHitDone = false; // reset ONCE for return drift!
          sound.dash();
        } else {
          f.vx = f.facing * (isSecondLeg ? 570 : 590);
        }
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.055;
          this.vfxList.push({ kind: 'rainbow_trail', x: f.x - f.facing * 32, y: f.z - 16, facing: f.facing, color: '#FACC15', life: 0.24, maxLife: 0.24 });
        }
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 155 && dz < 102) {
          f.actionHitDone = true;
          this.spawnRing(foe.x, foe.z - 12, isSecondLeg ? '#EC4899' : '#38BDF8', 180);
          this.applyHit(f, foe, {
            damage: isSecondLeg ? 76 : 64,
            knockX: f.facing * (isSecondLeg ? 155 : 120),
            launchY: isSecondLeg ? 410 : 230,
            stun: isSecondLeg ? 0.76 : 0.62,
            heavy: true,
            isSkill: true,
            tag: isSecondLeg ? '🌈 彩虹S漂移二段折返撞飞!!' : '🌈 彩虹底盘漂移!!',
          });
        }
      }
    } else if (id === 'blackcat') {
      if (isSlide) {
        // 滑普攻：🌑 暗影长距穿刺闪 (纯手动方向380px无敌瞬闪回身十字斩，无索敌!)
        if (!f.actionHitDone && f.animPhase > 0.2) {
          f.actionHitDone = true;
          sound.swipe(1.4);
          this.blinkFighter(f, f.facing * 380, f.lastMoveZ * 110, '#A855F7', foe, {
            damage: 168,
            knockX: f.facing * 190,
            launchY: 430,
            stun: 0.8,
            heavy: true,
            isSkill: true,
            tag: '🌑 暗影长距穿刺闪!',
          });
          f.facing = (f.facing * -1) as 1 | -1;
        }
      } else if (!f.actionHitDone && f.animPhase > 0.24) {
        // 技2：🕳 持续吞噬引力黑洞 (全游唯一 1.4s 持久多段强吸黑洞!)
        f.actionHitDone = true;
        sound.glitch();
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'black_hole',
          x: Math.max(this.arenaXMin + 50, Math.min(this.arenaXMax - 50, f.x + f.facing * 195)),
          y: 36,
          z: f.z,
          vx: 0,
          vy: 0,
          vz: 0,
          radius: 195,
          damage: 56,
          stun: 0.72,
          knockX: 0,
          launchY: 320,
          life: 1.4,
          tickTimer: 0.1,
          isGrab: false,
          grantsBean: true,
          castGroupId: this.nextId++,
          color: '#7C3AED',
          rot: 0,
        });
        this.spawnFloat(f.x + f.facing * 185, f.z - 140, '🕳 吞噬黑洞展开 1.4s 强吸!!', '#A855F7', 18, true);
      }
    } else if (id === 'british') {
      if (isSlide) {
        // 滑普攻：🎩 皇家银盾震地 (非抓取！银金震荡波击飞并减半圆脸盾CD)
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 235 && dz < 110) {
          f.actionHitDone = true;
          f.britishShieldCd = f.britishShieldCd * 0.5;
          sound.swordRing();
          this.spawnRing(f.x, f.z - 14, '#38BDF8', 235);
          this.addTrauma(0.55);
          this.applyHit(f, foe, {
            damage: 162,
            knockX: f.facing * 245,
            launchY: 465,
            stun: 0.8,
            heavy: true,
            isSkill: true,
            tag: '🎩 皇家银盾震地·盾CD减半!',
          });
        }
      } else if (!f.actionHitDone && f.animPhase > 0.24) {
        // 技2：☕ 优雅抿茶回血 +140 HP + 滚烫蒸汽红茶洪流!
        f.actionHitDone = true;
        const heal = 140;
        f.hp = Math.min(f.maxHp, f.hp + heal);
        sound.waterBlast();
        this.spawnFloat(f.x, f.z - 135, `☕ 优雅抿茶 +${heal}HP · 热茶炮!`, '#4ADE80', 18, true);
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'tea_stream',
          x: f.x + f.facing * 52,
          y: 34,
          z: f.z,
          vx: f.facing * 780,
          vy: 0,
          vz: 0,
          radius: 56,
          damage: 158,
          stun: 0.82,
          knockX: f.facing * 265,
          launchY: 360,
          life: 1.05,
          grantsBean: true,
          castGroupId: this.nextId++,
          color: '#D97706',
          rot: 0,
        });
      }
    } else if (id === 'bengal') {
      if (isSlide) {
        // 滑普攻：🐆 猎豹三连极光斩!
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.14;
          const isLast = f.stateTimer < 0.18;
          sound.swipe(1.2);
          this.spawnSlashArc(f.x + f.facing * 65, f.z - 36, f.facing, '#16A34A');
          if (Math.abs(foe.x - f.x) < 185 && dz < 102) {
            this.applyHit(f, foe, {
              damage: isLast ? 78 : 54,
              knockX: (isLast ? -f.facing : f.facing) * 145,
              launchY: isLast ? 470 : 210,
              stun: 0.72,
              heavy: isLast,
              isSkill: true,
              tag: isLast ? '🐆 猎豹三连极光回拉挑飞!!' : undefined,
            });
          }
        }
      } else {
        // 技2：🐆 丛林猎王飞天扑杀 (高空跃起越过弹道落地重扑咬!)
        if (!f.actionHitDone && f.y <= 28 && f.animPhase > 0.35) {
          f.actionHitDone = true;
          sound.rockSmash();
          this.spawnRing(f.x, f.z, '#16A34A', 220);
          this.spawnSlashArc(f.x + f.facing * 35, f.z - 30, f.facing, '#FACC15');
          this.addTrauma(0.68);
          if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.15) < 225) {
            this.applyHit(f, foe, {
              damage: 174,
              knockX: f.facing * 195,
              launchY: 485,
              stun: 0.82,
              heavy: true,
              isSkill: true,
              tag: '🐆 丛林猎王飞天扑杀!',
            });
          }
        }
      }
    }
  }

  private runComboSkillLogic(f: Fighter, foe: Fighter, _dx: number, dz: number, _dt: number): void {
    // 🔥 V7 融合技重构: 2-Stage High-Burst ZERO-Auto-Aim Directional/Mobility Fusion Attacks!
    // Reward on first hit: +2.0 Chakra Beans + -1.5s CD on both skills + +25 Stamina!
    const id = f.breed.id;
    const grantFusionBonus = () => {
      if (f.skillChakraGranted) return;
      f.skillChakraGranted = true;
      f.chakra = Math.min(MAX_CHAKRA, f.chakra + 2.0);
      f.cdSkill1 = Math.max(0, f.cdSkill1 - 1.5);
      f.cdSkill2 = Math.max(0, f.cdSkill2 - 1.5);
      f.stamina = Math.min(f.maxStamina, f.stamina + 25);
      this.statsOf(f.id).beansFarmed += 2;
      this.spawnFloat(f.x, f.z - 142, '🔥 融合技命中! +2豆 CD-1.5s!', '#FEF08A', 20, true);
    };

    // Stage 1: Immediate startup burst + directional carry/blink!
    if (f.comboStage === 0) {
      f.comboStage = 1;
      f.actionTickTimer = 0.24;
      this.addTrauma(0.45);
      this.spawnRing(f.x + f.facing * 70, f.z - 22, f.breed.skill1.accent, 210);
      const hpBefore = foe.hp;
      if (id === 'cow') {
        sound.thunderCrack();
        this.blinkFighter(f, f.facing * 230, f.lastMoveZ * 85, '#FACC15', foe, {
          damage: 118,
          knockX: f.facing * 120,
          launchY: 320,
          stun: 0.72,
          heavy: true,
          tag: '⚡ 飞雷神·麒麟一闪!',
        });
        if (foe.hp < hpBefore) grantFusionBonus();
      } else if (id === 'blackcat') {
        sound.substitute();
        const ox = f.x;
        const oz = f.z;
        [-42, 42].forEach((off) => {
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'shadow_clone',
            x: ox + f.facing * 26,
            y: 0,
            z: Math.max(this.arenaZMin + 10, Math.min(this.arenaZMax - 10, oz + off)),
            vx: f.facing * 620,
            vy: 0,
            vz: 0,
            radius: 58,
            damage: 72,
            stun: 0.78,
            knockX: f.facing * 150,
            launchY: 380,
            life: 1.05,
            isComboSkill: true,
            grantsBean: false,
            color: '#10B981',
            rot: 0,
          });
        });
        this.blinkFighter(f, f.facing * 180, f.lastMoveZ * 75, '#10B981', foe, {
          damage: 110,
          knockX: f.facing * 120,
          launchY: 300,
          stun: 0.7,
          heavy: true,
        });
        if (foe.hp < hpBefore) grantFusionBonus();
      } else if (id === 'sphynx') {
        sound.dash();
        this.blinkFighter(f, f.facing * 280, f.lastMoveZ * 95, '#FACC15', foe, {
          damage: 120,
          knockX: f.facing * 130,
          launchY: 310,
          stun: 0.72,
          heavy: true,
        });
        if (foe.hp < hpBefore) grantFusionBonus();
      } else if (id === 'ragdoll') {
        sound.waterBlast();
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'tsunami_wave',
          x: f.x + f.facing * 45,
          y: 0,
          z: f.z,
          vx: f.facing * 600,
          vy: 0,
          vz: 0,
          radius: 165,
          damage: 58,
          stun: 0.72,
          knockX: f.facing * 185,
          launchY: 360,
          life: 0.78,
          isComboSkill: true,
          tickTimer: 0.04,
          color: '#0EA5E9',
          rot: 0,
        });
        f.vx = f.facing * 560;
      } else if (id === 'siamese') {
        sound.freezeDingDong();
        this.blinkFighter(f, f.facing * 300, f.lastMoveZ * 85, '#38BDF8', foe, {
          damage: 110,
          knockX: f.facing * 100,
          launchY: 260,
          stun: 0.72,
          heavy: true,
        });
        if (foe.hp < hpBefore) grantFusionBonus();
      } else if (id === 'orange') {
        sound.fireWhoosh();
        this.vfxList.push({ kind: 'flame_breath', x: f.x + f.facing * 52, y: f.z - 36, facing: f.facing, color: '#EA580C', life: 0.34, maxLife: 0.34 });
      }
      if (Math.abs(foe.x - f.x) < 285 && dz < 125 && id !== 'cow' && id !== 'blackcat' && id !== 'sphynx' && id !== 'siamese') {
        this.applyHit(f, foe, {
          damage: 118,
          knockX: f.facing * 110,
          launchY: 260,
          stun: 0.7,
          heavy: true,
        });
        grantFusionBonus();
      }
      return;
    }

    // Stage 2: High-Burst Signature Directional Finisher (ZERO foe.x auto-aim!)
    if (f.comboStage === 1 && f.stateTimer < 0.34) {
      f.comboStage = 2;
      this.addTrauma(0.75);
      const clampX = (x: number) => Math.max(this.arenaXMin + 30, Math.min(this.arenaXMax - 30, x));
      this.spawnRing(f.x + f.facing * 85, f.z - 22, '#FACC15', 290);

      if (id === 'orange') {
        sound.fireWhoosh();
        sound.rockSmash();
        [110, 230, 350].forEach((off) => {
          const px = clampX(f.x + f.facing * off);
          this.vfxList.push({ kind: 'magma_pillar', x: px, y: f.z + 6, facing: f.facing, color: '#DC2626', life: 0.5, maxLife: 0.5 });
        });
        [130, 260].forEach((off) => {
          this.projectiles.push({
            id: this.nextId++, owner: f.id, kind: 'lava_meteor', x: clampX(f.x + f.facing * off), y: 260, z: f.z, vx: 0, vy: 0, vz: 0, radius: 150, damage: 70, stun: 0.82, knockX: f.facing * 155, launchY: 460, life: 0.65, delay: 0.18, isGrab: true, isComboSkill: true, color: '#EA580C', rot: 0,
          });
        });
      } else if (id === 'cow') {
        sound.thunderCrack();
        const b1 = this.blinkFighter(f, f.facing * 180, -65, '#38BDF8', foe, {
          damage: 78, knockX: f.facing * 110, launchY: 360, stun: 0.7, heavy: true, isSkill: true,
        });
        this.blinkFighter(f, f.facing * 180, 105, '#FACC15', foe, {
          damage: 145, knockX: f.facing * 200, launchY: 500, stun: 0.88, heavy: true, isGrab: true, isSkill: true, tag: '⚡ 飞雷神·麒麟瞬雷阵!!',
        });
        [b1.oldX, b1.newX, f.x].forEach((tx, idx) => {
          this.projectiles.push({
            id: this.nextId++, owner: f.id, kind: 'sky_thunder', x: clampX(tx), y: 180, z: f.z, vx: 0, vy: 0, vz: 0, radius: 140, damage: 78, stun: 0.82, knockX: f.facing * 120, launchY: 440, life: 0.48 + idx * 0.08, delay: 0.08 + idx * 0.08, isComboSkill: true, color: '#FACC15', rot: 0,
          });
        });
      } else if (id === 'mainecoon') {
        sound.rockSmash();
        [80, 155, 230, 305, 380].forEach((off) => {
          this.vfxList.push({ kind: 'rock_spike', x: clampX(f.x + f.facing * off), y: f.z + 6, facing: f.facing, color: '#78716C', life: 0.48, maxLife: 0.48 });
        });
        this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'boulder_proj', x: f.x + f.facing * 55, y: 44, z: f.z, vx: f.facing * 720, vy: 150, vz: 0, radius: 66, damage: 125, stun: 0.9, knockX: f.facing * 280, launchY: 500, life: 1.25, isGrab: true, isComboSkill: true, color: '#78716C', rot: 0 });
      } else if (id === 'ragdoll') {
        sound.waterBlast();
        [-40, 40].forEach((oz) => {
          this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'water_beam', x: f.x + f.facing * 50, y: 36, z: f.z + oz, vx: f.facing * 940, vy: 0, vz: 0, radius: 56, damage: 85, stun: 0.8, knockX: f.facing * 220, launchY: 420, life: 1.1, isGrab: true, isComboSkill: true, color: '#0EA5E9', rot: 0 });
        });
      } else if (id === 'tabby') {
        sound.windHowl();
        [-58, 58].forEach((oz) => {
          this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'tornado_proj', x: f.x + f.facing * 65, y: 10, z: f.z + oz, vx: f.facing * 430, vy: 0, vz: 0, radius: 145, damage: 52, stun: 0.78, knockX: f.facing * 145, launchY: 450, life: 1.35, tickTimer: 0.05, isComboSkill: true, color: '#10B981', rot: 0 });
        });
        [-80, 0, 80].forEach((vz) => {
          this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'wind_claw', x: f.x + f.facing * 48, y: 34, z: f.z, vx: f.facing * 820, vy: 0, vz, radius: 50, damage: 48, stun: 0.65, knockX: f.facing * 150, launchY: 320, life: 1.0, isComboSkill: true, color: '#10B981', rot: 0 });
        });
      } else if (id === 'sphynx') {
        sound.swordRing();
        this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'pharaoh_beam', x: f.x + f.facing * 48, y: 36, z: f.z, vx: f.facing * 1080, vy: 0, vz: 0, radius: 74, damage: 210, stun: 1.05, knockX: f.facing * 140, launchY: 340, life: 0.85, isGrab: true, isComboSkill: true, color: '#FACC15', rot: 0 });
      } else if (id === 'calico') {
        sound.windHowl();
        [-55, 55].forEach((vz) => {
          this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'boomerang_fan', x: f.x + f.facing * 52, y: 36, z: f.z, vx: f.facing * 720, vy: 0, vz, radius: 54, damage: 68, stun: 0.72, knockX: f.facing * 110, launchY: 360, life: 1.55, returning: false, tickTimer: 0, isComboSkill: true, color: '#EC4899', rot: 0 });
        });
        [-160, -80, 0, 80, 160].forEach((vz) => {
          this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'lucky_coin', x: f.x + f.facing * 45, y: 34, z: f.z, vx: f.facing * 720, vy: 0, vz, radius: 42, damage: 42, stun: 0.6, knockX: f.facing * 165, launchY: 260, life: 1.2, isComboSkill: true, color: '#FACC15', rot: 0 });
        });
        [100, 220].forEach((off) => {
          this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'talisman_mine', x: clampX(f.x + f.facing * off), y: 0, z: f.z, vx: 0, vy: 0, vz: 0, radius: 135, damage: 95, stun: 0.84, knockX: f.facing * 175, launchY: 460, life: 5.0, isComboSkill: true, color: '#EF4444', rot: 0 });
        });
      } else if (id === 'siamese') {
        sound.freezeDingDong();
        this.vfxList.push({ kind: 'frost_nova', x: f.x, y: f.z - 14, facing: f.facing, color: '#38BDF8', life: 0.58, maxLife: 0.58 });
        if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.1) < 330 && foe.invulnTimer <= 0) {
          foe.frozenTimer = Math.max(foe.frozenTimer, 1.05);
          this.applyHit(f, foe, { damage: 95, knockX: f.facing * 35, launchY: 120, stun: 1.05, heavy: true, isFreezeCast: true });
        }
        [250, 390, 530].forEach((spd) => {
          this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'coal_bomb', x: f.x + f.facing * 42, y: 48, z: f.z, vx: f.facing * spd, vy: 285, vz: 0, radius: 52, damage: 78, stun: 0.78, knockX: f.facing * 175, launchY: 420, life: 1.45, isComboSkill: true, color: '#0EA5E9', rot: 0 });
        });
      } else if (id === 'munchkin') {
        sound.duckQuack();
        const midX = f.x;
        const midZ = f.z;
        this.blinkFighter(f, f.facing * 240, -60, '#F472B6', foe, {
          damage: 96, knockX: f.facing * 120, launchY: 360, stun: 0.72, heavy: true,
        });
        this.blinkFighter(f, f.facing * 220, 60, '#FACC15', foe, {
          damage: 118, knockX: f.facing * 165, launchY: 460, stun: 0.85, heavy: true, isGrab: true, tag: '🌈 彩虹星鸭·银河大轰炸!!',
        });
        [240, 390].forEach((spd) => {
          this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'duck_bomb', x: midX + f.facing * 40, y: 52, z: midZ, vx: f.facing * spd, vy: 265, vz: 0, radius: 50, damage: 95, stun: 0.76, knockX: f.facing * 170, launchY: 400, life: 1.9, bouncesLeft: 2, isComboSkill: true, color: '#FACC15', rot: 0 });
        });
      } else if (id === 'blackcat') {
        sound.glitch();
        this.blinkFighter(f, f.facing * 380, f.lastMoveZ * 110, '#EF4444', foe, {
          damage: 155, knockX: f.facing * 210, launchY: 500, stun: 0.9, heavy: true, isGrab: true, isSkill: true, tag: '🌑 飞雷神·月食百影杀!!',
        });
      } else if (id === 'british') {
        const heal = 220;
        f.hp = Math.min(f.maxHp, f.hp + heal);
        sound.swordRing();
        this.spawnFloat(f.x, f.z - 125, `🎩 皇家融合技回血 +${heal}HP!`, '#4ADE80', 18, true);
        [-110, -66, -22, 22, 66, 110].forEach((oz) => {
          this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'orbit_sword', x: f.x + f.facing * 52, y: 36, z: f.z + oz, vx: f.facing * 920, vy: 0, vz: 0, radius: 42, damage: 42, stun: 0.65, knockX: f.facing * 165, launchY: 320, life: 1.15, orbitTimer: 0, isComboSkill: true, color: '#FACC15', rot: f.facing > 0 ? 0 : Math.PI });
        });
        this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'tea_stream', x: f.x + f.facing * 52, y: 34, z: f.z, vx: f.facing * 820, vy: 0, vz: 0, radius: 58, damage: 110, stun: 0.85, knockX: f.facing * 265, launchY: 380, life: 1.0, isComboSkill: true, color: '#D97706', rot: 0 });
      } else if (id === 'bengal') {
        sound.windHowl();
        this.blinkFighter(f, f.facing * 340, f.lastMoveZ * 95, '#16A34A', foe, {
          damage: 115, knockX: f.facing * 140, launchY: 360, stun: 0.78, heavy: true, isSkill: true,
        });
        this.vfxList.push({ kind: 'vine_whip', x: f.x + f.facing * 44, y: f.z - 22, facing: f.facing, color: '#16A34A', life: 0.52, maxLife: 0.52 });
        this.projectiles.push({ id: this.nextId++, owner: f.id, kind: 'venom_swamp', x: clampX(f.x + f.facing * 165), y: 0, z: f.z, vx: 0, vy: 0, vz: 0, radius: 165, damage: 38, stun: 0.6, knockX: 0, launchY: 220, life: 4.0, tickTimer: 0.05, isComboSkill: true, color: '#16A34A', rot: 0 });
      }

      if (Math.abs(foe.x - f.x) < 325 && dz < 135 && id !== 'cow' && id !== 'blackcat' && id !== 'munchkin') {
        this.applyHit(f, foe, {
          damage: id === 'orange' ? 155 : 115,
          knockX: f.facing * 230,
          launchY: 500,
          stun: 0.88,
          heavy: true,
          isGrab: true,
          tag: `🔥 ${f.breed.comboSkillName}!!`,
        });
        grantFusionBonus();
      }
    }
  }

  private addSiameseCoal(f: Fighter, amount: number): void {
    const mult = this.arena.id === 'winter_snow' ? 2.0 : 1.0;
    const prev = f.coalHeat;
    f.coalHeat = Math.min(1, f.coalHeat + amount * mult);
    if (prev < 1 && f.coalHeat >= 1) {
      sound.glitch();
      this.spawnRing(f.x, f.z - 22, '#44403C', 110);
      this.spawnFloat(f.x, f.z - 112, '🖤 冻成黑煤球啦!! 下击焦炭暴击!', '#F59E0B', 17, true);
    }
  }

  private cycleCalicoSoul(f: Fighter): void {
    f.calicoSoul = ((f.calicoSoul + 1) % 3) as 0 | 1 | 2;
    if (f.calicoSoul === 0) {
      this.spawnFloat(f.x, f.z - 110, '🟠 三色变阵 · 橘魂(攻+12%)', '#F97316', 15, true);
    } else if (f.calicoSoul === 1) {
      this.spawnFloat(f.x, f.z - 110, '⚫ 三色变阵 · 黑魂(速+17%)', '#334155', 15, true);
    } else {
      f.shieldTimer = Math.max(f.shieldTimer, 2.1);
      this.spawnFloat(f.x, f.z - 110, '⚪ 三色变阵 · 白魂(2.1s护盾)', '#EAB308', 15, true);
    }
  }

  private runUltimateLogic(f: Fighter, foe: Fighter, dt: number): void {
    f.actionTickTimer -= dt;
    if (f.actionTickTimer <= 0) {
      f.actionTickTimer = 0.14;
      const dist = Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.3);
      const isFinal = f.stateTimer < 0.18;

      // Bespoke signature anime VFX per cat breed!
      const bid = f.breed.id;
      if (bid === 'orange') {
        if (isFinal || f.stateTimer > 0.78) {
          this.vfxList.push({
            kind: 'giant_loaf',
            x: foe.x,
            y: foe.z - 10,
            facing: f.facing,
            color: '#F59E0B',
            life: 0.52,
            maxLife: 0.52,
          });
        }
      } else if (bid === 'cow') {
        this.vfxList.push({
          kind: 'zoomies_slashes',
          x: foe.x + (Math.random() - 0.5) * 120,
          y: foe.z - 40 + (Math.random() - 0.5) * 70,
          facing: f.facing,
          color: Math.random() < 0.5 ? '#6366F1' : '#38BDF8',
          life: 0.28,
          maxLife: 0.28,
          angle: (Math.random() - 0.5) * 2.4,
        });
      } else if (bid === 'mainecoon') {
        this.vfxList.push({
          kind: 'lion_claws',
          x: foe.x,
          y: foe.z - 35,
          facing: f.facing,
          color: '#DC2626',
          life: 0.36,
          maxLife: 0.36,
        });
      } else if (bid === 'ragdoll') {
        this.vfxList.push({
          kind: 'lightning_bolt',
          x: foe.x + (Math.random() - 0.5) * 90,
          y: foe.z - 12,
          facing: 1,
          color: '#A855F7',
          life: 0.3,
          maxLife: 0.3,
        });
      } else if (bid === 'tabby') {
        this.vfxList.push({
          kind: 'paw_stamp',
          x: foe.x + (Math.random() - 0.5) * 110,
          y: foe.z - 40 + (Math.random() - 0.5) * 75,
          facing: f.facing,
          color: '#10B981',
          life: 0.32,
          maxLife: 0.32,
          angle: (Math.random() - 0.5) * 1.2,
        });
      } else if (bid === 'sphynx') {
        if (isFinal || f.stateTimer > 0.72) {
          this.vfxList.push({
            kind: 'pharaoh_pyramid',
            x: foe.x,
            y: foe.z + 6,
            facing: 1,
            color: '#FACC15',
            life: 0.55,
            maxLife: 0.55,
          });
        }
      } else if (bid === 'calico') {
        this.vfxList.push({
          kind: 'lucky_coins',
          x: foe.x + (Math.random() - 0.5) * 130,
          y: foe.z - 20,
          facing: f.facing,
          color: '#FACC15',
          life: 0.44,
          maxLife: 0.44,
        });
      } else if (bid === 'siamese') {
        f.coalHeat = 1;
        this.vfxList.push({
          kind: 'coal_storm',
          x: foe.x + (Math.random() - 0.5) * 115,
          y: foe.z - 28,
          facing: f.facing,
          color: '#38BDF8',
          life: 0.38,
          maxLife: 0.38,
        });
      } else if (bid === 'munchkin') {
        sound.duckQuack();
        this.vfxList.push({
          kind: 'duck_storm',
          x: foe.x + (Math.random() - 0.5) * 135,
          y: foe.z - 24,
          facing: f.facing,
          color: '#FACC15',
          life: 0.44,
          maxLife: 0.44,
        });
      } else if (bid === 'blackcat') {
        this.vfxList.push({
          kind: 'eclipse_slash',
          x: foe.x + (Math.random() - 0.5) * 115,
          y: foe.z - 36 + (Math.random() - 0.5) * 55,
          facing: f.facing,
          color: isFinal ? '#EF4444' : '#10B981',
          life: 0.34,
          maxLife: 0.34,
          angle: (Math.random() - 0.5) * 2.2,
        });
      } else if (bid === 'british') {
        this.vfxList.push({
          kind: 'british_crown',
          x: foe.x,
          y: foe.z - 16,
          facing: f.facing,
          color: '#38BDF8',
          life: 0.48,
          maxLife: 0.48,
        });
      } else if (bid === 'bengal') {
        this.vfxList.push({
          kind: 'bengal_hunt',
          x: foe.x + (Math.random() - 0.5) * 130,
          y: foe.z - 38 + (Math.random() - 0.5) * 65,
          facing: f.facing,
          color: isFinal ? '#F59E0B' : '#16A34A',
          life: 0.36,
          maxLife: 0.36,
          angle: (Math.random() - 0.5) * 2.0,
        });
      }

      this.spawnRing(foe.x, foe.z - 25, f.breed.ultimate.accent, isFinal ? 285 : 155);
      if (dist < 520) {
        this.applyHit(f, foe, {
          damage: isFinal ? 175 : 74,
          knockX: f.facing * (isFinal ? 460 : 38),
          launchY: isFinal ? 520 : 195,
          stun: isFinal ? 0.92 : 0.44,
          heavy: isFinal,
          isUlt: true,
          isUltFinal: isFinal,
          tag: isFinal ? '奥义终结!!' : undefined,
        });
      }
    }
  }

  private spawnCupProjectile(f: Fighter): void {
    this.projectiles.push({
      id: this.nextId++,
      owner: f.id,
      kind: 'cup',
      x: f.x + f.facing * 35,
      y: 24,
      z: f.z,
      vx: f.facing * 430,
      vy: 240,
      vz: 0,
      radius: 18,
      damage: 36,
      stun: 0.42,
      knockX: f.facing * 160,
      launchY: 120,
      life: 1.4,
      color: '#FFFFFF',
      rot: 0,
    });
    this.spawnFloat(f.x, f.z - 110, 'Gravity.push(cup)!', '#14B8A6', 14, true);
  }

  private spawnSummon(f: Fighter, foe: Fighter): void {
    const kind = f.summon.id;
    sound.substitute();
    if (kind === 'dog_bite') sound.dogBark();
    else if (kind === 'dayun_truck') sound.truckHorn();
    else if (kind === 'cucumber_rain') sound.cucumberBoing();
    else if (kind === 'catnip_cloud') sound.catnipFizz();
    else if (kind === 'goose_charge') sound.gooseHonk();
    else if (kind === 'shark_chomp') sound.sharkSplash();
    else sound.glitch();

    this.spawnRing(f.x + f.facing * 45, f.z, '#1D1815', 110);
    this.spawnFloat(
      f.x,
      f.z - 125,
      kind === 'dayun_truck'
        ? '🚛 叭叭!! 双车道大运超大Y轴撞击!!'
        : kind === 'cucumber_rain'
          ? '🥒 天降巨型黄瓜阵!! 猫科顶级恐惧!!'
          : kind === 'catnip_cloud'
            ? '🌿 超级猫薄荷毒气弹!! 吸嗨警告!!'
            : kind === 'goose_charge'
              ? '🦢 村口霸王大白鹅!! 破霸体叼屁股!!'
              : kind === 'shark_chomp'
                ? '🦈 地板裂隙大白鲨!! 破土冲天咬!!'
                : `通灵之术 · ${f.summon.name}!!`,
      f.summon.accent,
      21,
      true,
    );

    if (kind === 'cucumber_rain') {
      // Buffed: 5 giant cucumbers raining across wide X/Z (sharedHit prevents multi-hit overlap burst!).
      const sharedHit = new Set<number>();
      [-205, -102, 0, 102, 205].forEach((ox, idx) => {
        const cx = Math.max(this.arenaXMin + 30, Math.min(this.arenaXMax - 30, foe.x + ox));
        const cz = Math.max(this.arenaZMin + 15, Math.min(this.arenaZMax - 15, foe.z + (idx % 2 === 0 ? -36 : 36)));
        this.summons.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'cucumber_rain',
          x: cx,
          y: 320 + idx * 48,
          z: cz,
          vx: 0,
          facing: f.facing,
          life: 1.75,
          maxLife: 1.75,
          state: 'active',
          timer: 0,
          biteTick: 0,
          hitTargets: sharedHit,
        });
      });
      return;
    }

    if (kind === 'box_drop') {
      // Buffed: 5 heavy parcel boxes carpet-bombing wide area (sharedHit prevents 5x overlap burst!)
      const sharedHit = new Set<number>();
      [-180, -90, 0, 90, 180].forEach((ox, idx) => {
        const bx = Math.max(this.arenaXMin + 30, Math.min(this.arenaXMax - 30, foe.x + ox));
        const bz = Math.max(this.arenaZMin + 15, Math.min(this.arenaZMax - 15, foe.z + (idx % 2 === 0 ? -32 : 32)));
        this.summons.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'box_drop',
          x: bx,
          y: 310 + idx * 52,
          z: bz,
          vx: 0,
          facing: f.facing,
          life: 1.8,
          maxLife: 1.8,
          state: 'active',
          timer: 0,
          biteTick: 0,
          hitTargets: sharedHit,
        });
      });
      return;
    }

    if (kind === 'roomba') {
      // Buffed: Twin Dual-Lane Turbo Sawblade Roombas + owner speed surge!
      [-46, 46].forEach((oz) => {
        this.summons.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'roomba',
          x: f.x - f.facing * 40,
          y: 0,
          z: Math.max(this.arenaZMin + 14, Math.min(this.arenaZMax - 14, f.z + oz)),
          vx: f.facing * 610,
          facing: f.facing,
          life: 3.4,
          maxLife: 3.4,
          state: 'active',
          timer: 0,
          biteTick: 0,
          hitTargets: new Set(),
        });
      });
      f.liquidTimer = Math.max(f.liquidTimer, 3.0);
      this.spawnFloat(f.x, f.z - 128, '🤖 双联涡轮扫地机开路! 破霸体壁咚!', '#0284C7', 17, true);
      return;
    }

    if (kind === 'catnip_cloud') {
      const cx = Math.max(this.arenaXMin + 50, Math.min(this.arenaXMax - 50, foe.x));
      this.summons.push({
        id: this.nextId++,
        owner: f.id,
        kind: 'catnip_cloud',
        x: cx,
        y: 0,
        z: foe.z,
        vx: 0,
        facing: f.facing,
        life: 5.2,
        maxLife: 5.2,
        state: 'active',
        timer: 0,
        biteTick: 0,
        hitTargets: new Set(),
      });
      return;
    }

    if (kind === 'goose_charge') {
      this.summons.push({
        id: this.nextId++,
        owner: f.id,
        kind: 'goose_charge',
        x: f.x - f.facing * 50,
        y: 0,
        z: f.z,
        vx: f.facing * 640,
        facing: f.facing,
        life: 3.6,
        maxLife: 3.6,
        state: 'active',
        timer: 0,
        biteTick: 0,
        hitTargets: new Set(),
      });
      return;
    }

    if (kind === 'shark_chomp') {
      this.summons.push({
        id: this.nextId++,
        owner: f.id,
        kind: 'shark_chomp',
        x: f.x + f.facing * 70,
        y: 0,
        z: f.z,
        vx: f.facing * 740,
        facing: f.facing,
        life: 1.7,
        maxLife: 1.7,
        state: 'active', // tracks with dorsal fin -> switches to 'biting' (erupting chomp!)
        timer: 0,
        biteTick: 0,
        hitTargets: new Set(),
      });
      return;
    }

    const startX =
      kind === 'dayun_truck'
        ? f.facing > 0
          ? -180
          : STAGE_W + 180
        : kind === 'laser_dot'
          ? foe.x + (foe.x > STAGE_W / 2 ? -120 : 120)
          : f.x - f.facing * 40;

    this.summons.push({
      id: this.nextId++,
      owner: f.id,
      kind,
      x: startX,
      y: 0,
      z: kind === 'dayun_truck' || kind === 'laser_dot' ? foe.z : f.z,
      vx: f.facing * (kind === 'dayun_truck' ? 1560 : kind === 'dog_bite' ? 680 : 0),
      facing: f.facing,
      life: kind === 'dayun_truck' ? 2.1 : kind === 'dog_bite' ? 4.8 : 3.4,
      maxLife: kind === 'dayun_truck' ? 2.1 : 4.8,
      state: kind === 'dayun_truck' ? 'seal' : 'active',
      timer: 0,
      biteTick: 0,
      hitTargets: new Set(),
    });
  }

  private triggerPerfectDodge(defender: Fighter, label = '⚡ 极限瞬步!! +0.5豆 刷闪避!'): void {
    defender.dashPerfectWindow = 0;
    defender.cdDash = 0;
    defender.invulnTimer = Math.max(defender.invulnTimer, 0.42);
    defender.chakra = Math.min(MAX_CHAKRA, defender.chakra + 0.5);
    defender.stamina = Math.min(defender.maxStamina, defender.stamina + 20);
    this.hitStopTimer = Math.max(this.hitStopTimer, 0.095);
    this.addTrauma(0.28);
    sound.perfectDodge();
    this.spawnRing(defender.x, defender.z - 24, '#22D3EE', 130);
    this.vfxList.push({
      kind: 'perfect_dodge',
      x: defender.x,
      y: defender.z - 26,
      facing: defender.facing,
      color: '#22D3EE',
      life: 0.34,
      maxLife: 0.34,
    });
    this.spawnFloat(defender.x, defender.z - 110, label, '#22D3EE', 19, true);
  }

  private applyHit(
    attacker: Fighter,
    defender: Fighter,
    opts: {
      damage: number;
      knockX: number;
      launchY: number;
      stun: number;
      heavy: boolean;
      isSkill?: boolean;
      isRangedSkill?: boolean;
      isComboSkill?: boolean;
      isPA?: boolean;
      isGrab?: boolean;
      grabKind?: GrabKind;
      isFreezeCast?: boolean;
      castGroupId?: number;
      isUlt?: boolean;
      isUltFinal?: boolean;
      tag?: string;
    },
  ): void {
    if (defender.dashPerfectWindow > 0 && !opts.isUlt) {
      this.triggerPerfectDodge(defender);
      return;
    }

    // TRUE GUARD / PARRY COUNTER STANCE (blocked by non-grab, non-ult hits!)
    if (defender.parryStanceTimer > 0 && !opts.isGrab && !opts.isUlt) {
      const isScrollParry = defender.parrySource === 'scroll';
      defender.parryStanceTimer = 0;
      defender.invulnTimer = Math.max(defender.invulnTimer, 0.58);
      defender.chakra = Math.min(MAX_CHAKRA, defender.chakra + (isScrollParry ? 1.5 : 1.0));
      this.statsOf(defender.id).beansFarmed += 1;
      sound.parryClang();
      this.hitStopTimer = 0.13;
      this.addTrauma(0.72);
      this.spawnRing(defender.x, defender.z - 28, '#10B981', 260);
      if (defender.breed.id === 'british') {
        const heal = 160;
        defender.hp = Math.min(defender.maxHp, defender.hp + heal);
        this.spawnFloat(defender.x, defender.z - 144, `🎩 优雅抿茶回血 +${heal}HP!`, '#4ADE80', 18, true);
      }
      this.spawnFloat(
        defender.x,
        defender.z - 122,
        isScrollParry ? '🛡 秘卷·太极完美防反!! +1.5豆!!' : '🛡 完美格挡防反!! +1豆!!',
        '#10B981',
        22,
        true,
      );
      if (attacker.invulnTimer <= 0 && Math.abs(attacker.x - defender.x) < 380) {
        if (isScrollParry) {
          defender.x = Math.max(this.arenaXMin + 24, Math.min(this.arenaXMax - 24, attacker.x - attacker.facing * 72));
          defender.facing = attacker.x >= defender.x ? 1 : -1;
        }
        const counterDmg = isScrollParry ? 230 : 175;
        const dir = attacker.x >= defender.x ? 1 : -1;
        attacker.hp = Math.max(this.config.mode === 'practice' ? 1 : 0, attacker.hp - counterDmg);
        this.statsOf(defender.id).damageDealt += counterDmg;
        attacker.hitFlash = 1;
        attacker.state = 'stun';
        attacker.stateTimer = isScrollParry ? 1.3 : 1.1;
        attacker.vx = dir * 240;
        attacker.vy = 360;
        this.spawnSlashArc(attacker.x, attacker.z - 38, dir as 1 | -1, '#10B981');
        this.spawnFloat(attacker.x, attacker.z - 92, `防反重创 -${counterDmg}!!`, '#EF4444', 24);
      }
      return;
    }

    if (defender.invulnTimer > 0 || defender.inBoxTimer > 0) return;

    // Armor-break vs Typed Grab Hold (ONLY 4 signature moves carry a grabKind!)
    const activeGrabKind: GrabKind = opts.grabKind ?? 'none';
    if (opts.isGrab || activeGrabKind !== 'none') {
      if (defender.superArmorTimer > 0 || defender.parryStanceTimer > 0) {
        defender.superArmorTimer = 0;
        defender.parryStanceTimer = 0;
        this.spawnRing(defender.x, defender.z - 28, activeGrabKind === 'vine_bind' ? '#22C55E' : '#A855F7', 210);
        this.spawnFloat(defender.x, defender.z - 135, '💥 破霸体!', '#FACC15', 19, true);
      }
      if (activeGrabKind !== 'none' && !opts.isUltFinal) {
        sound.grabSnap();
        const dur =
          activeGrabKind === 'water_bubble'
            ? 0.78
            : activeGrabKind === 'pharaoh_coffin'
              ? 0.72
              : activeGrabKind === 'vine_bind'
                ? 0.68
                : 0.42;
        const antiSub =
          activeGrabKind === 'water_bubble'
            ? 0 // Soft bubble: always substitutable!
            : activeGrabKind === 'suplex'
              ? 0.42
              : activeGrabKind === 'vine_bind'
                ? 0.28
                : 0.26;
        defender.grabKind = activeGrabKind;
        defender.grabMaxDuration = dur;
        defender.grabbedTimer = dur;
        defender.grabAntiSubTimer = antiSub;
        if (activeGrabKind === 'vine_bind') {
          defender.slowTimer = Math.max(defender.slowTimer, 1.6);
          defender.y = 0;
        } else if (activeGrabKind === 'pharaoh_coffin') {
          defender.y = 0;
        } else if (activeGrabKind === 'water_bubble') {
          defender.y = 48;
        } else if (activeGrabKind === 'suplex') {
          defender.x = Math.max(this.arenaXMin + 24, Math.min(this.arenaXMax - 24, attacker.x + attacker.facing * 74));
          defender.z = attacker.z;
          defender.y = 32;
        }
      }
    }

    // Ice Shatter mechanic: heavy/skill hits break existing ice early for +18 bonus damage!
    if (defender.frozenTimer > 0 && !opts.isFreezeCast && (opts.heavy || opts.isSkill)) {
      defender.frozenTimer = 0;
      defender.hp = Math.max(this.config.mode === 'practice' ? 1 : 0, defender.hp - 18);
      this.statsOf(attacker.id).damageDealt += 18;
      this.vfxList.push({ kind: 'ice_shatter', x: defender.x, y: defender.z - 32, facing: attacker.facing, color: '#7DD3FC', life: 0.34, maxLife: 0.34 });
      this.spawnRing(defender.x, defender.z - 26, '#38BDF8', 165);
      sound.freezeDingDong();
      this.spawnFloat(defender.x, defender.z - 126, '❄️ 碎冰爆裂 +18!', '#7DD3FC', 18, true);
    }

    // Interrupting chewing bubblegum pops the bubble right onto their face!!
    if (defender.state === 'chewing') {
      defender.gumProgress = 0;
      defender.gumSplatTimer = 1.8;
      this.statsOf(defender.id).gumSplats += 1;
      attacker.chakra = Math.min(MAX_CHAKRA, attacker.chakra + 0.5);
      sound.gumPop(true);
      this.spawnRing(defender.x + defender.facing * 20, defender.z - 42, '#F472B6', 80);
      this.spawnFloat(defender.x, defender.z - 114, '啪!! 口香糖炸糊脸了!!', '#EC4899', 19, true);
    }

    // Cow cat quirky code (balanced: 18% chance, 11s ICD)
    if (
      defender.breed.id === 'cow' &&
      !opts.isUlt &&
      defender.cowPanicCd <= 0 &&
      defender.state !== 'bitten' &&
      Math.random() < 0.18
    ) {
      defender.cowPanicCd = 11.0;
      defender.invulnTimer = 0.42;
      defender.vx = -attacker.facing * 360;
      defender.vz = (defender.z > (FLOOR_Z_MIN + FLOOR_Z_MAX) / 2 ? -1 : 1) * 240;
      defender.vy = 200;
      sound.glitch();
      this.spawnSmoke(defender.x, defender.z - 25, 6);
      this.spawnFloat(defender.x, defender.z - 92, '3AM_ZOOMIES! 抽风闪避!', '#6366F1', 17, true);
      return;
    }

    // Stat scaling + Arena Buffs/Debuffs + Dedicated Cat Passives!
    let atkMult = 0.78 + attacker.breed.stats.atk / 145;
    if (this.arena.id === 'kitchen_counter') atkMult *= 1.15;
    if (attacker.atkBuffTimer > 0) atkMult *= 1.25;
    if (attacker.superArmorTimer > 0) atkMult *= 1.22; // Warrior Super Armor Scroll ATK surge!
    // Maine Coon Passive 【百兽威压】: +12% dmg vs target >65% HP!
    if (attacker.breed.id === 'mainecoon' && defender.hp > defender.maxHp * 0.65) {
      atkMult *= 1.12;
    }
    // Tabby Passive 【田园武魂】: +16% ATK for 3.5s after Substitution!
    if (attacker.tabbySubBuffTimer > 0) {
      atkMult *= 1.16;
    }
    // Pharaoh Cat Passive 【法老神佑】: +12% DMG & +20 stamina against stunned/bitten/pinned targets!
    if (
      attacker.breed.id === 'sphynx' &&
      (defender.state === 'stun' || defender.state === 'bitten')
    ) {
      atkMult *= 1.12;
      attacker.stamina = Math.min(attacker.maxStamina, attacker.stamina + 20);
    }
    // Calico Passive 【三色基因轮转】: Orange Soul -> +12% ATK!
    if (attacker.breed.id === 'calico' && attacker.calicoSoul === 0) {
      atkMult *= 1.12;
    }
    // Siamese Passive 【挖煤黑化】: up to +14% ATK as coat darkens!
    if (attacker.breed.id === 'siamese' && attacker.coalHeat > 0) {
      atkMult *= 1 + attacker.coalHeat * 0.14;
    }
    // Black Cat Passive 【夜幕厄运】: +9% ATK under 70% HP or >=3 combo!
    if (attacker.breed.id === 'blackcat' && (attacker.hp < attacker.maxHp * 0.7 || attacker.comboLanded >= 3)) {
      atkMult *= 1.09;
    }
    // Bengal Cat Passive 【猎手血统】: +13% ATK vs airborne or grabbed targets!
    if (attacker.breed.id === 'bengal' && (defender.y > 8 || defender.grabbedTimer > 0 || opts.isGrab)) {
      atkMult *= 1.13;
    }
    // Arcade Streak Heroic ATK Perk for P1 (+4% per streak, capped at +20%)!
    if (this.config.mode === 'arcade' && attacker.id === 1 && this.arcadeStreak > 0) {
      atkMult *= 1 + Math.min(0.2, this.arcadeStreak * 0.04);
    }

    let defMult = 1 - defender.breed.stats.def * 0.0016;
    // Warrior Super Armor Scroll grants 30% damage reduction against non-grab hits!
    if (defender.superArmorTimer > 0 && !opts.isGrab) defMult *= 0.7;
    // Maine Coon heavy hits ignore box shield!
    const shieldApplies = defender.shieldTimer > 0 && !(attacker.breed.id === 'mainecoon' && opts.heavy);
    if (shieldApplies) defMult *= 0.7;
    if (defender.vulnTimer > 0) defMult *= 1.25;

    let dmg = Math.round(opts.damage * atkMult * defMult);

    // Global skill & fusion-combo damage nerf (0.45x) + moderate ult trim (0.70x) so rounds have rich neutral & 7s PA pacing!
    if ((opts.isSkill || opts.isComboSkill || attacker.actionKind === 'combo_skill') && !opts.isUlt && !opts.isPA) {
      dmg = Math.round(dmg * 0.45);
    } else if (opts.isUlt) {
      dmg = Math.round(dmg * 0.70);
    }

    // Orange cat overclock guaranteed crit OR Winter Snow 22% Frost Crit BUFF!
    let isCrit = false;
    let frostCrit = false;
    if (attacker.overclockCrit) {
      attacker.overclockCrit = false;
      dmg = Math.round(dmg * 1.38);
      isCrit = true;
    } else if (attacker.breed.id === 'siamese' && attacker.coalHeat >= 0.99 && !opts.isUlt) {
      // Full Siamese Coal Overload crit + soot slow!
      attacker.coalHeat = 0.25;
      dmg = Math.round(dmg * 1.32);
      defender.slowTimer = Math.max(defender.slowTimer, 1.8);
      isCrit = true;
      this.spawnFloat(defender.x, defender.z - 122, '🖤 焦炭满黑暴击! 糊煤减速!', '#F59E0B', 17, true);
    } else if (this.arena.id === 'winter_snow' && opts.heavy && Math.random() < 0.22) {
      dmg = Math.round(dmg * 1.35);
      isCrit = true;
      frostCrit = true;
    }

    // Orange Cat Passive 【九层肥膘】: single hit > 140 dmg reduced by 15%!
    if (defender.breed.id === 'orange' && dmg > 140) {
      dmg = Math.round(dmg * 0.85);
      this.spawnFloat(defender.x, defender.z - 118, '🛡 九层肥膘减伤 -15%', '#D97706', 14, true);
    }
    // British Shorthair Passive 【贵族圆脸盾】: auto plush shield reduces 30% of heavy hit!
    if (defender.breed.id === 'british' && defender.britishShieldUp && dmg > 75 && !opts.isGrab) {
      defender.britishShieldUp = false;
      defender.britishShieldCd = 12.0;
      dmg = Math.round(dmg * 0.7);
      this.spawnFloat(defender.x, defender.z - 122, '🎩 贵族圆脸盾 -30%!', '#38BDF8', 15, true);
    }
    // Bengal Cat Passive 【猎手血统】: skill hits refund 0.8s dash CD for fierce chase!
    if (attacker.breed.id === 'bengal' && opts.isSkill) {
      attacker.cdDash = Math.max(0, attacker.cdDash - 0.8);
    }

    defender.hp = Math.max(this.config.mode === 'practice' ? 1 : 0, defender.hp - dmg);
    defender.hitFlash = 1;
    defender.hitJitter = isCrit || opts.heavy ? 1.0 : 0.6;
    defender.scaleX = opts.heavy || isCrit ? 0.68 : 0.76;
    defender.scaleY = opts.heavy || isCrit ? 1.34 : 1.26;
    this.statsOf(attacker.id).damageDealt += dmg;

    // Normal PA hits are stamina-neutral so 10s steady loops NEVER stall on exhaustion!
    if (opts.isPA) {
      attacker.stamina = Math.min(attacker.maxStamina, attacker.stamina + 1.6);
    }
    // Ragdoll Passive 【仙女蓄电】: ranged skill hits restore +15 stamina!
    if (attacker.breed.id === 'ragdoll' && opts.isRangedSkill) {
      attacker.stamina = Math.min(attacker.maxStamina, attacker.stamina + 15);
    }
    // Siamese Code 【话痨念经协议】: skill hits restore +12 stamina & taking hits darkens coat!
    if (attacker.breed.id === 'siamese' && opts.isSkill) {
      attacker.stamina = Math.min(attacker.maxStamina, attacker.stamina + 12);
    }
    if (defender.breed.id === 'siamese') {
      this.addSiameseCoal(defender, 0.13);
    }
    // Munchkin Passive 【腿长内存溢出】: taking a hit can trigger 2.4s low-friction chassis drift (8s ICD)!
    if (defender.breed.id === 'munchkin' && defender.munchkinUnderflowCd <= 0 && !opts.isUlt) {
      defender.munchkinUnderflowCd = 8.0;
      defender.liquidTimer = Math.max(defender.liquidTimer, 2.4);
      this.spawnFloat(defender.x, defender.z - 102, '🐥 LegLength.underflow() 底盘漂移!', '#F59E0B', 15, true);
    }
    // Black Cat Passive 【夜幕厄运】: every 4 hits stacks Curse Mark -> dark thunder burst!
    if (attacker.breed.id === 'blackcat' && !opts.isUlt) {
      defender.curseMarks += 1;
      if (defender.curseMarks >= 4) {
        defender.curseMarks = 0;
        const curseDmg = 42;
        defender.hp = Math.max(this.config.mode === 'practice' ? 1 : 0, defender.hp - curseDmg);
        this.statsOf(attacker.id).damageDealt += curseDmg;
        sound.glitch();
        this.spawnRing(defender.x, defender.z - 28, '#7C3AED', 118);
        this.spawnFloat(defender.x, defender.z - 126, `🌑 4层厄运引爆!! -${curseDmg}`, '#A855F7', 18, true);
      }
    }

    // NARUTO MOBILE 蹭豆 SYSTEM:
    // - Landing Skill 1 / 2 / 3 reliably grants +1.0 奥义豆 once per skill cast!
    // - If a delayed skill hits during/right after Ultimate -> "🔥 奥义蹭豆成功!! +1豆"!
    if (opts.isSkill) {
      let grantNow = false;
      if (opts.castGroupId !== undefined) {
        if (!this.grantedCastGroups.has(opts.castGroupId)) {
          this.grantedCastGroups.add(opts.castGroupId);
          grantNow = true;
        }
      } else if (!attacker.skillChakraGranted) {
        attacker.skillChakraGranted = true;
        grantNow = true;
      }

      if (grantNow) {
        const ckBoost = (this.arena.id === 'midnight_alley' ? 1.2 : 1.0) * (this.config.mode === 'chaos' ? 1.8 : 1.0);
        const tabbyBonus = attacker.tabbySubBuffTimer > 0 ? 0.5 : 0;
        const gained = (1.0 + tabbyBonus) * ckBoost;
        attacker.chakra = Math.min(MAX_CHAKRA, attacker.chakra + gained);
        this.statsOf(attacker.id).beansFarmed += 1;
        const isUltCengDou = attacker.recentUltTimer > 0;
        this.spawnFloat(
          attacker.x,
          attacker.z - 112,
          isUltCengDou ? '🔥 奥义蹭豆成功!! +1豆' : tabbyBonus > 0 ? '⚡ 技能蹭豆 +1.5豆!' : '⚡ 技能蹭豆 +1豆!',
          '#FACC15',
          isUltCengDou ? 19 : 16,
          true,
        );
      }
      defender.chakra = Math.min(MAX_CHAKRA, defender.chakra + 0.28);
    } else if (!opts.isUlt) {
      // Normal attacks give small chakra nibble
      const ckBoost = (this.arena.id === 'midnight_alley' ? 1.2 : 1.0) * (this.config.mode === 'chaos' ? 1.8 : 1.0);
      attacker.chakra = Math.min(MAX_CHAKRA, attacker.chakra + 0.14 * ckBoost);
      defender.chakra = Math.min(MAX_CHAKRA, defender.chakra + 0.18 * (this.config.mode === 'chaos' ? 1.5 : 1.0));
    }
    if (frostCrit) {
      this.spawnRing(defender.x, defender.z - 28, '#38BDF8', 76);
      this.spawnFloat(defender.x, defender.z - 122, '❄ 极寒暴击!', '#38BDF8', 17, true);
    }

    // Combo tracking
    attacker.comboLanded += 1;
    attacker.comboLandedTimer = 2.1;
    if (attacker.comboLanded > this.statsOf(attacker.id).maxCombo) {
      this.statsOf(attacker.id).maxCombo = attacker.comboLanded;
    }
    defender.comboTakenHits += 1;
    defender.comboTakenDamage += dmg;
    defender.comboTakenReset = 2.4;

    // Patch: while(stun) knead() — drain stamina & heal when hitting stunned/bitten foe!
    if (
      attacker.patch.id === 'knead_drain' &&
      (defender.state === 'bitten' || defender.state === 'stun')
    ) {
      defender.stamina = Math.max(0, defender.stamina - 12);
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + 38);
      this.spawnFloat(attacker.x, attacker.z - 98, '疯狂踩奶! +38HP', '#14B8A6', 15, true);
    }

    // Maine Coon innate Gravity.push near arena edge (respecting active arena size)!
    let extraKnockX = opts.knockX;
    if (
      attacker.breed.id === 'mainecoon' &&
      (defender.x < this.arenaXMin + 150 || defender.x > this.arenaXMax - 150)
    ) {
      extraKnockX *= 1.45;
      this.spawnFloat(defender.x, defender.z - 110, 'Gravity.push() 推下桌!', '#DC2626', 16, true);
    }

    // Calico innate code: CalicoMood.flip() — once per round when HP first drops <= 50%, snap & push back close foe!
    if (
      defender.breed.id === 'calico' &&
      !defender.calicoFlipUsed &&
      !opts.isUlt &&
      defender.hp > 0 &&
      defender.hp <= defender.maxHp * 0.5
    ) {
      defender.calicoFlipUsed = true;
      defender.invulnTimer = Math.max(defender.invulnTimer, 0.55);
      defender.chakra = Math.min(MAX_CHAKRA, defender.chakra + 0.4);
      sound.hiss();
      this.spawnRing(defender.x, defender.z - 24, '#F59E0B', 130);
      this.spawnFloat(defender.x, defender.z - 112, 'CalicoMood.flip() 三花翻脸炸毛!! +0.4豆', '#F59E0B', 17, true);
      if (Math.hypot(attacker.x - defender.x, (attacker.z - defender.z) * 1.4) < 160) {
        const pushDir = attacker.x >= defender.x ? 1 : -1;
        attacker.vx = pushDir * 360;
        attacker.vy = 220;
        attacker.state = 'hurt';
        attacker.stateTimer = 0.42;
      }
      return;
    }

    // Patch: cucumber_jump escape when combo damage exceeds 20% HP!
    if (
      defender.patch.id === 'cucumber_jump' &&
      !defender.cucumberUsed &&
      !opts.isUlt &&
      defender.comboTakenDamage >= defender.maxHp * 0.2 &&
      defender.hp > 0
    ) {
      defender.cucumberUsed = true;
      defender.bittenBySummonId = null;
      defender.state = 'idle';
      defender.invulnTimer = 0.9;
      defender.vy = 660;
      defender.vx = -attacker.facing * 260;
      sound.cucumberBoing();
      this.hazards.push({
        id: this.nextId++,
        kind: 'cucumber',
        x: defender.x,
        y: 0,
        z: defender.z,
        vx: 0,
        life: 6,
        triggered: false,
      });
      this.spawnFloat(defender.x, defender.z - 95, 'if(hurt) jump(999) 卧槽黄瓜!!', '#22C55E', 18, true);
      return;
    }

    // Apply hitstun / launch unless defender has super armor (True Grabs bypass super armor!)
    if ((defender.superArmorTimer <= 0 || opts.isGrab) && defender.state !== 'bitten') {
      const orangeStunCut = defender.breed.id === 'orange' ? 0.82 : 1;
      defender.vx = extraKnockX * (isCrit ? 1.3 : 1);
      if (opts.launchY > 0 || defender.y > 0) {
        defender.vy = Math.max(opts.launchY, 210);
      }

      // Authentic Naruto Rule: Final hit of Ultimate ALWAYS triggers knockdown protection (cannot chain skills after Ult!)
      if (opts.isUltFinal) {
        defender.state = 'knockdown';
        defender.stateTimer = 0.95;
        defender.invulnTimer = 1.45;
        defender.comboTakenHits = 0;
        defender.comboTakenDamage = 0;
        defender.comboTakenDuration = 0;
        defender.grabbedTimer = 0;
        defender.grabKind = 'none';
        defender.vy = 380;
        defender.vx = attacker.facing * 420;
        this.spawnFloat(defender.x, defender.z - 102, '奥义倒地保护!', '#FACC15', 16);
      } else if (
        (defender.comboTakenDuration >= 7.1 ||
          defender.comboTakenHits >= 34 ||
          defender.comboTakenDamage >= defender.maxHp * 0.46) &&
        !opts.isUlt
      ) {
        // 7-Second Stable Naruto Yellow-Bar Knockdown Protection!
        defender.state = 'knockdown';
        defender.stateTimer = 0.85;
        defender.invulnTimer = 1.3;
        defender.comboTakenHits = 0;
        defender.comboTakenDamage = 0;
        defender.comboTakenDuration = 0;
        defender.grabbedTimer = 0;
        defender.grabKind = 'none';
        defender.vy = 330;
        defender.vx = attacker.facing * 320;
        this.spawnFloat(defender.x, defender.z - 102, '黄条倒地保护!', '#FACC15', 16);
      } else if (activeGrabKind !== 'none' && !opts.isUltFinal && defender.hp > 0) {
        // Hold visibly locked in typed restraint animation -> distinct release!
        defender.state = 'stun';
        defender.stateTimer = defender.grabbedTimer;
        defender.vx = 0;
        defender.vz = 0;
        defender.vy = 0;
      } else {
        defender.state = 'hurt';
        defender.stateTimer = opts.stun * orangeStunCut;
        if (opts.isPA) {
          defender.vy = Math.max(opts.launchY, defender.y > 4 ? 320 : 120);
        }
      }
    }

    // Tiered Hit-Feel Juice: shorter crisp hit-stop on PA so 10s loops stay snappy!
    const isLargeHit = isCrit || Boolean(opts.isUlt);
    const isMedHit = opts.heavy || Boolean(opts.isSkill);
    sound.hit(isMedHit, isLargeHit);
    if (this.hitStopTimer <= 0.01) {
      this.hitStopTimer = opts.isPA
        ? (opts.heavy ? 0.048 : 0.025)
        : (isLargeHit ? 0.11 : isMedHit ? 0.082 : 0.044);
    }
    this.addTrauma(isLargeHit ? 0.82 : isMedHit ? 0.54 : 0.25);
    if (this.shakeEnabled && (isMedHit || isLargeHit)) {
      this.hitZoom = Math.max(this.hitZoom, isLargeHit ? 0.068 : 0.038);
    }

    const hitX = (attacker.x + defender.x) * 0.5 + (defender.x - attacker.x) * 0.22;
    const hitY = defender.z - defender.y - 34;
    const strikeDir = defender.x >= attacker.x ? 1 : -1;
    this.vfxList.push({
      kind: 'impact_star',
      x: hitX,
      y: hitY,
      facing: strikeDir,
      color: isLargeHit ? '#EF4444' : isMedHit ? '#FACC15' : '#FFFFFF',
      life: isLargeHit ? 0.22 : isMedHit ? 0.18 : 0.13,
      maxLife: isLargeHit ? 0.22 : isMedHit ? 0.18 : 0.13,
      angle: Math.random() * Math.PI,
    });
    this.spawnHitSparks(hitX, hitY, strikeDir, isLargeHit ? 16 : isMedHit ? 11 : 6, isLargeHit ? '#F97316' : '#FEF08A');
    this.spawnCodeBurst(
      hitX,
      hitY,
      strikeDir,
      isLargeHit ? 8 : isMedHit ? 5 : 2,
      isLargeHit || isMedHit,
      defender.breed.id,
    );
    if (isMedHit) {
      this.spawnRing(defender.x, defender.z - defender.y - 24, isLargeHit ? '#EF4444' : '#FACC15', isLargeHit ? 135 : 95);
    }
    this.spawnFurParticles(
      defender.x,
      defender.z - defender.y - 28,
      defender.loadout.appearance.primaryColor,
      isLargeHit ? 16 : isMedHit ? 12 : 6,
    );
    const sfxWords = isLargeHit ? ['轰!!', '暴碎!!'] : isMedHit ? ['咚!', '砰!'] : ['啪!', '唰!'];
    if (isMedHit || Math.random() < 0.45) {
      this.spawnFloat(
        hitX + (Math.random() - 0.5) * 26,
        hitY - 22,
        sfxWords[Math.floor(Math.random() * sfxWords.length)],
        isLargeHit ? '#FEF08A' : '#FFFFFF',
        isLargeHit ? 24 : isMedHit ? 20 : 16,
      );
    }
    this.spawnFloat(
      defender.x + (Math.random() - 0.5) * 28,
      defender.z - defender.y - 68,
      isCrit ? `暴击 -${dmg}!!` : `-${dmg}`,
      isCrit ? '#EF4444' : opts.heavy ? '#F97316' : '#FFFFFF',
      isCrit ? 28 : opts.heavy ? 23 : 18,
    );
    if (opts.tag) {
      this.spawnFloat(defender.x, defender.z - defender.y - 100, opts.tag, '#FACC15', 18, true);
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const foe = p.owner === 1 ? this.p2 : this.p1;
      const attacker = p.owner === 1 ? this.p1 : this.p2;

      // Straight-line elemental orbs (ZERO auto-aim/homing! Gentle bobbing on water bubble)
      if (p.kind === 'bubble_homing') {
        p.y = 36 + Math.sin(this.time * 8) * 6;
      }

      // 1. 三花 技1: Boomerang Folding Fan (flies out, decelerates, REVERSES & returns pulling enemy back!)
      if (p.kind === 'boomerang_fan') {
        p.rot += dt * 22;
        if (!p.returning) {
          const dir = Math.sign(p.vx || attacker.facing);
          p.vx -= dir * 1350 * dt;
          if (Math.sign(p.vx) !== dir || Math.abs(p.vx) < 90) {
            p.returning = true;
            p.tickTimer = 0; // allow second hit on return!
          }
        } else {
          const dx = attacker.x - p.x;
          const dz = attacker.z - p.z;
          const d = Math.hypot(dx, dz) || 1;
          p.vx = (dx / d) * 760;
          p.vz = (dz / d) * 460;
          if (d < 52) {
            this.projectiles.splice(i, 1);
            continue;
          }
        }
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.tickTimer = Math.max(0, (p.tickTimer ?? 0) - dt);
        if (p.tickTimer === 0 && Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.15) < p.radius + 36 && foe.invulnTimer <= 0) {
          p.tickTimer = 0.36;
          this.applyHit(attacker, foe, {
            damage: p.damage,
            knockX: p.returning ? Math.sign(attacker.x - foe.x) * 260 : p.knockX,
            launchY: p.returning ? 420 : 280,
            stun: p.stun,
            heavy: true,
            isSkill: true,
            isComboSkill: p.isComboSkill,
            isRangedSkill: true,
            castGroupId: p.castGroupId,
            tag: p.returning ? '🪭 回旋扇倒飞拉回!!' : '🪭 樱花回旋扇斩击!',
          });
        }
        if (p.life <= 0) this.projectiles.splice(i, 1);
        continue;
      }

      // 2. 三花 技2: Persistent 5s Explosive Talisman Landmine (detonates on proximity step!)
      if (p.kind === 'talisman_mine') {
        p.rot += dt * 4;
        const armed = p.life < 4.7;
        const triggered = armed && Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.2) < 88 && foe.invulnTimer <= 0;
        if (triggered || p.life <= 0.05) {
          sound.fireWhoosh();
          this.spawnRing(p.x, p.z, '#EF4444', 165);
          this.vfxList.push({ kind: 'sakura_vortex', x: p.x, y: p.z - 16, facing: 1, color: '#EC4899', life: 0.36, maxLife: 0.36 });
          if (Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.15) < p.radius + 25 && foe.invulnTimer <= 0) {
            this.applyHit(attacker, foe, {
              damage: p.damage,
              knockX: (foe.x >= p.x ? 1 : -1) * 195,
              launchY: p.launchY,
              stun: p.stun,
              heavy: true,
              isSkill: true,
              isComboSkill: p.isComboSkill,
              isRangedSkill: true,
              castGroupId: p.castGroupId,
              tag: '🏮 踩中起爆地雷符!! 轰飞!',
            });
          }
          this.projectiles.splice(i, 1);
        }
        continue;
      }

      // 3. 英短 技1: 4 Orbiting Royal Knight Swords (orbit owner for protection, then fire STRAIGHT along owner.facing!)
      if (p.kind === 'orbit_sword') {
        if ((p.orbitTimer ?? 0) > 0) {
          p.orbitTimer = Math.max(0, (p.orbitTimer ?? 0) - dt);
          p.orbitAngle = (p.orbitAngle ?? 0) + dt * 5.2;
          p.x = attacker.x + Math.cos(p.orbitAngle) * 76;
          p.z = attacker.z + Math.sin(p.orbitAngle) * 32;
          p.y = 42 + Math.sin(p.orbitAngle * 2) * 10;
          p.rot = attacker.facing > 0 ? 0 : Math.PI;
          // Close-range protective contact hit while orbiting
          if (Math.hypot(foe.x - p.x, foe.z - p.z) < 52 && foe.invulnTimer <= 0) {
            this.applyHit(attacker, foe, {
              damage: p.damage,
              knockX: attacker.facing * 120,
              launchY: 280,
              stun: 0.65,
              heavy: true,
              isSkill: true,
              isComboSkill: p.isComboSkill,
              castGroupId: p.castGroupId,
              tag: '⚔ 护体圣剑斩!',
            });
            this.projectiles.splice(i, 1);
            continue;
          }
          if (p.orbitTimer <= 0) {
            // Fire strictly straight in attacker.facing direction (ZERO auto-aim!)
            p.vx = attacker.facing * 920;
            p.vz = 0;
            p.rot = attacker.facing > 0 ? 0 : Math.PI;
            sound.swordRing();
          }
          continue;
        }
      }

      // 4. 黑猫 技1: Straight-Charging Exploding Shadow Cat Clone (ZERO homing!)
      if (p.kind === 'shadow_clone') {
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        const d = Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.15);
        if (d < 82 || p.life <= 0.05) {
          sound.glitch();
          this.spawnRing(p.x, p.z - 22, '#7C3AED', 185);
          this.spawnSmoke(p.x, p.z - 24, 8);
          this.addTrauma(0.5);
          if (Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.15) < 175 && foe.invulnTimer <= 0) {
            this.applyHit(attacker, foe, {
              damage: p.damage,
              knockX: Math.sign(foe.x - p.x || 1) * 190,
              launchY: p.launchY,
              stun: p.stun,
              heavy: true,
              isSkill: true,
              isComboSkill: p.isComboSkill,
              isRangedSkill: true,
              castGroupId: p.castGroupId,
              tag: '👻 暗影分身自爆·挂厄运!!',
            });
          }
          this.projectiles.splice(i, 1);
        }
        continue;
      }

      // 5. 黑猫 技2 (Persistent 1.4s Suction Black Hole) & 豹猫 1滑 (4s Venom Thorn Swamp)!
      if ((p.kind === 'black_hole' && !p.delay) || p.kind === 'venom_swamp') {
        p.rot += dt * 8;
        if (p.kind === 'black_hole' && Math.hypot(foe.x - p.x, foe.z - p.z) < 285 && foe.invulnTimer <= 0) {
          foe.x += (p.x - foe.x) * Math.min(1, dt * 4.8);
          foe.z += (p.z - foe.z) * Math.min(1, dt * 4.8);
        }
        p.tickTimer = (p.tickTimer ?? 0) - dt;
        if (p.tickTimer <= 0) {
          p.tickTimer = p.kind === 'black_hole' ? 0.34 : 0.62;
          const isFinal = p.kind === 'black_hole' && p.life < 0.36;
          if (Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.15) < p.radius && foe.invulnTimer <= 0) {
            if (p.kind === 'venom_swamp') {
              foe.slowTimer = Math.max(foe.slowTimer, 1.8);
              foe.vulnTimer = Math.max(foe.vulnTimer, 2.2);
            }
            this.applyHit(attacker, foe, {
              damage: isFinal ? 84 : p.damage,
              knockX: isFinal ? Math.sign(foe.x - p.x || 1) * 165 : Math.sign(p.x - foe.x) * 90,
              launchY: isFinal ? 460 : p.launchY,
              stun: p.stun,
              heavy: isFinal || p.kind === 'black_hole',
              isSkill: Boolean(p.grantsBean),
              isComboSkill: p.isComboSkill,
              isRangedSkill: Boolean(p.grantsBean),
              isGrab: isFinal,
              castGroupId: p.castGroupId,
              tag: p.kind === 'black_hole' ? (isFinal ? '🕳 黑洞奇点坍缩破霸!!' : '🕳 黑洞强引力吞噬!') : '☠️ 剧毒荆棘沼泽腐蚀!',
            });
          }
        }
        if (p.life <= 0) this.projectiles.splice(i, 1);
        continue;
      }

      // Persistent traveling / orbiting multi-hit elemental zones (海啸 / 青翠龙卷风 / 秘卷·巨型气旋)!
      if (p.kind === 'tsunami_wave' || p.kind === 'tornado_proj' || p.kind === 'scroll_cyclone') {
        if (p.kind === 'scroll_cyclone') {
          p.x += (attacker.x - p.x) * Math.min(1, dt * 6.5);
          p.z += (attacker.z - p.z) * Math.min(1, dt * 6.5);
        } else {
          p.x += p.vx * dt;
        }
        p.rot += dt * 16;
        p.tickTimer = (p.tickTimer ?? 0) - dt;
        if (p.tickTimer <= 0) {
          p.tickTimer = p.kind === 'scroll_cyclone' ? 0.44 : 0.28;
          const hitRad = p.radius;
          if (Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.1) < hitRad && foe.invulnTimer <= 0) {
            const pullX = p.kind === 'scroll_cyclone' || p.kind === 'tornado_proj' ? Math.sign(p.x - foe.x) * 210 : p.knockX;
            this.applyHit(attacker, foe, {
              damage: p.damage,
              knockX: pullX,
              launchY: p.launchY,
              stun: p.stun,
              heavy: true,
              isSkill: Boolean(p.grantsBean),
              isComboSkill: p.isComboSkill,
              isRangedSkill: Boolean(p.grantsBean),
              isGrab: p.isGrab,
              castGroupId: p.castGroupId,
              tag:
                p.kind === 'tsunami_wave'
                  ? '🌊 沧海海啸冲刷!!'
                  : p.kind === 'tornado_proj'
                    ? '🌪 青翠龙卷风卷飞!!'
                    : '🌪 秘卷·巨型气旋持续吸附!!',
            });
          }
        }
        if (p.life <= 0 || p.x < -120 || p.x > STAGE_W + 120) {
          this.projectiles.splice(i, 1);
        }
        continue;
      }

      p.x += p.vx * dt;
      p.z += p.vz * dt;
      if (p.kind === 'cup') {
        p.vy -= 900 * dt;
        p.y = Math.max(0, p.y + p.vy * dt);
        if (p.y === 0) p.vy = Math.abs(p.vy) * 0.45;
      } else if (p.kind === 'boulder_proj') {
        p.vy -= 620 * dt;
        p.y = Math.max(0, p.y + p.vy * dt);
        if (p.y === 0) {
          sound.rockSmash();
          p.vy = 180;
        }
      } else if (p.kind === 'duck_bomb') {
        p.vy -= 1050 * dt;
        p.y += p.vy * dt;
        if (p.y <= 0) {
          p.y = 0;
          sound.duckQuack();
          this.spawnRing(p.x, p.z, '#FACC15', 165);
          if (Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.2) < 165) {
            if (foe.dashPerfectWindow > 0) {
              this.triggerPerfectDodge(foe);
            } else if (foe.invulnTimer <= 0) {
              this.applyHit(attacker, foe, {
                damage: p.damage,
                knockX: p.knockX,
                launchY: p.launchY,
                stun: p.stun,
                heavy: true,
                isSkill: true,
                isComboSkill: p.isComboSkill,
                isRangedSkill: true,
                castGroupId: p.castGroupId,
                tag: '🦆 嘎嘎! 黄金巨鸭彩虹弹爆!',
              });
            }
          }
          p.bouncesLeft = (p.bouncesLeft ?? 1) - 1;
          if (p.bouncesLeft <= 0) {
            this.projectiles.splice(i, 1);
            continue;
          }
          p.vy = 320;
        }
      } else if (p.kind === 'coal_bomb') {
        p.vy -= 980 * dt;
        p.y += p.vy * dt;
        if (p.y <= 0) {
          p.y = 0;
          this.spawnRing(p.x, p.z, '#0EA5E9', 185);
          this.spawnSmoke(p.x, p.z - 16, 6);
          sound.hit(true);
          if (Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.2) < 185 && foe.invulnTimer <= 0) {
            foe.slowTimer = Math.max(foe.slowTimer, 2.2);
            foe.frostTimer = Math.max(foe.frostTimer, 2.2);
            this.applyHit(attacker, foe, {
              damage: p.damage,
              knockX: p.knockX,
              launchY: p.launchY,
              stun: p.stun,
              heavy: true,
              isSkill: true,
              isComboSkill: p.isComboSkill,
              isRangedSkill: true,
              castGroupId: p.castGroupId,
              tag: '❄️ 蓝焰煤球冰火炸裂!!',
            });
          }
          this.projectiles.splice(i, 1);
          continue;
        }
      }
      p.rot += dt * 14;

      // Sky-drop / Delayed Elemental Trap Zones (天雷 / 火山陨石 / 水牢 / 石棺 / 爆裂符 / 冰墙 / 星星流星 / 黑洞 / 圣剑 / 毒花)!
      if (
        p.kind === 'thunder_cloud' ||
        p.kind === 'pharaoh_coffin' ||
        p.kind === 'shadow_trap' ||
        p.kind === 'sky_thunder' ||
        p.kind === 'lava_meteor' ||
        p.kind === 'water_prison' ||
        p.kind === 'talisman_bomb' ||
        p.kind === 'ice_wall' ||
        p.kind === 'star_meteor' ||
        p.kind === 'black_hole' ||
        p.kind === 'royal_sword' ||
        p.kind === 'venom_flower'
      ) {
        // Black hole smoothly sucks enemy inward during countdown!
        if (p.kind === 'black_hole' && Math.hypot(foe.x - p.x, foe.z - p.z) < 260 && foe.invulnTimer <= 0) {
          foe.x += (p.x - foe.x) * Math.min(1, dt * 4.5);
          foe.z += (p.z - foe.z) * Math.min(1, dt * 4.5);
        }
        p.delay = Math.max(0, (p.delay ?? 0) - dt);
        if (p.delay === 0) {
          this.spawnRing(p.x, p.z, p.color, p.radius + 35);
          if (p.kind === 'sky_thunder') {
            sound.thunderCrack();
            this.vfxList.push({ kind: 'lightning_bolt', x: p.x, y: p.z, facing: 1, color: p.color, life: 0.34, maxLife: 0.34 });
            this.addTrauma(0.5);
          } else if (p.kind === 'lava_meteor') {
            sound.fireWhoosh();
            this.vfxList.push({ kind: 'magma_pillar', x: p.x, y: p.z + 4, facing: 1, color: '#EA580C', life: 0.45, maxLife: 0.45 });
            this.addTrauma(0.7);
          } else if (p.kind === 'ice_wall') {
            sound.freezeDingDong();
            this.vfxList.push({ kind: 'frost_pillar', x: p.x, y: p.z + 6, facing: 1, color: '#38BDF8', life: 0.56, maxLife: 0.56 });
          } else if (p.kind === 'royal_sword') {
            sound.swordRing();
            this.addTrauma(0.42);
          } else if (p.kind === 'pharaoh_coffin') {
            sound.gong();
            this.addTrauma(0.65);
          } else {
            sound.hit(true);
            this.addTrauma(0.48);
          }

          if (Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.15) < p.radius + 32) {
            if (foe.dashPerfectWindow > 0) {
              this.triggerPerfectDodge(foe);
            } else if (foe.invulnTimer <= 0) {
              if (p.kind === 'ice_wall') {
                foe.frozenTimer = Math.max(foe.frozenTimer, 1.15);
                foe.frostTimer = Math.max(foe.frostTimer, 2.8);
              }
              if (p.kind === 'venom_flower') {
                foe.vulnTimer = Math.max(foe.vulnTimer, 3.2);
                foe.slowTimer = Math.max(foe.slowTimer, 2.2);
              }
              const tagMap: Record<string, string> = {
                pharaoh_coffin: '⚱ 法老石棺【破霸体封印】砸落!!',
                shadow_trap: '🌑 厄运黑爪【破霸体】破土!!',
                sky_thunder: '⚡ 九天天雷直劈麻痹!!',
                lava_meteor: '☄️ 火山陨石轰爆浮空!!',
                water_prison: '🫧 水牢泡泡【破霸体困杀】!!',
                talisman_bomb: '🏮 爆裂符咒樱花焰爆!!',
                ice_wall: '🧊 绝对零度冰墙冻僵!!',
                star_meteor: '🌟 星星糖流星砸飞!!',
                black_hole: '🕳 暗影黑洞引力绞杀!!',
                royal_sword: '⚔ 皇家圣光剑定身齐刺!!',
                venom_flower: '☠️ 猛毒荆棘缠绕破防!!',
                thunder_cloud: '⚡ 雷云天雷落劈!!',
              };
              this.applyHit(attacker, foe, {
                damage: p.damage,
                knockX: p.knockX,
                launchY: p.launchY,
                stun: p.stun,
                heavy: true,
                isSkill: Boolean(p.grantsBean),
                isComboSkill: p.isComboSkill,
                isRangedSkill: Boolean(p.grantsBean),
                isGrab: p.isGrab,
                grabKind: p.grabKind,
                castGroupId: p.castGroupId,
                tag: tagMap[p.kind] ?? '元素爆发!!',
              });
              if ((p.kind === 'pharaoh_coffin' || p.kind === 'water_prison' || p.kind === 'royal_sword') && foe.state !== 'knockdown') {
                foe.state = 'stun';
                foe.stateTimer = Math.max(foe.stateTimer, 0.85);
              }
            }
          }
          this.projectiles.splice(i, 1);
        }
        continue;
      }

      // Liquid cat & ultra-low Munchkin chassis duck under linear projectiles!
      const isLowChassis = foe.liquidTimer > 0 || (foe.breed.id === 'munchkin' && p.y > 28 && p.kind !== 'coal_bomb' && p.kind !== 'duck_bomb' && p.kind !== 'boulder_proj');
      const hitZ = isLowChassis ? 28 : 66;
      const hitR = isLowChassis ? p.radius + 16 : p.radius + 42;
      if (
        Math.abs(p.x - foe.x) < hitR &&
        Math.abs(p.z - foe.z) < hitZ &&
        Math.abs(p.y - (foe.y + 26)) < 64
      ) {
        if (foe.dashPerfectWindow > 0) {
          this.triggerPerfectDodge(foe);
          this.projectiles.splice(i, 1);
          continue;
        }
        if (foe.invulnTimer > 0) continue;
        if (p.kind === 'hairball' || p.kind === 'lucky_coin' || p.kind === 'coal_bomb' || p.kind === 'ice_shard') {
          foe.slowTimer = Math.max(foe.slowTimer, 1.9);
          if (p.kind === 'ice_shard') foe.frostTimer = Math.max(foe.frostTimer, 2.2);
        }
        this.applyHit(attacker, foe, {
          damage: p.damage,
          knockX: p.knockX,
          launchY: p.launchY,
          stun: p.stun,
          heavy: p.kind !== 'mini_hairball' && p.kind !== 'mini_coin',
          isPA: p.kind === 'mini_hairball' || p.kind === 'mini_coin',
          isSkill: Boolean(p.grantsBean),
          isComboSkill: p.isComboSkill,
          isRangedSkill: Boolean(p.grantsBean),
          isGrab: p.isGrab,
          grabKind: p.grabKind,
          castGroupId: p.castGroupId,
            tag:
              p.kind === 'pharaoh_beam'
                ? '☀️ 荷鲁斯石化定身!'
                : p.kind === 'water_beam'
                  ? '🌊 高压喷水炮冲飞!'
                  : p.kind === 'bubble_homing'
                    ? '🫧 水牢泡泡包裹【破霸体抓取】!!'
                    : p.kind === 'orbit_sword'
                      ? '⚔ 皇家御剑飞刺穿透!'
                      : p.kind === 'tea_stream'
                        ? '☕ 滚烫红茶喷射烫伤!'
                        : p.kind === 'boulder_proj'
                          ? '🪨 巨岩崩山砸飞!'
                          : p.kind === 'ball_lightning'
                            ? '⚡ 球形高压闪电爆电!'
                            : p.kind === 'ice_shard'
                              ? '❄️ 极寒冰锥减速!'
                              : p.kind === 'ghost_fire'
                                ? '🔮 幽冥鬼火追踪爆裂!'
                                : p.kind === 'wind_claw'
                                  ? '🌪 真空月牙风刃!'
                                  : p.kind === 'shadow_star'
                                    ? '🌑 翡翠暗影月刃!'
                                    : p.kind === 'lucky_coin'
                                      ? '🪙 招财金币减速!'
                                      : p.kind === 'cup'
                                        ? '杯子砸头!'
                                        : undefined,
        });
        if (p.kind === 'pharaoh_beam' && foe.state !== 'knockdown') {
          foe.state = 'stun';
          foe.stateTimer = 1.1;
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.life <= 0 || p.x < -80 || p.x > STAGE_W + 80) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateSummons(dt: number): void {
    for (let i = this.summons.length - 1; i >= 0; i--) {
      const s = this.summons[i];
      const owner = s.owner === 1 ? this.p1 : this.p2;
      const foe = s.owner === 1 ? this.p2 : this.p1;
      s.life -= dt;
      s.timer += dt;

      if (s.kind === 'dayun_truck') {
        if (s.state === 'seal') {
          // Buffed tempo check: faster 0.42s full-X highway warning lane!
          if (s.timer >= 0.42) {
            s.state = 'active';
            this.addTrauma(0.35);
          }
        } else if (s.state === 'active') {
          s.x += s.vx * dt;
          if (Math.random() < 0.65) {
            this.spawnSmoke(s.x - s.facing * 120, s.z - 14, 1);
          }
          // BIG Y-AXIS & Z-AXIS BUFFED Dayun Heavy Truck (double-lane crushing wall + catches jumpers!)
          if (
            !s.hitTargets.has(foe.id) &&
            Math.abs(foe.x - s.x) < 175 &&
            Math.abs(foe.z - s.z) < 138 &&
            foe.y < 285
          ) {
            if (foe.dashPerfectWindow > 0) {
              s.hitTargets.add(foe.id);
              this.triggerPerfectDodge(foe, '⚡ 极限瞬步躲过百吨大运!! +0.5豆!');
            } else if (foe.invulnTimer <= 0) {
              s.hitTargets.add(foe.id);
              this.statsOf(owner.id).summonHits += 1;
              foe.pancakeTimer = 3.2; // Squashed flat into a Cat Pancake (压成猫饼)!
              this.addTrauma(0.92);
              this.hitStopTimer = Math.max(this.hitStopTimer, 0.13);
              this.spawnRing(foe.x, foe.z - 30, '#EF4444', 225);
              this.applyHit(owner, foe, {
                damage: 270,
                knockX: s.facing * 640,
                launchY: 660,
                stun: 1.4,
                heavy: true,
                isGrab: true,
                tag: '🚛 大Y轴百吨大运!! 直接撞成扁平猫饼!!',
              });
            }
          }
          if ((s.facing > 0 && s.x > STAGE_W + 240) || (s.facing < 0 && s.x < -240)) {
            s.life = 0;
          }
        }
      } else if (s.kind === 'dog_bite') {
        if (s.state === 'active') {
          // Buffed fast homing charge toward opponent!
          const dx = foe.x - s.x;
          const dz = foe.z - s.z;
          const d = Math.hypot(dx, dz) || 1;
          s.x += (dx / d) * 680 * dt;
          s.z += (dz / d) * 420 * dt;
          s.facing = dx >= 0 ? 1 : -1;

          if (Math.abs(foe.x - s.x) < 80 && Math.abs(foe.z - s.z) < 58 && foe.y < 95 && foe.invulnTimer <= 0) {
            // CHOMP!! Buffed 2.8s hard lockdown!
            s.state = 'biting';
            s.life = 2.8;
            s.biteTick = 0;
            this.statsOf(owner.id).summonHits += 1;
            foe.state = 'bitten';
            foe.bittenBySummonId = s.id;
            foe.slowTimer = Math.max(foe.slowTimer, 3.6);
            foe.y = 0;
            foe.vy = 0;
            foe.vx = 0;
            foe.vz = 0;
            sound.dogBark();
            this.addTrauma(0.55);
            this.spawnFloat(foe.x, foe.z - 98, '🐕 咬住啦!! 布鲁斯大旋风甩头!!', '#D97706', 21, true);
          }
        } else if (s.state === 'biting') {
          // Bruce Tornado head-thrash! Dog spins in a cyclone whipping the cat back and forth!
          s.x = foe.x;
          s.z = foe.z + 4;
          s.biteTick -= dt;
          if (Math.random() < 0.45) {
            this.spawnDust(foe.x + (Math.random() - 0.5) * 70, foe.z, 1);
          }
          if (s.biteTick <= 0) {
            s.biteTick = 0.4;
            const dmg = 58;
            foe.hp = Math.max(0, foe.hp - dmg);
            this.statsOf(owner.id).damageDealt += dmg;
            foe.hitFlash = 0.7;
            sound.hit(false);
            this.addTrauma(0.2);
            this.spawnRing(foe.x, foe.z - 24, '#F59E0B', 95);
            this.spawnFurParticles(foe.x, foe.z - 26, foe.loadout.appearance.primaryColor, 6);
            this.spawnFloat(foe.x, foe.z - 78, `🌪 布鲁斯甩头! -${dmg}`, '#F59E0B', 18);
          }
        }
      } else if (s.kind === 'roomba') {
        s.x += s.vx * dt;
        s.z += (foe.z - s.z) * Math.min(1, dt * 4.8);
        s.biteTick -= dt;
        if (
          s.biteTick <= 0 &&
          Math.abs(foe.x - s.x) < 92 &&
          Math.abs(foe.z - s.z) < 68 &&
          foe.y < 110 &&
          foe.invulnTimer <= 0
        ) {
          s.biteTick = 0.28;
          this.statsOf(owner.id).summonHits += 1;
          this.applyHit(owner, foe, {
            damage: 96,
            knockX: s.facing * 410,
            launchY: 380,
            stun: 0.85,
            heavy: true,
            isGrab: true,
            tag: '🤖 双联涡轮扫地机破霸体壁咚!!',
          });
        }
      } else if (s.kind === 'box_drop') {
        if (s.y > 0) {
          s.y = Math.max(0, s.y - 980 * dt);
          if (s.y === 0) {
            this.spawnRing(s.x, s.z, '#A16207', 195);
            this.addTrauma(0.62);
            sound.hit(true);
            if (!s.hitTargets.has(foe.id) && Math.hypot(foe.x - s.x, (foe.z - s.z) * 1.2) < 185) {
              s.hitTargets.add(foe.id);
              this.statsOf(owner.id).summonHits += 1;
              foe.boxTrappedTimer = 3.0;
              this.applyHit(owner, foe, {
                damage: 125,
                knockX: 0,
                launchY: 240,
                stun: 2.2,
                heavy: true,
                isGrab: true,
                tag: '📦 重型快递套头盲盒! 破霸体晕 2.2s!',
              });
              if (foe.state !== 'knockdown') {
                foe.state = 'stun';
                foe.stateTimer = 2.2;
              }
            }
            this.hazards.push({
              id: this.nextId++,
              kind: 'box',
              x: s.x,
              y: 0,
              z: s.z,
              vx: 0,
              life: 12,
              triggered: false,
            });
            s.life = 0;
          }
        }
      } else if (s.kind === 'cucumber_rain') {
        if (s.y > 0) {
          s.y = Math.max(0, s.y - 1040 * dt);
          if (s.y === 0) {
            sound.cucumberBoing();
            this.spawnRing(s.x, s.z, '#16A34A', 155);
            this.addTrauma(0.5);
            if (!s.hitTargets.has(foe.id) && Math.hypot(foe.x - s.x, (foe.z - s.z) * 1.2) < 128) {
              s.hitTargets.add(foe.id);
              if (foe.dashPerfectWindow > 0) {
                this.triggerPerfectDodge(foe, '⚡ 极限瞬步躲大黄瓜!! +0.5豆!');
              } else if (foe.invulnTimer <= 0) {
                this.statsOf(owner.id).summonHits += 1;
                this.applyHit(owner, foe, {
                  damage: 88,
                  knockX: (foe.x >= s.x ? 1 : -1) * 260,
                  launchY: 560,
                  stun: 0.9,
                  heavy: true,
                  tag: '🥒 天降大黄瓜! 吓飞破防 3.2s!',
                });
                foe.vulnTimer = Math.max(foe.vulnTimer, 3.2);
              }
            }
            this.hazards.push({
              id: this.nextId++,
              kind: 'cucumber',
              x: s.x,
              y: 0,
              z: s.z,
              vx: 0,
              life: 3.8,
              triggered: false,
            });
            s.life = 0;
          }
        }
      } else if (s.kind === 'goose_charge') {
        const dx = foe.x - s.x;
        const dz = foe.z - s.z;
        const d = Math.hypot(dx, dz) || 1;
        s.x += (dx / d) * 630 * dt;
        s.z += (dz / d) * 450 * dt;
        s.facing = dx >= 0 ? 1 : -1;
        s.biteTick -= dt;
        if (s.biteTick <= 0 && Math.abs(foe.x - s.x) < 118 && Math.abs(foe.z - s.z) < 122 && foe.y < 195 && foe.invulnTimer <= 0) {
          s.biteTick = 0.34;
          s.state = 'biting';
          sound.gooseHonk();
          this.statsOf(owner.id).summonHits += 1;
          this.applyHit(owner, foe, {
            damage: 64,
            knockX: s.facing * 150,
            launchY: 380,
            stun: 0.7,
            heavy: true,
            isGrab: true,
            tag: '🦢 嘎嘎! 大白鹅破霸体叼屁股!',
          });
        }
      } else if (s.kind === 'shark_chomp') {
        if (s.state === 'active') {
          const dx = foe.x - s.x;
          const dz = foe.z - s.z;
          const d = Math.hypot(dx, dz) || 1;
          s.x += (dx / d) * 760 * dt;
          s.z += (dz / d) * 540 * dt;
          s.facing = dx >= 0 ? 1 : -1;
          if (d < 88 || s.timer >= 0.65) {
            s.state = 'biting';
            s.life = 0.68;
            sound.sharkSplash();
            this.addTrauma(0.78);
            this.spawnRing(s.x, s.z, '#0284C7', 225);
            if (Math.hypot(foe.x - s.x, (foe.z - s.z) * 1.1) < 185 && foe.y < 265 && foe.invulnTimer <= 0) {
              this.statsOf(owner.id).summonHits += 1;
              this.applyHit(owner, foe, {
                damage: 245,
                knockX: s.facing * 150,
                launchY: 600,
                stun: 1.1,
                heavy: true,
                isGrab: true,
                tag: '🦈 地板大白鲨破土冲天咬!!',
              });
            }
          }
        }
      } else if (s.kind === 'catnip_cloud') {
        // Buffed 5.2s 260px Giant Psychedelic Catnip Cloud!
        s.biteTick -= dt;
        if (s.biteTick <= 0) {
          s.biteTick = 0.45;
          if (Math.hypot(foe.x - s.x, (foe.z - s.z) * 1.2) < 260 && foe.invulnTimer <= 0) {
            this.statsOf(owner.id).summonHits += 1;
            foe.catnipDizzyTimer = Math.max(foe.catnipDizzyTimer, 2.2);
            foe.stamina = Math.max(0, foe.stamina - 14);
            const dmg = 52;
            foe.hp = Math.max(this.config.mode === 'practice' ? 1 : 0, foe.hp - dmg);
            this.statsOf(owner.id).damageDealt += dmg;
            foe.hitFlash = 0.55;
            this.spawnFloat(foe.x, foe.z - 94, `🌿 超级猫薄荷毒雾上头😵 -${dmg}`, '#10B981', 17);
          }
          if (Math.hypot(owner.x - s.x, (owner.z - s.z) * 1.2) < 260) {
            owner.atkBuffTimer = Math.max(owner.atkBuffTimer, 3.0);
            const heal = 70;
            owner.hp = Math.min(owner.maxHp, owner.hp + heal);
            this.spawnFloat(owner.x, owner.z - 96, `🌿 薄荷亢奋! 攻+25% +${heal}HP`, '#34D399', 16);
          }
        }
      } else if (s.kind === 'laser_dot') {
        // Buffed 3.4s armor-breaking taunt + vulnerability + massive 220-dmg Laser Overload Explosion on finish!
        s.x += Math.sin(s.timer * 7) * 165 * dt;
        s.z = Math.max(this.arenaZMin + 20, Math.min(this.arenaZMax - 20, s.z + Math.cos(s.timer * 5.5) * 90 * dt));
        if (foe.invulnTimer <= 0 && foe.state !== 'bitten' && foe.state !== 'knockdown') {
          foe.tauntedTo = { x: s.x, z: s.z };
          foe.stateTimer = 0.35;
          foe.vulnTimer = Math.max(foe.vulnTimer, 2.0);
          if (!s.hitTargets.has(foe.id)) {
            s.hitTargets.add(foe.id);
            this.statsOf(owner.id).summonHits += 1;
            this.spawnFloat(foe.x, foe.z - 96, '🔴 魅惑追红点 3.4s + 终极激光爆破预警!', '#EF4444', 18, true);
          }
        }
        if (s.life <= 0) {
          // Orbital Laser Overload Finale!
          sound.thunderCrack();
          this.addTrauma(0.8);
          this.spawnRing(s.x, s.z, '#EF4444', 270);
          this.vfxList.push({ kind: 'scroll_pillar', x: s.x, y: s.z + 8, facing: 1, color: '#EF4444', life: 0.48, maxLife: 0.48 });
          if (Math.hypot(foe.x - s.x, (foe.z - s.z) * 1.1) < 270 && foe.invulnTimer <= 0) {
            this.applyHit(owner, foe, {
              damage: 220,
              knockX: (foe.x >= s.x ? 1 : -1) * 260,
              launchY: 540,
              stun: 1.05,
              heavy: true,
              isGrab: true,
              tag: '🔴 激光笔过载核爆!! -220!!',
            });
          }
        }
      }

      if (s.life <= 0) {
        if (s.kind === 'dog_bite' && foe.bittenBySummonId === s.id) {
          foe.bittenBySummonId = null;
          if (foe.state === 'bitten') {
            // Final Bruce Tornado YEET throw at the end of the bite!
            const yeetDir = owner.x <= foe.x ? 1 : -1;
            foe.state = 'hurt';
            foe.stateTimer = 0.55;
            foe.vx = yeetDir * 520;
            foe.vy = 420;
            sound.hit(true);
            this.addTrauma(0.45);
            this.spawnFloat(foe.x, foe.z - 96, '🌪 布鲁斯大旋风终结甩飞!!', '#D97706', 19, true);
          }
        }
        if (s.kind !== 'dayun_truck') this.spawnSmoke(s.x, s.z - 20, 7);
        this.summons.splice(i, 1);
      }
    }
  }

  private updateHazards(dt: number): void {
    this.hazardTimer -= dt;
    if (this.hazardTimer <= 0) {
      const randArenaX = () =>
        this.arenaXMin + 70 + Math.random() * Math.max(100, this.arenaXMax - this.arenaXMin - 140);
      const randArenaZ = () =>
        this.arenaZMin + 24 + Math.random() * Math.max(40, this.arenaZMax - this.arenaZMin - 48);
      if (this.config.mode === 'chaos') {
        // Blind-box Chaos Mode: cross-arena random hazard drops every 5.5s!
        this.hazardTimer = 5.5;
        const roll = Math.random();
        const x = randArenaX();
        const z = randArenaZ();
        if (roll < 0.25) {
          this.hazards.push({ id: this.nextId++, kind: 'fish', x, y: 240, z, vx: 0, life: 9, triggered: false });
          this.spawnFloat(x, z - 60, '🎲 乱斗空投 · 小鱼干狂暴!', '#F59E0B', 16, true);
        } else if (roll < 0.5) {
          this.hazards.push({ id: this.nextId++, kind: 'box', x, y: 240, z, vx: 0, life: 10, triggered: false });
          this.spawnFloat(x, z - 60, '🎲 乱斗空投 · 回血护盾箱!', '#16A34A', 16, true);
        } else if (roll < 0.75) {
          const fromLeft = Math.random() < 0.5;
          this.hazards.push({ id: this.nextId++, kind: 'wild_roomba', x: fromLeft ? this.arenaXMin - 20 : this.arenaXMax + 20, y: 0, z, vx: fromLeft ? 390 : -390, life: 4.5, triggered: false });
          this.spawnFloat(STAGE_W / 2, 160, '🎲 乱斗事件 · 野生扫地机乱入!', '#38BDF8', 17, true);
        } else {
          const fromLeft = Math.random() < 0.5;
          this.hazards.push({ id: this.nextId++, kind: 'snowball', x: fromLeft ? this.arenaXMin - 20 : this.arenaXMax + 20, y: 0, z, vx: fromLeft ? 320 : -320, life: 5.0, triggered: false });
          this.spawnFloat(STAGE_W / 2, 160, '🎲 乱斗事件 · 大雪球乱入!', '#38BDF8', 17, true);
        }
      } else if (this.arena.id === 'living_room') {
        this.hazardTimer = 9.5;
        const x = randArenaX();
        const z = randArenaZ();
        if (Math.random() < 0.55) {
          this.hazards.push({ id: this.nextId++, kind: 'box', x, y: 260, z, vx: 0, life: 11, triggered: false });
          this.spawnFloat(x, z - 60, '📦 快递箱掉落! 回血+护盾BUFF', '#16A34A', 15, true);
        } else {
          this.hazards.push({ id: this.nextId++, kind: 'puddle', x, y: 0, z, vx: 0, life: 10, triggered: false });
          this.spawnFloat(x, z - 50, '💧 水杯打翻! 踩中湿身打滑DEBUFF', '#0284C7', 15, true);
        }
      } else if (this.arena.id === 'kitchen_counter') {
        this.hazardTimer = 8.5;
        if (Math.random() < 0.48) {
          const x = randArenaX();
          const z = randArenaZ();
          this.hazards.push({ id: this.nextId++, kind: 'fish', x, y: 220, z, vx: 0, life: 9, triggered: false });
          this.spawnFloat(x, z - 65, '🐟 掉落小鱼干! 抢到攻+25% BUFF', '#F59E0B', 16, true);
        } else {
          const fromLeft = Math.random() < 0.5;
          const z = randArenaZ();
          this.hazards.push({
            id: this.nextId++,
            kind: 'cucumber',
            x: fromLeft ? this.arenaXMin - 20 : this.arenaXMax + 20,
            y: 0,
            z,
            vx: fromLeft ? 190 : -190,
            life: 7.5,
            triggered: false,
          });
          this.spawnFloat(STAGE_W / 2, 160, '🥒 黄瓜滚入! 撞到惊魂破防 DEBUFF!', '#22C55E', 18, true);
        }
      } else if (this.arena.id === 'midnight_alley') {
        this.hazardTimer = 11.5;
        const fromLeft = Math.random() < 0.5;
        const z = randArenaZ();
        this.hazards.push({
          id: this.nextId++,
          kind: 'wild_roomba',
          x: fromLeft ? this.arenaXMin - 30 : this.arenaXMax + 30,
          y: 0,
          z,
          vx: fromLeft ? 370 : -370,
          life: 4.5,
          triggered: false,
        });
        this.spawnFloat(STAGE_W / 2, 160, '⚠ 野生扫地机器人横穿天台!', '#38BDF8', 18, true);
      } else if (this.arena.id === 'winter_snow') {
        this.hazardTimer = 10.0;
        const fromLeft = Math.random() < 0.5;
        const z = randArenaZ();
        this.hazards.push({
          id: this.nextId++,
          kind: 'snowball',
          x: fromLeft ? this.arenaXMin - 30 : this.arenaXMax + 30,
          y: 0,
          z,
          vx: fromLeft ? 310 : -310,
          life: 5.2,
          triggered: false,
        });
        this.spawnFloat(STAGE_W / 2, 160, '❄ 巨型大雪球滚过庭院！', '#38BDF8', 18, true);
      } else if (this.arena.id === 'coder_desk') {
        this.hazardTimer = 9.5;
        const x = randArenaX();
        const z = randArenaZ();
        const labels = ['ESC', 'F5', 'DEL', 'Ctrl+Z'];
        this.hazards.push({
          id: this.nextId++,
          kind: 'keycap',
          x,
          y: 0,
          z,
          vx: 0,
          life: 3.0,
          triggered: false,
          label: labels[Math.floor(Math.random() * labels.length)],
        });
      }
    }

    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.life -= dt;
      h.x += h.vx * dt;
      if (h.y > 0) h.y = Math.max(0, h.y - 520 * dt);

      [this.p1, this.p2].forEach((f) => {
        if (h.triggered || h.y > 10) return;
        const hit = Math.abs(f.x - h.x) < 52 && Math.abs(f.z - h.z) < 38 && f.y < 36;
        if (!hit) return;

        if (h.kind === 'box') {
          h.triggered = true;
          h.life = 0;
          const heal = Math.round(f.maxHp * 0.08);
          f.hp = Math.min(f.maxHp, f.hp + heal);
          f.inBoxTimer = 0.7;
          f.invulnTimer = 0.7;
          f.shieldTimer = 3.2; // Living room BUFF: 3s 30% damage reduction shield!
          sound.substitute();
          this.spawnFloat(f.x, f.z - 90, `📦 钻纸箱! +${heal}HP +3s减伤护盾`, '#10B981', 17, true);
        } else if (h.kind === 'fish') {
          h.triggered = true;
          h.life = 0;
          f.atkBuffTimer = 5.0; // Kitchen BUFF: +25% ATK!
          f.stamina = Math.min(f.maxStamina, f.stamina + 25);
          sound.meow(false);
          this.spawnRing(f.x, f.z - 20, '#F59E0B', 80);
          this.spawnFloat(f.x, f.z - 95, '🐟 偷吃小鱼干! 5s 攻击+25% BUFF', '#F59E0B', 18, true);
        } else if (h.kind === 'puddle') {
          if (f.wetTimer <= 0.3) {
            f.wetTimer = 2.5;
            sound.hiss();
            this.spawnFloat(
              f.x,
              f.z - 88,
              f.breed.id === 'sphynx' ? '💧 法老猫遇水暴走 加速!' : '💧 踩水湿身! 打滑减速 DEBUFF',
              '#0284C7',
              16,
              true,
            );
          }
        } else if (h.kind === 'cucumber' && f.invulnTimer <= 0) {
          h.triggered = true;
          h.life = 0;
          f.vy = 620;
          f.vx = (f.x >= h.x ? 1 : -1) * 180;
          f.state = 'hurt';
          f.stateTimer = 0.55;
          f.vulnTimer = 3.2; // Kitchen DEBUFF: +25% damage taken!
          sound.cucumberBoing();
          this.addTrauma(0.35);
          this.spawnFloat(f.x, f.z - 95, '🥒 卧槽黄瓜!! 惊魂破防 DEBUFF!', '#22C55E', 19, true);
        } else if (h.kind === 'wild_roomba' && f.invulnTimer <= 0) {
          f.hp = Math.max(0, f.hp - 85);
          f.vy = 420;
          f.vx = Math.sign(h.vx) * 340;
          f.state = 'hurt';
          f.stateTimer = 0.55;
          f.invulnTimer = 0.45;
          sound.hit(true);
          this.addTrauma(0.45);
          this.spawnFloat(f.x, f.z - 88, '被扫地机撞飞! -85', '#38BDF8', 18, true);
        } else if (h.kind === 'snowball' && f.invulnTimer <= 0) {
          h.triggered = true;
          h.life = 0;
          f.hp = Math.max(0, f.hp - 70);
          f.frostTimer = 2.6; // Winter DEBUFF: frostbite!
          f.vy = 320;
          f.vx = Math.sign(h.vx) * 290;
          f.state = 'hurt';
          f.stateTimer = 0.55;
          sound.freezeDingDong();
          this.addTrauma(0.4);
          this.spawnFloat(f.x, f.z - 90, '❄ 大雪球糊脸! 冻爪DEBUFF -70', '#38BDF8', 18, true);
        } else if (h.kind === 'keycap' && h.life < 1.2 && f.invulnTimer <= 0) {
          h.triggered = true;
          h.life = 0;
          f.vy = 540;
          f.state = 'hurt';
          f.stateTimer = 0.5;
          f.lagTimer = 2.5; // Coder Desk DEBUFF: 404 lag!
          sound.glitch();
          this.spawnFloat(f.x, f.z - 90, `💻 踩到[${h.label}]! 404卡顿 DEBUFF`, '#22D3EE', 18, true);
        }
      });

      if (h.life <= 0) this.hazards.splice(i, 1);
    }
  }

  private computeAIInput(ai: Fighter, foe: Fighter, dt: number): PlayerInput {
    const out: PlayerInput = {
      up: false,
      down: false,
      left: false,
      right: false,
      attack: false,
      skill1: false,
      skill2: false,
      skill1Slide: false,
      skill2Slide: false,
      comboSkill: false,
      scroll: false,
      sub: false,
      summon: false,
      ult: false,
      gum: false,
      dash: false,
    };

    const diff = this.config.mode === 'arcade' ? this.arcadeAiDiff : this.config.aiDifficulty;
    const rate =
      diff === 'insane' ? 1.18 : diff === 'hard' ? 0.88 : diff === 'normal' ? 0.58 : 0.28;

    // Smart Z-dodge away from incoming Double-Lane Big-Y Dayun Heavy Truck warning lane!
    const incomingTruck = this.summons.find(
      (s) => s.kind === 'dayun_truck' && s.owner !== ai.id && Math.abs(s.z - ai.z) < 140,
    );
    if (incomingTruck && (diff === 'hard' || diff === 'insane')) {
      if (ai.z < (FLOOR_Z_MIN + FLOOR_Z_MAX) / 2) out.down = true;
      else out.up = true;
      if (ai.cdDash <= 0) out.dash = true;
      return out;
    }

    // Smart Naruto Substitution (requires 1 Chakra Bean & 15s CD!)
    if ((ai.state === 'bitten' || ai.comboTakenHits >= 4) && ai.cdSub <= 0 && ai.chakra >= SUB_CHAKRA_COST) {
      const subRate = diff === 'insane' ? 4.5 : diff === 'hard' ? 2.2 : diff === 'normal' ? 1.0 : 0.3;
      if (Math.random() < subRate * dt) {
        out.sub = true;
        return out;
      }
    }

    ai.aiThinkTimer -= dt;
    const dx = foe.x - ai.x;
    const dz = foe.z - ai.z;
    const absDx = Math.abs(dx);
    const absDz = Math.abs(dz);

    if (ai.aiThinkTimer <= 0) {
      ai.aiThinkTimer = diff === 'insane' ? 0.14 : diff === 'hard' ? 0.22 : diff === 'normal' ? 0.34 : 0.55;
      if (ai.stamina < 25) ai.aiIntent = 'retreat';
      else if (absDx > 240) ai.aiIntent = 'approach';
      else ai.aiIntent = Math.random() < (diff === 'easy' ? 0.45 : 0.74) ? 'engage' : 'circle';
      ai.aiStrafeDir = Math.random() < 0.5 ? 1 : -1;
    }

    // Align Z-axis first so hits connect cleanly in 2.5D!
    if (absDz > 30) {
      if (dz > 0) out.down = true;
      else out.up = true;
    }

    if (ai.aiIntent === 'retreat') {
      if (dx > 0) out.left = true;
      else out.right = true;
    } else if (ai.aiIntent === 'approach' || (ai.aiIntent === 'engage' && absDx > 94)) {
      if (dx > 0) out.right = true;
      else out.left = true;
    } else if (ai.aiIntent === 'circle') {
      if (ai.aiStrafeDir > 0) out.down = true;
      else out.up = true;
    }

    // Fire Ultimate if 4 chakra beans & in range!
    if (ai.chakra >= MAX_CHAKRA && absDx < 340 && Math.random() < rate * 1.55 * dt) {
      out.ult = true;
      return out;
    }

    // Tactical Naruto Secret Scroll usage!
    if (ai.cdScroll <= 0) {
      const scId = ai.scroll.id;
      const shouldCastScroll =
        (scId === 'chakra_surge' && ai.chakra < 3.4) ||
        (scId === 'dispel' && (foe.superArmorTimer > 0 || foe.parryStanceTimer > 0 || absDx < 220)) ||
        ((scId === 'super_armor' || scId === 'counter_paw') && absDx < 230) ||
        ((scId === 'frost_snow' || scId === 'cyclone' || scId === 'thunder_strike') && absDx < 330 && absDz < 80);
      if (shouldCastScroll && Math.random() < rate * 0.95 * dt) {
        out.scroll = true;
        return out;
      }
    }

    // Shared 3-Summon Team Pool tempo!
    const aiSumUsed = ai.id === 1 ? this.p1SummonsUsed : this.p2SummonsUsed;
    if (ai.cdSummon <= 0 && (this.config.mode === 'practice' || aiSumUsed < 3) && absDx < 480 && Math.random() < rate * 0.88 * dt) {
      out.summon = true;
      return out;
    }

    // Cheeky bubblegum heal when low HP and spaced out!
    if (ai.cdGum <= 0 && ai.hp < ai.maxHp * 0.55 && absDx > 280 && Math.random() < rate * 1.1 * dt) {
      out.gum = true;
      return out;
    }

    // Naruto 2-Skill + Slide-PA + Fusion Combo Skill + Stable 4A/5A/6A Juggle!
    const isMobCat =
      ai.breed.id === 'cow' || ai.breed.id === 'sphynx' || ai.breed.id === 'blackcat' || ai.breed.id === 'bengal';
    const skRange = isMobCat ? 410 : 290;
    if (absDz < 50) {
      if (ai.cdSkill1 <= 0 && ai.cdSkill2 <= 0 && absDx < 300 && Math.random() < rate * 0.55 * dt) {
        out.comboSkill = true;
      } else if (ai.cdSkill2 <= 0 && absDx < skRange && Math.random() < rate * 1.38 * dt) {
        if (Math.random() < 0.34) out.skill2Slide = true;
        else out.skill2 = true;
      } else if (ai.cdSkill1 <= 0 && absDx < skRange && Math.random() < rate * 1.65 * dt) {
        if (Math.random() < 0.34) out.skill1Slide = true;
        else out.skill1 = true;
      } else if (absDx < 126 && Math.random() < rate * 5.9 * dt) {
        out.attack = true;
      }
    }

    return out;
  }

  private addTrauma(amount: number): void {
    if (!this.shakeEnabled) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  private spawnDust(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 140,
        vy: -Math.random() * 60,
        size: 7 + Math.random() * 6,
        color: '#E7D8C5',
        life: 0.35,
        maxLife: 0.35,
        kind: 'smoke',
      });
    }
  }

  private spawnSmoke(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 24,
        y: y + (Math.random() - 0.5) * 24,
        vx: (Math.random() - 0.5) * 150,
        vy: -30 - Math.random() * 90,
        size: 14 + Math.random() * 14,
        color: '#F8FAFC',
        life: 0.45,
        maxLife: 0.45,
        kind: 'smoke',
      });
    }
  }

  private spawnCodeBurst(
    x: number,
    y: number,
    dir: 1 | -1,
    count: number,
    heavy: boolean,
    breedId: BreedId,
  ): void {
    const shortTokens = [
      '404',
      'null',
      'NaN',
      '0xCAT',
      'BUG!',
      '{}',
      'err',
      '!==',
      'meow()',
      'hiss()',
      'zZz',
      '0xFF',
      'TODO',
    ];
    const heavySnippets = [
      'NullCatException',
      'ERR_PAW_OVERFLOW',
      'if(hurt) jump(999)',
      'cat.state="liquid"',
      'sudo feed --now',
      'while(3AM) zoom()',
      'MemoryLeak: 鱼干',
      'SegFault@0xMEOW',
      'throw new Hiss()',
      'await sleep(999)',
    ];
    const breedCodes: Record<BreedId, string> = {
      orange: 'OrangeBrain=404',
      cow: '3AM_PANIC()',
      mainecoon: 'Gravity.push()',
      ragdoll: 'StaticFur.zap()',
      tabby: 'Box.obsess()',
      sphynx: 'Pharaoh.curse(404)',
      calico: 'Calico.flip()',
      siamese: 'Meow.loop(999dB)',
      munchkin: 'LegLength.underflow()',
      blackcat: 'Cat.render()==null',
      british: 'TeaTime.block()',
      bengal: 'Predator.lockOn()',
    };
    const palette = ['#22D3EE', '#4ADE80', '#FACC15', '#FB7185', '#C084FC'];

    for (let i = 0; i < count; i++) {
      const useHeavyText = heavy && (i === 0 || Math.random() < 0.55);
      const text =
        i === 0 && heavy && Math.random() < 0.65
          ? breedCodes[breedId]
          : useHeavyText
            ? heavySnippets[Math.floor(Math.random() * heavySnippets.length)]
            : shortTokens[Math.floor(Math.random() * shortTokens.length)];
      this.particles.push({
        x: x + (Math.random() - 0.5) * 18,
        y: y + (Math.random() - 0.5) * 18,
        vx: dir * (130 + Math.random() * 270) + (Math.random() - 0.5) * 140,
        vy: -170 - Math.random() * 230,
        size: useHeavyText ? 14 : 12,
        color: palette[Math.floor(Math.random() * palette.length)],
        life: useHeavyText ? 0.72 : 0.52,
        maxLife: useHeavyText ? 0.72 : 0.52,
        kind: 'code_burst',
        angle: (Math.random() - 0.5) * 0.45,
        text,
      });
    }
    if (this.particles.length > 130) {
      this.particles.splice(0, this.particles.length - 130);
    }
  }

  private spawnHitSparks(x: number, y: number, dir: 1 | -1, count: number, color: string): void {
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.65;
      const spd = 280 + Math.random() * 440;
      this.particles.push({
        x,
        y,
        vx: Math.cos(spread) * spd * dir,
        vy: Math.sin(spread) * spd - 60,
        size: 10 + Math.random() * 14,
        color: i % 3 === 0 ? '#FFFFFF' : color,
        life: 0.22 + Math.random() * 0.1,
        maxLife: 0.32,
        kind: 'spark',
      });
    }
  }

  private spawnFurParticles(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 320,
        vy: -120 - Math.random() * 200,
        size: 5 + Math.random() * 5,
        color: i % 3 === 0 ? '#FEF08A' : color,
        life: 0.5,
        maxLife: 0.5,
        kind: 'fur',
      });
    }
  }

  private spawnRing(x: number, y: number, color: string, size: number): void {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size,
      color,
      life: 0.32,
      maxLife: 0.32,
      kind: 'ring',
    });
  }

  private spawnSlashArc(x: number, y: number, facing: 1 | -1, color: string): void {
    this.particles.push({
      x,
      y,
      vx: facing * 60,
      vy: 0,
      size: 46,
      color,
      life: 0.16,
      maxLife: 0.16,
      kind: 'slash',
      angle: facing > 0 ? -0.4 : Math.PI + 0.4,
    });
  }

  private spawnFloat(x: number, y: number, text: string, color: string, size: number, badge = false): void {
    this.floats.push({
      x,
      y,
      vy: badge ? -36 : -58,
      text,
      color,
      size,
      life: badge ? 1.25 : 0.8,
      maxLife: badge ? 1.25 : 0.8,
      badge,
    });
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'fur' || p.kind === 'code_burst') p.vy += 580 * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  private updateVfx(dt: number): void {
    for (let i = this.vfxList.length - 1; i >= 0; i--) {
      this.vfxList[i].life -= dt;
      if (this.vfxList[i].life <= 0) this.vfxList.splice(i, 1);
    }
  }

  private statsOf(id: 1 | 2): MatchPlayerStats {
    return id === 1 ? this.statsP1 : this.statsP2;
  }

  private updateFloats(dt: number): void {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const fl = this.floats[i];
      fl.life -= dt;
      fl.y += fl.vy * dt;
      fl.vy *= 0.94;
      if (fl.life <= 0) this.floats.splice(i, 1);
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();

    // Decaying trauma screen shake + micro-zoom impact punch!
    if (this.shakeEnabled && (this.trauma > 0 || this.hitZoom > 0.001)) {
      const z = 1 + this.hitZoom;
      if (z > 1.001) {
        ctx.translate(STAGE_W / 2, STAGE_H / 2);
        ctx.scale(z, z);
        ctx.translate(-STAGE_W / 2, -STAGE_H / 2);
      }
      if (this.trauma > 0) {
        const s = this.trauma * this.trauma * 20;
        ctx.translate(
          Math.sin(this.realTime * 74) * s,
          Math.cos(this.realTime * 59) * s * 0.75,
        );
      }
    }

    drawArenaBackground(ctx, this.arena, this.time);

    // Draw visual arena boundary ropes/walls when using Compact Small Arena!
    if ((this.config.arenaSize ?? 'normal') === 'small') {
      ctx.save();
      ctx.fillStyle = 'rgba(29, 24, 21, 0.34)';
      ctx.fillRect(0, FLOOR_Z_MIN - 20, this.arenaXMin - 24, STAGE_H);
      ctx.fillRect(this.arenaXMax + 24, FLOOR_Z_MIN - 20, STAGE_W - this.arenaXMax, STAGE_H);
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 8]);
      [this.arenaXMin - 24, this.arenaXMax + 24].forEach((bx) => {
        ctx.beginPath();
        ctx.moveTo(bx, FLOOR_Z_MIN - 20);
        ctx.lineTo(bx, STAGE_H);
        ctx.stroke();
      });
      ctx.restore();
    }

    // Collect depth-sorted drawables (2.5D Y-sorting by z!)
    type DrawItem = { z: number; draw: () => void };
    const queue: DrawItem[] = [];

    // Hazards
    this.hazards.forEach((h) => {
      queue.push({
        z: h.z,
        draw: () => {
          // Ground shadow
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.beginPath();
          ctx.ellipse(h.x, h.z + 4, 24, 8, 0, 0, Math.PI * 2);
          ctx.fill();

          if (h.kind === 'box') {
            drawCardboardBox(ctx, h.x, h.z - h.y, 0.9);
          } else if (h.kind === 'fish') {
            // Golden crispy dried fish BUFF pickup!
            ctx.save();
            ctx.translate(h.x, h.z - h.y - 14 + Math.sin(this.time * 6) * 4);
            ctx.fillStyle = '#F59E0B';
            ctx.strokeStyle = '#1D1815';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.ellipse(0, 0, 18, 9, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(-16, 0);
            ctx.lineTo(-27, -9);
            ctx.lineTo(-27, 9);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#1D1815';
            ctx.beginPath();
            ctx.arc(9, -2, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else if (h.kind === 'puddle') {
            // Spilled water puddle DEBUFF zone!
            ctx.save();
            ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
            ctx.strokeStyle = '#0284C7';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.ellipse(h.x, h.z, 54, 22, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.65)';
            ctx.beginPath();
            ctx.ellipse(h.x - 16, h.z - 6, 14, 4, -0.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else if (h.kind === 'cucumber') {
            drawCucumber(ctx, h.x, h.z - 8, this.time * 6 * Math.sign(h.vx || 1));
          } else if (h.kind === 'wild_roomba') {
            drawRoomba(ctx, h.x, h.z, this.time);
          } else if (h.kind === 'snowball') {
            ctx.save();
            ctx.translate(h.x, h.z - 22);
            ctx.rotate(this.time * 7 * Math.sign(h.vx || 1));
            ctx.fillStyle = '#F0F9FF';
            ctx.strokeStyle = '#0369A1';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(0, 0, 26, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#BAE6FD';
            ctx.beginPath();
            ctx.arc(-8, -6, 6, 0, Math.PI * 2);
            ctx.arc(10, 7, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else if (h.kind === 'keycap') {
            const hot = h.life < 1.2;
            ctx.save();
            ctx.translate(h.x, h.z - (hot ? 12 : 0));
            ctx.fillStyle = hot ? '#EF4444' : '#F8FAFC';
            ctx.strokeStyle = '#1D1815';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.roundRect(-24, -18, 48, 32, 6);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = hot ? '#FFFFFF' : '#1D1815';
            ctx.font = 'bold 12px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(h.label ?? 'ESC', 0, 2);
            ctx.restore();
          }
        },
      });
    });

    // Summons
    this.summons.forEach((s) => {
      queue.push({
        z: s.z,
        draw: () => {
          if (s.kind === 'dayun_truck') {
            if (s.state === 'seal') {
              // Dramatic flashing Double-Lane Big-Y highway danger warning!
              const flash = 0.24 + Math.abs(Math.sin(this.time * 24)) * 0.28;
              ctx.save();
              ctx.fillStyle = `rgba(220, 38, 38, ${flash})`;
              ctx.fillRect(0, s.z - 110, STAGE_W, 220);
              ctx.strokeStyle = '#FEF08A';
              ctx.lineWidth = 4;
              ctx.setLineDash([28, 18]);
              [-55, 0, 55].forEach((off) => {
                ctx.beginPath();
                ctx.moveTo(0, s.z + off);
                ctx.lineTo(STAGE_W, s.z + off);
                ctx.stroke();
              });
              ctx.setLineDash([]);
              // Warning banner text
              ctx.fillStyle = '#1D1815';
              ctx.beginPath();
              ctx.roundRect(STAGE_W / 2 - 235, s.z - 22, 470, 44, 10);
              ctx.fill();
              ctx.strokeStyle = '#FEF08A';
              ctx.lineWidth = 3;
              ctx.stroke();
              ctx.fillStyle = '#FEF08A';
              ctx.font = '900 22px "Noto Sans SC", sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(
                s.facing > 0 ? '⚠ 双车道大运超大Y轴撞击来袭 >>>' : '<<< 双车道大运超大Y轴撞击来袭 ⚠',
                STAGE_W / 2,
                s.z + 8,
              );
              ctx.restore();
            } else {
              // Heavy shadow under truck
              ctx.fillStyle = 'rgba(0,0,0,0.34)';
              ctx.beginPath();
              ctx.ellipse(s.x - s.facing * 20, s.z + 8, 150, 28, 0, 0, Math.PI * 2);
              ctx.fill();
              drawDayunTruck(ctx, s.x, s.z, s.facing, this.time);
            }
            return;
          }

          // Ground shadow
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.beginPath();
          ctx.ellipse(s.x, s.z + 4, 38, 12, 0, 0, Math.PI * 2);
          ctx.fill();

          if (s.kind === 'dog_bite') {
            drawBigDog(ctx, s.x, s.z - s.y, s.facing, this.time, s.state === 'biting');
          } else if (s.kind === 'roomba') {
            drawRoomba(ctx, s.x, s.z, this.time);
          } else if (s.kind === 'box_drop') {
            drawCardboardBox(ctx, s.x, s.z - s.y, 1.15);
          } else if (s.kind === 'cucumber_rain') {
            // Ground target danger ring + giant falling green cucumber!
            ctx.save();
            ctx.fillStyle = 'rgba(22, 163, 74, 0.25)';
            ctx.strokeStyle = '#22C55E';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(s.x, s.z, 54, 18, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
            drawCucumber(ctx, s.x, s.z - s.y - 16, Math.PI * 0.45, 2.0);
          } else if (s.kind === 'goose_charge') {
            drawGiantGoose(ctx, s.x, s.z - s.y, s.facing, this.time, s.state === 'biting');
          } else if (s.kind === 'shark_chomp') {
            drawFloorShark(ctx, s.x, s.z, s.facing, this.time, s.state === 'biting');
          } else if (s.kind === 'catnip_cloud') {
            drawCatnipCloud(ctx, s.x, s.z, 260, this.time);
          } else if (s.kind === 'laser_dot') {
            ctx.save();
            // Red laser pointer beam shining down from off-screen!
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(s.owner === 1 ? 80 : STAGE_W - 80, 0);
            ctx.lineTo(s.x, s.z);
            ctx.stroke();
            ctx.fillStyle = '#EF4444';
            ctx.shadowColor = '#EF4444';
            ctx.shadowBlur = 18;
            ctx.beginPath();
            ctx.arc(s.x, s.z, 9 + Math.sin(this.time * 28) * 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(s.x, s.z, 3.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        },
      });
    });

    // Fighters
    [this.p1, this.p2].forEach((f) => {
      queue.push({
        z: f.z,
        draw: () => {
          // Ground shadow shrinks with jump altitude (scaled for Naruto big cats!)
          const shadowScale = Math.max(0.45, 1 - f.y / 420) * (this.catRenderScale / 1.15);
          ctx.fillStyle = 'rgba(20, 16, 12, 0.36)';
          ctx.beginPath();
          ctx.ellipse(f.x, f.z + 4, 38 * shadowScale, 12 * shadowScale, 0, 0, Math.PI * 2);
          ctx.fill();

          // P1/P2 indicator ring under feet
          ctx.strokeStyle = f.id === 1 ? '#E84A27' : '#2255D4';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.ellipse(f.x, f.z + 4, 42 * shadowScale, 13 * shadowScale, 0, 0, Math.PI * 2);
          ctx.stroke();

          const jitterX = f.hitJitter > 0 ? Math.sin(this.realTime * 125) * 7.5 * f.hitJitter : 0;
          drawCat(ctx, f.loadout.appearance, f.x + jitterX, f.z - f.y, this.catRenderScale, {
            facing: f.facing,
            time: this.time,
            state: f.state,
            animPhase: f.animPhase,
            breedId: f.breed.id,
            comboStep: f.comboStep,
            scaleX: f.scaleX,
            scaleY: f.scaleY,
            liquid: f.liquidTimer > 0,
            puffed: f.state === 'skill' || f.state === 'ultimate' || f.overclockCrit,
            airplaneEars: f.state === 'attack' || f.state === 'skill' || f.state === 'hurt',
            hitFlash: f.hitFlash,
            superArmor: f.superArmorTimer > 0,
            invuln: f.invulnTimer > 0,
            overclock: f.overclockCrit,
            staticCharge: f.staticCharge,
            inBox: f.inBoxTimer > 0,
            calicoSoul: f.breed.id === 'calico' ? f.calicoSoul : -1,
            coalHeat: f.breed.id === 'siamese' ? f.coalHeat : 0,
            shadowStealth: f.shadowStealthTimer > 0,
            catnipDizzy: f.catnipDizzyTimer > 0,
            pancake: f.pancakeTimer > 0,
            whirled: f.state === 'bitten' ? 1 : 0,
            boxTrapped: f.boxTrappedTimer > 0,
            laserHypno: Boolean(f.tauntedTo),
            parryStance: f.parryStanceTimer > 0,
            grabbed: f.grabbedTimer > 0,
            grabKind: f.grabKind,
            grabProgress: f.grabbedTimer / Math.max(0.01, f.grabMaxDuration),
            frozenIce: f.frozenTimer > 0,
            castColor: f.castColor,
            stiffDingDongJi: f.state === 'ko',
            winterIceBlock: this.arena.id === 'winter_snow' && f.state === 'ko',
            gumBubble: f.state === 'chewing' ? f.gumProgress : 0,
            gumSplat: f.gumSplatTimer > 0,
          });

          // Tiny P1 / P2 floating crown tag
          ctx.save();
          ctx.fillStyle = f.id === 1 ? '#E84A27' : '#2255D4';
          ctx.strokeStyle = '#1D1815';
          ctx.lineWidth = 2.5;
          const tagY = f.z - f.y - Math.round(86 * this.catRenderScale);
          ctx.beginPath();
          ctx.roundRect(f.x - 18, tagY - 12, 36, 18, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            f.id === 1
              ? 'P1'
              : this.config.mode === 'practice'
                ? '木桩'
                : this.config.mode === 'ai' || this.config.mode === 'arcade' || this.config.mode === 'chaos'
                  ? 'AI'
                  : 'P2',
            f.x,
            tagY + 1,
          );
          ctx.restore();
        },
      });
    });

    // Projectiles
    this.projectiles.forEach((p) => {
      queue.push({
        z: p.z,
        draw: () => {
          ctx.save();
          ctx.translate(p.x, p.z - p.y);
          ctx.rotate(p.rot);
          ctx.strokeStyle = '#1D1815';
          ctx.lineWidth = 2.5;
          if (p.kind === 'hairball' || p.kind === 'mini_hairball') {
            ctx.fillStyle = p.kind === 'mini_hairball' ? '#FBCFE8' : '#CBD5E1';
            ctx.beginPath();
            ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            // Swirly fur strands
            ctx.beginPath();
            ctx.arc(0, 0, p.radius * 0.55, 0, Math.PI * 1.4);
            ctx.stroke();
          } else if (p.kind === 'wind_claw') {
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 4;
            for (let k = -1; k <= 1; k++) {
              ctx.beginPath();
              ctx.arc(0, k * 8, 16, -0.8, 0.8);
              ctx.stroke();
            }
          } else if (p.kind === 'pharaoh_beam') {
            ctx.rotate(-p.rot);
            ctx.fillStyle = '#FACC15';
            ctx.shadowColor = '#FACC15';
            ctx.shadowBlur = 16;
            ctx.beginPath();
            ctx.roundRect(-34, -9, 68, 18, 9);
            ctx.fill();
            ctx.stroke();
          } else if (p.kind === 'pharaoh_coffin') {
            ctx.rotate(-p.rot);
            // Golden scarab ground seal + descending gilded Egyptian sarcophagus!
            ctx.fillStyle = 'rgba(234, 179, 8, 0.24)';
            ctx.strokeStyle = '#FACC15';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.ellipse(0, p.y, p.radius * 0.76, p.radius * 0.28, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            const dropRatio = Math.max(0, 1 - (p.delay ?? 0) / 0.44);
            const coffinY = -18 + dropRatio * (p.y - 16);
            ctx.fillStyle = '#EAB308';
            ctx.strokeStyle = '#1D1815';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(-22, coffinY - 46);
            ctx.lineTo(22, coffinY - 46);
            ctx.lineTo(30, coffinY - 22);
            ctx.lineTo(18, coffinY + 26);
            ctx.lineTo(-18, coffinY + 26);
            ctx.lineTo(-30, coffinY - 22);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            // Lapis blue stripes across sarcophagus
            ctx.strokeStyle = '#1D4ED8';
            ctx.lineWidth = 4;
            [-26, -10, 6].forEach((sy) => {
              ctx.beginPath();
              ctx.moveTo(-18, coffinY + sy);
              ctx.lineTo(18, coffinY + sy);
              ctx.stroke();
            });
          } else if (p.kind === 'thunder_cloud') {
            ctx.rotate(-p.rot);
            // Hovering purple fluffy thundercloud + ground warning target ring!
            ctx.fillStyle = 'rgba(168, 85, 247, 0.25)';
            ctx.strokeStyle = '#A855F7';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(0, p.y, p.radius * 0.8, p.radius * 0.3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#E9D5FF';
            ctx.strokeStyle = '#1D1815';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(-18, 0, 18, 0, Math.PI * 2);
            ctx.arc(4, -10, 22, 0, Math.PI * 2);
            ctx.arc(24, 0, 17, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else if (p.kind === 'meow_wave') {
            ctx.rotate(-p.rot);
            // Wide blue-gold "喵!!" sonic soundwave arcs!
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.arc(0, 0, p.radius * 0.85, -0.95, 0.95);
            ctx.stroke();
            ctx.strokeStyle = '#FEF08A';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(-8, 0, p.radius * 0.55, -0.85, 0.85);
            ctx.stroke();
            ctx.fillStyle = '#FFFFFF';
            ctx.font = '900 16px "Noto Sans SC", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('喵!', 2, 5);
          } else if (p.kind === 'coal_bomb') {
            // Glowing dark charcoal lump with hot orange embers!
            ctx.fillStyle = '#1C1917';
            ctx.strokeStyle = '#F97316';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(0, 0, p.radius * 0.68, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FACC15';
            ctx.beginPath();
            ctx.arc(-5, -4, 4, 0, Math.PI * 2);
            ctx.arc(6, 5, 3, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.kind === 'duck_bomb') {
            // Chaotic bouncing rubber ducky mortar!
            ctx.rotate(-p.rot * 0.6);
            ctx.fillStyle = '#FACC15';
            ctx.strokeStyle = '#1D1815';
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.ellipse(0, 3, 18, 13, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(9, -8, 9.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#F97316';
            ctx.beginPath();
            ctx.moveTo(17, -10);
            ctx.lineTo(25, -7);
            ctx.lineTo(17, -4);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#1D1815';
            ctx.beginPath();
            ctx.arc(12, -10, 2, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.kind === 'shadow_star') {
            // Spinning emerald-violet dark cat shuriken!
            ctx.fillStyle = '#191B22';
            ctx.strokeStyle = '#10B981';
            ctx.lineWidth = 3;
            ctx.beginPath();
            for (let k = 0; k < 8; k++) {
              const r = k % 2 === 0 ? p.radius * 0.85 : p.radius * 0.34;
              const a = (k * Math.PI) / 4;
              if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
              else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (p.kind === 'shadow_trap') {
            ctx.rotate(-p.rot);
            // Pulsing violet-emerald dark curse seal on the floor + rising shadow claws!
            ctx.fillStyle = 'rgba(124, 58, 237, 0.25)';
            ctx.strokeStyle = '#10B981';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.ellipse(0, p.y, p.radius * 0.78, p.radius * 0.28, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            const rise = Math.max(0, 1 - (p.delay ?? 0) / 0.42);
            ctx.strokeStyle = '#191B22';
            ctx.lineWidth = 8;
            ctx.lineCap = 'round';
            [-24, 0, 24].forEach((cx) => {
              ctx.beginPath();
              ctx.moveTo(cx, p.y + 4);
              ctx.lineTo(cx * 0.7, p.y - rise * 78);
              ctx.stroke();
            });
          } else if (p.kind === 'lucky_coin' || p.kind === 'mini_coin') {
            ctx.fillStyle = '#FACC15';
            ctx.strokeStyle = '#92400E';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(0, 0, p.radius * 0.85, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            // Square coin center hole (招财古钱币!)
            ctx.fillStyle = '#FEF08A';
            ctx.fillRect(-4, -4, 8, 8);
            ctx.strokeRect(-4, -4, 8, 8);
          } else if (p.kind === 'silver_wave') {
            ctx.rotate(-p.rot);
            // Royal British Shorthair teacup & golden monocle shockwave!
            ctx.strokeStyle = '#64748B';
            ctx.lineWidth = 8;
            ctx.beginPath();
            ctx.arc(0, 0, p.radius * 0.85, -1.05, 1.05);
            ctx.stroke();
            ctx.strokeStyle = '#FACC15';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.arc(-6, 0, p.radius * 0.56, -0.9, 0.9);
            ctx.stroke();
          } else if (p.kind === 'leopard_slash') {
            ctx.rotate(-p.rot);
            // Golden Bengal triple jungle claw-wave!
            [-14, 0, 14].forEach((oy) => {
              ctx.strokeStyle = '#D97706';
              ctx.lineWidth = 6.5;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.arc(0, oy, p.radius * 0.85, -0.85, 0.85);
              ctx.stroke();
              ctx.strokeStyle = '#FEF08A';
              ctx.lineWidth = 2.5;
              ctx.stroke();
            });
          } else if (p.kind === 'lava_meteor') {
            ctx.rotate(-p.rot);
            // Blazing orange-red warning crater on floor + descending volcanic meteor fireball!
            ctx.fillStyle = 'rgba(234, 88, 12, 0.28)';
            ctx.strokeStyle = '#EA580C';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.ellipse(0, p.y, p.radius * 0.82, p.radius * 0.3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            const dropRatio = Math.max(0, 1 - (p.delay ?? 0) / 0.48);
            const my = -40 + dropRatio * (p.y + 10);
            ctx.fillStyle = '#EA580C';
            ctx.shadowColor = '#F97316';
            ctx.shadowBlur = 18;
            ctx.beginPath();
            ctx.arc(0, my, 32, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FEF08A';
            ctx.beginPath();
            ctx.arc(-6, my + 4, 15, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.kind === 'sky_thunder') {
            ctx.rotate(-p.rot);
            // Electric blue warning target + jagged crackling sky lightning bolt!
            ctx.fillStyle = 'rgba(56, 189, 248, 0.26)';
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.ellipse(0, p.y, p.radius * 0.72, p.radius * 0.26, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            if ((p.delay ?? 0) < 0.16) {
              ctx.strokeStyle = '#38BDF8';
              ctx.lineWidth = 14;
              ctx.lineJoin = 'round';
              ctx.beginPath();
              ctx.moveTo(0, -320);
              ctx.lineTo(-22, -160);
              ctx.lineTo(24, -40);
              ctx.lineTo(-10, p.y);
              ctx.stroke();
              ctx.strokeStyle = '#FFFFFF';
              ctx.lineWidth = 5;
              ctx.stroke();
            }
          } else if (p.kind === 'ball_lightning') {
            ctx.rotate(-p.rot);
            // Orbiting crackling electric orb!
            ctx.fillStyle = 'rgba(56, 189, 248, 0.4)';
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 4;
            ctx.shadowColor = '#38BDF8';
            ctx.shadowBlur = 18;
            ctx.beginPath();
            ctx.arc(0, 0, p.radius * 0.75, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(0, 0, p.radius * 0.34, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#FEF08A';
            ctx.lineWidth = 3;
            for (let k = 0; k < 4; k++) {
              const a = this.time * 16 + k * 1.57;
              ctx.beginPath();
              ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
              ctx.lineTo(Math.cos(a + 0.3) * (p.radius * 0.9), Math.sin(a + 0.3) * (p.radius * 0.9));
              ctx.stroke();
            }
          } else if (p.kind === 'boulder_proj') {
            // Giant jagged granite boulder!
            ctx.fillStyle = '#78716C';
            ctx.strokeStyle = '#1D1815';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            for (let k = 0; k < 7; k++) {
              const a = (k * Math.PI * 2) / 7;
              const r = p.radius * (k % 2 === 0 ? 0.92 : 0.74);
              if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
              else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = '#F59E0B';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(-14, -10);
            ctx.lineTo(4, 2);
            ctx.lineTo(14, -6);
            ctx.stroke();
          } else if (p.kind === 'water_beam') {
            ctx.rotate(-p.rot);
            // High-pressure hydro cannon torrent!
            const dir = p.vx >= 0 ? 1 : -1;
            const g = ctx.createLinearGradient(-56 * dir, 0, 56 * dir, 0);
            g.addColorStop(0, 'rgba(14, 165, 233, 0.2)');
            g.addColorStop(0.5, '#0EA5E9');
            g.addColorStop(1, '#E0F2FE');
            ctx.fillStyle = g;
            ctx.strokeStyle = '#0369A1';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.roundRect(-56, -20, 112, 40, 20);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.75)';
            ctx.beginPath();
            ctx.roundRect(-38, -8, 76, 10, 5);
            ctx.fill();
          } else if (p.kind === 'water_prison') {
            ctx.rotate(-p.rot);
            // Shimmering aqua water-prison bubble sphere + floor ring!
            ctx.fillStyle = 'rgba(14, 165, 233, 0.26)';
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.ellipse(0, p.y, p.radius * 0.78, p.radius * 0.28, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            const rise = Math.max(0.25, 1 - (p.delay ?? 0) / 0.36);
            ctx.fillStyle = 'rgba(56, 189, 248, 0.44)';
            ctx.strokeStyle = '#E0F2FE';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(0, p.y - 46 * rise, 52 * rise, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.7)';
            ctx.beginPath();
            ctx.ellipse(-18 * rise, p.y - 62 * rise, 12 * rise, 6 * rise, -0.5, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.kind === 'tsunami_wave') {
            ctx.rotate(-p.rot);
            const dir = p.vx >= 0 ? 1 : -1;
            ctx.scale(dir, 1);
            // Towering curling ocean tsunami wave!
            const g = ctx.createLinearGradient(0, -145, 0, 12);
            g.addColorStop(0, '#E0F2FE');
            g.addColorStop(0.3, '#0EA5E9');
            g.addColorStop(1, '#1D4ED8');
            ctx.fillStyle = g;
            ctx.strokeStyle = '#0F172A';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(-78, 12);
            ctx.quadraticCurveTo(-45, -135, 38, -142);
            ctx.quadraticCurveTo(85, -135, 48, -82);
            ctx.quadraticCurveTo(18, -96, 22, -48);
            ctx.quadraticCurveTo(36, 0, 74, 12);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(54, -108, 15, 0, Math.PI * 2);
            ctx.arc(36, -124, 12, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.kind === 'tornado_proj' || p.kind === 'scroll_cyclone') {
            ctx.rotate(-p.rot);
            const tall = p.kind === 'scroll_cyclone' ? 195 : 155;
            const colA = p.kind === 'scroll_cyclone' ? '#059669' : '#10B981';
            const colB = p.kind === 'scroll_cyclone' ? '#6EE7B7' : '#A7F3D0';
            for (let k = 0; k < 6; k++) {
              const fy = -k * (tall / 6);
              const fw = 28 + k * 14 + Math.sin(this.time * 22 + k) * 9;
              ctx.strokeStyle = k % 2 === 0 ? colA : colB;
              ctx.lineWidth = 8 - k * 0.7;
              ctx.beginPath();
              ctx.ellipse(Math.sin(this.time * 16 + k) * 8, fy, fw, fw * 0.28, 0, 0, Math.PI * 2);
              ctx.stroke();
            }
          } else if (p.kind === 'talisman_bomb') {
            ctx.rotate(-p.rot);
            // Glowing crimson-gold explosive paper talisman seal!
            ctx.fillStyle = 'rgba(239, 68, 68, 0.26)';
            ctx.strokeStyle = '#EF4444';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.ellipse(0, p.y, p.radius * 0.75, p.radius * 0.26, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FEF08A';
            ctx.strokeStyle = '#DC2626';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.roundRect(-16, p.y - 52, 32, 46, 4);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#DC2626';
            ctx.font = '900 20px "Noto Sans SC", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('爆', 0, p.y - 22);
          } else if (p.kind === 'ice_shard') {
            ctx.rotate(-p.rot);
            const dir = p.vx >= 0 ? 1 : -1;
            ctx.scale(dir, 1);
            // Sharp crystalline frost icicle lance!
            ctx.fillStyle = '#BAE6FD';
            ctx.strokeStyle = '#0284C7';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(40, 0);
            ctx.lineTo(-14, -15);
            ctx.lineTo(-34, 0);
            ctx.lineTo(-14, 15);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.moveTo(26, -2);
            ctx.lineTo(-8, -8);
            ctx.lineTo(-14, -2);
            ctx.closePath();
            ctx.fill();
          } else if (p.kind === 'ice_wall') {
            ctx.rotate(-p.rot);
            // Towering jagged glacier ice spikes!
            const rise = Math.max(0.25, 1 - (p.delay ?? 0) / 0.3);
            ctx.fillStyle = 'rgba(56, 189, 248, 0.3)';
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.ellipse(0, p.y, p.radius * 0.78, p.radius * 0.28, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            [-42, 0, 42].forEach((ox, idx) => {
              const h = (idx === 1 ? 145 : 108) * rise;
              ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
              ctx.strokeStyle = '#0284C7';
              ctx.lineWidth = 3.5;
              ctx.beginPath();
              ctx.moveTo(ox - 24, p.y);
              ctx.lineTo(ox, p.y - h);
              ctx.lineTo(ox + 24, p.y);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
            });
          } else if (p.kind === 'star_meteor') {
            ctx.rotate(-p.rot);
            // Rainbow candy star meteor falling from sky!
            ctx.fillStyle = 'rgba(244, 114, 182, 0.24)';
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(0, p.y, p.radius * 0.66, p.radius * 0.24, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            const drop = Math.max(0, 1 - (p.delay ?? 0) / 0.44);
            const sy = -36 + drop * (p.y + 10);
            ctx.translate(0, sy);
            ctx.rotate(this.time * 8);
            ctx.fillStyle = p.color;
            ctx.strokeStyle = '#1D1815';
            ctx.lineWidth = 3;
            ctx.beginPath();
            for (let k = 0; k < 10; k++) {
              const r = k % 2 === 0 ? 30 : 14;
              const a = (k * Math.PI) / 5 - Math.PI / 2;
              if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
              else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (p.kind === 'ghost_fire') {
            ctx.rotate(-p.rot);
            // Eerie homing emerald-violet spectral cat flame!
            ctx.fillStyle = '#7C3AED';
            ctx.shadowColor = '#10B981';
            ctx.shadowBlur = 18;
            ctx.beginPath();
            ctx.moveTo(0, -34);
            ctx.quadraticCurveTo(28, -4, 18, 20);
            ctx.quadraticCurveTo(0, 32, -18, 20);
            ctx.quadraticCurveTo(-28, -4, 0, -34);
            ctx.fill();
            ctx.fillStyle = '#34D399';
            ctx.beginPath();
            ctx.arc(0, 4, 12, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.kind === 'black_hole') {
            ctx.rotate(-p.rot);
            // Swirling gravitational shadow black hole vortex!
            ctx.translate(0, p.y - 36);
            ctx.strokeStyle = '#A855F7';
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.ellipse(0, 0, p.radius * 0.65, p.radius * 0.34, this.time * 4, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = '#10B981';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.ellipse(0, 0, p.radius * 0.45, p.radius * 0.24, -this.time * 6, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = '#09090B';
            ctx.strokeStyle = '#E879F9';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(0, 0, 34, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else if (p.kind === 'tea_stream') {
            ctx.rotate(-p.rot);
            // Scalding golden-amber British royal black tea jet!
            ctx.fillStyle = '#D97706';
            ctx.strokeStyle = '#78350F';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.roundRect(-52, -18, 104, 36, 18);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FEF08A';
            ctx.beginPath();
            ctx.roundRect(-34, -7, 68, 9, 4);
            ctx.fill();
          } else if (p.kind === 'royal_sword') {
            ctx.rotate(-p.rot);
            // Descending glowing golden Excalibur knight broadsword!
            ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
            ctx.strokeStyle = '#FACC15';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.ellipse(0, p.y, p.radius * 0.62, p.radius * 0.22, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            const drop = Math.max(0, 1 - (p.delay ?? 0) / 0.42);
            const sy = -70 + drop * (p.y + 45);
            ctx.fillStyle = '#E2E8F0';
            ctx.strokeStyle = '#1D1815';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(-8, sy - 64);
            ctx.lineTo(8, sy - 64);
            ctx.lineTo(10, sy + 18);
            ctx.lineTo(0, sy + 38);
            ctx.lineTo(-10, sy + 18);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FACC15';
            ctx.beginPath();
            ctx.roundRect(-24, sy - 74, 48, 12, 4);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.roundRect(-6, sy - 98, 12, 26, 4);
            ctx.fill();
            ctx.stroke();
          } else if (p.kind === 'venom_flower') {
            ctx.rotate(-p.rot);
            // Giant jungle venomous thorn blossom erupting from ground!
            ctx.fillStyle = 'rgba(22, 163, 74, 0.28)';
            ctx.strokeStyle = '#22C55E';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.ellipse(0, p.y, p.radius * 0.78, p.radius * 0.28, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            const bloom = Math.max(0.3, 1 - (p.delay ?? 0) / 0.36);
            ctx.translate(0, p.y - 26 * bloom);
            for (let k = 0; k < 5; k++) {
              const a = (k * Math.PI * 2) / 5 + this.time * 3;
              ctx.fillStyle = k % 2 === 0 ? '#16A34A' : '#A855F7';
              ctx.strokeStyle = '#1D1815';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.ellipse(Math.cos(a) * 26 * bloom, Math.sin(a) * 18 * bloom, 22 * bloom, 12 * bloom, a, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
            ctx.fillStyle = '#FEF08A';
            ctx.beginPath();
            ctx.arc(0, 0, 14 * bloom, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.kind === 'boomerang_fan') {
            // Spinning pink-gold Japanese sakura folding boomerang fan!
            ctx.fillStyle = '#F9A8D4';
            ctx.strokeStyle = '#9D174D';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, 38, -1.1, 1.1);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = '#FACC15';
            ctx.lineWidth = 2.5;
            [-0.7, -0.35, 0, 0.35, 0.7].forEach((a) => {
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.lineTo(Math.cos(a) * 35, Math.sin(a) * 35);
              ctx.stroke();
            });
          } else if (p.kind === 'talisman_mine') {
            ctx.rotate(-p.rot);
            // Blinking ground explosive crimson-gold landmine talisman!
            const pulse = 0.55 + Math.abs(Math.sin(this.time * 10)) * 0.45;
            ctx.fillStyle = `rgba(239, 68, 68, ${0.24 * pulse})`;
            ctx.strokeStyle = '#EF4444';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(0, 0, 56, 20, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FEF08A';
            ctx.strokeStyle = '#DC2626';
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.roundRect(-14, -18, 28, 34, 4);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#DC2626';
            ctx.font = '900 18px "Noto Sans SC", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('爆', 0, 6);
          } else if (p.kind === 'orbit_sword') {
            // Sleek horizontal Excalibur flying knight sword aligned to its flight vector!
            ctx.fillStyle = '#E2E8F0';
            ctx.strokeStyle = '#1D1815';
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.moveTo(-26, -7);
            ctx.lineTo(24, -7);
            ctx.lineTo(42, 0);
            ctx.lineTo(24, 7);
            ctx.lineTo(-26, 7);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FACC15';
            ctx.beginPath();
            ctx.roundRect(-34, -18, 10, 36, 4);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.roundRect(-48, -5, 16, 10, 3);
            ctx.fill();
            ctx.stroke();
          } else if (p.kind === 'shadow_clone') {
            ctx.rotate(-p.rot);
            // Glowing sprinting dark-violet Shadow Cat Clone decoy!
            ctx.fillStyle = 'rgba(25, 27, 34, 0.85)';
            ctx.strokeStyle = '#10B981';
            ctx.lineWidth = 3.5;
            ctx.shadowColor = '#10B981';
            ctx.shadowBlur = 14;
            ctx.beginPath();
            ctx.ellipse(0, -24, 34, 24, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(16, -42, 18, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            // Pointed cat ears + blazing emerald eyes!
            ctx.beginPath();
            ctx.moveTo(4, -54);
            ctx.lineTo(10, -70);
            ctx.lineTo(18, -56);
            ctx.moveTo(18, -56);
            ctx.lineTo(26, -70);
            ctx.lineTo(30, -52);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#34D399';
            ctx.beginPath();
            ctx.arc(12, -42, 4, 0, Math.PI * 2);
            ctx.arc(24, -42, 4, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.kind === 'bubble_homing') {
            ctx.rotate(-p.rot);
            // Shimmering translucent aqua homing water-prison bubble!
            ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
            ctx.strokeStyle = '#E0F2FE';
            ctx.lineWidth = 4;
            ctx.shadowColor = '#0EA5E9';
            ctx.shadowBlur = 16;
            ctx.beginPath();
            ctx.arc(0, 0, p.radius * 0.82, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.75)';
            ctx.beginPath();
            ctx.ellipse(-14, -14, 12, 6, -0.5, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.kind === 'venom_swamp') {
            ctx.rotate(-p.rot);
            // Bubbling toxic emerald-purple jungle thorn swamp pool!
            ctx.fillStyle = 'rgba(22, 163, 74, 0.42)';
            ctx.strokeStyle = '#A855F7';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.ellipse(0, 0, p.radius * 0.85, p.radius * 0.3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            for (let k = 0; k < 5; k++) {
              const bx = Math.cos(k * 1.4 + this.time * 2) * p.radius * 0.55;
              const by = Math.sin(k * 1.8) * p.radius * 0.16;
              const br = 6 + ((this.time * 12 + k * 3) % 8);
              ctx.fillStyle = k % 2 === 0 ? '#4ADE80' : '#C084FC';
              ctx.beginPath();
              ctx.arc(bx, by, br, 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (p.kind === 'cup') {
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.roundRect(-11, -13, 22, 26, 4);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#78350F';
            ctx.fillRect(-8, -9, 16, 7);
          }
          ctx.restore();
        },
      });
    });

    queue.sort((a, b) => a.z - b.z);
    queue.forEach((item) => item.draw());

    // Particles
    this.particles.forEach((p) => {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === 'smoke') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.3 - alpha * 0.4), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'code_burst' && p.text) {
        // Exploding glowing CatOS monospace code fragments!
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle ?? 0);
        ctx.font = `900 ${p.size}px Consolas, Monaco, "Noto Sans SC", monospace`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#0F172A';
        ctx.strokeText(p.text, 0, 0);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, 0, 0);
      } else if (p.kind === 'spark') {
        // Directional flying manga impact sparks!
        const ang = Math.atan2(p.vy, p.vx);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3.5 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - Math.cos(ang) * p.size * (0.6 + alpha), p.y - Math.sin(ang) * p.size * (0.6 + alpha));
        ctx.stroke();
      } else if (p.kind === 'fur') {
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#1D1815';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size, p.size * 0.55, p.vx * 0.01, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 6 * alpha;
        const r = p.size * (1.15 - alpha * 0.7);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r, r * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'slash') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 7 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, (p.angle ?? 0) - 0.7, (p.angle ?? 0) + 0.7);
        ctx.stroke();
      } else if (p.kind === 'decoy') {
        drawCardboardBox(ctx, p.x, p.y, 0.8);
      }
      ctx.restore();
    });

    // Bespoke Ultimate & Skill VFX!
    this.vfxList.forEach((v) => {
      const progress = 1 - v.life / v.maxLife;
      const alpha = Math.min(1, (v.life / v.maxLife) * 1.6);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (v.kind === 'afterimage' && v.appearance) {
        ctx.globalAlpha = alpha * 0.42;
        drawCat(ctx, v.appearance, v.x, v.y, this.catRenderScale, {
          facing: v.facing,
          time: this.time,
          state: 'run',
          animPhase: 0.5,
        });
      } else if (v.kind === 'giant_loaf') {
        // Giant Golden Orange Cat-Loaf Meteor slamming from sky!
        const dropY = v.y - Math.max(0, 1 - progress * 2.2) * 420;
        ctx.translate(v.x, dropY);
        ctx.fillStyle = '#F59E0B';
        ctx.strokeStyle = '#1D1815';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(0, -44, 115, 76, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Big cute cat ears on the golden meteor loaf!
        ctx.beginPath();
        ctx.moveTo(-76, -98);
        ctx.lineTo(-92, -148);
        ctx.lineTo(-34, -116);
        ctx.moveTo(76, -98);
        ctx.lineTo(92, -148);
        ctx.lineTo(34, -116);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FEF08A';
        ctx.font = '900 32px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeText('十斤大橘!', 0, -34);
        ctx.fillText('十斤大橘!', 0, -34);
      } else if (v.kind === 'zoomies_slashes') {
        ctx.translate(v.x, v.y);
        ctx.rotate(v.angle ?? 0);
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 9 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-130, 0);
        ctx.lineTo(130, 0);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3.5 * alpha;
        ctx.stroke();
      } else if (v.kind === 'lion_claws') {
        ctx.translate(v.x, v.y);
        ctx.scale(v.facing, 1);
        for (let c = -1; c <= 1; c++) {
          ctx.strokeStyle = '#DC2626';
          ctx.lineWidth = 14 * alpha;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-110, -85 + c * 34);
          ctx.quadraticCurveTo(0, -10 + c * 34, 125, 75 + c * 34);
          ctx.stroke();
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 4 * alpha;
          ctx.stroke();
        }
      } else if (v.kind === 'lightning_bolt') {
        ctx.strokeStyle = '#A855F7';
        ctx.lineWidth = 12 * alpha;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(v.x, 0);
        ctx.lineTo(v.x - 24, v.y * 0.35);
        ctx.lineTo(v.x + 22, v.y * 0.65);
        ctx.lineTo(v.x - 8, v.y);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4 * alpha;
        ctx.stroke();
      } else if (v.kind === 'paw_stamp') {
        ctx.translate(v.x, v.y);
        ctx.rotate(v.angle ?? 0);
        const s = 0.7 + progress * 0.55;
        ctx.scale(s, s);
        ctx.fillStyle = '#FBCFE8';
        ctx.strokeStyle = '#1D1815';
        ctx.lineWidth = 3.5;
        // Main paw pad + 4 toe beans!
        ctx.beginPath();
        ctx.ellipse(0, 8, 22, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        [-22, -8, 8, 22].forEach((tx, idx) => {
          ctx.beginPath();
          ctx.arc(tx, -12 - (idx === 1 || idx === 2 ? 7 : 0), 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
      } else if (v.kind === 'coal_storm') {
        // Siamese Ultimate: dark coal meteors + 120dB sonic "喵!!" rings!
        ctx.translate(v.x, v.y);
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 6 * alpha;
        ctx.beginPath();
        ctx.arc(0, 0, 26 + progress * 85, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#1C1917';
        ctx.strokeStyle = '#F97316';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, -10 + progress * 24, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FEF08A';
        ctx.font = '900 20px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('喵!!', 0, -3);
      } else if (v.kind === 'duck_storm') {
        // Munchkin Ultimate: Giant raining golden rubber ducky meteor!
        const dropY = v.y - Math.max(0, 1 - progress * 1.45) * 320;
        ctx.translate(v.x, dropY);
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#1D1815';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(0, 6, 30, 21, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(14, -14, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F97316';
        ctx.beginPath();
        ctx.moveTo(27, -17);
        ctx.lineTo(40, -12);
        ctx.lineTo(27, -7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1D1815';
        ctx.font = '900 14px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('嘎!!', 0, 11);
      } else if (v.kind === 'eclipse_slash') {
        // Black Cat Ultimate: crimson/emerald eclipse cross-slash + glowing shadow cat eye!
        ctx.translate(v.x, v.y);
        ctx.rotate(v.angle ?? 0);
        ctx.strokeStyle = '#191B22';
        ctx.lineWidth = 18 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-140, 0);
        ctx.lineTo(140, 0);
        ctx.stroke();
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 6 * alpha;
        ctx.stroke();
        ctx.fillStyle = '#10B981';
        ctx.beginPath();
        ctx.ellipse(0, 0, 18, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.5, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (v.kind === 'perfect_dodge') {
        // Anime bullet-time cyan shockwave rings!
        ctx.translate(v.x, v.y);
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 7 * alpha;
        ctx.beginPath();
        ctx.arc(0, 0, 22 + progress * 95, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3 * alpha;
        ctx.beginPath();
        ctx.arc(0, 0, 14 + progress * 65, 0, Math.PI * 2);
        ctx.stroke();
      } else if (v.kind === 'sand_pillar') {
        // Towering golden desert sand geyser erupting upward!
        ctx.translate(v.x, v.y);
        const h = (1 - progress * 0.25) * 185;
        const w = 44 + progress * 26;
        const grad = ctx.createLinearGradient(0, 0, 0, -h);
        grad.addColorStop(0, 'rgba(217, 119, 6, 0.88)');
        grad.addColorStop(0.55, 'rgba(250, 204, 21, 0.78)');
        grad.addColorStop(1, 'rgba(254, 240, 138, 0.15)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-w * 0.65, 0);
        ctx.lineTo(-w, -h);
        ctx.lineTo(w, -h);
        ctx.lineTo(w * 0.65, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3;
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.ellipse(0, -30 - k * 48, w * (0.65 + k * 0.12), 11, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (v.kind === 'pharaoh_pyramid') {
        ctx.translate(v.x, v.y);
        ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(0, -195);
        ctx.lineTo(-125, 10);
        ctx.lineTo(125, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Glowing Pharaoh eye inside pyramid
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, -92, 28, 15, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#1D1815';
        ctx.beginPath();
        ctx.ellipse(0, -92, 5, 12, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (v.kind === 'lucky_coins') {
        // Raining sparkling gold lucky koban coins + giant 福 stamp!
        const dropY = v.y - Math.max(0, 1 - progress * 1.45) * 340;
        ctx.translate(v.x, dropY);
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#92400E';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, 24, 34, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#B45309';
        ctx.font = '900 20px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('千万两', 0, 7);
      } else if (v.kind === 'impact_star') {
        // Explosive spiky manga impact starburst right at hit contact point!
        ctx.translate(v.x, v.y);
        ctx.rotate(v.angle ?? 0);
        const s = 0.65 + progress * 0.9;
        ctx.scale(s, s);
        ctx.fillStyle = v.color;
        ctx.strokeStyle = '#1D1815';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        const spikes = 8;
        for (let i = 0; i < spikes * 2; i++) {
          const r = i % 2 === 0 ? 44 : 15;
          const a = (i * Math.PI) / spikes;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Crisp inner white core
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, 11 * (1 - progress * 0.5), 0, Math.PI * 2);
        ctx.fill();
      } else if (v.kind === 'british_crown') {
        // Giant Golden Royal Crown + Teatime Shockwave!
        ctx.translate(v.x, v.y - 30);
        const s = 0.85 + progress * 0.55;
        ctx.scale(s, s);
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#1D1815';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-58, 22);
        ctx.lineTo(-72, -38);
        ctx.lineTo(-26, -6);
        ctx.lineTo(0, -54);
        ctx.lineTo(26, -6);
        ctx.lineTo(72, -38);
        ctx.lineTo(58, 22);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(0, 2, 9, 0, Math.PI * 2);
        ctx.fill();
      } else if (v.kind === 'bengal_hunt') {
        // Savage Golden Jungle Leopard X-Claw Rend!
        ctx.translate(v.x, v.y);
        ctx.rotate(v.angle ?? 0);
        [-18, 0, 18].forEach((oy) => {
          ctx.strokeStyle = '#D97706';
          ctx.lineWidth = 14 * alpha;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-145, oy - 35);
          ctx.lineTo(145, oy + 35);
          ctx.stroke();
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 4 * alpha;
          ctx.stroke();
        });
      } else if (v.kind === 'scroll_burst') {
        // Naruto Secret Scroll Rune Circle Burst!
        ctx.translate(v.x, v.y);
        const r = 34 + progress * 120;
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 7 * alpha;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([12, 10]);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3 * alpha;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.72, progress * 3, progress * 3 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (v.kind === 'frost_pillar') {
        // Jagged Cyan Ice Spike Crystal (秘卷·冻雪)!
        ctx.translate(v.x, v.y);
        const h = (0.4 + Math.min(1, progress * 2.2) * 0.6) * 145;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.strokeStyle = '#E0F2FE';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-26, 0);
        ctx.lineTo(-10, -h * 0.78);
        ctx.lineTo(0, -h);
        ctx.lineTo(12, -h * 0.72);
        ctx.lineTo(26, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (v.kind === 'cyclone_vortex') {
        // Emerald Vacuum Tornado Rings (秘卷·气旋)!
        ctx.translate(v.x, v.y);
        for (let k = 0; k < 5; k++) {
          const ry = -k * 30;
          const rw = 36 + k * 19 + Math.sin(this.time * 18 + k) * 9;
          ctx.strokeStyle = k % 2 === 0 ? '#10B981' : '#A7F3D0';
          ctx.lineWidth = (7 - k) * alpha;
          ctx.beginPath();
          ctx.ellipse(0, ry, rw, rw * 0.3, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (v.kind === 'combo_flash') {
        // Upgraded Vivid Multi-Ring Golden-Elemental Speedline Burst for Fusion Combo Skills!
        ctx.translate(v.x, v.y);
        const r = 42 + progress * 175;
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 12 * alpha;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 5 * alpha;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
        ctx.stroke();
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4 + progress * 0.8;
          ctx.strokeStyle = k % 2 === 0 ? '#FFFFFF' : '#FACC15';
          ctx.lineWidth = 4 * alpha;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45);
          ctx.lineTo(Math.cos(a) * (r + 36), Math.sin(a) * (r + 36));
          ctx.stroke();
        }
      } else if (v.kind === 'raijin_flash') {
        // Blazing Minato-style Flying Raijin Lightning Flash Streak + Kunai Star Flare!
        ctx.translate(v.x, v.y);
        ctx.rotate(v.angle ?? 0);
        const half = (v.len ?? 240) * 0.5;
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 14 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-half, 0);
        ctx.lineTo(half, 0);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 5 * alpha;
        ctx.beginPath();
        ctx.moveTo(-half * 0.92, 0);
        ctx.lineTo(half * 0.92, 0);
        ctx.stroke();
        // Glowing star flare at destination tip!
        ctx.translate(half, 0);
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rr = k % 2 === 0 ? 22 * alpha : 7 * alpha;
          const aa = (k * Math.PI) / 4;
          if (k === 0) ctx.moveTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
          else ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
        }
        ctx.closePath();
        ctx.fill();
      } else if (v.kind === 'scroll_pillar') {
        // Towering Heaven-Piercing Secret Scroll Light Pillar!
        ctx.translate(v.x, v.y);
        const w = 68 + progress * 44;
        const g = ctx.createLinearGradient(0, -340, 0, 18);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.35, v.color);
        g.addColorStop(1, '#FFFFFF');
        ctx.fillStyle = g;
        ctx.fillRect(-w / 2, -340, w, 355);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 5 * alpha;
        ctx.beginPath();
        ctx.ellipse(0, 4, w * 0.9, w * 0.28, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (v.kind === 'flame_breath') {
        // Upgraded Roaring Volcanic Flamethrower Cone with flickering ember tongues!
        ctx.translate(v.x, v.y);
        ctx.scale(v.facing, 1);
        const reach = 285 + progress * 95;
        const g = ctx.createLinearGradient(0, 0, reach, 0);
        g.addColorStop(0, '#FEF08A');
        g.addColorStop(0.35, '#FB923C');
        g.addColorStop(0.75, '#EA580C');
        g.addColorStop(1, 'rgba(185, 28, 28, 0.08)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.quadraticCurveTo(reach * 0.45, -78 + Math.sin(this.time * 36) * 10, reach, -50);
        ctx.lineTo(reach + 24, 0);
        ctx.lineTo(reach, 50);
        ctx.quadraticCurveTo(reach * 0.45, 78 + Math.cos(this.time * 36) * 10, 0, 14);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.beginPath();
        ctx.moveTo(0, -7);
        ctx.lineTo(reach * 0.56, -22);
        ctx.lineTo(reach * 0.64, 0);
        ctx.lineTo(reach * 0.56, 22);
        ctx.lineTo(0, 7);
        ctx.closePath();
        ctx.fill();
        // Flying hot glowing embers inside stream
        for (let k = 0; k < 5; k++) {
          const ex = ((this.time * 420 + k * 68) % reach);
          const ey = Math.sin(this.time * 18 + k * 2.1) * (12 + (ex / reach) * 44);
          ctx.fillStyle = k % 2 === 0 ? '#FEF08A' : '#FFFFFF';
          ctx.beginPath();
          ctx.arc(ex, ey, 4.5 - (ex / reach) * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (v.kind === 'magma_pillar') {
        // Erupting Volcanic Magma Geyser Column!
        ctx.translate(v.x, v.y);
        const h = (0.5 + Math.min(1, progress * 2) * 0.5) * 210;
        const g = ctx.createLinearGradient(0, 0, 0, -h);
        g.addColorStop(0, '#DC2626');
        g.addColorStop(0.55, '#F97316');
        g.addColorStop(1, '#FEF08A');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-42, 0);
        ctx.lineTo(-58, -h);
        ctx.lineTo(58, -h);
        ctx.lineTo(42, 0);
        ctx.closePath();
        ctx.fill();
      } else if (v.kind === 'rock_spike') {
        // Jagged Cracked Granite Earth-Spike (缅因地裂崩山!)
        ctx.translate(v.x, v.y);
        const h = (0.45 + Math.min(1, progress * 2.4) * 0.55) * 155;
        ctx.fillStyle = '#78716C';
        ctx.strokeStyle = '#1D1815';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-34, 4);
        ctx.lineTo(-14, -h * 0.72);
        ctx.lineTo(0, -h);
        ctx.lineTo(18, -h * 0.68);
        ctx.lineTo(34, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -h + 14);
        ctx.lineTo(-6, -h * 0.45);
        ctx.lineTo(8, -10);
        ctx.stroke();
      } else if (v.kind === 'sakura_vortex') {
        // Swirling Pink-Gold Sakura Petal Barrier Storm (三花樱花风暴!)
        ctx.translate(v.x, v.y);
        const r = 65 + progress * 195;
        ctx.strokeStyle = '#EC4899';
        ctx.lineWidth = 6 * alpha;
        ctx.beginPath();
        ctx.ellipse(0, 0, r, r * 0.36, 0, 0, Math.PI * 2);
        ctx.stroke();
        for (let k = 0; k < 10; k++) {
          const a = this.time * 7 + (k * Math.PI * 2) / 10;
          const px = Math.cos(a) * r * 0.85;
          const py = Math.sin(a) * r * 0.32 - (k % 3) * 28;
          ctx.fillStyle = k % 2 === 0 ? '#F9A8D4' : '#FACC15';
          ctx.beginPath();
          ctx.ellipse(px, py, 10, 5, a, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (v.kind === 'vine_whip') {
        // Sweeping Thorny Emerald Jungle Vine Whip (豹猫狂野荆棘地藤!)
        ctx.translate(v.x, v.y);
        ctx.scale(v.facing, 1);
        const reach = 320;
        ctx.strokeStyle = '#14532D';
        ctx.lineWidth = 14 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(reach * 0.32, -48, reach * 0.68, 42, reach, -12);
        ctx.stroke();
        ctx.strokeStyle = '#4ADE80';
        ctx.lineWidth = 6 * alpha;
        ctx.stroke();
        for (let k = 1; k <= 5; k++) {
          const tx = (reach / 6) * k;
          ctx.fillStyle = '#FACC15';
          ctx.beginPath();
          ctx.moveTo(tx, -6);
          ctx.lineTo(tx + 8, -22);
          ctx.lineTo(tx + 14, -4);
          ctx.closePath();
          ctx.fill();
        }
      } else if (v.kind === 'rainbow_trail') {
        // Dazzling 5-band Rainbow Skid Trail (曼基康彩虹滑铲!)
        ctx.translate(v.x, v.y);
        ctx.globalAlpha = alpha * 0.78;
        const w = 88 * (0.65 + 0.35 * alpha);
        const bands = ['#EF4444', '#F59E0B', '#FACC15', '#22C55E', '#38BDF8'];
        bands.forEach((col, idx) => {
          ctx.fillStyle = col;
          ctx.fillRect(-w * 0.5, -18 + idx * 7, w, 7);
        });
      } else if (v.kind === 'fire_wheel') {
        // Blazing spinning fire-wheel engulfing rolling Orange Cat!
        ctx.translate(v.x, v.y);
        ctx.rotate(this.time * 18 * v.facing);
        ctx.strokeStyle = '#EA580C';
        ctx.lineWidth = 14 * alpha;
        ctx.beginPath();
        ctx.arc(0, 0, 62, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 6 * alpha;
        ctx.setLineDash([18, 12]);
        ctx.beginPath();
        ctx.arc(0, 0, 52, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (v.kind === 'frost_nova') {
        // Upgraded Expanding 8-pointed crystal fractal snowflake Ice Age Nova!
        ctx.translate(v.x, v.y);
        const r = 60 + progress * 225;
        const fg = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
        fg.addColorStop(0, `rgba(240, 249, 255, ${0.42 * alpha})`);
        fg.addColorStop(0.6, `rgba(56, 189, 248, ${0.28 * alpha})`);
        fg.addColorStop(1, 'rgba(2, 132, 199, 0.05)');
        ctx.fillStyle = fg;
        ctx.strokeStyle = '#E0F2FE';
        ctx.lineWidth = 6 * alpha;
        ctx.beginPath();
        ctx.ellipse(0, 0, r, r * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          const x2 = Math.cos(a) * r;
          const y2 = Math.sin(a) * r * 0.36;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          // Fractal crystal barbs
          ctx.lineWidth = 3 * alpha;
          const mx = x2 * 0.65;
          const my = y2 * 0.65;
          ctx.beginPath();
          ctx.moveTo(mx, my);
          ctx.lineTo(mx + Math.cos(a + 0.5) * 18, my + Math.sin(a + 0.5) * 7);
          ctx.moveTo(mx, my);
          ctx.lineTo(mx + Math.cos(a - 0.5) * 18, my + Math.sin(a - 0.5) * 7);
          ctx.stroke();
          ctx.lineWidth = 6 * alpha;
        }
      } else if (v.kind === 'vine_hook') {
        // Upgraded 360px Braided Thorny Jungle Vine Hook with sprouting emerald leaves & gold claw!
        ctx.translate(v.x, v.y);
        ctx.scale(v.facing, 1);
        const ext = 355 * (1 - progress * 0.62);
        ctx.strokeStyle = '#14532D';
        ctx.lineWidth = 14 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(ext * 0.28, -32, ext * 0.62, 28, ext, 0);
        ctx.stroke();
        ctx.strokeStyle = '#4ADE80';
        ctx.lineWidth = 6 * alpha;
        ctx.stroke();
        // Sprouting vine leaves & golden barbs along the stalk
        for (let k = 1; k <= 5; k++) {
          const lx = (ext / 6) * k;
          const ly = Math.sin(k * 1.4) * 10;
          ctx.fillStyle = k % 2 === 0 ? '#22C55E' : '#86EFAC';
          ctx.strokeStyle = '#14532D';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(lx, ly - 9, 9, 4.5, -0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FACC15';
          ctx.beginPath();
          ctx.moveTo(lx - 3, ly + 4);
          ctx.lineTo(lx + 4, ly + 15);
          ctx.lineTo(lx + 8, ly + 4);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#14532D';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(ext + 22, 0);
        ctx.lineTo(ext - 10, -18);
        ctx.lineTo(ext - 1, 0);
        ctx.lineTo(ext - 10, 18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (v.kind === 'sword_pa_slash') {
        // Gleaming British 4A Royal Knight Golden Broadsword Cleave Arc!
        ctx.translate(v.x, v.y);
        ctx.scale(v.facing, 1);
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 11 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-18, 0, 74, -1.05, 0.9);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4 * alpha;
        ctx.beginPath();
        ctx.arc(-12, 0, 68, -0.9, 0.8);
        ctx.stroke();
      } else if (v.kind === 'vine_pa_lash') {
        // Bengal 4A short thorny pulling vine lash!
        ctx.translate(v.x, v.y);
        ctx.scale(v.facing, 1);
        const reach = 195 * (1 - progress * 0.45);
        ctx.strokeStyle = '#14532D';
        ctx.lineWidth = 10 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(reach * 0.5, -24, reach, 4);
        ctx.stroke();
        ctx.strokeStyle = '#4ADE80';
        ctx.lineWidth = 4.5 * alpha;
        ctx.stroke();
      } else if (v.kind === 'ice_shatter') {
        // Crisp shattering cyan crystal shards bursting outward!
        ctx.translate(v.x, v.y);
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI * 2) / 8 + 0.25;
          const dist = 18 + progress * 92;
          ctx.save();
          ctx.translate(Math.cos(a) * dist, Math.sin(a) * dist);
          ctx.rotate(a + progress * 4);
          ctx.fillStyle = k % 2 === 0 ? '#E0F2FE' : '#38BDF8';
          ctx.strokeStyle = '#0369A1';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, -10);
          ctx.lineTo(7, 2);
          ctx.lineTo(-5, 9);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      } else if (v.kind === 'cat_bowl') {
        ctx.translate(v.x, v.y);
        ctx.fillStyle = '#CBD5E1';
        ctx.strokeStyle = '#1D1815';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-36, 6);
        ctx.lineTo(-26, -18);
        ctx.lineTo(26, -18);
        ctx.lineTo(36, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1D1815';
        ctx.font = '900 12px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('干饭!', 0, -2);
      }
      ctx.restore();
    });

    // Floating comic callouts & damage numbers
    this.floats.forEach((fl) => {
      const alpha = Math.min(1, (fl.life / fl.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${fl.size}px "Noto Sans SC", sans-serif`;
      ctx.textAlign = 'center';
      if (fl.badge) {
        const w = ctx.measureText(fl.text).width + 20;
        ctx.fillStyle = '#1D1815';
        ctx.beginPath();
        ctx.roundRect(fl.x - w / 2, fl.y - fl.size - 2, w, fl.size + 12, 8);
        ctx.fill();
        ctx.strokeStyle = fl.color;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, fl.x, fl.y + 2);
      } else {
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#1D1815';
        ctx.strokeText(fl.text, fl.x, fl.y);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, fl.x, fl.y);
      }
      ctx.restore();
    });

    // Dramatic Naruto Ultimate Cut-in!
    if (this.cutIn && this.cutIn.active) {
      drawUltimateCutIn(
        ctx,
        this.cutIn.name,
        this.cutIn.ultTitle,
        this.cutIn.appearance,
        this.cutIn.accent,
        this.cutIn.timer / this.cutIn.duration,
      );
    }

    ctx.restore();
  }

  private toHUD(f: Fighter): FighterHUDState {
    const sq = f.id === 1 ? this.squadP1 : this.squadP2;
    return {
      name: f.loadout.customName,
      breedName: f.breed.name,
      state: f.state,
      hp: Math.ceil(f.hp),
      maxHp: f.maxHp,
      trailHp: f.trailHp,
      stamina: Math.round(f.stamina),
      maxStamina: f.maxStamina,
      chakra: f.chakra,
      wins: f.wins,
      cdSkill1: f.cdSkill1,
      maxCdSkill1: f.breed.skill1.cooldown,
      cdSkill2: f.cdSkill2,
      maxCdSkill2: f.breed.skill2.cooldown,
      cdScroll: f.cdScroll,
      maxCdScroll: f.scroll.cooldown,
      cdSummon: f.cdSummon,
      maxCdSummon: f.summon.cooldown,
      summonQueue: [...f.summonQueue] as [SummonId, SummonId, SummonId],
      summonIdx: f.summonIdx,
      summonsUsed: this.config.mode === 'practice' ? 0 : (f.id === 1 ? this.p1SummonsUsed : this.p2SummonsUsed),
      summonsTotal: this.config.mode === 'practice' ? 99 : 3,
      cdSub: f.cdSub,
      maxCdSub: SUB_COOLDOWN,
      cdGum: f.cdGum,
      maxCdGum: 13.0,
      cdDash: f.cdDash,
      maxCdDash: 1.8,
      comboCount: f.comboLanded,
      comboSkillReady: f.cdSkill1 <= 0 && f.cdSkill2 <= 0 && f.ultPostLockTimer <= 0,
      statusTag: f.statusTag,
      breed: f.breed,
      patch: f.patch,
      summon: f.summon,
      scroll: f.scroll,
      appearance: f.loadout.appearance,
      squadBreeds: [sq.cats[0].breedId, sq.cats[1].breedId, sq.cats[2].breedId],
      activeSquadIdx: Math.min(2, Math.max(0, this.round - 1)),
    };
  }

  public buildHUDSnapshot(): BattleHUDSnapshot {
    return {
      phase: this.phase,
      round: this.round,
      timer: Math.ceil(this.roundTimer),
      bannerText: this.bannerText,
      bannerSub: this.bannerSub,
      arena: this.arena,
      p1: this.toHUD(this.p1),
      p2: this.toHUD(this.p2),
      statsP1: { ...this.statsP1 },
      statsP2: { ...this.statsP2 },
      usedBreedsP1: [...this.usedBreedsP1],
      usedBreedsP2: [...this.usedBreedsP2],
      winner: this.winner,
      practice:
        this.config.mode === 'practice'
          ? {
              noCd: this.practiceNoCd,
              dummyMode: this.practiceDummyMode,
              comboDamage: this.p2.comboTakenDamage,
              lastComboDamage: this.practiceLastComboDmg,
              lastComboHits: this.practiceLastComboHits,
            }
          : undefined,
      arcade:
        this.config.mode === 'arcade'
          ? {
              streak: this.arcadeStreak,
              aiLabel:
                this.arcadeAiDiff === 'insane'
                  ? '超影疯批'
                  : this.arcadeAiDiff === 'hard'
                    ? '影级猫忍'
                    : this.arcadeAiDiff === 'normal'
                      ? '决斗老手'
                      : '摸鱼人机',
              perkText:
                this.arcadeStreak > 0
                  ? `连胜加成：攻+${Math.min(20, this.arcadeStreak * 4)}% · CD-${Math.min(20, this.arcadeStreak * 4)}%`
                  : '赢下本战开启猫皇连胜加成！',
            }
          : undefined,
      chaos: this.config.mode === 'chaos',
    };
  }

  private emitHUD(): void {
    this.onHUD(this.buildHUDSnapshot());
  }
}

function emptyStats(): MatchPlayerStats {
  return {
    damageDealt: 0,
    maxCombo: 0,
    beansFarmed: 0,
    summonHits: 0,
    gumHealed: 0,
    gumSplats: 0,
    subsUsed: 0,
    dingDongCount: 0,
  };
}
