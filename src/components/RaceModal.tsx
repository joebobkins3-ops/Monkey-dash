import React, { useState } from 'react';
import { Copy, Check, Play, Swords, Users, X, Zap } from 'lucide-react';
import { LeaderboardEntry, PlayerProfile, RaceRoomSnapshot } from '../game/types';
import { getSeededRivals } from '../game/catalog';

interface RaceModalProps {
  profile: PlayerProfile;
  pbGhostAvailable: boolean;
  room: RaceRoomSnapshot | null;
  wsError: string | null;
  onClose: () => void;
  onCreateRoom: (targetMeters: number) => void;
  onJoinRoom: (roomId: string) => void;
  onQuickMatch: () => void;
  onStartLiveRoom: () => void;
  onLeaveRoom: () => void;
  onStartGhostRace: (rival: {
    name: string;
    skin: LeaderboardEntry['skin'];
    ghostSamples: LeaderboardEntry['ghostSamples'];
    targetMeters: number;
  }) => void;
  onStartPersonalBestGhost: (targetMeters: number) => void;
}

export const RaceModal: React.FC<RaceModalProps> = ({
  profile,
  pbGhostAvailable,
  room,
  wsError,
  onClose,
  onCreateRoom,
  onJoinRoom,
  onQuickMatch,
  onStartLiveRoom,
  onLeaveRoom,
  onStartGhostRace,
  onStartPersonalBestGhost,
}) => {
  const [tab, setTab] = useState<'live' | 'ghost'>('live');
  const [joinCode, setJoinCode] = useState('');
  const [distance, setDistance] = useState<number>(500);
  const [copied, setCopied] = useState(false);

  const rivals = getSeededRivals();

  const handleCopy = () => {
    if (!room) return;
    navigator.clipboard?.writeText(room.roomId).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div className="wood-panel flex max-h-[88vh] w-full max-w-xl flex-col rounded-2xl text-[#fffbeb]">
        <div className="flex items-center justify-between border-b border-[#5c402c] px-6 py-4">
          <div className="flex items-center gap-3">
            <Swords className="h-5 w-5 text-[#fb7185]" />
            <div>
              <h2 className="font-display text-2xl font-extrabold leading-tight">Head-to-Head Race</h2>
              <p className="text-xs text-[#fef3c7]/70">Same jungle seed · First across the finish banner wins</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (room) onLeaveRoom();
              onClose();
            }}
            aria-label="Close race menu"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#5c402c] text-[#fef3c7] hover:bg-[#3b2a1f] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switch */}
        {!room && (
          <div className="flex gap-1 border-b border-[#5c402c]/70 px-6 py-2.5">
            <button
              type="button"
              onClick={() => setTab('live')}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold cursor-pointer ${
                tab === 'live' ? 'bg-[#f59e0b] text-[#1c1917]' : 'text-[#fef3c7]/80 hover:bg-[#3b2a1f]'
              }`}
            >
              Live 1v1 Room
            </button>
            <button
              type="button"
              onClick={() => setTab('ghost')}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold cursor-pointer ${
                tab === 'ghost' ? 'bg-[#f59e0b] text-[#1c1917]' : 'text-[#fef3c7]/80 hover:bg-[#3b2a1f]'
              }`}
            >
              Race a Ghost
            </button>
          </div>
        )}

        <div className="canopy-scroll overflow-y-auto p-6 space-y-5">
          {wsError && (
            <div className="rounded-xl border border-[#fb7185]/45 bg-[#4c0519]/40 px-4 py-2.5 text-xs text-[#fecdd3]">
              {wsError}
            </div>
          )}

          {/* Active Waiting Room Lobby */}
          {room ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-[#fde047]/40 bg-[#2a1d15] p-4">
                <div>
                  <div className="text-xs text-[#fef3c7]/70">Room Code</div>
                  <div className="font-mono-nums text-3xl font-bold tracking-widest text-[#fde047]">
                    {room.roomId}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#5c402c] bg-[#3b2a1f] px-3.5 py-2 text-xs font-bold text-[#fef3c7] hover:bg-[#4e3729] cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[#6ee7b7]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Code'}</span>
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-xs text-[#fef3c7]/75 font-mono-nums">
                  Sprint Distance: {room.targetMeters}m · Racers ({room.players.length}/2)
                </div>
                {room.players.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-[#5c402c] bg-[#2a1d15] px-4 py-3"
                  >
                    <span className="font-display font-bold">{p.name}</span>
                    <span className="text-xs text-[#6ee7b7]">Ready</span>
                  </div>
                ))}
                {room.players.length < 2 && (
                  <div className="rounded-xl border border-dashed border-[#5c402c] px-4 py-3 text-center text-xs text-[#fef3c7]/65">
                    Share code {room.roomId} with a friend, or start now as a solo time trial.
                  </div>
                )}
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={onStartLiveRoom}
                  className="wood-button flex-1 flex items-center justify-center gap-2 rounded-xl border-2 border-[#064e3b] bg-[#10b981] px-4 py-3 font-display font-extrabold text-[#052e16] cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>{room.players.length >= 2 ? 'Start Race' : 'Start Solo Trial'}</span>
                </button>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="rounded-xl border border-[#5c402c] bg-[#2a1d15] px-4 py-3 text-sm font-semibold text-[#fef3c7] hover:bg-[#3b2a1f] cursor-pointer"
                >
                  Leave
                </button>
              </div>
            </div>
          ) : tab === 'live' ? (
            <div className="space-y-5">
              {/* Distance selector */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-[#fef3c7]/80">Sprint Length</label>
                <div className="grid grid-cols-3 gap-2">
                  {[500, 800, 1200].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDistance(m)}
                      className={`rounded-xl border py-2 text-sm font-bold font-mono-nums cursor-pointer ${
                        distance === m
                          ? 'border-[#fde047] bg-[#f59e0b] text-[#1c1917]'
                          : 'border-[#5c402c] bg-[#2a1d15] text-[#fef3c7]/85 hover:bg-[#3b2a1f]'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={onQuickMatch}
                  className="wood-button flex items-center justify-center gap-2 rounded-xl border-2 border-[#78350f] bg-[#f59e0b] px-4 py-3 font-display font-extrabold text-[#1c1917] cursor-pointer"
                >
                  <Zap className="h-4 w-4 fill-current" />
                  <span>Quick Match</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCreateRoom(distance)}
                  className="wood-button flex items-center justify-center gap-2 rounded-xl border-2 border-[#064e3b] bg-[#10b981] px-4 py-3 font-display font-extrabold text-[#052e16] cursor-pointer"
                >
                  <Users className="h-4 w-4" />
                  <span>Create Room</span>
                </button>
              </div>

              {/* Join Room by Code */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (joinCode.trim().length >= 3) onJoinRoom(joinCode.trim().toUpperCase());
                }}
                className="flex gap-2"
              >
                <label htmlFor="race-code-input" className="sr-only">
                  Room code
                </label>
                <input
                  id="race-code-input"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 6))}
                  placeholder="Enter room code"
                  className="flex-1 rounded-xl border border-[#5c402c] bg-[#1a120d] px-4 py-2.5 text-sm font-mono-nums uppercase tracking-widest text-[#fffbeb] placeholder:normal-case placeholder:tracking-normal placeholder:text-[#fef3c7]/40 focus:border-[#fde047] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-xl border border-[#5c402c] bg-[#3b2a1f] px-5 py-2.5 text-sm font-bold text-[#fef3c7] hover:bg-[#4e3729] cursor-pointer"
                >
                  Join
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Distance selector for ghost race */}
              <div className="flex items-center justify-between gap-2 pb-1">
                <span className="text-xs font-semibold text-[#fef3c7]/80">Target Sprint</span>
                <div className="flex gap-1.5">
                  {[400, 600, 900].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDistance(m)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold font-mono-nums cursor-pointer ${
                        distance === m
                          ? 'bg-[#f59e0b] text-[#1c1917]'
                          : 'bg-[#2a1d15] text-[#fef3c7]/75 hover:bg-[#3b2a1f]'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>

              {/* Personal Best Ghost */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#fde047]/40 bg-[#3b2a1d] p-4">
                <div>
                  <div className="font-display font-bold">Your Personal Best Ghost</div>
                  <div className="text-xs text-[#fef3c7]/70 font-mono-nums">
                    {pbGhostAvailable ? `Best ${profile.bestDistance}m` : 'Finish a run to record your ghost'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!pbGhostAvailable}
                  onClick={() => onStartPersonalBestGhost(distance)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap cursor-pointer ${
                    pbGhostAvailable
                      ? 'bg-[#fde047] text-[#1c1917] hover:bg-[#fef08a]'
                      : 'bg-[#2a1d15] text-[#fef3c7]/35 cursor-not-allowed'
                  }`}
                >
                  Race PB
                </button>
              </div>

              {/* Seeded Jungle Rivals */}
              {rivals.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#5c402c] bg-[#2a1d15] p-4"
                >
                  <div>
                    <div className="font-display font-bold">{r.displayName}</div>
                    <div className="text-xs text-[#fef3c7]/70 font-mono-nums">
                      Record {r.distance}m · {r.score.toLocaleString()} pts
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onStartGhostRace({
                        name: r.displayName,
                        skin: r.skin,
                        ghostSamples: r.ghostSamples,
                        targetMeters: distance,
                      })
                    }
                    className="rounded-lg bg-[#fb7185] px-3.5 py-2 text-xs font-bold text-[#1c1917] hover:bg-[#fda4af] cursor-pointer whitespace-nowrap"
                  >
                    Race Now
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
