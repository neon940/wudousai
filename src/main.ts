import { drawCat, drawCatPortrait } from './game/catRenderer';
import {
  ACCESSORY_OPTIONS,
  AI_DIFFICULTIES,
  ARENA_SIZES,
  ARENAS,
  BODY_OPTIONS,
  BREEDS,
  cloneAppearance,
  createDefaultSquad,
  EAR_OPTIONS,
  EYE_OPTIONS,
  EYE_SWATCHES,
  FUR_SWATCHES,
  getArena,
  getBreed,
  getBreedPASteps,
  getPatch,
  getScroll,
  getSummon,
  PA_MOVE_NAMES,
  PATTERN_OPTIONS,
  QUIRKY_PATCHES,
  randomAppearance,
  SCROLLS,
  SUMMONS,
  TAIL_OPTIONS,
} from './game/data';
import { DuelEngine, type BattleHUDSnapshot, type MatchPlayerStats } from './game/engine';
import { net } from './game/net';
import { sound } from './game/sound';
import type {
  AiDifficulty,
  ArenaId,
  ArenaSize,
  BreedId,
  FighterLoadout,
  GameMode,
  MatchConfig,
  PracticeDummyMode,
  ScrollId,
  SquadConfig,
  SummonId,
} from './game/types';

type Screen = 'lobby' | 'battle';
type BuilderTab = 'breed' | 'look' | 'scroll' | 'patch' | 'summon';

interface AppState {
  screen: Screen;
  mode: GameMode;
  aiDifficulty: AiDifficulty;
  arenaChoice: ArenaId | 'random';
  arenaSize: ArenaSize;
  activeSlot: 1 | 2;
  activeCatIdx: 0 | 1 | 2;
  activeSummonIdx: 0 | 1 | 2;
  activeTab: BuilderTab;
  squadP1: SquadConfig;
  squadP2: SquadConfig;
  previewAttackTimer: number;
  previewComboStep: number;
  shakeEnabled: boolean;
  touchMode: boolean;
  forceLandscape: boolean;
  lanIp: string;
  onlineStatus: string;
  onlineError: string;
  peerReady: boolean;
  selfReady: boolean;
  roomInput: string;
  guestNextPick: FighterLoadout | null;
}

const appEl = document.getElementById('app')!;

const isMobileLike =
  typeof window !== 'undefined' &&
  (window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 920);

interface CareerRecords {
  totalWins: number;
  bestArcadeStreak: number;
}

const RECORDS_KEY = 'wudousai_records_v1';
function loadRecords(): CareerRecords {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<CareerRecords>;
      return {
        totalWins: Math.max(0, Number(p.totalWins) || 0),
        bestArcadeStreak: Math.max(0, Number(p.bestArcadeStreak) || 0),
      };
    }
  } catch {
    // ignore storage restriction
  }
  return { totalWins: 0, bestArcadeStreak: 0 };
}
function saveRecords(rec: CareerRecords): void {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(rec));
  } catch {
    // ignore
  }
}

const records: CareerRecords = loadRecords();
let lastRecordedMatchSig = '';

const CAT_SLOT_LABELS: readonly [string, string, string] = ['①先锋', '②中坚', '③大将'];
const SUMMON_SLOT_LABELS: readonly [string, string, string] = ['①首通灵', '②二通灵', '③三通灵'];

function summonIcon(id: SummonId): string {
  switch (id) {
    case 'dog_bite':
      return '🐕 ';
    case 'dayun_truck':
      return '🚛 ';
    case 'goose_charge':
      return '🦢 ';
    case 'shark_chomp':
      return '🦈 ';
    case 'roomba':
      return '🤖 ';
    case 'box_drop':
      return '📦 ';
    case 'laser_dot':
      return '🔴 ';
    case 'cucumber_rain':
      return '🥒 ';
    case 'catnip_cloud':
      return '🌿 ';
  }
}

function tagClass(tag: string): string {
  if (tag.includes('抓') || tag.includes('锁') || tag.includes('水牢') || tag.includes('黑洞')) return 'grab';
  if (tag.includes('反') || tag.includes('盾') || tag.includes('霸') || tag.includes('冰封')) return 'parry';
  if (tag.includes('摸') || tag.includes('远') || tag.includes('雷') || tag.includes('水') || tag.includes('火') || tag.includes('风') || tag.includes('剑') || tag.includes('藤') || tag.includes('符') || tag.includes('星')) return 'poke';
  return '';
}

function initSquadWithDistinctScrolls(side: 1 | 2): SquadConfig {
  const sq = createDefaultSquad(side);
  if (side === 1) {
    sq.cats[0].scrollId = 'super_armor';
    sq.cats[1].scrollId = 'cyclone';
    sq.cats[2].scrollId = 'thunder_strike';
  } else {
    sq.cats[0].scrollId = 'dispel';
    sq.cats[1].scrollId = 'frost_snow';
    sq.cats[2].scrollId = 'counter_paw';
  }
  return sq;
}

const state: AppState = {
  screen: 'lobby',
  mode: 'ai',
  aiDifficulty: 'normal',
  arenaChoice: 'random',
  arenaSize: 'normal',
  activeSlot: 1,
  activeCatIdx: 0,
  activeSummonIdx: 0,
  activeTab: 'breed',
  squadP1: initSquadWithDistinctScrolls(1),
  squadP2: initSquadWithDistinctScrolls(2),
  previewAttackTimer: 0,
  previewComboStep: 0,
  shakeEnabled: true,
  touchMode: isMobileLike,
  forceLandscape: isMobileLike,
  lanIp: '',
  onlineStatus: '',
  onlineError: '',
  peerReady: false,
  selfReady: false,
  roomInput: '',
  guestNextPick: null,
};

function activeSquad(): SquadConfig {
  return state.activeSlot === 1 ? state.squadP1 : state.squadP2;
}

function activeFighter(): FighterLoadout {
  return activeSquad().cats[state.activeCatIdx];
}

// Fetch host LAN IP only when running locally (skip on GitHub Pages / cloud static hosts!)
if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
  void fetch('/api/lan-ip')
    .then((r) => r.json())
    .then((d: { ips?: string[] }) => {
      if (d.ips && d.ips.length > 0) {
        state.lanIp = d.ips[0];
        if (state.screen === 'lobby' && state.mode === 'online') render();
      }
    })
    .catch(() => {});
}

function syncOnlineLobby(): void {
  if (state.mode !== 'online' || !net.peerConnected) return;
  if (net.role === 'host') {
    net.send('lobby_sync', {
      loadout: state.squadP1.cats[0],
      squad: state.squadP1,
      ready: true,
      arenaChoice: state.arenaChoice,
      arenaSize: state.arenaSize,
    });
  } else if (net.role === 'guest') {
    net.send('lobby_sync', {
      loadout: state.squadP2.cats[0],
      squad: state.squadP2,
      ready: state.selfReady,
    });
  }
}

net.handlers = {
  onRoomCreated: (code) => {
    state.onlineError = '';
    state.onlineStatus = `房间 ${code} 已创建，等待好友加入...`;
    state.activeSlot = 1;
    state.peerReady = false;
    render();
  },
  onRoomJoined: (code) => {
    state.onlineError = '';
    state.onlineStatus = `已加入房间 ${code}（你是 P2 蓝方）！配完 3 猫阵容点准备即可`;
    state.activeSlot = 2;
    state.selfReady = false;
    syncOnlineLobby();
    render();
  },
  onPeerJoined: () => {
    state.onlineError = '';
    state.onlineStatus = '好友已进入房间！等好友配好 3 猫准备，或直接开战！';
    syncOnlineLobby();
    render();
  },
  onPeerLeft: (msg) => {
    state.peerReady = false;
    state.selfReady = false;
    state.onlineStatus = '';
    state.onlineError = msg;
    if (state.screen === 'battle') {
      state.screen = 'lobby';
    }
    render();
  },
  onRoomError: (msg) => {
    state.onlineError = msg;
    render();
  },
  onLobbySync: (payload) => {
    if (net.role === 'host') {
      if (payload.squad) state.squadP2 = payload.squad;
      else state.squadP2.cats[0] = payload.loadout;
      state.peerReady = payload.ready;
      state.onlineStatus = payload.ready ? '✅ 好友已准备就绪，随时可以开战！' : '好友正在配置 3 猫阵容中...';
    } else if (net.role === 'guest') {
      if (payload.squad) state.squadP1 = payload.squad;
      else state.squadP1.cats[0] = payload.loadout;
      if (payload.arenaChoice) state.arenaChoice = payload.arenaChoice;
      if (payload.arenaSize) state.arenaSize = payload.arenaSize;
    }
    if (state.screen === 'lobby') render();
  },
  onStartMatch: (payload) => {
    state.arenaChoice = payload.arenaChoice;
    if (payload.arenaSize) state.arenaSize = payload.arenaSize;
    if (payload.squadP1) state.squadP1 = payload.squadP1;
    else state.squadP1.cats[0] = payload.p1;
    if (payload.squadP2) state.squadP2 = payload.squadP2;
    else state.squadP2.cats[0] = payload.p2;
    state.guestNextPick = null;
    state.screen = 'battle';
    sound.gong();
    render();
  },
  onRemoteInput: (pkt) => {
    duelEngine?.applyRemoteInput(pkt);
  },
  onFrameSync: (frame) => {
    duelEngine?.applyRemoteFrame(frame);
  },
  onNextPick: (payload) => {
    state.guestNextPick = payload.loadout;
    const statusEl = document.getElementById('online-pick-status');
    if (statusEl) {
      statusEl.textContent = `✅ 好友已锁定下局出战猫：${payload.loadout.customName}！`;
    }
  },
  onRematch: () => {
    if (net.role === 'host') duelEngine?.rematch();
  },
  onBackLobby: () => {
    state.screen = 'lobby';
    state.selfReady = false;
    state.peerReady = false;
    render();
  },
};

let previewRaf = 0;
let duelEngine: DuelEngine | null = null;

interface NextPickDraft {
  roundKey: number;
  p1BreedId: FighterLoadout['breedId'];
  p1SummonId: FighterLoadout['summonId'];
  p1KeepLook: boolean;
  p2BreedId: FighterLoadout['breedId'];
  p2SummonId: FighterLoadout['summonId'];
  p2KeepLook: boolean;
}
let nextPickDraft: NextPickDraft | null = null;

function stopPreview(): void {
  if (previewRaf) {
    cancelAnimationFrame(previewRaf);
    previewRaf = 0;
  }
}

function stopBattle(): void {
  if (duelEngine) {
    duelEngine.destroy();
    duelEngine = null;
  }
}

function render(): void {
  const prevLobbyScroll = document.getElementById('lobby-shell')?.scrollTop ?? 0;
  stopPreview();
  if (state.screen === 'lobby') {
    stopBattle();
    renderLobby();
    syncLandscapeLayout();
    const lobbyEl = document.getElementById('lobby-shell');
    if (lobbyEl && prevLobbyScroll > 0) lobbyEl.scrollTop = prevLobbyScroll;
  } else {
    renderBattle();
    syncLandscapeLayout();
  }
}

