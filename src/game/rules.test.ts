import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyVariableJumpCut,
  calculateScoreGain,
  clampDt,
  compactGhostSamples,
  getBiomeForDistance,
  getFlowMultiplier,
  getTargetRunSpeed,
  sampleGhostAtTime,
} from './physics';
import {
  applyRunToDaily,
  getDailyChallenges,
  getDailySeed,
  getPreviousDateKey,
  normalizeDailyState,
} from './daily';
import { getPowerUpDuration, getUpgradeCost } from './catalog';
import { BASE_BRANCH_Y, WorldGenerator, type WorldEntities } from './worldGen';
import {
  classifySwipeGesture,
  evaluateRingBonus,
  getNextMilestoneLabel,
  isCrownHopTakeoff,
} from './actionRules';

function emptyWorld(): WorldEntities {
  return {
    branches: [],
    vines: [],
    bananas: [],
    mushrooms: [],
    powerUps: [],
    toucans: [],
  };
}

test('clampDt prevents tunneling spikes and negative delta', () => {
  assert.equal(clampDt(0.016), 0.016);
  assert.equal(clampDt(0.25), 0.05);
  assert.equal(clampDt(-1), 0);
  assert.equal(clampDt(Number.NaN), 0);
});

test('flow multiplier escalates cleanly with combo thresholds', () => {
  assert.equal(getFlowMultiplier(0), 1);
  assert.equal(getFlowMultiplier(4), 2);
  assert.equal(getFlowMultiplier(9), 3);
  assert.equal(getFlowMultiplier(15), 5);
  assert.equal(getFlowMultiplier(24), 8);
});

test('variable jump cut reduces upward velocity without affecting falling', () => {
  assert.equal(applyVariableJumpCut(-500), -240);
  assert.equal(applyVariableJumpCut(300), 300);
});

test('score calculation multiplies cleanly with fever boost', () => {
  assert.equal(calculateScoreGain(100, 2, false), 200);
  assert.equal(calculateScoreGain(100, 2, true), 300);
  assert.ok(getTargetRunSpeed(800, true) > getTargetRunSpeed(800, false));
});

test('ghost sampling interpolates between recorded samples', () => {
  const samples = [
    { t: 0, x: 0, y: 100 },
    { t: 10, x: 100, y: 200 },
    { t: 20, x: 240, y: 140 },
  ];
  const mid = sampleGhostAtTime(samples, 0.5);
  assert.equal(mid.x, 5);
  assert.equal(mid.y, 15);
  assert.equal(sampleGhostAtTime(samples, 5).x, 24);
  assert.equal(compactGhostSamples(samples, 2).length, 2);
});

test('world generator is deterministic for the same seed and creates a safe opening', () => {
  const w1 = emptyWorld();
  const w2 = emptyWorld();
  new WorldGenerator(424242).seedInitial(w1);
  new WorldGenerator(424242).seedInitial(w2);

  assert.equal(w1.branches.length, w2.branches.length);
  assert.equal(w1.branches[0].width, 1220);
  assert.equal(w1.branches[0].y, BASE_BRANCH_Y);
  assert.equal(w1.branches[0].hasThorns, false);
  assert.equal(w1.branches[3].x, w2.branches[3].x);
  assert.equal(w1.bananas.length, w2.bananas.length);
});

test('race world generator creates a finish branch near target meters', () => {
  const w = emptyWorld();
  const gen = new WorldGenerator(9999, 150);
  gen.seedInitial(w);
  gen.generateAhead(w, 6000);
  const finish = w.branches.find((b) => b.isFinish);
  assert.ok(finish, 'expected a finish branch for race mode');
  assert.ok(finish.x >= 140 * 24);
});

test('daily challenges are deterministic per UTC day and apply progress accurately', () => {
  const d1 = getDailyChallenges('2026-12-25');
  const d2 = getDailyChallenges('2026-12-25');
  assert.equal(d1.length, 3);
  assert.deepEqual(d1, d2);
  assert.equal(getDailySeed('2026-12-25'), getDailySeed('2026-12-25'));
  assert.equal(getPreviousDateKey('2026-12-25'), '2026-12-24');

  const initial = normalizeDailyState(
    {
      dateKey: '2026-12-24',
      progress: {},
      claimed: [],
      streak: 3,
      lastStreakDate: '2026-12-24',
      dailyBestScore: 500,
      dailyBestDistance: 120,
    },
    '2026-12-25'
  );
  assert.equal(initial.streak, 3);
  assert.equal(initial.dailyBestScore, 0);

  const updated = applyRunToDaily(initial, '2026-12-25', {
    treesJumped: 40,
    bananas: 100,
    maxCombo: 5,
    vinesSwung: 7,
    distance: 420,
    powerUpsCollected: 4,
    wasRace: true,
    score: 5200,
  });
  assert.equal(updated.dailyBestScore, 5200);
  for (const def of d1) {
    assert.ok((updated.progress[def.id] ?? 0) >= def.target);
  }
});

test('market upgrade costs and power-up durations scale monotonically', () => {
  assert.ok(getUpgradeCost('magnet', 2) > getUpgradeCost('magnet', 1));
  assert.ok(getPowerUpDuration('magnet', 3) > getPowerUpDuration('magnet', 1));
  assert.equal(getPowerUpDuration('shield', 5), 2);
  assert.equal(getBiomeForDistance(0, true).name, 'Golden Fever');
});

test('swipe gesture classifier distinguishes taps and all 4 Canopy Rush directions', () => {
  assert.equal(classifySwipeGesture(4, -6), 'jump');
  assert.equal(classifySwipeGesture(65, 10), 'dash');
  assert.equal(classifySwipeGesture(-60, -8), 'call');
  assert.equal(classifySwipeGesture(5, -55), 'super_jump');
  assert.equal(classifySwipeGesture(-4, 70), 'slam');
});

test('Crown Hop, Blossom Ring chains, and milestone teasers scale reward loop accurately', () => {
  assert.equal(isCrownHopTakeoff(980, 1020), true);
  assert.equal(isCrownHopTakeoff(600, 1020), false);
  const r1 = evaluateRingBonus(1, false);
  const r3 = evaluateRingBonus(3, true);
  assert.ok(r1.label.includes('Blossom Ring') && r3.basePoints > r1.basePoints);
  assert.ok(r3.bonusBananas > r1.bonusBananas);
  assert.equal(getNextMilestoneLabel(180, 200, 20, false, false, 500), '20m to Personal Best');
  assert.equal(getNextMilestoneLabel(50, 0, 82, false, false, 500), 'Golden Frenzy 82%');
  assert.equal(getNextMilestoneLabel(120, 0, 0, false, true, 500), '380m to Finish');
});
