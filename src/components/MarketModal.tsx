import React, { useState } from 'react';
import { Check, Magnet, Rocket, Shield, ShoppingBag, Wind, X, Zap } from 'lucide-react';
import {
  CONSUMABLES,
  getPowerUpDuration,
  getUpgradeCost,
  POWER_UPS,
  SKINS,
  TRAILS,
} from '../game/catalog';
import { PlayerProfile, PowerUpType, SkinId, TrailId } from '../game/types';

interface MarketModalProps {
  profile: PlayerProfile;
  onClose: () => void;
  onUpgradePowerUp: (type: PowerUpType) => void;
  onBuyConsumable: (id: 'headstart' | 'backupShield') => void;
  onBuyOrEquipSkin: (id: SkinId) => void;
  onBuyOrEquipTrail: (id: TrailId) => void;
}

const ICONS: Record<PowerUpType, React.ReactNode> = {
  magnet: <Magnet className="h-5 w-5" />,
  shield: <Shield className="h-5 w-5" />,
  rocket: <Rocket className="h-5 w-5" />,
  glider: <Wind className="h-5 w-5" />,
  doubleBanana: <Zap className="h-5 w-5" />,
};

export const MarketModal: React.FC<MarketModalProps> = ({
  profile,
  onClose,
  onUpgradePowerUp,
  onBuyConsumable,
  onBuyOrEquipSkin,
  onBuyOrEquipTrail,
}) => {
  const [tab, setTab] = useState<'upgrades' | 'skins' | 'trails'>('upgrades');

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div className="wood-panel flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl text-[#fffbeb]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#5c402c] px-6 py-4">
          <div className="flex items-center gap-3">
            <ShoppingBag className="h-5 w-5 text-[#fbbf24]" />
            <h2 className="font-display text-2xl font-extrabold">Jungle Market</h2>
          </div>
          <div className="flex items-center gap-4">
            <span className="font-mono-nums text-sm font-bold text-[#fde047]">
              {profile.bananaBank.toLocaleString()} bananas
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close market"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#5c402c] text-[#fef3c7] hover:bg-[#3b2a1f] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-[#5c402c]/70 px-6 py-2.5">
          {(['upgrades', 'skins', 'trails'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold capitalize transition-colors cursor-pointer ${
                tab === t
                  ? 'bg-[#f59e0b] text-[#1c1917]'
                  : 'text-[#fef3c7]/80 hover:bg-[#3b2a1f] hover:text-[#fffbeb]'
              }`}
            >
              {t === 'upgrades' ? 'Power-Ups' : t === 'skins' ? 'Monkey Skins' : 'Jump Trails'}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="canopy-scroll overflow-y-auto p-6 space-y-6">
          {tab === 'upgrades' && (
            <>
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold text-[#fde047]">Single-Run Boosts</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {CONSUMABLES.map((item) => {
                    const owned = profile.consumables[item.id];
                    const canAfford = profile.bananaBank >= item.cost;
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-[#5c402c] bg-[#2a1d15] p-4"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display font-bold text-base">{item.name}</span>
                            <span className="font-mono-nums text-xs text-[#fef3c7]/75">Owned: {owned}</span>
                          </div>
                          <p className="mt-1 text-xs text-[#fef3c7]/75">{item.description}</p>
                        </div>
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => onBuyConsumable(item.id)}
                          className={`rounded-lg px-3 py-2 text-xs font-bold font-mono-nums transition-colors cursor-pointer ${
                            canAfford
                              ? 'bg-[#f59e0b] text-[#1c1917] hover:bg-[#fbbf24]'
                              : 'bg-[#3b2a1f] text-[#fef3c7]/40 cursor-not-allowed'
                          }`}
                        >
                          Buy · {item.cost} bananas
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="font-display text-base font-bold text-[#fde047]">Permanent Upgrades</h3>
                <div className="space-y-2.5">
                  {(Object.keys(POWER_UPS) as PowerUpType[]).map((key) => {
                    const meta = POWER_UPS[key];
                    const level = profile.upgrades[key];
                    const isMax = level >= meta.maxLevel;
                    const cost = getUpgradeCost(key, level);
                    const canAfford = !isMax && profile.bananaBank >= cost;
                    const currentDur = getPowerUpDuration(key, level);
                    const nextDur = getPowerUpDuration(key, Math.min(meta.maxLevel, level + 1));

                    return (
                      <div
                        key={key}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#5c402c] bg-[#2a1d15] p-4"
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#1c1917]"
                            style={{ backgroundColor: meta.color }}
                          >
                            {ICONS[key]}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-display font-bold">{meta.name}</span>
                              <span className="text-xs font-mono-nums text-[#fef3c7]/70">
                                Lv {level}/{meta.maxLevel}
                              </span>
                            </div>
                            <p className="text-xs text-[#fef3c7]/75">
                              {meta.description}{' '}
                              {key === 'shield'
                                ? `(${currentDur} charge${currentDur > 1 ? 's' : ''})`
                                : `(${currentDur.toFixed(1)}s${!isMax ? ` → ${nextDur.toFixed(1)}s` : ''})`}
                            </p>
                            {/* Level bar */}
                            <div className="mt-2 flex gap-1">
                              {[1, 2, 3, 4, 5].map((pip) => (
                                <div
                                  key={pip}
                                  className="h-1.5 w-7 rounded-full"
                                  style={{
                                    backgroundColor: pip <= level ? meta.color : 'rgba(255,255,255,0.12)',
                                  }}
                                />
                              ))}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isMax || !canAfford}
                          onClick={() => onUpgradePowerUp(key)}
                          className={`shrink-0 rounded-lg px-4 py-2 text-xs font-bold font-mono-nums whitespace-nowrap cursor-pointer ${
                            isMax
                              ? 'bg-[#10b981]/25 text-[#6ee7b7] cursor-default'
                              : canAfford
                                ? 'bg-[#f59e0b] text-[#1c1917] hover:bg-[#fbbf24]'
                                : 'bg-[#3b2a1f] text-[#fef3c7]/40 cursor-not-allowed'
                          }`}
                        >
                          {isMax ? 'Maxed' : `Upgrade · ${cost}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'skins' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SKINS.map((skin) => {
                const owned = profile.ownedSkins.includes(skin.id);
                const equipped = profile.equippedSkin === skin.id;
                const canAfford = profile.bananaBank >= skin.cost;

                return (
                  <div
                    key={skin.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-4 ${
                      equipped ? 'border-[#fde047] bg-[#3b2a1d]' : 'border-[#5c402c] bg-[#2a1d15]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0 rounded-xl bg-[#062c1e]/60 p-1">
                        <circle cx="32" cy="36" r="14" fill={skin.fur} />
                        <circle cx="20" cy="24" r="6" fill={skin.fur} />
                        <circle cx="44" cy="24" r="6" fill={skin.fur} />
                        <circle cx="32" cy="27" r="12" fill={skin.fur} />
                        <ellipse cx="32" cy="30" rx="8" ry="6.5" fill={skin.belly} />
                        <circle cx="28" cy="27" r="2" fill="#1c1917" />
                        <circle cx="36" cy="27" r="2" fill="#1c1917" />
                        {skin.hat === 'crown' && (
                          <path d="M22 18 L24 9 L32 14 L40 9 L42 18 Z" fill="#fbbf24" />
                        )}
                        {skin.hat === 'explorer' && (
                          <>
                            <ellipse cx="32" cy="17" rx="15" ry="4" fill="#d6c3a5" />
                            <path d="M22 17 A10 10 0 0 1 42 17 Z" fill="#d6c3a5" />
                          </>
                        )}
                        {skin.hat === 'ninja' && <rect x="19" y="18" width="26" height="4.5" fill="#f43f5e" />}
                      </svg>
                      <div>
                        <div className="font-display font-bold">{skin.name}</div>
                        <div className="text-xs text-[#fef3c7]/70">{skin.perkText}</div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!owned && !canAfford}
                      onClick={() => onBuyOrEquipSkin(skin.id)}
                      className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-bold font-mono-nums whitespace-nowrap cursor-pointer ${
                        equipped
                          ? 'bg-[#10b981] text-[#052e16]'
                          : owned
                            ? 'bg-[#fef3c7] text-[#1c1917] hover:bg-white'
                            : canAfford
                              ? 'bg-[#f59e0b] text-[#1c1917] hover:bg-[#fbbf24]'
                              : 'bg-[#3b2a1f] text-[#fef3c7]/40 cursor-not-allowed'
                      }`}
                    >
                      {equipped ? (
                        <span className="inline-flex items-center gap-1">
                          <Check className="h-3.5 w-3.5" />
                          Active
                        </span>
                      ) : owned ? (
                        'Equip'
                      ) : (
                        `${skin.cost}`
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'trails' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {TRAILS.map((trail) => {
                const owned = profile.ownedTrails.includes(trail.id);
                const equipped = profile.equippedTrail === trail.id;
                const canAfford = profile.bananaBank >= trail.cost;

                return (
                  <div
                    key={trail.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-4 ${
                      equipped ? 'border-[#fde047] bg-[#3b2a1d]' : 'border-[#5c402c] bg-[#2a1d15]'
                    }`}
                  >
                    <div>
                      <div className="font-display font-bold">{trail.name}</div>
                      <div className="text-xs text-[#fef3c7]/70">{trail.perkText}</div>
                      <div className="mt-2.5 flex items-center gap-1.5">
                        {trail.colors.map((c) => (
                          <span key={c} className="h-4 w-4 rounded-full" style={{ backgroundColor: c }} />
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!owned && !canAfford}
                      onClick={() => onBuyOrEquipTrail(trail.id)}
                      className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-bold font-mono-nums whitespace-nowrap cursor-pointer ${
                        equipped
                          ? 'bg-[#10b981] text-[#052e16]'
                          : owned
                            ? 'bg-[#fef3c7] text-[#1c1917] hover:bg-white'
                            : canAfford
                              ? 'bg-[#f59e0b] text-[#1c1917] hover:bg-[#fbbf24]'
                              : 'bg-[#3b2a1f] text-[#fef3c7]/40 cursor-not-allowed'
                      }`}
                    >
                      {equipped ? 'Active' : owned ? 'Equip' : `${trail.cost}`}
                    </button>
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
