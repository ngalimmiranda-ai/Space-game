import React from 'react';
import { Compass, X, RefreshCw } from 'lucide-react';
import { BIOME_CONFIG, MATERIALS } from '../game/constants';
import { GameHudState } from '../game/types';

interface StarMapModalProps {
  hud: GameHudState;
  onNewUniverse: () => void;
  onClose: () => void;
}

export const StarMapModal: React.FC<StarMapModalProps> = ({ hud, onNewUniverse, onClose }) => {
  const discoveredCount = hud.allPlanets.filter((p) => p.discovered).length;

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
            <Compass className="w-5 h-5 text-sky-400" />
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-white">
                Infinite Universe Codex & Sector Chart
              </h2>
              <p className="text-xs text-slate-400 font-mono-data">
                Seed #{hud.universeSeed} · Current Sector ({hud.currentSector.join(', ')}) · Charted {discoveredCount} Planets · Infinite Streaming Active
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onNewUniverse}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              New Universe Seed
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              aria-label="Close Star Map"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 p-6 overflow-y-auto overscroll-contain space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-white mb-1">
              Charted & Nearby Planetary Systems
            </h3>
            <p className="text-xs text-slate-400 mb-3">
              Fly in any direction to stream infinite new sectors, giant planets, moons, and stations.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {hud.allPlanets.map((planet) => {
                const cfg = BIOME_CONFIG[planet.biome];
                const distFromOrigin = Math.round(
                  Math.hypot(planet.position[0], planet.position[1], planet.position[2])
                );
                return (
                  <div
                    key={planet.id}
                    className={`p-3.5 rounded-lg border ${
                      planet.discovered
                        ? 'border-slate-700 bg-slate-900/75'
                        : 'border-slate-800/80 bg-slate-900/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: planet.atmosphereColor }}
                        />
                        <span className="font-display font-semibold text-sm text-white truncate">
                          {planet.name}
                        </span>
                      </div>
                      <span className="font-mono-data text-xs text-slate-400 shrink-0">
                        {distFromOrigin}m
                      </span>
                    </div>

                    <div className="text-xs text-slate-400 mt-1">
                      {cfg.label} · {planet.discovered ? 'Charted' : `Sector (${planet.sectorKey})`}
                    </div>

                    <div className="mt-2.5 text-xs text-slate-300">
                      <span className="text-slate-400">Underground Rare: </span>
                      <span style={{ color: MATERIALS[planet.rareResource].color }}>
                        {MATERIALS[planet.rareResource].shortName}
                      </span>
                      {planet.moons.length > 0 && (
                        <span className="text-slate-400">
                          {' '}
                          · {planet.moons.length} Moon{planet.moons.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>

                    {cfg.hazardLabel && (
                      <div className="mt-1.5 text-xs text-amber-400">
                        Hazard: {cfg.hazardLabel}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {hud.stations.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-white mb-3">Nearby Space Stations</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {hud.stations.map((st) => {
                  const d = Math.round(Math.hypot(st.position[0], st.position[1], st.position[2]));
                  return (
                    <div key={st.id} className="p-3.5 rounded-lg border border-slate-800 bg-slate-900/50">
                      <div className="font-display text-sm font-semibold text-sky-300">{st.name}</div>
                      <div className="font-mono-data text-xs text-slate-400 mt-1">
                        Sector ({st.sectorKey}) · {d}m · {st.discovered ? 'Charted' : 'Signal Detected'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
