import React from 'react';
import { Calendar, LogIn, LogOut, Play, ShoppingBag, Swords, Trophy, Volume2, VolumeX } from 'lucide-react';
import { PlayerProfile } from '../game/types';

interface TitleOverlayProps {
  profile: PlayerProfile;
  userEmail: string | null;
  authLoading: boolean;
  hasClaimableDaily: boolean;
  onPlay: () => void;
  onPlayDaily: () => void;
  onOpenRace: () => void;
  onOpenMarket: () => void;
  onOpenDaily: () => void;
  onOpenBoard: () => void;
  onToggleMute: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  profile,
  userEmail,
  authLoading,
  hasClaimableDaily,
  onPlay,
  onPlayDaily,
  onOpenRace,
  onOpenMarket,
  onOpenDaily,
  onOpenBoard,
  onToggleMute,
  onSignIn,
  onSignOut,
}) => {
  return (
    <div className="pointer-events-none fixed inset-0 flex flex-col justify-between p-5 sm:p-8">
      {/* Top compact utility strip */}
      <div className="flex items-center justify-between gap-4">
        <div className="pointer-events-auto flex items-center gap-4 text-sm font-semibold text-[#fef3c7] hud-text-stroke">
          <span className="font-mono-nums">{profile.bananaBank.toLocaleString()} bananas</span>
          <span aria-hidden="true" className="opacity-60">·</span>
          <span className="font-mono-nums">Best {profile.bestDistance}m</span>
          {profile.raceWins > 0 && (
            <>
              <span aria-hidden="true" className="opacity-60 hidden sm:inline">·</span>
              <span className="font-mono-nums hidden sm:inline">{profile.raceWins} wins</span>
            </>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={profile.muted ? 'Unmute sound' : 'Mute sound'}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#fef3c7]/30 bg-[#1c1917]/75 text-[#fef3c7] hover:bg-[#1c1917] transition-colors cursor-pointer"
          >
            {profile.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {!authLoading &&
            (userEmail ? (
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                className="flex h-10 items-center gap-2 rounded-xl border border-[#fef3c7]/30 bg-[#1c1917]/75 px-3 text-xs font-semibold text-[#fef3c7] hover:bg-[#1c1917] transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="max-w-[120px] truncate">{profile.displayName}</span>
                <LogOut className="h-3.5 w-3.5 opacity-80" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="flex h-10 items-center gap-1.5 rounded-xl border border-[#fde047]/40 bg-[#1c1917]/80 px-3.5 text-xs font-semibold text-[#fef08a] hover:bg-[#1c1917] transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
            ))}
        </div>
      </div>

      {/* Main focal lockup anchored in upper-left calm sky space */}
      <div className="flex flex-1 items-start pt-4 sm:pt-8">
        <div className="pointer-events-auto flex max-w-xl flex-col items-start gap-4 sm:gap-5">
          {/* Custom inline SVG Wooden & Canopy Title Emblem */}
          <svg
            viewBox="0 0 540 165"
            className="w-[290px] sm:w-[410px] md:w-[470px] h-auto"
            role="img"
            aria-label="Canopy Rush"
          >
            {/* Baked crisp emblem shadow */}
            <path
              d="M32 50 Q274 28 516 50 L506 134 Q274 158 42 134 Z"
              fill="rgba(6, 44, 30, 0.45)"
            />
            {/* Lush tropical leaves left */}
            <path
              d="M42 54 C4 34, 8 4, 52 16 C64 20, 62 46, 42 54 Z"
              fill="#10b981"
              stroke="#062c1e"
              strokeWidth="5"
              strokeLinejoin="round"
            />
            <path d="M18 20 Q36 36 44 50" fill="none" stroke="#86efac" strokeWidth="2.5" strokeLinecap="round" />
            <path
              d="M34 62 C0 68, -2 44, 24 38 C36 36, 42 52, 34 62 Z"
              fill="#059669"
              stroke="#062c1e"
              strokeWidth="4.5"
              strokeLinejoin="round"
            />
            {/* Lush tropical leaves right */}
            <path
              d="M498 54 C536 34, 532 4, 488 16 C476 20, 478 46, 498 54 Z"
              fill="#34d399"
              stroke="#062c1e"
              strokeWidth="5"
              strokeLinejoin="round"
            />
            <path d="M522 20 Q504 36 496 50" fill="none" stroke="#d1fae5" strokeWidth="2.5" strokeLinecap="round" />
            {/* Carved wood banner backing */}
            <path
              d="M28 42 Q270 20 512 42 L502 126 Q270 150 38 126 Z"
              fill="#3b2619"
              stroke="#1a0f08"
              strokeWidth="7"
              strokeLinejoin="round"
            />
            <path
              d="M40 50 Q270 30 500 50 L491 118 Q270 140 49 118 Z"
              fill="none"
              stroke="#8c5b37"
              strokeWidth="3"
            />
            {/* Title text */}
            <text
              x="270"
              y="98"
              textAnchor="middle"
              fill="#fef08a"
              stroke="#1a0f08"
              strokeWidth="8"
              paintOrder="stroke fill"
              fontFamily="'Bricolage Grotesque', sans-serif"
              fontWeight="800"
              fontSize="62"
              letterSpacing="-1.5"
            >
              Canopy Rush
            </text>
            {/* Banana accent crescent */}
            <path
              d="M225 129 Q270 144 315 126"
              fill="none"
              stroke="#fbbf24"
              strokeWidth="6.5"
              strokeLinecap="round"
            />
          </svg>

          {/* Primary Play + Quick Daily Seed */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onPlay}
              className="wood-button flex items-center gap-2.5 rounded-2xl border-2 border-[#78350f] bg-[#f59e0b] px-8 py-3.5 font-display text-xl font-extrabold text-[#1c1917] shadow-[0_6px_0_#78350f] hover:bg-[#fbbf24] cursor-pointer whitespace-nowrap"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>Play</span>
            </button>

            <button
              type="button"
              onClick={onPlayDaily}
              className="wood-button flex items-center gap-2 rounded-2xl border-2 border-[#064e3b] bg-[#10b981] px-5 py-3.5 font-display text-base font-bold text-[#052e16] shadow-[0_6px_0_#064e3b] hover:bg-[#34d399] cursor-pointer whitespace-nowrap"
            >
              <Calendar className="h-4 w-4" />
              <span>Daily Seed</span>
            </button>
          </div>

          {/* Feature Hub Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenRace}
              className="wood-button flex items-center gap-2 rounded-xl border border-[#fef3c7]/30 bg-[#1c1917]/82 px-4 py-2.5 text-sm font-semibold text-[#fef3c7] hover:bg-[#292524] cursor-pointer whitespace-nowrap"
            >
              <Swords className="h-4 w-4 text-[#fb7185]" />
              <span>Race</span>
            </button>

            <button
              type="button"
              onClick={onOpenMarket}
              className="wood-button flex items-center gap-2 rounded-xl border border-[#fef3c7]/30 bg-[#1c1917]/82 px-4 py-2.5 text-sm font-semibold text-[#fef3c7] hover:bg-[#292524] cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="h-4 w-4 text-[#fbbf24]" />
              <span>Market</span>
            </button>

            <button
              type="button"
              onClick={onOpenDaily}
              className="wood-button flex items-center gap-2 rounded-xl border border-[#fef3c7]/30 bg-[#1c1917]/82 px-4 py-2.5 text-sm font-semibold text-[#fef3c7] hover:bg-[#292524] cursor-pointer whitespace-nowrap"
            >
              <Calendar className="h-4 w-4 text-[#34d399]" />
              <span>Daily{hasClaimableDaily ? ' (Reward)' : ''}</span>
            </button>

            <button
              type="button"
              onClick={onOpenBoard}
              className="wood-button flex items-center gap-2 rounded-xl border border-[#fef3c7]/30 bg-[#1c1917]/82 px-4 py-2.5 text-sm font-semibold text-[#fef3c7] hover:bg-[#292524] cursor-pointer whitespace-nowrap"
            >
              <Trophy className="h-4 w-4 text-[#fcd34d]" />
              <span>Leaderboard</span>
            </button>
          </div>
        </div>
      </div>

      {/* Single flat borderless control hint line */}
      <div className="flex items-center justify-center text-center text-xs sm:text-sm font-medium text-[#fef3c7]/90 hud-text-stroke">
        <span>Tap / Space Jump · Swipe L / A Banana Call · Swipe R / D Dash · Swipe Down / S Slam · Hold w/ Wings to Fly</span>
      </div>
    </div>
  );
};
