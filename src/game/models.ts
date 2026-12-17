import * as THREE from 'three';
import { BIOME_CONFIG, FISH_SPECIES } from './constants';
import { createDeckGridTexture, createHullPanelTexture, createPlanetTexture, createRadialGlowTexture } from './textures';
import { AnimalKind, MaterialId, PlanetBiome, PlanetData, StationData } from './types';
import { mulberry32 } from './universe';

export interface SpaceshipExteriorRefs {
  group: THREE.Group;
  thrusterLeft: THREE.Mesh;
  thrusterRight: THREE.Mesh;
  thrusterGlowLeft: THREE.PointLight;
  hullMeshes: THREE.Mesh[];
  airlockWorldMarker: THREE.Object3D;
  upgradePods: THREE.Group[];
}

export interface SpaceshipInteriorRefs {
  group: THREE.Group;
  pilotStation: THREE.Vector3;
  craftingStation: THREE.Vector3;
  storageStation: THREE.Vector3;
  oxygenStation: THREE.Vector3;
  airlockStation: THREE.Vector3;
  holoEmitter: THREE.Mesh;
}

export interface StationRefs {
  group: THREE.Group;
  ring: THREE.Mesh;
  data: StationData;
}

export interface PlanetMeshRefs {
  group: THREE.Group;
  surfaceMesh: THREE.Mesh;
  atmosphereMesh: THREE.Mesh;
  moons: Array<{ mesh: THREE.Mesh; orbitDistance: number; orbitSpeed: number; orbitPhase: number }>;
  data: PlanetData;
}

export interface MineableNode {
  id: string;
  mesh: THREE.Object3D;
  material: MaterialId;
  amount: number;
  hp: number;
  maxHp: number;
  isDiscovery?: boolean;
  discovered?: boolean;
  label: string;
  radius: number;
}

export interface PlanetAnimalRef {
  id: string;
  kind: AnimalKind;
  name: string;
  group: THREE.Group;
  legs: THREE.Mesh[];
  head: THREE.Group;
  tail?: THREE.Mesh;
  collarMesh?: THREE.Mesh;
  eyeMeshes?: THREE.Mesh[];
  hp: number;
  maxHp: number;
  tamed: boolean;
  hostile: boolean;
  provoked?: boolean;
  fleeTimer?: number;
  homePos: THREE.Vector3;
  wanderAngle: number;
  wanderTimer: number;
  attackCooldown: number;
  walkPhase: number;
  foodDrop: number;
}

export interface ForageBushRef {
  id: string;
  group: THREE.Group;
  berries: THREE.Mesh[];
  harvested: boolean;
  foodAmount: number;
  label: string;
}

export interface PlanetFishRef {
  id: string;
  species: string;
  group: THREE.Group;
  tail: THREE.Mesh;
  homePos: THREE.Vector3;
  swimAngle: number;
  swimTimer: number;
  swimPhase: number;
  swimSpeed: number;
  foodValue: number;
  creditValue: number;
  rareBonus?: MaterialId;
  caught: boolean;
  respawnTimer: number;
}

export interface PlanetSurfaceRefs {
  group: THREE.Group;
  heightAt: (x: number, z: number, currentY?: number) => number;
  ceilingAt: (x: number, z: number) => number | null;
  isUndergroundAt: (x: number, y: number, z: number) => boolean;
  clampCaveBounds: (pos: THREE.Vector3) => void;
  caveEntrancePos: THREE.Vector3;
  waterLevel: number | null;
  mineables: MineableNode[];
  animals: PlanetAnimalRef[];
  fish: PlanetFishRef[];
  forageBushes: ForageBushRef[];
  grappleTargets: THREE.Object3D[];
  particles: THREE.Points;
  shipLandPosition: THREE.Vector3;
}

