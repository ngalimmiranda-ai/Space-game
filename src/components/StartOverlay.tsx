import React from 'react';
import { Rocket, Compass, Hammer, Anchor, X } from 'lucide-react';

interface StartOverlayProps {
  mode: 'start' | 'controls';
  universeSeed: number;
  onStart: () => void;
  onNewSeed: () => void;
  onClose?: () => void;
  onRestartTutorial?: () => void;
}

export const StartOverlay: React.FC<StartOverlayProps> = ({
  mode,
  universeSeed,
  onStart,
  onNewSeed,
  onClose,
  onRestartTutorial,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      style={{ backgroundColor: 'rgba(3, 6, 16, 0.76)' }}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-slate-700/70 text-slate-100 shadow-2xl overflow-hidden"
        style={{ backgroundColor: 'rgba(9, 14, 26, 0.95)' }}
      >
        <div className="shrink-0 flex items-start justify-between gap-4 px-6 sm:px-8 pt-6 sm:pt-7 pb-4 border-b border-slate-800/80">
          <div>
            <div className="text-xs font-medium text-sky-400 tracking-wide">
              Infinite 3D Open-World Space Survival · Seed #{universeSeed}
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white mt-1">
              {mode === 'start' ? 'Aetheris: Space Explorer' : 'Flight & Exploration Controls'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1.5 max-w-xl leading-relaxed">
              Fly endlessly across infinite sectors of giant procedurally named planets, walk inside your ship to craft gear and refill your suit, float with your EVA jetpack or drift and grapple when fuel runs out, and descend underground to mine rare ores.
            </p>
          </div>
          {mode === 'controls' && onClose && (
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
              aria-label="Close Controls"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 sm:px-8 py-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/50 space-y-2">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-white">
                <Rocket className="w-4 h-4 text-sky-400" />
                Spaceship Flight & Landing
              </div>
              <div className="text-slate-300 space-y-1">
                <div><span className="font-mono-data text-sky-300">W / S / A / D</span> · Thrust & Strafe</div>
                <div><span className="font-mono-data text-sky-300">Mouse / Arrows</span> · Steer Pitch & Yaw</div>
                <div><span className="font-mono-data text-sky-300">Q / E · Space / Ctrl</span> · Roll & Vertical Thrust</div>
                <div><span className="font-mono-data text-sky-300">Shift / X</span> · Boost / Full Brake</div>
                <div><span className="font-mono-data text-sky-300">Left-Click</span> · Fire Twin Ship Cannons (shoot Meteors!)</div>
                <div><span className="font-mono-data text-sky-300">L / F / V</span> · Land · Walk Cabin · 1st/3rd Cam</div>
                <div><span className="font-mono-data text-sky-300">K (Mic)</span> · Luna AI: Space Drift / Planet Autopilot &amp; Ore Counts (near ship or craft Relay)</div>
              </div>
            </div>

            <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/50 space-y-2">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-white">
                <Anchor className="w-4 h-4 text-amber-400" />
                Space Jetpack, Drift & Grappling
              </div>
              <div className="text-slate-300 space-y-1">
                <div><span className="font-mono-data text-amber-300">W A S D + Space / Ctrl</span> · EVA Jetpack (uses Fuel)</div>
                <div><span className="font-mono-data text-amber-300">Fuel Empty</span> · Drift in zero-G; Grappling Hook moves you!</div>
                <div><span className="font-mono-data text-amber-300">1 – 6 / Wheel</span> · Switch Tools (incl. Fishing Rod)</div>
                <div><span className="font-mono-data text-amber-300">Left / Right Click</span> · Fire Grapple/Laser or Cast Fishing Rod</div>
                <div><span className="font-mono-data text-amber-300">Z / T / E</span> · Dampeners · Safe Return · Board</div>
              </div>
            </div>

            <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/50 space-y-1.5">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-white">
                <Hammer className="w-4 h-4 text-emerald-400" />
                Ship Size, Crafting &amp; Meteors
              </div>
              <div className="text-slate-300 leading-relaxed">
                Press <span className="font-mono-data text-emerald-300">F</span> to walk inside your ship, expand your entire ship size at the Crafting Table, repair meteor hull impacts (<span className="font-mono-data text-emerald-300">[4]</span>), and open Shop (<span className="font-mono-data text-emerald-300">[O]</span>) to buy a Fishing Rod.
              </div>
            </div>

            <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/50 space-y-1.5">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-white">
                <Compass className="w-4 h-4 text-purple-400" />
                Wildlife, Island Lagoons &amp; Fishing
              </div>
              <div className="text-slate-300 leading-relaxed">
                Ocean, Forest &amp; Alien island worlds feature water lagoons with swimming fish! Buy a Fishing Rod (<span className="font-mono-data text-purple-300">O</span>), equip (<span className="font-mono-data text-purple-300">6</span>), Left-Click water to cast, harvest Starberries (<span className="font-mono-data text-purple-300">E</span>), and tame Wolves (<span className="font-mono-data text-purple-300">E</span>).
              </div>
            </div>
          </div>
        </div>

        <div className="shrink-0 px-6 sm:px-8 py-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          {mode === 'start' ? (
            <>
              <button
                onClick={onNewSeed}
                className="px-4 py-2.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-300 transition-colors"
              >
                Generate New Universe Seed
              </button>
              <button
                onClick={onStart}
                className="px-6 py-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display text-sm font-bold tracking-wide transition-colors"
              >
                Launch Expedition
              </button>
            </>
          ) : (
            <>
              {onRestartTutorial && (
                <button
                  onClick={onRestartTutorial}
                  className="px-4 py-2.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-medium text-sky-300 transition-colors"
                >
                  Replay Tutorial
                </button>
              )}
              <button
                onClick={onClose}
                className="ml-auto px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display text-sm font-bold transition-colors"
              >
                Resume Game
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
