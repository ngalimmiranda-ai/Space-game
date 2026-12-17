import React from 'react';
import { Package, ArrowRight, ArrowLeft, X, ShieldCheck } from 'lucide-react';
import { CRAFT_RECIPES, MATERIALS, MATERIAL_ORDER } from '../game/constants';
import { GameHudState, MaterialId } from '../game/types';

interface InventoryModalProps {
  hud: GameHudState;
  onTransfer: (mat: MaterialId, dir: 'toShip' | 'toSuit', amount: number) => void;
  onClose: () => void;
}

export const InventoryModal: React.FC<InventoryModalProps> = ({ hud, onTransfer, onClose }) => {
  const canTransfer = hud.mode === 'interior' || hud.mode === 'pilot';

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
            <Package className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-white">
                Inventory & Ship Cargo Storage
              </h2>
              <p className="text-xs text-slate-400">
                {canTransfer
                  ? 'Transfer materials freely between your Space Suit Backpack and Ship Cargo Bay'
                  : 'Board your spaceship to move materials into Ship Cargo Storage'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close Inventory"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 p-6 overflow-y-auto overscroll-contain space-y-6">
          {/* Materials Table */}
          <div>
            <div className="grid grid-cols-12 gap-3 px-3 pb-2 text-xs font-medium text-slate-400 border-b border-slate-800">
              <div className="col-span-5">Material</div>
              <div className="col-span-2 text-right">Suit</div>
              <div className="col-span-3 text-center">Transfer</div>
              <div className="col-span-2 text-right">Ship Cargo</div>
            </div>

            <div className="divide-y divide-slate-800/70">
              {MATERIAL_ORDER.map((mat) => {
                const meta = MATERIALS[mat];
                const suitCount = hud.suitInventory[mat] ?? 0;
                const shipCount = hud.shipStorage[mat] ?? 0;
                return (
                  <div key={mat} className="grid grid-cols-12 gap-3 items-center py-3 px-3">
                    <div className="col-span-5">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-sm shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span className="text-sm font-semibold text-white">{meta.name}</span>
                        <span className="text-xs text-slate-400">· {meta.rarity}</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5 pl-5">{meta.sources}</div>
                    </div>

                    <div className="col-span-2 text-right font-mono-data text-sm font-semibold text-sky-300">
                      {suitCount}
                    </div>

                    <div className="col-span-3 flex items-center justify-center gap-1.5">
                      <button
                        onClick={() => onTransfer(mat, 'toSuit', 1)}
                        disabled={!canTransfer || shipCount === 0}
                        title="Move 1 to Suit"
                        className="px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed text-xs text-slate-200 transition-colors"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onTransfer(mat, 'toShip', 1)}
                        disabled={!canTransfer || suitCount === 0}
                        title="Move 1 to Ship"
                        className="px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed text-xs text-slate-200 transition-colors"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onTransfer(mat, 'toShip', suitCount)}
                        disabled={!canTransfer || suitCount === 0}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed text-xs text-slate-300 whitespace-nowrap transition-colors"
                      >
                        Store All
                      </button>
                    </div>

                    <div className="col-span-2 text-right font-mono-data text-sm font-semibold text-amber-300">
                      {shipCount}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Installed Equipment & Upgrades */}
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Crafted Equipment & Ship Upgrades</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {CRAFT_RECIPES.map((rec) => {
                const tier = hud.equipment[rec.id];
                return (
                  <div
                    key={rec.id}
                    className={`p-3 rounded-lg border ${
                      tier > 0
                        ? 'border-sky-500/40 bg-slate-900/70'
                        : 'border-slate-800 bg-slate-900/30 opacity-60'
                    }`}
                  >
                    <div className="text-xs text-slate-400">{rec.category}</div>
                    <div className="text-sm font-semibold text-white mt-0.5 truncate">{rec.name}</div>
                    <div className="font-mono-data text-xs mt-1 text-sky-400">
                      {tier > 0 ? `Tier ${tier} / ${rec.maxTier}` : 'Not Crafted'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