export function buildSpaceshipExterior(isSoftwareGl: boolean, maxAnisotropy: number): SpaceshipExteriorRefs {
  const group = new THREE.Group();
  const hullTex = createHullPanelTexture(maxAnisotropy);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    map: hullTex,
    roughness: 0.35,
    metalness: 0.72,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.65,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.4,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.08,
    metalness: 0.1,
    transmission: isSoftwareGl ? 0 : 0.78,
    transparent: true,
    opacity: isSoftwareGl ? 0.38 : 1,
    ior: 1.5,
    depthWrite: false,
  });
  const thrusterMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
  });

  // 1. Primary sculpted fuselage
  const hullGeo = new THREE.BoxGeometry(3.6, 1.8, 8.2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // 2. Tapered forward nose cone
  const noseGeo = new THREE.ConeGeometry(1.75, 3.6, 4);
  noseGeo.rotateY(Math.PI / 4);
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.scale(1.15, 0.62, 1);
  const nose = new THREE.Mesh(noseGeo, hullMat);
  nose.position.set(0, -0.1, -5.85);
  group.add(nose);

  // 3. Cockpit canopy dome
  const canopyGeo = new THREE.SphereGeometry(1.38, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
  canopyGeo.scale(0.95, 0.78, 1.65);
  const canopy = new THREE.Mesh(canopyGeo, glassMat);
  canopy.position.set(0, 0.65, -2.6);
  canopy.renderOrder = 2;
  group.add(canopy);

  // Cockpit frame struts
  const frameGeo = new THREE.TorusGeometry(1.22, 0.08, 8, 20, Math.PI);
  const frame = new THREE.Mesh(frameGeo, darkTrimMat);
  frame.position.set(0, 0.72, -2.5);
  group.add(frame);

  // 4. Swept delta wings (port & starboard)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.lineTo(4.4, -1.6);
  wingShape.lineTo(4.4, -3.1);
  wingShape.lineTo(0, -3.5);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  wingGeo.rotateX(-Math.PI / 2);

  const rightWing = new THREE.Mesh(wingGeo, hullMat);
  rightWing.position.set(1.7, -0.25, 0.6);
  group.add(rightWing);

  const leftWing = new THREE.Mesh(wingGeo, hullMat);
  leftWing.scale.x = -1;
  leftWing.position.set(-1.7, -0.25, 0.6);
  group.add(leftWing);

  // Wingtip accent fins
  const finGeo = new THREE.BoxGeometry(0.18, 0.9, 1.7);
  const finR = new THREE.Mesh(finGeo, accentMat);
  finR.position.set(6.0, 0.15, 2.3);
  finR.rotation.z = -0.25;
  group.add(finR);

  const finL = new THREE.Mesh(finGeo, accentMat);
  finL.position.set(-6.0, 0.15, 2.3);
  finL.rotation.z = 0.25;
  group.add(finL);

  // 5. Twin Engine Nacelles
  const nacelleGeo = new THREE.CylinderGeometry(0.68, 0.82, 4.2, 16);
  nacelleGeo.rotateX(Math.PI / 2);

  const nacL = new THREE.Mesh(nacelleGeo, darkTrimMat);
  nacL.position.set(-2.15, 0.05, 2.9);
  group.add(nacL);

  const nacR = new THREE.Mesh(nacelleGeo, darkTrimMat);
  nacR.position.set(2.15, 0.05, 2.9);
  group.add(nacR);

  // Glowing Thruster Cones
  const coneGeo = new THREE.ConeGeometry(0.55, 2.4, 14);
  coneGeo.rotateX(Math.PI / 2);
  coneGeo.translate(0, 0, 1.2);

  const thrusterLeft = new THREE.Mesh(coneGeo, thrusterMat);
  thrusterLeft.position.set(-2.15, 0.05, 4.95);
  group.add(thrusterLeft);

  const thrusterRight = new THREE.Mesh(coneGeo, thrusterMat);
  thrusterRight.position.set(2.15, 0.05, 4.95);
  group.add(thrusterRight);

  const thrusterGlowLeft = new THREE.PointLight(0x38bdf8, 2.5, 22);
  thrusterGlowLeft.position.set(0, 0.2, 6.2);
  group.add(thrusterGlowLeft);

  // 6. Dorsal spine & scanner dish
  const spine = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 5.2), darkTrimMat);
  spine.position.set(0, 1.1, 1.1);
  group.add(spine);

  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.2, 0.3, 14), accentMat);
  dish.position.set(0, 1.5, 1.6);
  group.add(dish);

  // 7. Side Airlock Hatch
  const airlock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.35, 1.1), accentMat);
  airlock.position.set(1.82, -0.05, 1.8);
  group.add(airlock);

  const airlockWorldMarker = new THREE.Object3D();
  airlockWorldMarker.position.set(3.2, 0, 1.8);
  group.add(airlockWorldMarker);

  // 8. Landing struts
  const strutGeo = new THREE.CylinderGeometry(0.12, 0.16, 1.3, 8);
  const footGeo = new THREE.CylinderGeometry(0.45, 0.55, 0.14, 10);
  const strutPositions: [number, number, number][] = [
    [-1.7, -1.2, -2.5],
    [1.7, -1.2, -2.5],
    [-2.2, -1.2, 3.0],
    [2.2, -1.2, 3.0],
  ];
  for (const [sx, sy, sz] of strutPositions) {
    const strut = new THREE.Mesh(strutGeo, darkTrimMat);
    strut.position.set(sx, sy, sz);
    group.add(strut);
    const foot = new THREE.Mesh(footGeo, accentMat);
    foot.position.set(sx, sy - 0.65, sz);
    group.add(foot);
  }

  // 9. Ship Size Expansion Modules (unlocked via Ship Hull Expansion Tiers 1..3)
  const pod1 = new THREE.Group();
  const sponsonGeo = new THREE.BoxGeometry(1.1, 1.2, 5.4);
  const sponsonL = new THREE.Mesh(sponsonGeo, hullMat);
  sponsonL.position.set(-2.35, -0.15, 0.2);
  pod1.add(sponsonL);
  const sponsonR = new THREE.Mesh(sponsonGeo, hullMat);
  sponsonR.position.set(2.35, -0.15, 0.2);
  pod1.add(sponsonR);
  pod1.visible = false;
  group.add(pod1);

  const pod2 = new THREE.Group();
  const auxNacGeo = new THREE.CylinderGeometry(0.45, 0.56, 3.6, 12);
  auxNacGeo.rotateX(Math.PI / 2);
  const auxL = new THREE.Mesh(auxNacGeo, darkTrimMat);
  auxL.position.set(-4.2, -0.1, 2.2);
  pod2.add(auxL);
  const auxR = new THREE.Mesh(auxNacGeo, darkTrimMat);
  auxR.position.set(4.2, -0.1, 2.2);
  pod2.add(auxR);
  const auxGlowGeo = new THREE.ConeGeometry(0.38, 1.6, 10);
  auxGlowGeo.rotateX(Math.PI / 2);
  auxGlowGeo.translate(0, 0, 0.8);
  const auxGlowL = new THREE.Mesh(auxGlowGeo, thrusterMat);
  auxGlowL.position.set(-4.2, -0.1, 4.0);
  pod2.add(auxGlowL);
  const auxGlowR = new THREE.Mesh(auxGlowGeo, thrusterMat);
  auxGlowR.position.set(4.2, -0.1, 4.0);
  pod2.add(auxGlowR);
  pod2.visible = false;
  group.add(pod2);

  const pod3 = new THREE.Group();
  const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 4.6), hullMat);
  upperDeck.position.set(0, 1.25, 0.8);
  pod3.add(upperDeck);
  const shieldFinGeo = new THREE.BoxGeometry(0.24, 0.45, 3.4);
  const shieldFinL = new THREE.Mesh(shieldFinGeo, accentMat);
  shieldFinL.position.set(-2.1, 0.35, -3.4);
  shieldFinL.rotation.y = 0.18;
  pod3.add(shieldFinL);
  const shieldFinR = new THREE.Mesh(shieldFinGeo, accentMat);
  shieldFinR.position.set(2.1, 0.35, -3.4);
  shieldFinR.rotation.y = -0.18;
  pod3.add(shieldFinR);
  pod3.visible = false;
  group.add(pod3);

  return {
    group,
    thrusterLeft,
    thrusterRight,
    thrusterGlowLeft,
    hullMeshes: [hull, nose, rightWing, leftWing, sponsonL, sponsonR, upperDeck],
    airlockWorldMarker,
    upgradePods: [pod1, pod2, pod3],
  };
}

