import React, { useState } from 'react';
import { Home, Play, Rocket, Shield, ShoppingBag, Trophy } from 'lucide-react';
import { PlayerProfile, RunStats } from '../game/types';

interface GameOverModalProps {
  stats: RunStats;
  profile: PlayerProfile;
  onRetry: (opts: { useHeadstart: boolean; useBackupShield: boolean }) => void;
  onOpenMarket: () => void;
  onOpenBoard: () => void;
  onReturnTitle: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  stats,
  profile,
  onRetry,
  onOpenMarket,
  onOpenBoard,
  onReturnTitle,
}) => {
  const [useHeadstart, setUseHeadstart] = useState(false);
  const [useBackupShield, setUseBackupShield] = useState(false);

  const heading =
    stats.outcome === 'won'
      ? 'Victory!'
      : stats.outcome === 'lost'
        ? 'Race Finished'
        : stats.isNewBestScore || stats.isNewBestDistance
          ? 'New Personal Best!'
          : 'Run Complete';

  const subtitle =
    stats.outcome === 'won'
      ? `Beat ${stats.rivalName || 'your rival'} to ${stats.raceTargetMeters || stats.distance}m in ${stats.elapsedSec.toFixed(2)}s!`
      : stats.outcome === 'lost'
        ? `${stats.rivalName || 'Your rival'} crossed first — jump right back in!`
        : `${stats.treesJumped} trees jumped · ${stats.vinesSwung} vines swung`;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/62 p-4">
      <div className="wood-panel flex w-full max-w-md flex-col gap-5 rounded-2xl p-6 text-[#fffbeb]">
        <div className="text-center">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-[#fde047]">
            {heading}
          </h2>
          <p className="mt-1 text-sm text-[#fef3c7]/80">{subtitle}</p>
        </div>

        {/* Key Run Metrics */}
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl border border-[#5c402c] bg-[#2a1d15] p-3">
            <div className="text-xs text-[#fef3c7]/65">Score</div>
            <div className="mt-0.5 font-display text-xl font-extrabold font-mono-nums">
              {stats.score.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-[#5c402c] bg-[#2a1d15] p-3">
            <div className="text-xs text-[#fef3c7]/65">Distance</div>
            <div className="mt-0.5 font-display text-xl font-extrabold text-[#6ee7b7] font-mono-nums">
              {stats.distance}m
            </div>
          </div>
          <div className="rounded-xl border border-[#5c402c] bg-[#2a1d15] p-3">
            <div className="text-xs text-[#fef3c7]/65">Bananas</div>
            <div className="mt-0.5 font-display text-xl font-extrabold text-[#fde047] font-mono-nums">
              +{stats.bananas}
            </div>
          </div>
        </div>

        {/* Personal Best Comparison */}
        <div className="flex items-center justify-between border-t border-b border-[#5c402c]/70 py-2.5 text-xs text-[#fef3c7]/80 font-mono-nums">
          <span>Best Score: {profile.bestScore.toLocaleString()}</span>
          <span>Best Dist: {profile.bestDistance}m</span>
          <span>Max x{stats.maxCombo}</span>
        </div>

        {/* Consumable pre-run boosters if owned */}
        {(profile.consumables.headstart > 0 || profile.consumables.backupShield > 0) && (
          <div className="flex flex-wrap gap-2">
            {profile.consumables.headstart > 0 && (
              <button
                type="button"
                onClick={() => setUseHeadstart((v) => !v)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                  useHeadstart
                    ? 'border-[#fb7185] bg-[#fb7185]/25 text-[#fecdd3]'
                    : 'border-[#5c402c] bg-[#2a1d15] text-[#fef3c7]/80'
                }`}
              >
                <Rocket className="h-3.5 w-3.5" />
                <span>Headstart ({profile.consumables.headstart})</span>
              </button>
            )}
            {profile.consumables.backupShield > 0 && (
              <button
                type="button"
                onClick={() => setUseBackupShield((v) => !v)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                  useBackupShield
                    ? 'border-[#34d399] bg-[#10b981]/25 text-[#a7f3d0]'
                    : 'border-[#5c402c] bg-[#2a1d15] text-[#fef3c7]/80'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Shield ({profile.consumables.backupShield})</span>
              </button>
            )}
          </div>
        )}

        {/* Primary Play Again CTA */}
        <button
          type="button"
          data-start="true"
          onClick={() => onRetry({ useHeadstart, useBackupShield })}
          className="wood-button flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#78350f] bg-[#f59e0b] px-6 py-3.5 font-display text-xl font-extrabold text-[#1c1917] shadow-[0_5px_0_#78350f] hover:bg-[#fbbf24] cursor-pointer"
        >
          <Play className="h-5 w-5 fill-current" />
          <span>Play Again</span>
        </button>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onOpenMarket}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#5c402c] bg-[#2a1d15] py-2.5 text-xs font-bold text-[#fef3c7] hover:bg-[#3b2a1f] cursor-pointer"
          >
            <ShoppingBag className="h-3.5 w-3.5 text-[#fbbf24]" />
            <span>Market</span>
          </button>
          <button
            type="button"
            onClick={onOpenBoard}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#5c402c] bg-[#2a1d15] py-2.5 text-xs font-bold text-[#fef3c7] hover:bg-[#3b2a1f] cursor-pointer"
          >
            <Trophy className="h-3.5 w-3.5 text-[#fcd34d]" />
            <span>Board</span>
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#5c402c] bg-[#2a1d15] py-2.5 text-xs font-bold text-[#fef3c7] hover:bg-[#3b2a1f] cursor-pointer"
          >
            <Home className="h-3.5 w-3.5" />
            <span>Title</span>
          </button>
        </div>
      </div>
    </div>
  );
};
