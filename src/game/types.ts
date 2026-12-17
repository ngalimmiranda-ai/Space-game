export type PlanetBiome = 'ice' | 'lava' | 'desert' | 'forest' | 'alien' | 'ocean';

export type MaterialId =
  | 'iron'
  | 'copper'
  | 'titanium'
  | 'crystal'
  | 'alien_mineral'
  | 'space_energy'
  | 'rare_metal';

export type ToolId =
  | 'hand_beam'
  | 'mining_laser'
  | 'grappling_hook'
  | 'repair_tool'
  | 'scanner'
  | 'fishing_rod';

export type CraftableId =
  | 'grappling_hook'
  | 'mining_laser'
  | 'advanced_suit'
  | 'jetpack'
  | 'oxygen_tank'
  | 'repair_tool'
  | 'scanner'
  | 'ship_engine'
  | 'ship_size'
  | 'luna_relay';

export type AutopilotMode = 'off' | 'space_drift' | 'planet';

export type PlayerMode = 'pilot' | 'interior' | 'eva' | 'planet';

export type CameraMode = 'first' | 'third';

export type AnimalKind = 'wolf' | 'bear' | 'deer' | 'boar';

export type MaterialCounts = Record<MaterialId, number>;

export interface MaterialMeta {
  id: MaterialId;
  name: string;
  shortName: string;
  color: string;
  rarity: 'Common' | 'Uncommon' | 'Rare' | 'Exotic';
  description: string;
  sources: string;
}

export interface CraftRecipe {
  id: CraftableId;
  name: string;
  category: 'Tool' | 'Suit Upgrade' | 'Ship Upgrade';
  description: string;
  maxTier: number;
  baseCosts: Partial<MaterialCounts>;
  tierMultiplier: number;
  equippableTool?: ToolId;
}

export interface EquipmentState {
  grappling_hook: number; // 0 = locked, 1+ = crafted tier
  mining_laser: number;
  advanced_suit: number;
  jetpack: number;
  oxygen_tank: number;
  repair_tool: number;
  scanner: number;
  ship_engine: number;
  ship_size: number;
  luna_relay: number;
  fishing_rod: number;
}

export interface PlanetData {
  id: string;
  name: string;
  biome: PlanetBiome;
  position: [number, number, number];
  radius: number;
  orbitRadius: number;
  colorPrimary: string;
  colorSecondary: string;
  atmosphereColor: string;
  hasRings: boolean;
  hazardLevel: 0 | 1 | 2;
  resources: MaterialId[];
  rareResource: MaterialId;
  discovered: boolean;
  seed: number;
  sectorKey: string;
  moons: MoonData[];
}

export interface MoonData {
  id: string;
  name: string;
  parentId: string;
  orbitDistance: number;
  orbitSpeed: number;
  orbitPhase: number;
  radius: number;
  color: string;
  resources: MaterialId[];
}

export interface StationData {
  id: string;
  name: string;
  position: [number, number, number];
  discovered: boolean;
  sectorKey: string;
}

export interface ProjectedMarker {
  id: string;
  label: string;
  sublabel?: string;
  x: number; // 0..1 screen normalized
  y: number;
  distance: number;
  color: string;
  kind: 'ship' | 'planet' | 'station' | 'resource' | 'discovery' | 'cave' | 'animal' | 'food' | 'fish';
  inFront: boolean;
}

export interface ContextPrompt {
  key: string;
  label: string;
  action: string;
}

export interface ToastNotice {
  id: number;
  title: string;
  detail?: string;
  tone: 'info' | 'success' | 'warning' | 'rare';
}

export interface GameHudState {
  started: boolean;
  paused: boolean;
  pointerLocked: boolean;
  universeSeed: number;
  currentSector: [number, number, number];
  mode: PlayerMode;
  cameraMode: CameraMode;
  activeTool: ToolId;
  oxygen: number;
  maxOxygen: number;
  jetpackFuel: number;
  maxJetpackFuel: number;
  hunger: number;
  maxHunger: number;
  food: number;
  suitHealth: number;
  maxSuitHealth: number;
  shipHull: number;
  maxShipHull: number;
  shipBoost: number;
  shipSpeed: number;
  evaSpeed: number;
  dampenersEnabled: boolean;
  isDrifting: boolean;
  isUnderground: boolean;
  grappleActive: boolean;
  grappleDistance: number;
  nearPlanet: PlanetData | null;
  landedPlanet: PlanetData | null;
  nearStation: StationData | null;
  distanceToShip: number;
  canReturnTether: boolean;
  contextPrompt: ContextPrompt | null;
  suitInventory: MaterialCounts;
  shipStorage: MaterialCounts;
  equipment: EquipmentState;
  tamedWolvesCount: number;
  discoveredPlanets: string[];
  allPlanets: PlanetData[];
  stations: StationData[];
  projectedMarkers: ProjectedMarker[];
  scannerPulseCooldown: number;
  scannerActiveUntil: number;
  activeModal: 'none' | 'crafting' | 'inventory' | 'starmap' | 'controls' | 'shop';
  toast: ToastNotice | null;
  crosshairTarget: string | null;
  hazardWarning: string | null;
  autopilotActive: boolean;
  autopilotMode: AutopilotMode;
  autopilotTargetName: string | null;
  autopilotTargetDistance: number;
  lunaInRange: boolean;
  lunaRangeLimit: number;
  tutorialStep: number;
  tutorialDismissed: boolean;
  credits: number;
  fishCount: number;
  fishingState: 'idle' | 'waiting' | 'biting';
  hasWaterNearby: boolean;
}

export interface ShopItem {
  id: 'fishing_rod' | 'pro_fishing_rod' | 'food_pack' | 'hull_patch';
  name: string;
  category: 'Fishing Gear' | 'Supplies' | 'Ship Service';
  description: string;
  price: number;
}

export type LunaConnectionState = 'idle' | 'connecting' | 'listening' | 'speaking' | 'error';

export interface LunaStatus {
  state: LunaConnectionState;
  transcript: string;
  lastReply: string;
  error: string | null;
}