// ======================================================
// LOBBY & 3-CAT + 3-SUMMON + PER-CAT SCROLL BUILDER
// ======================================================
function renderLobby(): void {
  const sq = activeSquad();
  const f = activeFighter();
  const breed = getBreed(f.breedId);
  const patch = getPatch(f.patchId);
  const scroll = getScroll(f.scrollId ?? 'super_armor');
  const activeSum = getSummon(sq.summons[state.activeSummonIdx]);
  const arenaInfoHtml =
    state.arenaChoice === 'random'
      ? `<span class="env-badge buff">🎲 随机 BUFF & DEBUFF</span><span>每次开战从 5 大场景随机抽取，每个场景都有专属增益与减益！</span>`
      : (() => {
          const a = getArena(state.arenaChoice);
          return `
            <span class="env-badge buff">▲ BUFF · ${a.buff.name}</span><span>${a.buff.desc}</span>
            <span class="env-badge debuff">▼ DEBUFF · ${a.debuff.name}</span><span>${a.debuff.desc}</span>
          `;
        })();

  appEl.innerHTML = `
    <div id="lobby-shell" class="app-shell">
      <header class="dojo-header">
        <div class="brand-block">
          <div class="brand-seal">吴</div>
          <div>
            <h1 class="brand-title">吴斗赛</h1>
            <div class="brand-sub">3猫共用3通灵 BO3 · 每猫独立秘卷 · 技能互滑=组合技 / 滑普攻=变招 · 12元素猫9通灵 · 🏆 胜场 ${records.totalWins} | 🔥 最高连胜 ${records.bestArcadeStreak}</div>
          </div>
        </div>

        <div class="header-controls">
          <div class="seg-group" aria-label="对战模式">
            <button class="seg-btn ${state.mode === 'ai' ? 'active' : ''}" data-mode="ai">单人打 AI</button>
            <button class="seg-btn ${state.mode === 'arcade' ? 'active' : ''}" data-mode="arcade" title="连挑全阵容 AI，越打越强记录最高连胜！">🏆 车轮战</button>
            <button class="seg-btn ${state.mode === 'chaos' ? 'active' : ''}" data-mode="chaos" title="每局盲盒随机猫+极速CD+1.8倍攒豆！">🎲 盲盒乱斗</button>
            <button class="seg-btn ${state.mode === 'practice' ? 'active' : ''}" data-mode="practice">🥋 练习场</button>
            <button class="seg-btn ${state.mode === 'pvp' ? 'active' : ''}" data-mode="pvp">本地双人</button>
            <button class="seg-btn ${state.mode === 'online' ? 'active' : ''}" data-mode="online">🌐 联机</button>
          </div>
          ${
            state.mode === 'ai'
              ? `
            <div class="seg-group" aria-label="AI 难度">
              ${AI_DIFFICULTIES.map(
                (d) =>
                  `<button class="seg-btn ${state.aiDifficulty === d.id ? 'active' : ''}" data-diff="${d.id}" title="${d.desc}">${d.label}</button>`,
              ).join('')}
            </div>
          `
              : ''
          }
          <button id="btn-toggle-landscape-lobby" class="mini-btn" style="padding:5px 9px;">${
            state.forceLandscape ? '📱 横屏:开' : '📱 竖屏'
          }</button>
          <button id="btn-toggle-touch-lobby" class="mini-btn" style="padding:5px 9px;">${
            state.touchMode ? '🎮 触控:开' : '⌨ 键鼠'
          }</button>
          ${
            state.mode === 'online'
              ? net.role === 'host'
                ? `<button id="btn-start-fight" class="start-fight-btn" ${
                    !net.peerConnected ? 'disabled style="opacity:0.55;cursor:not-allowed;"' : ''
                  }>⚔ 联机开战！(3猫BO3)</button>`
                : net.role === 'guest'
                  ? `<button id="btn-guest-ready" class="start-fight-btn" style="background:${
                      state.selfReady ? '#16a34a' : 'var(--p2)'
                    };">${state.selfReady ? '✅ 已准备（等房主开战）' : '✋ 准备就绪'}</button>`
                  : ''
              : state.mode === 'practice'
                ? '<button id="btn-start-fight" class="start-fight-btn" style="background:var(--teal);">🥋 进入练习场 (试招/滑PA)</button>'
                : state.mode === 'arcade'
                  ? '<button id="btn-start-fight" class="start-fight-btn" style="background:#d97706;">🏆 开启猫皇车轮战!</button>'
                  : state.mode === 'chaos'
                    ? '<button id="btn-start-fight" class="start-fight-btn" style="background:#7c3aed;">🎲 盲盒开箱大乱斗!</button>'
                    : '<button id="btn-start-fight" class="start-fight-btn">⚔ 3猫接力开战！(BO3)</button>'
          }
        </div>
      </header>

      ${state.mode === 'online' ? renderOnlineRoomBar() : ''}

      <section class="arena-strip">
        <span class="strip-label">决斗场景</span>
        <button class="arena-pill ${state.arenaChoice === 'random' ? 'active' : ''}" data-arena="random">🎲 随机场景</button>
        ${ARENAS.map(
          (a) => `
          <button class="arena-pill ${a.id === 'winter_snow' ? 'winter' : ''} ${
            state.arenaChoice === a.id ? 'active' : ''
          }" data-arena="${a.id}">${a.id === 'winter_snow' ? '❄ ' : ''}${a.name}</button>
        `,
        ).join('')}
        <span class="strip-label" style="background:#bae6fd;margin-left:auto;">角斗场大小</span>
        <div class="seg-group" aria-label="角斗场大小">
          ${ARENA_SIZES.map(
            (sz) =>
              `<button class="seg-btn ${state.arenaSize === sz.id ? 'active' : ''}" data-arena-size="${sz.id}" title="${sz.desc}">${sz.label}</button>`,
          ).join('')}
        </div>
        <div class="arena-gimmick-hint">${arenaInfoHtml}</div>
      </section>

      <section class="arena-strip" style="background:#fff7ed;">
        <span class="strip-label" style="background:#f59e0b;color:#1d1815;">⚡ 全队3猫共用3通灵 (${
          state.activeSlot === 1 ? 'P1 红方' : state.mode === 'ai' ? 'AI 蓝方' : 'P2 蓝方'
        } · 整场BO3共3次)</span>
        ${sq.summons
          .map((sid, idx) => {
            const s = getSummon(sid);
            return `<button class="summon-queue-btn ${state.activeSummonIdx === idx ? 'active' : ''}" data-sum-slot="${idx}">${SUMMON_SLOT_LABELS[idx]}: ${summonIcon(s.id)}${s.shortName}</button>`;
          })
          .join('')}
        <span style="font-size:11px;font-weight:800;color:#9a3412;">3猫共享此队列 ①→②→③，点槽位替换：</span>
        ${SUMMONS.map((s) => {
          const isCur = sq.summons[state.activeSummonIdx] === s.id;
          return `<button class="arena-pill ${isCur ? 'active' : ''}" data-pick-summon="${s.id}" title="${s.desc}">${summonIcon(s.id)}${s.shortName}</button>`;
        }).join('')}
        <div class="arena-gimmick-hint">
          <span class="env-badge buff" style="background:#fef3c7;color:#92400e;">${SUMMON_SLOT_LABELS[state.activeSummonIdx]} · ${activeSum.name} · CD ${activeSum.cooldown}s</span>
          <span>${activeSum.desc}</span>
        </div>
      </section>

      <main class="lobby-grid">
        <!-- LEFT: 3-CAT SQUAD SLOTS + LIVE PREVIEW & STATS -->
        <section class="panel-card">
          <div class="fighter-switch">
            <button class="fighter-tab p1 ${state.activeSlot === 1 ? 'active' : ''}" data-slot="1">
              <span>P1 红方 3猫小队</span>
              <span>${state.squadP1.cats[0].customName.slice(0, 4)}…</span>
            </button>
            <button class="fighter-tab p2 ${state.activeSlot === 2 ? 'active' : ''}" data-slot="2">
              <span>${state.mode === 'ai' ? 'AI 蓝方 3猫' : 'P2 蓝方 3猫'}</span>
              <span>${state.squadP2.cats[0].customName.slice(0, 4)}…</span>
            </button>
          </div>

          <div class="squad-slots-row" aria-label="3只出战猫接力顺序">
            ${sq.cats
              .map((cat, idx) => {
                const sc = getScroll(cat.scrollId ?? 'super_armor');
                const b = getBreed(cat.breedId);
                return `
                  <button class="squad-slot-btn ${state.activeSlot === 2 ? 'p2' : ''} ${state.activeCatIdx === idx ? 'active' : ''}" data-cat-slot="${idx}">
                    <span class="squad-slot-role"><span>${CAT_SLOT_LABELS[idx]}</span><span>${b.tag.slice(0, 2)}</span></span>
                    <span class="squad-slot-name">${escapeHtml(cat.customName)}</span>
                    <span class="squad-slot-scroll">${sc.icon} ${sc.shortName.replace('秘卷·', '')}</span>
                  </button>
                `;
              })
              .join('')}
          </div>

          <div class="preview-stage">
            <canvas id="cat-preview-canvas" class="preview-canvas" width="350" height="215"></canvas>
            <div class="preview-actions">
              <button id="btn-test-swipe" class="mini-btn">🐾 试打 1A~5A 连招</button>
              <button id="btn-random-look" class="mini-btn">🎲 随机整活外观</button>
            </div>
          </div>

          <div class="name-row">
            <input id="input-cat-name" class="name-input" type="text" maxlength="12" value="${escapeHtml(
              f.customName,
            )}" placeholder="给第${state.activeCatIdx + 1}只猫起名" />
            <span class="breed-badge">${breed.tag}</span>
          </div>

          <div class="stats-box">
            ${statBar('攻击 ATK', breed.stats.atk, '#E84A27')}
            ${statBar('敏捷 AGI', breed.stats.agi, '#0EA5E9')}
            ${statBar('防御 DEF', breed.stats.def, '#D97706')}
            ${statBar('耐性 STA', breed.stats.sta, '#16A34A')}
          </div>

          <div class="passive-box">
            <span class="passive-tag">⭐ 专属被动 · ${breed.passiveName}</span>
            <div class="passive-desc">${breed.passiveDesc}</div>
          </div>

          <div class="code-chip-box">
            <div class="code-sig">&gt; ${breed.codeSignature}</div>
            <div class="code-desc"><strong>🔥 组合技·${breed.comboSkillName}</strong>：${breed.comboSkillDesc}</div>
          </div>

          <div class="loadout-summary">
            <span class="summary-pill">1技:${breed.skill1.shortName}</span>
            <span class="summary-pill">2技:${breed.skill2.shortName}</span>
            <span class="summary-pill" style="background:#f5f3ff;color:#5b21b6;">${scroll.icon} ${scroll.shortName}</span>
            <span class="summary-pill">🔧 ${patch.name}</span>
          </div>
        </section>

        <!-- RIGHT: 5-TAB BUILDER -->
        <section class="panel-card">
          <div class="builder-tabs">
            <button class="builder-tab ${state.activeTab === 'breed' ? 'active' : ''}" data-tab="breed">1. 选猫种(12)</button>
            <button class="builder-tab ${state.activeTab === 'look' ? 'active' : ''}" data-tab="look">2. 捏外形</button>
            <button class="builder-tab ${state.activeTab === 'scroll' ? 'active' : ''}" data-tab="scroll">3. 秘卷(独)</button>
            <button class="builder-tab ${state.activeTab === 'patch' ? 'active' : ''}" data-tab="patch">4. 奇葩代码</button>
            <button class="builder-tab ${state.activeTab === 'summon' ? 'active' : ''}" data-tab="summon">5. 共用通灵(3)</button>
          </div>

          <div id="builder-content">
            ${renderBuilderTabContent(f, sq)}
          </div>

          <div class="controls-guide">
            <span><strong>P1 操作：</strong><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 走位 · <kbd>J</kbd> 稳连5A · <kbd>K</kbd> 技1 · <kbd>L</kbd> 技2（<strong>按技后速按J=滑普攻变招 · 同按/速按K+L=🔥组合技!</strong>）· <kbd>E</kbd> 📜秘卷 · <kbd>U</kbd> 替身(-1豆) · <kbd>I</kbd> 全队共用通灵(3次) · <kbd>H</kbd> 口香糖 · <kbd>Q</kbd> 瞬步 · <kbd>O</kbd> 4豆奥义</span>
            ${
              state.mode === 'pvp'
                ? '<span><strong>P2 操作：</strong><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> 走位 · <kbd>1</kbd>普攻 <kbd>2</kbd>技1 <kbd>3</kbd>技2（<kbd>2+3</kbd>组合技） <kbd>4</kbd>秘卷 <kbd>5</kbd>替身 <kbd>6</kbd>共用通灵 <kbd>7</kbd>口香糖 <kbd>8</kbd>奥义 <kbd>0</kbd>瞬步</span>'
                : '<span><strong>手机火影手感：</strong>按住<strong>技能1 / 技能2 滑向普攻</strong>触发<strong>滑普攻变招</strong>！双技能全亮时<strong>技能1↔技能2 互滑</strong>即发<strong>🔥合体组合技</strong>！</span>'
            }
          </div>
        </section>
      </main>
    </div>
  `;

  bindLobbyEvents();
  startPreviewLoop();
}

function statBar(label: string, val: number, color: string): string {
  return `
    <div class="stat-item">
      <div class="stat-head"><span>${label}</span><span>${val}</span></div>
      <div class="stat-track"><div class="stat-fill" style="width:${val}%;background:${color}"></div></div>
    </div>
  `;
}

function renderBuilderTabContent(f: FighterLoadout, sq: SquadConfig): string {
  if (state.activeTab === 'breed') {
    return `
      <div style="font-size:12px;font-weight:900;color:#9a3412;margin-bottom:8px;">
        正在配置：<strong>${state.activeSlot === 1 ? 'P1 红方' : '蓝方'} · ${CAT_SLOT_LABELS[state.activeCatIdx]}</strong>（点击左侧 ①②③ 槽位可切换配置 3 只不同出战猫！）
      </div>
      <div class="breed-grid">
        ${BREEDS.map((b) => {
          const otherIdx = sq.cats.findIndex((c, i) => i !== state.activeCatIdx && c.breedId === b.id);
          const allTags = Array.from(new Set([...(b.skill1.tags ?? []), ...(b.skill2.tags ?? [])])).slice(0, 4);
          return `
            <button class="choice-card ${f.breedId === b.id ? 'selected' : ''}" data-pick-breed="${b.id}">
              <div class="choice-top">
                <span class="choice-name">${b.name} ${otherIdx >= 0 ? `<span style="font-size:10px;color:#0284c7;">(已在${CAT_SLOT_LABELS[otherIdx]})</span>` : ''}</span>
                <span class="choice-tag">${b.tag}</span>
              </div>
              <div class="choice-mini-stats">
                <span>攻 ${b.stats.atk}</span>
                <span>敏 ${b.stats.agi}</span>
                <span>防 ${b.stats.def}</span>
                <span>耐 ${b.stats.sta}</span>
              </div>
              <div style="margin-bottom:4px;">
                ${allTags.map((t) => `<span class="skill-tag-pill ${tagClass(t)}">${t}</span>`).join('')}
                <span class="skill-tag-pill combo">组合技</span>
              </div>
              <div class="choice-desc"><strong>1技·${b.skill1.shortName}</strong>（滑A:${b.skill1.slideName ?? '变招'}）</div>
              <div class="choice-desc"><strong>2技·${b.skill2.shortName}</strong>（滑A:${b.skill2.slideName ?? '变招'}）</div>
              <div class="choice-desc" style="color:#991b1b;"><strong>🔥组合·${b.comboSkillName}</strong></div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  if (state.activeTab === 'look') {
    const a = f.appearance;
    return `
      <div class="customizer-rows">
        <div>
          <div class="cust-group-label">体型轮廓</div>
          <div class="chip-row">
            ${BODY_OPTIONS.map(
              (o) => `<button class="opt-chip ${a.bodyType === o.id ? 'active' : ''}" data-look="bodyType" data-val="${o.id}">${o.label}</button>`,
            ).join('')}
          </div>
        </div>

        <div>
          <div class="cust-group-label">毛色花纹</div>
          <div class="chip-row">
            ${PATTERN_OPTIONS.map(
              (o) => `<button class="opt-chip ${a.pattern === o.id ? 'active' : ''}" data-look="pattern" data-val="${o.id}">${o.label}</button>`,
            ).join('')}
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div>
            <div class="cust-group-label">主毛色</div>
            <div class="swatch-row">
              ${FUR_SWATCHES.map(
                (c) => `<button class="swatch-btn ${a.primaryColor.toLowerCase() === c.toLowerCase() ? 'active' : ''}" style="background:${c}" data-look="primaryColor" data-val="${c}" title="${c}"></button>`,
              ).join('')}
              <input type="color" class="color-picker" data-color-look="primaryColor" value="${a.primaryColor}" title="自定义主毛色" />
            </div>
          </div>
          <div>
            <div class="cust-group-label">花纹/副毛色</div>
            <div class="swatch-row">
              ${FUR_SWATCHES.map(
                (c) => `<button class="swatch-btn ${a.secondaryColor.toLowerCase() === c.toLowerCase() ? 'active' : ''}" style="background:${c}" data-look="secondaryColor" data-val="${c}" title="${c}"></button>`,
              ).join('')}
              <input type="color" class="color-picker" data-color-look="secondaryColor" value="${a.secondaryColor}" title="自定义副毛色" />
            </div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div>
            <div class="cust-group-label">耳朵形状</div>
            <div class="chip-row">
              ${EAR_OPTIONS.map(
                (o) => `<button class="opt-chip ${a.earStyle === o.id ? 'active' : ''}" data-look="earStyle" data-val="${o.id}">${o.label}</button>`,
              ).join('')}
            </div>
          </div>
          <div>
            <div class="cust-group-label">尾巴造型</div>
            <div class="chip-row">
              ${TAIL_OPTIONS.map(
                (o) => `<button class="opt-chip ${a.tailStyle === o.id ? 'active' : ''}" data-look="tailStyle" data-val="${o.id}">${o.label}</button>`,
              ).join('')}
            </div>
          </div>
        </div>

        <div>
          <div class="cust-group-label">眼神 & 瞳色</div>
          <div class="chip-row" style="margin-bottom:7px;">
            ${EYE_OPTIONS.map(
              (o) => `<button class="opt-chip ${a.eyeStyle === o.id ? 'active' : ''}" data-look="eyeStyle" data-val="${o.id}">${o.label}</button>`,
            ).join('')}
          </div>
          <div class="swatch-row">
            ${EYE_SWATCHES.map(
              (c) => `<button class="swatch-btn ${a.eyeColor.toLowerCase() === c.toLowerCase() ? 'active' : ''}" style="background:${c}" data-look="eyeColor" data-val="${c}"></button>`,
            ).join('')}
          </div>
        </div>

        <div>
          <div class="cust-group-label">整活头饰 / 配饰</div>
          <div class="chip-row">
            ${ACCESSORY_OPTIONS.map(
              (o) => `<button class="opt-chip ${a.accessory === o.id ? 'active' : ''}" data-look="accessory" data-val="${o.id}">${o.label}</button>`,
            ).join('')}
          </div>
        </div>
      </div>
    `;
  }

  if (state.activeTab === 'scroll') {
    const curScroll = f.scrollId ?? 'super_armor';
    return `
      <div style="font-size:12px;font-weight:900;color:#5b21b6;margin-bottom:8px;">
        📜 正在为 <strong>${CAT_SLOT_LABELS[state.activeCatIdx]} · ${escapeHtml(f.customName)}</strong> 选择专属独立秘卷（3只猫可各自带不同秘卷！）：
      </div>
      <div class="breed-grid">
        ${SCROLLS.map(
          (sc) => `
          <button class="choice-card ${curScroll === sc.id ? 'selected' : ''}" data-pick-scroll="${sc.id}">
            <div class="choice-top">
              <span class="choice-name">${sc.icon} ${sc.name}</span>
              <span class="choice-tag">CD ${sc.cooldown}s</span>
            </div>
            <div class="choice-desc">${sc.desc}</div>
          </button>
        `,
        ).join('')}
      </div>
    `;
  }

  if (state.activeTab === 'patch') {
    return `
      <div class="breed-grid">
        ${QUIRKY_PATCHES.map(
          (p) => `
          <button class="choice-card ${f.patchId === p.id ? 'selected' : ''}" data-pick-patch="${p.id}">
            <div class="choice-top">
              <span class="choice-name">${p.name}</span>
              <span class="choice-tag">${p.badge}</span>
            </div>
            <div class="choice-code">${p.code}</div>
            <div class="choice-desc" style="margin-top:6px;">${p.desc}</div>
          </button>
        `,
        ).join('')}
      </div>
    `;
  }

  // Shared 3-Summon Team Pool tab (3 cats share 3 total summons across the whole BO3 match!)
  return `
    <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:10px;">
      <span style="font-size:12px;font-weight:900;color:#92400e;">⚡ 全队 3 猫共用 3 只通灵（整场 BO3 按 ①→②→③ 消耗，共 3 次，换猫继承剩余次数）：</span>
      ${sq.summons
        .map((sid, idx) => {
          const s = getSummon(sid);
          return `<button class="summon-queue-btn ${state.activeSummonIdx === idx ? 'active' : ''}" data-sum-slot="${idx}">${SUMMON_SLOT_LABELS[idx]} · ${summonIcon(s.id)}${s.shortName}</button>`;
        })
        .join('')}
    </div>
    <div class="breed-grid">
      ${SUMMONS.map(
        (s) => `
        <button class="choice-card ${sq.summons[state.activeSummonIdx] === s.id ? 'selected' : ''}" data-pick-summon="${s.id}">
          <div class="choice-top">
            <span class="choice-name">${summonIcon(s.id)}${s.name}</span>
            <span class="choice-tag">CD ${s.cooldown}s</span>
          </div>
          <div class="choice-desc">${s.desc}</div>
        </button>
      `,
      ).join('')}
    </div>
  `;
}

function attachRotatedVerticalScroll(el: HTMLElement | null): void {
  if (!el) return;
  let startX = 0;
  let lastX = 0;
  let dragging = false;
  let velocity = 0;
  let inertiaRaf = 0;

  const stopInertia = () => {
    if (inertiaRaf) {
      cancelAnimationFrame(inertiaRaf);
      inertiaRaf = 0;
    }
  };

  el.addEventListener(
    'touchstart',
    (e) => {
      if (!appEl.classList.contains('landscape-root') || e.touches.length !== 1) return;
      stopInertia();
      startX = e.touches[0].clientX;
      lastX = startX;
      dragging = false;
      velocity = 0;
    },
    { passive: true },
  );

  el.addEventListener(
    'touchmove',
    (e) => {
      if (!appEl.classList.contains('landscape-root') || e.touches.length !== 1) return;
      const curX = e.touches[0].clientX;
      const dx = curX - lastX;
      if (!dragging && Math.abs(curX - startX) > 6) {
        dragging = true;
      }
      if (dragging) {
        e.preventDefault();
        // Under 90deg clockwise rotation, moving thumb "up" in landscape is +clientX -> scroll down!
        el.scrollTop += dx;
        velocity = dx;
        lastX = curX;
      }
    },
    { passive: false },
  );

  const onEnd = () => {
    if (!dragging) return;
    dragging = false;
    const step = () => {
      if (Math.abs(velocity) < 0.45) {
        inertiaRaf = 0;
        return;
      }
      el.scrollTop += velocity;
      velocity *= 0.91;
      inertiaRaf = requestAnimationFrame(step);
    };
    if (Math.abs(velocity) > 1.2) {
      inertiaRaf = requestAnimationFrame(step);
    }
  };

  el.addEventListener('touchend', onEnd, { passive: true });
  el.addEventListener('touchcancel', onEnd, { passive: true });
}

function bindLobbyEvents(): void {
  attachRotatedVerticalScroll(document.getElementById('lobby-shell'));
  appEl.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
    btn.onclick = () => {
      sound.uiClick(520);
      const nextMode = btn.dataset.mode as GameMode;
      if (state.mode === 'online' && nextMode !== 'online' && net.role !== 'none') {
        net.leaveRoom();
      }
      state.mode = nextMode;
      state.onlineError = '';
      render();
    };
  });

  document.getElementById('btn-toggle-landscape-lobby')?.addEventListener('click', () => {
    sound.uiClick(560);
    state.forceLandscape = !state.forceLandscape;
    syncLandscapeLayout();
  });

  document.getElementById('btn-toggle-touch-lobby')?.addEventListener('click', () => {
    sound.uiClick(560);
    state.touchMode = !state.touchMode;
    render();
  });

  document.getElementById('btn-create-room')?.addEventListener('click', async () => {
    sound.uiClick(640);
    state.onlineError = '';
    try {
      await net.createRoom();
    } catch (err) {
      state.onlineError = (err as Error).message;
      render();
    }
  });

  const roomInp = document.getElementById('input-room-code') as HTMLInputElement | null;
  if (roomInp) {
    roomInp.oninput = () => {
      state.roomInput = roomInp.value.replace(/\D/g, '').slice(0, 4);
      roomInp.value = state.roomInput;
    };
  }

  document.getElementById('btn-join-room')?.addEventListener('click', async () => {
    const code = (roomInp?.value ?? state.roomInput).trim();
    if (code.length !== 4) {
      state.onlineError = '请输入 4 位数字房间号！';
      render();
      return;
    }
    sound.uiClick(640);
    state.onlineError = '';
    try {
      await net.joinRoom(code);
    } catch (err) {
      state.onlineError = (err as Error).message;
      render();
    }
  });

  document.getElementById('btn-leave-room')?.addEventListener('click', () => {
    net.leaveRoom();
    state.onlineStatus = '';
    state.onlineError = '';
    state.peerReady = false;
    state.selfReady = false;
    render();
  });

  document.getElementById('btn-copy-invite')?.addEventListener('click', (e) => {
    const invite = buildInviteUrl(net.roomCode);
    copyTextSafe(invite);
    (e.currentTarget as HTMLButtonElement).textContent = '✅ 已复制链接!';
    setTimeout(() => {
      const b = document.getElementById('btn-copy-invite');
      if (b) b.textContent = '📋 复制邀请链接';
    }, 1500);
  });

  document.getElementById('btn-guest-ready')?.addEventListener('click', () => {
    sound.uiClick(660);
    state.selfReady = !state.selfReady;
    syncOnlineLobby();
    render();
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
    btn.onclick = () => {
      sound.uiClick(560);
      state.aiDifficulty = btn.dataset.diff as AiDifficulty;
      render();
    };
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-arena]').forEach((btn) => {
    btn.onclick = () => {
      if (state.mode === 'online' && net.role === 'guest') return;
      sound.uiClick(600);
      state.arenaChoice = btn.dataset.arena as ArenaId | 'random';
      syncOnlineLobby();
      render();
    };
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-arena-size]').forEach((btn) => {
    btn.onclick = () => {
      if (state.mode === 'online' && net.role === 'guest') return;
      sound.uiClick(580);
      state.arenaSize = btn.dataset.arenaSize as ArenaSize;
      syncOnlineLobby();
      render();
    };
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((btn) => {
    btn.onclick = () => {
      if (state.mode === 'online' && net.role !== 'none') return;
      sound.uiClick(480);
      state.activeSlot = Number(btn.dataset.slot) as 1 | 2;
      render();
    };
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-cat-slot]').forEach((btn) => {
    btn.onclick = () => {
      sound.uiClick(520);
      state.activeCatIdx = Number(btn.dataset.catSlot) as 0 | 1 | 2;
      render();
    };
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-sum-slot]').forEach((btn) => {
    btn.onclick = () => {
      sound.uiClick(540);
      state.activeSummonIdx = Number(btn.dataset.sumSlot) as 0 | 1 | 2;
      render();
    };
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
    btn.onclick = () => {
      sound.uiClick(540);
      state.activeTab = btn.dataset.tab as BuilderTab;
      render();
    };
  });

  const nameInput = document.getElementById('input-cat-name') as HTMLInputElement | null;
  if (nameInput) {
    nameInput.oninput = () => {
      activeFighter().customName = nameInput.value.trim() || getBreed(activeFighter().breedId).title;
    };
  }

  document.getElementById('btn-test-swipe')?.addEventListener('click', (e) => {
    const maxSteps = getBreedPASteps(activeFighter().breedId);
    state.previewComboStep = (state.previewComboStep % maxSteps) + 1;
    state.previewAttackTimer = 0.45;
    sound.swipe(0.86 + (state.previewComboStep / maxSteps) * 0.58);
    (e.currentTarget as HTMLButtonElement).textContent = `🐾 试打 ${state.previewComboStep}A/${maxSteps}A (连点切段)`;
  });

  document.getElementById('btn-random-look')?.addEventListener('click', () => {
    sound.glitch();
    activeFighter().appearance = randomAppearance();
    syncOnlineLobby();
    render();
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-pick-breed]').forEach((btn) => {
    btn.onclick = () => {
      sound.uiClick(620);
      const b = getBreed(btn.dataset.pickBreed!);
      const f = activeFighter();
      f.breedId = b.id;
      f.appearance = cloneAppearance(b.defaultAppearance);
      f.customName = b.title;
      state.previewAttackTimer = 0.35;
      syncOnlineLobby();
      render();
    };
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-pick-scroll]').forEach((btn) => {
    btn.onclick = () => {
      sound.scrollActivate();
      const scId = btn.dataset.pickScroll as ScrollId;
      activeFighter().scrollId = scId;
      syncOnlineLobby();
      render();
    };
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-pick-patch]').forEach((btn) => {
    btn.onclick = () => {
      sound.glitch();
      activeFighter().patchId = btn.dataset.pickPatch as FighterLoadout['patchId'];
      syncOnlineLobby();
      render();
    };
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-pick-summon]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.pickSummon as SummonId;
      if (id === 'dog_bite') sound.dogBark();
      else if (id === 'dayun_truck') sound.truckHorn();
      else if (id === 'goose_charge') sound.gooseHonk();
      else if (id === 'shark_chomp') sound.sharkSplash();
      else if (id === 'cucumber_rain') sound.cucumberBoing();
      else if (id === 'catnip_cloud') sound.catnipFizz();
      else sound.uiClick(640);
      const sq = activeSquad();
      sq.summons[state.activeSummonIdx] = id;
      syncOnlineLobby();
      render();
    };
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-look]').forEach((btn) => {
    btn.onclick = () => {
      sound.uiClick(580);
      const key = btn.dataset.look as keyof FighterLoadout['appearance'];
      const val = btn.dataset.val!;
      (activeFighter().appearance as unknown as Record<string, string>)[key] = val;
      syncOnlineLobby();
      render();
    };
  });

  appEl.querySelectorAll<HTMLInputElement>('[data-color-look]').forEach((inp) => {
    inp.oninput = () => {
      const key = inp.dataset.colorLook as 'primaryColor' | 'secondaryColor';
      activeFighter().appearance[key] = inp.value;
      syncOnlineLobby();
    };
  });

  document.getElementById('btn-start-fight')?.addEventListener('click', () => {
    if (state.mode === 'online') {
      if (net.role !== 'host' || !net.peerConnected) return;
      const resolvedArena =
        state.arenaChoice === 'random'
          ? ARENAS[Math.floor(Math.random() * ARENAS.length)].id
          : state.arenaChoice;
      state.arenaChoice = resolvedArena;
      net.send('start_match', {
        arenaChoice: resolvedArena,
        arenaSize: state.arenaSize,
        p1: state.squadP1.cats[0],
        p2: state.squadP2.cats[0],
        squadP1: state.squadP1,
        squadP2: state.squadP2,
      });
    }
    sound.gong();
    state.screen = 'battle';
    render();
  });
}

function copyTextSafe(text: string): void {
  if (navigator.clipboard && window.isSecureContext) {
    void navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text: string): void {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
  } catch {
    // ignore
  }
  document.body.removeChild(ta);
}

function buildInviteUrl(code: string): string {
  const host =
    state.lanIp && (location.hostname === '127.0.0.1' || location.hostname === 'localhost')
      ? `${state.lanIp}:${location.port || '5173'}`
      : location.host;
  const cleanPath = location.pathname.replace(/index\.html$/i, '');
  const basePath = cleanPath.endsWith('/') ? cleanPath : `${cleanPath}/`;
  return `${location.protocol}//${host}${basePath}?room=${code}`;
}

function renderOnlineRoomBar(): string {
  if (net.role === 'none') {
    return `
      <section class="online-bar">
        <span class="strip-label" style="background:#38bdf8;color:#fff;">🌐 好友联机</span>
        <button id="btn-create-room" class="mini-btn" style="background:var(--p1);color:#fff;padding:6px 14px;font-size:13px;">🏠 创建房间 (当房主 P1)</button>
        <input id="input-room-code" class="room-input" type="text" maxlength="4" value="${escapeHtml(state.roomInput)}" placeholder="4位房号" />
        <button id="btn-join-room" class="mini-btn" style="background:var(--p2);color:#fff;padding:6px 14px;font-size:13px;">🚀 加入好友房间 (P2)</button>
        ${state.onlineError ? `<span style="color:#dc2626;font-weight:900;font-size:13px;">⚠ ${escapeHtml(state.onlineError)}</span>` : '<span style="font-size:12px;font-weight:700;color:#334155;">📱 支持 3猫3通灵小队跨网联机！打开云部署链接或局域网链接直接微信对战！</span>'}
      </section>
    `;
  }

  const invite = buildInviteUrl(net.roomCode);
  return `
    <section class="online-bar">
      <span class="strip-label" style="background:${net.role === 'host' ? 'var(--p1)' : 'var(--p2)'};color:#fff;">${
        net.role === 'host' ? '房主 P1' : '好友 P2'
      } ${net.isCloudRelay ? '· ☁跨网云' : '· 📶局域网'}</span>
      <span class="room-code-badge">房号 ${net.roomCode}</span>
      <span class="online-status-pill ${net.peerConnected ? 'connected' : ''}">${
        escapeHtml(state.onlineStatus || (net.peerConnected ? '已连接好友' : '等待好友加入...'))
      }</span>
      ${
        net.role === 'host'
          ? `<span style="font-size:12px;font-weight:800;color:#0c4a6e;">邀请地址：<code>${escapeHtml(invite)}</code></span>
             <button id="btn-copy-invite" class="mini-btn">📋 复制邀请链接</button>`
          : ''
      }
      <button id="btn-leave-room" class="mini-btn" style="margin-left:auto;">🚪 退出房间</button>
    </section>
  `;
}

function startPreviewLoop(): void {
  const canvas = document.getElementById('cat-preview-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let last = performance.now();
  let t = 0;

  const drawFrame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    if (state.previewAttackTimer > 0) {
      state.previewAttackTimer = Math.max(0, state.previewAttackTimer - dt);
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(29, 24, 21, 0.13)';
    ctx.beginPath();
    ctx.ellipse(canvas.width / 2, 160, 74, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = state.activeSlot === 1 ? '#E84A27' : '#2255D4';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.ellipse(canvas.width / 2, 160, 86, 22, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const attacking = state.previewAttackTimer > 0;
    drawCat(ctx, activeFighter().appearance, canvas.width / 2 - 12, 158, 1.85, {
      facing: 1,
      time: t,
      state: attacking ? 'attack' : 'idle',
      animPhase: attacking ? 1 - state.previewAttackTimer / 0.45 : 0,
      breedId: activeFighter().breedId,
      comboStep: attacking ? state.previewComboStep || 1 : 0,
      airplaneEars: attacking,
      puffed: attacking && state.previewComboStep >= 4,
    });

    previewRaf = requestAnimationFrame(drawFrame);
  };
  previewRaf = requestAnimationFrame(drawFrame);
}

function syncLandscapeLayout(): void {
  const vw = Math.round(window.visualViewport?.width ?? window.innerWidth);
  const vh = Math.round(window.visualViewport?.height ?? window.innerHeight);
  const active = state.forceLandscape && vh > vw && vw <= 760;

  document.documentElement.classList.toggle('landscape-lock', active);
  document.body.classList.toggle('landscape-lock', active);
  appEl.classList.toggle('landscape-root', active);

  if (active) {
    appEl.style.width = `${vh}px`;
    appEl.style.height = `${vw}px`;
  } else {
    appEl.style.width = '';
    appEl.style.height = '';
  }

  const btnB = document.getElementById('btn-toggle-landscape');
  if (btnB) btnB.textContent = state.forceLandscape ? '📱 横屏:开' : '📱 竖屏';
  const btnL = document.getElementById('btn-toggle-landscape-lobby');
  if (btnL) btnL.textContent = state.forceLandscape ? '📱 横屏:开' : '📱 竖屏';
}

window.addEventListener('resize', syncLandscapeLayout);
window.addEventListener('orientationchange', () => setTimeout(syncLandscapeLayout, 80));
window.visualViewport?.addEventListener('resize', syncLandscapeLayout);

// ======================================================
// BATTLE SCREEN & NARUTO-STYLE HUD + SLIDE-PA TOUCH
// ======================================================
function renderBattle(): void {
  const isOnlineGuest = state.mode === 'online' && net.role === 'guest';
  const p1Lead = state.squadP1.cats[0];
  appEl.innerHTML = `
    <div id="battle-shell" class="battle-shell ${state.touchMode ? 'touch-on' : ''}">
      <div class="portrait-tip">📱 手机建议横屏游玩（火影手游同款左摇杆 + 右扇形键位 · 支持技能滑普攻变招！）</div>
      <div class="battle-hud">
        <div class="hud-fighter p1">
          <canvas id="p1-portrait" class="hud-portrait" width="60" height="60"></canvas>
          <div class="hud-bars-col">
            <div class="hud-title-row">
              <div class="hud-name">
                <span id="p1-name">P1</span>
                <span id="p1-sub-pill" class="sub-cd-pill">替身就绪</span>
                <span id="p1-status" class="hud-status-tag" style="display:none"></span>
              </div>
              <div class="win-stars">
                <div id="p1-sum-pips" class="hud-sum-pips" title="全队3猫共用通灵剩余"></div>
                <div id="p1-squad-pips" class="hud-squad-pips"></div>
                <span id="p1-star-1" class="win-star"></span>
                <span id="p1-star-2" class="win-star"></span>
              </div>
            </div>
            <div class="hp-bar-outer">
              <div id="p1-hp-trail" class="hp-trail" style="width:100%"></div>
              <div id="p1-hp-fill" class="hp-fill" style="width:100%"></div>
              <div class="hp-text"><span id="p1-hp-num">2900/2900</span><span id="p1-breed"></span></div>
            </div>
            <div class="sub-bars-row">
              <div class="sta-bar-outer"><div id="p1-sta-fill" class="sta-fill" style="width:100%"></div></div>
              <div class="chakra-dots" title="奥义豆 (技能命中+1豆 / 替身扣1豆 / 满4豆按O放大招)">
                <span id="p1-ck-0" class="chakra-dot"></span>
                <span id="p1-ck-1" class="chakra-dot"></span>
                <span id="p1-ck-2" class="chakra-dot"></span>
                <span id="p1-ck-3" class="chakra-dot"></span>
              </div>
            </div>
          </div>
        </div>

        <div class="hud-center">
          <div id="hud-timer" class="timer-box">60</div>
          <div id="hud-round" class="round-label">第 1 回合 · BO3</div>
          <div id="hud-arena" style="font-size:11px;font-weight:800;color:#5a4d42;"></div>
        </div>

        <div class="hud-fighter p2">
          <canvas id="p2-portrait" class="hud-portrait" width="60" height="60"></canvas>
          <div class="hud-bars-col">
            <div class="hud-title-row">
              <div class="hud-name">
                <span id="p2-status" class="hud-status-tag" style="display:none"></span>
                <span id="p2-sub-pill" class="sub-cd-pill">替身就绪</span>
                <span id="p2-name">P2</span>
              </div>
              <div class="win-stars">
                <span id="p2-star-1" class="win-star"></span>
                <span id="p2-star-2" class="win-star"></span>
                <div id="p2-squad-pips" class="hud-squad-pips"></div>
                <div id="p2-sum-pips" class="hud-sum-pips" title="全队3猫共用通灵剩余"></div>
              </div>
            </div>
            <div class="hp-bar-outer">
              <div id="p2-hp-trail" class="hp-trail" style="width:100%"></div>
              <div id="p2-hp-fill" class="hp-fill" style="width:100%"></div>
              <div class="hp-text"><span id="p2-breed"></span><span id="p2-hp-num">2800/2800</span></div>
            </div>
            <div class="sub-bars-row">
              <div class="sta-bar-outer"><div id="p2-sta-fill" class="sta-fill" style="width:100%"></div></div>
              <div class="chakra-dots" title="奥义豆">
                <span id="p2-ck-0" class="chakra-dot"></span>
                <span id="p2-ck-1" class="chakra-dot"></span>
                <span id="p2-ck-2" class="chakra-dot"></span>
                <span id="p2-ck-3" class="chakra-dot"></span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div id="battle-env-bar" class="battle-env-bar"></div>
      ${
        state.mode === 'practice'
          ? `
        <div id="practice-bar" class="practice-bar">
          <div class="practice-controls">
            <select id="sel-prac-breed" class="mini-btn" title="场内实时切换猫咪">
              ${BREEDS.map(
                (b) => `<option value="${b.id}" ${p1Lead.breedId === b.id ? 'selected' : ''}>🐾 换猫: ${b.name}</option>`,
              ).join('')}
            </select>
            <select id="sel-prac-scroll" class="mini-btn" title="场内实时切换秘卷">
              ${SCROLLS.map(
                (sc) => `<option value="${sc.id}" ${(p1Lead.scrollId ?? 'super_armor') === sc.id ? 'selected' : ''}>${sc.icon} 秘卷: ${sc.shortName.replace('秘卷·', '')}</option>`,
              ).join('')}
            </select>
            <select id="sel-prac-summon" class="mini-btn" title="场内实时切换通灵兽">
              ${SUMMONS.map(
                (s) => `<option value="${s.id}" ${state.squadP1.summons[0] === s.id ? 'selected' : ''}>⚡ 通灵: ${s.shortName}</option>`,
              ).join('')}
            </select>
            <select id="sel-prac-dummy" class="mini-btn" title="切换木桩行为">
              <option value="stand" selected>🪵 站桩木桩</option>
              <option value="sub">📦 4连自动替身</option>
              <option value="fight">⚔ 实战陪练</option>
            </select>
            <button id="btn-prac-nocd" class="mini-btn prac-on">⚡ 无CD:开</button>
            <button id="btn-prac-chakra" class="mini-btn" style="background:#fef08a;">🔥 满4豆</button>
            <button id="btn-prac-reset" class="mini-btn">🔄 复位</button>
            <span id="prac-combo-stat" class="prac-stat-pill">连招统计: 0连 · 0伤</span>
          </div>
          <div id="prac-movelist" class="prac-movelist"></div>
        </div>
      `
          : ''
      }

      <div class="arena-stage-wrap">
        <canvas id="duel-canvas" class="arena-canvas"></canvas>
        <div id="p1-combo" class="combo-badge p1" style="display:none"></div>
        <div id="p2-combo" class="combo-badge p2" style="display:none"></div>
        <div id="center-banner" class="center-banner" style="display:none">
          <div id="banner-main" class="banner-main"></div>
          <div id="banner-sub" class="banner-sub"></div>
          <!-- Action buttons placed FIRST above report so they are ALWAYS visible & clickable without scrolling! -->
          <div id="match-over-actions" class="match-over-actions" style="display:none">
            <button id="btn-rematch" class="start-fight-btn">🔄 再来一把 (BO3)</button>
            <button id="btn-back-lobby" class="mini-btn" style="padding:10px 18px;font-size:15px;">🐾 回主页换猫</button>
          </div>
          <div id="match-report-box" class="match-report-box" style="display:none"></div>
        </div>
        <div id="pick-next-overlay" class="pick-next-overlay" style="display:none"></div>

        <!-- Naruto Mobile Style Touch Overlay (Left 360° Joystick + Right Fan-Arc with Slide-PA!) -->
        <div id="touch-overlay" class="touch-overlay">
          <div id="joy-zone" class="touch-zone-left">
            <div class="joy-base">
              <div class="joy-cross"></div>
              <div id="joy-knob" class="joy-knob"></div>
            </div>
          </div>

          <div class="touch-zone-right">
            <button id="nb-attack" class="naruto-btn nb-attack" data-touch-hold="attack">
              <span>🐾</span>
              <span>普攻</span>
            </button>
            <button id="nb-sk1" class="naruto-btn nb-sk1" data-slide-skill="skill1">
              <span id="nbl-sk1" class="nb-title">技1</span>
              <span id="nbcd-sk1" class="nb-cd">滑A/滑2</span>
            </button>
            <button id="nb-sk2" class="naruto-btn nb-sk2" data-slide-skill="skill2">
              <span id="nbl-sk2" class="nb-title">技2</span>
              <span id="nbcd-sk2" class="nb-cd">滑A/滑1</span>
            </button>
            <button id="nb-scroll" class="naruto-btn nb-scroll" data-touch-act="scroll">
              <span id="nbl-scroll" class="nb-title">秘卷</span>
              <span id="nbcd-scroll" class="nb-cd">就绪</span>
            </button>
            <button id="nb-sub" class="naruto-btn nb-btn-sub" data-touch-act="sub">
              <span class="nb-title">替身</span>
              <span id="nbcd-sub" class="nb-cd">-1豆</span>
            </button>
            <button id="nb-sum" class="naruto-btn nb-sum" data-touch-act="summon">
              <span id="nbl-sum" class="nb-title">通灵</span>
              <span id="nbcd-sum" class="nb-cd">就绪</span>
            </button>
            <button id="nb-gum" class="naruto-btn nb-gum" data-touch-act="gum">
              <span class="nb-title">口香糖</span>
              <span id="nbcd-gum" class="nb-cd">回血</span>
            </button>
            <button id="nb-dash" class="naruto-btn nb-dash" data-touch-act="dash">
              <span class="nb-title">瞬步</span>
              <span id="nbcd-dash" class="nb-cd">闪避</span>
            </button>
            <button id="nb-ult" class="naruto-btn nb-ult" data-touch-act="ult">
              <span id="nbl-ult" class="nb-title">奥义</span>
              <span id="nbcd-ult" class="nb-cd">0/4豆</span>
            </button>
          </div>
        </div>
      </div>

      <div class="battle-dock">
        <div class="skill-bar">
          <button class="skill-btn" data-act="attack">
            <span class="skill-key">J</span>
            <div class="skill-name">稳连5A</div>
            <div class="skill-cd-label">1A~5A</div>
          </button>
          <button id="btn-sk1" class="skill-btn" data-act="skill1" title="按K发1技 · 速按K→J滑普攻变招 · K+L合发组合技">
            <span class="skill-key">K</span>
            <div id="lbl-sk1" class="skill-name">技能1</div>
            <div id="cd-sk1" class="skill-cd-label">滑J / K+L合</div>
          </button>
          <button id="btn-sk2" class="skill-btn" data-act="skill2" title="按L发2技 · 速按L→J滑普攻变招 · K+L合发组合技">
            <span class="skill-key">L</span>
            <div id="lbl-sk2" class="skill-name">技能2</div>
            <div id="cd-sk2" class="skill-cd-label">滑J / K+L合</div>
          </button>
          <button id="btn-scroll" class="skill-btn scroll-btn" data-act="scroll">
            <span class="skill-key">E</span>
            <div id="lbl-scroll" class="skill-name">📜秘卷</div>
            <div id="cd-scroll" class="skill-cd-label">就绪</div>
          </button>
          <button id="btn-sub" class="skill-btn" data-act="sub">
            <span class="skill-key">U</span>
            <div class="skill-name">替身(-1豆)</div>
            <div id="cd-sub" class="skill-cd-label">15s CD</div>
          </button>
          <button id="btn-sum" class="skill-btn" data-act="summon">
            <span class="skill-key">I</span>
            <div id="lbl-sum" class="skill-name">通灵①</div>
            <div id="cd-sum" class="skill-cd-label">就绪</div>
          </button>
          <button id="btn-gum" class="skill-btn gum-btn" data-act="gum">
            <span class="skill-key">H</span>
            <div class="skill-name">🫧 口香糖</div>
            <div id="cd-gum" class="skill-cd-label">回血</div>
          </button>
          <button id="btn-dash" class="skill-btn" data-act="dash">
            <span class="skill-key">Q</span>
            <div class="skill-name">⚡ 瞬步</div>
            <div id="cd-dash" class="skill-cd-label">躲大运</div>
          </button>
          <button id="btn-ult" class="skill-btn" data-act="ult">
            <span class="skill-key">O</span>
            <div id="lbl-ult" class="skill-name">奥义大招</div>
            <div id="cd-ult" class="skill-cd-label">需4豆</div>
          </button>
        </div>

        <div class="dock-tools">
          ${
            state.mode === 'ai'
              ? `
            <select id="sel-battle-ai" class="mini-btn" title="实时切换 AI 难度">
              ${AI_DIFFICULTIES.map(
                (d) => `<option value="${d.id}" ${state.aiDifficulty === d.id ? 'selected' : ''}>AI: ${d.label}</option>`,
              ).join('')}
            </select>
          `
              : ''
          }
          <button id="btn-toggle-landscape" class="mini-btn">${state.forceLandscape ? '📱 横屏:开' : '📱 竖屏'}</button>
          <button id="btn-toggle-touch" class="mini-btn">${state.touchMode ? '📱 隐藏触控' : '📱 火影触控'}</button>
          <button id="btn-bgm" class="mini-btn">${sound.bgmEnabled ? '🎵 BGM开' : '🔇 BGM关'}</button>
          <button id="btn-mute" class="mini-btn">${sound.muted ? '🔇 静音' : '🔊 音效'}</button>
          <button id="btn-shake" class="mini-btn">${state.shakeEnabled ? '📳 震屏' : '📴 无震'}</button>
          ${!isOnlineGuest ? '<button id="btn-quick-rematch" class="mini-btn">🔄 重开</button>' : ''}
          <button id="btn-exit-battle" class="mini-btn">⬅ 换猫</button>
        </div>
        ${state.mode === 'pvp' ? '<div id="p2-mini-dock" class="p2-mini-dock"></div>' : ''}
      </div>
    </div>
  `;

  // Enable smooth scroll inside the end-screen banner even on WeChat rotated portrait phones!
  attachRotatedVerticalScroll(document.getElementById('center-banner'));

  const canvas = document.getElementById('duel-canvas') as HTMLCanvasElement;
  const config: MatchConfig = {
    mode: state.mode,
    aiDifficulty: state.aiDifficulty,
    arenaChoice: state.arenaChoice,
    arenaSize: state.arenaSize,
    netRole: state.mode === 'online' ? net.role : 'none',
    p1: state.squadP1.cats[0],
    p2: state.squadP2.cats[0],
    squadP1: state.squadP1,
    squadP2: state.squadP2,
  };

  nextPickDraft = null;
  duelEngine = new DuelEngine(canvas, config, updateBattleHUD);
  duelEngine.shakeEnabled = state.shakeEnabled;
  if (state.mode === 'online' && net.role === 'host') {
    duelEngine.netSyncInterval = net.isCloudRelay ? 1 / 20 : 1 / 30;
    duelEngine.onSyncFrame = (frame) => net.sendFrame(frame);
  } else if (state.mode === 'online' && net.role === 'guest') {
    duelEngine.onSendGuestInput = (pkt) => net.send('input', pkt);
  }
  duelEngine.start();

  // Bind Naruto Mobile Virtual 360° Joystick + Zero-Delay Multi-Touch + Slide-PA Gesture!
  bindNarutoTouchControls();

  document.getElementById('btn-toggle-landscape')?.addEventListener('click', () => {
    state.forceLandscape = !state.forceLandscape;
    if (state.forceLandscape) {
      try {
        void document.documentElement.requestFullscreen?.().catch(() => {});
        const orient = screen.orientation as unknown as { lock?: (m: string) => Promise<void> };
        void orient?.lock?.('landscape').catch(() => {});
      } catch {
        // CSS force-landscape handles WeChat / iOS cleanly
      }
    }
    syncLandscapeLayout();
  });

  document.getElementById('btn-toggle-touch')?.addEventListener('click', (e) => {
    state.touchMode = !state.touchMode;
    document.getElementById('battle-shell')?.classList.toggle('touch-on', state.touchMode);
    (e.currentTarget as HTMLButtonElement).textContent = state.touchMode ? '📱 隐藏触控' : '📱 火影触控';
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
    btn.onclick = () => {
      const act = btn.dataset.act as
        | 'attack'
        | 'skill1'
        | 'skill2'
        | 'combo_skill'
        | 'scroll'
        | 'summon'
        | 'sub'
        | 'ult'
        | 'gum'
        | 'dash';
      duelEngine?.triggerMobileOrClickAction(act);
    };
  });

  document.getElementById('btn-bgm')?.addEventListener('click', (e) => {
    sound.bgmEnabled = !sound.bgmEnabled;
    (e.currentTarget as HTMLButtonElement).textContent = sound.bgmEnabled ? '🎵 BGM开' : '🔇 BGM关';
  });

  const aiSel = document.getElementById('sel-battle-ai') as HTMLSelectElement | null;
  if (aiSel) {
    aiSel.onchange = () => {
      state.aiDifficulty = aiSel.value as AiDifficulty;
      duelEngine?.setAiDifficulty(state.aiDifficulty);
    };
  }

  // Training Dojo live controls!
  const pracBreedSel = document.getElementById('sel-prac-breed') as HTMLSelectElement | null;
  if (pracBreedSel) {
    pracBreedSel.onchange = () => {
      const bid = pracBreedSel.value as BreedId;
      const b = getBreed(bid);
      state.squadP1.cats[0].breedId = b.id;
      state.squadP1.cats[0].appearance = cloneAppearance(b.defaultAppearance);
      state.squadP1.cats[0].customName = b.title;
      duelEngine?.practiceSwitchP1Breed(bid);
    };
  }
  const pracScrollSel = document.getElementById('sel-prac-scroll') as HTMLSelectElement | null;
  if (pracScrollSel) {
    pracScrollSel.onchange = () => {
      const scId = pracScrollSel.value as ScrollId;
      state.squadP1.cats[0].scrollId = scId;
      duelEngine?.practiceSwitchP1Scroll(scId);
    };
  }
  const pracSummonSel = document.getElementById('sel-prac-summon') as HTMLSelectElement | null;
  if (pracSummonSel) {
    pracSummonSel.onchange = () => {
      const sid = pracSummonSel.value as SummonId;
      state.squadP1.summons[0] = sid;
      duelEngine?.practiceSwitchP1Summon(sid);
    };
  }
  const pracDummySel = document.getElementById('sel-prac-dummy') as HTMLSelectElement | null;
  if (pracDummySel) {
    pracDummySel.onchange = () => {
      duelEngine?.setPracticeDummyMode(pracDummySel.value as PracticeDummyMode);
    };
  }
  document.getElementById('btn-prac-nocd')?.addEventListener('click', (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    const nextOn = !btn.classList.contains('prac-on');
    btn.classList.toggle('prac-on', nextOn);
    btn.textContent = nextOn ? '⚡ 无CD:开' : '⏱ 真实CD';
    duelEngine?.setPracticeNoCd(nextOn);
  });
  document.getElementById('btn-prac-chakra')?.addEventListener('click', () => {
    duelEngine?.practiceFillChakra();
  });
  document.getElementById('btn-prac-reset')?.addEventListener('click', () => {
    duelEngine?.practiceResetPositions();
  });

  document.getElementById('btn-mute')?.addEventListener('click', (e) => {
    sound.muted = !sound.muted;
    (e.currentTarget as HTMLButtonElement).textContent = sound.muted ? '🔇 已静音' : '🔊 音效开';
  });

  document.getElementById('btn-shake')?.addEventListener('click', (e) => {
    state.shakeEnabled = !state.shakeEnabled;
    if (duelEngine) duelEngine.shakeEnabled = state.shakeEnabled;
    (e.currentTarget as HTMLButtonElement).textContent = state.shakeEnabled ? '📳 震屏开' : '📴 震屏关';
  });

  document.getElementById('btn-quick-rematch')?.addEventListener('click', () => {
    duelEngine?.rematch();
  });

  document.getElementById('btn-rematch')?.addEventListener('click', () => {
    if (state.mode === 'online' && net.role === 'guest') {
      net.send('rematch');
      return;
    }
    duelEngine?.rematch();
  });

  const goLobby = () => {
    if (state.mode === 'online' && net.peerConnected) {
      net.send('back_lobby');
    }
    state.screen = 'lobby';
    state.selfReady = false;
    state.peerReady = false;
    render();
  };
  document.getElementById('btn-exit-battle')?.addEventListener('click', goLobby);
  document.getElementById('btn-back-lobby')?.addEventListener('click', goLobby);
}

function pointInsideEl(el: HTMLElement | null, clientX: number, clientY: number, pad = 12): boolean {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return clientX >= r.left - pad && clientX <= r.right + pad && clientY >= r.top - pad && clientY <= r.bottom + pad;
}

function bindNarutoTouchControls(): void {
  const joyZone = document.getElementById('joy-zone');
  const joyKnob = document.getElementById('joy-knob');
  if (joyZone && joyKnob) {
    let activePid: number | null = null;
    const maxDist = 42;
    const updateKnob = (clientX: number, clientY: number) => {
      const rect = joyZone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const rawDx = clientX - cx;
      const rawDy = clientY - cy;
      const isRotated = appEl.classList.contains('landscape-root');
      let dx = isRotated ? rawDy : rawDx;
      let dy = isRotated ? -rawDx : rawDy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxDist) {
        dx = (dx / dist) * maxDist;
        dy = (dy / dist) * maxDist;
      }
      joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      duelEngine?.setVirtualJoystick(dx / maxDist, dy / maxDist);
    };
    const resetKnob = () => {
      activePid = null;
      joyKnob.style.transform = 'translate(0px, 0px)';
      duelEngine?.setVirtualJoystick(0, 0);
    };

    joyZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (activePid !== null) return;
      activePid = e.pointerId;
      joyZone.setPointerCapture(e.pointerId);
      updateKnob(e.clientX, e.clientY);
    });
    joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activePid) return;
      e.preventDefault();
      updateKnob(e.clientX, e.clientY);
    });
    joyZone.addEventListener('pointerup', (e) => {
      if (e.pointerId === activePid) resetKnob();
    });
    joyZone.addEventListener('pointercancel', (e) => {
      if (e.pointerId === activePid) resetKnob();
    });
  }

  // Hold-to-combo Big Attack button!
  const atkBtn = document.getElementById('nb-attack');
  if (atkBtn) {
    atkBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      atkBtn.classList.add('pressed');
      atkBtn.setPointerCapture(e.pointerId);
      duelEngine?.setTouchAttackHeld(true);
    });
    const endAtk = () => {
      atkBtn.classList.remove('pressed');
      duelEngine?.setTouchAttackHeld(false);
    };
    atkBtn.addEventListener('pointerup', endAtk);
    atkBtn.addEventListener('pointercancel', endAtk);
  }

  // TRUE NARUTO MOBILE SKILL-SLIDE-TO-ATTACK & SKILL1<->SKILL2 FUSION GESTURE!
  const sk1Btn = document.getElementById('nb-sk1');
  const sk2Btn = document.getElementById('nb-sk2');
  appEl.querySelectorAll<HTMLButtonElement>('[data-slide-skill]').forEach((btn) => {
    const skillKey = btn.dataset.slideSkill as 'skill1' | 'skill2';
    const otherSkillBtn = skillKey === 'skill1' ? sk2Btn : sk1Btn;
    let activePid: number | null = null;
    let fired = false;

    const cleanup = () => {
      activePid = null;
      btn.classList.remove('pressed', 'sliding-armed');
      atkBtn?.classList.remove('slide-target');
      otherSkillBtn?.classList.remove('combo-slide-target');
    };

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (activePid !== null) return;
      activePid = e.pointerId;
      fired = false;
      btn.classList.add('pressed', 'sliding-armed');
      atkBtn?.classList.add('slide-target');
      if (btn.classList.contains('combo-ready') && otherSkillBtn) {
        otherSkillBtn.classList.add('combo-slide-target');
      }
      btn.setPointerCapture(e.pointerId);
    });

    btn.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activePid || fired) return;
      e.preventDefault();
      if (pointInsideEl(atkBtn, e.clientX, e.clientY, 14)) {
        fired = true;
        duelEngine?.triggerMobileOrClickAction(skillKey === 'skill1' ? 'skill1_slide' : 'skill2_slide');
        cleanup();
      } else if (pointInsideEl(otherSkillBtn, e.clientX, e.clientY, 14)) {
        fired = true;
        duelEngine?.triggerMobileOrClickAction('combo_skill');
        cleanup();
      }
    });

    btn.addEventListener('pointerup', (e) => {
      if (e.pointerId !== activePid) return;
      if (!fired) {
        fired = true;
        duelEngine?.triggerMobileOrClickAction(skillKey);
      }
      cleanup();
    });

    btn.addEventListener('pointercancel', (e) => {
      if (e.pointerId === activePid) cleanup();
    });
  });

  // Instant zero-delay circular combo/scroll/sub/summon/gum/dash/ult buttons!
  appEl.querySelectorAll<HTMLButtonElement>('[data-touch-act]').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.classList.add('pressed');
      const act = btn.dataset.touchAct as
        | 'combo_skill'
        | 'scroll'
        | 'summon'
        | 'sub'
        | 'ult'
        | 'gum'
        | 'dash';
      duelEngine?.triggerMobileOrClickAction(act);
    });
    const clearPress = () => btn.classList.remove('pressed');
    btn.addEventListener('pointerup', clearPress);
    btn.addEventListener('pointercancel', clearPress);
  });
}

