import { LeaderboardEntry, PlayerProfile, PowerUpType, SkinId, TrailId } from './types';
import { getTodayKey } from './daily';

export interface SkinDef {
  id: SkinId;
  name: string;
  cost: number;
  fur: string;
  furDark: string;
  belly: string;
  accent: string;
  hat?: 'explorer' | 'ninja' | 'crown';
  perkText: string;
}

export interface TrailDef {
  id: TrailId;
  name: string;
  cost: number;
  colors: string[];
  perkText: string;
}

export interface PowerUpMeta {
  id: PowerUpType;
  name: string;
  shortLabel: string;
  description: string;
  color: string;
  accent: string;
  baseDuration: number; // seconds (or charges for shield)
  perLevelBonus: number;
  baseCost: number;
  costStep: number;
  maxLevel: number;
}

export const SKINS: SkinDef[] = [
  {
    id: 'classic',
    name: 'Classic Macaque',
    cost: 0,
    fur: '#7c4a2d',
    furDark: '#4a2916',
    belly: '#f5d0a9',
    accent: '#f59e0b',
    perkText: 'Nimble jungle jumper',
  },
  {
    id: 'tamarin',
    name: 'Golden Tamarin',
    cost: 220,
    fur: '#d97706',
    furDark: '#92400e',
    belly: '#fef3c7',
    accent: '#fcd34d',
    perkText: 'Sunlit amber fur coat',
  },
  {
    id: 'explorer',
    name: 'Canopy Explorer',
    cost: 480,
    fur: '#6d4c41',
    furDark: '#3e2723',
    belly: '#ebd0b3',
    accent: '#10b981',
    hat: 'explorer',
    perkText: 'Pith helmet & bandana',
  },
  {
    id: 'ninja',
    name: 'Bamboo Ninja',
    cost: 820,
    fur: '#27272a',
    furDark: '#18181b',
    belly: '#d4d4d8',
    accent: '#f43f5e',
    hat: 'ninja',
    perkText: 'Crimson trailing scarf',
  },
  {
    id: 'royal',
    name: 'Sun King',
    cost: 1350,
    fur: '#9a3412',
    furDark: '#431407',
    belly: '#fde68a',
    accent: '#fbbf24',
    hat: 'crown',
    perkText: 'Gilded jungle crown',
  },
  {
    id: 'lemur',
    name: 'Moonlit Lemur',
    cost: 1900,
    fur: '#334155',
    furDark: '#0f172a',
    belly: '#e2e8f0',
    accent: '#38bdf8',
    perkText: 'Striped twilight tail',
  },
];

export const TRAILS: TrailDef[] = [
  {
    id: 'leaves',
    name: 'Emerald Leaves',
    cost: 0,
    colors: ['#10b981', '#34d399', '#86efac'],
    perkText: 'Crisp canopy leaves',
  },
  {
    id: 'sparkles',
    name: 'Banana Gold',
    cost: 260,
    colors: ['#f59e0b', '#fcd34d', '#fef08a'],
    perkText: 'Glittering gold motes',
  },
  {
    id: 'petals',
    name: 'Hibiscus Petals',
    cost: 580,
    colors: ['#f43f5e', '#fb7185', '#fda4af'],
    perkText: 'Drifting coral blossoms',
  },
  {
    id: 'wind',
    name: 'Monsoon Gust',
    cost: 980,
    colors: ['#38bdf8', '#7dd3fc', '#e0f2fe'],
    perkText: 'Swift sky ribbons',
  },
];

export const POWER_UPS: Record<PowerUpType, PowerUpMeta> = {
  magnet: {
    id: 'magnet',
    name: 'Banana Magnet',
    shortLabel: 'Magnet',
    description: 'Pulls nearby bananas straight to you.',
    color: '#f59e0b',
    accent: '#fef3c7',
    baseDuration: 7,
    perLevelBonus: 2,
    baseCost: 90,
    costStep: 110,
    maxLevel: 5,
  },
  shield: {
    id: 'shield',
    name: 'Bamboo Shield',
    shortLabel: 'Shield',
    description: 'Blocks a thorn, toucan, or saves one fall.',
    color: '#10b981',
    accent: '#d1fae5',
    baseDuration: 1,
    perLevelBonus: 0.25, // bonus extra charge at lvl 5
    baseCost: 120,
    costStep: 140,
    maxLevel: 5,
  },
  rocket: {
    id: 'rocket',
    name: 'Rocket Coconut',
    shortLabel: 'Rocket',
    description: 'Blasts across gaps while smashing hazards.',
    color: '#f43f5e',
    accent: '#ffe4e6',
    baseDuration: 3.2,
    perLevelBonus: 0.8,
    baseCost: 130,
    costStep: 150,
    maxLevel: 5,
  },
  glider: {
    id: 'glider',
    name: 'Flight Wings',
    shortLabel: 'Flight',
    description: 'Temporary flight boost! Hold jump to soar over gaps.',
    color: '#22c55e',
    accent: '#dcfce7',
    baseDuration: 7.5,
    perLevelBonus: 2,
    baseCost: 85,
    costStep: 105,
    maxLevel: 5,
  },
  doubleBanana: {
    id: 'doubleBanana',
    name: 'Double Harvest',
    shortLabel: '2x Bananas',
    description: 'Doubles every banana you pick up.',
    color: '#eab308',
    accent: '#fef9c3',
    baseDuration: 9,
    perLevelBonus: 2.5,
    baseCost: 110,
    costStep: 130,
    maxLevel: 5,
  },
};

