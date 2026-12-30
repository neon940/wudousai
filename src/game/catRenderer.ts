import type { BreedId, CatAppearance, GrabKind } from './types';

export interface CatPose {
  facing: 1 | -1;
  time: number;
  state:
    | 'idle'
    | 'run'
    | 'attack'
    | 'skill'
    | 'ultimate'
    | 'hurt'
    | 'stun'
    | 'bitten'
    | 'chewing'
    | 'panting'
    | 'knockdown'
    | 'ko'
    | 'victory';
  animPhase: number;
  breedId?: BreedId; // Each of the 7 cats has its own bespoke 5-hit PA martial-arts choreography!
  comboStep?: number; // 1..5 distinct normal-attack choreography!
  scaleX?: number;
  scaleY?: number;
  liquid?: boolean;
  puffed?: boolean;
  airplaneEars?: boolean;
  hitFlash?: number;
  superArmor?: boolean;
  invuln?: boolean;
  overclock?: boolean; // OrangeBrain crit buff
  staticCharge?: number; // Ragdoll static 0..1
  inBox?: boolean; // Tabby box mode
  calicoSoul?: -1 | 0 | 1 | 2; // Calico tri-soul aura: 0 Orange ATK, 1 Black SPD, 2 White Shield
  coalHeat?: number; // Siamese 挖煤黑化 0..1 (gets visibly darker like a real Siamese in winter!)
  shadowStealth?: boolean; // Black Cat "Cat.render() == null" ghostly stealth with glowing eyes!
  catnipDizzy?: boolean; // High on Catnip Cloud (hearts & spirals!)
  parryStance?: boolean; // Glowing emerald hex guard-counter barrier!
  grabbed?: boolean; // Grab lock indicator!
  grabKind?: GrabKind; // Distinct restraint visual per grab type!
  grabProgress?: number; // 0..1 remaining Grab Hold animation progress!
  frozenIce?: boolean; // Frozen solid in ice by Frost Scroll!
  castColor?: string; // Crisp startup cast-ring glow so skill releases are 100% readable!
  pancake?: boolean; // Flattened into a hilarious flat Cat Pancake (猫饼) by Dayun Truck!
  whirled?: number; // Spinning wildly in Big Dog's Bruce Tornado head-thrash (布鲁斯大旋风)!
  boxTrapped?: boolean; // Giant parcel box jammed on head by Box Drop summon!
  laserHypno?: boolean; // Huge dilated obsessed eyes chasing laser dot!
  stiffDingDongJi?: boolean; // Rigid stiff KO "叮咚基" posture!
  winterIceBlock?: boolean; // Winter snow giant crystal ice block around 叮咚基!
  gumBubble?: number; // 0..1 growing pink bubblegum balloon while chewing to heal!
  gumSplat?: boolean; // Pink bubblegum splattered on face if interrupted!
}

const INK = '#1D1815';

function bodyMetrics(bodyType: CatAppearance['bodyType']) {
  switch (bodyType) {
    case 'chubby':
      return { bw: 36, bh: 28, legH: 13, headR: 22, headX: 22, headY: -22 };
    case 'long':
      return { bw: 38, bh: 18, legH: 17, headR: 19, headX: 28, headY: -18 };
    case 'munchkin':
      return { bw: 32, bh: 22, legH: 7, headR: 21, headX: 22, headY: -15 };
    case 'giant':
      return { bw: 39, bh: 25, legH: 17, headR: 21.5, headX: 28, headY: -22 };
    default:
      return { bw: 32, bh: 22, legH: 15, headR: 20, headX: 23, headY: -21 };
  }
}

