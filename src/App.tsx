import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from './game/audio';
import { createStarterEquipment, createStarterShipStorage, createStarterSuitInventory } from './game/constants';
import { SpaceExplorerEngine } from './game/engine';
import { LunaVoiceClient } from './game/lunaClient';
import { GameHudState, LunaStatus } from './game/types';
import { CraftingModal } from './components/CraftingModal';
import { HUD } from './components/HUD';
import { InventoryModal } from './components/InventoryModal';
import { ShopModal } from './components/ShopModal';
import { StarMapModal } from './components/StarMapModal';
import { StartOverlay } from './components/StartOverlay';

const INITIAL_HUD: GameHudState = {
  started: false,
  paused: false,
  pointerLocked: false,
  universeSeed: 482917,
  currentSector: [0, 0, 0],
  mode: 'pilot',
  cameraMode: 'first',
  activeTool: 'hand_beam',
  oxygen: 100,
  maxOxygen: 100,
  jetpackFuel: 100,
  maxJetpackFuel: 100,
  hunger: 100,
  maxHunger: 100,
  food: 4,
  suitHealth: 100,
  maxSuitHealth: 100,
  shipHull: 100,
  maxShipHull: 100,
  shipBoost: 100,
  shipSpeed: 0,
  evaSpeed: 0,
  dampenersEnabled: true,
  isDrifting: false,
  isUnderground: false,
  grappleActive: false,
  grappleDistance: 0,
  nearPlanet: null,
  landedPlanet: null,
  nearStation: null,
  distanceToShip: 0,
  canReturnTether: false,
  contextPrompt: null,
  suitInventory: createStarterSuitInventory(),
  shipStorage: createStarterShipStorage(),
  equipment: createStarterEquipment(),
  tamedWolvesCount: 0,
  discoveredPlanets: [],
  allPlanets: [],
  stations: [],
  projectedMarkers: [],
  scannerPulseCooldown: 0,
  scannerActiveUntil: 0,
  activeModal: 'none',
  toast: null,
  crosshairTarget: null,
  hazardWarning: null,
  autopilotActive: false,
  autopilotMode: 'off',
  autopilotTargetName: null,
  autopilotTargetDistance: 0,
  lunaInRange: true,
  lunaRangeLimit: 35,
  tutorialStep: 0,
  tutorialDismissed: false,
  credits: 150,
  fishCount: 0,
  fishingState: 'idle',
  hasWaterNearby: false,
};

