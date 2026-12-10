import { CraftRecipe, EquipmentState, MaterialCounts, MaterialId, MaterialMeta, PlanetBiome } from './types';

export const MATERIAL_ORDER: MaterialId[] = [
  'iron',
  'copper',
  'titanium',
  'crystal',
  'alien_mineral',
  'space_energy',
  'rare_metal',
];

export const MATERIALS: Record<MaterialId, MaterialMeta> = {
  iron: {
    id: 'iron',
    name: 'Iron Ore',
    shortName: 'Iron',
    color: '#94a3b8',
    rarity: 'Common',
    description: 'Structural ferritic ore used for ship plating, frames, and basic tools.',
    sources: 'Asteroids, Desert & Forest planets',
  },
  copper: {
    id: 'copper',
    name: 'Copper Coil',
    shortName: 'Copper',
    color: '#f97316',
    rarity: 'Common',
    description: 'Conductive metal essential for wiring, coils, and laser emitters.',
    sources: 'Asteroids, Desert & Ocean planets',
  },
  titanium: {
    id: 'titanium',
    name: 'Titanium Alloy',
    shortName: 'Titanium',
    color: '#cbd5e1',
    rarity: 'Uncommon',
    description: 'Lightweight aerospace alloy resistant to high thermal and structural stress.',
    sources: 'Deep Asteroids, Ice & Lava planets, Stations',
  },
  crystal: {
    id: 'crystal',
    name: 'Resonance Crystal',
    shortName: 'Crystal',
    color: '#38bdf8',
    rarity: 'Uncommon',
    description: 'Prismatic lattice crystal used to focus laser beams and scanner pulses.',
    sources: 'Ice caves, Forest grottos, Crystal asteroids',
  },
  alien_mineral: {
    id: 'alien_mineral',
    name: 'Xenon Mineral',
    shortName: 'Alien Min.',
    color: '#a855f7',
    rarity: 'Rare',
    description: 'Bioluminescent extraterrestrial compound formed in exotic atmospheres.',
    sources: 'Alien & Forest planets, Ancient Ruins',
  },
  space_energy: {
    id: 'space_energy',
    name: 'Space Energy Core',
    shortName: 'Energy',
    color: '#facc15',
    rarity: 'Rare',
    description: 'Condensed plasma energy harvested near active cores and orbital arrays.',
    sources: 'Lava planets, Space Stations, Energy Anomalies',
  },
  rare_metal: {
    id: 'rare_metal',
    name: 'Aetherium Metal',
    shortName: 'Rare Metal',
    color: '#2dd4bf',
    rarity: 'Exotic',
    description: 'Ultra-dense deep-space heavy element prized for top-tier ship engines.',
    sources: 'Deep Space Sectors, Alien & Lava Caves',
  },
};

export const CRAFT_RECIPES: CraftRecipe[] = [
  {
    id: 'grappling_hook',
    name: 'Grappling Hook',
    category: 'Tool',
    description: 'Fires a magnetic tether at asteroids, ship hull, or cliffs. Pull yourself in or swing across zero-G.',
    maxTier: 2,
    baseCosts: { iron: 3, copper: 2 },
    tierMultiplier: 2,
    equippableTool: 'grappling_hook',
  },
  {
    id: 'mining_laser',
    name: 'Mining Laser',
    category: 'Tool',
    description: 'Focused plasma beam that fractures asteroids, crystal spires, and planetary ore veins rapidly.',
    maxTier: 3,
    baseCosts: { iron: 2, copper: 3, crystal: 1 },
    tierMultiplier: 2,
    equippableTool: 'mining_laser',
  },
  {
    id: 'repair_tool',
    name: 'Repair Tool',
    category: 'Tool',
    description: 'Arc-welder that restores damaged spaceship hull plating during EVA or inside the cabin.',
    maxTier: 2,
    baseCosts: { iron: 3, copper: 2, titanium: 1 },
    tierMultiplier: 2,
    equippableTool: 'repair_tool',
  },
  {
    id: 'scanner',
    name: 'Deep Scanner',
    category: 'Tool',
    description: 'Emits a 3D sonar pulse revealing nearby mineral deposits, rare ores, caves, and planet bearings.',
    maxTier: 2,
    baseCosts: { copper: 3, crystal: 2 },
    tierMultiplier: 2,
    equippableTool: 'scanner',
  },
  {
    id: 'jetpack',
    name: 'EVA Jetpack',
    category: 'Suit Upgrade',
    description: 'Upgrades suit thrusters for high-speed zero-G navigation and vertical planetary flight.',
    maxTier: 3,
    baseCosts: { iron: 3, titanium: 2, space_energy: 1 },
    tierMultiplier: 2,
  },
  {
    id: 'oxygen_tank',
    name: 'Oxygen Tank',
    category: 'Suit Upgrade',
    description: 'Expands pressurized O2 reserves (+120s per tier) for extended spacewalks and deep caves.',
    maxTier: 3,
    baseCosts: { iron: 3, titanium: 2, crystal: 1 },
    tierMultiplier: 2,
  },
  {
    id: 'advanced_suit',
    name: 'Advanced Space Suit',
    category: 'Suit Upgrade',
    description: 'Reinforced thermal & radiation shielding for surviving Lava, Cryo, and Alien worlds.',
    maxTier: 2,
    baseCosts: { titanium: 4, alien_mineral: 2, rare_metal: 1 },
    tierMultiplier: 2,
  },
  {
    id: 'ship_engine',
    name: 'Ship Engine Upgrade',
    category: 'Ship Upgrade',
    description: 'Increases spaceship max cruise velocity, boost thrust, and capacitor recharge rate.',
    maxTier: 3,
    baseCosts: { titanium: 4, space_energy: 2, rare_metal: 2 },
    tierMultiplier: 2,
  },
];

