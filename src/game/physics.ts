import { GhostSample } from './types';

export const GRAVITY = 2050;
export const JUMP_VELOCITY = -760;
export const DOUBLE_JUMP_VELOCITY = -700;
export const MUSHROOM_BOUNCE_VELOCITY = -1040;
export const VINE_RELEASE_BOOST_X = 210;
export const VINE_RELEASE_BOOST_Y = -720;
export const COYOTE_TIME = 0.11;
export const JUMP_BUFFER_TIME = 0.12;
export const BASE_RUN_SPEED = 320;
export const MAX_RUN_SPEED = 560;
export const DASH_SPEED_BONUS = 420;
export const DASH_DURATION = 0.2;
export const DASH_COOLDOWN = 2.0;

export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt <= 0) return 0;
  return Math.min(rawDt, 0.05);
}

export function getTargetRunSpeed(distanceMeters: number, fever: boolean): number {
  const ramp = Math.min(1, distanceMeters / 1600);
  const base = BASE_BRANCH_SPEED(ramp);
  return fever ? base + 75 : base;
}

function BASE_BRANCH_SPEED(ramp: number): number {
  return BASE_RUN_SPEED + ramp * (MAX_RUN_SPEED - BASE_RUN_SPEED);
}

export function getFlowMultiplier(combo: number): number {
  if (combo >= 24) return 8;
  if (combo >= 15) return 5;
  if (combo >= 9) return 3;
  if (combo >= 4) return 2;
  return 1;
}

export function applyVariableJumpCut(vy: number): number {
  return vy < 0 ? vy * 0.48 : vy;
}

export function calculateScoreGain(basePoints: number, multiplier: number, fever: boolean): number {
  return Math.round(basePoints * multiplier * (fever ? 1.5 : 1));
}

export function sampleGhostAtTime(samples: GhostSample[], elapsedSec: number): { x: number; y: number } {
  if (!samples || samples.length === 0) return { x: 0, y: 0 };
  const targetT = elapsedSec * 10;
  if (targetT <= samples[0].t) {
    return { x: samples[0].x / 10, y: samples[0].y / 10 };
  }
  const last = samples[samples.length - 1];
  if (targetT >= last.t) {
    return { x: last.x / 10, y: last.y / 10 };
  }
  // Binary/linear search
  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= targetT) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const span = Math.max(0.0001, b.t - a.t);
  const u = (targetT - a.t) / span;
  return {
    x: (a.x + (b.x - a.x) * u) / 10,
    y: (a.y + (b.y - a.y) * u) / 10,
  };
}

export interface BiomePalette {
  name: string;
  skyTop: string;
  skyMid: string;
  skyBot: string;
  sunColor: string;
  fogColor: string;
  farTree: string;
  midTree: string;
  nearTrunk: string;
  canopyLeaf: string;
  canopyHighlight: string;
}

export const BIOMES: BiomePalette[] = [
  {
    name: 'Sunlit Canopy',
    skyTop: '#2b9cd8',
    skyMid: '#7fd6f5',
    skyBot: '#fff3cf',
    sunColor: '#fffde8',
    fogColor: 'rgba(229, 245, 240, 0.26)',
    farTree: '#3d8f7e',
    midTree: '#2f7a59',
    nearTrunk: '#754e33',
    canopyLeaf: '#48b86d',
    canopyHighlight: '#a5e8b2',
  },
  {
    name: 'Emerald Monsoon',
    skyTop: '#0c4a6e',
    skyMid: '#0d9488',
    skyBot: '#99f6e4',
    sunColor: '#e0f2fe',
    fogColor: 'rgba(153, 246, 228, 0.22)',
    farTree: '#134e4a',
    midTree: '#064e3b',
    nearTrunk: '#3f2e22',
    canopyLeaf: '#059669',
    canopyHighlight: '#5eead4',
  },
  {
    name: 'Amber Sunset',
    skyTop: '#4c1d95',
    skyMid: '#c2410c',
    skyBot: '#fcd34d',
    sunColor: '#fef08a',
    fogColor: 'rgba(253, 186, 116, 0.26)',
    farTree: '#581c87',
    midTree: '#7c2d12',
    nearTrunk: '#451a03',
    canopyLeaf: '#15803d',
    canopyHighlight: '#fbbf24',
  },
  {
    name: 'Firefly Grove',
    skyTop: '#0f172a',
    skyMid: '#064e3b',
    skyBot: '#10b981',
    sunColor: '#fde68a',
    fogColor: 'rgba(16, 185, 129, 0.16)',
    farTree: '#022c22',
    midTree: '#064e3b',
    nearTrunk: '#2c1e16',
    canopyLeaf: '#047857',
    canopyHighlight: '#6ee7b7',
  },
];

export function getBiomeForDistance(distanceMeters: number, fever: boolean): BiomePalette {
  if (fever) {
    return {
      name: 'Golden Fever',
      skyTop: '#9a3412',
      skyMid: '#ea580c',
      skyBot: '#fef08a',
      sunColor: '#ffffff',
      fogColor: 'rgba(254, 240, 138, 0.30)',
      farTree: '#7c2d12',
      midTree: '#92400e',
      nearTrunk: '#451a03',
      canopyLeaf: '#ca8a04',
      canopyHighlight: '#fef08a',
    };
  }
  const idx = Math.floor(distanceMeters / 400) % BIOMES.length;
  return BIOMES[idx];
}

export function compactGhostSamples(samples: GhostSample[], maxSamples = 75): GhostSample[] {
  if (samples.length <= maxSamples) return samples;
  const result: GhostSample[] = [];
  const step = (samples.length - 1) / (maxSamples - 1);
  for (let i = 0; i < maxSamples; i++) {
    result.push(samples[Math.round(i * step)]);
  }
  return result;
}
