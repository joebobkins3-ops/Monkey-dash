import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Play, RotateCcw, Home } from 'lucide-react';
import { CanopyEngine3D, StartRunOptions } from './game/engine3d';
import { classifySwipeGesture } from './game/actionRules';
import {
  GamePhase,
  HudSnapshot,
  LeaderboardEntry,
  PlayerProfile,
  PowerUpType,
  RaceRoomSnapshot,
  RunStats,
  SkinId,
  TrailId,
} from './game/types';
import {
  CONSUMABLES,
  createDefaultProfile,
  getSkinDef,
  getTrailDef,
  getUpgradeCost,
  POWER_UPS,
} from './game/catalog';
import {
  applyRunToDaily,
  getDailyChallenges,
  getDailySeed,
  getPreviousDateKey,
  getTodayKey,
  normalizeDailyState,
} from './game/daily';
import {
  auth,
  loadCloudProfile,
  saveCloudProfile,
  signInWithGoogle,
  signOutUser,
  submitLeaderboardEntry,
} from './lib/firebase';
import {
  loadLocalProfile,
  loadPersonalBestGhost,
  saveLocalBoardEntry,
  saveLocalProfile,
  savePersonalBestGhost,
} from './lib/storage';
import { TitleOverlay } from './components/TitleOverlay';
import { PlayingHud } from './components/PlayingHud';
import { MarketModal } from './components/MarketModal';
import { DailyModal } from './components/DailyModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { RaceModal } from './components/RaceModal';
import { GameOverModal } from './components/GameOverModal';

