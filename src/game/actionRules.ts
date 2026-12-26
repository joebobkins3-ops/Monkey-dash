export type SwipeAction = 'jump' | 'super_jump' | 'dash' | 'call' | 'slam';

/**
 * Classifies a pointer/touch drag gesture into a Canopy Rush monkey action.
 * Small movements are treated as a crisp tap-to-jump.
 */
export function classifySwipeGesture(dx: number, dy: number, thresholdPx = 32): SwipeAction {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < thresholdPx && absY < thresholdPx) {
    return 'jump';
  }
  if (absX >= absY) {
    return dx > 0 ? 'dash' : 'call';
  }
  return dy < 0 ? 'super_jump' : 'slam';
}

/**
 * Returns true when the monkey leaps right near the leading lip of a branch
 * ("Crown Hop"), rewarding tight platforming rhythm.
 */
export function isCrownHopTakeoff(playerX: number, branchEndX: number, edgeWindowPx = 92): boolean {
  const distFromTip = branchEndX - playerX;
  return distFromTip >= -16 && distFromTip <= edgeWindowPx;
}

export interface RingReward {
  label: string;
  basePoints: number;
  flowGain: number;
  bonusBananas: number;
}

/**
 * Computes escalating rewards for chaining Floral Canopy Rings in a single run.
 */
export function evaluateRingBonus(consecutiveRings: number, isFever: boolean): RingReward {
  const streak = Math.max(1, Math.floor(consecutiveRings));
  const mult = Math.min(4, streak);
  const basePoints = 90 + mult * 35;
  const bonusBananas = (isFever ? 4 : 2) + (streak >= 3 ? 2 : 0);
  const label =
    streak >= 3
      ? `Blossom Chain x${streak}! +${basePoints}`
      : streak === 2
        ? `Double Ring! +${basePoints}`
        : `Blossom Ring! +${basePoints}`;
  return {
    label,
    basePoints,
    flowGain: 16,
    bonusBananas,
  };
}

/**
 * Compact live milestone hint keeping players chasing the next reachable reward.
 */
export function getNextMilestoneLabel(
  distanceMeters: number,
  bestDistanceMeters: number,
  flow: number,
  fever: boolean,
  isRace: boolean,
  raceTargetMeters: number
): string | null {
  if (isRace) {
    const left = Math.max(0, Math.round(raceTargetMeters - distanceMeters));
    return left > 0 ? `${left}m to Finish` : 'Sprint to Gate!';
  }
  if (fever) {
    return 'Golden Frenzy · 2x Bananas';
  }
  if (bestDistanceMeters > 15 && distanceMeters < bestDistanceMeters) {
    const diff = Math.round(bestDistanceMeters - distanceMeters);
    if (diff <= 140) {
      return `${diff}m to Personal Best`;
    }
  }
  if (flow >= 68) {
    return `Golden Frenzy ${Math.round(flow)}%`;
  }
  return null;
}
