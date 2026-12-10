import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from './game/audio';
import { createStarterEquipment, createStarterShipStorage, createStarterSuitInventory } from './game/constants';
import { SpaceExplorerEngine } from './game/engine';
import { GameHudState } from './game/types';
import { CraftingModal } from './components/CraftingModal';
import { HUD } from './components/HUD';
import { InventoryModal } from './components/InventoryModal';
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
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SpaceExplorerEngine | null>(null);
  const [hud, setHud] = useState<GameHudState>(INITIAL_HUD);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new SpaceExplorerEngine(mountRef.current, (nextHud) => {
      setHud(nextHud);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#030610]">
      <div ref={mountRef} className="w-full h-full" />

      {hud.started && (
        <HUD
          hud={hud}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenModal={(modal) => engineRef.current?.setActiveModal(modal)}
          onSelectTool={(tool) => engineRef.current?.setActiveTool(tool)}
          onToggleCamera={() => engineRef.current?.toggleCameraMode()}
          onEnterInterior={() => engineRef.current?.quickEnterInterior()}
          onExitShip={() => engineRef.current?.quickExitShip()}
          onBoardShip={() => engineRef.current?.quickBoardShip()}
          onReturnTether={() => engineRef.current?.activateReturnTether()}
          onRefillSuit={() => engineRef.current?.refillSuit()}
          onLandPlanet={() => engineRef.current?.landOnNearestPlanet()}
          onLaunchPlanet={() => engineRef.current?.launchShipFromPlanet()}
          onScanPulse={() => engineRef.current?.triggerScannerPulse()}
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
