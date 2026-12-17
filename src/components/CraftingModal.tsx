import React from 'react';
import { Hammer, X, Check, Lock } from 'lucide-react';
import { CRAFT_RECIPES, MATERIALS, MATERIAL_ORDER, getRecipeCost } from '../game/constants';
import { CraftableId, GameHudState, MaterialId } from '../game/types';

interface CraftingModalProps {
  hud: GameHudState;
  onCraft: (id: CraftableId) => void;
  onClose: () => void;
}

export const CraftingModal: React.FC<CraftingModalProps> = ({ hud, onCraft, onClose }) => {
  const isInsideShip = hud.mode === 'interior';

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
        <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <Hammer className="w-5 h-5 text-sky-400" />
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-white">
                Spaceship Crafting Table
              </h2>
              <p className="text-xs text-slate-400">
                {isInsideShip
                  ? 'Connected to Suit Backpack & Ship Cargo Storage'
                  : 'Walk to the Crafting Table inside your spaceship to fabricate gear'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close Crafting Table"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Available Resource Strip */}
        <div className="shrink-0 px-6 py-3 border-b border-slate-800/80 bg-slate-900/60 flex flex-wrap items-center gap-5 text-xs">
          <span className="text-slate-400 font-medium">Available Materials:</span>
          {MATERIAL_ORDER.map((mat) => {
            const meta = MATERIALS[mat];
            const total = getCombinedCount(mat);
            return (
              <div key={mat} className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm inline-block"
                  style={{ backgroundColor: meta.color }}
                />
                <span className="text-slate-300">{meta.shortName}</span>
                <span className="font-mono-data font-semibold text-white">{total}</span>
              </div>
            );
          })}
        </div>

        {/* Recipes Grid */}
        <div className="min-h-0 flex-1 p-6 overflow-y-auto overscroll-contain grid grid-cols-1 md:grid-cols-2 gap-4">
          {CRAFT_RECIPES.map((recipe) => {
            const currentTier = hud.equipment[recipe.id];
            const maxed = currentTier >= recipe.maxTier;
            const nextTier = currentTier + 1;
            const costs = maxed ? {} : getRecipeCost(recipe, nextTier);

            let canAfford = !maxed && isInsideShip;
            for (const mat of Object.keys(costs) as MaterialId[]) {
              if (getCombinedCount(mat) < (costs[mat] ?? 0)) {
                canAfford = false;
              }
            }

            return (
              <div
                key={recipe.id}
                className="flex flex-col justify-between p-4 rounded-lg border border-slate-800 bg-slate-900/50"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs text-slate-400 mb-0.5">
                        {recipe.category} · Tier {currentTier} / {recipe.maxTier}
                      </div>
                      <h3 className="font-display text-base font-semibold text-white">
                        {recipe.name}
                      </h3>
                    </div>
                    {maxed ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                        <Check className="w-3.5 h-3.5" />
                        Maxed
                      </span>
                    ) : (
                      <span className="font-mono-data text-xs text-sky-400">
                        Next: Tier {nextTier}
                      </span>
                    )}
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    {recipe.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between gap-3">
                  {maxed ? (
                    <div className="text-xs text-emerald-400 font-medium">
                      All upgrade tiers installed
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      {(Object.keys(costs) as MaterialId[]).map((mat) => {
                        const need = costs[mat] ?? 0;
                        const have = getCombinedCount(mat);
                        const enough = have >= need;
                        return (
                          <div key={mat} className="flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-sm"
                              style={{ backgroundColor: MATERIALS[mat].color }}
                            />
                            <span className="text-slate-300">{MATERIALS[mat].shortName}</span>
                            <span
                              className={`font-mono-data font-semibold ${
                                enough ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {have}/{need}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {!maxed && (
                    <button
                      onClick={() => onCraft(recipe.id)}
                      disabled={!canAfford}
                      className={`px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        canAfford
                          ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {!isInsideShip ? (
                        <span className="inline-flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          Inside Ship Only
                        </span>
                      ) : currentTier === 0 ? (
                        'Craft Item'
                      ) : (
                        `Upgrade Tier ${nextTier}`
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
