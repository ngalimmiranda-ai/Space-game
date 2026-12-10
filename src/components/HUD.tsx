import React, { useState } from 'react';
import {
  Anchor,
  Compass,
  Eye,
  Hammer,
  HelpCircle,
  Package,
  Radio,
  Rocket,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  BatteryCharging,
} from 'lucide-react';
import { BIOME_CONFIG } from '../game/constants';
import { GameHudState, ToolId } from '../game/types';

interface HUDProps {
  hud: GameHudState;
  muted: boolean;
  onToggleMute: () => void;
  onOpenModal: (modal: GameHudState['activeModal']) => void;
  onSelectTool: (tool: ToolId) => void;
  onToggleCamera: () => void;
  onEnterInterior: () => void;
  onExitShip: () => void;
  onBoardShip: () => void;
  onReturnTether: () => void;
  onRefillSuit: () => void;
  onLandPlanet: () => void;
  onLaunchPlanet: () => void;
  onScanPulse: () => void;
}

export const HUD: React.FC<HUDProps> = ({
  hud,
  muted,
  onToggleMute,
  onOpenModal,
  onSelectTool,
  onToggleCamera,
  onEnterInterior,
  onExitShip,
  onBoardShip,
  onReturnTether,
  onRefillSuit,
  onLandPlanet,
  onLaunchPlanet,
  onScanPulse,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const o2Pct = Math.round((hud.oxygen / hud.maxOxygen) * 100);
  const fuelPct = Math.round((hud.jetpackFuel / hud.maxJetpackFuel) * 100);
  const suitPct = Math.round((hud.suitHealth / hud.maxSuitHealth) * 100);
  const hullPct = Math.round((hud.shipHull / hud.maxShipHull) * 100);
  const boostPct = Math.round(hud.shipBoost);
  const needsRefill =
    hud.oxygen < hud.maxOxygen || hud.jetpackFuel < hud.maxJetpackFuel || hud.suitHealth < hud.maxSuitHealth;

  const modeLabel =
    hud.mode === 'pilot'
      ? `Pilot · Sector (${hud.currentSector.join(',')})`
      : hud.mode === 'interior'
      ? 'Ship Interior'
      : hud.mode === 'eva'
      ? hud.isDrifting
        ? 'Zero-G · Drifting'
        : 'Zero-G Spacewalk'
      : hud.isUnderground
      ? `Underground · ${hud.landedPlanet?.name ?? 'Cave'}`
      : hud.landedPlanet
      ? `Surface · ${hud.landedPlanet.name}`
      : 'Planet Surface';

  const tools: Array<{ id: ToolId; key: string; label: string; unlocked: boolean; icon: React.ReactNode }> = [
    {
      id: 'hand_beam',
      key: '1',
      label: 'Extractor',
      unlocked: true,
      icon: <Zap className="w-3.5 h-3.5" />,
    },
    {
      id: 'mining_laser',
      key: '2',
      label: 'Mining Laser',
      unlocked: hud.equipment.mining_laser > 0,
      icon: <Zap className="w-3.5 h-3.5 text-rose-400" />,
    },
    {
      id: 'grappling_hook',
      key: '3',
      label: 'Grapple Hook',
      unlocked: hud.equipment.grappling_hook > 0,
      icon: <Anchor className="w-3.5 h-3.5 text-amber-400" />,
    },
    {
      id: 'repair_tool',
      key: '4',
      label: 'Repair Tool',
      unlocked: hud.equipment.repair_tool > 0,
      icon: <Wrench className="w-3.5 h-3.5 text-emerald-400" />,
    },
    {
      id: 'scanner',
      key: '5',
      label: 'Scanner',
      unlocked: hud.equipment.scanner > 0,
      icon: <Radio className="w-3.5 h-3.5 text-purple-400" />,
    },
  ];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
      {/* Projected 3D Waypoint Beacons */}
      {hud.projectedMarkers.map((m) => (
        <div
          key={m.id}
          className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center text-center"
          style={{
            left: `${m.x * 100}%`,
            top: `${m.y * 100}%`,
          }}
        >
          <div
            className="w-2.5 h-2.5 rotate-45 border border-white/90"
            style={{ backgroundColor: m.color }}
          />
          <div
            className="mt-1 px-1.5 py-0.5 rounded text-[11px] font-medium leading-tight whitespace-nowrap text-white border border-white/10"
            style={{ backgroundColor: 'rgba(6, 10, 20, 0.78)' }}
          >
            <span>{m.label}</span>
            <span className="font-mono-data text-slate-300 ml-1.5">{Math.round(m.distance)}m</span>
          </div>
        </div>
      ))}

      {/* Top-Left Vitals Panel */}
      <div
        className="pointer-events-auto absolute top-4 left-4 w-68 rounded-lg border border-slate-700/60 p-3.5 text-xs"
        style={{ backgroundColor: 'rgba(8, 12, 24, 0.86)' }}
      >
        <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800">
          <span className="font-display font-semibold text-sm text-white truncate">{modeLabel}</span>
          <span className="font-mono-data text-sky-400 whitespace-nowrap shrink-0">
            {hud.mode === 'pilot' ? `${hud.shipSpeed} m/s` : `${hud.evaSpeed} m/s`}
          </span>
        </div>

        <div className="space-y-2">
          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-slate-300">Oxygen</span>
              <span className="font-mono-data text-sky-300">
                {Math.round(hud.oxygen)}/{hud.maxOxygen} ({o2Pct}%)
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all ${o2Pct < 25 ? 'bg-rose-500' : 'bg-sky-400'}`}
                style={{ width: `${o2Pct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-slate-300">Jetpack Fuel</span>
              <span className={`font-mono-data ${fuelPct === 0 ? 'text-rose-400 font-semibold' : 'text-cyan-300'}`}>
                {fuelPct === 0 ? 'EMPTY · DRIFTING' : `${Math.round(hud.jetpackFuel)}/${hud.maxJetpackFuel}`}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all ${fuelPct < 20 ? 'bg-rose-500' : 'bg-cyan-400'}`}
                style={{ width: `${fuelPct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-slate-300">Suit Integrity</span>
              <span className="font-mono-data text-emerald-300">{suitPct}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-emerald-400 transition-all" style={{ width: `${suitPct}%` }} />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-slate-300">Ship Hull</span>
              <span className="font-mono-data text-amber-300">{hullPct}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all ${hullPct < 35 ? 'bg-rose-500' : 'bg-amber-400'}`}
                style={{ width: `${hullPct}%` }}
              />
            </div>
          </div>

          {hud.mode === 'pilot' && (
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-300">Ship Boost</span>
                <span className="font-mono-data text-indigo-300">{boostPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-indigo-400 transition-all" style={{ width: `${boostPct}%` }} />
              </div>
            </div>
          )}
        </div>

        {/* Manual Refill Suit button inside ship cabin */}
        {hud.mode === 'interior' && (
          <button
            onClick={onRefillSuit}
            className={`mt-3 w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
              needsRefill
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
          >
            <BatteryCharging className="w-4 h-4" />
            Refill Suit (O2 & Fuel)
          </button>
        )}

        {hud.isDrifting && (
          <div className="mt-2.5 pt-2 border-t border-slate-800 text-[11px] text-rose-300 font-medium">
            Jetpack out of fuel — drifting! Use Grappling Hook [3] to move or [T] Tether.
          </div>
        )}

        {hud.hazardWarning && (
          <div className="mt-2.5 pt-2 border-t border-slate-800 text-[11px] text-amber-300 font-medium">
            {hud.hazardWarning}
          </div>
        )}
      </div>

      {/* Top-Right Utility & Sector Bar */}
      <div className="pointer-events-auto absolute top-4 right-4 flex flex-col items-end gap-2.5">
        <div
          className="flex items-center gap-1.5 rounded-lg border border-slate-700/60 p-1.5"
          style={{ backgroundColor: 'rgba(8, 12, 24, 0.86)' }}
        >
          <button
            onClick={() => onOpenModal('starmap')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md hover:bg-slate-800 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors"
          >
            <Compass className="w-3.5 h-3.5 text-sky-400" />
            Codex [M]
          </button>
          <button
            onClick={() => onOpenModal('inventory')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md hover:bg-slate-800 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors"
          >
            <Package className="w-3.5 h-3.5 text-amber-400" />
            Inventory [I]
          </button>
          <button
            onClick={() => onOpenModal('crafting')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md hover:bg-slate-800 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors"
          >
            <Hammer className="w-3.5 h-3.5 text-emerald-400" />
            Crafting
          </button>
          <button
            onClick={() => onOpenModal('controls')}
            className="p-1.5 rounded-md hover:bg-slate-800 text-slate-300 hover:text-white transition-colors"
            title="Controls Guide"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleMute}
            className="p-1.5 rounded-md hover:bg-slate-800 text-slate-300 hover:text-white transition-colors"
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        {/* Nearby Planet Landing Card */}
        {hud.nearPlanet && !hud.landedPlanet && hud.mode === 'pilot' && (
          <div
            className="rounded-lg border border-sky-500/50 p-3 w-64 text-xs"
            style={{ backgroundColor: 'rgba(8, 12, 24, 0.92)' }}
          >
            <div className="text-sky-400 font-medium">Orbital Approach</div>
            <div className="font-display text-base font-bold text-white mt-0.5">
              {hud.nearPlanet.name}
            </div>
            <div className="text-slate-300 mt-0.5">
              {BIOME_CONFIG[hud.nearPlanet.biome].label}
            </div>
            <button
              onClick={onLandPlanet}
              className="mt-2.5 w-full py-2 px-3 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition-colors"
            >
              Land on Planet [L]
            </button>
          </div>
        )}

        {/* Distance to Ship Indicator when in EVA / Planet */}
        {(hud.mode === 'eva' || hud.mode === 'planet') && (
          <div
            className="rounded-lg border border-amber-500/40 px-3 py-2 text-xs flex items-center gap-3"
            style={{ backgroundColor: 'rgba(8, 12, 24, 0.86)' }}
          >
            <div>
              <div className="text-slate-400 text-[11px]">Spaceship Distance</div>
              <div className="font-mono-data font-semibold text-amber-300">{hud.distanceToShip}m</div>
            </div>
            {hud.mode === 'eva' && (
              <button
                onClick={onReturnTether}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                Return [T]
              </button>
            )}
          </div>
        )}
      </div>

      {/* Top-Center Toast Banner */}
      {hud.toast && (
        <div
          className="absolute top-5 left-1/2 -translate-x-1/2 px-4 py-2.5 rounded-lg border border-slate-700/70 text-center max-w-md shadow-xl"
          style={{ backgroundColor: 'rgba(10, 15, 28, 0.92)' }}
        >
          <div
            className={`font-display text-sm font-semibold ${
              hud.toast.tone === 'rare'
                ? 'text-purple-300'
                : hud.toast.tone === 'warning'
                ? 'text-amber-300'
                : hud.toast.tone === 'success'
                ? 'text-emerald-300'
                : 'text-sky-300'
            }`}
          >
            {hud.toast.title}
          </div>
          {hud.toast.detail && <div className="text-xs text-slate-300 mt-0.5">{hud.toast.detail}</div>}
        </div>
      )}

      {/* Center Reticle & Context Prompt */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="relative flex flex-col items-center">
          <div className="w-3 h-3 rounded-full border border-white/75 flex items-center justify-center">
            <div className="w-1 h-1 rounded-full bg-sky-400" />
          </div>

          {hud.crosshairTarget && (
            <div
              className="mt-3 px-2.5 py-1 rounded text-xs font-medium text-slate-100 border border-white/10"
              style={{ backgroundColor: 'rgba(6, 10, 20, 0.8)' }}
            >
              {hud.crosshairTarget}
            </div>
          )}

          {hud.grappleActive && (
            <div
              className="mt-2 px-2.5 py-1 rounded text-xs font-mono-data text-amber-300 border border-amber-500/40"
              style={{ backgroundColor: 'rgba(6, 10, 20, 0.85)' }}
            >
              Grapple Latched · {hud.grappleDistance}m (Right-Click/Shift: Reel · Left-Click: Release)
            </div>
          )}

          {hud.contextPrompt && (
            <div
              className="mt-4 px-3.5 py-1.5 rounded-md border border-sky-400/60 text-xs font-medium text-white shadow-lg"
              style={{ backgroundColor: 'rgba(10, 16, 30, 0.9)' }}
            >
              <span className="font-mono-data font-bold text-sky-400 mr-1.5">[{hud.contextPrompt.key}]</span>
              {hud.contextPrompt.label}
            </div>
          )}
        </div>
      </div>

      {/* Pointer Lock Hint when unlocked */}
      {!hud.pointerLocked && hud.activeModal === 'none' && (
        <div
          className="absolute top-16 left-1/2 -translate-x-1/2 px-3 py-1 rounded text-xs text-slate-300 border border-slate-700/60"
          style={{ backgroundColor: 'rgba(8, 12, 24, 0.82)' }}
        >
          Click the 3D viewport to steer & look with mouse · Drag also works
        </div>
      )}

      {/* Collapsible Bottom Control & Tool Dock */}
      <div className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center max-w-[95vw]">
        <button
          onClick={() => setDockCollapsed((c) => !c)}
          className="mb-1.5 inline-flex items-center gap-1 px-3 py-1 rounded-md border border-slate-700/70 text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
          style={{ backgroundColor: 'rgba(8, 12, 24, 0.88)' }}
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {dockCollapsed ? 'Show Controls' : 'Hide Dock'}
        </button>

        {!dockCollapsed && (
          <div
            className="flex flex-wrap items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-700/70 shadow-2xl"
            style={{ backgroundColor: 'rgba(8, 12, 24, 0.9)' }}
          >
            {/* Mode-Specific Primary Actions */}
            {hud.mode === 'pilot' && (
              <>
                <button
                  onClick={onEnterInterior}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white whitespace-nowrap transition-colors"
                >
                  Walk Inside Ship [F]
                </button>
                <button
                  onClick={onExitShip}
                  className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 whitespace-nowrap transition-colors"
                >
                  {hud.landedPlanet ? 'Exit to Planet' : 'Exit to Space (EVA)'}
                </button>
                {hud.landedPlanet && (
                  <button
                    onClick={onLaunchPlanet}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-xs font-semibold text-slate-950 whitespace-nowrap transition-colors"
                  >
                    <Rocket className="w-3.5 h-3.5" />
                    Launch to Orbit [L]
                  </button>
                )}
              </>
            )}

            {hud.mode === 'interior' && (
              <>
                <button
                  onClick={onEnterInterior}
                  className="px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-xs font-semibold text-slate-950 whitespace-nowrap transition-colors"
                >
                  Pilot Ship [F]
                </button>
                <button
                  onClick={onRefillSuit}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-slate-950 whitespace-nowrap transition-colors"
                >
                  <BatteryCharging className="w-3.5 h-3.5" />
                  Refill Suit
                </button>
                <button
                  onClick={() => onOpenModal('crafting')}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white whitespace-nowrap transition-colors"
                >
                  Crafting Table [C]
                </button>
                <button
                  onClick={() => onOpenModal('inventory')}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white whitespace-nowrap transition-colors"
                >
                  Cargo Storage [I]
                </button>
                <button
                  onClick={onExitShip}
                  className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 whitespace-nowrap transition-colors"
                >
                  {hud.landedPlanet ? 'Step Outside' : 'Exit Airlock (EVA)'}
                </button>
                {hud.landedPlanet && (
                  <button
                    onClick={onLaunchPlanet}
                    className="px-3 py-1.5 rounded-md bg-cyan-500 hover:bg-cyan-400 text-xs font-semibold text-slate-950 whitespace-nowrap transition-colors"
                  >
                    Launch Orbit [L]
                  </button>
                )}
              </>
            )}

            {(hud.mode === 'eva' || hud.mode === 'planet') && (
              <>
                <div className="flex items-center gap-1 pr-2 border-r border-slate-700">
                  {tools.map((t) => {
                    const active = hud.activeTool === t.id;
                    return (
                      <button
                        key={t.id}
                        disabled={!t.unlocked}
                        onClick={() => onSelectTool(t.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-sky-500 text-slate-950 font-semibold'
                            : t.unlocked
                            ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                            : 'bg-slate-900/60 text-slate-600 cursor-not-allowed'
                        }`}
                        title={t.unlocked ? `${t.label} [${t.key}]` : `Craft ${t.label} inside ship`}
                      >
                        <span className="font-mono-data text-[10px] opacity-80">{t.key}</span>
                        {t.icon}
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  onClick={onBoardShip}
                  className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 whitespace-nowrap transition-colors"
                >
                  Board Ship [E]
                </button>
              </>
            )}

            <button
              onClick={onToggleCamera}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors"
              title="Switch First / Third Person [V]"
            >
              <Eye className="w-3.5 h-3.5 text-sky-400" />
              {hud.cameraMode === 'first' ? '1st Person [V]' : '3rd Person [V]'}
            </button>

            <button
              onClick={onScanPulse}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors"
            >
              <Radio className="w-3.5 h-3.5 text-purple-400" />
              {hud.scannerPulseCooldown > 0
                ? `${Math.ceil(hud.scannerPulseCooldown)}s`
                : 'Scan [G]'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
