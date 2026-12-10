import { BIOME_CONFIG } from './constants';
import { MaterialId, MoonData, PlanetBiome, PlanetData, StationData } from './types';

export const SECTOR_SIZE = 1400;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSectorSeed(universeSeed: number, sx: number, sy: number, sz: number): number {
  let h = universeSeed | 0;
  h = Math.imul(h ^ (sx * 374761393), 668265263);
  h = Math.imul(h ^ (sy * 1274126177), 2246822519);
  h = Math.imul(h ^ (sz * 3266489917), 374761393);
  return (h ^ (h >>> 13)) >>> 0;
}

const PREFIXES = [
  'Aeth', 'Vyr', 'Kael', 'Zor', 'Thal', 'Nyx', 'Oryn', 'Syr', 'Cal', 'Drak',
  'Vel', 'Xan', 'Lyra', 'Kor', 'Mor', 'Sol', 'Ery', 'Val', 'Taur', 'Nex',
  'Astr', 'Ceph', 'Hal', 'Ix', 'Jov', 'Kyr', 'Lum', 'Mire', 'Nov', 'Obs',
  'Pyre', 'Quar', 'Ryn', 'Sable', 'Tess', 'Umb', 'Vex', 'Wyr', 'Ymir', 'Zeph',
];

const MIDDLES = [
  'a', 'e', 'i', 'o', 'u', 'ar', 'en', 'or', 'ul', 'is', 'ax', 'el', 'on', 'ir', 'os', 'yr', 'ae', 'un',
];

const SUFFIXES = [
  'is', 'on', 'ia', 'ar', 'us', 'os', 'ea', 'Prime', 'V', 'IX', 'ara', 'ion', 'eth', 'ora', 'une', 'yx', 'Major', 'Minor',
];

export function generateProceduralName(rng: () => number): string {
  const p = PREFIXES[Math.floor(rng() * PREFIXES.length)];
  const m = rng() > 0.3 ? MIDDLES[Math.floor(rng() * MIDDLES.length)] : '';
  const s = SUFFIXES[Math.floor(rng() * SUFFIXES.length)];
  const spacer = s === 'Prime' || s === 'V' || s === 'IX' || s === 'Major' || s === 'Minor' ? ' ' : '';
  return `${p}${m}${spacer}${s}`;
}

const BIOME_PALETTES: Record<PlanetBiome, Array<[string, string, string]>> = {
  forest: [
    ['#2d6a4f', '#52b788', '#4ade80'],
    ['#1b4332', '#74c69d', '#34d399'],
  ],
  desert: [
    ['#c26d3a', '#e09f5a', '#fbbf24'],
    ['#9c4221', '#d69e2e', '#f59e0b'],
  ],
  ocean: [
    ['#1d4ed8', '#0ea5e9', '#38bdf8'],
    ['#0f766e', '#2dd4bf', '#67e8f9'],
  ],
  ice: [
    ['#60a5fa', '#dbeafe', '#93c5fd'],
    ['#3b82f6', '#e0f2fe', '#7dd3fc'],
  ],
  lava: [
    ['#451a17', '#dc2626', '#fb923c'],
    ['#27272a', '#ea580c', '#f97316'],
  ],
  alien: [
    ['#5b21b6', '#2dd4bf', '#c084fc'],
    ['#701a75', '#a855f7', '#e879f9'],
  ],
};

const ALL_BIOMES: PlanetBiome[] = ['forest', 'desert', 'ocean', 'ice', 'lava', 'alien'];

export interface SectorAsteroidSpec {
  id: string;
  position: [number, number, number];
  material: MaterialId;
  radius: number;
  rotSpeed: [number, number, number];
}

export interface SectorPickupSpec {
  id: string;
  position: [number, number, number];
  material: MaterialId;
  amount: number;
}

export interface GeneratedSector {
  sectorKey: string;
  sx: number;
  sy: number;
  sz: number;
  planets: PlanetData[];
  stations: StationData[];
  asteroids: SectorAsteroidSpec[];
  pickups: SectorPickupSpec[];
}