export const CONSUMABLES = [
  {
    id: 'headstart' as const,
    name: 'Rocket Headstart',
    description: 'Blast off with a Rocket Coconut on your next run.',
    cost: 120,
    color: '#f43f5e',
  },
  {
    id: 'backupShield' as const,
    name: 'Starter Shield',
    description: 'Begin your next run guarded by a Bamboo Shield.',
    cost: 90,
    color: '#10b981',
  },
];

export function getUpgradeCost(type: PowerUpType, currentLevel: number): number {
  const meta = POWER_UPS[type];
  return meta.baseCost + (currentLevel - 1) * meta.costStep;
}

export function getPowerUpDuration(type: PowerUpType, level: number): number {
  const meta = POWER_UPS[type];
  if (type === 'shield') {
    return level >= 5 ? 2 : 1;
  }
  return meta.baseDuration + (level - 1) * meta.perLevelBonus;
}

export function getSkinDef(id: SkinId): SkinDef {
  return SKINS.find((s) => s.id === id) ?? SKINS[0];
}

export function getTrailDef(id: TrailId): TrailDef {
  return TRAILS.find((t) => t.id === id) ?? TRAILS[0];
}

export function createDefaultProfile(): PlayerProfile {
  const today = getTodayKey();
  return {
    displayName: 'CanopyRunner',
    bananaBank: 120, // starter bananas so the player can explore the Market early
    bestScore: 0,
    bestDistance: 0,
    bestCombo: 1,
    bestRaceTimeSec: null,
    raceWins: 0,
    totalRuns: 0,
    ownedSkins: ['classic'],
    equippedSkin: 'classic',
    ownedTrails: ['leaves'],
    equippedTrail: 'leaves',
    upgrades: {
      magnet: 1,
      shield: 1,
      rocket: 1,
      glider: 1,
      doubleBanana: 1,
    },
    consumables: {
      headstart: 0,
      backupShield: 0,
    },
    daily: {
      dateKey: today,
      progress: {},
      claimed: [],
      streak: 0,
      lastStreakDate: '',
      dailyBestScore: 0,
      dailyBestDistance: 0,
    },
    muted: false,
  };
}

function buildSyntheticGhost(avgSpeedMps: number, targetDist: number) {
  const samples = [];
  const step = 0.25;
  let d = 0;
  let t = 0;
  while (d <= targetDist && samples.length < 78) {
    const wave = Math.sin(t * 2.1) * 0.45 + Math.cos(t * 1.1) * 0.25;
    const speedFactor = 0.92 + Math.min(0.28, d / 2400) + Math.sin(t * 0.7) * 0.06;
    samples.push({
      t: Math.round(t * 10),
      x: Math.round(d * 10),
      y: Math.round((30 + Math.abs(Math.sin(t * 3.1)) * 22) * 10),
    });
    d += avgSpeedMps * speedFactor * step + wave * 0.15;
    t += step;
  }
  return samples;
}

export function getSeededRivals(): LeaderboardEntry[] {
  const today = getTodayKey();
  return [
    {
      id: 'rival-tiko',
      userId: 'rival-tiko',
      displayName: 'Tiko',
      score: 4820,
      distance: 420,
      bananas: 94,
      mode: 'endless',
      dateKey: today,
      skin: 'tamarin',
      raceWins: 2,
      ghostSamples: buildSyntheticGhost(11.8, 520),
      isBot: true,
    },
    {
      id: 'rival-maya',
      userId: 'rival-maya',
      displayName: 'Maya',
      score: 8940,
      distance: 690,
      bananas: 162,
      mode: 'endless',
      dateKey: today,
      skin: 'explorer',
      raceWins: 5,
      ghostSamples: buildSyntheticGhost(13.6, 720),
      isBot: true,
    },
    {
      id: 'rival-kora',
      userId: 'rival-kora',
      displayName: 'Kora',
      score: 14600,
      distance: 980,
      bananas: 248,
      mode: 'daily',
      dateKey: today,
      skin: 'ninja',
      raceWins: 9,
      ghostSamples: buildSyntheticGhost(15.2, 1020),
      isBot: true,
    },
    {
      id: 'rival-jax',
      userId: 'rival-jax',
      displayName: 'Jax',
      score: 21800,
      distance: 1320,
      bananas: 360,
      mode: 'daily',
      dateKey: today,
      skin: 'royal',
      raceWins: 14,
      ghostSamples: buildSyntheticGhost(16.8, 1360),
      isBot: true,
    },
  ];
}