export const BIOME_CONFIG: Record<
  PlanetBiome,
  {
    label: string;
    skyColor: string;
    fogColor: string;
    groundPrimary: string;
    groundSecondary: string;
    hazardLabel: string | null;
    hazardLevel: 0 | 1 | 2;
    resources: MaterialId[];
    rareResource: MaterialId;
  }
> = {
  forest: {
    label: 'Temperate Forest',
    skyColor: '#132a2e',
    fogColor: '#1a383c',
    groundPrimary: '#234f3c',
    groundSecondary: '#3b6e4c',
    hazardLabel: null,
    hazardLevel: 0,
    resources: ['iron', 'copper', 'crystal'],
    rareResource: 'alien_mineral',
  },
  desert: {
    label: 'Arid Canyon',
    skyColor: '#3a2216',
    fogColor: '#4c2d1d',
    groundPrimary: '#a86434',
    groundSecondary: '#7c3f21',
    hazardLabel: null,
    hazardLevel: 0,
    resources: ['iron', 'copper', 'titanium'],
    rareResource: 'rare_metal',
  },
  ocean: {
    label: 'Archipelago Ocean',
    skyColor: '#0e2942',
    fogColor: '#163c5e',
    groundPrimary: '#2c6b74',
    groundSecondary: '#d4b483',
    hazardLabel: null,
    hazardLevel: 0,
    resources: ['copper', 'crystal', 'titanium'],
    rareResource: 'space_energy',
  },
  ice: {
    label: 'Cryo Glacier',
    skyColor: '#10243a',
    fogColor: '#1c3b57',
    groundPrimary: '#94b8d6',
    groundSecondary: '#4c79a6',
    hazardLabel: 'Extreme Cryo Cold',
    hazardLevel: 1,
    resources: ['titanium', 'crystal', 'iron'],
    rareResource: 'crystal',
  },
  lava: {
    label: 'Volcanic Magma',
    skyColor: '#290d0a',
    fogColor: '#3b140e',
    groundPrimary: '#2b2424',
    groundSecondary: '#ea580c',
    hazardLabel: 'Extreme Thermal Heat',
    hazardLevel: 2,
    resources: ['titanium', 'space_energy', 'iron'],
    rareResource: 'rare_metal',
  },
  alien: {
    label: 'Xenon Bioluminescent',
    skyColor: '#1c1033',
    fogColor: '#2a1647',
    groundPrimary: '#3c255e',
    groundSecondary: '#14b8a6',
    hazardLabel: 'Xenon Radiation',
    hazardLevel: 2,
    resources: ['alien_mineral', 'crystal', 'space_energy'],
    rareResource: 'alien_mineral',
  },
};

export function createEmptyMaterials(): MaterialCounts {
  return {
    iron: 0,
    copper: 0,
    titanium: 0,
    crystal: 0,
    alien_mineral: 0,
    space_energy: 0,
    rare_metal: 0,
  };
}

export function createStarterSuitInventory(): MaterialCounts {
  return {
    iron: 2,
    copper: 1,
    titanium: 0,
    crystal: 0,
    alien_mineral: 0,
    space_energy: 0,
    rare_metal: 0,
  };
}

export function createStarterShipStorage(): MaterialCounts {
  return {
    iron: 3,
    copper: 2,
    titanium: 1,
    crystal: 1,
    alien_mineral: 0,
    space_energy: 0,
    rare_metal: 0,
  };
}

export function createStarterEquipment(): EquipmentState {
  return {
    grappling_hook: 0,
    mining_laser: 0,
    advanced_suit: 0,
    jetpack: 0,
    oxygen_tank: 0,
    repair_tool: 0,
    scanner: 0,
    ship_engine: 0,
  };
}

export function getRecipeCost(recipe: CraftRecipe, nextTier: number): Partial<MaterialCounts> {
  const factor = Math.pow(recipe.tierMultiplier, nextTier - 1);
  const result: Partial<MaterialCounts> = {};
  (Object.keys(recipe.baseCosts) as MaterialId[]).forEach((mat) => {
    const base = recipe.baseCosts[mat] ?? 0;
    if (base > 0) {
      result[mat] = Math.round(base * factor);
    }
  });
  return result;
}
