import {
  ActivePowerUps,
  Banana,
  Branch,
  Mushroom,
  PowerUpPickup,
  SkinId,
  Toucan,
  TrailId,
  Vine,
} from './types';
import { getSkinDef, getTrailDef, POWER_UPS } from './catalog';
import { BiomePalette } from './physics';
import { PIXELS_PER_METER } from './worldGen';

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  shape: 'circle' | 'leaf' | 'spark';
  rot: number;
  vrot: number;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
}

export interface MonkeyRenderState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  onVine: boolean;
  scaleX: number;
  scaleY: number;
  runCycle: number;
  skin: SkinId;
  trail: TrailId;
  dashing: boolean;
  fever: boolean;
  invulnTimer: number;
  powerUps: ActivePowerUps;
}

export interface RivalRenderState {
  name: string;
  x: number; // world px
  y: number; // world px
  skin: SkinId;
  gapMeters: number;
}

export interface RenderFrame {
  width: number;
  height: number;
  worldScale: number;
  cameraX: number;
  cameraY: number;
  shakeX: number;
  shakeY: number;
  time: number;
  biome: BiomePalette;
  branches: Branch[];
  vines: Vine[];
  bananas: Banana[];
  mushrooms: Mushroom[];
  powerUps: PowerUpPickup[];
  toucans: Toucan[];
  monkey: MonkeyRenderState;
  rival: RivalRenderState | null;
  bestDistanceMeters: number;
  particles: Particle[];
  floatingTexts: FloatingText[];
  feverFlash: number;
  isTitle: boolean;
}

let cachedSkyKey = '';
let cachedSkyGrad: CanvasGradient | null = null;
let cachedHaloKey = '';
let cachedHaloGrad: CanvasGradient | null = null;