const INITIAL_LUNA: LunaStatus = {
  state: 'idle',
  transcript: '',
  lastReply: '',
  error: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SpaceExplorerEngine | null>(null);
  const lunaRef = useRef<LunaVoiceClient | null>(null);
  const [hud, setHud] = useState<GameHudState>(INITIAL_HUD);
  const [lunaStatus, setLunaStatus] = useState<LunaStatus>(INITIAL_LUNA);
  const [muted, setMuted] = useState(false);
  const [musicMuted, setMusicMuted] = useState(false);

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new SpaceExplorerEngine(mountRef.current, (nextHud) => {
      setHud(nextHud);
    });
    engineRef.current = engine;

    const luna = new LunaVoiceClient(
      (nextLuna) => setLunaStatus(nextLuna),
      (toolName, args) => {
        if (toolName === 'set_autopilot') {
          const enabled = Boolean(args.enabled);
          const destination =
            typeof args.destination === 'string' ? args.destination : undefined;
          const mode =
            args.mode === 'space_drift' || args.mode === 'planet'
              ? args.mode
              : undefined;
          return engine.setAutopilot(enabled, destination, mode);
        }
        if (toolName === 'ship_action') {
          const action = typeof args.action === 'string' ? args.action : '';
          return engine.executeShipAction(action);
        }
        if (toolName === 'open_ship_panel') {
          const panel = typeof args.panel === 'string' ? args.panel : 'none';
          if (
            panel === 'crafting' ||
            panel === 'inventory' ||
            panel === 'starmap' ||
            panel === 'controls' ||
            panel === 'shop' ||
            panel === 'none'
          ) {
            engine.setActiveModal(panel);
            return { ok: true, message: `Opened ${panel} panel.` };
          }
          return { ok: false, message: `Unknown panel: ${panel}` };
        }
        if (toolName === 'get_ship_status') {
          return engine.getShipTelemetry();
        }
        return { ok: false, message: `Unknown command: ${toolName}` };
      },
      () => engine.getShipTelemetry()
    );
    lunaRef.current = luna;

    engine.setOnLunaToggle(() => {
      if (!luna.isActive() && !engine.isLunaInRange()) {
        engine.notifyLunaOutOfRange();
        return;
      }
      void luna.toggle();
    });

    return () => {
      luna.disconnect();
      lunaRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Disconnect Luna automatically if the player moves out of ship comms range without crafting Luna Comms Relay
  useEffect(() => {
    const lunaActive =
      lunaStatus.state === 'connecting' ||
      lunaStatus.state === 'listening' ||
      lunaStatus.state === 'speaking';
    if (lunaActive && !hud.lunaInRange) {
      lunaRef.current?.disconnect();
      engineRef.current?.notifyLunaOutOfRange();
    }
  }, [hud.lunaInRange, lunaStatus.state]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleToggleMusic = () => {
    const next = !musicMuted;
    setMusicMuted(next);
    soundEngine.setMusicMuted(next);
  };

  const handleToggleLuna = () => {
    const luna = lunaRef.current;
    const engine = engineRef.current;
    if (!luna || !engine) return;
    if (!luna.isActive() && !engine.isLunaInRange()) {
      engine.notifyLunaOutOfRange();
      return;
    }
    void luna.toggle();
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#030610]">
      <div ref={mountRef} className="w-full h-full" />

      {hud.started && (
        <HUD
          hud={hud}
          luna={lunaStatus}
          muted={muted}
          musicMuted={musicMuted}
          onToggleMute={handleToggleMute}
          onToggleMusic={handleToggleMusic}
          onToggleLuna={handleToggleLuna}
          onStartSpaceDrift={() =>
            engineRef.current?.setAutopilot(true, undefined, 'space_drift')
          }
          onStartPlanetAutopilot={() =>
            engineRef.current?.setAutopilot(true, 'nearest_planet', 'planet')
          }
          onDisengageAutopilot={() => engineRef.current?.disengageAutopilot(true)}
          onOpenModal={(modal) => engineRef.current?.setActiveModal(modal)}
          onSelectTool={(tool) => engineRef.current?.setActiveTool(tool)}
          onToggleCamera={() => engineRef.current?.toggleCameraMode()}
          onEnterInterior={() => engineRef.current?.quickEnterInterior()}
          onExitShip={() => engineRef.current?.quickExitShip()}
          onBoardShip={() => engineRef.current?.quickBoardShip()}
          onReturnTether={() => engineRef.current?.activateReturnTether()}
          onRefillSuit={() => engineRef.current?.refillSuit()}
          onEatFood={() => engineRef.current?.eatFood()}
          onLandPlanet={() => engineRef.current?.landOnNearestPlanet()}
          onLaunchPlanet={() => engineRef.current?.launchShipFromPlanet()}
          onScanPulse={() => engineRef.current?.triggerScannerPulse()}
          onNextTutorial={() => engineRef.current?.nextTutorialStep()}
          onSkipTutorial={() => engineRef.current?.skipTutorial()}
        />
      )}

      {!hud.started && (
        <StartOverlay
          mode="start"
          universeSeed={hud.universeSeed}
          onStart={() => engineRef.current?.startGame()}
          onNewSeed={() => engineRef.current?.newUniverseSeed()}
        />
      )}

      {hud.started && hud.activeModal === 'controls' && (
        <StartOverlay
          mode="controls"
          universeSeed={hud.universeSeed}
          onStart={() => engineRef.current?.setActiveModal('none')}
          onNewSeed={() => engineRef.current?.newUniverseSeed()}
          onClose={() => engineRef.current?.setActiveModal('none')}
          onRestartTutorial={() => {
            engineRef.current?.restartTutorial();
            engineRef.current?.setActiveModal('none');
          }}
        />
      )}

      {hud.started && hud.activeModal === 'crafting' && (
        <CraftingModal
          hud={hud}
          onCraft={(id) => engineRef.current?.craftItem(id)}
          onClose={() => engineRef.current?.setActiveModal('none')}
        />
      )}

      {hud.started && hud.activeModal === 'inventory' && (
        <InventoryModal
          hud={hud}
          onTransfer={(mat, dir, amt) => engineRef.current?.transferMaterial(mat, dir, amt)}
          onClose={() => engineRef.current?.setActiveModal('none')}
        />
      )}

      {hud.started && hud.activeModal === 'shop' && (
        <ShopModal
          hud={hud}
          onBuyItem={(id) => engineRef.current?.buyShopItem(id)}
          onSellAllFish={() => engineRef.current?.sellAllFish()}
          onSellMaterial={(mat, amt) => engineRef.current?.sellMaterial(mat, amt)}
          onClose={() => engineRef.current?.setActiveModal('none')}
        />
      )}

      {hud.started && hud.activeModal === 'starmap' && (
        <StarMapModal
          hud={hud}
          onNewUniverse={() => {
            engineRef.current?.newUniverseSeed();
            engineRef.current?.setActiveModal('none');
          }}
          onClose={() => engineRef.current?.setActiveModal('none')}
        />
      )}
    </div>
  );
}
