import React from 'react';
import { Calendar, CheckCircle2, Flame, Play, X } from 'lucide-react';
import { getDailyChallenges, getTodayKey } from '../game/daily';
import { PlayerProfile } from '../game/types';

interface DailyModalProps {
  profile: PlayerProfile;
  onClose: () => void;
  onClaimReward: (challengeId: string, reward: number) => void;
  onPlayDailySeed: () => void;
}

export const DailyModal: React.FC<DailyModalProps> = ({
  profile,
  onClose,
  onClaimReward,
  onPlayDailySeed,
}) => {
  const today = getTodayKey();
  const challenges = getDailyChallenges(today);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div className="wood-panel flex max-h-[88vh] w-full max-w-xl flex-col rounded-2xl text-[#fffbeb]">
        <div className="flex items-center justify-between border-b border-[#5c402c] px-6 py-4">
          <div className="flex items-center gap-3">
            <Calendar className="h-5 w-5 text-[#34d399]" />
            <div>
              <h2 className="font-display text-2xl font-extrabold leading-tight">Daily Challenges</h2>
              <p className="text-xs text-[#fef3c7]/70 font-mono-nums">{today} · Same jungle seed worldwide</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close daily challenges"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#5c402c] text-[#fef3c7] hover:bg-[#3b2a1f] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="canopy-scroll overflow-y-auto p-6 space-y-5">
          {/* Streak & Daily PB summary */}
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-[#5c402c] bg-[#2a1d15] p-3">
              <div className="text-xs text-[#fef3c7]/70">Streak</div>
              <div className="mt-1 inline-flex items-center gap-1 font-display text-2xl font-extrabold text-[#fde047] font-mono-nums">
                <Flame className="h-4 w-4" />
                {profile.daily.streak}
              </div>
            </div>
            <div className="rounded-xl border border-[#5c402c] bg-[#2a1d15] p-3">
              <div className="text-xs text-[#fef3c7]/70">Daily Best</div>
              <div className="mt-1 font-display text-2xl font-extrabold text-[#6ee7b7] font-mono-nums">
                {profile.daily.dailyBestDistance}m
              </div>
            </div>
            <div className="rounded-xl border border-[#5c402c] bg-[#2a1d15] p-3">
              <div className="text-xs text-[#fef3c7]/70">Top Score</div>
              <div className="mt-1 font-display text-2xl font-extrabold text-[#fffbeb] font-mono-nums">
                {profile.daily.dailyBestScore.toLocaleString()}
              </div>
            </div>
          </div>

          {/* 3 Daily Tasks */}
          <div className="space-y-3">
            {challenges.map((c) => {
              const current = Math.min(c.target, profile.daily.progress[c.id] ?? 0);
              const pct = Math.min(100, (current / c.target) * 100);
              const done = current >= c.target;
              const claimed = profile.daily.claimed.includes(c.id);

              return (
                <div
                  key={c.id}
                  className="flex flex-col gap-3 rounded-xl border border-[#5c402c] bg-[#2a1d15] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-display font-bold text-base">{c.title}</div>
                      <div className="text-xs text-[#fef3c7]/70 font-mono-nums">
                        {current} / {c.target} · Reward {c.reward} bananas
                      </div>
                    </div>

                    {claimed ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#6ee7b7] whitespace-nowrap">
                        <CheckCircle2 className="h-4 w-4" />
                        Claimed
                      </span>
                    ) : done ? (
                      <button
                        type="button"
                        onClick={() => onClaimReward(c.id, c.reward)}
                        className="rounded-lg bg-[#f59e0b] px-4 py-1.5 text-xs font-bold text-[#1c1917] hover:bg-[#fbbf24] cursor-pointer whitespace-nowrap"
                      >
                        Claim +{c.reward}
                      </button>
                    ) : (
                      <span className="text-xs font-mono-nums text-[#fef3c7]/60">{Math.round(pct)}%</span>
                    )}
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#1a120d]">
                    <div
                      className="h-full transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: done ? '#10b981' : '#f59e0b',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onPlayDailySeed}
            className="wood-button flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#064e3b] bg-[#10b981] px-5 py-3 font-display text-lg font-extrabold text-[#052e16] shadow-[0_4px_0_#064e3b] hover:bg-[#34d399] cursor-pointer"
          >
            <Play className="h-5 w-5 fill-current" />
            <span>Play Today&apos;s Daily Seed</span>
          </button>
        </div>
      </div>
    </div>
  );
};
