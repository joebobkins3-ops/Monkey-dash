import React from 'react';
import { Flame, Magnet, Pause, Play, Rocket, Shield, Volume2, VolumeX, Wind, Zap } from 'lucide-react';
import { HudSnapshot, PowerUpType } from '../game/types';

interface PlayingHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onTouchJumpDown: () => void;
  onTouchJumpUp: () => void;
  onTouchDash: () => void;
  onTouchCall: () => void;
}

const POWERUP_ICONS: Record<PowerUpType, React.ReactNode> = {
  magnet: <Magnet className="h-4 w-4 text-[#fcd34d]" />,
  shield: <Shield className="h-4 w-4 text-[#6ee7b7]" />,
  rocket: <Rocket className="h-4 w-4 text-[#fb7185]" />,
  glider: <Wind className="h-4 w-4 text-[#86efac]" />,
  doubleBanana: <Zap className="h-4 w-4 text-[#fde047]" />,
};

export const PlayingHud: React.FC<PlayingHudProps> = ({
  hud,
  muted,
  onTogglePause,
  onToggleMute,
  onTouchJumpDown,
  onTouchJumpUp,
  onTouchDash,
  onTouchCall,
}) => {
  const isRace = hud.mode === 'race_ghost' || hud.mode === 'race_live';
  const myPct = isRace ? Math.min(100, (hud.distance / Math.max(1, hud.raceTargetMeters)) * 100) : 0;
  const oppPct = isRace
    ? Math.min(100, (hud.opponentDistance / Math.max(1, hud.raceTargetMeters)) * 100)
    : 0;

  return (
    <div className="pointer-events-none fixed inset-0 flex flex-col justify-between p-4 sm:p-5">
      {/* Top perimeter HUD row */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-left: Distance, Score, Bananas, Flow Bar */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-4xl sm:text-5xl font-extrabold leading-none text-[#fffbeb] hud-hero-stroke font-mono-nums">
              {hud.distance}m
            </span>
            <span className="font-display text-lg font-bold text-[#fde047] hud-text-stroke font-mono-nums">
              {hud.score.toLocaleString()} pts
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs sm:text-sm font-bold text-[#fef3c7] hud-text-stroke">
            <span className="font-mono-nums">{hud.bananas} bananas</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-nums">x{hud.multiplier} combo</span>
            {hud.fever && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#fde047]">
                  <Flame className="h-3.5 w-3.5 fill-current" />
                  Fever
                </span>
              </>
            )}
          </div>

          {/* Flow Meter & Decaying Streak Bar */}
          <div className="flex flex-col gap-1">
            <div className="h-2 w-40 sm:w-48 overflow-hidden rounded-full border border-[#062c1e]/80 bg-[#062c1e]/60">
              <div
                className="h-full transition-transform duration-100 origin-left"
                style={{
                  width: '100%',
                  transform: `scaleX(${Math.max(0.02, hud.flow / 100)})`,
                  backgroundColor: hud.fever ? '#fde047' : '#34d399',
                }}
              />
            </div>
            {(hud.streakTimer ?? 0) > 0 && hud.combo > 0 && (
              <div className="h-1 w-28 sm:w-36 overflow-hidden rounded-full bg-[#062c1e]/45">
                <div
                  className="h-full transition-transform duration-75 origin-left bg-[#fbbf24]"
                  style={{
                    width: '100%',
                    transform: `scaleX(${Math.max(0, hud.streakTimer ?? 0)})`,
                  }}
                />
              </div>
            )}
            {hud.nextMilestone && (
              <span className="text-[11px] font-bold text-[#fef3c7] hud-text-stroke">
                {hud.nextMilestone}
              </span>
            )}
          </div>
        </div>

        {/* Top-center: Race Progress Bar when racing */}
        {isRace && hud.opponentName && (
          <div className="hidden sm:flex flex-col items-center gap-1.5 min-w-[260px] max-w-[360px] flex-1 pt-1">
            <div className="flex w-full items-center justify-between text-xs font-bold text-[#fffbeb] hud-text-stroke">
              <span>vs {hud.opponentName}</span>
              <span className={hud.opponentGapMeters >= 0 ? 'text-[#6ee7b7]' : 'text-[#fda4af]'}>
                {hud.opponentGapMeters >= 0
                  ? `+${hud.opponentGapMeters}m ahead`
                  : `${hud.opponentGapMeters}m behind`}
              </span>
              <span className="font-mono-nums">{hud.raceTargetMeters}m</span>
            </div>
            <div className="relative h-3 w-full rounded-full border border-[#062c1e] bg-[#062c1e]/70">
              {/* Rival dot */}
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full border-2 border-white bg-[#fb7185]"
                style={{ left: `${oppPct}%` }}
              />
              {/* Player dot */}
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-4 rounded-full border-2 border-[#062c1e] bg-[#fde047]"
                style={{ left: `${myPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Top-right: Active Power-Ups + Utility Buttons */}
        <div className="flex flex-col items-end gap-2">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#fef3c7]/35 bg-[#1c1917]/75 text-[#fef3c7] hover:bg-[#1c1917] cursor-pointer"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              aria-label={hud.phase === 'paused' ? 'Resume game' : 'Pause game'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#fef3c7]/35 bg-[#1c1917]/75 text-[#fef3c7] hover:bg-[#1c1917] cursor-pointer"
            >
              {hud.phase === 'paused' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            </button>
          </div>

          {/* Active Power-Up Timers */}
          <div className="flex flex-wrap justify-end gap-1.5">
            {(Object.keys(hud.powerUps) as PowerUpType[]).map((key) => {
              const val = hud.powerUps[key];
              if (val <= 0) return null;
              return (
                <div
                  key={key}
                  className="flex items-center gap-1 rounded-lg border border-[#fef3c7]/30 bg-[#1c1917]/80 px-2 py-1 text-xs font-bold text-[#fef3c7] font-mono-nums"
                >
                  {POWERUP_ICONS[key]}
                  <span>{key === 'shield' ? `x${val}` : `${val.toFixed(1)}s`}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Center transient toast or Race countdown */}
      <div className="flex flex-col items-center justify-center">
        {hud.phase === 'countdown' && (
          <div className="font-display text-7xl sm:text-8xl font-extrabold text-[#fef08a] hud-text-stroke">
            {hud.countdownNum > 0 ? hud.countdownNum : 'GO!'}
          </div>
        )}
        {hud.phase === 'playing' && hud.actionText && (
          <div className="font-display text-3xl sm:text-4xl font-extrabold text-[#fef08a] hud-hero-stroke tracking-tight">
            {hud.actionText}
          </div>
        )}
        {hud.phase === 'playing' && hud.toastText && (
          <div className="font-display text-xl sm:text-2xl font-extrabold text-[#d1fae5] hud-text-stroke">
            {hud.toastText}
          </div>
        )}
      </div>

      {/* Bottom corners: Dash meter & mobile touch buttons */}
      <div className="flex items-end justify-between gap-4">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onTouchDash();
          }}
          className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
            hud.dashCharge >= 1
              ? 'border-[#fde047] bg-[#1c1917]/85 text-[#fde047]'
              : 'border-[#fef3c7]/25 bg-[#1c1917]/55 text-[#fef3c7]/65'
          }`}
        >
          <Wind className="h-4 w-4" />
          <span className="font-mono-nums">
            {hud.dashCharge >= 1 ? 'Dash Ready [D]' : `${Math.round(hud.dashCharge * 100)}%`}
          </span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.stopPropagation();
              onTouchCall();
            }}
            className={`pointer-events-auto rounded-2xl border px-4 py-2.5 text-xs sm:text-sm font-display font-extrabold cursor-pointer ${
              (hud.callCharge ?? 1) >= 1
                ? 'border-[#fde047]/80 bg-[#064e3b]/85 text-[#fef08a]'
                : 'border-[#fef3c7]/25 bg-[#064e3b]/50 text-[#fef3c7]/65'
            }`}
          >
            {(hud.callCharge ?? 1) >= 1
              ? 'Call [A]'
              : `Call ${Math.round((hud.callCharge ?? 0) * 100)}%`}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.stopPropagation();
              onTouchJumpDown();
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onTouchJumpUp();
            }}
            onPointerLeave={onTouchJumpUp}
            className="pointer-events-auto md:hidden rounded-2xl border-2 border-[#78350f] bg-[#f59e0b]/95 px-6 py-3 font-display text-base font-extrabold text-[#1c1917] shadow-lg"
          >
            Jump
          </button>
        </div>
      </div>
    </div>
  );
};
