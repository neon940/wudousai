import { drawCat } from './catRenderer';
import type { ArenaSpec, CatAppearance } from './types';

export const STAGE_W = 1200;
export const STAGE_H = 675;
export const FLOOR_Z_MIN = 365;
export const FLOOR_Z_MAX = 595;
export const STAGE_X_MIN = 75;
export const STAGE_X_MAX = 1125;

export function drawArenaBackground(
  ctx: CanvasRenderingContext2D,
  arena: ArenaSpec,
  time: number,
): void {
  const { palette } = arena;

  // Sky / Backdrop gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, FLOOR_Z_MIN);
  skyGrad.addColorStop(0, palette.skyTop);
  skyGrad.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, STAGE_W, FLOOR_Z_MIN);

  // Arena-specific background storytelling
  if (arena.id === 'coder_desk') {
    drawCoderDeskBackdrop(ctx, time);
  } else if (arena.id === 'living_room') {
    drawLivingRoomBackdrop(ctx, time);
  } else if (arena.id === 'kitchen_counter') {
    drawKitchenBackdrop(ctx, time);
  } else if (arena.id === 'winter_snow') {
    drawWinterSnowBackdrop(ctx, time);
  } else {
    drawMidnightAlleyBackdrop(ctx, time);
  }

  // Walkable 2.5D duel floor belt
  const floorGrad = ctx.createLinearGradient(0, FLOOR_Z_MIN - 20, 0, STAGE_H);
  floorGrad.addColorStop(0, palette.floorTop);
  floorGrad.addColorStop(1, palette.floorBottom);
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, FLOOR_Z_MIN - 20, STAGE_W, STAGE_H - FLOOR_Z_MIN + 20);

  // Top edge ink trim
  ctx.strokeStyle = '#1D1815';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Z_MIN - 20);
  ctx.lineTo(STAGE_W, FLOOR_Z_MIN - 20);
  ctx.stroke();

  // Perspective floor lines for crisp 2.5D spatial readability
  ctx.save();
  ctx.strokeStyle = palette.line;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 2;
  for (let i = 1; i <= 3; i++) {
    const fy = FLOOR_Z_MIN - 20 + i * 78;
    ctx.beginPath();
    ctx.moveTo(0, fy);
    ctx.lineTo(STAGE_W, fy);
    ctx.stroke();
  }
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(STAGE_W / 2 + i * 130, FLOOR_Z_MIN - 20);
    ctx.lineTo(STAGE_W / 2 + i * 210, STAGE_H);
    ctx.stroke();
  }
  ctx.restore();

  // Subtle dojo center arena ring
  ctx.save();
  ctx.strokeStyle = palette.accent;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 4;
  ctx.setLineDash([16, 10]);
  ctx.beginPath();
  ctx.ellipse(STAGE_W / 2, (FLOOR_Z_MIN + FLOOR_Z_MAX) / 2, 230, 74, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Coder desk warm stamina zone highlight
  if (arena.id === 'coder_desk') {
    const pulse = 0.18 + Math.sin(time * 3.5) * 0.06;
    ctx.save();
    ctx.fillStyle = `rgba(251, 191, 36, ${pulse})`;
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(STAGE_W / 2, FLOOR_Z_MIN + 48, 130, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FEF3C7';
    ctx.font = 'bold 13px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('☀ 暖机散热区 (回耐+)', STAGE_W / 2, FLOOR_Z_MIN + 52);
    ctx.restore();
  }

  // Winter snow arena: icy patch + warm brazier zone + falling foreground snow
  if (arena.id === 'winter_snow') {
    ctx.save();
    // Slippery ice lake patch in center
    ctx.fillStyle = 'rgba(125, 211, 252, 0.38)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(STAGE_W / 2, (FLOOR_Z_MIN + FLOOR_Z_MAX) / 2 + 12, 210, 62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0369A1';
    ctx.font = 'bold 13px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('❄ 滑溜溜冰面 · 久站冻爪 / K.O.速冻叮咚基 ❄', STAGE_W / 2, (FLOOR_Z_MIN + FLOOR_Z_MAX) / 2 + 16);

    // Warm brazier safe edge spots left & right to thaw frost!
    [135, STAGE_W - 135].forEach((bx) => {
      const glow = 0.22 + Math.sin(time * 5) * 0.06;
      ctx.fillStyle = `rgba(251, 146, 60, ${glow})`;
      ctx.beginPath();
      ctx.ellipse(bx, FLOOR_Z_MIN + 30, 56, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9A3412';
      ctx.strokeStyle = '#1D1815';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(bx - 16, FLOOR_Z_MIN + 4, 32, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(bx, FLOOR_Z_MIN + 4, 10 + Math.sin(time * 12) * 2, 0, Math.PI * 2);
      ctx.fill();
    });

    // Drifting snowflakes across arena
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (let i = 0; i < 46; i++) {
      const sx = ((i * 97 + Math.sin(time * 1.4 + i) * 35 + time * 26) % (STAGE_W + 40)) - 20;
      const sy = ((i * 53 + time * (48 + (i % 4) * 14)) % STAGE_H);
      const r = 2 + (i % 3) * 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawCoderDeskBackdrop(ctx: CanvasRenderingContext2D, time: number): void {
  // Huge dual monitors glowing with cat-code
  ctx.save();
  // Monitor stand
  ctx.fillStyle = '#0F172A';
  ctx.strokeStyle = '#1D1815';
  ctx.lineWidth = 4;
  ctx.fillRect(560, 290, 80, 60);
  ctx.strokeRect(560, 290, 80, 60);

  // Main Ultrawide Monitor
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.roundRect(260, 56, 680, 244, 14);
  ctx.fill();
  ctx.stroke();

  // Screen interior
  ctx.fillStyle = '#0B1324';
  ctx.fillRect(278, 74, 644, 208);

  // Scrolling hilarious CatOS code lines
  ctx.font = 'bold 14px Consolas, monospace';
  const lines = [
    'const cat = new CatOS({ brainCells: 1 });',
    'if (seeCucumber()) cat.jump(Infinity);',
    'while (hour === 3) { zoomies.run({ speed: 999 }); }',
    'try { sleep(); } catch (e) { knockOver(coffeeCup); }',
    '// WARNING: OrangeBrain.share() returned 404',
    'export function summonDog() { return "咬住了!!"; }',
    'cat.state = "liquid"; // physics disabled',
  ];
  const scroll = (time * 18) % 28;
  ctx.save();
  ctx.beginPath();
  ctx.rect(282, 78, 636, 200);
  ctx.clip();
  lines.forEach((line, i) => {
    ctx.fillStyle = i % 3 === 0 ? '#22D3EE' : i % 3 === 1 ? '#FACC15' : '#4ADE80';
    ctx.globalAlpha = 0.72;
    ctx.fillText(line, 304, 108 + i * 28 - scroll * 0.4);
  });
  ctx.restore();

  // Desk lamp left
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#1D1815';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(95, 346);
  ctx.lineTo(130, 170);
  ctx.lineTo(205, 130);
  ctx.stroke();
  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.moveTo(185, 118);
  ctx.lineTo(235, 140);
  ctx.lineTo(190, 165);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Warm cone of light
  const lampGrad = ctx.createRadialGradient(205, 160, 10, 210, 320, 240);
  lampGrad.addColorStop(0, 'rgba(253, 224, 71, 0.28)');
  lampGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = lampGrad;
  ctx.beginPath();
  ctx.moveTo(190, 155);
  ctx.lineTo(360, 355);
  ctx.lineTo(60, 355);
  ctx.closePath();
  ctx.fill();

  // Sticky notes right
  const notes = [
    { x: 980, y: 120, c: '#FDE047', t: 'BUG!' },
    { x: 1055, y: 155, c: '#FDA4AF', t: '喂猫!' },
    { x: 1005, y: 215, c: '#67E8F9', t: 'TODO' },
  ];
  notes.forEach((n) => {
    ctx.fillStyle = n.c;
    ctx.strokeStyle = '#1D1815';
    ctx.lineWidth = 2.5;
    ctx.fillRect(n.x, n.y, 62, 58);
    ctx.strokeRect(n.x, n.y, 62, 58);
    ctx.fillStyle = '#1D1815';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(n.t, n.x + 12, n.y + 34);
  });

  // Mechanical keyboard strip along top of desk
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.roundRect(330, 312, 540, 32, 6);
  ctx.fill();
  ctx.stroke();
  for (let k = 0; k < 16; k++) {
    ctx.fillStyle = k % 5 === 0 ? '#F97316' : '#E2E8F0';
    ctx.fillRect(344 + k * 32, 318, 24, 18);
  }
  ctx.restore();
}

function drawLivingRoomBackdrop(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save();
  // Big sunlit window
  ctx.fillStyle = '#BAE6FD';
  ctx.strokeStyle = '#1D1815';
  ctx.lineWidth = 4;
  ctx.fillRect(140, 48, 320, 220);
  ctx.strokeRect(140, 48, 320, 220);
  // Window panes
  ctx.beginPath();
  ctx.moveTo(300, 48);
  ctx.lineTo(300, 268);
  ctx.moveTo(140, 158);
  ctx.lineTo(460, 158);
  ctx.stroke();

  // Drifting clouds outside
  ctx.fillStyle = '#FFFFFF';
  const cx = 180 + ((time * 12) % 240);
  ctx.beginPath();
  ctx.arc(cx, 105, 18, 0, Math.PI * 2);
  ctx.arc(cx + 18, 100, 22, 0, Math.PI * 2);
  ctx.arc(cx + 38, 106, 16, 0, Math.PI * 2);
  ctx.fill();

  // Diagonal warm sunbeams
  ctx.fillStyle = 'rgba(255, 247, 200, 0.24)';
  ctx.beginPath();
  ctx.moveTo(140, 268);
  ctx.lineTo(460, 268);
  ctx.lineTo(640, 420);
  ctx.lineTo(240, 420);
  ctx.closePath();
  ctx.fill();

  // Cozy sofa
  ctx.fillStyle = '#D97757';
  ctx.strokeStyle = '#1D1815';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(510, 175, 420, 175, 18);
  ctx.fill();
  ctx.stroke();
  // Cushions
  ctx.fillStyle = '#E88D6D';
  ctx.beginPath();
  ctx.roundRect(535, 250, 180, 95, 12);
  ctx.roundRect(725, 250, 180, 95, 12);
  ctx.fill();
  ctx.stroke();
  // Paw pillow
  ctx.fillStyle = '#FEF3C7';
  ctx.beginPath();
  ctx.roundRect(555, 202, 72, 62, 10);
  ctx.fill();
  ctx.stroke();

  // Cat tree on the right
  ctx.fillStyle = '#B48354';
  ctx.fillRect(1015, 160, 26, 188);
  ctx.strokeRect(1015, 160, 26, 188);
  ctx.fillStyle = '#F3E5D0';
  ctx.beginPath();
  ctx.roundRect(965, 145, 130, 24, 8);
  ctx.roundRect(980, 238, 100, 20, 8);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawKitchenBackdrop(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save();
  // Tile wall
  ctx.fillStyle = '#E2ECEB';
  ctx.fillRect(0, 0, STAGE_W, FLOOR_Z_MIN - 20);
  ctx.strokeStyle = 'rgba(30, 58, 58, 0.16)';
  ctx.lineWidth = 2;
  for (let x = 0; x < STAGE_W; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, FLOOR_Z_MIN - 20);
    ctx.stroke();
  }
  for (let y = 0; y < FLOOR_Z_MIN - 20; y += 52) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(STAGE_W, y);
    ctx.stroke();
  }

  // Hanging cabinets
  ctx.fillStyle = '#335C5C';
  ctx.strokeStyle = '#1D1815';
  ctx.lineWidth = 3.5;
  [70, 290, 740, 960].forEach((x) => {
    ctx.fillRect(x, 22, 190, 140);
    ctx.strokeRect(x, 22, 190, 140);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(x + 86, 134, 18, 8);
    ctx.fillStyle = '#335C5C';
  });

  // Night window in middle with crescent moon
  ctx.fillStyle = '#0F2537';
  ctx.fillRect(505, 36, 210, 165);
  ctx.strokeRect(505, 36, 210, 165);
  ctx.fillStyle = '#FEF08A';
  ctx.beginPath();
  ctx.arc(650, 88, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0F2537';
  ctx.beginPath();
  ctx.arc(660, 82, 19, 0, Math.PI * 2);
  ctx.fill();

  // Hanging pans & utensils
  ctx.strokeStyle = '#1D1815';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(100, 210);
  ctx.lineTo(440, 210);
  ctx.stroke();
  [160, 250, 355].forEach((px, i) => {
    const sway = Math.sin(time * 1.5 + i) * 0.04;
    ctx.save();
    ctx.translate(px, 210);
    ctx.rotate(sway);
    ctx.fillStyle = i === 1 ? '#B45309' : '#475569';
    ctx.fillRect(-4, 0, 8, 42);
    ctx.beginPath();
    ctx.arc(0, 62, 24 + i * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });

  // Microwave & Danger Cucumber Poster right
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(835, 220, 155, 118);
  ctx.strokeRect(835, 220, 155, 118);
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(850, 236, 95, 84);
  ctx.fillStyle = '#22C55E';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('03:00', 950, 256);

  ctx.restore();
}

function drawWinterSnowBackdrop(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save();
  // Winter aurora shimmer
  const aurora = ctx.createLinearGradient(160, 20, 1020, 180);
  aurora.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
  aurora.addColorStop(0.5, 'rgba(167, 243, 208, 0.22)');
  aurora.addColorStop(1, 'rgba(196, 181, 253, 0.16)');
  ctx.fillStyle = aurora;
  ctx.beginPath();
  ctx.moveTo(100, 120);
  ctx.quadraticCurveTo(420, 35 + Math.sin(time * 1.1) * 18, 720, 110);
  ctx.quadraticCurveTo(960, 155 + Math.cos(time * 0.9) * 16, 1140, 70);
  ctx.lineTo(1140, 200);
  ctx.lineTo(100, 200);
  ctx.closePath();
  ctx.fill();

  // Snow-capped distant mountains
  ctx.fillStyle = '#5B8BB4';
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Z_MIN);
  ctx.lineTo(220, 175);
  ctx.lineTo(430, 290);
  ctx.lineTo(660, 145);
  ctx.lineTo(920, 285);
  ctx.lineTo(1120, 165);
  ctx.lineTo(STAGE_W, 250);
  ctx.lineTo(STAGE_W, FLOOR_Z_MIN);
  ctx.closePath();
  ctx.fill();

  // Snow caps on peaks
  ctx.fillStyle = '#F0F9FF';
  [
    [220, 175, 42],
    [660, 145, 52],
    [1120, 165, 44],
  ].forEach(([px, py, s]) => {
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px - s, py + s * 0.8);
    ctx.lineTo(px - s * 0.3, py + s * 0.6);
    ctx.lineTo(px, py + s * 0.85);
    ctx.lineTo(px + s * 0.4, py + s * 0.62);
    ctx.lineTo(px + s, py + s * 0.8);
    ctx.closePath();
    ctx.fill();
  });

  // Snowy wooden Japanese dojo fence along back edge
  ctx.fillStyle = '#6B4E3D';
  ctx.strokeStyle = '#1D1815';
  ctx.lineWidth = 3;
  for (let fx = 40; fx < STAGE_W; fx += 96) {
    ctx.fillRect(fx, 265, 22, 84);
    ctx.strokeRect(fx, 265, 22, 84);
  }
  ctx.fillRect(0, 286, STAGE_W, 14);
  ctx.strokeRect(0, 286, STAGE_W, 14);
  // Snow blanket on fence top
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(0, 278, STAGE_W, 12, 6);
  ctx.fill();
  ctx.stroke();

  // Cute Cat-Shaped Snowman on the left!
  ctx.save();
  ctx.translate(155, 326);
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#1D1815';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, -14, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -48, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Snow-cat ears
  ctx.beginPath();
  ctx.moveTo(-16, -60);
  ctx.lineTo(-18, -76);
  ctx.lineTo(-4, -66);
  ctx.moveTo(16, -60);
  ctx.lineTo(18, -76);
  ctx.lineTo(4, -66);
  ctx.fill();
  ctx.stroke();
  // Red scarf + coal eyes
  ctx.fillStyle = '#EF4444';
  ctx.fillRect(-18, -32, 36, 8);
  ctx.strokeRect(-18, -32, 36, 8);
  ctx.fillStyle = '#1D1815';
  ctx.beginPath();
  ctx.arc(-7, -50, 2.5, 0, Math.PI * 2);
  ctx.arc(7, -50, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Cozy snowy pine trees right
  [975, 1085].forEach((tx, idx) => {
    const h = idx === 0 ? 1.05 : 0.85;
    ctx.save();
    ctx.translate(tx, 344);
    ctx.scale(h, h);
    ctx.fillStyle = '#166534';
    ctx.strokeStyle = '#1D1815';
    ctx.lineWidth = 3;
    [0, -45, -85].forEach((ty, tier) => {
      const w = 52 - tier * 10;
      ctx.beginPath();
      ctx.moveTo(0, ty - 60);
      ctx.lineTo(-w, ty);
      ctx.lineTo(w, ty);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // White snow frosting on branches
      ctx.fillStyle = '#F0F9FF';
      ctx.beginPath();
      ctx.moveTo(0, ty - 60);
      ctx.lineTo(-w * 0.52, ty - 28);
      ctx.lineTo(w * 0.52, ty - 28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#166534';
    });
    ctx.restore();
  });

  ctx.restore();
}

function drawMidnightAlleyBackdrop(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save();
  // Full moon behind clouds
  ctx.fillStyle = '#FEF9C3';
  ctx.shadowColor = '#FDE047';
  ctx.shadowBlur = 35;
  ctx.beginPath();
  ctx.arc(930, 108, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Distant silhouettes of rooftops & chimneys
  ctx.fillStyle = '#191730';
  const roofs = [
    [0, 210, 180, 160],
    [160, 165, 190, 200],
    [340, 225, 210, 140],
    [540, 185, 220, 180],
    [740, 235, 210, 130],
    [930, 175, 270, 190],
  ];
  roofs.forEach(([x, y, w, h]) => {
    ctx.fillRect(x, y, w, h);
    // Warm lit apartment windows
    ctx.fillStyle = '#F59E0B';
    ctx.globalAlpha = 0.55;
    for (let wx = x + 22; wx < x + w - 26; wx += 42) {
      ctx.fillRect(wx, y + 26, 18, 24);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#191730';
  });

  // Glowing Japanese Izakaya Lanterns strung across top!
  ctx.strokeStyle = '#1D1815';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 88);
  ctx.quadraticCurveTo(STAGE_W / 2, 162, STAGE_W, 88);
  ctx.stroke();

  const lanternX = [170, 370, 600, 830, 1030];
  lanternX.forEach((lx, i) => {
    const t = lx / STAGE_W;
    const ly = 88 + Math.sin(t * Math.PI) * 38;
    const swing = Math.sin(time * 2.2 + i) * 0.08;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(swing);
    ctx.fillStyle = i % 2 === 0 ? '#EF4444' : '#F97316';
    ctx.shadowColor = '#EF4444';
    ctx.shadowBlur = 18;
    ctx.strokeStyle = '#1D1815';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 22, 17, 23, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#FEF3C7';
    ctx.font = 'bold 14px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(i % 2 === 0 ? '吴' : '斗', 0, 27);
    ctx.restore();
  });

  // Diagonal rain streaks
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 42; i++) {
    const rx = ((i * 73 + time * 180) % (STAGE_W + 120)) - 60;
    const ry = ((i * 49 + time * 520) % (FLOOR_Z_MIN + 40)) - 20;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 10, ry + 26);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawUltimateCutIn(
  ctx: CanvasRenderingContext2D,
  name: string,
  ultTitle: string,
  appearance: CatAppearance,
  accent: string,
  progress: number, // 0..1
): void {
  ctx.save();
  // Darken arena dramatically
  ctx.fillStyle = `rgba(12, 10, 18, ${Math.min(0.72, progress * 3)})`;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);

  // Diagonal manga speed strip
  const bandH = 210;
  const bandY = STAGE_H / 2 - bandH / 2;
  ctx.save();
  ctx.translate(0, bandY);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, STAGE_W, bandH);

  // Dynamic speed lines inside band
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 18; i++) {
    const ly = ((i * 29) % bandH);
    const lx = ((progress * 1800 + i * 190) % (STAGE_W + 300)) - 200;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx + 240, ly);
    ctx.stroke();
  }

  // Thick black comic bars top & bottom
  ctx.fillStyle = '#1D1815';
  ctx.fillRect(0, -10, STAGE_W, 14);
  ctx.fillRect(0, bandH - 4, STAGE_W, 14);

  // Huge zoomed cat portrait sliding in
  const slideX = 250 + Math.min(1, progress * 3.5) * 60;
  drawCat(ctx, appearance, slideX, bandH - 22, 2.35, {
    facing: 1,
    time: progress * 6,
    state: 'ultimate',
    animPhase: 0.5,
    airplaneEars: true,
    puffed: true,
  });

  // Bold anime ultimate text
  ctx.fillStyle = '#1D1815';
  ctx.font = '900 26px "Noto Sans SC", sans-serif';
  ctx.fillText(`${name} · 奥义发动！`, 474, 72);
  ctx.fillStyle = '#FEF08A';
  ctx.fillText(`${name} · 奥义发动！`, 470, 68);

  ctx.font = '900 62px "Noto Sans SC", sans-serif';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#1D1815';
  ctx.strokeText(ultTitle, 470, 152);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(ultTitle, 470, 152);

  ctx.restore();
  ctx.restore();
}
