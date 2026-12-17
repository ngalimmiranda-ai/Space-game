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
  Mic,
  MicOff,
  Music,
  Navigation,
  Utensils,
  Sparkles,
  SkipForward,
  ArrowRight,
  Fish,
  Store,
  Coins,
} from 'lucide-react';
import { BIOME_CONFIG, TUTORIAL_STEPS } from '../game/constants';
import { GameHudState, LunaStatus, ToolId } from '../game/types';

interface HUDProps {
  hud: GameHudState;
  luna: LunaStatus;
  muted: boolean;
  musicMuted: boolean;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onToggleLuna: () => void;
  onStartSpaceDrift: () => void;
  onStartPlanetAutopilot: () => void;
  onDisengageAutopilot: () => void;
  onOpenModal: (modal: GameHudState['activeModal']) => void;
  onSelectTool: (tool: ToolId) => void;
  onToggleCamera: () => void;
  onEnterInterior: () => void;
  onExitShip: () => void;
  onBoardShip: () => void;
  onReturnTether: () => void;
  onRefillSuit: () => void;
  onEatFood: () => void;
  onLandPlanet: () => void;
  onLaunchPlanet: () => void;
  onScanPulse: () => void;
  onNextTutorial: () => void;
  onSkipTutorial: () => void;
}