function updateBattleHUD(snap: BattleHUDSnapshot): void {
  const set = (id: string, text: string) => {
    const el = document.getElementById(id);
    if (el && el.textContent !== text) el.textContent = text;
  };
  const setW = (id: string, pct: number) => {
    const el = document.getElementById(id);
    if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  };

  // Toggle match-ended class so touch overlay fades & yields all touches cleanly to end screen!
  document.getElementById('battle-shell')?.classList.toggle('match-ended', snap.phase === 'match_over');

  const isPractice = Boolean(snap.practice);
  const timerEl = document.getElementById('hud-timer');
  if (timerEl) {
    timerEl.textContent = isPractice ? '∞' : String(snap.timer);
    timerEl.classList.toggle('urgent', !isPractice && snap.timer <= 10);
  }
  set(
    'hud-round',
    isPractice
      ? '🥋 练习场 · 无限练招'
      : snap.arcade
        ? `🏆 车轮第 ${snap.arcade.streak + 1} 战 · ${snap.arcade.aiLabel}`
        : snap.chaos
          ? `🎲 盲盒第 ${snap.round} 局 · BO3`
          : `第 ${snap.round} 回合 · 3猫接力`,
  );
  set(
    'hud-arena',
    state.mode === 'online' && net.rttMs > 0
      ? `${snap.arena.name} · ${net.isCloudRelay ? '☁' : '📶'}${net.rttMs}ms`
      : snap.arena.name,
  );

  if (snap.arcade && snap.arcade.streak > records.bestArcadeStreak) {
    records.bestArcadeStreak = snap.arcade.streak;
    saveRecords(records);
  }
  if (snap.phase === 'match_over') {
    const sig = `${snap.round}_${snap.statsP1.damageDealt}_${snap.statsP2.damageDealt}_${snap.winner}`;
    if (sig !== lastRecordedMatchSig) {
      lastRecordedMatchSig = sig;
      if (snap.winner === 1) {
        records.totalWins += 1;
        saveRecords(records);
      }
    }
  }

  if (snap.practice) {
    const statEl = document.getElementById('prac-combo-stat');
    if (statEl) {
      const dmg = snap.practice.comboDamage > 0 ? snap.practice.comboDamage : snap.practice.lastComboDamage;
      const hits =
        snap.practice.comboDamage > 0
          ? Math.max(snap.p1.comboCount, snap.practice.lastComboHits)
          : snap.practice.lastComboHits;
      statEl.textContent = `连招: ${hits}连 · 总伤 ${dmg}`;
    }
    const moveEl = document.getElementById('prac-movelist');
    const moveSig = `${snap.p1.breed.id}_${snap.p1.scroll.id}`;
    if (moveEl && moveEl.dataset.breedId !== moveSig) {
      moveEl.dataset.breedId = moveSig;
      const moves = PA_MOVE_NAMES[snap.p1.breed.id] ?? ['1A', '2A', '3A', '4A', '5A'];
      moveEl.innerHTML = `<strong>${moves.length}A稳连：</strong>${moves.join('→')} | <strong>滑普攻(K→J/L→J)：</strong>${snap.p1.breed.skill1.slideName ?? ''} / ${snap.p1.breed.skill2.slideName ?? ''} | <strong>🔥技能互滑/K+L组合技：</strong>${snap.p1.breed.comboSkillName}`;
      const atkNameEl = document.querySelector('#btn-atk .skill-name');
      const atkCdEl = document.querySelector('#btn-atk .skill-cd-label');
      if (atkNameEl) atkNameEl.textContent = `稳连${moves.length}A`;
      if (atkCdEl) atkCdEl.textContent = `1A~${moves.length}A`;
    }
  }

  const envBar = document.getElementById('battle-env-bar');
  const envSig = `${snap.arena.id}_${snap.arcade ? snap.arcade.streak : ''}_${snap.chaos ? '1' : '0'}`;
  if (envBar && envBar.dataset.arenaId !== envSig) {
    envBar.dataset.arenaId = envSig;
    const modeChip = snap.arcade
      ? `<span class="env-badge buff" style="background:#fef3c7;color:#92400e;">🏆 连胜 x${snap.arcade.streak} (最高 ${records.bestArcadeStreak}) · ${snap.arcade.perkText}</span>`
      : snap.chaos
        ? `<span class="env-badge buff" style="background:#ede9fe;color:#5b21b6;">🎲 盲盒大乱斗：技能CD-31% · 攒豆×1.8 · 随机全场景空投！</span>`
        : '';
    envBar.innerHTML = `
      ${modeChip}
      <span class="env-badge buff">▲ ${snap.arena.buff.name}：${snap.arena.buff.desc}</span>
      <span class="env-badge debuff">▼ ${snap.arena.debuff.name}：${snap.arena.debuff.desc}</span>
    `;
  }

  // Sync P1 & P2 HUD bars + 3-Cat Squad Relay Pips!
  ([
    ['p1', snap.p1],
    ['p2', snap.p2],
  ] as const).forEach(([prefix, f]) => {
    set(`${prefix}-name`, f.name);
    set(`${prefix}-breed`, `${f.breedName} · ${f.scroll.icon}${f.scroll.shortName.replace('秘卷·', '')}`);
    set(`${prefix}-hp-num`, `${f.hp} / ${f.maxHp}`);
    setW(`${prefix}-hp-fill`, (f.hp / f.maxHp) * 100);
    setW(`${prefix}-hp-trail`, (f.trailHp / f.maxHp) * 100);
    setW(`${prefix}-sta-fill`, (f.stamina / f.maxStamina) * 100);

    const pCanvas = document.getElementById(`${prefix}-portrait`) as HTMLCanvasElement | null;
    if (pCanvas) {
      const pSig = `${f.breed.id}_${f.state}_${f.appearance.primaryColor}_${f.appearance.accessory}`;
      if (pCanvas.dataset.sig !== pSig) {
        pCanvas.dataset.sig = pSig;
        const pCtx = pCanvas.getContext('2d');
        if (pCtx) {
          drawCatPortrait(
            pCtx,
            f.appearance,
            60,
            prefix === 'p1' ? 1 : -1,
            f.state,
            f.state === 'ko',
            performance.now() / 1000,
          );
        }
      }
    }

    const subPill = document.getElementById(`${prefix}-sub-pill`);
    if (subPill) {
      if (f.cdSub > 0.05) {
        subPill.classList.add('cooling');
        subPill.textContent = `替身 ${f.cdSub.toFixed(1)}s`;
      } else if (f.chakra < 1) {
        subPill.classList.add('cooling');
        subPill.textContent = '替身缺豆';
      } else {
        subPill.classList.remove('cooling');
        subPill.textContent = '替身就绪';
      }
    }

    const pipsEl = document.getElementById(`${prefix}-squad-pips`);
    if (pipsEl && !isPractice && !snap.arcade && !snap.chaos) {
      const pipSig = `${f.activeSquadIdx}_${f.squadBreeds.join(',')}`;
      if (pipsEl.dataset.sig !== pipSig) {
        pipsEl.dataset.sig = pipSig;
        pipsEl.innerHTML = f.squadBreeds
          .map((bid, idx) => {
            const cls = idx === f.activeSquadIdx ? 'active' : idx < f.activeSquadIdx ? 'spent' : '';
            const nm = getBreed(bid).name;
            const icon = ['①', '②', '③'][idx] ?? String(idx + 1);
            return `<span class="hud-squad-pip ${cls}" title="第${idx + 1}局：${nm}">${icon}</span>`;
          })
          .join('');
      }
    }

    const sumPipsEl = document.getElementById(`${prefix}-sum-pips`);
    if (sumPipsEl) {
      if (isPractice) {
        sumPipsEl.innerHTML = '';
      } else {
        const sSig = `${f.summonsUsed}_${f.summonQueue.join(',')}`;
        if (sumPipsEl.dataset.sig !== sSig) {
          sumPipsEl.dataset.sig = sSig;
          sumPipsEl.innerHTML = f.summonQueue
            .map((sid, idx) => {
              const spent = idx < f.summonsUsed;
              const nextUp = idx === f.summonsUsed;
              const ico = summonIcon(sid).trim();
              const nm = getSummon(sid).shortName;
              return `<span class="hud-sum-pip ${spent ? 'spent' : nextUp ? 'next' : ''}" title="共用通灵${idx + 1}：${nm}${spent ? ' (已用)' : ''}">${ico}</span>`;
            })
            .join('');
        }
      }
    }

    const statusEl = document.getElementById(`${prefix}-status`);
    if (statusEl) {
      statusEl.style.display = f.statusTag ? 'inline-block' : 'none';
      statusEl.textContent = f.statusTag;
    }

    for (let s = 1; s <= 2; s++) {
      document.getElementById(`${prefix}-star-${s}`)?.classList.toggle('won', f.wins >= s);
    }
    for (let c = 0; c < 4; c++) {
      document.getElementById(`${prefix}-ck-${c}`)?.classList.toggle('full', f.chakra >= c + 1);
    }

    const comboEl = document.getElementById(`${prefix}-combo`);
    if (comboEl) {
      if (f.comboCount >= 2) {
        comboEl.style.display = 'block';
        comboEl.textContent = `${f.comboCount} 连挠!`;
      } else {
        comboEl.style.display = 'none';
      }
    }
  });

  // Skill dock & Naruto Mobile Touch controls mirror YOUR fighter!
  const me = state.mode === 'online' && net.role === 'guest' ? snap.p2 : snap.p1;
  const sumRemain = Math.max(0, me.summonsTotal - me.summonsUsed);
  const sumExhausted = !isPractice && sumRemain <= 0;
  const sumNum = ['①', '②', '③'][me.summonIdx % 3] ?? '①';
  set('lbl-sk1', me.breed.skill1.shortName);
  set('lbl-sk2', me.breed.skill2.shortName);
  set('lbl-scroll', `${me.scroll.icon}${me.scroll.shortName.replace('秘卷·', '')}`);
  set('lbl-sum', sumExhausted ? '通灵耗尽' : `${sumNum}${me.summon.shortName}`);
  set('lbl-ult', me.breed.ultimate.shortName);

  set('nbl-sk1', me.breed.skill1.shortName);
  set('nbl-sk2', me.breed.skill2.shortName);
  set('nbl-scroll', me.scroll.shortName.replace('秘卷·', ''));
  set('nbl-sum', sumExhausted ? '通灵0/3' : `${sumNum}${me.summon.shortName.slice(0, 2)}`);
  set('nbl-ult', me.breed.ultimate.shortName);

  const syncSkill = (btnId: string, cdId: string, cd: number, readyText: string) => {
    const btn = document.getElementById(btnId);
    const lbl = document.getElementById(cdId);
    if (!btn || !lbl) return;
    if (cd > 0.05) {
      btn.classList.add('on-cd');
      lbl.textContent = `${cd.toFixed(1)}s`;
    } else {
      btn.classList.remove('on-cd');
      lbl.textContent = readyText;
    }
  };

  syncSkill('btn-sk1', 'cd-sk1', me.cdSkill1, me.comboSkillReady ? '🔥K+L合击' : '滑J变招');
  syncSkill('btn-sk2', 'cd-sk2', me.cdSkill2, me.comboSkillReady ? '🔥K+L合击' : '滑J变招');
  syncSkill('nb-sk1', 'nbcd-sk1', me.cdSkill1, me.comboSkillReady ? '🔥互滑' : '滑A变招');
  syncSkill('nb-sk2', 'nbcd-sk2', me.cdSkill2, me.comboSkillReady ? '🔥互滑' : '滑A变招');

  // Highlight Skill 1 & Skill 2 with golden combo-ready rim when Skill-Slide-to-Skill Fusion Combo is available!
  ['btn-sk1', 'btn-sk2', 'nb-sk1', 'nb-sk2'].forEach((id) => {
    document.getElementById(id)?.classList.toggle('combo-ready', me.comboSkillReady);
  });

  syncSkill('btn-scroll', 'cd-scroll', me.cdScroll, '秘卷就绪');
  syncSkill('nb-scroll', 'nbcd-scroll', me.cdScroll, '就绪');

  const syncSub = (btnId: string, lblId: string, readyTxt: string) => {
    const subBtn = document.getElementById(btnId);
    const subLbl = document.getElementById(lblId);
    if (!subBtn || !subLbl) return;
    if (me.cdSub > 0.05) {
      subBtn.classList.add('on-cd');
      subLbl.textContent = `${me.cdSub.toFixed(1)}s`;
    } else if (me.chakra < 1) {
      subBtn.classList.add('on-cd');
      subLbl.textContent = '缺1豆';
    } else {
      subBtn.classList.remove('on-cd');
      subLbl.textContent = readyTxt;
    }
  };
  syncSub('btn-sub', 'cd-sub', '可替身');
  syncSub('nb-sub', 'nbcd-sub', '-1豆');

  // Shared 3-Summon Team Pool button state!
  const syncSummonBtn = (btnId: string, lblId: string, compact: boolean) => {
    const btn = document.getElementById(btnId);
    const lbl = document.getElementById(lblId);
    if (!btn || !lbl) return;
    if (sumExhausted) {
      btn.classList.add('on-cd');
      lbl.textContent = compact ? '已用完' : '全队 0/3';
    } else if (me.cdSummon > 0.05) {
      btn.classList.add('on-cd');
      lbl.textContent = `${me.cdSummon.toFixed(1)}s`;
    } else {
      btn.classList.remove('on-cd');
      lbl.textContent = isPractice ? '∞ 练习' : compact ? `剩${sumRemain}/3` : `全队剩${sumRemain}/3`;
    }
  };
  syncSummonBtn('btn-sum', 'cd-sum', false);
  syncSummonBtn('nb-sum', 'nbcd-sum', true);

  syncSkill('btn-gum', 'cd-gum', me.cdGum, '嚼一嚼回血');
  syncSkill('btn-dash', 'cd-dash', me.cdDash, '躲大运');
  syncSkill('nb-gum', 'nbcd-gum', me.cdGum, '回血');
  syncSkill('nb-dash', 'nbcd-dash', me.cdDash, '闪避');

  const syncUlt = (btnId: string, lblId: string) => {
    const ultBtn = document.getElementById(btnId);
    const ultLbl = document.getElementById(lblId);
    if (!ultBtn || !ultLbl) return;
    const ready = me.chakra >= 4;
    ultBtn.classList.toggle('ready-ult', ready);
    ultBtn.classList.toggle('on-cd', !ready);
    ultLbl.textContent = ready ? '🔥可放!' : `${Math.floor(me.chakra)}/4豆`;
  };
  syncUlt('btn-ult', 'cd-ult');
  syncUlt('nb-ult', 'nbcd-ult');

  // 2P PvP mode compact P2 skill status strip
  const p2Dock = document.getElementById('p2-mini-dock');
  if (p2Dock) {
    const p2 = snap.p2;
    const fmt = (cd: number, label: string) => (cd > 0.05 ? `${label}:${cd.toFixed(1)}s` : `${label}:就绪`);
    const p2Rem = Math.max(0, p2.summonsTotal - p2.summonsUsed);
    p2Dock.innerHTML = `
      <span style="color:var(--p2);font-weight:900;">P2 状态：</span>
      <span>[2]${fmt(p2.cdSkill1, p2.breed.skill1.shortName)}</span>
      <span>[3]${fmt(p2.cdSkill2, p2.breed.skill2.shortName)}</span>
      <span>[2+3]${p2.comboSkillReady ? '🔥组合技:可合击' : '组合技:CD'}</span>
      <span>[4]${fmt(p2.cdScroll, p2.scroll.shortName.replace('秘卷·', ''))}</span>
      <span>[6]共用通灵:${p2Rem > 0 ? `${p2.summon.shortName}(剩${p2Rem}/3)` : '已用完'}</span>
      <span>[8]奥义:${Math.floor(p2.chakra)}/4豆</span>
    `;
  }

  // Fallback inter-round picker if pick_next is ever entered
  const pickOverlay = document.getElementById('pick-next-overlay');
  if (pickOverlay) {
    if (snap.phase === 'pick_next') {
      if (!nextPickDraft || nextPickDraft.roundKey !== snap.round) {
        const nextP1Breed = BREEDS.find((b) => !snap.usedBreedsP1.includes(b.id))?.id ?? BREEDS[0].id;
        const unusedP2 = BREEDS.filter((b) => !snap.usedBreedsP2.includes(b.id));
        const nextP2Breed =
          unusedP2.length > 0 ? unusedP2[Math.floor(Math.random() * unusedP2.length)].id : BREEDS[0].id;
        const nextP2Summon =
          state.mode === 'ai'
            ? SUMMONS[Math.floor(Math.random() * SUMMONS.length)].id
            : state.squadP2.summons[0];

        nextPickDraft = {
          roundKey: snap.round,
          p1BreedId: nextP1Breed,
          p1SummonId: state.squadP1.summons[0],
          p1KeepLook: false,
          p2BreedId: nextP2Breed,
          p2SummonId: nextP2Summon,
          p2KeepLook: false,
        };
        renderPickNextModal(pickOverlay, snap);
      }
      pickOverlay.style.display = 'flex';
    } else {
      pickOverlay.style.display = 'none';
      nextPickDraft = null;
    }
  }

  // Center banner, Match Over buttons (ABOVE report!), and Scrollable Report!
  const banner = document.getElementById('center-banner');
  const actions = document.getElementById('match-over-actions');
  const reportBox = document.getElementById('match-report-box');
  if (banner) {
    if (snap.bannerText && snap.phase !== 'pick_next') {
      const wasInteractive = banner.classList.contains('interactive');
      banner.style.display = 'flex';
      banner.classList.toggle('interactive', snap.phase === 'match_over');
      if (snap.phase === 'match_over' && !wasInteractive) {
        banner.scrollTop = 0;
      }
      set('banner-main', snap.bannerText);
      set('banner-sub', snap.bannerSub);
      if (actions) {
        actions.style.display = snap.phase === 'match_over' ? 'flex' : 'none';
      }
      if (reportBox) {
        if (snap.phase === 'match_over') {
          reportBox.style.display = 'block';
          reportBox.innerHTML = renderMatchReport(snap);
        } else {
          reportBox.style.display = 'none';
        }
      }
    } else {
      banner.style.display = 'none';
      banner.classList.remove('interactive');
    }
  }
}