export function drawGameFrame(ctx: CanvasRenderingContext2D, frame: RenderFrame): void {
  const { width, height, biome, cameraX, cameraY, time, worldScale } = frame;

  // 1. Cached Sky gradient
  const skyKey = `${width}:${height}:${biome.skyTop}:${biome.skyMid}:${biome.skyBot}`;
  if (skyKey !== cachedSkyKey || !cachedSkyGrad) {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, biome.skyTop);
    sky.addColorStop(0.58, biome.skyMid);
    sky.addColorStop(1, biome.skyBot);
    cachedSkyGrad = sky;
    cachedSkyKey = skyKey;
  }
  ctx.fillStyle = cachedSkyGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Warm sun disc + cached halo
  const sunX = width * 0.76;
  const sunY = height * 0.24;
  const haloKey = `${width}:${height}`;
  if (haloKey !== cachedHaloKey || !cachedHaloGrad) {
    const halo = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, height * 0.34);
    halo.addColorStop(0, 'rgba(255, 250, 220, 0.7)');
    halo.addColorStop(0.4, 'rgba(254, 240, 138, 0.22)');
    halo.addColorStop(1, 'rgba(254, 240, 138, 0)');
    cachedHaloGrad = halo;
    cachedHaloKey = haloKey;
  }
  ctx.fillStyle = cachedHaloGrad;
  ctx.fillRect(sunX - height * 0.34, sunY - height * 0.34, height * 0.68, height * 0.68);

  ctx.fillStyle = biome.sunColor;
  ctx.beginPath();
  ctx.arc(sunX, sunY, Math.min(width, height) * 0.068, 0, Math.PI * 2);
  ctx.fill();

  // Diagonal sunlit god-rays
  ctx.fillStyle = 'rgba(254, 249, 195, 0.08)';
  for (let i = 0; i < 4; i++) {
    const rx = ((width * 0.2 + i * 320 - cameraX * 0.04) % (width + 400)) - 200;
    ctx.beginPath();
    ctx.moveTo(rx, 0);
    ctx.lineTo(rx + 120, 0);
    ctx.lineTo(rx - 140, height);
    ctx.lineTo(rx - 280, height);
    ctx.closePath();
    ctx.fill();
  }

  // 3. Far & Mid Parallax Jungle Silhouettes
  drawParallaxLayer(ctx, width, height, cameraX * 0.08, biome.farTree, 0.56, 190, 0.68);
  drawFogBand(ctx, width, height, biome.fogColor, height * 0.44);
  drawParallaxLayer(ctx, width, height, cameraX * 0.22, biome.midTree, 0.46, 250, 0.85);
  drawFogBand(ctx, width, height, biome.fogColor, height * 0.66);

  // Ambient floating jungle pollen / fireflies
  ctx.save();
  for (let i = 0; i < 24; i++) {
    const px = ((i * 197 + time * 18 - cameraX * 0.3) % (width + 80) + (width + 80)) % (width + 80) - 40;
    const py = ((i * 113 + Math.sin(time * 0.9 + i) * 32) % (height * 0.88)) + 20;
    const pulse = 0.35 + 0.45 * Math.sin(time * 2.4 + i * 1.7);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = i % 3 === 0 ? '#fef08a' : '#d1fae5';
    ctx.beginPath();
    ctx.arc(px, py, i % 4 === 0 ? 3.2 : 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 4. World-space render
  ctx.save();
  ctx.scale(worldScale, worldScale);
  ctx.translate(-cameraX + frame.shakeX, -cameraY + frame.shakeY);

  const viewW = width / worldScale;
  const minX = cameraX - 240;
  const maxX = cameraX + viewW + 260;

  // Background trunks & branches
  for (let i = 0; i < frame.branches.length; i++) {
    const b = frame.branches[i];
    if (b.x + b.width < minX || b.x > maxX || b.crumbled) continue;
    drawTreeBranch(ctx, b, biome, time, cameraY + height / worldScale + 120);
  }

  // Personal Best flag planted in world
  if (frame.bestDistanceMeters > 25 && !frame.isTitle) {
    const pbX = frame.bestDistanceMeters * PIXELS_PER_METER;
    if (pbX >= minX && pbX <= maxX) {
      drawFlagPost(ctx, pbX, 180, 480, 'PB', '#f59e0b', '#fef3c7');
    }
  }

  // Hanging vines
  for (let i = 0; i < frame.vines.length; i++) {
    const v = frame.vines[i];
    if (v.anchorX < minX - 180 || v.anchorX > maxX + 180) continue;
    drawVine(ctx, v);
  }

  // Bouncy mushrooms
  for (let i = 0; i < frame.mushrooms.length; i++) {
    const m = frame.mushrooms[i];
    if (m.x < minX || m.x > maxX) continue;
    drawMushroom(ctx, m);
  }

  // Bananas
  for (let i = 0; i < frame.bananas.length; i++) {
    const ba = frame.bananas[i];
    if (ba.collected || ba.x < minX || ba.x > maxX) continue;
    drawBanana(ctx, ba, time);
  }

  // Power-ups
  for (let i = 0; i < frame.powerUps.length; i++) {
    const p = frame.powerUps[i];
    if (p.collected || p.x < minX || p.x > maxX) continue;
    drawPowerUpPickup(ctx, p, time);
  }

  // Toucans
  for (let i = 0; i < frame.toucans.length; i++) {
    const t = frame.toucans[i];
    if (t.x < minX - 120 || t.x > maxX + 160) continue;
    drawToucan(ctx, t, time);
  }

  // Ghost / Live Race Rival Monkey
  if (frame.rival) {
    drawRivalMonkey(ctx, frame.rival, time);
  }

  // Player Monkey
  drawMonkey(ctx, frame.monkey, time);

  // Pooled particles
  for (let i = 0; i < frame.particles.length; i++) {
    const p = frame.particles[i];
    if (!p.active) continue;
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.shape === 'leaf') {
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size * 1.4, p.size * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === 'spark') {
      ctx.fillRect(-p.size, -p.size * 0.35, p.size * 2, p.size * 0.7);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Floating score/combo texts
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < frame.floatingTexts.length; i++) {
    const ft = frame.floatingTexts[i];
    if (!ft.active) continue;
    const alpha = Math.max(0, Math.min(1, (ft.life / ft.maxLife) * 1.4));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '800 20px "Bricolage Grotesque", sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(15, 23, 18, 0.85)';
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }

  ctx.restore();

  // Screen-space toucan warning arrows on right edge
  for (let i = 0; i < frame.toucans.length; i++) {
    const t = frame.toucans[i];
    if (t.telegraphTimer > 0 && t.koTimer <= 0) {
      const sy = (t.y - cameraY) * worldScale;
      if (sy > 24 && sy < height - 24) {
        const pulse = 0.65 + 0.35 * Math.sin(time * 22);
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.translate(width - 42, sy);
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(-10, -14);
        ctx.lineTo(-10, 14);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fffbeb';
        ctx.font = '800 13px "Bricolage Grotesque", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', -3, 1);
        ctx.restore();
      }
    }
  }

  // Subtle Fever / Hit golden vignette pulse
  if (frame.feverFlash > 0.01) {
    ctx.save();
    ctx.globalAlpha = frame.feverFlash * 0.25;
    ctx.fillStyle = '#fde047';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

const cachedFogGrads = new Map<string, CanvasGradient>();

function drawFogBand(
  ctx: CanvasRenderingContext2D,
  width: number,
  _height: number,
  color: string,
  y: number
): void {
  const key = `${color}:${Math.round(y)}`;
  let g = cachedFogGrads.get(key);
  if (!g) {
    g = ctx.createLinearGradient(0, y - 55, 0, y + 110);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, color);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    cachedFogGrads.set(key, g);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, y - 55, width, 165);
}

function drawParallaxLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scrollX: number,
  color: string,
  baseYRatio: number,
  spacing: number,
  _alpha: number
): void {
  ctx.fillStyle = color;
  const startIdx = Math.floor(scrollX / spacing) - 1;
  const endIdx = startIdx + Math.ceil(width / spacing) + 3;

  // Draw all trunks first, then canopies in one unified fill for crisp overlap-free silhouettes
  for (let i = startIdx; i <= endIdx; i++) {
    const hash = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    const x = i * spacing - scrollX;
    const trunkW = 24 + hash * 42;
    const crownY = height * baseYRatio + (hash - 0.5) * 85;
    ctx.fillRect(x - trunkW * 0.5, crownY, trunkW, height - crownY + 40);
  }

  ctx.beginPath();
  for (let i = startIdx; i <= endIdx; i++) {
    const hash = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    const x = i * spacing - scrollX;
    const crownR = 68 + hash * 60;
    const crownY = height * baseYRatio + (hash - 0.5) * 85;
    ctx.moveTo(x + crownR, crownY);
    ctx.arc(x, crownY, crownR, 0, Math.PI * 2);
    ctx.moveTo(x - crownR * 0.65 + crownR * 0.68, crownY + 26);
    ctx.arc(x - crownR * 0.65, crownY + 26, crownR * 0.68, 0, Math.PI * 2);
    ctx.moveTo(x + crownR * 0.68 + crownR * 0.72, crownY + 22);
    ctx.arc(x + crownR * 0.68, crownY + 22, crownR * 0.72, 0, Math.PI * 2);
  }
  ctx.fill();
}