export function buildSpaceshipInterior(isSoftwareGl: boolean, maxAnisotropy: number): SpaceshipInteriorRefs {
  const group = new THREE.Group();
  const deckTex = createDeckGridTexture(maxAnisotropy);
  const hullTex = createHullPanelTexture(maxAnisotropy);

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    map: deckTex,
    roughness: 0.65,
    metalness: 0.45,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    map: hullTex,
    roughness: 0.45,
    metalness: 0.65,
  });
  const consoleMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.35,
    metalness: 0.8,
  });
  const screenGlowMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
  });
  const amberGlowMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
  });
  const greenGlowMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    roughness: 0.05,
    metalness: 0.05,
    transmission: isSoftwareGl ? 0 : 0.88,
    transparent: true,
    opacity: isSoftwareGl ? 0.16 : 0.25,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Floor (length 11m, width 5m)
  const floor = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.2, 11.2), floorMat);
  floor.position.set(0, -1.1, 0.4);
  floor.receiveShadow = true;
  group.add(floor);

  // Ceiling spine (leaves front cockpit open above console for panoramic star view!)
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.2, 7.6), wallMat);
  ceiling.position.set(0, 1.9, 2.2);
  group.add(ceiling);

  // Lower side walls + upper window frames
  const sideWallGeo = new THREE.BoxGeometry(0.22, 1.25, 11.2);
  const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
  leftWall.position.set(-2.5, -0.45, 0.4);
  group.add(leftWall);

  const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
  rightWall.position.set(2.5, -0.45, 0.4);
  group.add(rightWall);

  // Rear bulkhead wall with Airlock hatch
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.0, 0.25), wallMat);
  rearWall.position.set(0, 0.4, 5.9);
  group.add(rearWall);

  // Airlock Door Frame
  const airlockDoor = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 0.18), consoleMat);
  airlockDoor.position.set(0, 0.05, 5.72);
  group.add(airlockDoor);
  const airlockStrip = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 0.22), amberGlowMat);
  airlockStrip.position.set(0, 1.2, 5.72);
  group.add(airlockStrip);

  // Structural ribs along cabin
  for (let z = -1.2; z <= 4.8; z += 2.0) {
    const ribL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.0, 0.22), consoleMat);
    ribL.position.set(-2.45, 0.4, z);
    group.add(ribL);
    const ribR = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.0, 0.22), consoleMat);
    ribR.position.set(2.45, 0.4, z);
    group.add(ribR);
  }

  // Side windows (transparent glass showing outside universe)
  const sideGlassGeo = new THREE.PlaneGeometry(7.2, 1.65);
  const glassL = new THREE.Mesh(sideGlassGeo, glassMat);
  glassL.rotation.y = Math.PI / 2;
  glassL.position.set(-2.48, 0.98, 2.2);
  group.add(glassL);

  const glassR = new THREE.Mesh(sideGlassGeo, glassMat);
  glassR.rotation.y = -Math.PI / 2;
  glassR.position.set(2.48, 0.98, 2.2);
  group.add(glassR);

  // Front Panoramic Cockpit Canopy (angled glass & nose)
  const frontSlopeGlass = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 3.2), glassMat);
  frontSlopeGlass.position.set(0, 1.0, -3.5);
  frontSlopeGlass.rotation.x = -Math.PI / 3.2;
  group.add(frontSlopeGlass);

  const frontNosePanel = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.2, 0.8), wallMat);
  frontNosePanel.position.set(0, -0.5, -5.1);
  group.add(frontNosePanel);

  // Cockpit Pilot Chair & Flight Console
  const consoleDesk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.85, 0.9), consoleMat);
  consoleDesk.position.set(0, -0.58, -4.35);
  group.add(consoleDesk);

  const navDisplay = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.48), screenGlowMat);
  navDisplay.position.set(0, 0.02, -4.2);
  navDisplay.rotation.x = -0.55;
  group.add(navDisplay);

  const pilotSeatBase = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.5, 0.8), consoleMat);
  pilotSeatBase.position.set(0, -0.75, -3.1);
  group.add(pilotSeatBase);
  const pilotSeatBack = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.1, 0.2), consoleMat);
  pilotSeatBack.position.set(0, -0.15, -2.75);
  group.add(pilotSeatBack);

  // Crafting Table (Port side, z = -0.2)
  const craftBase = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.95, 2.1), consoleMat);
  craftBase.position.set(-1.75, -0.52, -0.2);
  group.add(craftBase);

  const craftTop = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 1.8), new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.6,
  }));
  craftTop.position.set(-1.75, -0.02, -0.2);
  group.add(craftTop);

  const holoEmitter = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true })
  );
  holoEmitter.position.set(-1.75, 0.42, -0.2);
  group.add(holoEmitter);

  // Cargo Storage Locker (Starboard side, z = -0.2)
  const storageBody = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.1, 2.3), wallMat);
  storageBody.position.set(1.85, 0.05, -0.2);
  group.add(storageBody);
  const storageStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 1.8), amberGlowMat);
  storageStrip.position.set(1.25, 0.1, -0.2);
  group.add(storageStrip);

  // Oxygen Recharge Unit (Port Aft, z = 2.8)
  const o2TankL = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 1.8, 12), consoleMat);
  o2TankL.position.set(-1.9, 0.0, 2.6);
  group.add(o2TankL);
  const o2TankR = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 1.8, 12), consoleMat);
  o2TankR.position.set(-1.9, 0.0, 3.25);
  group.add(o2TankR);
  const o2Ring = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.2, 1.0), greenGlowMat);
  o2Ring.position.set(-1.7, 0.2, 2.92);
  group.add(o2Ring);

  // Warm overhead cabin lights
  const cabinLight1 = new THREE.PointLight(0xe0f2fe, 2.4, 14);
  cabinLight1.position.set(0, 1.45, -1.5);
  group.add(cabinLight1);

  const cabinLight2 = new THREE.PointLight(0xfef3c7, 2.0, 14);
  cabinLight2.position.set(0, 1.45, 3.2);
  group.add(cabinLight2);

  return {
    group,
    pilotStation: new THREE.Vector3(0, 0, -3.1),
    craftingStation: new THREE.Vector3(-1.35, 0, -0.2),
    storageStation: new THREE.Vector3(1.25, 0, -0.2),
    oxygenStation: new THREE.Vector3(-1.45, 0, 2.9),
    airlockStation: new THREE.Vector3(0, 0, 4.9),
    holoEmitter,
  };
}

export function buildAstronautModel(): THREE.Group {
  const group = new THREE.Group();
  const suitMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.2 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.12, metalness: 0.92 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35, metalness: 0.4 });

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.85, 0.44), suitMat);
  torso.position.y = 0.95;
  group.add(torso);

  // Jetpack backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.72, 0.3), packMat);
  pack.position.set(0, 0.98, 0.32);
  group.add(pack);

  // Helmet + Visor
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), suitMat);
  helmet.position.y = 1.6;
  group.add(helmet);

  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12, 0, Math.PI, 0, Math.PI * 0.75), visorMat);
  visor.rotation.y = Math.PI;
  visor.position.set(0, 1.6, -0.08);
  group.add(visor);

  // Limbs
  const limbGeo = new THREE.CapsuleGeometry(0.11, 0.46, 4, 8);
  const leftArm = new THREE.Mesh(limbGeo, suitMat);
  leftArm.position.set(-0.46, 0.96, 0);
  group.add(leftArm);

  const rightArm = new THREE.Mesh(limbGeo, suitMat);
  rightArm.position.set(0.46, 0.96, -0.14);
  rightArm.rotation.x = 0.65;
  group.add(rightArm);

  const leftLeg = new THREE.Mesh(limbGeo, suitMat);
  leftLeg.position.set(-0.2, 0.32, 0);
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(limbGeo, suitMat);
  rightLeg.position.set(0.2, 0.32, 0);
  group.add(rightLeg);

  // Chest control strip
  const chestPad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.06), accentMat);
  chestPad.position.set(0, 1.05, -0.24);
  group.add(chestPad);

  return group;
}

export function buildHeldToolViewmodel(): {
  group: THREE.Group;
  tip: THREE.Object3D;
  rodTip: THREE.Object3D;
  rodMesh: THREE.Group;
  accentMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.75 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.85 });
  const accentMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.42), bodyMat);
  group.add(body);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.05, 0.32, 10), barrelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, -0.32);
  group.add(barrel);

  const accentMesh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.28), accentMat);
  accentMesh.position.set(0, 0.08, -0.05);
  group.add(accentMesh);

  const tip = new THREE.Object3D();
  tip.position.set(0, 0.02, -0.5);
  group.add(tip);

  // Fishing Rod extension (visible when Fishing Rod tool is selected)
  const rodMesh = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.45, metalness: 0.35 });
  const reelMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25, metalness: 0.8 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 1.55, 8), poleMat);
  pole.rotation.x = Math.PI * 0.34;
  pole.position.set(0, 0.4, -0.78);
  rodMesh.add(pole);

  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.07, 10), reelMat);
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0.05, 0.08, -0.22);
  rodMesh.add(reel);

  const rodTip = new THREE.Object3D();
  rodTip.position.set(0, 0.78, -1.46);
  rodMesh.add(rodTip);
  rodMesh.visible = false;
  group.add(rodMesh);

  group.position.set(0.32, -0.26, -0.52);
  return { group, tip, rodTip, rodMesh, accentMesh };
}

export function buildPlanetMesh(data: PlanetData, maxAnisotropy: number): PlanetMeshRefs {
  const group = new THREE.Group();
  group.position.set(...data.position);

  const tex = createPlanetTexture(data.biome, data.colorPrimary, data.colorSecondary, data.seed, maxAnisotropy);
  const surfaceGeo = new THREE.SphereGeometry(data.radius, 48, 36);
  const surfaceMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: data.biome === 'ocean' || data.biome === 'ice' ? 0.32 : 0.78,
    metalness: data.biome === 'lava' ? 0.25 : 0.08,
    emissive: data.biome === 'lava' ? new THREE.Color('#7c2d12') : new THREE.Color('#000000'),
    emissiveIntensity: data.biome === 'lava' ? 0.35 : 0,
  });
  const surfaceMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
  surfaceMesh.receiveShadow = true;
  surfaceMesh.castShadow = true;
  surfaceMesh.userData.grappleable = true;
  surfaceMesh.userData.label = data.name;
  group.add(surfaceMesh);

  // Atmosphere rim shell
  const atmoGeo = new THREE.SphereGeometry(data.radius * 1.09, 36, 26);
  const atmoMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(data.atmosphereColor),
    transparent: true,
    opacity: 0.18,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const atmosphereMesh = new THREE.Mesh(atmoGeo, atmoMat);
  group.add(atmosphereMesh);

  if (data.hasRings) {
    const ringGeo = new THREE.RingGeometry(data.radius * 1.38, data.radius * 2.1, 64);
    ringGeo.rotateX(Math.PI / 2.4);
    const ringMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(data.atmosphereColor),
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.6,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    group.add(ring);
  }

  // Orbiting Moons
  const moons: PlanetMeshRefs['moons'] = [];
  for (const m of data.moons) {
    const moonGeo = new THREE.IcosahedronGeometry(m.radius, 2);
    const moonMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(m.color),
      roughness: 0.85,
      metalness: 0.1,
    });
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    moonMesh.position.set(Math.cos(m.orbitPhase) * m.orbitDistance, 0, Math.sin(m.orbitPhase) * m.orbitDistance);
    moonMesh.userData.grappleable = true;
    moonMesh.userData.label = m.name;
    group.add(moonMesh);
    moons.push({
      mesh: moonMesh,
      orbitDistance: m.orbitDistance,
      orbitSpeed: m.orbitSpeed,
      orbitPhase: m.orbitPhase,
    });
  }

  return { group, surfaceMesh, atmosphereMesh, moons, data };
}