function awardTitle(st: MatchPlayerStats, isWinner: boolean): string {
  if (st.summonHits >= 2) return '🚛 异世界专车司机';
  if (st.gumHealed >= 600) return '🫧 口香糖回血怪';
  if (st.gumSplats >= 1) return '🤡 口香糖糊脸受害者';
  if (st.dingDongCount >= 2) return '❄ 冰柜常驻叮咚基';
  if (st.beansFarmed >= 8) return '⚡ 决斗场蹭豆宗师';
  if (st.maxCombo >= 9) return '🐾 稳连不掉体术宗师';
  if (st.subsUsed >= 3) return '📦 纸箱替身魔术师';
  return isWinner ? '🏆 吴斗赛新科猫王' : '🐱 虽败犹荣小猫咪';
}

function renderMatchReport(snap: BattleHUDSnapshot): string {
  const col = (title: string, color: string, st: MatchPlayerStats, won: boolean) => `
    <div class="report-col">
      <div style="font-size:13px;font-weight:900;color:${color};margin-bottom:3px;">${escapeHtml(title)} ${won ? '👑' : ''}</div>
      <div>总伤害：<strong>${st.damageDealt}</strong> · 最高连击：<strong>${st.maxCombo}</strong></div>
      <div>蹭豆：<strong>${st.beansFarmed} 次</strong> · 替身：<strong>${st.subsUsed} 次</strong></div>
      <div>通灵命中：<strong>${st.summonHits} 次</strong> · 回血：<strong>+${st.gumHealed}</strong></div>
      <div>叮咚基：<strong>${st.dingDongCount} 次</strong> · 糊脸：<strong>${st.gumSplats} 次</strong></div>
      <span class="award-chip">${awardTitle(st, won)}</span>
    </div>
  `;
  return `
    <div style="font-size:13px;font-weight:900;">📊 吴斗赛 · 终场战报与整活称号</div>
    <div class="report-grid">
      ${col(`P1 · ${snap.p1.name}`, 'var(--p1)', snap.statsP1, snap.winner === 1)}
      ${col(`${state.mode === 'ai' ? 'AI' : 'P2'} · ${snap.p2.name}`, 'var(--p2)', snap.statsP2, snap.winner === 2)}
    </div>
  `;
}

