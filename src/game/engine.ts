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
  grabbedTimer: number; // Purple grab lock indicator!
  frozenTimer: number; // Frozen solid by 秘卷·冻雪!
  britishShieldCd: number; // British Shorthair auto plush shield!
  britishShieldUp: boolean;
  hitFlash: number;
  hitJitter: number; // Real-time recoil vibration during hit-stop!
  scaleX: number;
  scaleY: number;

  // Combo received tracking (for yellow-bar knockdown protection + cucumber escape)
  comboTakenHits: number;
  comboTakenDamage: number;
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

  // AI memory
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
    | 'leopard_slash';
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
  bouncesLeft?: number;
  isGrab?: boolean;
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
    | 'frost_pillar'
    | 'cyclone_vortex'
    | 'combo_flash'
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
  public shakeEnabled = true;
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
      frozenTimer: 0,
      britishShieldCd: 0,
      britishShieldUp: breed.id === 'british',
      hitFlash: 0,
      hitJitter: 0,
      scaleX: 1,
      scaleY: 1,
      comboTakenHits: 0,
      comboTakenDamage: 0,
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
    f.frozenTimer = 0;
    f.britishShieldCd = 0;
    f.britishShieldUp = f.breed.id === 'british';
    f.hitFlash = 0;
    f.hitJitter = 0;
    f.comboTakenHits = 0;
    f.comboTakenDamage = 0;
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
    if (pkt.scroll) this.remoteP2Queue.add('scroll');
    if (pkt.sub) this.remoteP2Queue.add('sub');
    if (pkt.summon) this.remoteP2Queue.add('summon');
    if (pkt.ult) this.remoteP2Queue.add('ult');
    if (pkt.gum) this.remoteP2Queue.add('gum');
    if (pkt.dash) this.remoteP2Queue.add('dash');
  }

  public serializeFrame(): unknown {
    const packFighter = (f: Fighter) => ({
      x: Math.round(f.x),
      y: Math.round(f.y),
      z: Math.round(f.z),
      facing: f.facing,
      state: f.state,
      animPhase: Number(f.animPhase.toFixed(2)),
      comboStep: f.comboStep,
      scaleX: Number(f.scaleX.toFixed(2)),
      scaleY: Number(f.scaleY.toFixed(2)),
      liquidTimer: f.liquidTimer,
      hitFlash: Number(f.hitFlash.toFixed(2)),
      hitJitter: Number(f.hitJitter.toFixed(2)),
      superArmorTimer: f.superArmorTimer,
      invulnTimer: f.invulnTimer,
      overclockCrit: f.overclockCrit,
      staticCharge: Number(f.staticCharge.toFixed(2)),
      inBoxTimer: f.inBoxTimer,
      gumProgress: Number(f.gumProgress.toFixed(2)),
      gumSplatTimer: f.gumSplatTimer,
      pancakeTimer: Number(f.pancakeTimer.toFixed(2)),
      boxTrappedTimer: Number(f.boxTrappedTimer.toFixed(2)),
      tauntedTo: f.tauntedTo,
      calicoSoul: f.calicoSoul,
      coalHeat: Number(f.coalHeat.toFixed(2)),
      shadowStealthTimer: Number(f.shadowStealthTimer.toFixed(2)),
      catnipDizzyTimer: Number(f.catnipDizzyTimer.toFixed(2)),
      parryStanceTimer: Number(f.parryStanceTimer.toFixed(2)),
      grabbedTimer: Number(f.grabbedTimer.toFixed(2)),
      frozenTimer: Number(f.frozenTimer.toFixed(2)),
      castColor: f.castColor,
      loadout: f.loadout,
    });
    return {
      time: Number(this.time.toFixed(2)),
      arenaId: this.arena.id,
      arenaSize: this.config.arenaSize ?? 'normal',
      trauma: Number(this.trauma.toFixed(2)),
      p1: packFighter(this.p1),
      p2: packFighter(this.p2),
      projectiles: this.projectiles.map((p) => ({
        kind: p.kind,
        x: Math.round(p.x),
        y: Math.round(p.y),
        z: Math.round(p.z),
        radius: p.radius,
        rot: Number(p.rot.toFixed(2)),
      })),
      summons: this.summons.map((s) => ({
        kind: s.kind,
        x: Math.round(s.x),
        y: Math.round(s.y),
        z: Math.round(s.z),
        facing: s.facing,
        state: s.state,
      })),
      hazards: this.hazards.map((h) => ({
        kind: h.kind,
        x: Math.round(h.x),
        y: Math.round(h.y),
        z: Math.round(h.z),
        vx: h.vx,
        life: Number(h.life.toFixed(2)),
        label: h.label,
      })),
      particles: this.particles.slice(-45),
      vfxList: this.vfxList.slice(-24),
      floats: this.floats.slice(-18),
      cutIn: this.cutIn && this.cutIn.active ? { ...this.cutIn } : null,
      hud: this.buildHUDSnapshot(),
    };
  }

  public applyRemoteFrame(frame: unknown): void {
    if (this.config.netRole !== 'guest' || !frame || typeof frame !== 'object') return;
    const f = frame as {
      time: number;
      arenaId: string;
      arenaSize?: MatchConfig['arenaSize'];
      trauma: number;
      p1: Partial<Fighter>;
      p2: Partial<Fighter>;
      projectiles: Projectile[];
      summons: SummonEntity[];
      hazards: ArenaHazard[];
      particles: Particle[];
      vfxList: SpecialVFX[];
      floats: FloatingText[];
      cutIn: CutInState | null;
      hud: BattleHUDSnapshot;
    };
    this.time = f.time;
    this.arena = getArena(f.arenaId);
    if (f.arenaSize && f.arenaSize !== this.config.arenaSize) {
      this.config.arenaSize = f.arenaSize;
      this.applyArenaSize(f.arenaSize);
    }
    this.trauma = f.trauma;
    Object.assign(this.p1, f.p1);
    Object.assign(this.p2, f.p2);
    if (this.p1.loadout) this.p1.breed = getBreed(this.p1.loadout.breedId);
    if (this.p2.loadout) this.p2.breed = getBreed(this.p2.loadout.breedId);
    this.projectiles = f.projectiles;
    this.summons = f.summons;
    this.hazards = f.hazards;
    this.particles = f.particles;
    this.vfxList = f.vfxList;
    this.floats = f.floats;
    this.cutIn = f.cutIn;
    this.phase = f.hud.phase;
    this.round = f.hud.round;
    this.roundTimer = f.hud.timer;
    sound.setBgmUrgent(this.roundTimer <= 15 && this.phase === 'fighting');
    this.onHUD(f.hud);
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
      else if (action === 'combo_skill') this.emitGuestInput({ skill1: true, skill2: true });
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
      comboSkill: sk1 && sk2,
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
    // Guest mode: stream local inputs to Host and render Host's authoritative frames!
    if (this.config.netRole === 'guest') {
      this.guestInputAcc += dt;
      const hasAction =
        this.hasBuffered('KeyJ', 'KeyK', 'KeyL', 'KeyE', 'Semicolon', 'KeyN', 'KeyU', 'KeyI', 'KeyO', 'KeyH', 'ShiftLeft', 'ShiftRight', 'KeyQ', 'Space');
      if (hasAction || this.guestInputAcc >= 1 / 30) {
        this.guestInputAcc = 0;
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

    // Host broadcasts authoritative state frames to Guest at ~30Hz!
    if (this.config.netRole === 'host' && this.onSyncFrame) {
      this.syncAcc += dt;
      if (this.syncAcc >= 1 / 30) {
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
    f.grabbedTimer = Math.max(0, f.grabbedTimer - dt);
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
      if (f.comboTakenReset <= 0) {
        f.comboTakenHits = 0;
        f.comboTakenDamage = 0;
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
      f.statusTag = '🟣 被破霸体抓取锁定!';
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
    // Wall clamp & Maine Coon Gravity.push wall-bounce!
    if (f.x < this.arenaXMin) {
      f.x = this.arenaXMin;
      if (f.vx < -220 && f.state === 'hurt') {
        f.vx = 180;
        f.vy = Math.max(f.vy, 260);
        this.spawnFloat(f.x + 20, f.z - 60, '撞墙弹飞!', '#F59E0B', 20);
        this.addTrauma(0.3);
      }
    } else if (f.x > this.arenaXMax) {
      f.x = this.arenaXMax;
      if (f.vx > 220 && f.state === 'hurt') {
        f.vx = -180;
        f.vy = Math.max(f.vy, 260);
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
        f.staticCharge = Math.min(1, f.staticCharge + dt * 0.19);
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
      if (dist < 120 && foe.invulnTimer <= 0) {
        f.staticCharge = 0;
        sound.glitch();
        this.spawnRing(f.x, f.z - 25, '#38BDF8', 105);
        this.spawnFloat(f.x, f.z - 90, 'StaticFur.discharge() 静电啪!', '#38BDF8', 17, true);
        const dir = foe.x >= f.x ? 1 : -1;
        this.applyHit(f, foe, {
          damage: 74,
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
    this.vfxList.push({
      kind: 'scroll_burst',
      x: f.x,
      y: f.z - 28,
      facing: f.facing,
      color: sc.accent,
      life: 0.42,
      maxLife: 0.42,
    });

    if (sc.id === 'super_armor') {
      f.superArmorTimer = Math.max(f.superArmorTimer, 4.2);
      f.atkBuffTimer = Math.max(f.atkBuffTimer, 4.2);
      this.spawnRing(f.x, f.z - 22, '#EAB308', 175);
      this.spawnFloat(f.x, f.z - 120, '🟡 秘卷·霸体金刚猫皮! (4.2s霸体)', '#FACC15', 20, true);
    } else if (sc.id === 'dispel') {
      // Classic Naruto 散: SHATTERS enemy Super Armor, Shields, Stealth, Buffs & launches close enemy!
      this.spawnRing(f.x, f.z - 22, '#9333EA', 255);
      this.addTrauma(0.5);
      this.spawnFloat(f.x, f.z - 120, '🟣 秘卷·散!! 破霸体清增益!', '#C084FC', 20, true);
      if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.2) < 255) {
        const hadBuff = foe.superArmorTimer > 0 || foe.shieldTimer > 0 || foe.shadowStealthTimer > 0;
        foe.superArmorTimer = 0;
        foe.shieldTimer = 0;
        foe.atkBuffTimer = 0;
        foe.shadowStealthTimer = 0;
        foe.parryStanceTimer = 0;
        foe.britishShieldUp = false;
        this.applyHit(f, foe, {
          damage: hadBuff ? 118 : 88,
          knockX: (foe.x >= f.x ? 1 : -1) * 240,
          launchY: 420,
          stun: 0.72,
          heavy: true,
          isGrab: true,
          tag: hadBuff ? '💥 散·击碎霸体护盾!!' : '🟣 秘卷·散震飞!',
        });
      }
    } else if (sc.id === 'frost_snow') {
      // Classic Naruto 冻雪: wide freezing blizzard pillar locking enemy in solid ice for 1.45s!
      const tx = Math.max(this.arenaXMin + 40, Math.min(this.arenaXMax - 40, f.x + f.facing * 165));
      this.vfxList.push({
        kind: 'frost_pillar',
        x: tx,
        y: f.z,
        facing: f.facing,
        color: '#38BDF8',
        life: 0.55,
        maxLife: 0.55,
      });
      sound.freezeDingDong();
      this.spawnFloat(f.x, f.z - 120, '❄️ 秘卷·冻雪凛冬阵!!', '#38BDF8', 20, true);
      if (Math.abs(foe.x - tx) < 155 && Math.abs(foe.z - f.z) < 120 && foe.invulnTimer <= 0) {
        foe.frozenTimer = 1.45;
        foe.vx = 0;
        foe.vz = 0;
        this.applyHit(f, foe, {
          damage: 78,
          knockX: 0,
          launchY: 0,
          stun: 1.45,
          heavy: true,
          tag: '❄️ 冻雪冰封 1.45s!!',
        });
      }
    } else if (sc.id === 'cyclone') {
      // Classic Naruto 气旋: pulls enemies inward + 30% speed boost + juggle!
      f.liquidTimer = Math.max(f.liquidTimer, 2.5);
      this.vfxList.push({
        kind: 'cyclone_vortex',
        x: f.x,
        y: f.z - 18,
        facing: f.facing,
        color: '#14B8A6',
        life: 0.65,
        maxLife: 0.65,
      });
      this.spawnFloat(f.x, f.z - 120, '🌪 秘卷·气旋吸猫龙卷!!', '#2DD4BF', 20, true);
      if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.15) < 250) {
        const pullDir = f.x >= foe.x ? 1 : -1;
        this.applyHit(f, foe, {
          damage: 86,
          knockX: pullDir * 280,
          launchY: 430,
          stun: 0.78,
          heavy: true,
          tag: '🌪 气旋强吸附浮空!',
        });
      }
    } else if (sc.id === 'thunder_strike') {
      // Classic Naruto 雷电击: instant off-screen tracking thunderbolt poke!
      this.vfxList.push({
        kind: 'lightning_bolt',
        x: foe.x,
        y: foe.z - 10,
        facing: 1,
        color: '#FACC15',
        life: 0.36,
        maxLife: 0.36,
      });
      sound.glitch();
      this.spawnFloat(f.x, f.z - 120, '⚡ 秘卷·雷电击!! 远程先手!', '#FACC15', 20, true);
      if (Math.abs(foe.x - f.x) < 580 && foe.invulnTimer <= 0) {
        this.applyHit(f, foe, {
          damage: 90,
          knockX: f.facing * 90,
          launchY: 220,
          stun: 0.85,
          heavy: true,
          tag: '⚡ 天雷劈中僵直!',
        });
      }
    } else if (sc.id === 'chakra_surge') {
      // Classic Naruto 查克拉: instant +2.0 beans + 45 stamina!
      f.chakra = Math.min(MAX_CHAKRA, f.chakra + 2.0);
      f.stamina = Math.min(f.maxStamina, f.stamina + 45);
      this.spawnRing(f.x, f.z - 22, '#EF4444', 180);
      this.spawnFloat(f.x, f.z - 120, '🔥 秘卷·查克拉!! +2豆 +45耐!', '#F97316', 20, true);
    } else if (sc.id === 'counter_paw') {
      // Guard/Parry Counter Scroll!
      f.parryStanceTimer = 0.78;
      f.parrySource = 'scroll';
      f.vx = 0;
      f.vz = 0;
      this.spawnFloat(f.x, f.z - 120, '🛡 秘卷·猫步防反架势!!', '#10B981', 20, true);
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

    // Face opponent if close-ish
    if (Math.abs(foe.x - f.x) > 10) {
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
      if (f.cdSummon > 0) return;
      const activeSum = getSummon(f.summonQueue[f.summonIdx % 3] ?? f.summon.id);
      f.summon = activeSum;
      f.cdSummon = activeSum.cooldown;
      this.spawnSummon(f, foe);
      // Cycle to the next summon in the player's 3-Summon pre-drafted squad!
      f.summonIdx = (f.summonIdx + 1) % 3;
      if (f.id === 1) this.p1SummonIdx = f.summonIdx;
      else this.p2SummonIdx = f.summonIdx;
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
      f.cdSkill1 = f.breed.skill1.cooldown;
      f.cdSkill2 = f.breed.skill2.cooldown;
      this.spendStamina(f, 22);
      f.state = 'skill';
      f.actionKind = 'combo_skill';
      f.stateTimer = 0.64;
      f.animPhase = 0;
      f.actionHitDone = false;
      f.skillChakraGranted = false;
      f.actionTickTimer = 0;
      f.skillStartWindow = 0;
      f.lastSkillCast = '';
      f.superArmorTimer = Math.max(f.superArmorTimer, 0.56);
      f.castColor = '#F59E0B';
      f.scaleX = 1.28;
      f.scaleY = 0.78;
      if (f.breed.id === 'calico') this.cycleCalicoSoul(f);
      if (f.breed.id === 'siamese') this.addSiameseCoal(f, 0.6);
      if (f.breed.id === 'blackcat') f.shadowStealthTimer = Math.max(f.shadowStealthTimer, 0.55);
      f.vx = f.facing * (f.breed.id === 'ragdoll' || f.breed.id === 'sphynx' ? 140 : 460);
      sound.ultimate();
      this.vfxList.push({
        kind: 'combo_flash',
        x: f.x,
        y: f.z - 34,
        facing: f.facing,
        color: f.breed.skill1.accent,
        life: 0.45,
        maxLife: 0.45,
      });
      this.spawnFloat(f.x, f.z - 126, `🔥 组合技 · ${f.breed.comboSkillName}!!`, '#FEF08A', 21, true);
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
      f.skillStartWindow = isSlide ? 0 : 0.24;
      f.lastSkillCast = isSlide ? '' : 'skill1';
      f.castColor = isSlide ? '#22D3EE' : f.breed.skill1.accent;
      f.scaleX = 1.2;
      f.scaleY = 0.84;
      if (f.breed.id === 'orange' && f.hp < f.maxHp * 0.4) {
        f.superArmorTimer = Math.max(f.superArmorTimer, 0.52);
      }
      // Startup movement & stances for Skill 1 & Skill 1 Slide-PA!
      const bid = f.breed.id;
      if (bid === 'orange') {
        if (isSlide) { f.vx = f.facing * 420; f.superArmorTimer = Math.max(f.superArmorTimer, 0.4); }
        else { f.vy = 510; f.vx = f.facing * 270; f.superArmorTimer = 0.5; }
      } else if (bid === 'cow') {
        if (isSlide) {
          const behindX = Math.max(this.arenaXMin + 24, Math.min(this.arenaXMax - 24, foe.x - foe.facing * 82));
          this.spawnSmoke(f.x, f.z - 22, 6);
          f.x = behindX;
          f.z = foe.z;
          f.facing = foe.x >= f.x ? 1 : -1;
          f.invulnTimer = 0.28;
        } else {
          f.vx = f.facing * 500;
        }
      } else if (bid === 'mainecoon') {
        f.vx = f.facing * (isSlide ? 120 : 320);
        if (!isSlide) f.superArmorTimer = Math.max(f.superArmorTimer, 0.35);
      } else if (bid === 'tabby') {
        f.vx = f.facing * (isSlide ? 440 : 580);
        if (!isSlide) f.vy = 230;
      } else if (bid === 'sphynx') {
        if (isSlide) { f.vx = f.facing * 620; f.invulnTimer = Math.max(f.invulnTimer, 0.22); f.liquidTimer = Math.max(f.liquidTimer, 0.38); }
        else { f.vx = -f.facing * 80; }
      } else if (bid === 'calico') {
        this.cycleCalicoSoul(f);
        f.vx = f.facing * (isSlide ? 220 : 510);
        if (!isSlide) f.vy = 220;
      } else if (bid === 'siamese') {
        this.addSiameseCoal(f, 0.28);
        f.vx = isSlide ? f.facing * 540 : -f.facing * 90;
      } else if (bid === 'munchkin') {
        if (isSlide) { f.vx = f.facing * 460; f.superArmorTimer = Math.max(f.superArmorTimer, 0.52); }
        else { f.vx = f.facing * 620; f.liquidTimer = Math.max(f.liquidTimer, 0.58); }
      } else if (bid === 'blackcat') {
        if (isSlide) {
          const behindX = Math.max(this.arenaXMin + 24, Math.min(this.arenaXMax - 24, foe.x - foe.facing * 84));
          this.spawnSmoke(f.x, f.z - 22, 6);
          f.x = behindX;
          f.z = foe.z;
          f.facing = foe.x >= f.x ? 1 : -1;
          f.shadowStealthTimer = Math.max(f.shadowStealthTimer, 0.52);
          f.invulnTimer = 0.24;
        } else {
          f.vx = f.facing * 640;
          f.shadowStealthTimer = Math.max(f.shadowStealthTimer, 0.32);
          f.invulnTimer = Math.max(f.invulnTimer, 0.14);
        }
      } else if (bid === 'british') {
        if (isSlide) {
          f.vx = f.facing * 480;
          f.superArmorTimer = Math.max(f.superArmorTimer, 0.52);
        } else {
          f.vx = 0;
          f.vz = 0;
          f.stateTimer = 0.72;
          f.parryStanceTimer = 0.72;
          f.parrySource = 'british';
        }
      } else if (bid === 'bengal') {
        f.vx = f.facing * (isSlide ? 620 : 580);
        if (isSlide) f.invulnTimer = Math.max(f.invulnTimer, 0.2);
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
        if (isSlide) { f.vx = f.facing * 540; f.superArmorTimer = 0.6; }
      } else if (bid === 'cow') {
        if (isSlide) { f.vx = f.facing * 480; }
      } else if (bid === 'mainecoon') {
        if (!isSlide) { f.vx = f.facing * 520; f.superArmorTimer = 0.48; }
      } else if (bid === 'ragdoll') {
        if (!isSlide) {
          f.vx = 0;
          f.stateTimer = 0.65;
          f.parryStanceTimer = 0.65;
          f.parrySource = 'ragdoll';
        } else {
          f.vx = -f.facing * 240;
          f.vy = 200;
        }
      } else if (bid === 'tabby') {
        if (!isSlide) {
          f.vx = 0;
          f.stateTimer = 0.65;
          f.parryStanceTimer = 0.65;
          f.parrySource = 'skill';
        } else {
          f.vx = f.facing * 320;
        }
      } else if (bid === 'calico') {
        this.cycleCalicoSoul(f);
        if (isSlide) {
          f.vx = 0;
          f.stateTimer = 0.65;
          f.parryStanceTimer = 0.65;
          f.parrySource = 'calico';
        } else {
          f.vx = -f.facing * 140;
        }
      } else if (bid === 'siamese') {
        this.addSiameseCoal(f, 0.28);
        f.vx = isSlide ? f.facing * 500 : -f.facing * 110;
      } else if (bid === 'munchkin') {
        sound.duckQuack();
        if (isSlide) { f.vx = f.facing * 480; f.vy = 220; }
        else { f.vx = -f.facing * 80; }
      } else if (bid === 'blackcat') {
        f.vx = -f.facing * 210;
        f.shadowStealthTimer = Math.max(f.shadowStealthTimer, 0.65);
        f.invulnTimer = Math.max(f.invulnTimer, 0.28);
        this.spawnSmoke(f.x, f.z - 22, 6);
      } else if (bid === 'british') {
        if (!isSlide) { f.vx = f.facing * 460; f.superArmorTimer = Math.max(f.superArmorTimer, 0.4); }
      } else if (bid === 'bengal') {
        if (!isSlide) { f.vx = f.facing * 560; f.vy = 180; }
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

    // Choreographed 5-hit bespoke martial-arts PA per cat breed (STABLE Naruto juggle loops!)
    if (f.stamina < 3) {
      f.state = 'panting';
      f.stateTimer = 1.15;
      this.spawnFloat(f.x, f.z - 95, '耐力耗尽...瘫了!', '#94A3B8', 16);
      return;
    }
    this.spendStamina(f, 3.2);
    f.comboStep = (f.comboStep % 5) + 1;
    f.comboResetTimer = 0.96;
    f.state = 'attack';
    f.actionKind = `combo${f.comboStep}` as Fighter['actionKind'];
    const bid = f.breed.id;
    const speedFactor =
      bid === 'sphynx' && Math.hypot(f.x - foe.x, f.z - foe.z) < 200
        ? 0.84
        : bid === 'bengal'
          ? 0.94
          : bid === 'blackcat'
            ? 0.95
            : bid === 'siamese'
              ? 0.96
              : bid === 'cow' || bid === 'munchkin'
                ? 0.97
                : bid === 'tabby'
                  ? 0.98
                  : bid === 'orange' || bid === 'british'
                    ? 1.08
                    : bid === 'mainecoon'
                      ? 1.05
                      : 1.0;
    const stepDurations = [0.17, 0.19, 0.22, 0.24, 0.32];
    f.stateTimer = stepDurations[f.comboStep - 1] * speedFactor;
    f.animPhase = 0;
    f.actionHitDone = false;

    // Bespoke per-cat movement & special startup per PA step!
    if (bid === 'orange') {
      if (f.comboStep === 1) f.vx = f.facing * 105;
      else if (f.comboStep === 2) f.vx = f.facing * 165;
      else if (f.comboStep === 3) { f.vx = f.facing * 100; f.vy = Math.max(f.vy, 140); }
      else if (f.comboStep === 4) f.vx = f.facing * 210;
      else { f.vx = f.facing * 210; f.vy = Math.max(f.vy, 240); f.superArmorTimer = Math.max(f.superArmorTimer, 0.16); }
    } else if (bid === 'cow') {
      if (f.comboStep <= 2) f.vx = f.facing * 145;
      else if (f.comboStep === 3) { f.vx = f.facing * 175; f.vy = Math.max(f.vy, 90); }
      else if (f.comboStep === 4) {
        if (Math.abs(foe.x - f.x) < 185 && Math.abs(foe.z - f.z) < 82) {
          this.spawnSmoke(f.x, f.z - 18, 3);
          f.x = Math.max(this.arenaXMin + 20, Math.min(this.arenaXMax - 20, foe.x - foe.facing * 68));
          f.facing = foe.x >= f.x ? 1 : -1;
        } else {
          f.vx = f.facing * 220;
        }
      } else { f.vx = f.facing * 250; f.vy = Math.max(f.vy, 140); }
    } else if (bid === 'mainecoon') {
      if (f.comboStep <= 2) f.vx = f.facing * 115;
      else if (f.comboStep === 3) { f.vx = f.facing * 130; f.vy = Math.max(f.vy, 110); }
      else if (f.comboStep === 4) f.vx = f.facing * 220;
      else { f.vx = f.facing * 220; f.vy = Math.max(f.vy, 160); }
    } else if (bid === 'ragdoll') {
      if (f.comboStep <= 2) f.vx = f.facing * 95;
      else if (f.comboStep === 3) { f.vx = f.facing * 110; f.vy = Math.max(f.vy, 100); }
      else if (f.comboStep === 4) f.vx = -f.facing * 55;
      else { f.vx = -f.facing * 145; f.vy = Math.max(f.vy, 155); }
    } else if (bid === 'sphynx') {
      if (f.comboStep === 1) f.vx = f.facing * 130;
      else if (f.comboStep === 2 || f.comboStep === 3) {
        f.vx = f.facing * (f.comboStep === 3 ? 250 : 185);
        f.liquidTimer = Math.max(f.liquidTimer, 0.24);
      } else if (f.comboStep === 4) { f.vx = f.facing * 80; f.vy = Math.max(f.vy, 120); }
      else { f.vx = f.facing * 260; }
    } else if (bid === 'calico') {
      if (f.comboStep <= 2) f.vx = f.facing * 125;
      else if (f.comboStep === 3) f.vx = f.facing * 135;
      else if (f.comboStep === 4) f.vx = -f.facing * 40;
      else { f.vx = f.facing * 245; f.vy = Math.max(f.vy, 230); }
    } else if (bid === 'siamese') {
      if (f.comboStep <= 2) f.vx = f.facing * 140;
      else if (f.comboStep === 3) { f.vx = f.facing * 165; f.vy = Math.max(f.vy, 130); }
      else if (f.comboStep === 4) { f.vx = f.facing * 225; f.vy = Math.max(f.vy, 150); }
      else { f.vx = f.facing * 215; f.vy = Math.max(f.vy, 280); }
    } else if (bid === 'munchkin') {
      if (f.comboStep <= 2) f.vx = f.facing * 140;
      else if (f.comboStep === 3) { f.vx = f.facing * 195; f.liquidTimer = Math.max(f.liquidTimer, 0.26); }
      else if (f.comboStep === 4) { f.vx = f.facing * 220; sound.duckQuack(); }
      else { f.vx = f.facing * 240; f.vy = Math.max(f.vy, 230); }
    } else if (bid === 'blackcat') {
      if (f.comboStep <= 2) f.vx = f.facing * 155;
      else if (f.comboStep === 3) { f.vx = f.facing * 180; f.vy = Math.max(f.vy, 120); }
      else if (f.comboStep === 4) { f.vx = f.facing * 220; f.vy = Math.max(f.vy, 200); }
      else { f.vx = f.facing * 290; f.shadowStealthTimer = Math.max(f.shadowStealthTimer, 0.22); }
    } else if (bid === 'british') {
      if (f.comboStep <= 2) f.vx = f.facing * 110;
      else if (f.comboStep === 3) f.vx = f.facing * 150;
      else if (f.comboStep === 4) { f.vx = f.facing * 210; f.liquidTimer = Math.max(f.liquidTimer, 0.2); }
      else { f.vx = f.facing * 215; f.vy = Math.max(f.vy, 220); }
    } else if (bid === 'bengal') {
      if (f.comboStep <= 2) f.vx = f.facing * 160;
      else if (f.comboStep === 3) { f.vx = f.facing * 185; f.vy = Math.max(f.vy, 120); }
      else if (f.comboStep === 4) { f.vx = f.facing * 245; f.vy = Math.max(f.vy, 210); }
      else { f.vx = f.facing * 285; f.vy = Math.max(f.vy, 175); }
    } else {
      if (f.comboStep === 1) f.vx = f.facing * 115;
      else if (f.comboStep === 2) f.vx = f.facing * 145;
      else if (f.comboStep === 3) { f.vx = f.facing * 165; f.vy = Math.max(f.vy, 110); }
      else if (f.comboStep === 4) { f.vx = f.facing * 185; f.vy = Math.max(f.vy, 265); }
      else { f.vx = f.facing * 270; f.vy = Math.max(f.vy, 140); }
    }
    f.scaleX = f.comboStep === 5 ? 1.28 : 1.16;
    f.scaleY = f.comboStep === 5 ? 0.8 : 0.88;
    sound.swipe(0.88 + f.comboStep * 0.14);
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

    // Ranged PA 4A specials (Ragdoll mini-hairball & Calico mini-coin — fire even at medium range!)
    if (bid === 'ragdoll' && step === 4) {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.id,
        kind: 'mini_hairball',
        x: f.x + f.facing * 42,
        y: f.y + 30,
        z: f.z,
        vx: f.facing * 560,
        vy: 0,
        vz: 0,
        radius: 26,
        damage: 58,
        stun: 0.56,
        knockX: f.facing * 95,
        launchY: 250,
        life: 0.56,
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
        x: f.x + f.facing * 42,
        y: f.y + 30,
        z: f.z,
        vx: f.facing * 580,
        vy: 0,
        vz: 0,
        radius: 24,
        damage: 54,
        stun: 0.54,
        knockX: f.facing * 95,
        launchY: 250,
        life: 0.52,
        color: '#FACC15',
        rot: 0,
      });
      sound.uiClick(880);
      return;
    }

    // Generous Naruto-Scale 2.5D PA hitboxes so once you win neutral, your PA juggle stays ROCK-SOLID!
    const isSpinAoe =
      (step === 3 &&
        (bid === 'tabby' ||
          bid === 'cow' ||
          bid === 'ragdoll' ||
          bid === 'orange' ||
          bid === 'siamese' ||
          bid === 'munchkin' ||
          bid === 'blackcat' ||
          bid === 'british' ||
          bid === 'bengal')) ||
      (step === 5 && (bid === 'orange' || bid === 'ragdoll' || bid === 'munchkin' || bid === 'british'));
    const range =
      (bid === 'sphynx' && step === 4
        ? 210
        : isSpinAoe
          ? 182
          : step === 5
            ? 170
            : 154) + reachBoost;
    const hitZ = isSpinAoe ? 105 : 88;
    const hitY = step >= 4 ? 185 : 155;
    const minDx = isSpinAoe ? -120 : -44;

    if (!(dx > minDx && dx < range && dz < hitZ && dy < hitY)) return;

    // Steady Naruto-style juggle float: if opponent is already airborne, keep them cleanly suspended right in front!
    const airJuggleLift = foe.y > 12 ? 235 : 0;

    if (step === 1) {
      this.spawnSlashArc(f.x + f.facing * 60, f.z - f.y - 38, f.facing, '#FFFFFF');
      this.applyHit(f, foe, {
        damage: bid === 'mainecoon' ? 37 : 34,
        knockX: f.facing * 72,
        launchY: Math.max(45, airJuggleLift),
        stun: 0.46,
        heavy: false,
      });
    } else if (step === 2) {
      const col = bid === 'ragdoll' ? '#F472B6' : bid === 'cow' ? '#38BDF8' : bid === 'mainecoon' ? '#EF4444' : '#FFFFFF';
      this.spawnSlashArc(f.x + f.facing * 62, f.z - f.y - 44, f.facing, col);
      this.spawnSlashArc(f.x + f.facing * 62, f.z - f.y - 26, f.facing, '#FFFFFF');
      this.applyHit(f, foe, {
        damage: bid === 'ragdoll' ? 42 : 38,
        knockX: f.facing * 82,
        launchY: Math.max(85, airJuggleLift),
        stun: 0.48,
        heavy: false,
        tag: bid === 'orange' ? '肚腩顶撞!' : bid === 'sphynx' ? '液态扫腿!' : undefined,
      });
    } else if (step === 3) {
      const ringCol =
        bid === 'orange'
          ? '#F59E0B'
          : bid === 'cow'
            ? '#38BDF8'
            : bid === 'mainecoon'
              ? '#DC2626'
              : bid === 'ragdoll'
                ? '#EC4899'
                : bid === 'british'
                  ? '#64748B'
                  : bid === 'bengal'
                    ? '#16A34A'
                    : '#FACC15';
      this.spawnRing(f.x + f.facing * 26, f.z - f.y - 24, ringCol, 130);
      const tags: Record<string, string> = {
        orange: '坐地泰山震!',
        cow: '疯转陀螺!',
        mainecoon: '巨尾砸地!',
        ragdoll: '仙女转圈!',
        tabby: '旋风扫尾!',
        sphynx: '沙暴滑步!',
        calico: '招财狂拍!',
        siamese: '煤灰回旋踢!',
        munchkin: '低盘陀螺!',
        blackcat: '影分身夹击!',
        british: '圆肚震击!',
        bengal: '丛林旋风尾!',
      };
      this.applyHit(f, foe, {
        damage: 45,
        knockX: f.facing * 82,
        launchY: Math.max(195, airJuggleLift + 25),
        stun: 0.54,
        heavy: false,
        tag: tags[bid],
      });
    } else if (step === 4) {
      this.spawnRing(foe.x, foe.z - foe.y - 28, '#F59E0B', 96);
      const tags: Record<string, string> = {
        orange: '橘球滚翻!',
        cow: '瞬步反划!',
        mainecoon: '雄狮冲肩!',
        tabby: '兔子蹬鹰!',
        sphynx: '荷鲁斯眼闪!',
        siamese: '挖煤飞扑!',
        munchkin: '小鸭头槌!',
        blackcat: '夜煞闪身踢!',
        british: '银毛滑铲!',
        bengal: '腾空飞扑!',
      };
      this.applyHit(f, foe, {
        damage: bid === 'sphynx' ? 54 : 50,
        knockX: f.facing * 92,
        launchY: 315,
        stun: 0.58,
        heavy: false,
        tag: tags[bid],
      });
    } else {
      // 5A Bespoke Finisher per Cat + PA Skill-CD Refund Reward!
      this.rewardFiveAHit(f);
      const finColor: Record<string, string> = {
        orange: '#F59E0B',
        cow: '#6366F1',
        mainecoon: '#DC2626',
        ragdoll: '#EC4899',
        tabby: '#F97316',
        sphynx: '#FACC15',
        calico: '#FACC15',
        siamese: '#0EA5E9',
        munchkin: '#FACC15',
        blackcat: '#10B981',
        british: '#38BDF8',
        bengal: '#16A34A',
      };
      const finTag: Record<string, string> = {
        orange: '🍊 十斤重砸! (CD-1.2s)',
        cow: '⚡ 午夜下劈! (CD-1.2s)',
        mainecoon: '🦁 百兽裂地三爪! (CD-1.2s)',
        ragdoll: '🎀 静电雷鸣推掌! (CD-1.2s)',
        tabby: '🔥 功夫烈焰飞踹! (CD-1.2s)',
        sphynx: '👑 法老金刃斩! (CD-1.2s)',
        calico: '🪙 翻脸爆金币踢! (+0.3豆 CD-1.2s)',
        siamese: '🖤 焦炭升龙爪! (念经+12耐 CD-1.2s)',
        munchkin: '🐥 雪球弹簧重砸! (CD-1.2s)',
        blackcat: '🌑 月下居合断! (CD-1.2s)',
        british: '🎩 皇家肚腩坐! (CD-1.2s)',
        bengal: '🐆 猎王裂空斩! (CD-1.2s)',
      };
      if (bid === 'calico') {
        f.chakra = Math.min(MAX_CHAKRA, f.chakra + 0.3);
      } else if (bid === 'siamese') {
        f.stamina = Math.min(f.maxStamina, f.stamina + 12);
        foe.slowTimer = Math.max(foe.slowTimer, 1.4);
      }
      this.spawnRing(foe.x, foe.z - foe.y - 24, finColor[bid] ?? '#F97316', 150);
      this.spawnSlashArc(f.x + f.facing * 64, f.z - f.y - 40, f.facing, finColor[bid] ?? '#F97316');
      this.applyHit(f, foe, {
        damage: bid === 'ragdoll' ? 84 : bid === 'mainecoon' ? 82 : bid === 'bengal' ? 82 : 78,
        knockX: f.facing * 240,
        launchY: 385,
        stun: 0.64,
        heavy: true,
        tag: finTag[bid],
      });
    }
  }

  private runSkill1Logic(f: Fighter, foe: Fighter, dx: number, dz: number, dt: number, isSlide: boolean): void {
    const id = f.breed.id;
    if (id === 'orange') {
      if (isSlide) {
        // 滑普攻：十斤坐杀【真抓取】破霸体贴脸抱坐!
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 165 && dz < 98) {
          f.actionHitDone = true;
          this.spawnRing(foe.x, foe.z - 12, '#A855F7', 195);
          this.applyHit(f, foe, {
            damage: 102,
            knockX: f.facing * 150,
            launchY: 460,
            stun: 0.78,
            heavy: true,
            isSkill: true,
            isGrab: true,
            tag: '🟣 十斤坐杀抓取!!',
          });
        }
      } else if (!f.actionHitDone && (f.y <= 5 || f.stateTimer < 0.14)) {
        f.actionHitDone = true;
        this.spawnRing(f.x, f.z - 12, '#F59E0B', 230);
        this.addTrauma(0.65);
        if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.2) < 235) {
          this.applyHit(f, foe, {
            damage: 94,
            knockX: (foe.x >= f.x ? 1 : -1) * 210,
            launchY: 480,
            stun: 0.72,
            heavy: true,
            isSkill: true,
            tag: '🍊 泰山压顶震飞!',
          });
        }
      }
    } else if (id === 'cow') {
      if (isSlide) {
        // 滑普攻：瞬身绕背断!
        if (!f.actionHitDone && f.animPhase > 0.25) {
          f.actionHitDone = true;
          this.spawnSlashArc(f.x + f.facing * 62, f.z - 38, f.facing, '#22D3EE');
          this.spawnRing(f.x + f.facing * 40, f.z - 22, '#6366F1', 165);
          if (Math.abs(foe.x - f.x) < 195 && dz < 102) {
            this.applyHit(f, foe, {
              damage: 96,
              knockX: f.facing * 175,
              launchY: 430,
              stun: 0.68,
              heavy: true,
              isSkill: true,
              tag: '⚡ 瞬身绕背断!',
            });
          }
        }
      } else {
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.12;
          this.spawnSlashArc(f.x + f.facing * 64, f.z - 36, f.facing, '#38BDF8');
          if (Math.abs(foe.x - f.x) < 185 && dz < 95) {
            this.applyHit(f, foe, {
              damage: 36,
              knockX: f.facing * 115,
              launchY: 195,
              stun: 0.44,
              heavy: false,
              isSkill: true,
            });
          }
        }
      }
    } else if (id === 'mainecoon') {
      if (isSlide) {
        // 滑普攻：狮王哈气震波 (超宽扇形震飞 + 清弹道!)
        if (!f.actionHitDone && f.animPhase > 0.3) {
          f.actionHitDone = true;
          this.spawnRing(f.x + f.facing * 110, f.z - 32, '#DC2626', 235);
          this.projectiles = this.projectiles.filter((p) => p.owner === f.id || Math.abs(p.x - f.x) > 260);
          if (dx > -35 && dx < 290 && dz < 118) {
            this.applyHit(f, foe, {
              damage: 88,
              knockX: f.facing * 360,
              launchY: 360,
              stun: 0.72,
              heavy: true,
              isSkill: true,
              tag: '🦁 狮王哈气震碎弹道!!',
            });
          }
        }
      } else if (!f.actionHitDone && f.animPhase > 0.36) {
        f.actionHitDone = true;
        this.spawnRing(f.x + f.facing * 115, f.z - 10, '#EF4444', 240);
        this.addTrauma(0.68);
        if (dx > -30 && dx < 280 && dz < 115) {
          this.applyHit(f, foe, {
            damage: 98,
            knockX: f.facing * 185,
            launchY: 510,
            stun: 0.76,
            heavy: true,
            isSkill: true,
            tag: '🦁 裂地重爪!',
          });
        }
      }
    } else if (id === 'ragdoll') {
      if (isSlide) {
        // 滑普攻：雷云天降锁定!
        if (!f.actionHitDone && f.animPhase > 0.22) {
          f.actionHitDone = true;
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'thunder_cloud',
            x: foe.x,
            y: 120,
            z: foe.z,
            vx: 0,
            vy: 0,
            vz: 0,
            radius: 150,
            damage: 102,
            stun: 0.78,
            knockX: f.facing * 145,
            launchY: 420,
            life: 0.9,
            delay: 0.4,
            grantsBean: true,
            castGroupId: this.nextId++,
            color: '#A855F7',
            rot: 0,
          });
          this.spawnFloat(foe.x, foe.z - 135, '⚡ 雷云天降锁定!', '#A855F7', 16, true);
        }
      } else if (!f.actionHitDone && f.animPhase > 0.26) {
        f.actionHitDone = true;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'hairball',
          x: f.x + f.facing * 52,
          y: f.y + 32,
          z: f.z,
          vx: f.facing * 680,
          vy: 0,
          vz: 0,
          radius: 48,
          damage: 104,
          stun: 0.66,
          knockX: f.facing * 195,
          launchY: 230,
          life: 1.55,
          grantsBean: true,
          castGroupId: this.nextId++,
          color: '#E0F2FE',
          rot: 0,
        });
      }
    } else if (id === 'tabby') {
      if (isSlide) {
        // 滑普攻：瞬步铁山靠【真抓取】破霸体顶飞!
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 175 && dz < 98) {
          f.actionHitDone = true;
          this.spawnRing(foe.x, foe.z - 26, '#A855F7', 180);
          this.applyHit(f, foe, {
            damage: 98,
            knockX: f.facing * 170,
            launchY: 470,
            stun: 0.76,
            heavy: true,
            isSkill: true,
            isGrab: true,
            tag: '🟣 铁山靠破霸体抓取!!',
          });
        }
      } else if (!f.actionHitDone && Math.abs(foe.x - f.x) < 175 && dz < 98) {
        f.actionHitDone = true;
        this.spawnSlashArc(foe.x, foe.z - 36, f.facing, '#10B981');
        this.applyHit(f, foe, {
          damage: 92,
          knockX: f.facing * 235,
          launchY: 455,
          stun: 0.7,
          heavy: true,
          isSkill: true,
          tag: '🔥 登龙烈焰飞踹!',
        });
      }
    } else if (id === 'sphynx') {
      if (isSlide) {
        // 滑普攻：流沙潜行破土沙柱!
        if (!f.actionHitDone && (f.animPhase > 0.38 || (Math.abs(foe.x - f.x) < 150 && dz < 95))) {
          f.actionHitDone = true;
          const gx = f.x + f.facing * 55;
          this.spawnRing(gx, f.z - 14, '#F59E0B', 200);
          this.vfxList.push({ kind: 'sand_pillar', x: gx, y: f.z + 4, facing: f.facing, color: '#F59E0B', life: 0.44, maxLife: 0.44 });
          this.addTrauma(0.58);
          if (Math.hypot(foe.x - gx, (foe.z - f.z) * 1.15) < 195) {
            this.applyHit(f, foe, {
              damage: 96,
              knockX: f.facing * 175,
              launchY: 465,
              stun: 0.72,
              heavy: true,
              isSkill: true,
              tag: '🏜 黄金沙柱冲天!!',
            });
          }
        }
      } else if (!f.actionHitDone && f.animPhase > 0.28) {
        f.actionHitDone = true;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'pharaoh_beam',
          x: f.x + f.facing * 52,
          y: 36,
          z: f.z,
          vx: f.facing * 960,
          vy: 0,
          vz: 0,
          radius: 56,
          damage: 94,
          stun: 1.08,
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
        // 滑普攻：招财连环大耳光!
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.125;
          this.spawnSlashArc(f.x + f.facing * 72, f.z - 36 + (Math.random() - 0.5) * 28, f.facing, '#FACC15');
          if (dx > -32 && dx < 195 && dz < 98) {
            const last = f.stateTimer < 0.15;
            this.applyHit(f, foe, {
              damage: last ? 46 : 27,
              knockX: f.facing * (last ? 210 : 75),
              launchY: last ? 440 : 120,
              stun: last ? 0.62 : 0.42,
              heavy: last,
              isSkill: true,
              tag: last ? '🪙 招财大耳光!' : undefined,
            });
          }
        }
      } else {
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.21;
          const isSecond = f.stateTimer < 0.24;
          this.spawnRing(f.x + f.facing * 46, f.z - 22, isSecond ? '#1E293B' : '#EA580C', 155);
          if (Math.abs(foe.x - f.x) < 185 && dz < 98) {
            this.applyHit(f, foe, {
              damage: isSecond ? 54 : 44,
              knockX: f.facing * (isSecond ? 210 : 115),
              launchY: isSecond ? 465 : 175,
              stun: isSecond ? 0.66 : 0.48,
              heavy: isSecond,
              isSkill: true,
              tag: isSecond ? '⚫ 黑魂空翻踢!' : '🟠 橘魂突袭!',
            });
          }
        }
      }
    } else if (id === 'siamese') {
      if (isSlide) {
        // 滑普攻：挖煤黑烟瞬扑!
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.12;
          this.spawnSmoke(f.x - f.facing * 24, f.z - 18, 2);
          this.spawnSlashArc(f.x + f.facing * 66, f.z - 34, f.facing, '#78716C');
          if (Math.abs(foe.x - f.x) < 185 && dz < 98) {
            const last = f.stateTimer < 0.14;
            this.applyHit(f, foe, {
              damage: last ? 48 : 26,
              knockX: f.facing * (last ? 210 : 85),
              launchY: last ? 450 : 120,
              stun: last ? 0.62 : 0.42,
              heavy: last,
              isSkill: true,
              tag: last ? '🖤 挖煤升空爪!' : undefined,
            });
          }
        }
      } else {
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0 && f.stateTimer > 0.1) {
          f.actionTickTimer = 0.145;
          const grp = Math.floor(this.time * 2) * 10 + f.id;
          sound.meow(true);
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'meow_wave',
            x: f.x + f.facing * 52,
            y: 34,
            z: f.z,
            vx: f.facing * 750,
            vy: 0,
            vz: 0,
            radius: 56,
            damage: 40,
            stun: 0.48,
            knockX: f.facing * 155,
            launchY: 160,
            life: 0.96,
            grantsBean: true,
            castGroupId: grp,
            color: '#38BDF8',
            rot: 0,
          });
        }
      }
    } else if (id === 'munchkin') {
      if (isSlide) {
        // 滑普攻：雪球保龄霸体碾!
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.135;
          this.spawnDust(f.x - f.facing * 20, f.z, 2);
          if (Math.abs(foe.x - f.x) < 180 && dz < 100) {
            const last = f.stateTimer < 0.15;
            this.applyHit(f, foe, {
              damage: last ? 48 : 34,
              knockX: f.facing * (last ? 280 : 100),
              launchY: last ? 440 : 150,
              stun: last ? 0.64 : 0.44,
              heavy: last,
              isSkill: true,
              tag: last ? '🎳 雪球全倒!!' : undefined,
            });
          }
        }
      } else if (!f.actionHitDone && Math.abs(foe.x - f.x) < 185 && dz < 98) {
        f.actionHitDone = true;
        this.spawnRing(foe.x, foe.z - 10, '#F59E0B', 185);
        this.applyHit(f, foe, {
          damage: 94,
          knockX: f.facing * 190,
          launchY: 465,
          stun: 0.72,
          heavy: true,
          isSkill: true,
          tag: '🐥 底盘火箭铲飞!!',
        });
      }
    } else if (id === 'blackcat') {
      if (isSlide) {
        // 滑普攻：暗影背刺【真抓取】!
        if (!f.actionHitDone && f.animPhase > 0.24) {
          f.actionHitDone = true;
          this.spawnSlashArc(foe.x, foe.z - 38, f.facing, '#A855F7');
          this.spawnRing(foe.x, foe.z - 22, '#10B981', 170);
          if (Math.abs(foe.x - f.x) < 195 && dz < 100) {
            this.applyHit(f, foe, {
              damage: 94,
              knockX: f.facing * 175,
              launchY: 430,
              stun: 0.74,
              heavy: true,
              isSkill: true,
              isGrab: true,
              tag: '🟣 暗影背刺破霸体抓取!!',
            });
          }
        }
      } else if (!f.actionHitDone && Math.abs(foe.x - f.x) < 185 && dz < 96) {
        f.actionHitDone = true;
        this.spawnSlashArc(foe.x, foe.z - 36, f.facing, '#10B981');
        this.spawnRing(foe.x, foe.z - 22, '#7C3AED', 165);
        this.applyHit(f, foe, {
          damage: 88,
          knockX: f.facing * 185,
          launchY: 440,
          stun: 0.66,
          heavy: true,
          isSkill: true,
          tag: '🌑 夜煞影袭斩!!',
        });
      }
    } else if (id === 'british') {
      if (isSlide) {
        // 滑普攻：圆肚泰山猛推!
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 180 && dz < 102) {
          f.actionHitDone = true;
          this.spawnRing(foe.x, foe.z - 20, '#38BDF8', 195);
          this.applyHit(f, foe, {
            damage: 96,
            knockX: f.facing * 320,
            launchY: 420,
            stun: 0.72,
            heavy: true,
            isSkill: true,
            tag: '🎩 圆肚泰山猛推!!',
          });
        }
      } else if (!f.actionHitDone && f.stateTimer < 0.14) {
        // End of parry stance: gentle plush shockwave if nobody hit you!
        f.actionHitDone = true;
        this.spawnRing(f.x, f.z - 22, '#94A3B8', 180);
        if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.2) < 185) {
          this.applyHit(f, foe, {
            damage: 72,
            knockX: (foe.x >= f.x ? 1 : -1) * 230,
            launchY: 320,
            stun: 0.62,
            heavy: true,
            isSkill: true,
            tag: '🎩 绅士气场震退!',
          });
        }
      }
    } else if (id === 'bengal') {
      if (isSlide) {
        // 滑普攻：丛林回旋掠爪 (dash-through pullback)!
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 190 && dz < 100) {
          f.actionHitDone = true;
          this.spawnSlashArc(foe.x, foe.z - 36, -f.facing as 1 | -1, '#16A34A');
          this.applyHit(f, foe, {
            damage: 90,
            knockX: -f.facing * 160,
            launchY: 445,
            stun: 0.68,
            heavy: true,
            isSkill: true,
            tag: '🐆 丛林回旋掠爪!',
          });
        }
      } else if (!f.actionHitDone && Math.abs(foe.x - f.x) < 205 && dz < 102) {
        f.actionHitDone = true;
        this.spawnSlashArc(foe.x, foe.z - 38, f.facing, '#D97706');
        this.spawnRing(foe.x, foe.z - 20, '#16A34A', 175);
        this.applyHit(f, foe, {
          damage: 92,
          knockX: f.facing * 185,
          launchY: 440,
          stun: 0.68,
          heavy: true,
          isSkill: true,
          tag: '🐆 猎豹长矛扑袭!!',
        });
      }
    }
  }

  private runSkill2Logic(f: Fighter, foe: Fighter, dx: number, dz: number, dt: number, isSlide: boolean): void {
    const id = f.breed.id;
    if (id === 'orange') {
      if (isSlide) {
        // 滑普攻：霸体橘球滚碾!
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.145;
          if (Math.abs(foe.x - f.x) < 168 && dz < 98) {
            this.applyHit(f, foe, {
              damage: 34,
              knockX: f.facing * 240,
              launchY: 240,
              stun: 0.48,
              heavy: true,
              isSkill: true,
            });
          }
        }
      } else if (!f.actionHitDone && f.animPhase > 0.3) {
        // 饭盆震撼波 (320px 超宽拉近震晕!)
        f.actionHitDone = true;
        f.stamina = Math.min(f.maxStamina, f.stamina + 20);
        sound.gong();
        this.spawnRing(f.x + f.facing * 125, f.z - 20, '#F59E0B', 260);
        this.vfxList.push({ kind: 'cat_bowl', x: f.x + f.facing * 105, y: f.z - 12, facing: f.facing, color: '#CBD5E1', life: 0.48, maxLife: 0.48 });
        this.addTrauma(0.58);
        if (dx > -45 && dx < 325 && dz < 118) {
          this.applyHit(f, foe, {
            damage: 88,
            knockX: -f.facing * 210,
            launchY: 270,
            stun: 0.9,
            heavy: true,
            isSkill: true,
            tag: '哐当! 饭盆拉近震晕!',
          });
        }
      }
    } else if (id === 'cow') {
      if (isSlide) {
        // 滑普攻：陀螺暴走【真抓取】!
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 175 && dz < 98) {
          f.actionHitDone = true;
          this.spawnRing(foe.x, foe.z - 24, '#A855F7', 185);
          this.applyHit(f, foe, {
            damage: 98,
            knockX: f.facing * 220,
            launchY: 455,
            stun: 0.76,
            heavy: true,
            isSkill: true,
            isGrab: true,
            tag: '🟣 陀螺暴走破霸体抓取!!',
          });
        }
      } else {
        // 4 道宽幅大爪气远距摸奖!
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0 && f.stateTimer > 0.08) {
          f.actionTickTimer = 0.12;
          const grp = Math.floor(this.time * 2) * 10 + f.id;
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'wind_claw',
            x: f.x + f.facing * 45,
            y: 30,
            z: f.z + (Math.random() - 0.5) * 48,
            vx: f.facing * 710,
            vy: 0,
            vz: 0,
            radius: 40,
            damage: 34,
            stun: 0.44,
            knockX: f.facing * 125,
            launchY: 130,
            life: 0.98,
            grantsBean: true,
            castGroupId: grp,
            color: '#38BDF8',
            rot: 0,
          });
        }
      }
    } else if (id === 'mainecoon') {
      if (isSlide) {
        // 滑普攻：巨尾横扫砸地 (360° 超大Y轴)!
        if (!f.actionHitDone && f.animPhase > 0.3) {
          f.actionHitDone = true;
          this.spawnRing(f.x, f.z - 18, '#DC2626', 240);
          if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.1) < 235) {
            this.applyHit(f, foe, {
              damage: 96,
              knockX: (foe.x >= f.x ? 1 : -1) * 290,
              launchY: 440,
              stun: 0.72,
              heavy: true,
              isSkill: true,
              tag: '🦁 巨尾 360° 横扫!!',
            });
          }
        }
      } else if (!f.actionHitDone && Math.abs(foe.x - f.x) < 172 && dz < 100) {
        // 百兽猫王抱摔【破霸体真抓取】!
        f.actionHitDone = true;
        this.spawnRing(foe.x, foe.z - 10, '#A855F7', 215);
        this.addTrauma(0.75);
        this.applyHit(f, foe, {
          damage: 108,
          knockX: f.facing * 200,
          launchY: 520,
          stun: 0.82,
          heavy: true,
          isSkill: true,
          isGrab: true,
          tag: '🟣 霸王猫王抱摔【破霸体抓取】!!',
        });
      }
    } else if (id === 'ragdoll') {
      if (isSlide || (!f.actionHitDone && f.stateTimer < 0.14)) {
        // Instant burst on Slide-PA, OR automatic pink static ring at end of parry stance!
        if (!f.actionHitDone && (isSlide ? f.animPhase > 0.22 : true)) {
          f.actionHitDone = true;
          this.spawnRing(f.x, f.z - 25, '#EC4899', 245);
          if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.15) < 245) {
            this.applyHit(f, foe, {
              damage: isSlide ? 104 : 84,
              knockX: (foe.x >= f.x ? 1 : -1) * 340,
              launchY: 360,
              stun: 0.72,
              heavy: true,
              isSkill: true,
              tag: '🎀 仙女粉色静电环!!',
            });
          }
        }
      }
    } else if (id === 'tabby') {
      if (isSlide) {
        // 滑普攻：直接突进五连百烈快爪!
        f.actionTickTimer -= dt;
        if (f.actionTickTimer <= 0) {
          f.actionTickTimer = 0.085;
          this.spawnSlashArc(f.x + f.facing * 72, f.z - 34 + (Math.random() - 0.5) * 34, f.facing, '#10B981');
          if (dx > -30 && dx < 192 && dz < 95) {
            const last = f.stateTimer < 0.12;
            this.applyHit(f, foe, {
              damage: last ? 38 : 21,
              knockX: f.facing * (last ? 225 : 68),
              launchY: last ? 445 : 110,
              stun: 0.46,
              heavy: last,
              isSkill: true,
              tag: last ? '🔥 百烈挑飞!' : undefined,
            });
          }
        }
      } else if (!f.actionHitDone && f.stateTimer < 0.14) {
        // End of Wing Chun parry stance: quick counter lunge if nobody hit you!
        f.actionHitDone = true;
        f.vx = f.facing * 420;
        this.spawnSlashArc(f.x + f.facing * 72, f.z - 34, f.facing, '#10B981');
        if (dx > -30 && dx < 225 && dz < 100) {
          this.applyHit(f, foe, {
            damage: 80,
            knockX: f.facing * 230,
            launchY: 420,
            stun: 0.66,
            heavy: true,
            isSkill: true,
            tag: '🐾 咏春化劲回马掌!',
          });
        }
      }
    } else if (id === 'sphynx') {
      if (isSlide) {
        // 滑普攻：近身沙漠金柱护体!
        if (!f.actionHitDone && f.animPhase > 0.25) {
          f.actionHitDone = true;
          this.spawnRing(f.x, f.z - 14, '#F59E0B', 225);
          this.vfxList.push({ kind: 'sand_pillar', x: f.x, y: f.z + 4, facing: f.facing, color: '#F59E0B', life: 0.45, maxLife: 0.45 });
          if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.15) < 225) {
            this.applyHit(f, foe, {
              damage: 94,
              knockX: (foe.x >= f.x ? 1 : -1) * 280,
              launchY: 465,
              stun: 0.72,
              heavy: true,
              isSkill: true,
              tag: '🏜 黄金沙暴护体!!',
            });
          }
        }
      } else if (!f.actionHitDone && f.animPhase > 0.26) {
        // 圣甲虫法老石棺【远程破霸体真抓取】!
        f.actionHitDone = true;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'pharaoh_coffin',
          x: foe.x,
          y: 150,
          z: foe.z,
          vx: 0,
          vy: 0,
          vz: 0,
          radius: 155,
          damage: 96,
          stun: 0.92,
          knockX: f.facing * 150,
          launchY: 420,
          life: 0.95,
          delay: 0.42,
          isGrab: true,
          grantsBean: true,
          castGroupId: this.nextId++,
          color: '#EAB308',
          rot: 0,
        });
        this.spawnFloat(foe.x, foe.z - 138, '⚱ 法老石棺【破霸体封印】锁定!', '#EAB308', 17, true);
      }
    } else if (id === 'calico') {
      if (isSlide) {
        // End of Calico gold-shield parry stance -> coin burst!
        if (!f.actionHitDone && f.stateTimer < 0.14) {
          f.actionHitDone = true;
          this.spawnRing(f.x, f.z - 22, '#FACC15', 210);
          if (Math.hypot(foe.x - f.x, (foe.z - f.z) * 1.15) < 210) {
            this.applyHit(f, foe, {
              damage: 80,
              knockX: (foe.x >= f.x ? 1 : -1) * 260,
              launchY: 380,
              stun: 0.65,
              heavy: true,
              isSkill: true,
              tag: '🪙 招财金盾反震!',
            });
          }
        }
      } else if (!f.actionHitDone && f.animPhase > 0.25) {
        // 5 枚大Y轴扇形招财金币摸奖!
        f.actionHitDone = true;
        const grp = this.nextId++;
        [-155, -78, 0, 78, 155].forEach((vz) => {
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'lucky_coin',
            x: f.x + f.facing * 48,
            y: 34,
            z: f.z,
            vx: f.facing * 650,
            vy: 0,
            vz,
            radius: 36,
            damage: 38,
            stun: 0.5,
            knockX: f.facing * 145,
            launchY: 185,
            life: 1.38,
            grantsBean: true,
            castGroupId: grp,
            color: '#FACC15',
            rot: 0,
          });
        });
        sound.uiClick(880);
      }
    } else if (id === 'siamese') {
      if (isSlide) {
        // 滑普攻：焦炭扑脸【破霸体抓取】!
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 175 && dz < 98) {
          f.actionHitDone = true;
          foe.slowTimer = Math.max(foe.slowTimer, 2.4);
          this.spawnSmoke(foe.x, foe.z - 28, 7);
          this.spawnRing(foe.x, foe.z - 22, '#A855F7', 180);
          this.applyHit(f, foe, {
            damage: 98,
            knockX: f.facing * 175,
            launchY: 455,
            stun: 0.78,
            heavy: true,
            isSkill: true,
            isGrab: true,
            tag: '🟣 焦炭扑脸糊煤【抓取】!!',
          });
        }
      } else if (!f.actionHitDone && f.animPhase > 0.26) {
        f.actionHitDone = true;
        const grp = this.nextId++;
        [
          { spd: 270, vy: 275 },
          { spd: 485, vy: 295 },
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
            radius: 44,
            damage: 60,
            stun: 0.66,
            knockX: f.facing * 170,
            launchY: 375,
            life: 1.48,
            grantsBean: true,
            castGroupId: grp,
            color: '#292524',
            rot: 0,
          });
        });
        sound.swipe(0.8);
      }
    } else if (id === 'munchkin') {
      if (isSlide) {
        // 滑普攻：鸭头空袭【破霸体抓取】!
        if (!f.actionHitDone && Math.abs(foe.x - f.x) < 175 && dz < 98) {
          f.actionHitDone = true;
          sound.duckQuack();
          this.spawnRing(foe.x, foe.z - 22, '#A855F7', 180);
          this.applyHit(f, foe, {
            damage: 98,
            knockX: f.facing * 175,
            launchY: 465,
            stun: 0.78,
            heavy: true,
            isSkill: true,
            isGrab: true,
            tag: '🟣 鸭头空袭【破霸体抱摔】!!',
          });
        }
      } else if (!f.actionHitDone && f.animPhase > 0.24) {
        f.actionHitDone = true;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'duck_bomb',
          x: f.x + f.facing * 42,
          y: 48,
          z: f.z,
          vx: f.facing * 320,
          vy: 245,
          vz: 0,
          radius: 42,
          damage: 70,
          stun: 0.64,
          knockX: f.facing * 175,
          launchY: 350,
          life: 1.95,
          bouncesLeft: 3,
          grantsBean: true,
          castGroupId: this.nextId++,
          color: '#FACC15',
          rot: 0,
        });
      }
    } else if (id === 'blackcat') {
      if (isSlide) {
        // 滑普攻：三连翡翠暗影手里剑大 Y 轴摸奖!
        if (!f.actionHitDone && f.animPhase > 0.22) {
          f.actionHitDone = true;
          const grp = this.nextId++;
          [-110, 0, 110].forEach((vz) => {
            this.projectiles.push({
              id: this.nextId++,
              owner: f.id,
              kind: 'shadow_star',
              x: f.x + f.facing * 48,
              y: 34,
              z: f.z,
              vx: f.facing * 760,
              vy: 0,
              vz,
              radius: 36,
              damage: 38,
              stun: 0.48,
              knockX: f.facing * 145,
              launchY: 165,
              life: 1.15,
              grantsBean: true,
              castGroupId: grp,
              color: '#10B981',
              rot: 0,
            });
          });
        }
      } else if (!f.actionHitDone && f.animPhase > 0.26) {
        // 黑灯厄运爪阵!
        f.actionHitDone = true;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'shadow_trap',
          x: foe.x,
          y: 120,
          z: foe.z,
          vx: 0,
          vy: 0,
          vz: 0,
          radius: 148,
          damage: 90,
          stun: 0.72,
          knockX: f.facing * 165,
          launchY: 410,
          life: 0.92,
          delay: 0.4,
          isGrab: true,
          grantsBean: true,
          castGroupId: this.nextId++,
          color: '#7C3AED',
          rot: 0,
        });
        this.spawnFloat(foe.x, foe.z - 135, '🌑 黑灯厄运爪阵【破霸体】锁定!', '#A855F7', 16, true);
      }
    } else if (id === 'british') {
      if (isSlide) {
        // 滑普攻：绅士银月气波 (290px 超宽摸奖)!
        if (!f.actionHitDone && f.animPhase > 0.26) {
          f.actionHitDone = true;
          this.projectiles.push({
            id: this.nextId++,
            owner: f.id,
            kind: 'silver_wave',
            x: f.x + f.facing * 52,
            y: 34,
            z: f.z,
            vx: f.facing * 720,
            vy: 0,
            vz: 0,
            radius: 58,
            damage: 90,
            stun: 0.66,
            knockX: f.facing * 205,
            launchY: 260,
            life: 1.15,
            grantsBean: true,
            castGroupId: this.nextId++,
            color: '#38BDF8',
            rot: 0,
          });
        }
      } else if (!f.actionHitDone && Math.abs(foe.x - f.x) < 178 && dz < 102) {
        // 皇家肥宅压制【破霸体真抓取】!
        f.actionHitDone = true;
        this.spawnRing(foe.x, foe.z - 14, '#A855F7', 205);
        this.addTrauma(0.7);
        this.applyHit(f, foe, {
          damage: 104,
          knockX: f.facing * 175,
          launchY: 485,
          stun: 0.82,
          heavy: true,
          isSkill: true,
          isGrab: true,
          tag: '🟣 皇家肥宅抱压【破霸体抓取】!!',
        });
      }
    } else if (id === 'bengal') {
      if (isSlide) {
        // 滑普攻：双叉豹纹裂空波!
        if (!f.actionHitDone && f.animPhase > 0.24) {
          f.actionHitDone = true;
          const grp = this.nextId++;
          [-95, 95].forEach((vz) => {
            this.projectiles.push({
              id: this.nextId++,
              owner: f.id,
              kind: 'leopard_slash',
              x: f.x + f.facing * 48,
              y: 34,
              z: f.z,
              vx: f.facing * 760,
              vy: 0,
              vz,
              radius: 44,
              damage: 54,
              stun: 0.56,
              knockX: f.facing * 165,
              launchY: 220,
              life: 1.15,
              grantsBean: true,
              castGroupId: grp,
              color: '#16A34A',
              rot: 0,
            });
          });
        }
      } else if (!f.actionHitDone && Math.abs(foe.x - f.x) < 185 && dz < 100) {
        // 丛林锁喉扑咬【破霸体真抓取】!
        f.actionHitDone = true;
        this.spawnRing(foe.x, foe.z - 22, '#A855F7', 200);
        this.spawnSlashArc(foe.x, foe.z - 38, f.facing, '#16A34A');
        this.addTrauma(0.68);
        this.applyHit(f, foe, {
          damage: 106,
          knockX: f.facing * 190,
          launchY: 485,
          stun: 0.82,
          heavy: true,
          isSkill: true,
          isGrab: true,
          tag: '🟣 丛林锁喉扑咬【破霸体抓取】!!',
        });
      }
    }
  }

  private runComboSkillLogic(f: Fighter, foe: Fighter, _dx: number, dz: number, dt: number): void {
    // 🔥 技能1 + 技能2 联动组合技 (All 12 Cats! High impact, wide range, armor-break & +1.5 bean!)
    const id = f.breed.id;
    f.actionTickTimer -= dt;
    if (f.actionTickTimer <= 0) {
      f.actionTickTimer = 0.16;
      const isFinal = f.stateTimer < 0.18;
      this.spawnRing(f.x + f.facing * 65, f.z - 22, isFinal ? '#FACC15' : f.breed.skill1.accent, isFinal ? 255 : 175);
      if (isFinal) {
        // Extra fusion projectiles for ranged/hybrid cats!
        if (id === 'calico') {
          const grp = this.nextId++;
          [-160, -80, 0, 80, 160].forEach((vz) => {
            this.projectiles.push({
              id: this.nextId++,
              owner: f.id,
              kind: 'lucky_coin',
              x: f.x + f.facing * 45,
              y: 34,
              z: f.z,
              vx: f.facing * 690,
              vy: 0,
              vz,
              radius: 38,
              damage: 34,
              stun: 0.5,
              knockX: f.facing * 170,
              launchY: 220,
              life: 1.25,
              castGroupId: grp,
              color: '#FACC15',
              rot: 0,
            });
          });
        } else if (id === 'sphynx') {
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
            radius: 64,
            damage: 88,
            stun: 1.0,
            knockX: f.facing * 120,
            launchY: 240,
            life: 0.95,
            isGrab: true,
            color: '#FACC15',
            rot: 0,
          });
        } else if (id === 'british') {
          const heal = 140;
          f.hp = Math.min(f.maxHp, f.hp + heal);
          this.spawnFloat(f.x, f.z - 120, `🎩 皇家组合技回血 +${heal}HP!`, '#4ADE80', 17, true);
        }
      }
      if (Math.abs(foe.x - f.x) < 285 && dz < 125) {
        if (!f.skillChakraGranted) {
          f.skillChakraGranted = true;
          f.chakra = Math.min(MAX_CHAKRA, f.chakra + 1.5);
          this.statsOf(f.id).beansFarmed += 1;
          this.spawnFloat(f.x, f.z - 138, '🔥 组合技命中 +1.5豆!!', '#FEF08A', 18, true);
        }
        this.applyHit(f, foe, {
          damage: isFinal ? 84 : 42,
          knockX: f.facing * (isFinal ? 255 : 95),
          launchY: isFinal ? 510 : 210,
          stun: isFinal ? 0.84 : 0.48,
          heavy: isFinal,
          isGrab: isFinal,
          tag: isFinal ? `🔥 ${f.breed.comboSkillName}!!` : undefined,
        });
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

      this.spawnRing(foe.x, foe.z - 25, f.breed.ultimate.accent, isFinal ? 275 : 150);
      if (dist < 510) {
        this.applyHit(f, foe, {
          damage: isFinal ? 124 : 49,
          knockX: f.facing * (isFinal ? 460 : 38),
          launchY: isFinal ? 520 : 195,
          stun: isFinal ? 0.9 : 0.4,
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
      [-130, 0, 130].forEach((ox, idx) => {
        const cx = Math.max(this.arenaXMin + 30, Math.min(this.arenaXMax - 30, foe.x + ox));
        const cz = Math.max(this.arenaZMin + 15, Math.min(this.arenaZMax - 15, foe.z + (idx === 1 ? -32 : 34)));
        this.summons.push({
          id: this.nextId++,
          owner: f.id,
          kind: 'cucumber_rain',
          x: cx,
          y: 350 + idx * 55,
          z: cz,
          vx: 0,
          facing: f.facing,
          life: 1.6,
          maxLife: 1.6,
          state: 'active',
          timer: 0,
          biteTick: 0,
          hitTargets: new Set(),
        });
      });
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
        life: 3.6,
        maxLife: 3.6,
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
        : kind === 'box_drop'
          ? foe.x
          : kind === 'laser_dot'
            ? foe.x + (foe.x > STAGE_W / 2 ? -120 : 120)
            : f.x - f.facing * 40;

    this.summons.push({
      id: this.nextId++,
      owner: f.id,
      kind,
      x: startX,
      y: kind === 'box_drop' ? 360 : 0,
      z: kind === 'dayun_truck' || kind === 'box_drop' || kind === 'laser_dot' ? foe.z : f.z,
      vx: f.facing * (kind === 'dayun_truck' ? 1560 : kind === 'dog_bite' ? 680 : kind === 'roomba' ? 540 : 0),
      facing: f.facing,
      life: kind === 'dayun_truck' ? 2.1 : kind === 'dog_bite' ? 4.8 : kind === 'roomba' ? 3.2 : kind === 'laser_dot' ? 3.4 : 1.5,
      maxLife: kind === 'dayun_truck' ? 2.1 : 4.8,
      state: kind === 'dayun_truck' ? 'seal' : 'active',
      timer: 0,
      biteTick: 0,
      hitTargets: new Set(),
    });
    // Roomba also boosts owner rushdown speed for 3s to capitalize on wall-push tempo!
    if (kind === 'roomba') {
      f.liquidTimer = Math.max(f.liquidTimer, 2.6);
      this.spawnFloat(f.x, f.z - 125, '⚡ 扫地机开路! 跟进加速!', '#0284C7', 15, true);
    }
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
      isGrab?: boolean;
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
      defender.parryStanceTimer = 0;
      defender.invulnTimer = Math.max(defender.invulnTimer, 0.52);
      defender.chakra = Math.min(MAX_CHAKRA, defender.chakra + 1.0);
      this.statsOf(defender.id).beansFarmed += 1;
      sound.parryClang();
      this.hitStopTimer = 0.11;
      this.addTrauma(0.58);
      this.spawnRing(defender.x, defender.z - 28, '#10B981', 210);
      if (defender.breed.id === 'british') {
        const heal = 140;
        defender.hp = Math.min(defender.maxHp, defender.hp + heal);
        this.spawnFloat(defender.x, defender.z - 140, `🎩 优雅抿茶回血 +${heal}HP!`, '#4ADE80', 17, true);
      }
      this.spawnFloat(defender.x, defender.z - 118, '🛡 完美格挡防反!! +1豆!!', '#10B981', 22, true);
      // Instant counter-slash punishing the attacker!
      if (attacker.invulnTimer <= 0 && Math.abs(attacker.x - defender.x) < 340) {
        const dir = attacker.x >= defender.x ? 1 : -1;
        attacker.hp = Math.max(this.config.mode === 'practice' ? 1 : 0, attacker.hp - 102);
        this.statsOf(defender.id).damageDealt += 102;
        attacker.hitFlash = 1;
        attacker.state = 'stun';
        attacker.stateTimer = 0.92;
        attacker.vx = dir * 240;
        attacker.vy = 320;
        this.spawnSlashArc(attacker.x, attacker.z - 38, dir as 1 | -1, '#10B981');
        this.spawnFloat(attacker.x, attacker.z - 88, '防反重创 -102!', '#EF4444', 22);
      }
      return;
    }

    if (defender.invulnTimer > 0 || defender.inBoxTimer > 0) return;

    // TRUE GRAB SHATTERS SUPER ARMOR & PARRY STANCE!
    if (opts.isGrab) {
      sound.grabSnap();
      defender.grabbedTimer = 0.48;
      if (defender.superArmorTimer > 0 || defender.parryStanceTimer > 0) {
        defender.superArmorTimer = 0;
        defender.parryStanceTimer = 0;
        this.spawnRing(defender.x, defender.z - 28, '#A855F7', 195);
        this.spawnFloat(defender.x, defender.z - 135, '💥 破霸体真抓取!!', '#C084FC', 20, true);
      }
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
    // Maine Coon heavy hits ignore box shield!
    const shieldApplies = defender.shieldTimer > 0 && !(attacker.breed.id === 'mainecoon' && opts.heavy);
    if (shieldApplies) defMult *= 0.7;
    if (defender.vulnTimer > 0) defMult *= 1.25;

    let dmg = Math.round(opts.damage * atkMult * defMult);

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
    defender.comboTakenReset = 2.0;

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
        defender.vy = 380;
        defender.vx = attacker.facing * 420;
        this.spawnFloat(defender.x, defender.z - 102, '奥义倒地保护!', '#FACC15', 16);
      } else if ((defender.comboTakenHits >= 11 || defender.comboTakenDamage >= defender.maxHp * 0.34) && !opts.isUlt) {
        // Stable Naruto Yellow-Bar Knockdown Protection: allows steady 9-11 hit PA juggles before protection triggers!
        defender.state = 'knockdown';
        defender.stateTimer = 0.85;
        defender.invulnTimer = 1.3;
        defender.comboTakenHits = 0;
        defender.comboTakenDamage = 0;
        defender.vy = 330;
        defender.vx = attacker.facing * 320;
        this.spawnFloat(defender.x, defender.z - 102, '黄条倒地保护!', '#FACC15', 16);
      } else {
        defender.state = 'hurt';
        defender.stateTimer = opts.stun * orangeStunCut;
      }
    }

    // Tiered Hit-Feel Juice: sub-bass hit audio, crisp hit-stop, camera punch zoom, trauma shake, starburst flash & directional sparks!
    const isLargeHit = isCrit || Boolean(opts.isUlt);
    const isMedHit = opts.heavy || Boolean(opts.isSkill);
    sound.hit(isMedHit, isLargeHit);
    // Avoid extending hit-stop recursively if already frozen
    if (this.hitStopTimer <= 0.01) {
      this.hitStopTimer = isLargeHit ? 0.11 : isMedHit ? 0.082 : 0.044;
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
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      if (p.kind === 'cup') {
        p.vy -= 900 * dt;
        p.y = Math.max(0, p.y + p.vy * dt);
        if (p.y === 0) p.vy = Math.abs(p.vy) * 0.45;
      } else if (p.kind === 'duck_bomb') {
        p.vy -= 1050 * dt;
        p.y += p.vy * dt;
        if (p.y <= 0) {
          p.y = 0;
          const foe = p.owner === 1 ? this.p2 : this.p1;
          const attacker = p.owner === 1 ? this.p1 : this.p2;
          sound.duckQuack();
          this.spawnRing(p.x, p.z, '#FACC15', 148);
          if (Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.25) < 148) {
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
                isRangedSkill: true,
                castGroupId: p.castGroupId,
                tag: '🐥 嘎嘎! 暴走鸭弹爆!',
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
          // Coal bomb explodes on ground contact into a wide 152px soot blast!
          const foe = p.owner === 1 ? this.p2 : this.p1;
          const attacker = p.owner === 1 ? this.p1 : this.p2;
          this.spawnRing(p.x, p.z, '#292524', 152);
          this.spawnSmoke(p.x, p.z - 16, 6);
          sound.hit(true);
          if (Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.2) < 152 && foe.invulnTimer <= 0) {
            foe.slowTimer = Math.max(foe.slowTimer, 2.0);
            this.applyHit(attacker, foe, {
              damage: p.damage,
              knockX: p.knockX,
              launchY: p.launchY,
              stun: p.stun,
              heavy: true,
              isSkill: true,
              isRangedSkill: true,
              castGroupId: p.castGroupId,
              tag: '🖤 煤球炸裂! 糊煤减速!',
            });
          }
          this.projectiles.splice(i, 1);
          continue;
        }
      }
      p.rot += dt * 14;

      const foe = p.owner === 1 ? this.p2 : this.p1;
      const attacker = p.owner === 1 ? this.p1 : this.p2;

      if (p.kind === 'thunder_cloud' || p.kind === 'pharaoh_coffin' || p.kind === 'shadow_trap') {
        p.delay = Math.max(0, (p.delay ?? 0) - dt);
        if (p.delay === 0) {
          const isCoffin = p.kind === 'pharaoh_coffin';
          const isShadow = p.kind === 'shadow_trap';
          this.spawnRing(p.x, p.z, isCoffin ? '#EAB308' : isShadow ? '#7C3AED' : '#A855F7', 175);
          if (isCoffin) {
            sound.gong();
            this.addTrauma(0.62);
          } else {
            sound.glitch();
          }
          if (Math.hypot(foe.x - p.x, (foe.z - p.z) * 1.2) < p.radius + 38) {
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
                isRangedSkill: true,
                isGrab: p.isGrab,
                castGroupId: p.castGroupId,
                tag: isCoffin ? '⚱ 法老石棺【破霸体封印】砸落!!' : isShadow ? '🌑 厄运黑爪【破霸体】破土!!' : '雷云落雷!!',
              });
              if ((isCoffin || isShadow) && foe.state !== 'knockdown') {
                foe.state = 'stun';
                foe.stateTimer = isCoffin ? 0.75 : 0.5;
              }
            }
          }
          this.projectiles.splice(i, 1);
        }
        continue;
      }

      // Liquid cat & ultra-low Munchkin chassis duck under linear projectiles!
      const isLowChassis = foe.liquidTimer > 0 || (foe.breed.id === 'munchkin' && p.y > 28 && p.kind !== 'coal_bomb' && p.kind !== 'duck_bomb');
      const hitZ = isLowChassis ? 26 : 60;
      const hitR = isLowChassis ? p.radius + 14 : p.radius + 38;
      if (
        Math.abs(p.x - foe.x) < hitR &&
        Math.abs(p.z - foe.z) < hitZ &&
        Math.abs(p.y - (foe.y + 26)) < 58
      ) {
        if (foe.dashPerfectWindow > 0) {
          this.triggerPerfectDodge(foe);
          this.projectiles.splice(i, 1);
          continue;
        }
        if (foe.invulnTimer > 0) continue;
        if (p.kind === 'hairball' || p.kind === 'lucky_coin' || p.kind === 'coal_bomb') foe.slowTimer = 1.8;
        this.applyHit(attacker, foe, {
          damage: p.damage,
          knockX: p.knockX,
          launchY: p.launchY,
          stun: p.stun,
          heavy: p.kind !== 'wind_claw' && p.kind !== 'mini_hairball' && p.kind !== 'mini_coin' && p.kind !== 'shadow_star',
          isSkill: Boolean(p.grantsBean),
          isRangedSkill: Boolean(p.grantsBean),
          isGrab: p.isGrab,
          castGroupId: p.castGroupId,
          tag:
            p.kind === 'pharaoh_beam'
              ? '👑 荷鲁斯石化定身!'
              : p.kind === 'meow_wave'
                ? '📢 喵——!! 吵晕啦!'
                : p.kind === 'coal_bomb'
                  ? '🖤 煤球直击!'
                  : p.kind === 'duck_bomb'
                    ? '🐥 暴走鸭直击!'
                    : p.kind === 'shadow_star'
                      ? '🌑 暗影猫镖!'
                      : p.kind === 'silver_wave'
                        ? '🎩 绅士银月波!'
                        : p.kind === 'leopard_slash'
                          ? '🐆 豹纹裂空波!'
                          : p.kind === 'hairball'
                        ? '毛球减速!'
                        : p.kind === 'mini_hairball'
                          ? '🎀 甩尾小毛球!'
                          : p.kind === 'lucky_coin'
                            ? '🪙 招财金币减速!'
                            : p.kind === 'mini_coin'
                              ? '🪙 招财小铜钱!'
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

      if (p.life <= 0 || p.x < -60 || p.x > STAGE_W + 60) {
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
                damage: 230,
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
            const dmg = 48;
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
        s.z += (foe.z - s.z) * Math.min(1, dt * 4.2);
        s.biteTick -= dt;
        if (
          s.biteTick <= 0 &&
          Math.abs(foe.x - s.x) < 82 &&
          Math.abs(foe.z - s.z) < 58 &&
          foe.y < 85 &&
          foe.invulnTimer <= 0
        ) {
          s.biteTick = 0.24;
          this.statsOf(owner.id).summonHits += 1;
          this.applyHit(owner, foe, {
            damage: 58,
            knockX: s.facing * 390,
            launchY: 320,
            stun: 0.75,
            heavy: true,
            tag: '🤖 扫地机壁咚强推!',
          });
        }
      } else if (s.kind === 'box_drop') {
        if (s.y > 0) {
          s.y = Math.max(0, s.y - 960 * dt);
          if (s.y === 0) {
            this.spawnRing(s.x, s.z, '#A16207', 175);
            this.addTrauma(0.6);
            sound.hit(true);
            if (Math.hypot(foe.x - s.x, (foe.z - s.z) * 1.25) < 175) {
              this.statsOf(owner.id).summonHits += 1;
              foe.boxTrappedTimer = 2.4; // Cardboard parcel jammed onto opponent's head!
              this.applyHit(owner, foe, {
                damage: 135,
                knockX: 0,
                launchY: 200,
                stun: 1.65,
                heavy: true,
                tag: '📦 快递套头盲盒! 晕 1.65s!',
              });
              if (foe.state !== 'knockdown') {
                foe.state = 'stun';
                foe.stateTimer = 1.65;
              }
            }
            // Spawn interactive cardboard box!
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
          s.y = Math.max(0, s.y - 1020 * dt);
          if (s.y === 0) {
            sound.cucumberBoing();
            this.spawnRing(s.x, s.z, '#16A34A', 135);
            this.addTrauma(0.45);
            if (!s.hitTargets.has(foe.id) && Math.hypot(foe.x - s.x, (foe.z - s.z) * 1.25) < 120) {
              s.hitTargets.add(foe.id);
              if (foe.dashPerfectWindow > 0) {
                this.triggerPerfectDodge(foe, '⚡ 极限瞬步躲大黄瓜!! +0.5豆!');
              } else if (foe.invulnTimer <= 0) {
                this.statsOf(owner.id).summonHits += 1;
                foe.vulnTimer = Math.max(foe.vulnTimer, 3.0);
                this.applyHit(owner, foe, {
                  damage: 145,
                  knockX: (foe.x >= s.x ? 1 : -1) * 280,
                  launchY: 660,
                  stun: 0.9,
                  heavy: true,
                  tag: '🥒 卧槽巨型黄瓜!! 吓飞破防 3s!',
                });
              }
            }
            // Leave an active ground cucumber hazard for 4s!
            this.hazards.push({
              id: this.nextId++,
              kind: 'cucumber',
              x: s.x,
              y: 0,
              z: s.z,
              vx: 0,
              life: 4.0,
              triggered: false,
            });
            s.life = 0;
          }
        }
      } else if (s.kind === 'goose_charge') {
        // 村口霸王大白鹅: Wide Y/Z wingspan homing peck-grab breaking Super Armor & juggling upward!
        const dx = foe.x - s.x;
        const dz = foe.z - s.z;
        const d = Math.hypot(dx, dz) || 1;
        s.x += (dx / d) * 620 * dt;
        s.z += (dz / d) * 440 * dt;
        s.facing = dx >= 0 ? 1 : -1;
        s.biteTick -= dt;
        if (s.biteTick <= 0 && Math.abs(foe.x - s.x) < 115 && Math.abs(foe.z - s.z) < 120 && foe.y < 190 && foe.invulnTimer <= 0) {
          s.biteTick = 0.34;
          s.state = 'biting';
          sound.gooseHonk();
          this.statsOf(owner.id).summonHits += 1;
          this.applyHit(owner, foe, {
            damage: 44,
            knockX: s.facing * 155,
            launchY: 360,
            stun: 0.65,
            heavy: true,
            isGrab: true,
            tag: '🦢 嘎嘎! 大白鹅破霸体叼屁股!',
          });
        }
      } else if (s.kind === 'shark_chomp') {
        // 地板裂隙大白鲨 (Naruto Kisame Shark!): tracks fast with dorsal fin, then erupts straight UP!
        if (s.state === 'active') {
          const dx = foe.x - s.x;
          const dz = foe.z - s.z;
          const d = Math.hypot(dx, dz) || 1;
          s.x += (dx / d) * 740 * dt;
          s.z += (dz / d) * 520 * dt;
          s.facing = dx >= 0 ? 1 : -1;
          if (d < 85 || s.timer >= 0.65) {
            s.state = 'biting';
            s.life = 0.68;
            sound.sharkSplash();
            this.addTrauma(0.75);
            this.spawnRing(s.x, s.z, '#0284C7', 210);
            if (Math.hypot(foe.x - s.x, (foe.z - s.z) * 1.1) < 175 && foe.y < 260 && foe.invulnTimer <= 0) {
              this.statsOf(owner.id).summonHits += 1;
              this.applyHit(owner, foe, {
                damage: 175,
                knockX: s.facing * 150,
                launchY: 590,
                stun: 1.05,
                heavy: true,
                isGrab: true,
                tag: '🦈 地板大白鲨破土冲天咬!!',
              });
            }
          }
        }
      } else if (s.kind === 'catnip_cloud') {
        // Swirling 3.4s psychedelic Catnip Cloud: enemy gets dizzy/slowed/stamina-drained, owner gets ATK+20% & heal!
        s.biteTick -= dt;
        if (s.biteTick <= 0) {
          s.biteTick = 0.48;
          if (Math.hypot(foe.x - s.x, (foe.z - s.z) * 1.35) < 170 && foe.invulnTimer <= 0) {
            this.statsOf(owner.id).summonHits += 1;
            foe.catnipDizzyTimer = Math.max(foe.catnipDizzyTimer, 1.35);
            foe.stamina = Math.max(0, foe.stamina - 10);
            const dmg = 26;
            foe.hp = Math.max(this.config.mode === 'practice' ? 1 : 0, foe.hp - dmg);
            this.statsOf(owner.id).damageDealt += dmg;
            foe.hitFlash = 0.45;
            this.spawnFloat(foe.x, foe.z - 94, `🌿 吸猫薄荷上头😵 -${dmg}`, '#10B981', 16);
          }
          if (Math.hypot(owner.x - s.x, (owner.z - s.z) * 1.35) < 170) {
            owner.atkBuffTimer = Math.max(owner.atkBuffTimer, 2.5);
            const heal = 48;
            owner.hp = Math.min(owner.maxHp, owner.hp + heal);
            this.spawnFloat(owner.x, owner.z - 96, `🌿 薄荷亢奋! 攻+25% +${heal}HP`, '#34D399', 15);
          }
        }
      } else if (s.kind === 'laser_dot') {
        // Buffed 3.4s red laser dot taunt + vulnerability!
        s.x += Math.sin(s.timer * 7) * 165 * dt;
        s.z = Math.max(this.arenaZMin + 20, Math.min(this.arenaZMax - 20, s.z + Math.cos(s.timer * 5.5) * 90 * dt));
        if (foe.invulnTimer <= 0 && foe.state !== 'bitten' && foe.state !== 'knockdown') {
          foe.tauntedTo = { x: s.x, z: s.z };
          foe.stateTimer = 0.35;
          foe.vulnTimer = Math.max(foe.vulnTimer, 1.5);
          if (!s.hitTargets.has(foe.id)) {
            s.hitTargets.add(foe.id);
            this.statsOf(owner.id).summonHits += 1;
            this.spawnFloat(foe.x, foe.z - 96, '🔴 魅惑追红点 3.4s + 易伤破防!', '#EF4444', 18, true);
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

    // Summon cycling tempo!
    if (ai.cdSummon <= 0 && absDx < 480 && Math.random() < rate * 0.88 * dt) {
      out.summon = true;
      return out;
    }

    // Cheeky bubblegum heal when low HP and spaced out!
    if (ai.cdGum <= 0 && ai.hp < ai.maxHp * 0.55 && absDx > 280 && Math.random() < rate * 1.1 * dt) {
      out.gum = true;
      return out;
    }

    // Naruto 2-Skill + Slide-PA + Fusion Combo Skill + Stable 5A Juggle!
    if (absDz < 56) {
      if (ai.cdSkill1 <= 0 && ai.cdSkill2 <= 0 && absDx < 300 && Math.random() < rate * 0.55 * dt) {
        out.comboSkill = true;
      } else if (ai.cdSkill2 <= 0 && absDx < 290 && Math.random() < rate * 1.38 * dt) {
        if (Math.random() < 0.34) out.skill2Slide = true;
        else out.skill2 = true;
      } else if (ai.cdSkill1 <= 0 && absDx < 280 && Math.random() < rate * 1.65 * dt) {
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
            drawCatnipCloud(ctx, s.x, s.z, 165, this.time);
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
        // Blazing Gold-Crimson Fusion Combo Skill Aura!
        ctx.translate(v.x, v.y);
        const r = 38 + progress * 145;
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 10 * alpha;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 4 * alpha;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.65, 0, Math.PI * 2);
        ctx.stroke();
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