export function buildSpaceStation(data: StationData, maxAnisotropy: number): StationRefs {
  const group = new THREE.Group();
  group.position.set(...data.position);

  const hullTex = createHullPanelTexture(maxAnisotropy);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    map: hullTex,
    roughness: 0.35,
    metalness: 0.78,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.22,
    metalness: 0.85,
  });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  // Central spindle
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 26, 12), bodyMat);
  spire.userData.grappleable = true;
  spire.userData.label = data.name;
  group.add(spire);

  // Rotating habitat ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(13.5, 1.85, 12, 36), bodyMat);
  ring.rotation.x = Math.PI / 2;
  ring.userData.grappleable = true;
  ring.userData.label = data.name;
  group.add(ring);

  // 4 Spokes
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 25, 8), bodyMat);
    spoke.rotation.z = Math.PI / 2;
    spoke.rotation.y = angle;
    group.add(spoke);
  }

  // Solar Wings
  const wingGeo = new THREE.BoxGeometry(16, 0.16, 4.5);
  const w1 = new THREE.Mesh(wingGeo, solarMat);
  w1.position.set(12, 9, 0);
  group.add(w1);
  const w2 = new THREE.Mesh(wingGeo, solarMat);
  w2.position.set(-12, 9, 0);
  group.add(w2);

  // Docking ring beacon
  const beacon = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.22, 8, 24), beaconMat);
  beacon.rotation.x = Math.PI / 2;
  beacon.position.y = -13.2;
  group.add(beacon);

  const glowSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createRadialGlowTexture('rgba(56,189,248,0.85)', 'rgba(56,189,248,0)'),
      transparent: true,
      depthWrite: false,
    })
  );
  glowSprite.scale.set(14, 14, 1);
  glowSprite.position.y = 14;
  group.add(glowSprite);

  return { group, ring, data };
}