function renderPickNextModal(container: HTMLElement, snap: BattleHUDSnapshot): void {
  if (!nextPickDraft) return;
  const draft = nextPickDraft;
  const nextRound = snap.round + 1;
  const p1Lead = state.squadP1.cats[0];
  const p2Lead = state.squadP2.cats[0];

  container.innerHTML = `
    <div class="pick-next-card">
      <div class="pick-next-head">
        <div>
          <h2 class="pick-next-title">⚔ 第 ${nextRound} 回合 · 换猫登场！(当前比分 ${snap.p1.wins} : ${snap.p2.wins})</h2>
        </div>
      </div>
      <div class="pick-next-footer">
        <button id="btn-confirm-next-round" class="start-fight-btn">🔥 确认出战，第 ${nextRound} 回合开打！</button>
      </div>
    </div>
  `;

  container.querySelector('#btn-confirm-next-round')?.addEventListener('click', () => {
    const b1 = getBreed(draft.p1BreedId);
    const b2 = getBreed(draft.p2BreedId);
    const nextP1: FighterLoadout = {
      breedId: b1.id,
      patchId: p1Lead.patchId,
      summonId: draft.p1SummonId,
      scrollId: p1Lead.scrollId,
      appearance: cloneAppearance(b1.defaultAppearance),
      customName: b1.title,
    };
    const nextP2: FighterLoadout = {
      breedId: b2.id,
      patchId: p2Lead.patchId,
      summonId: draft.p2SummonId,
      scrollId: p2Lead.scrollId,
      appearance: cloneAppearance(b2.defaultAppearance),
      customName: b2.title,
    };
    duelEngine?.confirmNextRoundLoadouts(nextP1, nextP2);
  });
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Auto-join friend's room if opened via ?room=XXXX invite link!
const initialRoom = new URLSearchParams(location.search).get('room')?.replace(/\D/g, '').slice(0, 4);
if (initialRoom && initialRoom.length === 4) {
  state.mode = 'online';
  state.roomInput = initialRoom;
  render();
  void net.joinRoom(initialRoom).catch((err: Error) => {
    state.onlineError = err.message;
    render();
  });
} else {
  render();
}