export const HUD: React.FC<HUDProps> = ({
  hud,
  luna,
  muted,
  musicMuted,
  onToggleMute,
  onToggleMusic,
  onToggleLuna,
  onStartSpaceDrift,
  onStartPlanetAutopilot,
  onDisengageAutopilot,
  onOpenModal,
  onSelectTool,
  onToggleCamera,
  onEnterInterior,
  onExitShip,
  onBoardShip,
  onReturnTether,
  onRefillSuit,
  onEatFood,
  onLandPlanet,
  onLaunchPlanet,
  onScanPulse,
  onNextTutorial,
  onSkipTutorial,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const currentTutorial =
    !hud.tutorialDismissed && hud.tutorialStep < TUTORIAL_STEPS.length
      ? TUTORIAL_STEPS[hud.tutorialStep]
      : null;
  const lunaActive =
    luna.state === 'connecting' || luna.state === 'listening' || luna.state === 'speaking';
  const hasRelay = hud.equipment.luna_relay >= 1;

  const o2Pct = Math.round((hud.oxygen / hud.maxOxygen) * 100);
  const fuelPct = Math.round((hud.jetpackFuel / hud.maxJetpackFuel) * 100);
  const hungerPct = Math.round((hud.hunger / hud.maxHunger) * 100);
  const suitPct = Math.round((hud.suitHealth / hud.maxSuitHealth) * 100);
  const hullPct = Math.round((hud.shipHull / hud.maxShipHull) * 100);
  const boostPct = Math.round(hud.shipBoost);
  const shipClassLabels = ['Explorer Mk.I', 'Cruiser Mk.II', 'Frigate Mk.III', 'Capital Mk.IV'];
  const shipClassName = shipClassLabels[Math.min(3, hud.equipment.ship_size)] ?? 'Explorer Mk.I';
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
    {
      id: 'fishing_rod',
      key: '6',
      label: 'Fishing Rod',
      unlocked: hud.equipment.fishing_rod > 0,
      icon: <Fish className="w-3.5 h-3.5 text-cyan-400" />,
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
              <span className="text-slate-300">
                Oxygen {hud.mode === 'planet' ? '· Planet Safe' : ''}
              </span>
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
            <div className="flex justify-between items-center text-[11px] mb-1">
              <span className="text-slate-300">Hunger · Food: {hud.food}</span>
              <span className={`font-mono-data ${hungerPct < 25 ? 'text-rose-400 font-semibold' : 'text-orange-300'}`}>
                {hungerPct}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all ${hungerPct < 25 ? 'bg-rose-500' : 'bg-orange-400'}`}
                style={{ width: `${hungerPct}%` }}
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
              <span className="text-slate-300">Hull · {shipClassName}</span>
              <span className="font-mono-data text-amber-300">
                {Math.round(hud.shipHull)}/{hud.maxShipHull} ({hullPct}%)
              </span>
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

        <div className="mt-3 flex items-center gap-2">
          <button
            onClick={onEatFood}
            disabled={hud.food <= 0}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-semibold transition-colors ${
              hud.food > 0
                ? hungerPct < 60
                  ? 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                  : 'bg-slate-800 hover:bg-slate-700 text-orange-200'
                : 'bg-slate-900 text-slate-600 cursor-not-allowed'
            }`}
          >
            <Utensils className="w-3.5 h-3.5" />
            Eat Food [H] ({hud.food})
          </button>
          {hud.tamedWolvesCount > 0 && (
            <div className="px-2 py-1.5 rounded-md bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 font-mono-data text-[11px] whitespace-nowrap">
              {hud.tamedWolvesCount} Wolf{hud.tamedWolvesCount > 1 ? 's' : ''}
              {hud.equipment.ship_size >= 1 ? ' · Aboard' : ''}
            </div>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-slate-900/80 border border-slate-800 text-[11px]">
          <div className="flex items-center gap-1.5 text-amber-300 font-mono-data font-semibold">
            <Coins className="w-3.5 h-3.5 text-amber-400" />
            <span>{hud.credits} CR</span>
          </div>
          <div className="flex items-center gap-1.5 text-cyan-300 font-mono-data font-semibold">
            <Fish className="w-3.5 h-3.5 text-cyan-400" />
            <span>{hud.fishCount} Fish</span>
          </div>
        </div>

        {/* Manual Refill Suit button inside ship cabin */}
        {hud.mode === 'interior' && (
          <button
            onClick={onRefillSuit}
            className={`mt-2 w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
              needsRefill
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
          >
            <BatteryCharging className="w-4 h-4" />
            Refill Suit (O2 & Fuel)
          </button>
        )}

        {hud.mode === 'interior' && hud.tamedWolvesCount > 0 && hud.equipment.ship_size === 0 && (
          <div className="mt-2 pt-2 border-t border-slate-800 text-[11px] text-cyan-300 font-medium">
            Craft Ship Hull Expansion [C] to make the cabin big enough to house your pet wolves inside!
          </div>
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
            onClick={onToggleLuna}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              !hud.lunaInRange
                ? 'bg-slate-900 border border-amber-500/40 text-amber-300 hover:bg-slate-800'
                : luna.state === 'speaking'
                ? 'bg-sky-500 text-slate-950'
                : luna.state === 'listening'
                ? 'bg-emerald-500 text-slate-950'
                : luna.state === 'connecting'
                ? 'bg-amber-500 text-slate-950'
                : luna.state === 'error'
                ? 'bg-rose-600/90 hover:bg-rose-500 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-sky-300'
            }`}
            title={
              !hud.lunaInRange
                ? `Out of ship range (>${hud.lunaRangeLimit}m). Return near ship or craft Luna Comms Relay.`
                : hasRelay
                ? 'Luna Comms Relay Active — Talk anywhere [K]'
                : `Toggle Luna AI Voice Co-Pilot [K] (Within ${hud.lunaRangeLimit}m of ship)`
            }
          >
            {lunaActive && hud.lunaInRange ? (
              <Mic className="w-3.5 h-3.5" />
            ) : (
              <MicOff className="w-3.5 h-3.5" />
            )}
            {!hud.lunaInRange
              ? `Luna >${hud.lunaRangeLimit}m`
              : luna.state === 'speaking'
              ? 'Luna Speaking [K]'
              : luna.state === 'listening'
              ? 'Luna Listening [K]'
              : luna.state === 'connecting'
              ? 'Connecting Luna...'
              : hasRelay
              ? 'Luna Relay [K]'
              : 'Talk to Luna [K]'}
          </button>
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
            onClick={() => onOpenModal('shop')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md hover:bg-slate-800 text-xs font-medium text-cyan-200 whitespace-nowrap transition-colors"
          >
            <Store className="w-3.5 h-3.5 text-cyan-400" />
            Shop [O]
          </button>
          <button
            onClick={() => onOpenModal('controls')}
            className="p-1.5 rounded-md hover:bg-slate-800 text-slate-300 hover:text-white transition-colors"
            title="Controls Guide"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleMusic}
            className="p-1.5 rounded-md hover:bg-slate-800 text-slate-300 hover:text-white transition-colors"
            title={musicMuted ? 'Unmute Space Music' : 'Mute Space Music'}
          >
            <Music className={`w-4 h-4 ${musicMuted || muted ? 'text-slate-500' : 'text-sky-400'}`} />
          </button>
          <button
            onClick={onToggleMute}
            className="p-1.5 rounded-md hover:bg-slate-800 text-slate-300 hover:text-white transition-colors"
            title={muted ? 'Unmute All Audio' : 'Mute All Audio'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        {/* Luna AI Voice Comms Card */}
        {(lunaActive || luna.error || luna.lastReply || luna.transcript) && (
          <div
            className="rounded-lg border border-sky-500/40 px-3 py-2.5 w-72 text-xs space-y-1.5"
            style={{ backgroundColor: 'rgba(8, 12, 24, 0.9)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-semibold text-sky-300">
                Luna Ship AI {hasRelay ? '· Relay' : ''}
              </span>
              <span className="font-mono-data text-[11px] text-slate-400">
                {luna.state === 'speaking'
                  ? 'Transmitting'
                  : luna.state === 'listening'
                  ? 'Mic Active'
                  : luna.state === 'connecting'
                  ? 'Linking...'
                  : luna.state === 'error'
                  ? 'Offline'
                  : 'Standby'}
              </span>
            </div>
            {luna.error ? (
              <div className="text-rose-300 text-[11px] leading-snug">{luna.error}</div>
            ) : (
              <>
                {luna.transcript && (
                  <div className="text-slate-300 text-[11px] leading-snug">
                    <span className="text-slate-400">You:</span> {luna.transcript}
                  </div>
                )}
                {luna.lastReply && (
                  <div className="text-sky-100 text-[11px] leading-snug">
                    <span className="text-sky-400 font-medium">Luna:</span> {luna.lastReply}
                  </div>
                )}
                {!luna.transcript && !luna.lastReply && (
                  <div className="text-slate-400 text-[11px] leading-snug">
                    Try: &ldquo;Drift in space&rdquo;, &ldquo;Autopilot to nearest planet&rdquo;, or &ldquo;How many ores do I have?&rdquo;
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Autopilot Active Indicator */}
        {hud.autopilotActive && (
          <div
            className="rounded-lg border border-emerald-500/50 px-3 py-2.5 w-72 text-xs flex items-center justify-between gap-3"
            style={{ backgroundColor: 'rgba(8, 14, 24, 0.92)' }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                <Navigation className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {hud.autopilotMode === 'space_drift'
                    ? 'Autopilot · Space Drift'
                    : 'Autopilot · Planet Drift'}
                </span>
              </div>
              <div className="text-white font-medium truncate mt-0.5">
                {hud.autopilotMode === 'space_drift'
                  ? 'Cruising Open Space'
                  : hud.autopilotTargetName ?? 'Course Locked'}
              </div>
              <div className="font-mono-data text-slate-300 text-[11px]">
                {hud.autopilotMode === 'space_drift'
                  ? `${hud.shipSpeed} m/s steady drift`
                  : `${hud.autopilotTargetDistance}m remaining`}
              </div>
            </div>
            <button
              onClick={onDisengageAutopilot}
              className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-[11px] shrink-0 transition-colors"
            >
              Disengage
            </button>
          </div>
        )}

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

          {hud.fishingState === 'waiting' && (
            <div
              className="mt-2 px-3 py-1.5 rounded-md text-xs font-medium text-cyan-200 border border-cyan-500/50"
              style={{ backgroundColor: 'rgba(6, 14, 28, 0.88)' }}
            >
              Bobber in Water · Waiting for Fish Bite...
            </div>
          )}

          {hud.fishingState === 'biting' && (
            <div
              className="mt-2 px-3.5 py-1.5 rounded-md text-xs font-bold text-slate-950 bg-emerald-400 border border-emerald-200 shadow-lg"
            >
              FISH ON THE HOOK! Left-Click Now to Reel In!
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
          Click the 3D viewport to steer, shoot & look with mouse · Drag also works
        </div>
      )}

      {/* Skippable Interactive Tutorial Card */}
      {currentTutorial && hud.activeModal === 'none' && (
        <div
          className="pointer-events-auto fixed bottom-24 left-4 w-80 rounded-xl border border-sky-500/45 p-3.5 text-xs shadow-2xl"
          style={{ backgroundColor: 'rgba(8, 13, 26, 0.92)' }}
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-800">
            <div className="flex items-center gap-1.5 text-sky-300 font-display font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Flight Tutorial</span>
            </div>
            <span className="font-mono-data text-[11px] text-slate-400">
              Step {hud.tutorialStep + 1} / {TUTORIAL_STEPS.length}
            </span>
          </div>

          <div className="font-display text-sm font-bold text-white">{currentTutorial.title}</div>
          <p className="text-slate-300 text-[11px] leading-relaxed mt-1">
            {currentTutorial.description}
          </p>

          <div className="mt-2 px-2.5 py-1.5 rounded bg-sky-950/60 border border-sky-500/30 text-sky-200 text-[11px] font-medium">
            {currentTutorial.hint}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              onClick={onSkipTutorial}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-medium transition-colors"
            >
              <SkipForward className="w-3 h-3" />
              Skip Tutorial
            </button>
            <button
              onClick={onNextTutorial}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-semibold transition-colors"
            >
              {hud.tutorialStep + 1 >= TUTORIAL_STEPS.length ? 'Finish' : 'Next'}
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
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
                {!hud.landedPlanet && (
                  <>
                    <button
                      onClick={onStartSpaceDrift}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                        hud.autopilotActive && hud.autopilotMode === 'space_drift'
                          ? 'bg-emerald-500 text-slate-950 font-semibold'
                          : 'bg-slate-800 hover:bg-slate-700 text-emerald-300'
                      }`}
                    >
                      Drift Space
                    </button>
                    <button
                      onClick={onStartPlanetAutopilot}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                        hud.autopilotActive && hud.autopilotMode === 'planet'
                          ? 'bg-emerald-500 text-slate-950 font-semibold'
                          : 'bg-slate-800 hover:bg-slate-700 text-sky-300'
                      }`}
                    >
                      Auto: Planet
                    </button>
                  </>
                )}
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
                        title={
                          t.unlocked
                            ? `${t.label} [${t.key}]`
                            : t.id === 'fishing_rod'
                            ? 'Buy Fishing Rod in Shop [O]'
                            : `Craft ${t.label} inside ship`
                        }
                      >
                        <span className="font-mono-data text-[10px] opacity-80">{t.key}</span>
                        {t.icon}
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {hud.mode === 'planet' && hud.hasWaterNearby && hud.equipment.fishing_rod === 0 && (
                  <button
                    onClick={() => onOpenModal('shop')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-500 hover:bg-cyan-400 text-xs font-semibold text-slate-950 whitespace-nowrap transition-colors"
                  >
                    <Store className="w-3.5 h-3.5" />
                    Buy Rod [O]
                  </button>
                )}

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