export function getSectorCoords(x: number, y: number, z: number): [number, number, number] {
  return [
    Math.floor((x + SECTOR_SIZE * 0.5) / SECTOR_SIZE),
    Math.floor((y + SECTOR_SIZE * 0.5) / SECTOR_SIZE),
    Math.floor((z + SECTOR_SIZE * 0.5) / SECTOR_SIZE),
  ];
}

export function getSectorKey(sx: number, sy: number, sz: number): string {
  return `${sx},${sy},${sz}`;
}

export function generateSector(
  universeSeed: number,
  sx: number,
  sy: number,
  sz: number
): GeneratedSector {
  const sectorKey = getSectorKey(sx, sy, sz);
  const seed = hashSectorSeed(universeSeed, sx, sy, sz);
  const rng = mulberry32(seed);

  const centerX = sx * SECTOR_SIZE;
  const centerY = sy * SECTOR_SIZE;
  const centerZ = sz * SECTOR_SIZE;
  const sectorDist = Math.hypot(sx, sy, sz);

  const planets: PlanetData[] = [];
  const stations: StationData[] = [];
  const asteroids: SectorAsteroidSpec[] = [];
  const pickups: SectorPickupSpec[] = [];

  const isOrigin = sx === 0 && sy === 0 && sz === 0;
  const planetCount = isOrigin ? 2 : rng() > 0.12 ? (rng() > 0.52 ? 2 : 1) : 1;

  for (let i = 0; i < planetCount; i++) {
    const biome: PlanetBiome = isOrigin
      ? i === 0
        ? 'forest'
        : 'desert'
      : ALL_BIOMES[Math.floor(rng() * ALL_BIOMES.length)];

    const cfg = BIOME_CONFIG[biome];
    const palettes = BIOME_PALETTES[biome];
    const palette = palettes[Math.floor(rng() * palettes.length)];

    // Bigger planets! Radius 82 - 160 units
    const radius = isOrigin && i === 0 ? 96 : 82 + rng() * 78;

    let px: number;
    let py: number;
    let pz: number;
    if (isOrigin && i === 0) {
      px = 260;
      py = 36;
      pz = -340;
    } else if (isOrigin && i === 1) {
      px = -420;
      py = -65;
      pz = 410;
    } else {
      // Spread within sector interior with safe padding from edges
      const margin = radius + 160;
      const span = SECTOR_SIZE - margin * 2;
      px = centerX + (rng() - 0.5) * span;
      py = centerY + (rng() - 0.5) * Math.min(span, 700);
      pz = centerZ + (rng() - 0.5) * span;
    }

    // Avoid overlapping earlier planet in the same sector
    if (i > 0 && planets.length > 0) {
      const prev = planets[0];
      const dx = px - prev.position[0];
      const dy = py - prev.position[1];
      const dz = pz - prev.position[2];
      const d = Math.hypot(dx, dy, dz);
      const minGap = radius + prev.radius + 260;
      if (d < minGap) {
        const push = (minGap - d) + 40;
        px += (dx >= 0 ? 1 : -1) * push;
        pz += (dz >= 0 ? 1 : -1) * push * 0.5;
      }
    }

    const planetName = generateProceduralName(rng);
    const planetId = `planet_${sectorKey}_${i}`;

    const moonCount = isOrigin && i === 0 ? 1 : rng() > 0.35 ? (rng() > 0.72 ? 2 : 1) : 0;
    const moons: MoonData[] = [];
    const numerals = ['I', 'II', 'III'];
    for (let m = 0; m < moonCount; m++) {
      moons.push({
        id: `${planetId}_moon_${m}`,
        name: `${planetName} ${numerals[m]}`,
        parentId: planetId,
        orbitDistance: radius + 48 + m * 34,
        orbitSpeed: 0.14 + rng() * 0.12,
        orbitPhase: rng() * Math.PI * 2,
        radius: 12 + rng() * 11,
        color: m === 0 ? '#94a3b8' : '#cbd5e1',
        resources: m === 0 ? ['iron', 'titanium'] : ['crystal', 'copper'],
      });
    }

    planets.push({
      id: planetId,
      name: planetName,
      biome,
      position: [px, py, pz],
      radius,
      orbitRadius: radius + 82,
      colorPrimary: palette[0],
      colorSecondary: palette[1],
      atmosphereColor: palette[2],
      hasRings: (biome === 'ice' || biome === 'alien' || biome === 'desert') && rng() > 0.4,
      hazardLevel: cfg.hazardLevel,
      resources: cfg.resources,
      rareResource: cfg.rareResource,
      discovered: false,
      seed: Math.floor(rng() * 1000000),
      sectorKey,
      moons,
    });
  }

  // Space stations: guaranteed in origin sector, ~35% chance in outer sectors
  if (isOrigin || rng() < 0.38) {
    const stName = `${isOrigin ? 'Outpost' : rng() > 0.5 ? 'Relay' : 'Citadel'} ${generateProceduralName(rng)}`;
    stations.push({
      id: `station_${sectorKey}`,
      name: stName,
      position: isOrigin
        ? [-125, 24, -145]
        : [
            centerX + (rng() - 0.5) * 800,
            centerY + (rng() - 0.5) * 350,
            centerZ + (rng() - 0.5) * 800,
          ],
      discovered: isOrigin,
      sectorKey,
    });
  }

  // Asteroids in sector (more common metals near origin, richer exotic ores deeper out)
  const astCount = isOrigin ? 36 : 24;
  const starterMats: MaterialId[] = ['iron', 'copper', 'iron', 'crystal', 'titanium', 'copper', 'iron'];
  const deepMats: MaterialId[] = [
    'iron',
    'copper',
    'titanium',
    'crystal',
    'alien_mineral',
    'space_energy',
    'rare_metal',
  ];

  for (let i = 0; i < astCount; i++) {
    let ax: number;
    let ay: number;
    let az: number;
    if (isOrigin && i < 20) {
      // Starter asteroid cluster right outside ship spawn (0, 8, 28)
      const angle = (i / 20) * Math.PI * 2;
      const dist = 52 + rng() * 95;
      ax = Math.cos(angle) * dist;
      az = -25 + Math.sin(angle) * dist;
      ay = 8 + (rng() - 0.5) * 34;
    } else {
      ax = centerX + (rng() - 0.5) * (SECTOR_SIZE - 140);
      ay = centerY + (rng() - 0.5) * 520;
      az = centerZ + (rng() - 0.5) * (SECTOR_SIZE - 140);
    }

    // Keep clear of planets in this sector
    let tooClose = false;
    for (const p of planets) {
      if (Math.hypot(ax - p.position[0], ay - p.position[1], az - p.position[2]) < p.radius + 36) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const matId =
      isOrigin && i < 20
        ? starterMats[i % starterMats.length]
        : sectorDist >= 2
        ? deepMats[Math.floor(rng() * deepMats.length)]
        : deepMats[Math.floor(rng() * 5)];

    asteroids.push({
      id: `ast_${sectorKey}_${i}`,
      position: [ax, ay, az],
      material: matId,
      radius: 2.6 + rng() * 5.2,
      rotSpeed: [(rng() - 0.5) * 0.22, (rng() - 0.5) * 0.25, (rng() - 0.5) * 0.18],
    });
  }

  // Floating Salvage Resource Pods
  const podCount = isOrigin ? 18 : 8;
  for (let i = 0; i < podCount; i++) {
    let px: number;
    let py: number;
    let pz: number;
    if (isOrigin && i < 14) {
      const a = (i / 14) * Math.PI * 2;
      const r = 18 + rng() * 42;
      px = Math.cos(a) * r;
      py = 8 + (rng() - 0.5) * 16;
      pz = 15 + Math.sin(a) * r;
    } else {
      px = centerX + (rng() - 0.5) * (SECTOR_SIZE - 220);
      py = centerY + (rng() - 0.5) * 340;
      pz = centerZ + (rng() - 0.5) * (SECTOR_SIZE - 220);
    }
    const matId = isOrigin && i < 10 ? (i % 2 === 0 ? 'iron' : 'copper') : deepMats[i % deepMats.length];
    pickups.push({
      id: `pod_${sectorKey}_${i}`,
      position: [px, py, pz],
      material: matId,
      amount: 2,
    });
  }

  return {
    sectorKey,
    sx,
    sy,
    sz,
    planets,
    stations,
    asteroids,
    pickups,
  };
}