type ActiveModal = 'none' | 'market' | 'daily' | 'board' | 'race';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mode: 'endless',
  score: 0,
  distance: 0,
  bananas: 0,
  combo: 0,
  multiplier: 1,
  flow: 0,
  fever: false,
  dashCharge: 1,
  powerUps: { magnet: 0, shield: 0, rocket: 0, glider: 0, doubleBanana: 0 },
  bestDistance: 0,
  countdownNum: 3,
  raceTargetMeters: 500,
  opponentName: null,
  opponentDistance: 0,
  opponentGapMeters: 0,
  elapsedSec: 0,
  biomeName: 'Sunlit Canopy',
  toastText: null,
  actionText: null,
  ringsPassed: 0,
  callCharge: 1,
  streakTimer: 0,
  nextMilestone: null,
  newBestPassed: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CanopyEngine3D | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; active: boolean }>({ x: 0, y: 0, active: false });
  const wsRef = useRef<WebSocket | null>(null);
  const myWsIdRef = useRef<string | null>(null);
  const lastRunOptsRef = useRef<StartRunOptions>({ mode: 'endless' });
  const profileRef = useRef<PlayerProfile>(createDefaultProfile());
  const userRef = useRef<User | null>(null);

  const [profile, setProfile] = useState<PlayerProfile>(() => {
    const loaded = loadLocalProfile();
    profileRef.current = loaded;
    return loaded;
  });
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [phase, setPhase] = useState<GamePhase>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [lastStats, setLastStats] = useState<RunStats | null>(null);
  const [modal, setModal] = useState<ActiveModal>('none');
  const [room, setRoom] = useState<RaceRoomSnapshot | null>(null);
  const [wsError, setWsError] = useState<string | null>(null);

  const commitProfile = useCallback((next: PlayerProfile) => {
    profileRef.current = next;
    setProfile(next);
    saveLocalProfile(next);
    engineRef.current?.setProfile(next);
    if (userRef.current) {
      void saveCloudProfile(userRef.current.uid, next).catch(() => {
        // Non-blocking cloud sync
      });
    }
  }, []);

  // Auth subscription + cloud save hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      userRef.current = nextUser;
      setUser(nextUser);
      setAuthLoading(false);

      if (nextUser) {
        try {
          const cloud = await loadCloudProfile(nextUser.uid);
          if (cloud) {
            const local = profileRef.current;
            const merged: PlayerProfile = {
              ...cloud,
              displayName:
                cloud.displayName && cloud.displayName !== 'CanopyRunner'
                  ? cloud.displayName
                  : (nextUser.displayName || 'CanopyRunner').slice(0, 24),
              bananaBank: Math.max(cloud.bananaBank, local.bananaBank),
              bestScore: Math.max(cloud.bestScore, local.bestScore),
              bestDistance: Math.max(cloud.bestDistance, local.bestDistance),
              bestCombo: Math.max(cloud.bestCombo, local.bestCombo),
              raceWins: Math.max(cloud.raceWins, local.raceWins),
              ownedSkins: Array.from(new Set([...cloud.ownedSkins, ...local.ownedSkins])),
              ownedTrails: Array.from(new Set([...cloud.ownedTrails, ...local.ownedTrails])),
              daily: normalizeDailyState(cloud.daily, getTodayKey()),
            };
            commitProfile(merged);
          } else {
            const seeded: PlayerProfile = {
              ...profileRef.current,
              displayName: (nextUser.displayName || 'CanopyRunner').slice(0, 24),
            };
            commitProfile(seeded);
          }
        } catch {
          // Keep working smoothly with local profile
        }
      }
    });
    return unsub;
  }, [commitProfile]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const ensureWs = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState <= WebSocket.OPEN) {
      return wsRef.current;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/race`);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.type === 'welcome') {
          myWsIdRef.current = msg.playerId;
          return;
        }
        if (msg.type === 'room:error') {
          setWsError(msg.message || 'Could not join room.');
          return;
        }
        if (msg.type === 'room:state') {
          const nextRoom = msg.room as RaceRoomSnapshot;
          setRoom(nextRoom);
          setWsError(null);

          const opp = nextRoom.players.find((p) => p.id !== myWsIdRef.current);
          if (opp) {
            engineRef.current?.setLiveOpponentState(
              opp.name,
              opp.skin,
              opp.distance,
              opp.y,
              opp.finished,
              opp.finishTimeSec
            );
          }

          if (
            nextRoom.status === 'countdown' &&
            engineRef.current &&
            engineRef.current.getPhase() !== 'countdown' &&
            engineRef.current.getPhase() !== 'playing'
          ) {
            setModal('none');
            const opts: StartRunOptions = {
              mode: 'race_live',
              seed: nextRoom.seed,
              targetMeters: nextRoom.targetMeters,
              rivalName: opp?.name || 'Time Trial',
              rivalSkin: opp?.skin || 'tamarin',
            };
            lastRunOptsRef.current = opts;
            engineRef.current.startRun(opts);
          }
          return;
        }
        if (msg.type === 'race:tick') {
          if (msg.playerId !== myWsIdRef.current) {
            setRoom((prev) => {
              if (!prev) return prev;
              const opp = prev.players.find((p) => p.id === msg.playerId);
              if (opp) {
                engineRef.current?.setLiveOpponentState(
                  opp.name,
                  opp.skin,
                  msg.distance,
                  msg.y,
                  opp.finished,
                  opp.finishTimeSec
                );
              }
              return prev;
            });
          }
        }
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onerror = () => {
      setWsError('Live multiplayer server unavailable right now. Try Race a Ghost instead!');
    };
    ws.onclose = () => {
      wsRef.current = null;
    };
    return ws;
  }, []);

  const handleRunComplete = useCallback(
    (stats: RunStats) => {
      setLastStats(stats);
      const prev = profileRef.current;
      const today = getTodayKey();
      const updatedDaily = applyRunToDaily(prev.daily, today, {
        treesJumped: stats.treesJumped,
        bananas: stats.bananas,
        maxCombo: stats.maxCombo,
        vinesSwung: stats.vinesSwung,
        distance: stats.distance,
        powerUpsCollected: stats.powerUpsCollected,
        wasRace: stats.mode === 'race_ghost' || stats.mode === 'race_live',
        score: stats.score,
      });

      const next: PlayerProfile = {
        ...prev,
        bananaBank: prev.bananaBank + stats.bananas,
        bestScore: Math.max(prev.bestScore, stats.score),
        bestDistance: Math.max(prev.bestDistance, stats.distance),
        bestCombo: Math.max(prev.bestCombo, stats.maxCombo),
        raceWins: prev.raceWins + (stats.outcome === 'won' ? 1 : 0),
        bestRaceTimeSec:
          stats.outcome === 'won'
            ? prev.bestRaceTimeSec === null
              ? stats.elapsedSec
              : Math.min(prev.bestRaceTimeSec, stats.elapsedSec)
            : prev.bestRaceTimeSec,
        totalRuns: prev.totalRuns + 1,
        daily: updatedDaily,
      };
      commitProfile(next);

      if (stats.isNewBestDistance || loadPersonalBestGhost().length === 0) {
        savePersonalBestGhost(stats.ghostSamples);
      }

      const modeKey: 'endless' | 'daily' | 'race' =
        stats.mode === 'daily'
          ? 'daily'
          : stats.mode === 'race_ghost' || stats.mode === 'race_live'
            ? 'race'
            : 'endless';
      saveLocalBoardEntry({
        id: `local_${modeKey}_${today}_${stats.score}`,
        userId: userRef.current?.uid || 'local',
        displayName: next.displayName,
        score: stats.score,
        distance: stats.distance,
        bananas: stats.bananas,
        mode: modeKey,
        dateKey: today,
        skin: next.equippedSkin,
        raceWins: next.raceWins,
        ghostSamples: stats.ghostSamples,
        isBot: false,
      });

      if (userRef.current) {
        void submitLeaderboardEntry(userRef.current.uid, next, stats, today).catch(() => {
          // Non-blocking leaderboard submission
        });
      }
    },
    [commitProfile]
  );

  // Mount Three.js 3D engine once
  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new CanopyEngine3D(mountRef.current, profileRef.current, {
      onHudUpdate: setHud,
      onPhaseChange: setPhase,
      onRunComplete: handleRunComplete,
      onLiveProgress: (distance, y) => {
        sendWs({ type: 'race:progress', distance, y });
      },
      onLiveFinish: (timeSec) => {
        sendWs({ type: 'race:finish', timeSec });
      },
    });
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startRun({ mode: 'endless', silentStart: true });
    }

    return () => {
      engine.destroy();
      engineRef.current = null;
      wsRef.current?.close();
    };
  }, [handleRunComplete, sendWs]);

  useEffect(() => {
    engineRef.current?.setModalOpen(modal !== 'none');
  }, [modal]);

  const startGame = useCallback(
    (opts: StartRunOptions) => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      setModal('none');
      let nextProfile = profileRef.current;
      if (opts.useHeadstart && nextProfile.consumables.headstart > 0) {
        nextProfile = {
          ...nextProfile,
          consumables: { ...nextProfile.consumables, headstart: nextProfile.consumables.headstart - 1 },
        };
      }
      if (opts.useBackupShield && nextProfile.consumables.backupShield > 0) {
        nextProfile = {
          ...nextProfile,
          consumables: {
            ...nextProfile.consumables,
            backupShield: nextProfile.consumables.backupShield - 1,
          },
        };
      }
      if (nextProfile !== profileRef.current) {
        commitProfile(nextProfile);
      }
      lastRunOptsRef.current = opts;
      engineRef.current?.startRun(opts);
    },
    [commitProfile]
  );

  const handleToggleMute = () => {
    commitProfile({ ...profileRef.current, muted: !profileRef.current.muted });
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch {
      // Ignore cancelled popup
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
    } catch {
      // Ignore
    }
  };

  const handleUpgradePowerUp = (type: PowerUpType) => {
    const p = profileRef.current;
    const lv = p.upgrades[type];
    const meta = POWER_UPS[type];
    if (lv >= meta.maxLevel) return;
    const cost = getUpgradeCost(type, lv);
    if (p.bananaBank < cost) return;
    engineRef.current?.sound.buy();
    commitProfile({
      ...p,
      bananaBank: p.bananaBank - cost,
      upgrades: { ...p.upgrades, [type]: lv + 1 },
    });
  };

  const handleBuyConsumable = (id: 'headstart' | 'backupShield') => {
    const p = profileRef.current;
    const item = CONSUMABLES.find((c) => c.id === id);
    if (!item || p.bananaBank < item.cost) return;
    engineRef.current?.sound.buy();
    commitProfile({
      ...p,
      bananaBank: p.bananaBank - item.cost,
      consumables: { ...p.consumables, [id]: p.consumables[id] + 1 },
    });
  };

  const handleBuyOrEquipSkin = (id: SkinId) => {
    const p = profileRef.current;
    if (p.ownedSkins.includes(id)) {
      commitProfile({ ...p, equippedSkin: id });
      return;
    }
    const skin = getSkinDef(id);
    if (p.bananaBank < skin.cost) return;
    engineRef.current?.sound.buy();
    commitProfile({
      ...p,
      bananaBank: p.bananaBank - skin.cost,
      ownedSkins: [...p.ownedSkins, id],
      equippedSkin: id,
    });
  };

  const handleBuyOrEquipTrail = (id: TrailId) => {
    const p = profileRef.current;
    if (p.ownedTrails.includes(id)) {
      commitProfile({ ...p, equippedTrail: id });
      return;
    }
    const trail = getTrailDef(id);
    if (p.bananaBank < trail.cost) return;
    engineRef.current?.sound.buy();
    commitProfile({
      ...p,
      bananaBank: p.bananaBank - trail.cost,
      ownedTrails: [...p.ownedTrails, id],
      equippedTrail: id,
    });
  };

  const handleClaimDaily = (challengeId: string, reward: number) => {
    const p = profileRef.current;
    const today = getTodayKey();
    if (p.daily.claimed.includes(challengeId)) return;
    const nextClaimed = [...p.daily.claimed, challengeId];
    const prevKey = getPreviousDateKey(today);
    const shouldBumpStreak = p.daily.lastStreakDate !== today;
    const nextStreak = shouldBumpStreak
      ? p.daily.lastStreakDate === prevKey
        ? p.daily.streak + 1
        : 1
      : p.daily.streak;

    engineRef.current?.sound.buy();
    commitProfile({
      ...p,
      bananaBank: p.bananaBank + reward,
      daily: {
        ...p.daily,
        claimed: nextClaimed,
        streak: nextStreak,
        lastStreakDate: today,
      },
    });
  };

  const handleRaceGhostFromBoard = (entry: LeaderboardEntry) => {
    startGame({
      mode: 'race_ghost',
      seed: Math.floor(Math.random() * 999999) + 1,
      targetMeters: Math.max(400, Math.min(1000, Math.round(entry.distance / 100) * 100 || 500)),
      rivalName: entry.displayName,
      rivalSkin: entry.skin,
      rivalGhost: entry.ghostSamples,
    });
  };

  const hasClaimableDaily = getDailyChallenges(getTodayKey()).some(
    (c) => (profile.daily.progress[c.id] ?? 0) >= c.target && !profile.daily.claimed.includes(c.id)
  );

  const sendWhenOpen = (payload: Record<string, unknown>) => {
    const ws = ensureWs();
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    } else {
      ws.addEventListener(
        'open',
        () => {
          ws.send(JSON.stringify(payload));
        },
        { once: true }
      );
    }
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#062c1e]">
      {/* Isolated full-bleed Three.js 3D WebGL game surface */}
      <div
        ref={mountRef}
        data-testid="game-canvas"
        onPointerDown={(e) => {
          if (phase !== 'playing') return;
          swipeStartRef.current = { x: e.clientX, y: e.clientY, active: true };
          engineRef.current?.triggerJumpDown();
        }}
        onPointerUp={(e) => {
          if (phase !== 'playing') return;
          const start = swipeStartRef.current;
          swipeStartRef.current = { x: 0, y: 0, active: false };
          if (start.active) {
            const action = classifySwipeGesture(e.clientX - start.x, e.clientY - start.y);
            if (action === 'dash') {
              engineRef.current?.triggerDash();
            } else if (action === 'call') {
              engineRef.current?.triggerBananaCall();
            } else if (action === 'slam') {
              engineRef.current?.triggerSlam();
            } else if (action === 'super_jump') {
              engineRef.current?.triggerJumpDown(true);
            }
          }
          engineRef.current?.triggerJumpUp();
        }}
        onPointerCancel={() => {
          swipeStartRef.current = { x: 0, y: 0, active: false };
          engineRef.current?.triggerJumpUp();
        }}
        className="block h-full w-full touch-none cursor-pointer"
      />

      {/* Title Screen */}
      {phase === 'title' && modal === 'none' && (
        <TitleOverlay
          profile={profile}
          userEmail={user?.email ?? null}
          authLoading={authLoading}
          hasClaimableDaily={hasClaimableDaily}
          onPlay={() => startGame({ mode: 'endless' })}
          onPlayDaily={() => startGame({ mode: 'daily', seed: getDailySeed(getTodayKey()) })}
          onOpenRace={() => setModal('race')}
          onOpenMarket={() => setModal('market')}
          onOpenDaily={() => setModal('daily')}
          onOpenBoard={() => setModal('board')}
          onToggleMute={handleToggleMute}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
        />
      )}

      {/* Playing / Countdown HUD */}
      {(phase === 'playing' || phase === 'countdown' || phase === 'paused') && (
        <PlayingHud
          hud={hud}
          muted={profile.muted}
          onTogglePause={() => engineRef.current?.togglePause()}
          onToggleMute={handleToggleMute}
          onTouchJumpDown={() => engineRef.current?.triggerJumpDown()}
          onTouchJumpUp={() => engineRef.current?.triggerJumpUp()}
          onTouchDash={() => engineRef.current?.triggerDash()}
          onTouchCall={() => engineRef.current?.triggerBananaCall()}
        />
      )}

      {/* Pause Modal */}
      {phase === 'paused' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/55 p-4">
          <div className="wood-panel flex w-full max-w-xs flex-col gap-3 rounded-2xl p-6 text-center text-[#fffbeb]">
            <h2 className="font-display text-3xl font-extrabold text-[#fde047]">Paused</h2>
            <p className="text-xs text-[#fef3c7]/70 font-mono-nums">
              {hud.distance}m · {hud.score.toLocaleString()} pts
            </p>
            <button
              type="button"
              onClick={() => engineRef.current?.togglePause()}
              className="wood-button mt-2 flex items-center justify-center gap-2 rounded-xl border-2 border-[#78350f] bg-[#f59e0b] py-3 font-display font-extrabold text-[#1c1917] cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Resume</span>
            </button>
            <button
              type="button"
              onClick={() => startGame(lastRunOptsRef.current)}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#5c402c] bg-[#2a1d15] py-2.5 text-sm font-bold text-[#fef3c7] hover:bg-[#3b2a1f] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Restart</span>
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.returnToTitle()}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#5c402c] bg-[#2a1d15] py-2.5 text-sm font-bold text-[#fef3c7] hover:bg-[#3b2a1f] cursor-pointer"
            >
              <Home className="h-4 w-4" />
              <span>Title Screen</span>
            </button>
          </div>
        </div>
      )}

      {/* Game Over / Race Result Modal */}
      {phase === 'gameover' && lastStats && modal === 'none' && (
        <GameOverModal
          stats={lastStats}
          profile={profile}
          onRetry={(boosts) => startGame({ ...lastRunOptsRef.current, ...boosts })}
          onOpenMarket={() => setModal('market')}
          onOpenBoard={() => setModal('board')}
          onReturnTitle={() => {
            setLastStats(null);
            engineRef.current?.returnToTitle();
          }}
        />
      )}

      {/* Market Modal */}
      {modal === 'market' && (
        <MarketModal
          profile={profile}
          onClose={() => setModal('none')}
          onUpgradePowerUp={handleUpgradePowerUp}
          onBuyConsumable={handleBuyConsumable}
          onBuyOrEquipSkin={handleBuyOrEquipSkin}
          onBuyOrEquipTrail={handleBuyOrEquipTrail}
        />
      )}

      {/* Daily Challenges Modal */}
      {modal === 'daily' && (
        <DailyModal
          profile={profile}
          onClose={() => setModal('none')}
          onClaimReward={handleClaimDaily}
          onPlayDailySeed={() => startGame({ mode: 'daily', seed: getDailySeed(getTodayKey()) })}
        />
      )}

      {/* Leaderboard Modal */}
      {modal === 'board' && (
        <LeaderboardModal
          profile={profile}
          userUid={user?.uid ?? null}
          onClose={() => setModal('none')}
          onRaceGhost={handleRaceGhostFromBoard}
          onSignIn={handleSignIn}
        />
      )}

      {/* Race Modal */}
      {modal === 'race' && (
        <RaceModal
          profile={profile}
          pbGhostAvailable={loadPersonalBestGhost().length >= 2}
          room={room}
          wsError={wsError}
          onClose={() => setModal('none')}
          onCreateRoom={(targetMeters) => {
            setWsError(null);
            sendWhenOpen({
              type: 'room:create',
              name: profile.displayName,
              skin: profile.equippedSkin,
              targetMeters,
            });
          }}
          onJoinRoom={(roomId) => {
            setWsError(null);
            sendWhenOpen({
              type: 'room:join',
              roomId,
              name: profile.displayName,
              skin: profile.equippedSkin,
            });
          }}
          onQuickMatch={() => {
            setWsError(null);
            sendWhenOpen({
              type: 'room:quick_match',
              name: profile.displayName,
              skin: profile.equippedSkin,
            });
          }}
          onStartLiveRoom={() => {
            sendWs({ type: 'room:start' });
          }}
          onLeaveRoom={() => {
            sendWs({ type: 'room:leave' });
            setRoom(null);
          }}
          onStartGhostRace={(rival) =>
            startGame({
              mode: 'race_ghost',
              seed: Math.floor(Math.random() * 999999) + 1,
              targetMeters: rival.targetMeters,
              rivalName: rival.name,
              rivalSkin: rival.skin,
              rivalGhost: rival.ghostSamples,
            })
          }
          onStartPersonalBestGhost={(targetMeters) =>
            startGame({
              mode: 'race_ghost',
              seed: Math.floor(Math.random() * 999999) + 1,
              targetMeters,
              rivalName: 'Your PB',
              rivalSkin: profile.equippedSkin,
              rivalGhost: loadPersonalBestGhost(),
            })
          }
        />
      )}
    </div>
  );
}
