import React from 'react';
import { Store, X, Check, Fish, Coins, Utensils, Wrench, ShoppingBag } from 'lucide-react';
import {
  FISH_SELL_PRICE,
  MATERIAL_ORDER,
  MATERIAL_SELL_PRICES,
  MATERIALS,
  SHOP_ITEMS,
} from '../game/constants';
import { GameHudState, MaterialId, ShopItem } from '../game/types';

interface ShopModalProps {
  hud: GameHudState;
  onBuyItem: (id: ShopItem['id']) => void;
  onSellAllFish: () => void;
  onSellMaterial: (mat: MaterialId, amount: number) => void;
  onClose: () => void;
}

export const ShopModal: React.FC<ShopModalProps> = ({
  hud,
  onBuyItem,
  onSellAllFish,
  onSellMaterial,
  onClose,
}) => {
  const getCombinedCount = (mat: MaterialId) =>
    (hud.suitInventory[mat] ?? 0) + (hud.shipStorage[mat] ?? 0);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(3, 6, 16, 0.78)' }}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-xl border border-slate-700/70 text-slate-100 shadow-2xl overflow-hidden"
        style={{ backgroundColor: 'rgba(11, 16, 29, 0.96)' }}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <Store className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-white">
                Galactic Outfitter &amp; Fish Market
              </h2>
              <p className="text-xs text-slate-400">
                Buy your Fishing Rod, resupply rations, or sell caught fish &amp; ores for Space Credits
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close Shop"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Balance & Catch Summary Strip */}
        <div className="shrink-0 px-6 py-3 border-b border-slate-800/80 bg-slate-900/60 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-2">
              <Coins className="w-4 h-4 text-amber-400" />
              <span className="text-slate-300">Space Credits:</span>
              <span className="font-mono-data text-sm font-bold text-amber-300">{hud.credits} CR</span>
            </div>
            <div className="flex items-center gap-2">
              <Fish className="w-4 h-4 text-cyan-400" />
              <span className="text-slate-300">Caught Fish:</span>
              <span className="font-mono-data text-sm font-bold text-cyan-300">{hud.fishCount}</span>
            </div>
            <div className="flex items-center gap-2">
              <Utensils className="w-4 h-4 text-orange-400" />
              <span className="text-slate-300">Food Rations:</span>
              <span className="font-mono-data text-sm font-bold text-orange-300">{hud.food}</span>
            </div>
          </div>
          <div className="text-[11px] text-slate-400">
            Earn Credits by catching fish, discovering worlds (+35 CR), decoding relics (+30 CR) &amp; shooting meteors (+15 CR)
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 space-y-6">
          {/* Buy Gear & Supplies */}
          <section>
            <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-slate-300 mb-3 flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-cyan-400" />
              Buy Equipment &amp; Supplies
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SHOP_ITEMS.map((item) => {
                const isBasicRod = item.id === 'fishing_rod';
                const isProRod = item.id === 'pro_fishing_rod';
                const ownedBasic = isBasicRod && hud.equipment.fishing_rod >= 1;
                const ownedPro = isProRod && hud.equipment.fishing_rod >= 2;
                const missingPrereq = isProRod && hud.equipment.fishing_rod === 0;
                const owned = ownedBasic || ownedPro;
                const canAfford = hud.credits >= item.price && !owned && !missingPrereq;

                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between p-4 rounded-lg border border-slate-800 bg-slate-900/50"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs text-cyan-400 font-medium mb-0.5">
                            {item.category}
                          </div>
                          <h4 className="font-display text-base font-semibold text-white">
                            {item.name}
                          </h4>
                        </div>
                        {owned ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 shrink-0">
                            <Check className="w-3.5 h-3.5" />
                            Owned
                          </span>
                        ) : (
                          <span className="font-mono-data text-xs font-bold text-amber-300 shrink-0">
                            {item.price} CR
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-300">
                        {item.description}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between gap-3">
                      <span className="text-[11px] text-slate-400">
                        {isBasicRod
                          ? 'Equip with [6] on island worlds'
                          : isProRod
                          ? 'Boosts bite speed & cast range'
                          : item.id === 'food_pack'
                          ? 'Use [H] to eat or [E] to tame wolves'
                          : `Hull: ${Math.round(hud.shipHull)} / ${hud.maxShipHull}`}
                      </span>
                      <button
                        onClick={() => onBuyItem(item.id)}
                        disabled={!canAfford}
                        className={`px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          owned
                            ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-500/30 cursor-default'
                            : canAfford
                            ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {owned
                          ? 'Purchased'
                          : missingPrereq
                          ? 'Buy Rod First'
                          : hud.credits < item.price
                          ? `Need ${item.price} CR`
                          : `Buy · ${item.price} CR`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Sell Fish & Surplus Ores */}
          <section className="space-y-3">
            <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Fish className="w-4 h-4 text-emerald-400" />
              Sell Caught Fish &amp; Ores
            </h3>

            {/* Fish Market Card */}
            <div className="p-4 rounded-lg border border-cyan-500/35 bg-cyan-950/20 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="font-display text-base font-semibold text-white">
                  Fresh Island Catch ({hud.fishCount} Fish in Cooler)
                </div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Market Rate: <span className="font-mono-data text-amber-300 font-semibold">{FISH_SELL_PRICE} CR</span> per fish · Fishing also grants bonus Food &amp; Credits immediately on catch!
                </div>
              </div>
              <button
                onClick={onSellAllFish}
                disabled={hud.fishCount <= 0}
                className={`px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  hud.fishCount > 0
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                {hud.fishCount > 0
                  ? `Sell All Fish (+${hud.fishCount * FISH_SELL_PRICE} CR)`
                  : 'No Fish Caught Yet'}
              </button>
            </div>

            {/* Ore Exchange Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {MATERIAL_ORDER.map((mat) => {
                const meta = MATERIALS[mat];
                const total = getCombinedCount(mat);
                const price = MATERIAL_SELL_PRICES[mat];
                return (
                  <div
                    key={mat}
                    className="p-3 rounded-lg border border-slate-800 bg-slate-900/50 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-semibold text-white truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span className="truncate">{meta.shortName}</span>
                        <span className="font-mono-data text-slate-400">({total})</span>
                      </div>
                      <div className="font-mono-data text-[11px] text-amber-300 mt-0.5">
                        {price} CR / unit
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => onSellMaterial(mat, 1)}
                        disabled={total < 1}
                        className={`px-2.5 py-1.5 rounded font-semibold transition-colors ${
                          total >= 1
                            ? 'bg-slate-800 hover:bg-slate-700 text-amber-200'
                            : 'bg-slate-900 text-slate-600 cursor-not-allowed'
                        }`}
                      >
                        Sell 1
                      </button>
                      <button
                        onClick={() => onSellMaterial(mat, 5)}
                        disabled={total < 5}
                        className={`px-2 py-1.5 rounded font-semibold transition-colors ${
                          total >= 5
                            ? 'bg-slate-800 hover:bg-slate-700 text-amber-300'
                            : 'bg-slate-900 text-slate-600 cursor-not-allowed'
                        }`}
                      >
                        x5
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="shrink-0 px-6 py-3.5 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Wrench className="w-3.5 h-3.5 text-cyan-400" />
            <span>Shortcut: Press [O] anytime to toggle the Galactic Shop</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition-colors"
          >
            Close [Esc]
          </button>
        </div>
      </div>
    </div>
  );
};