function drawTreeBranch(
  ctx: CanvasRenderingContext2D,
  b: Branch,
  biome: BiomePalette,
  time: number,
  bottomY: number
): void {
  const shakeX = b.crumbleTimer > 0 ? Math.sin(time * 75) * 4.5 : 0;
  const bx = b.x + shakeX;
  const by = b.y;

  // Trunk descending below
  ctx.fillStyle = b.kind === 'crumble' ? '#574333' : biome.nearTrunk;
  ctx.fillRect(b.trunkX - b.trunkWidth * 0.5 + shakeX, by + 8, b.trunkWidth, Math.max(0, bottomY - by));

  // Trunk bark highlight & shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(b.trunkX + b.trunkWidth * 0.14 + shakeX, by + 8, b.trunkWidth * 0.36, Math.max(0, bottomY - by));
  ctx.fillStyle = 'rgba(255,235,200,0.09)';
  ctx.fillRect(b.trunkX - b.trunkWidth * 0.44 + shakeX, by + 8, b.trunkWidth * 0.16, Math.max(0, bottomY - by));

  // Lush foliage cushion underneath branch
  const leafCount = Math.max(3, Math.floor(b.width / 82));
  ctx.fillStyle = b.kind === 'crumble' ? '#78716c' : biome.canopyLeaf;
  for (let i = 0; i < leafCount; i++) {
    const lx = bx + (i + 0.5) * (b.width / leafCount);
    const ly = by + b.thickness + 4 + (i % 2) * 5;
    ctx.beginPath();
    ctx.ellipse(lx, ly, 46, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Main wooden bough platform
  const r = 14;
  ctx.fillStyle = b.kind === 'crumble' ? '#78563c' : '#6b4226';
  roundRect(ctx, bx, by, b.width, b.thickness, r);
  ctx.fill();

  // Dark bottom bevel for strong figure-ground readability
  ctx.fillStyle = 'rgba(20, 12, 6, 0.36)';
  roundRect(ctx, bx, by + b.thickness - 10, b.width, 10, 6);
  ctx.fill();

  // Top sunlit moss strip
  ctx.fillStyle = b.kind === 'crumble' ? '#a8a29e' : biome.canopyHighlight;
  roundRect(ctx, bx + 6, by, b.width - 12, 10, 6);
  ctx.fill();

  // Crack marks on crumble branches
  if (b.kind === 'crumble') {
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const cx = bx + b.width * (0.25 + i * 0.25);
      ctx.beginPath();
      ctx.moveTo(cx, by + 2);
      ctx.lineTo(cx - 7, by + 13);
      ctx.lineTo(cx + 4, by + 22);
      ctx.stroke();
    }
  }

  // Red thorns hazard
  if (b.hasThorns) {
    const tx = bx + b.thornX;
    const count = Math.floor(b.thornWidth / 12);
    for (let i = 0; i < count; i++) {
      const sx = tx + i * 12;
      ctx.fillStyle = '#4c0519';
      ctx.beginPath();
      ctx.moveTo(sx, by + 2);
      ctx.lineTo(sx + 6, by - 22);
      ctx.lineTo(sx + 12, by + 2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.moveTo(sx + 3, by + 1);
      ctx.lineTo(sx + 6, by - 16);
      ctx.lineTo(sx + 8, by + 1);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Checkered Finish Banner in Race Modes
  if (b.isFinish) {
    const fx = bx + 110;
    drawFlagPost(ctx, fx, by - 170, by + 4, 'FINISH', '#10b981', '#ecfdf5', true);
  }
}

function drawFlagPost(
  ctx: CanvasRenderingContext2D,
  x: number,
  topY: number,
  botY: number,
  label: string,
  color: string,
  textColor: string,
  checkered = false
): void {
  ctx.fillStyle = '#292524';
  ctx.fillRect(x - 4, topY, 8, botY - topY);

  // Banner
  ctx.fillStyle = color;
  roundRect(ctx, x + 4, topY, 84, 34, 8);
  ctx.fill();

  if (checkered) {
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#18181b';
        ctx.fillRect(x + 8 + c * 9, topY + 6 + r * 11, 9, 11);
      }
    }
    ctx.fillStyle = textColor;
    ctx.font = '800 11px "Bricolage Grotesque", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 38, topY + 17);
  } else {
    ctx.fillStyle = textColor;
    ctx.font = '800 14px "Bricolage Grotesque", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 46, topY + 17);
  }
}

function drawVine(ctx: CanvasRenderingContext2D, v: Vine): void {
  const endX = v.anchorX + Math.sin(v.angle) * v.length;
  const endY = v.anchorY + Math.cos(v.angle) * v.length;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(v.anchorX, v.anchorY);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(v.anchorX, v.anchorY);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  // Knot ring handle at end
  ctx.fillStyle = v.grabbed ? '#fde047' : '#fbbf24';
  ctx.beginPath();
  ctx.arc(endX, endY, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}

function drawMushroom(ctx: CanvasRenderingContext2D, m: Mushroom): void {
  const squash = Math.sin(m.bounceAnim * Math.PI) * 0.35;
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.scale(1 + squash, 1 - squash * 0.8);

  // Stem
  ctx.fillStyle = '#fef3c7';
  roundRect(ctx, -10, -24, 20, 26, 6);
  ctx.fill();

  // Cap
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.arc(0, -18, m.radius, Math.PI, 0, false);
  ctx.closePath();
  ctx.fill();

  // Spots
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(-10, -29, 4.5, 0, Math.PI * 2);
  ctx.arc(8, -26, 5.2, 0, Math.PI * 2);
  ctx.arc(0, -37, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBanana(ctx: CanvasRenderingContext2D, ba: Banana, time: number): void {
  const bob = Math.sin(time * 4.2 + ba.phase) * 5;
  ctx.save();
  ctx.translate(ba.x, ba.baseY + bob);
  ctx.rotate(Math.sin(time * 2.5 + ba.phase) * 0.14);

  if (ba.golden) {
    ctx.fillStyle = 'rgba(253, 224, 71, 0.34)';
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crescent banana
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0.35, Math.PI * 0.92);
  ctx.stroke();

  ctx.strokeStyle = ba.golden ? '#fef08a' : '#fbbf24';
  ctx.lineWidth = ba.golden ? 9 : 7.5;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0.32, Math.PI * 0.95);
  ctx.stroke();

  ctx.strokeStyle = '#fffbeb';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(-1, -1, 12, 0.55, Math.PI * 0.78);
  ctx.stroke();
  ctx.restore();
}

function drawPowerUpPickup(ctx: CanvasRenderingContext2D, p: PowerUpPickup, time: number): void {
  const meta = POWER_UPS[p.type];
  const bob = Math.sin(time * 3.8 + p.phase) * 7;
  ctx.save();
  ctx.translate(p.x, p.baseY + bob);

  // Halo ring
  ctx.fillStyle = meta.color;
  ctx.globalAlpha = 0.25 + 0.12 * Math.sin(time * 6);
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Token disc
  ctx.fillStyle = meta.color;
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#fffbeb';
  ctx.stroke();

  // Crisp silhouette glyph
  ctx.fillStyle = '#1c1917';
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  if (p.type === 'magnet') {
    ctx.beginPath();
    ctx.arc(0, 1, 7, Math.PI, 0, false);
    ctx.stroke();
    ctx.fillRect(-8, 1, 3, 6);
    ctx.fillRect(5, 1, 3, 6);
  } else if (p.type === 'shield') {
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(8, -5);
    ctx.lineTo(6, 5);
    ctx.lineTo(0, 9);
    ctx.lineTo(-6, 5);
    ctx.lineTo(-8, -5);
    ctx.closePath();
    ctx.fill();
  } else if (p.type === 'rocket') {
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-5, -7);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-5, 7);
    ctx.closePath();
    ctx.fill();
  } else if (p.type === 'glider') {
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 5, -0.35, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.font = '800 13px "Bricolage Grotesque", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('2x', 0, 1);
  }
  ctx.restore();
}

function drawToucan(ctx: CanvasRenderingContext2D, t: Toucan, time: number): void {
  ctx.save();
  ctx.translate(t.x, t.y);
  if (t.koTimer > 0) {
    ctx.rotate(t.koTimer * 14);
    ctx.globalAlpha = Math.max(0, 1 - t.koTimer * 2);
  }
  const flap = Math.sin(time * 16 + t.wingPhase) * 12;

  // Body
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wing
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.ellipse(4, -6 + flap * 0.6, 14, 8, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Bright yellow chest
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(-10, 2, 9, 0, Math.PI * 2);
  ctx.fill();

  // Oversized toucan beak (clear left-facing direction)
  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.moveTo(-16, -6);
  ctx.quadraticCurveTo(-40, -5, -42, 4);
  ctx.lineTo(-16, 6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#e11d48';
  ctx.beginPath();
  ctx.moveTo(-31, -3);
  ctx.lineTo(-42, 4);
  ctx.lineTo(-31, 4);
  ctx.closePath();
  ctx.fill();

  // Eye
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-13, -4, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-14, -4, 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawRivalMonkey(ctx: CanvasRenderingContext2D, r: RivalRenderState, time: number): void {
  ctx.save();
  ctx.globalAlpha = 0.56;
  drawMonkeyBody(
    ctx,
    r.x,
    r.y,
    getSkinDef(r.skin),
    1,
    1,
    time * 12,
    false,
    false,
    false,
    time,
    true
  );
  ctx.restore();

  // Crisp floating rival name & gap tag
  const gapStr = r.gapMeters >= 0 ? `-${Math.round(r.gapMeters)}m` : `+${Math.round(-r.gapMeters)}m`;
  ctx.save();
  ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  const label = `${r.name} · ${gapStr}`;
  const w = ctx.measureText(label).width + 14;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  roundRect(ctx, r.x - w / 2, r.y - 66, w, 20, 6);
  ctx.fill();
  ctx.fillStyle = r.gapMeters >= 0 ? '#6ee7b7' : '#fda4af';
  ctx.fillText(label, r.x, r.y - 52);
  ctx.restore();
}

function drawMonkey(ctx: CanvasRenderingContext2D, m: MonkeyRenderState, time: number): void {
  if (m.invulnTimer > 0 && Math.floor(time * 18) % 2 === 0) {
    ctx.save();
    ctx.globalAlpha = 0.52;
  } else {
    ctx.save();
  }

  // Magnet golden ring
  if (m.powerUps.magnet > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.58)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.arc(m.x, m.y - 20, 48 + Math.sin(time * 10) * 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Fever flame trail aura
  if (m.fever || m.dashing || m.powerUps.rocket > 0) {
    const trail = getTrailDef(m.trail);
    ctx.save();
    ctx.fillStyle = m.powerUps.rocket > 0 ? '#f43f5e' : m.fever ? '#fbbf24' : trail.colors[0];
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.ellipse(m.x - 16, m.y - 20, 38, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawMonkeyBody(
    ctx,
    m.x,
    m.y,
    getSkinDef(m.skin),
    m.scaleX,
    m.scaleY,
    m.runCycle,
    m.grounded,
    m.onVine,
    m.powerUps.glider > 0 && !m.grounded && m.vy > 0,
    time,
    false
  );

  // Rocket coconut jetpack strapped to back
  if (m.powerUps.rocket > 0) {
    ctx.save();
    ctx.translate(m.x - 16, m.y - 22);
    ctx.fillStyle = '#78350f';
    roundRect(ctx, -10, -8, 18, 16, 6);
    ctx.fill();
    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(-10, -4, 6, 8);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(-10, -5);
    ctx.lineTo(-26 - Math.random() * 14, 0);
    ctx.lineTo(-10, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Bamboo shield dome
  if (m.powerUps.shield > 0) {
    ctx.save();
    ctx.strokeStyle = '#34d399';
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(m.x, m.y - 22, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawMonkeyBody(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  skin: ReturnType<typeof getSkinDef>,
  scaleX: number,
  scaleY: number,
  runCycle: number,
  grounded: boolean,
  onVine: boolean,
  gliding: boolean,
  time: number,
  isGhost: boolean
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scaleX, scaleY);

  // Glider Leaf Canopy above head
  if (gliding && !isGhost) {
    ctx.save();
    ctx.translate(0, -64);
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, 11, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#bbf7d0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-26, 2);
    ctx.lineTo(26, -2);
    ctx.stroke();
    ctx.restore();
  }

  const legSwing = grounded ? Math.sin(runCycle) * 11 : onVine ? 6 : 8;
  const armSwing = grounded ? -Math.sin(runCycle) * 10 : onVine ? -22 : -14;

  // Curling monkey tail
  ctx.strokeStyle = skin.furDark;
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, -16);
  const tailWave = Math.sin(time * 9 + runCycle * 0.4) * 6;
  ctx.bezierCurveTo(-28, -20 + tailWave, -32, -40, -18, -42 + tailWave * 0.5);
  ctx.stroke();

  if (skin.id === 'lemur') {
    ctx.strokeStyle = '#e2e8f0';
    ctx.setLineDash([4, 5]);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-12, -17);
    ctx.bezierCurveTo(-28, -20 + tailWave, -32, -40, -18, -42 + tailWave * 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Flowing ninja scarf
  if (skin.hat === 'ninja') {
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-4, -30);
    ctx.quadraticCurveTo(-24, -26 + tailWave, -40, -20 - tailWave * 0.6);
    ctx.stroke();
  }

  // Back leg
  ctx.strokeStyle = skin.furDark;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(-3, -14);
  ctx.lineTo(-4 - legSwing, 0);
  ctx.stroke();

  // Torso
  ctx.fillStyle = skin.fur;
  ctx.beginPath();
  ctx.ellipse(0, -18, 13, 15, 0.14, 0, Math.PI * 2);
  ctx.fill();

  // Belly patch
  ctx.fillStyle = skin.belly;
  ctx.beginPath();
  ctx.ellipse(5, -17, 7, 10, 0.14, 0, Math.PI * 2);
  ctx.fill();

  // Front leg
  ctx.strokeStyle = skin.fur;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(4, -14);
  ctx.lineTo(4 + legSwing, 0);
  ctx.stroke();

  // Head
  ctx.fillStyle = skin.fur;
  ctx.beginPath();
  ctx.arc(4, -36, 14, 0, Math.PI * 2);
  ctx.fill();

  // Ear
  ctx.fillStyle = skin.fur;
  ctx.beginPath();
  ctx.arc(-8, -38, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = skin.belly;
  ctx.beginPath();
  ctx.arc(-8, -38, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Face mask
  ctx.fillStyle = skin.belly;
  ctx.beginPath();
  ctx.ellipse(10, -34, 8.5, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Expressive eye
  ctx.fillStyle = '#1c1917';
  ctx.beginPath();
  ctx.arc(12, -37, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(13, -38, 1, 0, Math.PI * 2);
  ctx.fill();

  // Happy smirk
  ctx.strokeStyle = '#4a2916';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(11, -31, 4, 0.2, Math.PI * 0.72);
  ctx.stroke();

  // Front arm
  ctx.strokeStyle = skin.fur;
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(4, -24);
  ctx.lineTo(onVine ? 12 : 12 + armSwing * 0.4, onVine ? -50 : -16 + armSwing * 0.6);
  ctx.stroke();

  // Skin hats / accessories
  if (skin.hat === 'explorer') {
    ctx.fillStyle = '#d6c3a5';
    ctx.beginPath();
    ctx.ellipse(3, -46, 16, 4.5, -0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(3, -47, 10, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#10b981';
    ctx.fillRect(-6, -49, 18, 3);
  } else if (skin.hat === 'crown') {
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-6, -46);
    ctx.lineTo(-4, -57);
    ctx.lineTo(3, -51);
    ctx.lineTo(10, -58);
    ctx.lineTo(12, -46);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (skin.hat === 'ninja') {
    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(-9, -45, 25, 5);
  }

  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}