export function buildPlanetSurface(planet: PlanetData, maxAnisotropy: number): PlanetSurfaceRefs {
  const group = new THREE.Group();
  const cfg = BIOME_CONFIG[planet.biome];
  const rng = mulberry32(planet.seed + 999);

  const hasIslandWater =
    planet.biome === 'ocean' ||
    planet.biome === 'forest' ||
    (planet.biome === 'alien' && planet.seed % 2 === 0);
  const waterLevel = hasIslandWater ? (planet.biome === 'ocean' ? -1.1 : -1.55) : null;

  // Underground cavern geometry bounds:
  // Ramp entrance: x in [-13, 13], z from -24 down to -62 (slopes smoothly from surface 0m down to -22m)
  // Deep cavern chamber: x in [-48, 48], z in [-62, -146], floor around y = -22, ceiling around y = -5
  const surfaceHeightAt = (x: number, z: number): number => {
    const distFromPad = Math.hypot(x, z);
    const padBlend = THREE.MathUtils.smoothstep(distFromPad, 16, 38);
    const wave1 = Math.sin(x * 0.036 + planet.seed) * Math.cos(z * 0.036 - planet.seed) * 8.5;
    const wave2 = Math.sin(x * 0.11 - z * 0.08) * 3.0;
    const ridge = Math.abs(Math.sin((x + z) * 0.02)) * (planet.biome === 'desert' ? 12 : 8);

    let basin = 0;
    if (planet.biome === 'ocean') {
      basin = -2.25;
    } else if (hasIslandWater) {
      // Carve natural water lagoons & island channels around elevated islands
      const lagoonWave =
        -Math.sin(x * 0.029 + planet.seed * 0.37) * Math.cos(z * 0.029 - planet.seed * 0.71);
      const lagoonFactor = THREE.MathUtils.smoothstep(lagoonWave, 0.08, 0.52);
      basin = -7.2 * lagoonFactor;
    }
    let base = (wave1 + wave2 + ridge + basin) * padBlend;

    // Carve smooth downward mine entrance shaft along x in [-15, 15], z in [-24, -64]
    if (z <= -22 && z >= -66 && Math.abs(x) <= 16) {
      const zProgress = THREE.MathUtils.clamp((-22 - z) / 38, 0, 1); // 0 at z=-22, 1 at z=-60
      const xFade = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 9, 16);
      const rampTarget = -22 * THREE.MathUtils.smoothstep(zProgress, 0, 1);
      // After z=-60, terrain slopes back up to form the mountain roof over the deep cavern!
      if (z < -60) {
        const roofRise = THREE.MathUtils.smoothstep(-z, 60, 72);
        const roofHeight = THREE.MathUtils.lerp(rampTarget, Math.max(base, 7), roofRise);
        base = THREE.MathUtils.lerp(base, roofHeight, xFade);
      } else {
        base = THREE.MathUtils.lerp(base, rampTarget, xFade);
      }
    }

    // Ensure mountain ridge over the deep cavern (z in [-66, -150], |x| < 54) stays high above the cave ceiling
    if (z < -64 && z > -152 && Math.abs(x) < 54) {
      base = Math.max(base, 5.5 + Math.sin(x * 0.08) * 2.5);
    }

    return base;
  };

  const caveFloorAt = (x: number, z: number): number => {
    const n = Math.sin(x * 0.14 + planet.seed) * Math.cos(z * 0.12) * 1.4;
    const pit = Math.sin(x * 0.05) * Math.cos((z + 100) * 0.05) * 2.2;
    return -22 + n + pit;
  };

  const isInDeepCavernFootprint = (x: number, z: number): boolean => {
    return z <= -58 && z >= -146 && Math.abs(x) <= 48;
  };

  const isUndergroundAt = (x: number, y: number, z: number): boolean => {
    if (y >= -5) return false;
    if (isInDeepCavernFootprint(x, z)) return true;
    // Also consider inside shaft when deep below surface
    return z <= -32 && z >= -62 && Math.abs(x) <= 15 && y < -4;
  };

  const heightAt = (x: number, z: number, currentY = 10): number => {
    if (currentY < -5 && isInDeepCavernFootprint(x, z)) {
      return caveFloorAt(x, z);
    }
    return surfaceHeightAt(x, z);
  };

  const ceilingAt = (x: number, z: number): number | null => {
    if (isInDeepCavernFootprint(x, z)) {
      return -5.5 + Math.sin(x * 0.12) * Math.cos(z * 0.1) * 1.5;
    }
    return null;
  };

  const clampCaveBounds = (pos: THREE.Vector3) => {
    if (pos.y < -5.5 && pos.z < -58) {
      pos.x = THREE.MathUtils.clamp(pos.x, -46, 46);
      pos.z = THREE.MathUtils.clamp(pos.z, -143, 180);
      // Narrow back into the entrance ramp near z = -60
      if (pos.z > -63 && pos.z < -54 && Math.abs(pos.x) > 12) {
        pos.z = -63;
      }
    }
  };

  // 1. Larger Planetary Surface Mesh (380x380m)
  const size = 380;
  const segs = 96;
  const terrainGeo = new THREE.PlaneGeometry(size, size, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cPrimary = new THREE.Color(cfg.groundPrimary);
  const cSecondary = new THREE.Color(cfg.groundSecondary);
  const cShore = new THREE.Color(planet.biome === 'alien' ? '#5eead4' : '#d6c391');
  const cCaveRock = new THREE.Color(planet.biome === 'ice' ? '#3b82f6' : '#3f3f46');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = surfaceHeightAt(vx, vz);
    posAttr.setY(i, vy);

    const inMineShaft = Math.abs(vx) < 18 && vz < -20 && vz > -66;
    if (vy < -3 && inMineShaft) {
      tmpColor.copy(cCaveRock);
    } else if (waterLevel !== null && vy >= waterLevel - 1.8 && vy <= waterLevel + 0.9 && !inMineShaft) {
      const shoreT = THREE.MathUtils.clamp((vy - (waterLevel - 1.8)) / 2.7, 0, 1);
      tmpColor.copy(cShore).lerp(cPrimary, shoreT * 0.45);
    } else if (vy < -3) {
      tmpColor.copy(cShore).multiplyScalar(0.7);
    } else {
      const t = THREE.MathUtils.clamp((vy + 5) / 18, 0, 1);
      tmpColor.copy(cPrimary).lerp(cSecondary, t);
    }
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: planet.biome === 'ice' ? 0.35 : 0.85,
    metalness: planet.biome === 'lava' ? 0.2 : 0.05,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.userData.grappleable = true;
  terrainMesh.userData.label = `${planet.name} Surface`;
  group.add(terrainMesh);

  // 2. Underground Subterranean Cavern Floor, Ceiling, & Walls
  const caveW = 98;
  const caveD = 90;
  const caveFloorGeo = new THREE.PlaneGeometry(caveW, caveD, 36, 36);
  caveFloorGeo.rotateX(-Math.PI / 2);
  const cfAttr = caveFloorGeo.attributes.position;
  for (let i = 0; i < cfAttr.count; i++) {
    const cx = cfAttr.getX(i);
    const cz = cfAttr.getZ(i) - 104; // centered at z = -104 (covers -59 to -149)
    cfAttr.setY(i, caveFloorAt(cx, cz));
  }
  caveFloorGeo.computeVertexNormals();

  const caveRockMat = new THREE.MeshStandardMaterial({
    color: planet.biome === 'ice' ? 0x1e3a5f : planet.biome === 'alien' ? 0x2e1065 : 0x27272a,
    roughness: 0.88,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });
  const caveFloor = new THREE.Mesh(caveFloorGeo, caveRockMat);
  caveFloor.position.set(0, 0, -104);
  caveFloor.receiveShadow = true;
  caveFloor.userData.grappleable = true;
  caveFloor.userData.label = 'Underground Cavern Floor';
  group.add(caveFloor);

  // Cavern Ceiling (undulating rocky dome at y ~ -4.5)
  const caveCeilGeo = new THREE.PlaneGeometry(caveW, caveD, 30, 30);
  caveCeilGeo.rotateX(Math.PI / 2);
  const ccAttr = caveCeilGeo.attributes.position;
  for (let i = 0; i < ccAttr.count; i++) {
    const cx = ccAttr.getX(i);
    const cz = ccAttr.getZ(i) - 104;
    const cy = -4.5 + Math.sin(cx * 0.12) * Math.cos(cz * 0.1) * 1.5;
    ccAttr.setY(i, cy);
  }
  caveCeilGeo.computeVertexNormals();
  const caveCeiling = new THREE.Mesh(caveCeilGeo, caveRockMat);
  caveCeiling.position.set(0, 0, -104);
  caveCeiling.userData.grappleable = true;
  caveCeiling.userData.label = 'Cavern Ceiling';
  group.add(caveCeiling);

  // Cavern Side & Back Walls
  const wallBack = new THREE.Mesh(new THREE.BoxGeometry(caveW + 4, 24, 3), caveRockMat);
  wallBack.position.set(0, -14, -148);
  group.add(wallBack);

  const wallLeft = new THREE.Mesh(new THREE.BoxGeometry(3, 24, caveD + 4), caveRockMat);
  wallLeft.position.set(-49, -14, -104);
  group.add(wallLeft);

  const wallRight = new THREE.Mesh(new THREE.BoxGeometry(3, 24, caveD + 4), caveRockMat);
  wallRight.position.set(49, -14, -104);
  group.add(wallRight);

  // Front cavern portal walls flanking the entrance ramp (leaving x in [-13, 13] open!)
  const wallFrontL = new THREE.Mesh(new THREE.BoxGeometry(36, 24, 4), caveRockMat);
  wallFrontL.position.set(-31, -14, -59);
  group.add(wallFrontL);

  const wallFrontR = new THREE.Mesh(new THREE.BoxGeometry(36, 24, 4), caveRockMat);
  wallFrontR.position.set(31, -14, -59);
  group.add(wallFrontR);

  // Warm Miner Floodlights inside the underground cavern so crystals sparkle!
  const caveLight1 = new THREE.PointLight(0x38bdf8, 45, 75, 1.4);
  caveLight1.position.set(0, -10, -82);
  group.add(caveLight1);

  const caveLight2 = new THREE.PointLight(
    planet.biome === 'lava' ? 0xf97316 : planet.biome === 'alien' ? 0xc084fc : 0x2dd4bf,
    50,
    85,
    1.4
  );
  caveLight2.position.set(0, -10, -122);
  group.add(caveLight2);

  // Cave Entrance Guide Beacons on surface
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const beaconPostMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.7 });
  for (const bx of [-11, 11]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 4.2, 8), beaconPostMat);
    post.position.set(bx, surfaceHeightAt(bx, -25) + 2.0, -25);
    group.add(post);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), beaconMat);
    bulb.position.set(bx, surfaceHeightAt(bx, -25) + 4.3, -25);
    group.add(bulb);
  }

  // Island Water Lagoons / Ocean or Lava Lake Plane (cut away cleanly around mine shaft!)
  if (waterLevel !== null || planet.biome === 'lava') {
    const liquidGeo = new THREE.PlaneGeometry(size * 1.08, size * 1.08, 52, 52);
    liquidGeo.rotateX(-Math.PI / 2);
    const targetY = waterLevel !== null ? waterLevel : -1.8;
    const lAttr = liquidGeo.attributes.position;
    for (let i = 0; i < lAttr.count; i++) {
      const lx = lAttr.getX(i);
      const lz = lAttr.getZ(i);
      if (Math.abs(lx) < 17.5 && lz < -19 && lz > -68) {
        lAttr.setY(i, -32);
      } else {
        lAttr.setY(i, targetY);
      }
    }
    liquidGeo.computeVertexNormals();

    const isLava = planet.biome === 'lava' && waterLevel === null;
    const liquidMat = new THREE.MeshStandardMaterial({
      color: isLava ? 0xea580c : planet.biome === 'alien' ? 0x06b6d4 : 0x0284c7,
      emissive: isLava ? 0xdc2626 : 0x0369a1,
      emissiveIntensity: isLava ? 0.85 : 0.16,
      roughness: isLava ? 0.4 : 0.14,
      metalness: 0.25,
      transparent: !isLava,
      opacity: isLava ? 1 : 0.74,
    });
    const liquid = new THREE.Mesh(liquidGeo, liquidMat);
    liquid.userData.isWater = !isLava;
    group.add(liquid);
  }

  // Landing Pad Beacon Ring
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    map: createDeckGridTexture(maxAnisotropy),
    roughness: 0.6,
    metalness: 0.5,
  });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(11, 12, 0.3, 24), padMat);
  pad.position.set(0, 0.05, 0);
  pad.receiveShadow = true;
  group.add(pad);

  const grappleTargets: THREE.Object3D[] = [terrainMesh, caveFloor, caveCeiling];
  const mineables: MineableNode[] = [];

  // Underground Ceiling Stalactites (grappleable for swinging inside the cavern!)
  for (let s = 0; s < 14; s++) {
    const sx = (rng() - 0.5) * 78;
    const sz = -66 - rng() * 72;
    const len = 3.5 + rng() * 4.5;
    const stal = new THREE.Mesh(new THREE.ConeGeometry(0.9 + rng() * 0.8, len, 6), caveRockMat);
    stal.rotation.x = Math.PI;
    stal.position.set(sx, -4.5 - len * 0.42, sz);
    stal.userData.grappleable = true;
    stal.userData.label = 'Cavern Stalactite';
    group.add(stal);
    grappleTargets.push(stal);
  }

  // Surface Stone Archways (for climbing & grappling on the surface)
  const archRockMat = new THREE.MeshStandardMaterial({
    color: planet.biome === 'ice' ? 0x93c5fd : planet.biome === 'lava' ? 0x27272a : 0x57534e,
    roughness: 0.82,
    metalness: 0.12,
  });
  for (let c = 0; c < 3; c++) {
    const angle = c * 2.1 + 0.4;
    const dist = 56 + c * 26;
    const cx = Math.cos(angle) * dist;
    const cz = Math.sin(angle) * dist;
    if (cz < -18 && Math.abs(cx) < 24) continue;
    const cy = surfaceHeightAt(cx, cz);

    const arch = new THREE.Mesh(new THREE.TorusGeometry(8.5, 2.6, 8, 16, Math.PI), archRockMat);
    arch.position.set(cx, cy, cz);
    arch.rotation.y = angle + Math.PI / 2;
    arch.scale.set(1.2, 1.1, 2.0);
    arch.userData.grappleable = true;
    arch.userData.label = 'Surface Rock Arch';
    group.add(arch);
    grappleTargets.push(arch);
  }

  // Alien Plants / Flora across the expanded surface
  const floraCount = planet.biome === 'desert' ? 28 : 54;
  const stemMat = new THREE.MeshStandardMaterial({
    color: planet.biome === 'alien' ? 0x6d28d9 : planet.biome === 'lava' ? 0x44403c : 0x5c4033,
    roughness: 0.85,
  });
  const crownMat = new THREE.MeshStandardMaterial({
    color:
      planet.biome === 'forest'
        ? 0x22c55e
        : planet.biome === 'alien'
        ? 0x2dd4bf
        : planet.biome === 'ice'
        ? 0xbae6fd
        : planet.biome === 'ocean'
        ? 0x34d399
        : 0xd97706,
    emissive: planet.biome === 'alien' ? 0x0d9488 : 0x000000,
    emissiveIntensity: planet.biome === 'alien' ? 0.55 : 0,
    roughness: 0.65,
  });

  for (let i = 0; i < floraCount; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = 24 + rng() * 140;
    const fx = Math.cos(angle) * dist;
    const fz = Math.sin(angle) * dist;
    if (fz <= -20 && fz >= -70 && Math.abs(fx) <= 20) continue; // Keep mine entrance clear
    const fy = surfaceHeightAt(fx, fz);
    if (waterLevel !== null && fy < waterLevel + 0.35) continue;

    const plant = new THREE.Group();
    plant.position.set(fx, fy, fz);
    const scale = 0.8 + rng() * 1.4;

    if (planet.biome === 'alien') {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, 4.8 * scale, 7), stemMat);
      stalk.position.y = 2.4 * scale;
      plant.add(stalk);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1.6 * scale, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), crownMat);
      cap.position.y = 4.6 * scale;
      plant.add(cap);
    } else if (planet.biome === 'desert' || planet.biome === 'lava') {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(1.0 * scale, 5.2 * scale, 6), stemMat);
      spire.position.y = 2.6 * scale;
      plant.add(spire);
    } else {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 3.4 * scale, 7), stemMat);
      trunk.position.y = 1.7 * scale;
      plant.add(trunk);
      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(2.0 * scale, 0), crownMat);
      canopy.position.y = 3.9 * scale;
      plant.add(canopy);
    }
    group.add(plant);
  }

  // ALL Planetary Mineable Material Veins & Crystal Nodes placed UNDERGROUND inside the cavern!
  for (let i = 0; i < 22; i++) {
    const rx = (rng() - 0.5) * 80;
    const rz = -64 - rng() * 76;
    const ry = caveFloorAt(rx, rz);

    const isRare = i % 4 === 0;
    const matId: MaterialId = isRare
      ? planet.rareResource
      : planet.resources[i % planet.resources.length];

    const col =
      matId === 'crystal'
        ? 0x38bdf8
        : matId === 'alien_mineral'
        ? 0xa855f7
        : matId === 'space_energy'
        ? 0xfacc15
        : matId === 'rare_metal'
        ? 0x2dd4bf
        : matId === 'copper'
        ? 0xf97316
        : matId === 'titanium'
        ? 0xcbd5e1
        : 0x94a3b8;

    const geo =
      matId === 'crystal' || matId === 'alien_mineral' || matId === 'space_energy'
        ? new THREE.OctahedronGeometry(1.35, 0)
        : new THREE.DodecahedronGeometry(1.45, 0);

    const nodeMesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: isRare ? 0.65 : 0.35,
        roughness: 0.35,
        metalness: 0.45,
      })
    );
    nodeMesh.position.set(rx, ry + 1.15, rz);
    nodeMesh.rotation.set(rng() * 0.5, rng() * Math.PI, rng() * 0.5);
    nodeMesh.userData.grappleable = true;
    nodeMesh.userData.label = `Underground ${matId.replace('_', ' ')} Vein`;
    group.add(nodeMesh);
    grappleTargets.push(nodeMesh);

    mineables.push({
      id: `underground_node_${i}`,
      mesh: nodeMesh,
      material: matId,
      amount: isRare ? 4 : 2,
      hp: isRare ? 34 : 22,
      maxHp: isRare ? 34 : 22,
      label: `Underground ${matId.replace('_', ' ')} Vein`,
      radius: 1.9,
    });
  }

  // Ancient Monolith Discovery Artifact on surface
  const monoAngle = rng() * Math.PI * 0.8 + 0.5;
  const monoX = Math.cos(monoAngle) * 85;
  const monoZ = Math.sin(monoAngle) * 85;
  const monoY = surfaceHeightAt(monoX, monoZ);

  const monolith = new THREE.Group();
  monolith.position.set(monoX, monoY, monoZ);
  const obelisk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.8, 1.6, 8.5, 4),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.85 })
  );
  obelisk.position.y = 4.25;
  monolith.add(obelisk);
  const ringHalo = new THREE.Mesh(
    new THREE.TorusGeometry(2.3, 0.16, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xa855f7 })
  );
  ringHalo.position.y = 6.0;
  monolith.add(ringHalo);
  group.add(monolith);
  grappleTargets.push(obelisk);

  mineables.push({
    id: 'ancient_monolith',
    mesh: monolith,
    material: planet.rareResource,
    amount: 5,
    hp: 30,
    maxHp: 30,
    isDiscovery: true,
    discovered: false,
    label: 'Ancient Alien Relic',
    radius: 3.2,
  });

  // Forageable Alien Berry / Starfruit Bushes (yield Food for Hunger & Taming Wolves!)
  const forageBushes: ForageBushRef[] = [];
  const bushLeafMat = new THREE.MeshStandardMaterial({
    color: planet.biome === 'alien' ? 0x14b8a6 : planet.biome === 'lava' ? 0x9a3412 : 0x16a34a,
    roughness: 0.75,
  });
  const berryMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });

  for (let b = 0; b < 11; b++) {
    const angle = (b / 11) * Math.PI * 2 + rng() * 0.45;
    const dist = 18 + rng() * 98;
    const bx = Math.cos(angle) * dist;
    const bz = Math.sin(angle) * dist;
    if (bz <= -18 && bz >= -70 && Math.abs(bx) <= 20) continue;
    const by = surfaceHeightAt(bx, bz);
    if (waterLevel !== null && by < waterLevel + 0.35) continue;

    const bushGroup = new THREE.Group();
    bushGroup.position.set(bx, by, bz);

    const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), bushLeafMat);
    mound.scale.set(1.15, 0.78, 1.15);
    mound.position.y = 0.58;
    bushGroup.add(mound);

    const berries: THREE.Mesh[] = [];
    for (let k = 0; k < 5; k++) {
      const ba = (k / 5) * Math.PI * 2;
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), berryMat);
      berry.position.set(Math.cos(ba) * 0.72, 0.65 + (k % 2) * 0.28, Math.sin(ba) * 0.72);
      bushGroup.add(berry);
      berries.push(berry);
    }

    group.add(bushGroup);
    forageBushes.push({
      id: `bush_${b}`,
      group: bushGroup,
      berries,
      harvested: false,
      foodAmount: 2,
      label: 'Starberry Food Bush',
    });
  }

  // Planetary Wildlife: Wolves (tameable with Food), Bears (territorial), Space Deer & Boars
  const animals: PlanetAnimalRef[] = [];
  const spawnSpecs: Array<{ kind: AnimalKind; count: number; minDist: number; maxDist: number }> = [
    { kind: 'wolf', count: 5, minDist: 20, maxDist: 88 },
    { kind: 'bear', count: 4, minDist: 28, maxDist: 105 },
    { kind: 'deer', count: 5, minDist: 22, maxDist: 98 },
    { kind: 'boar', count: 3, minDist: 28, maxDist: 96 },
  ];

  let animalCounter = 0;
  for (const spec of spawnSpecs) {
    for (let k = 0; k < spec.count; k++) {
      const angle = rng() * Math.PI * 2;
      const dist = spec.minDist + rng() * (spec.maxDist - spec.minDist);
      const ax = Math.cos(angle) * dist;
      const az = Math.sin(angle) * dist;
      if (az <= -18 && az >= -72 && Math.abs(ax) <= 22) continue;
      const ay = surfaceHeightAt(ax, az);
      if (waterLevel !== null && ay < waterLevel + 0.35) continue;

      const animal = buildPlanetAnimal(
        `animal_${spec.kind}_${animalCounter++}`,
        spec.kind,
        planet.biome,
        new THREE.Vector3(ax, ay, az),
        rng()
      );
      group.add(animal.group);
      animals.push(animal);
    }
  }

  // Swimming Fish inside island water lagoons & oceans
  const fish: PlanetFishRef[] = [];
  if (waterLevel !== null) {
    let attempts = 0;
    while (fish.length < 18 && attempts < 240) {
      attempts++;
      const angle = rng() * Math.PI * 2;
      const dist = 22 + rng() * 132;
      const fx = Math.cos(angle) * dist;
      const fz = Math.sin(angle) * dist;
      if (Math.abs(fx) < 19 && fz < -18 && fz > -70) continue;
      const bedY = surfaceHeightAt(fx, fz);
      if (bedY < waterLevel - 0.65) {
        const swimY = Math.max(bedY + 0.32, waterLevel - (0.32 + rng() * 0.42));
        const fishRef = buildPlanetFish(
          `fish_${fish.length}`,
          new THREE.Vector3(fx, swimY, fz),
          rng()
        );
        group.add(fishRef.group);
        fish.push(fishRef);
      }
    }
  }

  // Atmospheric Weather Particles
  const pCount = 420;
  const pPos = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = (rng() - 0.5) * 260;
    pPos[i * 3 + 1] = rng() * 40 + 1;
    pPos[i * 3 + 2] = (rng() - 0.5) * 260;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pColor =
    planet.biome === 'lava'
      ? 0xfb923c
      : planet.biome === 'ice'
      ? 0xe0f2fe
      : planet.biome === 'alien'
      ? 0xc084fc
      : 0xbae6fd;
  const particles = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({ color: pColor, size: 0.5, transparent: true, opacity: 0.7 })
  );
  group.add(particles);

  return {
    group,
    heightAt,
    ceilingAt,
    isUndergroundAt,
    clampCaveBounds,
    caveEntrancePos: new THREE.Vector3(0, 1.5, -27),
    waterLevel,
    mineables,
    animals,
    fish,
    forageBushes,
    grappleTargets,
    particles,
    shipLandPosition: new THREE.Vector3(0, 1.85, 0),
  };
}

