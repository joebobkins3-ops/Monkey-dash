import { DailyChallengeDef, DailyProgressState } from './types';

export function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPreviousDateKey(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return getTodayKey(dt);
}

export function getDailySeed(dateKey: string): number {
  return hashSeed(`canopy-rush-daily-${dateKey}`);
}

const CHALLENGE_POOL: Omit<DailyChallengeDef, 'id'>[] = [
  { metric: 'trees', title: 'Leap across 28 trees in one run', target: 28, reward: 140, perRun: true },
  { metric: 'trees', title: 'Leap across 45 trees today', target: 45, reward: 160, perRun: false },
  { metric: 'bananas', title: 'Collect 90 bananas today', target: 90, reward: 150, perRun: false },
  { metric: 'bananas', title: 'Collect 55 bananas in one run', target: 55, reward: 170, perRun: true },
  { metric: 'combo', title: 'Hit a x4 Flow multiplier', target: 4, reward: 180, perRun: true },
  { metric: 'vines', title: 'Swing on 6 vines today', target: 6, reward: 145, perRun: false },
  { metric: 'distance', title: 'Reach 350m in a single run', target: 350, reward: 185, perRun: true },
  { metric: 'powerups', title: 'Grab 4 power-ups today', target: 4, reward: 155, perRun: false },
  { metric: 'races', title: 'Finish 1 Rival or Live Race', target: 1, reward: 220, perRun: false },
];

export function getDailyChallenges(dateKey: string): DailyChallengeDef[] {
  const rng = mulberry32(hashSeed(`challenges-${dateKey}`));
  const available = [...CHALLENGE_POOL];
  const picked: DailyChallengeDef[] = [];
  const usedMetrics = new Set<string>();

  while (picked.length < 3 && available.length > 0) {
    const idx = Math.floor(rng() * available.length);
    const candidate = available.splice(idx, 1)[0];
    if (usedMetrics.has(candidate.metric) && available.length >= 3 - picked.length) {
      continue;
    }
    usedMetrics.add(candidate.metric);
    picked.push({
      ...candidate,
      id: `${dateKey}-${candidate.metric}-${picked.length}`,
    });
  }

  return picked;
}

export function normalizeDailyState(state: DailyProgressState, todayKey: string): DailyProgressState {
  if (state.dateKey === todayKey) return state;
  const prevKey = getPreviousDateKey(todayKey);
  const keepStreak = state.lastStreakDate === prevKey || state.lastStreakDate === todayKey;
  return {
    dateKey: todayKey,
    progress: {},
    claimed: [],
    streak: keepStreak ? state.streak : 0,
    lastStreakDate: state.lastStreakDate,
    dailyBestScore: 0,
    dailyBestDistance: 0,
  };
}

export function applyRunToDaily(
  state: DailyProgressState,
  dateKey: string,
  run: {
    treesJumped: number;
    bananas: number;
    maxCombo: number;
    vinesSwung: number;
    distance: number;
    powerUpsCollected: number;
    wasRace: boolean;
    score: number;
  }
): DailyProgressState {
  const current = normalizeDailyState(state, dateKey);
  const defs = getDailyChallenges(dateKey);
  const nextProgress = { ...current.progress };

  for (const def of defs) {
    let val = 0;
    switch (def.metric) {
      case 'trees':
        val = run.treesJumped;
        break;
      case 'bananas':
        val = run.bananas;
        break;
      case 'combo':
        val = run.maxCombo;
        break;
      case 'vines':
        val = run.vinesSwung;
        break;
      case 'distance':
        val = run.distance;
        break;
      case 'powerups':
        val = run.powerUpsCollected;
        break;
      case 'races':
        val = run.wasRace ? 1 : 0;
        break;
    }
    const prev = nextProgress[def.id] ?? 0;
    nextProgress[def.id] = def.perRun ? Math.max(prev, val) : prev + val;
  }

  return {
    ...current,
    progress: nextProgress,
    dailyBestScore: Math.max(current.dailyBestScore, run.score),
    dailyBestDistance: Math.max(current.dailyBestDistance, run.distance),
  };
}