export function drawCat(
  ctx: CanvasRenderingContext2D,
  appearance: CatAppearance,
  x: number,
  y: number,
  scale: number,
  pose: CatPose,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Blink flicker when invulnerable OR ghostly dark stealth for Black Cat!
  if (pose.shadowStealth) {
    ctx.globalAlpha = 0.28;
  } else if (pose.invuln && Math.floor(pose.time * 24) % 2 === 0) {
    ctx.globalAlpha = 0.55;
  }

  const m = bodyMetrics(appearance.bodyType);
  const liquid = Boolean(pose.liquid);

  // Subtle idle breathing / squash-stretch
  let sx = (pose.scaleX ?? 1) * scale;
  let sy = (pose.scaleY ?? 1) * scale;
  if (pose.pancake) {
    // Squashed paper-flat into a comical Cat Pancake (大运压成猫饼!)
    sx *= 1.62;
    sy *= 0.34;
  } else if (liquid) {
    sx *= 1.32;
    sy *= 0.56;
  } else if (pose.state === 'idle') {
    const breath = Math.sin(pose.time * 4.5) * 0.03;
    sx *= 1 - breath * 0.5;
    sy *= 1 + breath;
  } else if (pose.state === 'panting') {
    const pant = Math.sin(pose.time * 11) * 0.06;
    sx *= 1.12 + pant;
    sy *= 0.78 - pant;
  } else if (pose.state === 'chewing') {
    const chew = Math.sin(pose.time * 15) * 0.05;
    sx *= 1 + chew;
    sy *= 1 - chew * 0.6;
  } else if (pose.state === 'knockdown') {
    sx *= 1.18;
    sy *= 0.68;
  } else if (pose.state === 'ko' || pose.stiffDingDongJi) {
    // Hilarious stiff rigid upside-down / board-stiff "叮咚基" KO posture!
    ctx.translate(0, -24 * scale);
    ctx.rotate(pose.facing * -2.85);
    ctx.translate(0, 14 * scale);
  }

  // Bruce Tornado head-thrash spin when bitten by Big Dog!
  if ((pose.whirled ?? 0) > 0) {
    ctx.translate(Math.sin(pose.time * 34) * 28 * scale, -26 * scale);
    ctx.rotate(Math.sin(pose.time * 28) * 1.15);
    ctx.translate(0, 22 * scale);
  }

  // True Grab struggling animation tailored per restraint kind!
  if (pose.grabbed) {
    if (pose.grabKind === 'water_bubble') {
      ctx.translate(Math.sin(pose.time * 8) * 3.5 * scale, -12 * scale + Math.sin(pose.time * 10) * 5 * scale);
      ctx.rotate(Math.sin(pose.time * 6) * 0.14);
    } else if (pose.grabKind === 'suplex') {
      ctx.translate(0, -14 * scale);
      ctx.rotate(pose.facing * (-0.9 + Math.sin(pose.time * 24) * 0.35));
    } else if (pose.grabKind === 'vine_bind') {
      ctx.translate(Math.sin(pose.time * 40) * 2.5 * scale, 0);
      ctx.rotate(Math.sin(pose.time * 26) * 0.08);
    } else if (pose.grabKind === 'pharaoh_coffin') {
      ctx.translate(Math.sin(pose.time * 44) * 2.8 * scale, -2 * scale);
      ctx.rotate(Math.sin(pose.time * 24) * 0.06);
    } else {
      ctx.translate(Math.sin(pose.time * 52) * 5.5 * scale, -10 * scale);
      ctx.rotate(Math.sin(pose.time * 38) * 0.22);
    }
  }

  // Bespoke 4A/5A/6A Normal Attack choreography per Cat Breed (12 distinct martial-arts sets)!
  const atkStep = pose.state === 'attack' ? (pose.comboStep ?? 1) : 0;
  const atkBreed = pose.breedId ?? 'tabby';
  const atkSwing = Math.sin(Math.min(1, pose.animPhase) * Math.PI);
  if (atkStep > 0) {
    if (atkBreed === 'orange') {
      // 🍊 大橘重装 (4A): 1A橘座直掌 -> 2A肥肚顶撞 -> 3A泰山坐地震 -> 4A烈焰滚砸!
      if (atkStep === 1) {
        ctx.translate(pose.facing * atkSwing * 11 * scale, 0);
        ctx.rotate(pose.facing * atkSwing * 0.16);
      } else if (atkStep === 2) {
        ctx.translate(pose.facing * atkSwing * 19 * scale, -atkSwing * 4 * scale);
        sx *= 1 + atkSwing * 0.28;
        sy *= 1 + atkSwing * 0.14;
        ctx.rotate(pose.facing * -0.22 * atkSwing);
      } else if (atkStep === 3) {
        ctx.translate(0, -Math.sin(pose.animPhase * Math.PI) * 28 * scale);
        sx *= 1 + atkSwing * 0.3;
        sy *= 1 - atkSwing * 0.24;
      } else {
        // 4A Flaming Orange Barrel Roll Slam!
        ctx.translate(pose.facing * atkSwing * 18 * scale, -22 * scale);
        ctx.rotate(pose.facing * pose.animPhase * Math.PI * 2);
        ctx.translate(0, 22 * scale);
        sx *= 1.24;
        sy *= 0.88;
      }
    } else if (atkBreed === 'cow') {
      // 🐄 疯批奶牛 (6A): 1A极速左爪 -> 2A抽风右抓 -> 3A电光连挠 -> 4A3AM雷陀螺 -> 5A瞬步穿背 -> 6A午夜雷劈!
      if (atkStep === 1) {
        ctx.translate(pose.facing * atkSwing * 14 * scale, 0);
        ctx.rotate(pose.facing * 0.18);
      } else if (atkStep === 2) {
        ctx.translate(pose.facing * atkSwing * 16 * scale, -atkSwing * 6 * scale);
        ctx.rotate(pose.facing * -0.18);
      } else if (atkStep === 3) {
        ctx.translate(pose.facing * (10 + Math.sin(pose.time * 58) * 6) * scale, -atkSwing * 8 * scale);
        ctx.rotate(pose.facing * (-0.18 + Math.sin(pose.time * 50) * 0.25));
      } else if (atkStep === 4) {
        // Frantic 720° 3AM Thunder Beyblade!
        ctx.translate(0, -14 * scale);
        const spin = Math.cos(pose.animPhase * Math.PI * 4);
        sx *= Math.abs(spin) < 0.25 ? 0.25 : Math.abs(spin);
        if (spin < 0) sx = -sx;
      } else if (atkStep === 5) {
        // Flicker backstab slash!
        ctx.translate(pose.facing * atkSwing * 20 * scale, -10 * scale);
        ctx.rotate(pose.facing * -0.45);
      } else {
        // 6A Overhead Midnight Thunder Cleave!
        ctx.translate(pose.facing * atkSwing * 22 * scale, -atkSwing * 18 * scale);
        ctx.rotate(pose.facing * (-0.75 + pose.animPhase * 1.48));
      }
    } else if (atkBreed === 'mainecoon') {
      // 🦁 缅因巨兽 (4A): 1A霸王长爪 -> 2A反手裂空 -> 3A巨尾扫地砸 -> 4A百兽裂地劈!
      if (atkStep === 1) {
        ctx.translate(pose.facing * atkSwing * 13 * scale, -4 * scale);
        ctx.rotate(pose.facing * 0.14);
      } else if (atkStep === 2) {
        ctx.translate(pose.facing * atkSwing * 17 * scale, -8 * scale);
        ctx.rotate(pose.facing * (-0.3 + pose.animPhase * 0.65));
      } else if (atkStep === 3) {
        ctx.translate(pose.facing * 8 * scale, -atkSwing * 16 * scale);
        ctx.rotate(pose.facing * (0.4 - pose.animPhase * 0.9));
      } else {
        ctx.translate(pose.facing * atkSwing * 20 * scale, -atkSwing * 22 * scale);
        sx *= 1.18;
        sy *= 1.12;
        ctx.rotate(pose.facing * (-0.55 + pose.animPhase * 1.08));
      }
    } else if (atkBreed === 'ragdoll') {
      // 🎀 布偶仙女 (5A): 1A仙女轻拍 -> 2A静电双爪 -> 3A芭蕾水环 -> 4A甩尾水弹 -> 5A浪花推掌!
      if (atkStep === 1) {
        ctx.translate(pose.facing * atkSwing * 8 * scale, -atkSwing * 4 * scale);
        ctx.rotate(pose.facing * -0.08);
      } else if (atkStep === 2) {
        ctx.translate(pose.facing * atkSwing * 11 * scale, -atkSwing * 7 * scale);
        ctx.rotate(pose.facing * 0.16);
      } else if (atkStep === 3) {
        ctx.translate(0, -atkSwing * 14 * scale);
        const twirl = Math.cos(pose.animPhase * Math.PI * 2);
        sx *= Math.abs(twirl) < 0.3 ? 0.3 : Math.abs(twirl);
        if (twirl < 0) sx = -sx;
      } else if (atkStep === 4) {
        // Forward tail-flick water orb (no recoil drift!)
        ctx.translate(pose.facing * atkSwing * 6 * scale, -atkSwing * 8 * scale);
        ctx.rotate(pose.facing * -0.18 * atkSwing);
      } else {
        ctx.translate(pose.facing * atkSwing * 10 * scale, -atkSwing * 12 * scale);
        sx *= 1 + atkSwing * 0.16;
        sy *= 1 + atkSwing * 0.16;
      }
    } else if (atkBreed === 'sphynx') {
      // 👽 无毛斯芬克斯 (5A): 1A圣蛇耳光 -> 2A流沙低扫 -> 3A黄金滑步 -> 4A荷鲁斯眼闪 -> 5A法老月牙刃!
      if (atkStep === 1) {
        ctx.translate(pose.facing * atkSwing * 12 * scale, 0);
        ctx.rotate(pose.facing * 0.15);
      } else if (atkStep === 2 || atkStep === 3) {
        ctx.translate(pose.facing * atkSwing * (atkStep === 3 ? 24 : 15) * scale, 4 * scale);
        sx *= 1.38;
        sy *= 0.52;
      } else if (atkStep === 4) {
        ctx.translate(0, -atkSwing * 16 * scale);
        ctx.rotate(pose.facing * -0.15);
      } else {
        ctx.translate(pose.facing * atkSwing * 20 * scale, -atkSwing * 12 * scale);
        ctx.rotate(pose.facing * (-0.5 + pose.animPhase * 1.1));
      }
    } else if (atkBreed === 'calico') {
      // 🪙 三花大姐头 (5A): 1A正手娇掌 -> 2A樱花反扇 -> 3A招财狂拍 -> 4A甩手铜钱 -> 5A空翻爆金币!
      if (atkStep === 1) {
        ctx.translate(pose.facing * atkSwing * 10 * scale, 0);
        ctx.rotate(pose.facing * 0.16);
      } else if (atkStep === 2) {
        ctx.translate(pose.facing * atkSwing * 13 * scale, -atkSwing * 5 * scale);
        ctx.rotate(pose.facing * -0.24 * atkSwing);
      } else if (atkStep === 3) {
        ctx.translate(pose.facing * 6 * scale, -Math.abs(Math.sin(pose.time * 36)) * 8 * scale);
        ctx.rotate(pose.facing * -0.18);
      } else if (atkStep === 4) {
        ctx.translate(pose.facing * atkSwing * 6 * scale, -atkSwing * 6 * scale);
        ctx.rotate(pose.facing * -0.18);
      } else {
        ctx.translate(pose.facing * atkSwing * 16 * scale, -26 * scale);
        ctx.rotate(pose.facing * (-0.3 - pose.animPhase * Math.PI * 1.85));
        ctx.translate(0, 22 * scale);
      }
    } else if (atkBreed === 'siamese') {
      // 🖤 挖煤暹罗 (5A): 1A黑爪冰刺 -> 2A话痨音吼 -> 3A冰霜旋踢 -> 4A挖煤飞扑 -> 5A极寒升龙爪!
      if (atkStep === 1) {
        ctx.translate(pose.facing * atkSwing * 13 * scale, 0);
        ctx.rotate(pose.facing * 0.16);
      } else if (atkStep === 2) {
        ctx.translate(pose.facing * atkSwing * 10 * scale, -Math.abs(Math.sin(pose.time * 40)) * 7 * scale);
        ctx.rotate(pose.facing * (-0.22 + atkSwing * 0.35));
      } else if (atkStep === 3) {
        ctx.translate(pose.facing * atkSwing * 8 * scale, -atkSwing * 12 * scale);
        const sp = Math.cos(pose.animPhase * Math.PI * 2);
        sx *= Math.abs(sp) < 0.28 ? 0.28 : Math.abs(sp);
        if (sp < 0) sx = -sx;
      } else if (atkStep === 4) {
        ctx.translate(pose.facing * atkSwing * 22 * scale, -atkSwing * 14 * scale);
        ctx.rotate(pose.facing * 0.3);
      } else {
        ctx.translate(pose.facing * atkSwing * 14 * scale, -atkSwing * 30 * scale);
        ctx.rotate(pose.facing * -0.58);
      }
    } else if (atkBreed === 'munchkin') {
      // 🐥 矮脚曼基康 (6A): 1A短手萌拳 -> 2A小脚连蹬 -> 3A彩虹陀螺 -> 4A巨鸭头槌 -> 5A星糖上顶 -> 6A雪球弹簧砸!
      if (atkStep === 1) {
        ctx.translate(pose.facing * atkSwing * 11 * scale, 2 * scale);
        ctx.rotate(pose.facing * 0.12);
      } else if (atkStep === 2) {
        ctx.translate(pose.facing * atkSwing * 14 * scale, -atkSwing * 9 * scale);
        ctx.rotate(pose.facing * -0.25);
      } else if (atkStep === 3) {
        ctx.translate(pose.facing * atkSwing * 12 * scale, 4 * scale);
        sy *= 0.72;
        const spin = Math.cos(pose.animPhase * Math.PI * 4);
        sx *= Math.abs(spin) < 0.28 ? 0.28 : Math.abs(spin);
        if (spin < 0) sx = -sx;
      } else if (atkStep === 4) {
        ctx.translate(pose.facing * atkSwing * 20 * scale, -atkSwing * 6 * scale);
        ctx.rotate(pose.facing * 0.38);
      } else if (atkStep === 5) {
        ctx.translate(pose.facing * atkSwing * 10 * scale, -atkSwing * 26 * scale);
        ctx.rotate(pose.facing * -0.45);
      } else {
        ctx.translate(pose.facing * atkSwing * 18 * scale, -22 * scale);
        ctx.rotate(pose.facing * pose.animPhase * Math.PI * 2);
        ctx.translate(0, 22 * scale);
      }
    } else if (atkBreed === 'blackcat') {
      // 🌑 无情黑猫 (5A): 1A暗影快爪 -> 2A残影十字 -> 3A鬼火分身 -> 4A夜煞凌空踢 -> 5A月下居合断!
      if (atkStep === 1) {
        ctx.translate(pose.facing * atkSwing * 15 * scale, 0);
        ctx.rotate(pose.facing * 0.22);
      } else if (atkStep === 2) {
        ctx.translate(pose.facing * atkSwing * 18 * scale, -atkSwing * 6 * scale);
        ctx.rotate(pose.facing * (-0.28 + pose.animPhase * 0.6));
      } else if (atkStep === 3) {
        ctx.translate(pose.facing * atkSwing * 14 * scale, -atkSwing * 10 * scale);
        const sp = Math.cos(pose.animPhase * Math.PI * 2);
        sx *= Math.abs(sp) < 0.3 ? 0.3 : Math.abs(sp);
        if (sp < 0) sx = -sx;
      } else if (atkStep === 4) {
        ctx.translate(pose.facing * atkSwing * 20 * scale, -atkSwing * 18 * scale);
        ctx.rotate(pose.facing * -0.46);
      } else {
        ctx.translate(pose.facing * atkSwing * 28 * scale, -atkSwing * 10 * scale);
        sx *= 1.24;
        sy *= 0.84;
        ctx.rotate(pose.facing * 0.3);
      }
    } else if (atkBreed === 'british') {
      // 🎩 英短胖爵 (4A): 1A绅士礼帽拳 -> 2A银壶横拍 -> 3A圆肚震击 -> 4A皇家骑士剑斩!
      if (atkStep === 1) {
        ctx.translate(pose.facing * atkSwing * 10 * scale, 0);
        ctx.rotate(pose.facing * 0.12);
      } else if (atkStep === 2) {
        ctx.translate(pose.facing * atkSwing * 16 * scale, -atkSwing * 4 * scale);
        ctx.rotate(pose.facing * -0.18);
      } else if (atkStep === 3) {
        ctx.translate(pose.facing * atkSwing * 16 * scale, -atkSwing * 6 * scale);
        sx *= 1 + atkSwing * 0.28;
        sy *= 1 + atkSwing * 0.12;
      } else {
        ctx.translate(pose.facing * atkSwing * 18 * scale, -atkSwing * 16 * scale);
        ctx.rotate(pose.facing * (-0.38 + pose.animPhase * 0.92));
      }
    } else if (atkBreed === 'bengal') {
      // 🐆 孟加拉豹猫 (6A): 1A豹影快爪 -> 2A双爪交叉撕 -> 3A丛林旋风尾 -> 4A荆棘短藤拉 -> 5A猎豹腾空扑 -> 6A猎王裂空斩!
      if (atkStep === 1) {
        ctx.translate(pose.facing * atkSwing * 14 * scale, -2 * scale);
        ctx.rotate(pose.facing * 0.18);
      } else if (atkStep === 2) {
        ctx.translate(pose.facing * atkSwing * 17 * scale, -atkSwing * 7 * scale);
        ctx.rotate(pose.facing * (-0.25 + pose.animPhase * 0.55));
      } else if (atkStep === 3) {
        ctx.translate(pose.facing * atkSwing * 10 * scale, -atkSwing * 12 * scale);
        const sp = Math.cos(pose.animPhase * Math.PI * 2);
        sx *= Math.abs(sp) < 0.28 ? 0.28 : Math.abs(sp);
        if (sp < 0) sx = -sx;
      } else if (atkStep === 4) {
        ctx.translate(pose.facing * atkSwing * 16 * scale, -atkSwing * 6 * scale);
        ctx.rotate(pose.facing * -0.18);
      } else if (atkStep === 5) {
        ctx.translate(pose.facing * atkSwing * 26 * scale, -atkSwing * 20 * scale);
        ctx.rotate(pose.facing * 0.34);
      } else {
        ctx.translate(pose.facing * atkSwing * 22 * scale, -atkSwing * 22 * scale);
        ctx.rotate(pose.facing * (-0.52 + pose.animPhase * 1.15));
      }
    } else {
      // 🐯 中华狸花 (5A): 1A咏春直拳 -> 2A寸劲双掌 -> 3A神龙摆尾 -> 4A兔子蹬鹰 -> 5A旋风飞踢!
      if (atkStep === 1) {
        ctx.translate(pose.facing * atkSwing * 8 * scale, 0);
        ctx.rotate(pose.facing * atkSwing * 0.14);
      } else if (atkStep === 2) {
        ctx.translate(pose.facing * atkSwing * 12 * scale, -atkSwing * 5 * scale);
        ctx.rotate(pose.facing * (-0.16 + atkSwing * 0.42));
      } else if (atkStep === 3) {
        ctx.translate(0, -atkSwing * 8 * scale);
        const spinFlip = Math.cos(pose.animPhase * Math.PI * 2);
        sx *= Math.abs(spinFlip) < 0.28 ? 0.28 : Math.abs(spinFlip);
        if (spinFlip < 0) sx = -sx;
      } else if (atkStep === 4) {
        ctx.translate(0, -28 * scale);
        ctx.rotate(pose.facing * (-0.5 - pose.animPhase * Math.PI * 1.65));
        ctx.translate(0, 24 * scale);
      } else {
        ctx.translate(pose.facing * atkSwing * 18 * scale, -18 * scale);
        ctx.rotate(pose.facing * -0.52);
        ctx.translate(0, 14 * scale);
      }
    }
  }

  ctx.scale(pose.facing * sx, sy);

  // Super armor golden aura (unmistakable Naruto-style golden霸体 glow!)
  if (pose.superArmor) {
    ctx.save();
    ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.96)';
    ctx.lineWidth = 4.5;
    ctx.shadowColor = '#F59E0B';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.ellipse(4, -24, m.bw + 18, m.bh + 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Skill startup cast halo ring (so players ALWAYS clearly see when a skill triggers!)
  if (pose.castColor && (pose.state === 'skill' || pose.state === 'ultimate')) {
    ctx.save();
    const expand = 0.6 + pose.animPhase * 0.85;
    ctx.globalAlpha = Math.max(0.18, 1 - pose.animPhase * 0.78);
    ctx.strokeStyle = pose.castColor;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(4, -20, (m.bw + 22) * expand, (m.bh + 18) * expand, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Emerald Guard/Parry Stance Hex Barrier!
  if (pose.parryStance) {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 4;
    ctx.shadowColor = '#34D399';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = pose.time * 2.5 + (k * Math.PI) / 3;
      const hx = 6 + Math.cos(a) * (m.bw + 22);
      const hy = -26 + Math.sin(a) * (m.bh + 22);
      if (k === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Soft aura behind grabbed target (typed by grabKind so every restraint feels distinct!)
  if (pose.grabbed) {
    ctx.save();
    if (pose.grabKind === 'vine_bind') {
      ctx.fillStyle = 'rgba(22, 163, 74, 0.22)';
      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, -4, m.bw + 24, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (pose.grabKind === 'water_bubble') {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.beginPath();
      ctx.arc(0, -24, m.bw + 24, 0, Math.PI * 2);
      ctx.fill();
    } else if (pose.grabKind === 'suplex') {
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 4.5;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(0, -24, m.bw + 22, pose.time * 9, pose.time * 9 + Math.PI * 1.4);
      ctx.stroke();
    } else if (pose.grabKind === 'pharaoh_coffin') {
      ctx.fillStyle = 'rgba(234, 179, 8, 0.22)';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, -4, m.bw + 22, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(168, 85, 247, 0.22)';
      ctx.strokeStyle = '#C084FC';
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.ellipse(2, -24, m.bw + 18, m.bh + 18, -pose.time * 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Overclock orange crit aura
  if (pose.overclock) {
    ctx.save();
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.ellipse(4, -22, m.bw + 13, m.bh + 15, pose.time * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Calico tri-soul aura ring (0=Orange ATK, 1=Black SPD, 2=White Gold Shield)
  if (pose.calicoSoul !== undefined && pose.calicoSoul >= 0) {
    ctx.save();
    const soulColor =
      pose.calicoSoul === 0 ? '#F97316' : pose.calicoSoul === 1 ? '#1E293B' : '#FACC15';
    ctx.strokeStyle = soulColor;
    ctx.lineWidth = 3;
    ctx.setLineDash(pose.calicoSoul === 1 ? [8, 5] : [4, 4]);
    ctx.beginPath();
    ctx.ellipse(2, -22, m.bw + 11, m.bh + 12, pose.time * (pose.calicoSoul === 1 ? 6 : 2.5), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Black Cat mystical emerald-violet shadow wisps!
  if (pose.breedId === 'blackcat' && pose.state !== 'ko') {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const a = pose.time * 3.4 + i * 2.1;
      const wx = Math.cos(a) * (m.bw + 8);
      const wy = -20 + Math.sin(a * 1.3) * (m.bh + 6);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(16, 185, 129, 0.72)' : 'rgba(124, 58, 237, 0.65)';
      ctx.beginPath();
      ctx.arc(wx, wy, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Ragdoll static aura sparks
  if ((pose.staticCharge ?? 0) > 0.35) {
    ctx.save();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    const sparks = pose.staticCharge! > 0.85 ? 5 : 2;
    for (let i = 0; i < sparks; i++) {
      const a = pose.time * 6 + i * 1.4;
      const rx = Math.cos(a) * (m.bw + 10);
      const ry = -24 + Math.sin(a) * (m.bh + 8);
      ctx.beginPath();
      ctx.moveTo(rx - 4, ry - 3);
      ctx.lineTo(rx + 2, ry);
      ctx.lineTo(rx - 2, ry + 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  // If Tabby jumped into a cardboard box!
  if (pose.inBox) {
    drawCardboardBox(ctx, 0, -4, 1.08);
    // Cute cat head peeking out top
    ctx.save();
    ctx.translate(0, -18);
    drawCatHead(ctx, appearance, 0, -24, m.headR * 0.95, pose);
    ctx.restore();
    ctx.restore();
    return;
  }

  const runCycle = pose.state === 'run' ? pose.time * 16 : 0;
  const bodyY = -m.legH - m.bh * 0.72;

  // 1. Tail + Bespoke PA Swing Aura per Cat Breed!
  if (
    (atkBreed === 'tabby' && atkStep === 3) ||
    (atkBreed === 'mainecoon' && atkStep === 3) ||
    (atkBreed === 'cow' && atkStep === 4) ||
    (atkBreed === 'ragdoll' && atkStep === 3) ||
    (atkBreed === 'siamese' && atkStep === 3) ||
    (atkBreed === 'munchkin' && atkStep === 3) ||
    (atkBreed === 'blackcat' && atkStep === 3) ||
    (atkBreed === 'bengal' && atkStep === 3)
  ) {
    const auraColor =
      atkBreed === 'mainecoon'
        ? '#DC2626'
        : atkBreed === 'cow'
          ? '#38BDF8'
          : atkBreed === 'ragdoll'
            ? '#EC4899'
            : atkBreed === 'siamese'
              ? '#44403C'
              : atkBreed === 'munchkin'
                ? '#FACC15'
                : atkBreed === 'blackcat'
                  ? '#10B981'
                  : atkBreed === 'bengal'
                    ? '#D97706'
                    : '#FACC15';
    ctx.save();
    ctx.strokeStyle = auraColor;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(6, bodyY + 4, 64, 18, 0, -0.5, Math.PI * 1.3);
    ctx.stroke();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(6, bodyY + 4, 54, 14, 0, -0.2, Math.PI * 1.1);
    ctx.stroke();
    ctx.restore();
  }
  if (atkBreed === 'calico' && atkStep === 3) {
    // Golden Maneki-Neko lucky rings waving in front!
    ctx.save();
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 3.5;
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      ctx.arc(m.bw + 16 + k * 10, bodyY - 8, 12 + k * 7, -0.9, 0.9);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (atkBreed === 'british' && atkStep === 4) {
    // Gleaming Royal Golden Knight Sword Blade Arc on 4A!
    ctx.save();
    ctx.translate(m.bw + 8, bodyY - 2);
    ctx.rotate(-0.65 + pose.animPhase * 1.45);
    ctx.fillStyle = '#E2E8F0';
    ctx.strokeStyle = '#1D1815';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(54, -4);
    ctx.lineTo(68, 0);
    ctx.lineTo(54, 4);
    ctx.lineTo(0, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(-4, -14, 8, 28);
    ctx.strokeRect(-4, -14, 8, 28);
    ctx.restore();
  }
  if (atkBreed === 'sphynx' && atkStep === 4) {
    // Eerie golden Pharaoh eye-beams flashing forward!
    ctx.save();
    ctx.fillStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.beginPath();
    ctx.moveTo(m.headX + 12, bodyY + m.headY + 9);
    ctx.lineTo(m.headX + 95, bodyY + m.headY - 12);
    ctx.lineTo(m.headX + 95, bodyY + m.headY + 28);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  drawTail(ctx, appearance, -m.bw + 4, bodyY - 2, pose);

  // 2. Back legs (Flying / Somersault Kicks for Tabby 4A/5A, Calico 5A, Ragdoll 5A!)
  const isKickPose =
    (atkBreed === 'tabby' && (atkStep === 4 || atkStep === 5)) ||
    (atkBreed === 'calico' && atkStep === 5) ||
    (atkBreed === 'ragdoll' && atkStep === 5) ||
    (atkBreed === 'siamese' && atkStep === 3) ||
    (atkBreed === 'munchkin' && atkStep === 2) ||
    (atkBreed === 'blackcat' && atkStep === 4);
  if (isKickPose) {
    const kickExt = 18 + atkSwing * 22;
    [-1, 1].forEach((lane) => {
      ctx.save();
      ctx.translate(m.bw * 0.45, bodyY + 4 + lane * 6);
      ctx.rotate(atkStep === 5 ? 0.12 : -0.35 + lane * 0.25);
      ctx.fillStyle = appearance.pattern === 'bicolor' ? appearance.secondaryColor : appearance.primaryColor;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.roundRect(0, -6, kickExt, 12, 6);
      ctx.fill();
      ctx.stroke();
      if (atkStep === 5) {
        ctx.strokeStyle =
          atkBreed === 'ragdoll'
            ? '#EC4899'
            : atkBreed === 'calico'
              ? '#FACC15'
              : lane < 0
                ? '#F97316'
                : '#FEF08A';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(kickExt - 4, 0);
        ctx.lineTo(kickExt + 18, lane * 4);
        ctx.stroke();
      }
      ctx.restore();
    });
  } else {
    const legCol = appearance.pattern === 'siamese' ? appearance.secondaryColor : appearance.primaryColor;
    drawLeg(ctx, legCol, -m.bw * 0.56, -m.legH, m.legH, Math.sin(runCycle + Math.PI) * 9, pose, true);
    drawLeg(ctx, legCol, m.bw * 0.42, -m.legH, m.legH, Math.sin(runCycle) * 9, pose, true);
  }

  // Puffed back fur spikes anchored flush onto the curved torso ellipse (drawn behind torso outline!)
  if (pose.puffed || pose.state === 'skill' || pose.state === 'ultimate') {
    ctx.save();
    ctx.fillStyle = appearance.primaryColor;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = -2; i <= 1; i++) {
      const sx0 = i * 9 - 2;
      const ratio = Math.min(0.85, Math.abs(sx0) / m.bw);
      const baseY = bodyY - m.bh * Math.sqrt(1 - ratio * ratio) + 4;
      ctx.moveTo(sx0 - 5, baseY);
      ctx.lineTo(sx0 - 1, baseY - 10);
      ctx.lineTo(sx0 + 5, baseY);
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 3. Torso with clipped fur pattern (MUST re-begin torso ellipse path after restore before stroke!)
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, bodyY, m.bw, m.bh, 0, 0, Math.PI * 2);
  ctx.fillStyle = appearance.primaryColor;
  ctx.fill();
  ctx.save();
  ctx.clip();
  drawBodyPattern(ctx, appearance, 0, bodyY, m.bw, m.bh);
  // Soft 2.5D cel-shading: glossy upper spine rim highlight + warm lower belly shadow!
  ctx.fillStyle = 'rgba(255,255,255,0.24)';
  ctx.beginPath();
  ctx.ellipse(-3, bodyY - m.bh * 0.58, m.bw * 0.72, m.bh * 0.34, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(15,23,42,0.13)';
  ctx.beginPath();
  ctx.ellipse(-2, bodyY + m.bh * 0.62, m.bw * 0.98, m.bh * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();
  // Subtle cool rim highlight on pitch-black fur so dark cats pop against dark night arenas!
  if (appearance.primaryColor.toLowerCase() === '#191b22' || appearance.primaryColor.toLowerCase() === '#26282e') {
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.42)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, bodyY, m.bw - 1.5, m.bh - 1.5, 0, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
  }
  // Siamese progressive "挖煤黑化" torso darkening!
  if ((pose.coalHeat ?? 0) > 0.15) {
    ctx.fillStyle = `rgba(28, 22, 18, ${Math.min(0.62, pose.coalHeat! * 0.58)})`;
    ctx.fillRect(-m.bw - 4, bodyY - m.bh - 4, m.bw * 2 + 8, m.bh * 2 + 8);
  }
  // Tire tread marks stamped across back when flattened into a Cat Pancake by Dayun Truck!
  if (pose.pancake) {
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.65)';
    ctx.lineWidth = 4;
    for (let tx = -m.bw + 8; tx <= m.bw - 8; tx += 12) {
      ctx.beginPath();
      ctx.moveTo(tx, bodyY - m.bh);
      ctx.lineTo(tx + 5, bodyY + m.bh);
      ctx.stroke();
    }
  }
  ctx.restore();
  // Re-declare exact torso ellipse path so stroke draws ONLY the clean torso outline!
  ctx.beginPath();
  ctx.ellipse(0, bodyY, m.bw, m.bh, 0, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();

  // 4. Front legs / Attacking martial-arts limbs tailored per Cat Breed!
  const isSwiping = pose.state === 'attack' || pose.state === 'skill' || pose.state === 'ultimate';
  const frontLegCol = appearance.pattern === 'siamese' ? appearance.secondaryColor : appearance.primaryColor;
  drawLeg(ctx, frontLegCol, -m.bw * 0.36, -m.legH, m.legH, Math.sin(runCycle) * 10, pose);
  const isTwinClaw =
    (atkBreed === 'tabby' && atkStep === 2) ||
    (atkBreed === 'cow' && (atkStep === 2 || atkStep === 5)) ||
    (atkBreed === 'mainecoon' && (atkStep === 2 || atkStep === 5)) ||
    (atkBreed === 'ragdoll' && atkStep === 2) ||
    (atkBreed === 'calico' && atkStep === 3) ||
    (atkBreed === 'siamese' && (atkStep === 2 || atkStep === 5)) ||
    (atkBreed === 'blackcat' && (atkStep === 2 || atkStep === 5)) ||
    (atkBreed === 'bengal' && (atkStep === 2 || atkStep === 5));
  const isTuckedPaws =
    isKickPose ||
    (atkBreed === 'tabby' && atkStep === 3) ||
    (atkBreed === 'orange' && atkStep >= 2) ||
    (atkBreed === 'sphynx' && (atkStep === 2 || atkStep === 3));

  if (isTwinClaw) {
    // Rapid Twin-Claw Cross / Maneki-Neko Flurry!
    [-1, 1].forEach((side) => {
      ctx.save();
      ctx.translate(m.bw * 0.52, bodyY + side * 5);
      const angle =
        atkBreed === 'calico'
          ? -0.9 + Math.sin(pose.time * 42 + side) * 0.55
          : side * (-0.55 + atkSwing * 1.15);
      ctx.rotate(angle);
      ctx.fillStyle = appearance.pattern === 'bicolor' ? appearance.secondaryColor : appearance.primaryColor;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      const len = (atkBreed === 'mainecoon' ? 32 : 25) + atkSwing * 13;
      ctx.beginPath();
      ctx.roundRect(0, -5, len, 10, 5);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle =
        atkBreed === 'mainecoon'
          ? '#FEF08A'
          : atkBreed === 'calico'
            ? '#FACC15'
            : atkBreed === 'ragdoll'
              ? '#F9A8D4'
              : '#E0F2FE';
      ctx.lineWidth = 2.4;
      for (let c = -1; c <= 1; c++) {
        ctx.beginPath();
        ctx.moveTo(len - 1, c * 3.5);
        ctx.lineTo(len + 9, c * 4.5);
        ctx.stroke();
      }
      ctx.restore();
    });
  } else if (isTuckedPaws) {
    drawLeg(ctx, frontLegCol, m.bw * 0.44, -m.legH - 2, m.legH * 0.72, -12, pose);
  } else if (isSwiping) {
    const swing = Math.sin(Math.min(1, pose.animPhase) * Math.PI);
    ctx.save();
    ctx.translate(m.bw * 0.55, bodyY + 2);
    const reach = (atkBreed === 'mainecoon' ? 32 : 26) + swing * 12;
    ctx.rotate(atkStep === 1 ? -0.1 + swing * 0.15 : atkBreed === 'calico' && atkStep === 2 ? -0.85 + swing * 1.4 : -0.45 + swing * 0.9);
    ctx.fillStyle = appearance.pattern === 'bicolor' || appearance.pattern === 'siamese' ? appearance.secondaryColor : appearance.primaryColor;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.roundRect(0, -6, reach, 12, 6);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = atkBreed === 'sphynx' && atkStep === 5 ? '#FACC15' : '#FFFFFF';
    ctx.lineWidth = 2.4;
    for (let c = -1; c <= 1; c++) {
      ctx.beginPath();
      ctx.moveTo(reach - 1, c * 4);
      ctx.lineTo(reach + 8, c * 5 - 1);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    drawLeg(ctx, frontLegCol, m.bw * 0.58, -m.legH, m.legH, Math.sin(runCycle + Math.PI) * 10, pose);
  }

  // 5. Cone accessory behind head if wearing cone of shame
  const headX = m.headX + (isSwiping ? 4 : 0);
  const headY = bodyY + m.headY + 12 + (pose.state === 'hurt' ? -3 : 0);

  // Iconic Maine Coon shaggy Lion Mane / Chest Ruff (for giant body or smoke coat!)
  if (appearance.bodyType === 'giant' || appearance.pattern === 'smoke') {
    drawLionMane(ctx, appearance, headX - 7, headY + 13, m.headR);
  }

  if (appearance.accessory === 'cone') {
    ctx.save();
    ctx.translate(headX - 8, headY + 6);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-6, -12);
    ctx.lineTo(18, -28);
    ctx.lineTo(24, 24);
    ctx.lineTo(-6, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 6. Head + Ears + Face + Accessories
  drawCatHead(ctx, appearance, headX, headY, m.headR, pose);

  // Golden Egyptian royal collar (Usekh) when wearing Pharaoh Crown!
  if (appearance.accessory === 'pharaoh_crown') {
    ctx.save();
    ctx.translate(headX - 8, headY + m.headR - 2);
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(2, 2, 16, 7, 0.15, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Royal turquoise jewel stripes
    ctx.fillStyle = '#0284C7';
    [-6, 2, 10].forEach((jx) => {
      ctx.beginPath();
      ctx.arc(jx, 5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  // Black Cat fluttering emerald-black ninja scarf behind neck!
  if (pose.breedId === 'blackcat') {
    const wave = Math.sin(pose.time * 14) * 5;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(headX - 10, headY + m.headR - 2);
    ctx.quadraticCurveTo(headX - 28, headY + m.headR - 4 + wave, headX - 44, headY + m.headR + 4 - wave);
    ctx.stroke();
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.restore();
  }

  // Orange Cat cute golden bell collar / Calico red collar with golden koban coin!
  if (pose.breedId === 'orange' || pose.breedId === 'calico') {
    ctx.save();
    ctx.translate(headX - 4, headY + m.headR - 2);
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-11, -2);
    ctx.quadraticCurveTo(0, 5, 11, -1);
    ctx.stroke();
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    if (pose.breedId === 'calico') {
      ctx.beginPath();
      ctx.ellipse(2, 6, 4.5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(2, 5, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Bowtie at neck
  if (appearance.accessory === 'bowtie') {
    ctx.save();
    ctx.translate(headX - 6, headY + m.headR - 2);
    ctx.fillStyle = '#E11D48';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-10, -6);
    ctx.lineTo(-10, 6);
    ctx.closePath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10, -6);
    ctx.lineTo(10, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#FB7185';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Clean silhouette-fitted white hit flash (never draws a stray square over the background!)
  if ((pose.hitFlash ?? 0) > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.72, pose.hitFlash!)})`;
    ctx.beginPath();
    ctx.ellipse(0, bodyY, m.bw, m.bh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(headX, headY, m.headR * 1.08, m.headR * 0.96, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();

  // Distinct Restraint VFX Overlays (Vine Bind / Water Bubble / Suplex / Pharaoh Seal) + Countdown Gauge!
  if (pose.grabbed && !pose.stiffDingDongJi) {
    ctx.save();
    const prog = Math.max(0.05, Math.min(1, pose.grabProgress ?? 1));
    const gk = pose.grabKind ?? 'none';

    if (gk === 'vine_bind') {
      // 🌿 Grounded emerald thorny vines coiling tight around the cat + golden thorns + sprouting leaves!
      ctx.translate(x, y - 26 * scale);
      ctx.strokeStyle = '#14532D';
      ctx.lineWidth = 8.5 * scale;
      ctx.lineCap = 'round';
      [-14, 2, 18].forEach((vy, i) => {
        ctx.beginPath();
        ctx.moveTo(-44 * scale, (vy + 14) * scale);
        ctx.bezierCurveTo(-18 * scale, (vy - 18) * scale, 18 * scale, (vy + 22) * scale, 44 * scale, (vy - 10) * scale);
        ctx.stroke();
        ctx.strokeStyle = i === 1 ? '#4ADE80' : '#22C55E';
        ctx.lineWidth = 3.8 * scale;
        ctx.stroke();
        ctx.strokeStyle = '#14532D';
        ctx.lineWidth = 8.5 * scale;
      });
      // Sprouting leaves & golden thorns
      [
        { lx: -34, ly: -8, rot: -0.6 },
        { lx: 30, ly: -20, rot: 0.7 },
        { lx: -18, ly: 14, rot: -0.4 },
        { lx: 36, ly: 8, rot: 0.5 },
      ].forEach(({ lx, ly, rot }) => {
        ctx.save();
        ctx.translate(lx * scale, ly * scale);
        ctx.rotate(rot + Math.sin(pose.time * 8 + lx) * 0.12);
        ctx.fillStyle = '#4ADE80';
        ctx.strokeStyle = '#14532D';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 10 * scale, 5 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });
      // Emerald countdown ring
      ctx.strokeStyle = 'rgba(20, 83, 45, 0.55)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, -6 * scale, 48 * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -6 * scale, 48 * scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
      ctx.stroke();
      ctx.fillStyle = '#14532D';
      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-52, -78 * scale, 104, 24, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#DCFCE7';
      ctx.font = '900 13px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🌿 藤蔓缠绕!', 0, -78 * scale + 16);
    } else if (gk === 'water_bubble') {
      // 🫧 Translucent iridescent floating water-prison bubble sphere + rising droplets!
      ctx.translate(x, y - 34 * scale + Math.sin(pose.time * 9) * 5 * scale);
      const r = 56 * scale;
      const bg = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      bg.addColorStop(0, 'rgba(224, 242, 254, 0.38)');
      bg.addColorStop(0.65, 'rgba(56, 189, 248, 0.28)');
      bg.addColorStop(1, 'rgba(2, 132, 199, 0.52)');
      ctx.fillStyle = bg;
      ctx.strokeStyle = '#E0F2FE';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Glossy crescent highlight & tiny rising air bubbles inside
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.36, -r * 0.34, r * 0.26, r * 0.11, -0.6, 0, Math.PI * 2);
      ctx.fill();
      for (let b = 0; b < 4; b++) {
        const bx = Math.sin(pose.time * 3 + b * 2.1) * r * 0.55;
        const by = r * 0.5 - ((pose.time * 42 + b * 28) % (r * 1.1));
        ctx.fillStyle = 'rgba(224, 242, 254, 0.8)';
        ctx.beginPath();
        ctx.arc(bx, by, (3.5 + (b % 2) * 2) * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      // Rotating aqua ripple arc & countdown
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
      ctx.stroke();
      ctx.fillStyle = '#0C4A6E';
      ctx.strokeStyle = '#7DD3FC';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-56, -r - 30, 112, 24, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E0F2FE';
      ctx.font = '900 12px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🫧 水牢气泡 · 可替', 0, -r - 14);
    } else if (gk === 'suplex') {
      // 🦁 Fierce crimson-gold overhead suplex whirl!
      ctx.translate(x, y - 34 * scale);
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 6 * scale;
      ctx.beginPath();
      ctx.arc(0, 0, 50 * scale, -Math.PI * 0.8, Math.PI * 0.2);
      ctx.stroke();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.arc(0, 0, 40 * scale, Math.PI * 0.1, Math.PI * 1.1);
      ctx.stroke();
      ctx.fillStyle = '#7F1D1D';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-56, -78 * scale, 112, 24, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FEF08A';
      ctx.font = '900 13px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🦁 霸王过肩摔!', 0, -78 * scale + 16);
    } else if (gk === 'pharaoh_coffin') {
      // ⚱ Golden mummy bandage ribbons + glowing lapis-gold Egyptian seal!
      ctx.translate(x, y - 28 * scale);
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 9 * scale;
      [-18, -2, 14].forEach((ry) => {
        ctx.beginPath();
        ctx.moveTo(-40 * scale, ry * scale);
        ctx.lineTo(40 * scale, (ry + 6) * scale);
        ctx.stroke();
        ctx.strokeStyle = '#FDE68A';
        ctx.lineWidth = 5 * scale;
        ctx.stroke();
        ctx.strokeStyle = '#92400E';
        ctx.lineWidth = 9 * scale;
      });
      // Golden Ankh sigil on chest
      ctx.strokeStyle = '#06B6D4';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, -10 * scale, 7 * scale, 0, Math.PI * 2);
      ctx.moveTo(0, -3 * scale);
      ctx.lineTo(0, 14 * scale);
      ctx.moveTo(-9 * scale, 3 * scale);
      ctx.lineTo(9 * scale, 3 * scale);
      ctx.stroke();
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 48 * scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
      ctx.stroke();
      ctx.fillStyle = '#451A03';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-52, -78 * scale, 104, 24, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FEF08A';
      ctx.font = '900 13px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚱ 法老封印!', 0, -78 * scale + 16);
    } else {
      ctx.translate(x, y - 34 * scale);
      ctx.strokeStyle = '#6B21A8';
      ctx.lineWidth = 7 * scale;
      ctx.beginPath();
      ctx.moveTo(-36 * scale, -22 * scale);
      ctx.lineTo(36 * scale, 22 * scale);
      ctx.moveTo(36 * scale, -22 * scale);
      ctx.lineTo(-36 * scale, 22 * scale);
      ctx.stroke();
      ctx.strokeStyle = '#E879F9';
      ctx.lineWidth = 3.5 * scale;
      ctx.beginPath();
      ctx.arc(0, 0, 46 * scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Multi-faceted Polygonal Glacier Ice Crystal Prison (Siamese Ice Age Nova / Frost Scroll)!
  if (pose.frozenIce && !pose.stiffDingDongJi) {
    ctx.save();
    ctx.translate(x, y);
    // Frosted mist ring at feet
    ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 56 * scale, 15 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    // Jagged hexagonal ice prism silhouette
    const iceG = ctx.createLinearGradient(-46 * scale, -96 * scale, 48 * scale, 6 * scale);
    iceG.addColorStop(0, 'rgba(240, 249, 255, 0.8)');
    iceG.addColorStop(0.45, 'rgba(125, 211, 252, 0.52)');
    iceG.addColorStop(1, 'rgba(2, 132, 199, 0.68)');
    ctx.fillStyle = iceG;
    ctx.strokeStyle = '#E0F2FE';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-42 * scale, 4 * scale);
    ctx.lineTo(-50 * scale, -44 * scale);
    ctx.lineTo(-30 * scale, -84 * scale);
    ctx.lineTo(-6 * scale, -100 * scale);
    ctx.lineTo(24 * scale, -86 * scale);
    ctx.lineTo(50 * scale, -48 * scale);
    ctx.lineTo(42 * scale, 4 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Crisp dark crystal outer rim & inner refraction facet ridges
    ctx.strokeStyle = '#0369A1';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-30 * scale, -84 * scale);
    ctx.lineTo(-6 * scale, -52 * scale);
    ctx.lineTo(24 * scale, -86 * scale);
    ctx.moveTo(-6 * scale, -52 * scale);
    ctx.lineTo(-6 * scale, 4 * scale);
    ctx.stroke();
    // Two glossy diagonal specular shine bands
    ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
    ctx.beginPath();
    ctx.moveTo(-32 * scale, -72 * scale);
    ctx.lineTo(-18 * scale, -80 * scale);
    ctx.lineTo(-38 * scale, -28 * scale);
    ctx.lineTo(-46 * scale, -42 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(8 * scale, -78 * scale);
    ctx.lineTo(18 * scale, -74 * scale);
    ctx.lineTo(-10 * scale, -8 * scale);
    ctx.lineTo(-20 * scale, -12 * scale);
    ctx.closePath();
    ctx.fill();
    // Orbiting tiny frost snowflakes
    for (let k = 0; k < 3; k++) {
      const a = pose.time * 2.6 + (k * Math.PI * 2) / 3;
      const sx0 = Math.cos(a) * 58 * scale;
      const sy0 = -50 * scale + Math.sin(a * 1.4) * 22 * scale;
      ctx.strokeStyle = '#E0F2FE';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx0 - 6, sy0);
      ctx.lineTo(sx0 + 6, sy0);
      ctx.moveTo(sx0, sy0 - 6);
      ctx.lineTo(sx0, sy0 + 6);
      ctx.stroke();
    }
    ctx.fillStyle = '#0C4A6E';
    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-52, -126 * scale, 104, 24, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E0F2FE';
    ctx.font = '900 13px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('❄️ 极寒冰雕!', 0, -126 * scale + 16);
    ctx.restore();
  }

  // Stiff KO "叮咚基" comic badge (+ giant sparkling crystal ice block in Winter snow!)
  if (pose.stiffDingDongJi) {
    ctx.save();
    ctx.translate(x, y);

    if (pose.winterIceBlock) {
      // Frosted translucent ice block covering the stiff cat!
      const iceGrad = ctx.createLinearGradient(-56, -96, 56, 12);
      iceGrad.addColorStop(0, 'rgba(224, 242, 254, 0.74)');
      iceGrad.addColorStop(0.5, 'rgba(125, 211, 252, 0.54)');
      iceGrad.addColorStop(1, 'rgba(56, 189, 248, 0.7)');
      ctx.fillStyle = iceGrad;
      ctx.strokeStyle = '#0369A1';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(-56, -92, 112, 100, 10);
      ctx.fill();
      ctx.stroke();

      // Diagonal ice shine streaks
      ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.beginPath();
      ctx.moveTo(-42, -86);
      ctx.lineTo(-16, -86);
      ctx.lineTo(-44, -30);
      ctx.lineTo(-48, -54);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(12, -86);
      ctx.lineTo(26, -86);
      ctx.lineTo(-10, 2);
      ctx.lineTo(-24, 2);
      ctx.closePath();
      ctx.fill();

      // Hanging icicles on top edge
      ctx.fillStyle = '#BAE6FD';
      ctx.strokeStyle = '#0369A1';
      ctx.lineWidth = 2;
      [-36, -12, 14, 36].forEach((ix, idx) => {
        const ih = idx % 2 === 0 ? 15 : 10;
        ctx.beginPath();
        ctx.moveTo(ix - 5, -92);
        ctx.lineTo(ix, -92 + ih);
        ctx.lineTo(ix + 5, -92);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
    } else {
      // Non-winter stiff blue frost/rigor lines
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3;
      [-48, 48].forEach((sx) => {
        ctx.beginPath();
        ctx.moveTo(sx, -56);
        ctx.lineTo(sx + Math.sign(sx) * 10, -64);
        ctx.moveTo(sx, -36);
        ctx.lineTo(sx + Math.sign(sx) * 12, -36);
        ctx.stroke();
      });
    }

    // Comic stamp badge: ❄ 叮咚基 (僵硬!) ❄
    ctx.fillStyle = pose.winterIceBlock ? '#0C4A6E' : '#1D1815';
    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-50, -118, 100, 25, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E0F2FE';
    ctx.font = '900 14px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(pose.winterIceBlock ? '❄ 叮咚基 ❄' : '僵硬·叮咚基!', 0, -101);
    ctx.restore();
  }
}

function drawLeg(
  ctx: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  h: number,
  swingX: number,
  pose: CatPose,
  isBack = false,
): void {
  ctx.save();
  ctx.translate(x, y);
  const rot = pose.state === 'run' ? swingX * 0.045 : pose.state === 'hurt' ? -0.3 : 0;
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(-5, -4, 11, h + 6, 5);
  ctx.fill();
  if (isBack) {
    // Subtle 2.5D depth darkening on far-side legs
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.fill();
  }
  ctx.stroke();
  // Cute paw toe-divider detail at bottom of paw
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0.5, h - 1);
  ctx.lineTo(0.5, h + 2);
  ctx.stroke();
  ctx.restore();
}

function drawTail(
  ctx: CanvasRenderingContext2D,
  appearance: CatAppearance,
  x: number,
  y: number,
  pose: CatPose,
): void {
  const wag = Math.sin(pose.time * (pose.state === 'attack' || pose.puffed ? 14 : 5)) * 0.25;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(wag);
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';

  const puffed = appearance.tailStyle === 'puffed' || pose.puffed;

  if (appearance.tailStyle === 'bobtail') {
    ctx.fillStyle = appearance.secondaryColor;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(-8, -6, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    const width = puffed ? 14 : appearance.tailStyle === 'fluffy' ? 11 : 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-22, -6, -30, -34, -14, -44);
    ctx.lineWidth = width + 5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = width;
    ctx.strokeStyle =
      appearance.pattern === 'calico'
        ? '#E87A24'
        : appearance.pattern === 'siamese' || appearance.pattern === 'cow'
          ? appearance.secondaryColor
          : appearance.primaryColor;
    ctx.stroke();
    if (appearance.pattern === 'calico') {
      // Iconic black tip on calico tail!
      ctx.beginPath();
      ctx.moveTo(-22, -28);
      ctx.quadraticCurveTo(-23, -38, -14, -44);
      ctx.lineWidth = width;
      ctx.strokeStyle = '#232428';
      ctx.stroke();
    } else if (appearance.pattern === 'smoke') {
      // Silvery-ash smoke plume highlight along lush Maine Coon tail!
      ctx.beginPath();
      ctx.moveTo(-3, -2);
      ctx.bezierCurveTo(-21, -8, -26, -30, -14, -40);
      ctx.lineWidth = Math.max(4, width * 0.45);
      ctx.strokeStyle = appearance.secondaryColor;
      ctx.stroke();
    }
    if (puffed) {
      // Crisp comic bottle-brush fur tufts along the outer curve (matching manga ink weight!)
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 4; i++) {
        const px = -16 - i * 3.5;
        const py = -12 - i * 8;
        ctx.beginPath();
        ctx.moveTo(px - 5, py - 1);
        ctx.lineTo(px - 10, py - 4);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawBodyPattern(
  ctx: CanvasRenderingContext2D,
  a: CatAppearance,
  cx: number,
  cy: number,
  bw: number,
  bh: number,
): void {
  ctx.fillStyle = a.secondaryColor;
  if (a.pattern === 'bicolor') {
    ctx.beginPath();
    ctx.ellipse(cx + 4, cy + bh * 0.55, bw * 0.85, bh * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (a.pattern === 'cow') {
    ctx.beginPath();
    ctx.ellipse(cx - 10, cy - 6, 14, 12, 0.3, 0, Math.PI * 2);
    ctx.ellipse(cx + 12, cy + 4, 11, 9, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (a.pattern === 'calico') {
    ctx.fillStyle = a.secondaryColor || '#E87A24';
    ctx.beginPath();
    ctx.ellipse(cx - 11, cy - 8, 16, 13, 0.25, 0, Math.PI * 2);
    ctx.ellipse(cx + 16, cy + 7, 10, 8, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#232428';
    ctx.beginPath();
    ctx.ellipse(cx + 10, cy - 8, 13, 11, -0.3, 0, Math.PI * 2);
    ctx.ellipse(cx - 18, cy + 6, 9, 7, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (a.pattern === 'tabby') {
    ctx.strokeStyle = a.secondaryColor;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 10, cy - bh);
      ctx.quadraticCurveTo(cx + i * 10 - 3, cy - 2, cx + i * 10 + 1, cy + 3);
      ctx.stroke();
    }
  } else if (a.pattern === 'siamese') {
    ctx.fillStyle = a.secondaryColor;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.ellipse(cx - 8, cy - 4, bw * 0.7, bh * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (a.pattern === 'smoke') {
    // Luxury Black-Smoke Maine Coon: silvery-ash smoky flanks & belly gradient + dark spine mantle!
    const smokeGrad = ctx.createLinearGradient(cx, cy - bh, cx, cy + bh);
    smokeGrad.addColorStop(0, 'rgba(15, 23, 42, 0.36)');
    smokeGrad.addColorStop(0.42, 'rgba(15, 23, 42, 0)');
    smokeGrad.addColorStop(0.72, a.secondaryColor);
    smokeGrad.addColorStop(1, a.secondaryColor);
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = smokeGrad;
    ctx.fillRect(cx - bw - 2, cy - bh - 2, bw * 2 + 4, bh * 2 + 4);
    ctx.globalAlpha = 0.48;
    ctx.fillStyle = a.secondaryColor;
    ctx.beginPath();
    ctx.ellipse(cx + bw * 0.42, cy + bh * 0.16, bw * 0.56, bh * 0.72, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (a.pattern === 'silver_shaded') {
    // Luxury Silver-Shaded British Shorthair: snowy white belly & soft silver-grey shaded mantle on top!
    const grad = ctx.createLinearGradient(cx, cy - bh, cx, cy + bh);
    grad.addColorStop(0, a.secondaryColor || '#64748B');
    grad.addColorStop(0.45, 'rgba(148, 163, 184, 0.35)');
    grad.addColorStop(0.68, '#FFFFFF');
    grad.addColorStop(1, '#FFFFFF');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - bw - 2, cy - bh - 2, bw * 2 + 4, bh * 2 + 4);
    // Subtle plush tabby shadow rings along shoulder
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.25)';
    ctx.lineWidth = 3;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 11, cy - bh + 2);
      ctx.lineTo(cx + i * 11 - 2, cy - bh * 0.25);
      ctx.stroke();
    }
  } else if (a.pattern === 'leopard') {
    // Bengal Cat authentic two-tone Leopard Rosettes (dark espresso C-rings + warm amber centers)!
    ctx.fillStyle = '#FFF7E6';
    ctx.beginPath();
    ctx.ellipse(cx + 2, cy + bh * 0.65, bw * 0.85, bh * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    const spots = [
      { x: -18, y: -8, r: 6.5 },
      { x: -4, y: -11, r: 7 },
      { x: 11, y: -7, r: 6.5 },
      { x: -12, y: 4, r: 6 },
      { x: 4, y: 3, r: 6.5 },
      { x: 19, y: 5, r: 5.5 },
    ];
    spots.forEach((s) => {
      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = a.secondaryColor || '#451A03';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(cx + s.x, cy + s.y, s.r, s.r * 0.78, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
  }
}

function drawLionMane(
  ctx: CanvasRenderingContext2D,
  a: CatAppearance,
  mx: number,
  my: number,
  headR: number,
): void {
  // Lush smooth-curved Maine Coon Lion Mane / Chest Ruff (soft cloud-like fur plumes, zero sharp paper angles!)
  ctx.save();
  ctx.translate(mx, my);
  const maneCol = a.secondaryColor || '#DCE4F0';
  ctx.fillStyle = maneCol;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;
  ctx.lineJoin = 'round';
  const r = headR * 1.05;
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, -r * 0.48);
  ctx.quadraticCurveTo(-r * 1.16, -r * 0.14, -r * 0.94, r * 0.24);
  ctx.quadraticCurveTo(-r * 1.04, r * 0.68, -r * 0.56, r * 0.72);
  ctx.quadraticCurveTo(-r * 0.3, r * 1.08, 0.08 * r, r * 0.9);
  ctx.quadraticCurveTo(r * 0.44, r * 1.12, r * 0.66, r * 0.74);
  ctx.quadraticCurveTo(r * 1.14, r * 0.58, r * 0.96, r * 0.14);
  ctx.quadraticCurveTo(r * 1.16, -r * 0.24, r * 0.64, -r * 0.56);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Soft layered fur wave detail on the chest ruff
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.24)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.42, r * 0.24);
  ctx.quadraticCurveTo(-r * 0.12, r * 0.52, r * 0.16, r * 0.32);
  ctx.moveTo(r * 0.18, r * 0.34);
  ctx.quadraticCurveTo(r * 0.44, r * 0.54, r * 0.62, r * 0.28);
  ctx.stroke();
  ctx.restore();
}

function drawCatHead(
  ctx: CanvasRenderingContext2D,
  a: CatAppearance,
  hx: number,
  hy: number,
  r: number,
  pose: CatPose,
): void {
  ctx.save();
  ctx.translate(hx, hy);

  const airplane =
    pose.airplaneEars ||
    pose.state === 'attack' ||
    pose.state === 'skill' ||
    pose.state === 'ultimate' ||
    pose.state === 'hurt';

  // Pharaoh Nemes headdress drapes behind the head if wearing pharaoh_crown!
  if (a.accessory === 'pharaoh_crown') {
    ctx.save();
    // Classic blue-and-gold striped Egyptian Nemes lappets flanking the head!
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-r * 1.15, -r * 0.72);
    ctx.lineTo(-r * 1.55, r * 0.65);
    ctx.lineTo(-r * 0.78, r * 0.92);
    ctx.lineTo(-r * 0.65, -r * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Royal lapis-blue stripes on the cloth drape
    ctx.strokeStyle = '#1D4ED8';
    ctx.lineWidth = 2.6;
    [-0.3, 0.05, 0.4].forEach((frac) => {
      ctx.beginPath();
      ctx.moveTo(-r * 1.32, r * frac);
      ctx.lineTo(-r * 0.82, r * (frac + 0.14));
      ctx.stroke();
    });
    ctx.restore();
  }

  // Ears
  drawEar(ctx, a, -r * 0.56, -r * 0.65, -1, airplane);
  drawEar(ctx, a, r * 0.45, -r * 0.68, 1, airplane);

  // Subtle fluffy Maine Coon cheek puffs (cleanly tucked at cheek sides — never colliding with chest lion mane!)
  if (a.bodyType === 'giant' || a.pattern === 'smoke') {
    ctx.save();
    ctx.fillStyle = a.primaryColor;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    // Left fluffy mutton-chop cheek tuft
    ctx.beginPath();
    ctx.moveTo(-r * 0.88, -r * 0.16);
    ctx.quadraticCurveTo(-r * 1.32, r * 0.06, -r * 1.14, r * 0.34);
    ctx.quadraticCurveTo(-r * 1.24, r * 0.58, -r * 0.72, r * 0.64);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Right subtle fluffy cheek tuft
    ctx.beginPath();
    ctx.moveTo(r * 0.88, -r * 0.1);
    ctx.quadraticCurveTo(r * 1.26, r * 0.12, r * 1.06, r * 0.44);
    ctx.quadraticCurveTo(r * 0.92, r * 0.64, r * 0.65, r * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Head shape
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.08, r * 0.96, 0, 0, Math.PI * 2);
  ctx.fillStyle = a.primaryColor;
  ctx.fill();

  ctx.save();
  ctx.clip();
  // Face pattern
  if (a.pattern === 'siamese') {
    const darkBoost = pose.coalHeat ?? 0;
    ctx.fillStyle = darkBoost > 0.7 ? '#1C1614' : a.secondaryColor;
    ctx.beginPath();
    ctx.ellipse(4, 3, r * (0.68 + darkBoost * 0.28), r * (0.56 + darkBoost * 0.26), 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (a.pattern === 'bicolor') {
    // Soft curved inverted-V tuxedo/bicolor muzzle & chin (no harsh triangle!)
    ctx.fillStyle = a.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(4, -3);
    ctx.quadraticCurveTo(-5, 6, -r * 1.05, r * 0.95);
    ctx.lineTo(r * 1.15, r * 0.95);
    ctx.quadraticCurveTo(r * 0.8, 3, 4, -3);
    ctx.closePath();
    ctx.fill();
  } else if (a.pattern === 'cow') {
    ctx.fillStyle = a.secondaryColor;
    ctx.beginPath();
    ctx.ellipse(-8, -9, 13, 10, -0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (a.pattern === 'calico') {
    ctx.fillStyle = a.secondaryColor || '#E87A24';
    ctx.beginPath();
    ctx.ellipse(-9, -10, 13, 11, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#232428';
    ctx.beginPath();
    ctx.ellipse(9, -11, 11, 9, 0.25, 0, Math.PI * 2);
    ctx.fill();
  } else if (a.pattern === 'tabby') {
    // Classic forehead 'M' tabby mark
    ctx.strokeStyle = a.secondaryColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-4, -r * 0.85);
    ctx.lineTo(-4, -r * 0.45);
    ctx.moveTo(1, -r * 0.88);
    ctx.lineTo(1, -r * 0.4);
    ctx.moveTo(6, -r * 0.85);
    ctx.lineTo(6, -r * 0.45);
    ctx.stroke();
  } else if (a.pattern === 'smoke') {
    // Iconic Black-Smoke Maine Coon silvery chin/muzzle & soft smoky eye-rim highlights!
    ctx.fillStyle = a.secondaryColor;
    ctx.globalAlpha = 0.86;
    ctx.beginPath();
    ctx.ellipse(5, r * 0.48, r * 0.72, r * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    // Subtle silver cheek wisps
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.ellipse(-r * 0.62, r * 0.25, r * 0.48, r * 0.42, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (a.pattern === 'silver_shaded') {
    // Silver-shaded plush round British crown + bright white cheeks!
    const hg = ctx.createLinearGradient(0, -r, 0, r);
    hg.addColorStop(0, a.secondaryColor || '#64748B');
    hg.addColorStop(0.45, 'rgba(226, 232, 240, 0.35)');
    hg.addColorStop(0.65, '#FFFFFF');
    hg.addColorStop(1, '#FFFFFF');
    ctx.fillStyle = hg;
    ctx.fillRect(-r * 1.2, -r * 1.1, r * 2.4, r * 2.2);
  } else if (a.pattern === 'leopard') {
    // Bengal forehead wild stripes + crisp cream muzzle pads!
    ctx.fillStyle = '#FFF7E6';
    ctx.beginPath();
    ctx.ellipse(6, r * 0.46, r * 0.58, r * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = a.secondaryColor || '#451A03';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    [-5, 0, 5].forEach((fx) => {
      ctx.beginPath();
      ctx.moveTo(fx, -r * 0.88);
      ctx.lineTo(fx + 1, -r * 0.42);
      ctx.stroke();
    });
  }
  // Soft 2.5D head top highlight crescent
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.ellipse(-2, -r * 0.52, r * 0.65, r * 0.28, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Re-declare exact head ellipse path so stroke draws ONLY the clean head outline!
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.08, r * 0.96, 0, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Eyes
  const blink = pose.state === 'idle' && Math.sin(pose.time * 2.1) > 0.96;
  drawEyes(ctx, a, pose, blink);

  // Cute pink nose (or regal dark lion nose for Black-Smoke Maine Coon!) & mouth
  ctx.fillStyle = a.pattern === 'smoke' ? '#1E293B' : '#F472B6';
  ctx.beginPath();
  ctx.moveTo(4, 2);
  ctx.lineTo(9, 2);
  ctx.lineTo(6.5, 5.5);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  if (pose.state === 'attack' || pose.state === 'skill' || pose.state === 'ultimate') {
    // Open hissing mouth with fangs!
    ctx.fillStyle = '#9F1239';
    ctx.beginPath();
    ctx.ellipse(6.5, 9, 5.5, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(3, 6.2);
    ctx.lineTo(4.5, 9.2);
    ctx.lineTo(5.8, 6.2);
    ctx.moveTo(7.4, 6.2);
    ctx.lineTo(8.7, 9.2);
    ctx.lineTo(10, 6.2);
    ctx.fill();
  } else if (pose.state === 'panting') {
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.ellipse(6.5, 10, 3.6, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (pose.state === 'hurt' || pose.state === 'bitten' || pose.state === 'stun') {
    ctx.beginPath();
    ctx.arc(6.5, 9.5, 3.2, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Classic :3 cat mouth
    ctx.beginPath();
    ctx.moveTo(2, 8.2);
    ctx.quadraticCurveTo(4.5, 10.5, 6.5, 7.2);
    ctx.quadraticCurveTo(8.5, 10.5, 11, 8.2);
    ctx.stroke();
  }

  // Whiskers
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  [-1, 1].forEach((side) => {
    const wx = side > 0 ? 14 : -5;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(wx, 4 + i * 3);
      ctx.lineTo(wx + side * 12, 3 + i * 4.5);
      ctx.stroke();
    }
  });

  // Head Accessories
  drawHeadAccessory(ctx, a, r, pose);

  // Cardboard parcel box jammed over head by Box Drop summon!
  if (pose.boxTrapped) {
    ctx.save();
    ctx.rotate(Math.sin(pose.time * 14) * 0.14);
    ctx.fillStyle = '#C99660';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.roundRect(-r * 1.18, -r * 1.18, r * 2.36, r * 2.15, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E7C9A2';
    ctx.fillRect(-5, -r * 1.18, 10, r * 1.1);
    ctx.strokeRect(-5, -r * 1.18, 10, r * 1.1);
    ctx.fillStyle = '#7C2D12';
    ctx.font = '900 13px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('???', 0, 10);
    ctx.restore();
  }

  // Chewing pink bubblegum balloon growing out of mouth!
  if ((pose.gumBubble ?? 0) > 0) {
    const g = pose.gumBubble!;
    const br = 6 + g * 20 + Math.sin(pose.time * 16) * 1.4;
    ctx.save();
    ctx.translate(14 + br * 0.55, 8);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.86)';
    ctx.strokeStyle = '#9D174D';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Bubble glossy shine
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.ellipse(-br * 0.32, -br * 0.32, br * 0.28, br * 0.16, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Interrupted bubblegum splattered on face!
  if (pose.gumSplat) {
    ctx.save();
    ctx.fillStyle = 'rgba(244, 114, 182, 0.88)';
    ctx.strokeStyle = '#9D174D';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(7, 4, 13, 9, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-4, 10, 4.5, 0, Math.PI * 2);
    ctx.arc(17, -4, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Trippy Catnip Cloud effect: floating hearts & emerald mint swirls above head!
  if (pose.catnipDizzy) {
    ctx.save();
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    const bob1 = Math.sin(pose.time * 9) * 4;
    const bob2 = Math.cos(pose.time * 11) * 4;
    ctx.fillStyle = '#EC4899';
    ctx.fillText('❤', -10 + bob1, -r - 12);
    ctx.fillStyle = '#10B981';
    ctx.fillText('🌿', 12 - bob2, -r - 16);
    ctx.fillStyle = '#FACC15';
    ctx.fillText('★', 0, -r - 22 + bob1 * 0.5);
    ctx.restore();
  }

  ctx.restore();
}

function drawEar(
  ctx: CanvasRenderingContext2D,
  a: CatAppearance,
  ex: number,
  ey: number,
  side: -1 | 1,
  airplane: boolean,
): void {
  ctx.save();
  ctx.translate(ex, ey);
  let rot = side * 0.2;
  if (airplane) rot = side * 0.95; // Classic 飞机耳!
  if (a.earStyle === 'folded') rot = side * 1.15;
  ctx.rotate(rot);

  const h = a.earStyle === 'lynx' ? 20 : a.earStyle === 'big' ? 19 : a.earStyle === 'folded' ? 11 : 14;
  const w = a.earStyle === 'lynx' ? 8.5 : a.earStyle === 'big' ? 9 : 7.5;

  ctx.fillStyle =
    a.pattern === 'calico'
      ? side === -1
        ? a.secondaryColor || '#E87A24'
        : '#232428'
      : a.pattern === 'siamese'
        ? a.secondaryColor
        : a.primaryColor;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-w, 4);
  if (a.earStyle === 'notched' && side === 1) {
    ctx.lineTo(-1, -h);
    ctx.lineTo(3, -h * 0.45);
    ctx.lineTo(0, -h * 0.35);
    ctx.lineTo(w, 4);
  } else {
    ctx.lineTo(0, -h);
    ctx.lineTo(w, 4);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner ear (fluffy silver-white furnishings for Maine Coon lynx ears, pink for others!)
  ctx.fillStyle = a.earStyle === 'lynx' ? (a.secondaryColor || '#E2E8F0') : '#FBCFE8';
  ctx.beginPath();
  ctx.moveTo(-w * 0.5, 2);
  ctx.lineTo(0, -h * 0.58);
  ctx.lineTo(w * 0.45, 2);
  ctx.closePath();
  ctx.fill();

  // Iconic Maine Coon Lynx Ear Tip Tufts (clean tapered manga plume tufts — sleek & unclipped!)
  if (a.earStyle === 'lynx') {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.moveTo(-2.2, -h + 2);
    ctx.quadraticCurveTo(side * 1.2, -h - 4.5, side * 4.2, -h - 6.8);
    ctx.quadraticCurveTo(side * 2.5, -h - 1.5, 2.2, -h + 2.5);
    ctx.closePath();
    ctx.fill();
    // Fluffy silver ear-interior furnishings peeking out
    ctx.strokeStyle = a.secondaryColor || '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * 0.18, -h * 0.18);
    ctx.lineTo(side * (w * 0.65), -h * 0.34);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEyes(
  ctx: CanvasRenderingContext2D,
  a: CatAppearance,
  pose: CatPose,
  blink: boolean,
): void {
  const positions = [
    { x: -2, y: -3, color: a.eyeColor },
    {
      x: 11.5,
      y: -3,
      color: a.eyeStyle === 'heterochromia' ? '#F59E0B' : a.eyeColor,
    },
  ];

  positions.forEach((p, idx) => {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;

    if (pose.state === 'ko' || pose.state === 'knockdown') {
      // X eyes
      ctx.beginPath();
      ctx.moveTo(-3.5, -3.5);
      ctx.lineTo(3.5, 3.5);
      ctx.moveTo(3.5, -3.5);
      ctx.lineTo(-3.5, 3.5);
      ctx.stroke();
    } else if (pose.state === 'stun' || pose.state === 'bitten' || pose.pancake) {
      // Dizzy spirals
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, pose.time * 8, pose.time * 8 + Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 1.8, -pose.time * 8, -pose.time * 8 + Math.PI * 1.4);
      ctx.stroke();
    } else if (pose.laserHypno) {
      // Huge dilated obsessed cat pupils chasing laser dot!
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(0.8, 0, 4.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(2.0, -1.2, 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (blink || a.eyeStyle === 'squint' || pose.state === 'victory') {
      ctx.beginPath();
      ctx.arc(0, 1, 4, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else if (a.eyeStyle === 'dot') {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(0, 0, 2.7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Iris + pupil + glint
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.8, 4.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0.8, 0, 3.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = INK;
      if (a.eyeStyle === 'fierce' || pose.state === 'attack' || pose.state === 'skill') {
        ctx.beginPath();
        ctx.ellipse(1, 0, 1.2, 3.1, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(1, 0, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // Highlight dot
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-0.8, -1.6, 1.3, 0, Math.PI * 2);
      ctx.fill();

      // Angry brow line
      if (a.eyeStyle === 'fierce' || pose.state === 'attack' || pose.state === 'skill' || pose.state === 'ultimate') {
        ctx.beginPath();
        ctx.moveTo(-5, idx === 0 ? -5.5 : -2.5);
        ctx.lineTo(5, idx === 0 ? -2.5 : -5.5);
        ctx.stroke();
      }
    }
    ctx.restore();
  });
}

function drawHeadAccessory(
  ctx: CanvasRenderingContext2D,
  a: CatAppearance,
  r: number,
  pose: CatPose,
): void {
  if (a.accessory === 'headband') {
    // Naruto-style ninja headband with fluttering red ribbons!
    ctx.save();
    ctx.fillStyle = '#DC2626';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-r * 1.05, -r * 0.72, r * 2.1, 7, 3);
    ctx.fill();
    ctx.stroke();
    // Metal leaf-paw plate
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.roundRect(-2, -r * 0.78, 16, 8.5, 2);
    ctx.fill();
    ctx.stroke();
    // Fluttering back tails
    const wave = Math.sin(pose.time * 12) * 4;
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r, -r * 0.55);
    ctx.quadraticCurveTo(-r - 12, -r * 0.55 + wave, -r - 22, -r * 0.35 - wave);
    ctx.stroke();
    ctx.restore();
  } else if (a.accessory === 'pharaoh_crown') {
    // Iconic Egyptian Pharaoh Gold & Lapis Nemes Forehead Band + Golden Cobra Uraeus!
    ctx.save();
    // Gold & royal-blue striped brow band
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-r * 1.06, -r * 0.88, r * 2.12, 8, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1D4ED8';
    ctx.fillRect(-r * 0.95, -r * 0.84, r * 1.9, 3);
    // Raised Golden Cobra / Solar Disc Uraeus emblem right on the forehead!
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.quadraticCurveTo(8, -r * 1.35, 3, -r * 1.48);
    ctx.quadraticCurveTo(-5, -r * 1.32, 0, -r * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Ruby jewel dot on cobra hood
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(3, -r * 1.24, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (a.accessory === 'monocle') {
    // Aristocratic golden British Shorthair monocle + chain!
    ctx.save();
    ctx.strokeStyle = '#EAB308';
    ctx.lineWidth = 2.6;
    ctx.fillStyle = 'rgba(186, 230, 253, 0.35)';
    ctx.beginPath();
    ctx.arc(11.5, -3, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Delicate hanging gold chain
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(18, -2);
    ctx.quadraticCurveTo(21, 9, 13, 18);
    ctx.stroke();
    ctx.restore();
  } else if (a.accessory === 'shades') {
    ctx.save();
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-8, -7.5, 11, 8, 2);
    ctx.roundRect(6, -7.5, 11, 8, 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(3, -4);
    ctx.lineTo(6, -4);
    ctx.stroke();
    ctx.restore();
  } else if (a.accessory === 'box_helmet') {
    ctx.save();
    ctx.fillStyle = '#D4A373';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-r * 1.05, -r * 1.25, r * 2.1, r * 0.78, 3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#8B5E34';
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.25);
    ctx.lineTo(0, -r * 0.47);
    ctx.stroke();
    ctx.restore();
  } else if (a.accessory === 'duck') {
    const bob = Math.sin(pose.time * 7) * 2;
    ctx.save();
    ctx.translate(0, -r * 1.12 + bob);
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(6, -6, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.moveTo(10, -7);
    ctx.lineTo(15, -5.5);
    ctx.lineTo(10, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(7.5, -7, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ======================================================
// Summons & Arena Props Renderers
// ======================================================

export function drawBigDog(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  time: number,
  biting: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Bruce Tornado (布鲁斯大旋风) cyclone wind rings swirling around the biting dog!
  if (biting) {
    ctx.save();
    for (let ring = 0; ring < 3; ring++) {
      const ry = -12 - ring * 22;
      const rw = 52 + ring * 16 + Math.sin(time * 28 + ring) * 8;
      ctx.strokeStyle = ring === 1 ? 'rgba(250, 204, 21, 0.82)' : 'rgba(248, 250, 252, 0.78)';
      ctx.lineWidth = 4.5 - ring * 0.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const startA = time * (22 + ring * 4) + ring * 2.1;
      ctx.ellipse(0, ry, rw, 15 + ring * 3, 0, startA, startA + Math.PI * 1.35);
      ctx.stroke();
    }
    ctx.restore();
  }

  const whirlFlip = biting ? (Math.sin(time * 24) >= 0 ? 1 : -1) : facing;
  const shake = biting ? Math.sin(time * 42) * 14 : 0;
  ctx.translate(shake, biting ? Math.abs(Math.cos(time * 32)) * -10 : 0);
  ctx.scale(whirlFlip * 1.15, 1.15);

  // Tail wag
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-36, -24);
  ctx.quadraticCurveTo(-50, -40 + Math.sin(time * 20) * 6, -34, -46);
  ctx.stroke();
  ctx.strokeStyle = '#D98A2B';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  // Legs
  const stride = biting ? 0 : Math.sin(time * 22) * 10;
  ctx.fillStyle = '#C97B20';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;
  [-24, -10, 12, 24].forEach((lx, i) => {
    ctx.save();
    ctx.translate(lx, -14);
    ctx.rotate((i % 2 === 0 ? stride : -stride) * 0.05);
    ctx.beginPath();
    ctx.roundRect(-5, 0, 10, 18, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });

  // Big burly body
  ctx.fillStyle = '#E09634';
  ctx.beginPath();
  ctx.ellipse(0, -24, 38, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Cream chest
  ctx.fillStyle = '#FEF3C7';
  ctx.beginPath();
  ctx.ellipse(22, -18, 16, 13, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Collar
  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(20, -37);
  ctx.lineTo(31, -13);
  ctx.stroke();

  // Head
  ctx.save();
  ctx.translate(32, -35);
  ctx.rotate(biting ? Math.sin(time * 44) * 0.55 : -0.06);
  ctx.fillStyle = '#E09634';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 21, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Pointed Shiba ears
  ctx.beginPath();
  ctx.moveTo(-12, -12);
  ctx.lineTo(-16, -28);
  ctx.lineTo(-2, -17);
  ctx.moveTo(4, -14);
  ctx.lineTo(10, -28);
  ctx.lineTo(14, -12);
  ctx.fill();
  ctx.stroke();

  // Snout + open chomping jaw!
  ctx.fillStyle = '#FEF3C7';
  ctx.beginPath();
  ctx.roundRect(10, -5, 19, 12, 5);
  ctx.fill();
  ctx.stroke();

  // Lower jaw chomp
  const jawOpen = biting ? 4 + Math.abs(Math.sin(time * 30)) * 5 : 8;
  ctx.fillStyle = '#991B1B';
  ctx.beginPath();
  ctx.roundRect(11, 5, 16, jawOpen, 3);
  ctx.fill();
  ctx.stroke();

  // Big white dog teeth!
  ctx.fillStyle = '#FFFFFF';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(13 + i * 4.5, 5);
    ctx.lineTo(15 + i * 4.5, 10);
    ctx.lineTo(17 + i * 4.5, 5);
    ctx.fill();
  }

  // Nose & angry eyes
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(27, -2, 4.5, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(8, -5, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(9.5, -5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  // Fierce brow
  ctx.beginPath();
  ctx.moveTo(2, -11);
  ctx.lineTo(14, -8);
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

export function drawRoomba(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
  ctx.save();
  ctx.translate(x, y);
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 6, 36, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body disc
  ctx.fillStyle = '#1E293B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, -2, 34, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Top rim
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.ellipse(0, -6, 28, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Angry glowing LED ring
  ctx.fillStyle = Math.sin(time * 18) > 0 ? '#38BDF8' : '#F43F5E';
  ctx.beginPath();
  ctx.arc(0, -6, 6, 0, Math.PI * 2);
  ctx.fill();
  // Spinning brush whiskers
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const a = time * 16 + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(22, 1);
    ctx.lineTo(22 + Math.cos(a) * 11, 1 + Math.sin(a) * 5);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawCardboardBox(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  // Front box face
  ctx.fillStyle = '#C99660';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.roundRect(-26, -34, 52, 36, 3);
  ctx.fill();
  ctx.stroke();
  // Tape stripe
  ctx.fillStyle = '#E7C9A2';
  ctx.fillRect(-7, -34, 14, 18);
  ctx.strokeRect(-7, -34, 14, 18);
  // Open top flaps
  ctx.fillStyle = '#B8814B';
  ctx.beginPath();
  ctx.moveTo(-26, -34);
  ctx.lineTo(-34, -44);
  ctx.lineTo(-2, -44);
  ctx.lineTo(0, -34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(26, -34);
  ctx.lineTo(34, -44);
  ctx.lineTo(2, -44);
  ctx.lineTo(0, -34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Fragile paw label
  ctx.fillStyle = '#7C2D12';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CAT BOX', 0, -8);
  ctx.restore();
}

export function drawDayunTruck(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  time: number,
): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(time * 45) * 2);
  ctx.scale(facing, 1);

  // Blazing LED headlight beam ahead of the truck!
  const beam = ctx.createLinearGradient(96, -34, 290, -34);
  beam.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
  beam.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(96, -46);
  ctx.lineTo(290, -96);
  ctx.lineTo(290, 12);
  ctx.lineTo(96, -18);
  ctx.closePath();
  ctx.fill();

  // Heavy cargo trailer box (back)
  ctx.fillStyle = '#E2E8F0';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(-142, -112, 164, 92, 6);
  ctx.fill();
  ctx.stroke();

  // Red Dayun cargo stripe
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(-140, -68, 160, 24);
  ctx.strokeRect(-140, -68, 160, 24);

  // Comedy cargo text!
  ctx.save();
  if (facing < 0) ctx.scale(-1, 1);
  ctx.fillStyle = '#1D1815';
  ctx.font = '900 22px "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('大运重卡', facing < 0 ? 60 : -60, -80);
  ctx.fillStyle = '#FEF08A';
  ctx.font = '900 14px "Noto Sans SC", sans-serif';
  ctx.fillText('百吨王 · 异世界直通车', facing < 0 ? 60 : -60, -51);
  ctx.restore();

  // Cab (Classic bright crimson Dayun cab-over truck head!)
  ctx.fillStyle = '#DC2626';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(24, -104, 78, 84, [8, 14, 4, 4]);
  ctx.fill();
  ctx.stroke();

  // Windshield
  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.roundRect(54, -95, 42, 34, 4);
  ctx.fill();
  ctx.stroke();
  // Windshield reflection
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath();
  ctx.moveTo(62, -92);
  ctx.lineTo(74, -92);
  ctx.lineTo(64, -64);
  ctx.lineTo(56, -64);
  ctx.closePath();
  ctx.fill();

  // Bold chrome grille + bumper
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(76, -54, 24, 24);
  ctx.strokeRect(76, -54, 24, 24);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  for (let gy = -48; gy <= -34; gy += 6) {
    ctx.beginPath();
    ctx.moveTo(78, gy);
    ctx.lineTo(98, gy);
    ctx.stroke();
  }

  // Headlight glow
  ctx.fillStyle = '#FEF08A';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.fillRect(88, -28, 14, 9);
  ctx.strokeRect(88, -28, 14, 9);

  // Heavy bumper
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.roundRect(-146, -24, 254, 14, 4);
  ctx.fill();
  ctx.stroke();

  // 3 Giant spinning truck wheels!
  const wheelRot = time * 26;
  [-110, -56, 62].forEach((wx) => {
    ctx.save();
    ctx.translate(wx, -8);
    ctx.rotate(wheelRot);
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Lug cross
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.lineTo(7, 0);
    ctx.moveTo(0, -7);
    ctx.lineTo(0, 7);
    ctx.stroke();
    ctx.restore();
  });

  // Exhaust smoke pipe
  ctx.fillStyle = '#64748B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.fillRect(16, -124, 9, 26);
  ctx.strokeRect(16, -124, 9, 26);

  ctx.restore();
}

export function drawCatPortrait(
  ctx: CanvasRenderingContext2D,
  appearance: CatAppearance,
  size: number,
  facing: 1 | -1,
  state: CatPose['state'],
  frozen: boolean,
  time: number,
): void {
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  // Warm manga portrait background tint
  ctx.fillStyle = frozen ? '#BAE6FD' : facing > 0 ? '#FEE2E2' : '#DBEAFE';
  ctx.fillRect(0, 0, size, size);

  const tallHead = appearance.earStyle === 'lynx' || appearance.accessory === 'pharaoh_crown' || appearance.bodyType === 'giant';
  ctx.translate(size / 2, size / 2 + (tallHead ? 10 : 6));
  const pScale = (size / 54) * (tallHead ? 0.84 : 1);
  ctx.scale(facing * pScale, pScale);
  if (appearance.bodyType === 'giant' || appearance.pattern === 'smoke') {
    drawLionMane(ctx, appearance, -6, 13, 18);
  }
  drawCatHead(ctx, appearance, -4, 0, 19, {
    facing: 1,
    time,
    state,
    animPhase: 0.4,
    airplaneEars: state === 'attack' || state === 'skill' || state === 'ultimate' || state === 'hurt',
    gumBubble: state === 'chewing' ? 0.65 : 0,
  });
  ctx.restore();

  if (frozen) {
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#0369A1';
    ctx.font = '900 11px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('叮咚基', size / 2, size - 4);
    ctx.restore();
  }
}

export function drawCucumber(ctx: CanvasRenderingContext2D, x: number, y: number, rot = 0, scale = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(rot);
  ctx.fillStyle = '#16A34A';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Cucumber highlight & bumps
  ctx.fillStyle = '#86EFAC';
  for (let i = -12; i <= 12; i += 6) {
    ctx.beginPath();
    ctx.arc(i, -2, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawCatnipCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  time: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  // Psychedelic swirling mint-green catnip mist zone!
  const grad = ctx.createRadialGradient(0, 0, 12, 0, 0, radius);
  grad.addColorStop(0, 'rgba(16, 185, 129, 0.56)');
  grad.addColorStop(0.65, 'rgba(52, 211, 153, 0.34)');
  grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius, radius * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pulsing outer ring
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.78)';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 7]);
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 0.94, radius * 0.46, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Floating catnip puffs, leaves & trippy hearts!
  for (let i = 0; i < 6; i++) {
    const a = time * 1.9 + i * 1.05;
    const px = Math.cos(a) * (radius * 0.58);
    const py = Math.sin(a) * (radius * 0.25) - 18 - Math.abs(Math.sin(time * 3 + i)) * 26;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(110, 231, 183, 0.65)' : 'rgba(244, 114, 182, 0.72)';
    ctx.beginPath();
    ctx.arc(px, py, 12 + (i % 3) * 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = i % 2 === 0 ? '#065F46' : '#BE185D';
    ctx.fillText(i % 2 === 0 ? '🌿' : '❤', px, py + 5);
  }
  ctx.restore();
}

export function drawGiantGoose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  time: number,
  pecking: boolean,
): void {
  // Iconic Village Boss White Goose (村口霸王大白鹅) with massive flapping wings!
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * 1.25, 1.25);
  const flap = Math.sin(time * 28) * 18;
  const peckLunge = pecking ? Math.sin(time * 36) * 12 : 0;

  // Wide flapping back wing (huge Y-axis visual presence!)
  ctx.fillStyle = '#E2E8F0';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(-10, -26);
  ctx.quadraticCurveTo(-36, -68 + flap, 12, -58 + flap * 0.6);
  ctx.quadraticCurveTo(20, -34, 8, -20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Orange webbed feet sprinting!
  const step = Math.sin(time * 24) * 9;
  ctx.strokeStyle = '#EA580C';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-6, -10);
  ctx.lineTo(-10 + step, 4);
  ctx.moveTo(8, -10);
  ctx.lineTo(12 - step, 4);
  ctx.stroke();

  // Plump white goose body
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(-4, -22, 34, 20, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Front flapping wing
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(-16, -24);
  ctx.quadraticCurveTo(-40, -54 - flap, 6, -42 - flap * 0.5);
  ctx.quadraticCurveTo(10, -20, -16, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Aggressive long lunging S-neck & head!
  ctx.strokeStyle = INK;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(20, -26);
  ctx.quadraticCurveTo(34, -46, 46 + peckLunge, -38);
  ctx.stroke();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 9;
  ctx.stroke();

  // Head + furious eyebrow + honking orange knobbed beak!
  const hx = 48 + peckLunge;
  const hy = -38;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(hx, hy, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Knob & wide open honking beak
  ctx.fillStyle = '#F97316';
  ctx.beginPath();
  ctx.arc(hx + 7, hy - 8, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(hx + 8, hy - 5);
  ctx.lineTo(hx + 26, hy - 9);
  ctx.lineTo(hx + 10, hy);
  ctx.lineTo(hx + 24, hy + 7);
  ctx.lineTo(hx + 7, hy + 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Angry eye!
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(hx + 2, hy - 2, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(hx - 4, hy - 7);
  ctx.lineTo(hx + 7, hy - 4);
  ctx.stroke();
  ctx.restore();
}

export function drawFloorShark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  time: number,
  erupting: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  if (!erupting) {
    // Slicing water rift + giant grey dorsal fin tracking across the arena floor!
    ctx.fillStyle = 'rgba(14, 165, 233, 0.35)';
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 56, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.scale(facing, 1);
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-26, 2);
    ctx.quadraticCurveTo(-8, -56, 22, -46);
    ctx.quadraticCurveTo(8, -18, 18, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Massive Naruto Kisame-style Great White Shark erupting straight UP in a turquoise water geyser!
    const surge = Math.sin(time * 24) * 5;
    const grad = ctx.createLinearGradient(0, 12, 0, -180);
    grad.addColorStop(0, 'rgba(2, 132, 199, 0.86)');
    grad.addColorStop(0.65, 'rgba(56, 189, 248, 0.72)');
    grad.addColorStop(1, 'rgba(224, 242, 254, 0.25)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, -68, 72, 92, 0, 0, Math.PI * 2);
    ctx.fill();

    // Giant Shark Head bursting upward!
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-54, 8);
    ctx.quadraticCurveTo(-52, -135 + surge, 0, -158 + surge);
    ctx.quadraticCurveTo(52, -135 + surge, 54, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // White shark underbelly + wide chomping crimson mouth with razor teeth!
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.ellipse(0, -34 + surge, 34, 48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#991B1B';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, -88 + surge, 38, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Sharp white teeth rows!
    ctx.fillStyle = '#FFFFFF';
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 10 - 4, -108 + surge);
      ctx.lineTo(i * 10, -94 + surge);
      ctx.lineTo(i * 10 + 4, -108 + surge);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(i * 10 - 4, -68 + surge);
      ctx.lineTo(i * 10, -82 + surge);
      ctx.lineTo(i * 10 + 4, -68 + surge);
      ctx.fill();
    }
    // Fierce yellow shark eyes
    ctx.fillStyle = '#FEF08A';
    [-26, 26].forEach((ex) => {
      ctx.beginPath();
      ctx.arc(ex, -118 + surge, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
  }
  ctx.restore();
}