export function buildPlanetAnimal(
  id: string,
  kind: AnimalKind,
  biome: PlanetBiome,
  spawnPos: THREE.Vector3,
  seedVal = 0.5,
  tamed = false
): PlanetAnimalRef {
  const group = new THREE.Group();
  group.position.copy(spawnPos);

  const legs: THREE.Mesh[] = [];
  const head = new THREE.Group();
  let tail: THREE.Mesh | undefined;
  let collarMesh: THREE.Mesh | undefined;

  if (kind === 'wolf') {
    const furColor = biome === 'ice' ? 0xdbeafe : biome === 'alien' ? 0x64748b : 0x78716c;
    const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.85 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: tamed ? 0x22d3ee : 0xfacc15 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.58, 1.45), furMat);
    body.position.y = 0.78;
    body.castShadow = true;
    group.add(body);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.52, 0.52), bellyMat);
    chest.position.set(0, 0.76, 0.44);
    group.add(chest);

    head.position.set(0, 1.05, 0.8);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.52), furMat);
    head.add(skull);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.36), bellyMat);
    snout.position.set(0, -0.06, 0.34);
    head.add(snout);
    const earGeo = new THREE.ConeGeometry(0.11, 0.24, 4);
    const earL = new THREE.Mesh(earGeo, furMat);
    earL.position.set(-0.15, 0.28, -0.04);
    head.add(earL);
    const earR = new THREE.Mesh(earGeo, furMat);
    earR.position.set(0.15, 0.28, -0.04);
    head.add(earR);
    const eyeGeo = new THREE.SphereGeometry(0.05, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.14, 0.06, 0.26);
    head.add(eyeL);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.14, 0.06, 0.26);
    head.add(eyeR);
    group.add(head);

    collarMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.055, 8, 16),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee })
    );
    collarMesh.position.set(0, 0.92, 0.62);
    collarMesh.visible = tamed;
    group.add(collarMesh);

    tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.65, 6), furMat);
    tail.position.set(0, 0.85, -0.85);
    tail.rotation.x = -Math.PI * 0.35;
    group.add(tail);

    const legGeo = new THREE.BoxGeometry(0.16, 0.56, 0.16);
    const legOffsets: [number, number][] = [
      [-0.22, 0.5],
      [0.22, 0.5],
      [-0.22, -0.5],
      [0.22, -0.5],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = new THREE.Mesh(legGeo, furMat);
      leg.position.set(lx, 0.28, lz);
      group.add(leg);
      legs.push(leg);
    }

    return {
      id,
      kind,
      name: tamed ? 'Tamed Wolf' : 'Wild Wolf',
      group,
      legs,
      head,
      tail,
      collarMesh,
      eyeMeshes: [eyeL, eyeR],
      hp: 45,
      maxHp: 45,
      tamed,
      hostile: false,
      homePos: spawnPos.clone(),
      wanderAngle: seedVal * Math.PI * 2,
      wanderTimer: 1 + seedVal * 3,
      attackCooldown: 0,
      walkPhase: seedVal * 6,
      foodDrop: 2,
    };
  }

  if (kind === 'bear') {
    const bearColor = biome === 'ice' ? 0xf1f5f9 : biome === 'lava' ? 0x292524 : 0x5c3a21;
    const furMat = new THREE.MeshStandardMaterial({ color: bearColor, roughness: 0.9 });
    const snoutMat = new THREE.MeshStandardMaterial({ color: 0xa8a29e, roughness: 0.8 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.15, 2.25), furMat);
    body.position.y = 1.18;
    body.castShadow = true;
    group.add(body);

    const hump = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.45, 0.9), furMat);
    hump.position.set(0, 1.75, 0.45);
    group.add(hump);

    head.position.set(0, 1.48, 1.28);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.74, 0.78), furMat);
    head.add(skull);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.42), snoutMat);
    snout.position.set(0, -0.12, 0.46);
    head.add(snout);
    const earGeo = new THREE.SphereGeometry(0.16, 8, 8);
    const earL = new THREE.Mesh(earGeo, furMat);
    earL.position.set(-0.34, 0.38, -0.05);
    head.add(earL);
    const earR = new THREE.Mesh(earGeo, furMat);
    earR.position.set(0.34, 0.38, -0.05);
    head.add(earR);
    const eyeGeo = new THREE.SphereGeometry(0.07, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.24, 0.1, 0.39);
    head.add(eyeL);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.24, 0.1, 0.39);
    head.add(eyeR);
    group.add(head);

    const legGeo = new THREE.BoxGeometry(0.34, 0.78, 0.34);
    const legOffsets: [number, number][] = [
      [-0.45, 0.75],
      [0.45, 0.75],
      [-0.45, -0.75],
      [0.45, -0.75],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = new THREE.Mesh(legGeo, furMat);
      leg.position.set(lx, 0.39, lz);
      group.add(leg);
      legs.push(leg);
    }

    return {
      id,
      kind,
      name: biome === 'ice' ? 'Cryo Bear' : 'Wild Bear',
      group,
      legs,
      head,
      hp: 85,
      maxHp: 85,
      tamed: false,
      hostile: true,
      homePos: spawnPos.clone(),
      wanderAngle: seedVal * Math.PI * 2,
      wanderTimer: 1 + seedVal * 3,
      attackCooldown: 0,
      walkPhase: seedVal * 6,
      foodDrop: 3,
    };
  }

  if (kind === 'deer') {
    const coatColor = biome === 'alien' ? 0x2dd4bf : 0xb47b4e;
    const coatMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.75 });
    const antlerMat = new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.6 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.62, 1.5), coatMat);
    body.position.y = 1.05;
    group.add(body);

    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.65, 0.3), coatMat);
    neck.position.set(0, 1.42, 0.65);
    neck.rotation.x = 0.25;
    group.add(neck);

    head.position.set(0, 1.72, 0.85);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.56), coatMat);
    head.add(skull);
    const antL = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.55, 6), antlerMat);
    antL.position.set(-0.15, 0.35, -0.08);
    antL.rotation.z = 0.35;
    head.add(antL);
    const antR = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.55, 6), antlerMat);
    antR.position.set(0.15, 0.35, -0.08);
    antR.rotation.z = -0.35;
    head.add(antR);
    group.add(head);

    const legGeo = new THREE.BoxGeometry(0.13, 0.82, 0.13);
    for (const [lx, lz] of [
      [-0.2, 0.55],
      [0.2, 0.55],
      [-0.2, -0.55],
      [0.2, -0.55],
    ] as [number, number][]) {
      const leg = new THREE.Mesh(legGeo, coatMat);
      leg.position.set(lx, 0.41, lz);
      group.add(leg);
      legs.push(leg);
    }

    return {
      id,
      kind,
      name: 'Space Stag',
      group,
      legs,
      head,
      hp: 32,
      maxHp: 32,
      tamed: false,
      hostile: false,
      homePos: spawnPos.clone(),
      wanderAngle: seedVal * Math.PI * 2,
      wanderTimer: 1.5 + seedVal * 2.5,
      attackCooldown: 0,
      walkPhase: seedVal * 6,
      foodDrop: 2,
    };
  }

  // Boar
  const boarMat = new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.88 });
  const tuskMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.68, 1.38), boarMat);
  body.position.y = 0.64;
  group.add(body);

  head.position.set(0, 0.72, 0.78);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.5, 0.48), boarMat);
  head.add(skull);
  const tuskL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 6), tuskMat);
  tuskL.position.set(-0.2, -0.08, 0.28);
  tuskL.rotation.x = Math.PI * 0.4;
  head.add(tuskL);
  const tuskR = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 6), tuskMat);
  tuskR.position.set(0.2, -0.08, 0.28);
  tuskR.rotation.x = Math.PI * 0.4;
  head.add(tuskR);
  group.add(head);

  const legGeo = new THREE.BoxGeometry(0.18, 0.42, 0.18);
  for (const [lx, lz] of [
    [-0.28, 0.45],
    [0.28, 0.45],
    [-0.28, -0.45],
    [0.28, -0.45],
  ] as [number, number][]) {
    const leg = new THREE.Mesh(legGeo, boarMat);
    leg.position.set(lx, 0.21, lz);
    group.add(leg);
    legs.push(leg);
  }

  return {
    id,
    kind: 'boar',
    name: 'Armored Boar',
    group,
    legs,
    head,
    hp: 50,
    maxHp: 50,
    tamed: false,
    hostile: false,
    homePos: spawnPos.clone(),
    wanderAngle: seedVal * Math.PI * 2,
    wanderTimer: 1.5 + seedVal * 3,
    attackCooldown: 0,
    walkPhase: seedVal * 6,
    foodDrop: 3,
  };
}

