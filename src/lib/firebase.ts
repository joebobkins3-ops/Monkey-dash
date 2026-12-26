import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { LeaderboardEntry, PlayerProfile, RunStats } from '../game/types';
import { compactGhostSamples } from '../game/physics';
import { getTodayKey } from '../game/daily';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

function sanitizeDisplayName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ').slice(0, 24);
  return trimmed.length > 0 ? trimmed : 'CanopyRunner';
}

function sanitizeInt(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export async function loadCloudProfile(userId: string): Promise<PlayerProfile | null> {
  const path = `players/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'players', userId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      displayName: String(d.displayName || 'CanopyRunner'),
      bananaBank: Number(d.bananaBank || 0),
      bestScore: Number(d.bestScore || 0),
      bestDistance: Number(d.bestDistance || 0),
      bestCombo: Math.max(1, Number(d.bestCombo || 1)),
      bestRaceTimeSec: typeof d.bestRaceTimeSec === 'number' ? d.bestRaceTimeSec : null,
      raceWins: Number(d.raceWins || 0),
      totalRuns: Number(d.totalRuns || 0),
      ownedSkins: Array.isArray(d.ownedSkins) ? d.ownedSkins : ['classic'],
      equippedSkin: d.equippedSkin || 'classic',
      ownedTrails: Array.isArray(d.ownedTrails) ? d.ownedTrails : ['leaves'],
      equippedTrail: d.equippedTrail || 'leaves',
      upgrades: d.upgrades || {
        magnet: 1,
        shield: 1,
        rocket: 1,
        glider: 1,
        doubleBanana: 1,
      },
      consumables: d.consumables || { headstart: 0, backupShield: 0 },
      daily: d.daily,
      muted: Boolean(d.muted),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudProfile(userId: string, profile: PlayerProfile): Promise<void> {
  const path = `players/${userId}`;
  try {
    const ref = doc(db, 'players', userId);
    const existing = await getDoc(ref);

    const safePayload = {
      userId,
      displayName: sanitizeDisplayName(profile.displayName),
      bananaBank: sanitizeInt(profile.bananaBank, 0, 10000000),
      bestScore: sanitizeInt(profile.bestScore, 0, 50000000),
      bestDistance: sanitizeInt(profile.bestDistance, 0, 500000),
      bestCombo: sanitizeInt(profile.bestCombo, 1, 20),
      bestRaceTimeSec:
        typeof profile.bestRaceTimeSec === 'number' && profile.bestRaceTimeSec > 0
          ? Math.min(3600, Math.round(profile.bestRaceTimeSec * 100) / 100)
          : null,
      raceWins: sanitizeInt(profile.raceWins, 0, 100000),
      totalRuns: sanitizeInt(profile.totalRuns, 0, 1000000),
      equippedSkin: profile.equippedSkin,
      equippedTrail: profile.equippedTrail,
      ownedSkins: profile.ownedSkins.slice(0, 10),
      ownedTrails: profile.ownedTrails.slice(0, 10),
      upgrades: {
        magnet: sanitizeInt(profile.upgrades.magnet, 1, 5),
        shield: sanitizeInt(profile.upgrades.shield, 1, 5),
        rocket: sanitizeInt(profile.upgrades.rocket, 1, 5),
        glider: sanitizeInt(profile.upgrades.glider, 1, 5),
        doubleBanana: sanitizeInt(profile.upgrades.doubleBanana, 1, 5),
      },
      consumables: {
        headstart: sanitizeInt(profile.consumables.headstart, 0, 99),
        backupShield: sanitizeInt(profile.consumables.backupShield, 0, 99),
      },
      daily: {
        dateKey: profile.daily.dateKey,
        progress: profile.daily.progress || {},
        claimed: (profile.daily.claimed || []).slice(0, 10),
        streak: sanitizeInt(profile.daily.streak, 0, 10000),
        lastStreakDate: String(profile.daily.lastStreakDate || '').slice(0, 10),
        dailyBestScore: sanitizeInt(profile.daily.dailyBestScore, 0, 50000000),
        dailyBestDistance: sanitizeInt(profile.daily.dailyBestDistance, 0, 500000),
      },
      muted: Boolean(profile.muted),
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      await setDoc(ref, {
        ...safePayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          ...safePayload,
          createdAt: existing.data().createdAt,
        },
        { merge: false }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchLeaderboard(
  tab: 'endless' | 'daily' | 'race',
  dateKey: string = getTodayKey()
): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    let q;
    if (tab === 'daily') {
      q = query(
        collection(db, path),
        where('mode', '==', 'daily'),
        where('dateKey', '==', dateKey),
        orderBy('score', 'desc'),
        limit(25)
      );
    } else if (tab === 'race') {
      q = query(
        collection(db, path),
        where('mode', '==', 'race'),
        orderBy('raceWins', 'desc'),
        limit(25)
      );
    } else {
      q = query(
        collection(db, path),
        where('mode', '==', 'endless'),
        orderBy('score', 'desc'),
        limit(25)
      );
    }
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        userId: String(d.userId || ''),
        displayName: String(d.displayName || 'Runner'),
        score: Number(d.score || 0),
        distance: Number(d.distance || 0),
        bananas: Number(d.bananas || 0),
        mode: d.mode || 'endless',
        dateKey: String(d.dateKey || dateKey),
        skin: d.skin || 'classic',
        raceWins: Number(d.raceWins || 0),
        ghostSamples: Array.isArray(d.ghostSamples) ? d.ghostSamples : [],
        isBot: false,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitLeaderboardEntry(
  userId: string,
  profile: PlayerProfile,
  run: RunStats,
  dateKey: string = getTodayKey()
): Promise<void> {
  const mode: 'endless' | 'daily' | 'race' =
    run.mode === 'daily'
      ? 'daily'
      : run.mode === 'race_live' || run.mode === 'race_ghost'
        ? 'race'
        : 'endless';
  const entryId = mode === 'daily' ? `${userId}_daily_${dateKey}` : `${userId}_${mode}`;
  const path = `leaderboard/${entryId}`;

  try {
    const ref = doc(db, 'leaderboard', entryId);
    const existing = await getDoc(ref);

    const prevScore = existing.exists() ? Number(existing.data().score || 0) : -1;
    const prevWins = existing.exists() ? Number(existing.data().raceWins || 0) : -1;
    const shouldUpdate =
      !existing.exists() ||
      (mode === 'race' ? profile.raceWins >= prevWins : run.score > prevScore);

    if (!shouldUpdate) return;

    const payload = {
      userId,
      displayName: sanitizeDisplayName(profile.displayName),
      score: sanitizeInt(Math.max(run.score, prevScore, 0), 0, 50000000),
      distance: sanitizeInt(run.distance, 0, 500000),
      bananas: sanitizeInt(run.bananas, 0, 1000000),
      mode,
      dateKey,
      skin: profile.equippedSkin,
      raceWins: sanitizeInt(profile.raceWins, 0, 100000),
      ghostSamples: compactGhostSamples(run.ghostSamples, 72),
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: existing.data().createdAt,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
