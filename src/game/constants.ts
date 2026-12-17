import { CraftRecipe, EquipmentState, MaterialCounts, MaterialId, MaterialMeta, PlanetBiome, ShopItem } from './types';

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
  {
    id: 'ship_size',
    name: 'Ship Hull Expansion',
    category: 'Ship Upgrade',
    description: 'Enlarges your spaceship exterior & walkable interior cabin, adds +60 Max Hull per tier, and creates cabin space for pet wolves.',
    maxTier: 3,
    baseCosts: { iron: 4, copper: 2, titanium: 2 },
    tierMultiplier: 2,
  },
  {
    id: 'luna_relay',
    name: 'Luna Comms Relay',
    category: 'Suit Upgrade',
    description: 'Subspace suit transceiver that lets you talk to Luna from anywhere in deep space or underground.',
    maxTier: 1,
    baseCosts: { copper: 3, crystal: 2, titanium: 1 },
    tierMultiplier: 1,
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
    ship_size: 0,
    luna_relay: 0,
    fishing_rod: 0,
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

export interface TutorialStepMeta {
  title: string;
  description: string;
  hint: string;
}

export const TUTORIAL_STEPS: TutorialStepMeta[] = [
  {
    title: 'Fly & Space Drift',
    description: 'Steer with Mouse + W/A/S/D, or click Drift Space to cruise endlessly—your ship automatically curves around planets.',
    hint: 'Fly forward with W or enable Drift Space',
  },
  {
    title: 'Shoot Incoming Meteors',
    description: 'Glowing meteors streak through space and can damage your hull. Aim your center reticle at a meteor and Left-Click to blast it for ores!',
    hint: 'Aim at space or a meteor and Left-Click to fire cannons',
  },
  {
    title: 'Ship Interior & Expansion',
    description: 'Press F to walk inside your ship. Visit the Crafting Table [C] to craft tools, the Luna Relay, or Ship Hull Expansion to grow your entire ship.',
    hint: 'Press F to walk inside your ship cabin',
  },
  {
    title: 'Suit Refill & Hunger',
    description: 'Click Refill Suit inside the cabin to replenish O2 and Jetpack Fuel. Keep an eye on Hunger and press H (or Eat Food) anytime.',
    hint: 'Click Refill Suit or press H to eat a ration',
  },
  {
    title: 'Land on a Planet',
    description: 'Approach any planet (or ask Luna for Planet Autopilot) and press L to land. Planets have breathable air and never consume your oxygen.',
    hint: 'Press L while near a planet to land',
  },
  {
    title: 'Tame Wolves & Mine Underground',
    description: 'Harvest Starberry Bushes [E] for Food, feed Wild Wolves [E] to tame loyal guardians against Bears, and follow the Mine beacon underground for rare ores!',
    hint: 'Explore the surface, forage food, or enter the Mine cave',
  },
];

export interface FishSpeciesMeta {
  species: string;
  color: number;
  accentColor: number;
  foodValue: number;
  creditValue: number;
  rareBonus?: MaterialId;
}

export const FISH_SPECIES: FishSpeciesMeta[] = [
  { species: 'Coral Reef Trout', color: 0xf97316, accentColor: 0xfef08a, foodValue: 2, creditValue: 35 },
  { species: 'Skyfin Bass', color: 0x0ea5e9, accentColor: 0xbae6fd, foodValue: 2, creditValue: 40 },
  { species: 'Golden Lagoon Koi', color: 0xfacc15, accentColor: 0xfef9c3, foodValue: 3, creditValue: 55, rareBonus: 'crystal' },
  { species: 'Bioluminescent Tetra', color: 0x2dd4bf, accentColor: 0xa855f7, foodValue: 2, creditValue: 45, rareBonus: 'space_energy' },
  { species: 'Emerald Island Salmon', color: 0x10b981, accentColor: 0xfda4af, foodValue: 3, creditValue: 50 },
];

export const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'fishing_rod',
    name: 'Deepwater Fishing Rod',
    category: 'Fishing Gear',
    description: 'Equip with [6] on island worlds with water to cast a bobber and reel in fish for Food and Credits.',
    price: 100,
  },
  {
    id: 'pro_fishing_rod',
    name: 'Quantum Angler Rod (Tier 2)',
    category: 'Fishing Gear',
    description: 'Upgrades your Fishing Rod with faster fish bites, longer cast reach, and higher rare crystal catch odds.',
    price: 220,
  },
  {
    id: 'food_pack',
    name: 'Explorer Ration Pack (+3 Food)',
    category: 'Supplies',
    description: 'Restocks 3 Food rations for restoring hunger [H] or taming Wild Wolves [E].',
    price: 30,
  },
  {
    id: 'hull_patch',
    name: 'Nanite Hull Repair (+45 Hull)',
    category: 'Ship Service',
    description: 'Instantly repairs 45 Hull integrity on your spaceship.',
    price: 60,
  },
];

export const FISH_SELL_PRICE = 45;

export const MATERIAL_SELL_PRICES: Record<MaterialId, number> = {
  iron: 8,
  copper: 10,
  titanium: 16,
  crystal: 24,
  alien_mineral: 30,
  space_energy: 32,
  rare_metal: 40,
};