export function buildPlanetFish(
  id: string,
  spawnPos: THREE.Vector3,
  seedVal = 0.5
): PlanetFishRef {
  const meta = FISH_SPECIES[Math.floor(seedVal * FISH_SPECIES.length) % FISH_SPECIES.length];
  const group = new THREE.Group();
  group.position.copy(spawnPos);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: meta.color,
    emissive: meta.color,
    emissiveIntensity: 0.25,
    roughness: 0.28,
    metalness: 0.2,
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: meta.accentColor,
    emissive: meta.accentColor,
    emissiveIntensity: 0.2,
    roughness: 0.35,
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), bodyMat);
  body.scale.set(0.7, 0.95, 1.85);
  group.add(body);

  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 4), finMat);
  dorsal.position.set(0, 0.24, -0.02);
  dorsal.rotation.x = -0.35;
  group.add(dorsal);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.32, 4), finMat);
  tail.rotation.x = -Math.PI / 2;
  tail.position.set(0, 0, -0.52);
  tail.scale.set(0.35, 1, 1);
  group.add(tail);

  const eyeGeo = new THREE.SphereGeometry(0.04, 6, 6);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.12, 0.06, 0.28);
  group.add(eyeL);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.12, 0.06, 0.28);
  group.add(eyeR);

  return {
    id,
    species: meta.species,
    group,
    tail,
    homePos: spawnPos.clone(),
    swimAngle: seedVal * Math.PI * 2,
    swimTimer: 1.5 + seedVal * 2.5,
    swimPhase: seedVal * 6,
    swimSpeed: 2.1 + seedVal * 1.4,
    foodValue: meta.foodValue,
    creditValue: meta.creditValue,
    rareBonus: meta.rareBonus,
    caught: false,
    respawnTimer: 0,
  };
}


