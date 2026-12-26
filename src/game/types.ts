export type GamePhase = 'title' | 'countdown' | 'playing' | 'paused' | 'gameover';

export type GameMode = 'endless' | 'daily' | 'race_ghost' | 'race_live';

export type PowerUpType = 'magnet' | 'shield' | 'rocket' | 'glider' | 'doubleBanana';

export type SkinId = 'classic' | 'tamarin' | 'explorer' | 'ninja' | 'royal' | 'lemur';

export type TrailId = 'leaves' | 'sparkles' | 'petals' | 'wind';

export interface Branch {
  id: number;
  x: number;
  y: number;
  width: number;
  thickness: number;
  trunkX: number;
  trunkWidth: number;
  kind: 'solid' | 'crumble' | 'high';
  crumbleTimer: number; // >0 once stepped on for crumble branches
  crumbled: boolean;
  hasThorns: boolean;
  thornX: number; // relative offset from branch x
  thornWidth: number;
  foliageSeed: number;
  passed: boolean;
  isFinish?: boolean;
}

export interface Vine {
  id: number;
  anchorX: number;
  anchorY: number;
  length: number;
  angle: number;
  angVel: number;
  grabbed: boolean;
  used: boolean;
}

export interface Banana {
  id: number;
  x: number;
  y: number;
  baseY: number;
  collected: boolean;
  golden: boolean; // worth 5
  phase: number;
}

export interface Mushroom {
  id: number;
  x: number;
  y: number;
  radius: number;
  bounceAnim: number;
}

export interface PowerUpPickup {
  id: number;
  x: number;
  y: number;
  baseY: number;
  type: PowerUpType;
  collected: boolean;
  phase: number;
}

export interface Toucan {
  id: number;
  x: number;
  y: number;
  baseY: number;
  vx: number;
  active: boolean;
  telegraphTimer: number;
  triggered: boolean;
  wingPhase: number;
  dodged: boolean;
  koTimer: number; // >0 if knocked away by rocket/shield
  koVy: number;
}

export interface GhostSample {
  t: number; // seconds * 10 rounded integer
  x: number; // world meters * 10 rounded integer
  y: number; // height offset * 10 rounded integer
}

export interface ActivePowerUps {
  magnet: number;
  shield: number; // integer charges
  rocket: number;
  glider: number;
  doubleBanana: number;
}

export interface RunStats {
  mode: GameMode;
  outcome: 'finished' | 'won' | 'lost' | 'fell';
  score: number;
  distance: number; // meters
  bananas: number;
  treesJumped: number;
  vinesSwung: number;
  maxCombo: number;
  powerUpsCollected: number;
  elapsedSec: number;
  isNewBestScore: boolean;
  isNewBestDistance: boolean;
  rivalName?: string;
  rivalDistance?: number;
  rivalTimeSec?: number;
  ghostSamples: GhostSample[];
  raceTargetMeters?: number;
}

export interface UpgradeLevels {
  magnet: number;
  shield: number;
  rocket: number;
  glider: number;
  doubleBanana: number;
}

export interface DailyChallengeDef {
  id: string;
  metric: 'trees' | 'bananas' | 'combo' | 'vines' | 'distance' | 'powerups' | 'races';
  title: string;
  target: number;
  reward: number;
  perRun: boolean;
}

export interface DailyProgressState {
  dateKey: string;
  progress: Record<string, number>;
  claimed: string[];
  streak: number;
  lastStreakDate: string;
  dailyBestScore: number;
  dailyBestDistance: number;
}

export interface PlayerProfile {
  displayName: string;
  bananaBank: number;
  bestScore: number;
  bestDistance: number;
  bestCombo: number;
  bestRaceTimeSec: number | null;
  raceWins: number;
  totalRuns: number;
  ownedSkins: SkinId[];
  equippedSkin: SkinId;
  ownedTrails: TrailId[];
  equippedTrail: TrailId;
  upgrades: UpgradeLevels;
  consumables: {
    headstart: number;
    backupShield: number;
  };
  daily: DailyProgressState;
  muted: boolean;
}

export interface LeaderboardEntry {
  id: string;
  userId: string;
  displayName: string;
  score: number;
  distance: number;
  bananas: number;
  mode: 'endless' | 'daily' | 'race';
  dateKey: string;
  skin: SkinId;
  raceWins?: number;
  ghostSamples?: GhostSample[];
  isBot?: boolean;
  createdAtMs?: number;
}

export interface LiveRaceOpponent {
  id: string;
  name: string;
  skin: SkinId;
  distance: number; // meters
  y: number; // world y
  finished: boolean;
  finishTimeSec: number | null;
}

export interface RaceRoomSnapshot {
  roomId: string;
  seed: number;
  targetMeters: number;
  status: 'waiting' | 'countdown' | 'racing' | 'finished';
  countdownEndsAt: number | null;
  winnerId: string | null;
  players: LiveRaceOpponent[];
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  score: number;
  distance: number;
  bananas: number;
  combo: number;
  multiplier: number;
  flow: number; // 0..100
  fever: boolean;
  dashCharge: number; // 0..1
  powerUps: ActivePowerUps;
  bestDistance: number;
  countdownNum: number;
  raceTargetMeters: number;
  opponentName: string | null;
  opponentDistance: number;
  opponentGapMeters: number; // positive = player ahead
  elapsedSec: number;
  biomeName: string;
  toastText: string | null;
  actionText?: string | null;
  ringsPassed?: number;
  callCharge?: number; // 0..1
  streakTimer?: number; // 0..1
  nextMilestone?: string | null;
  newBestPassed: boolean;
}
