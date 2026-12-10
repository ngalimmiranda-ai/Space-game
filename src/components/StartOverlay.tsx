import React from 'react';
import { Rocket, Compass, Hammer, Anchor, X } from 'lucide-react';

interface StartOverlayProps {
  mode: 'start' | 'controls';
  universeSeed: number;
  onStart: () => void;
  onNewSeed: () => void;
  onClose?: () => void;
}

export const StartOverlay: React.FC<StartOverlayProps> = ({
  mode,
  universeSeed,
  onStart,
  onNewSeed,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6"
      style={{ backgroundColor: 'rgba(3, 6, 16, 0.76)' }}
    >
      <div
        className="w-full max-w-3xl rounded-xl border border-slate-700/70 p-8 text-slate-100 shadow-2xl"
        style={{ backgroundColor: 'rgba(9, 14, 26, 0.95)' }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-sky-400 tracking-wide">
              Infinite 3D Open-World Space Survival · Seed #{universeSeed}
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white mt-1">
              {mode === 'start' ? 'Aetheris: Space Explorer' : 'Flight & Exploration Controls'}
            </h1>
            <p className="text-sm text-slate-300 mt-2 max-w-xl leading-relaxed">
              Fly endlessly across infinite sectors of giant procedurally named planets, walk inside your ship to craft gear and refill your suit, float with your EVA jetpack or drift and grapple when fuel runs out, and descend underground to mine rare ores.
            </p>
          </div>
          {mode === 'controls' && onClose && (
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              aria-label="Close Controls"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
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
              <div><span className="font-mono-data text-sky-300">L / F / V</span> · Land · Walk Cabin · 1st/3rd Cam</div>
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
              <div><span className="font-mono-data text-amber-300">1 – 5 / Wheel</span> · Switch Tools</div>
              <div><span className="font-mono-data text-amber-300">Left / Right Click</span> · Fire Grapple or Laser / Reel Tether</div>
              <div><span className="font-mono-data text-amber-300">Z / T / E</span> · Dampeners · Safe Return · Board</div>
            </div>
          </div>

          <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/50 space-y-1.5">
            <div className="flex items-center gap-2 font-display text-sm font-semibold text-white">
              <Hammer className="w-4 h-4 text-emerald-400" />
              Ship Cabin, Crafting & Suit Refill
            </div>
            <div className="text-slate-300 leading-relaxed">
              Press <span className="font-mono-data text-emerald-300">F</span> to walk inside your ship. Click <span className="font-mono-data text-emerald-300">Refill Suit</span> (or press <span className="font-mono-data text-emerald-300">E</span> at the O2 station) to replenish Oxygen & Jetpack Fuel.
            </div>
          </div>

          <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/50 space-y-1.5">
            <div className="flex items-center gap-2 font-display text-sm font-semibold text-white">
              <Compass className="w-4 h-4 text-purple-400" />
              Underground Planet Mining & Infinite Space
            </div>
            <div className="text-slate-300 leading-relaxed">
              Land on any planet (<span className="font-mono-data text-purple-300">L</span>) and follow the beacon into the <span className="font-mono-data text-purple-300">Underground Mine</span> cavern to harvest crystal & mineral veins.
            </div>
          </div>
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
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
            <button
              onClick={onClose}
              className="ml-auto px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display text-sm font-bold transition-colors"
            >
              Resume Game
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
