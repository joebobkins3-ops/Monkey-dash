import { createDefaultProfile } from '../game/catalog';
import { getTodayKey, normalizeDailyState } from '../game/daily';
import { GhostSample, LeaderboardEntry, PlayerProfile } from '../game/types';

const PROFILE_KEY = 'canopy_rush_profile_v1';
const PB_GHOST_KEY = 'canopy_rush_pb_ghost_v1';
const LOCAL_BOARD_KEY = 'canopy_rush_local_board_v1';

export function loadLocalProfile(): PlayerProfile {
  const fallback = createDefaultProfile();
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const today = getTodayKey();
    return {
      ...fallback,
      ...parsed,
      ownedSkins:
        Array.isArray(parsed.ownedSkins) && parsed.ownedSkins.length > 0
          ? parsed.ownedSkins
          : fallback.ownedSkins,
      ownedTrails:
        Array.isArray(parsed.ownedTrails) && parsed.ownedTrails.length > 0
          ? parsed.ownedTrails
          : fallback.ownedTrails,
      upgrades: {
        ...fallback.upgrades,
        ...(parsed.upgrades || {}),
      },
      consumables: {
        ...fallback.consumables,
        ...(parsed.consumables || {}),
      },
      daily: normalizeDailyState(parsed.daily || fallback.daily, today),
    };
  } catch {
    return fallback;
  }
}

export function saveLocalProfile(profile: PlayerProfile): void {
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPersonalBestGhost(): GhostSample[] {
  try {
    const raw = window.localStorage.getItem(PB_GHOST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePersonalBestGhost(samples: GhostSample[]): void {
  try {
    window.localStorage.setItem(PB_GHOST_KEY, JSON.stringify(samples.slice(0, 75)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalBoard(): LeaderboardEntry[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_BOARD_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalBoardEntry(entry: LeaderboardEntry): void {
  try {
    const existing = loadLocalBoard().filter((e) => e.id !== entry.id);
    const merged = [entry, ...existing]
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
    window.localStorage.setItem(LOCAL_BOARD_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
}
