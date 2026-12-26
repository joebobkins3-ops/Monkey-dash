import React, { useEffect, useState } from 'react';
import { LogIn, Swords, Trophy, X } from 'lucide-react';
import { LeaderboardEntry, PlayerProfile } from '../game/types';
import { getSeededRivals } from '../game/catalog';
import { fetchLeaderboard } from '../lib/firebase';
import { loadLocalBoard } from '../lib/storage';
import { getTodayKey } from '../game/daily';

interface LeaderboardModalProps {
  profile: PlayerProfile;
  userUid: string | null;
  onClose: () => void;
  onRaceGhost: (entry: LeaderboardEntry) => void;
  onSignIn: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  profile,
  userUid,
  onClose,
  onRaceGhost,
  onSignIn,
}) => {
  const [tab, setTab] = useState<'endless' | 'daily' | 'race'>('endless');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);

    const load = async () => {
      const today = getTodayKey();
      const seeded = getSeededRivals();
      const local = loadLocalBoard().filter((e) => (tab === 'daily' ? e.mode === 'daily' && e.dateKey === today : e.mode === tab));
      let cloud: LeaderboardEntry[] = [];
      try {
        cloud = await fetchLeaderboard(tab, today);
      } catch {
        setErrorMsg('Showing local and rival rankings while cloud leaderboard syncs.');
      }

      if (cancelled) return;
      const byId = new Map<string, LeaderboardEntry>();
      for (const s of seeded) byId.set(s.id, s);
      for (const l of local) byId.set(l.id, l);
      for (const c of cloud) byId.set(c.id, c);

      const sorted = Array.from(byId.values()).sort((a, b) =>
        tab === 'race' ? (b.raceWins || 0) - (a.raceWins || 0) || b.score - a.score : b.score - a.score
      );
      setEntries(sorted.slice(0, 20));
      setLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [tab]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div className="wood-panel flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl text-[#fffbeb]">
        <div className="flex items-center justify-between border-b border-[#5c402c] px-6 py-4">
          <div className="flex items-center gap-3">
            <Trophy className="h-5 w-5 text-[#fcd34d]" />
            <div>
              <h2 className="font-display text-2xl font-extrabold leading-tight">Leaderboard</h2>
              <p className="text-xs text-[#fef3c7]/70 font-mono-nums">
                Personal Best: {profile.bestScore.toLocaleString()} pts · {profile.bestDistance}m
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#5c402c] text-[#fef3c7] hover:bg-[#3b2a1f] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#5c402c]/70 px-6 py-2.5">
          <div className="flex gap-1">
            {([
              ['endless', 'Global Top'],
              ['daily', 'Daily Seed'],
              ['race', 'Race Wins'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  tab === key
                    ? 'bg-[#f59e0b] text-[#1c1917]'
                    : 'text-[#fef3c7]/80 hover:bg-[#3b2a1f]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {!userUid && (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#fde047]/40 px-3 py-1.5 text-xs font-semibold text-[#fef08a] hover:bg-[#3b2a1f] cursor-pointer whitespace-nowrap"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in to post scores
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="px-6 pt-3 text-xs text-[#fde68a]/80">{errorMsg}</div>
        )}

        {/* Table */}
        <div className="canopy-scroll overflow-y-auto p-6">
          {loading ? (
            <div className="py-12 text-center text-sm text-[#fef3c7]/70">Loading rankings...</div>
          ) : entries.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#fef3c7]/70">
              No runs recorded yet. Play a round to claim the top branch!
            </div>
          ) : (
            <div className="space-y-2">
              {entries.map((entry, idx) => {
                const isMe = userUid && entry.userId === userUid;
                const canRace = Array.isArray(entry.ghostSamples) && entry.ghostSamples.length >= 2;
                return (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                      isMe ? 'border-[#fde047] bg-[#3b2a1d]' : 'border-[#5c402c]/80 bg-[#2a1d15]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span
                        className={`font-display text-lg font-extrabold w-7 text-center font-mono-nums ${
                          idx === 0
                            ? 'text-[#fde047]'
                            : idx === 1
                              ? 'text-[#e2e8f0]'
                              : idx === 2
                                ? 'text-[#fdba74]'
                                : 'text-[#fef3c7]/60'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 truncate">
                          <span className="font-display font-bold truncate">{entry.displayName}</span>
                          {entry.isBot && (
                            <span className="text-xs text-[#fef3c7]/50">Rival</span>
                          )}
                          {isMe && <span className="text-xs text-[#fde047]">You</span>}
                        </div>
                        <div className="text-xs text-[#fef3c7]/70 font-mono-nums">
                          {tab === 'race'
                            ? `${entry.raceWins || 0} wins · ${entry.distance}m`
                            : `${entry.score.toLocaleString()} pts · ${entry.distance}m · ${entry.bananas} bananas`}
                        </div>
                      </div>
                    </div>

                    {canRace && (
                      <button
                        type="button"
                        onClick={() => onRaceGhost(entry)}
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-[#fb7185]/50 bg-[#fb7185]/15 px-3 py-1.5 text-xs font-bold text-[#fecdd3] hover:bg-[#fb7185]/30 cursor-pointer whitespace-nowrap"
                      >
                        <Swords className="h-3.5 w-3.5" />
                        <span>Race Ghost</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
