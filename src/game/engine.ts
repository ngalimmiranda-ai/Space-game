import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from './audio';
import {
  BIOME_CONFIG,
  CRAFT_RECIPES,
  createStarterEquipment,
  createStarterShipStorage,
  createStarterSuitInventory,
  getRecipeCost,
  MATERIALS,
  MATERIAL_ORDER,
} from './constants';
import {
  buildAstronautModel,
  buildHeldToolViewmodel,
  buildPlanetMesh,
  buildPlanetSurface,
  buildSpaceshipExterior,
  buildSpaceshipInterior,
  buildSpaceStation,
  MineableNode,
  PlanetMeshRefs,
  PlanetSurfaceRefs,
  SpaceshipExteriorRefs,
  SpaceshipInteriorRefs,
  StationRefs,
} from './models';
import { createRadialGlowTexture } from './textures';
import {
  CameraMode,
  ContextPrompt,
  CraftableId,
  EquipmentState,
  GameHudState,
  MaterialCounts,
  MaterialId,
  PlanetData,
  PlayerMode,
  ProjectedMarker,
  StationData,
  ToastNotice,
  ToolId,
} from './types';
import {
  generateSector,
  getSectorCoords,
  getSectorKey,
  mulberry32,
} from './universe';

// Pre-allocated math objects for zero-GC render loop
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

interface SpaceAsteroid {
  id: string;
  mesh: THREE.Mesh;
  material: MaterialId;
  hp: number;
  maxHp: number;
  amount: number;
  radius: number;
  rotSpeed: THREE.Vector3;
}

interface FloatingPickup {
  id: string;
  mesh: THREE.Mesh;
  material: MaterialId;
  amount: number;
  collected: boolean;
  bobPhase: number;
}

interface ActiveSectorChunk {
  key: string;
  group: THREE.Group;
  planets: PlanetMeshRefs[];
  stations: StationRefs[];
  asteroids: SpaceAsteroid[];
  pickups: FloatingPickup[];
}

const SAVE_KEY = 'aetheris_space_explorer_save_v2';

interface SavedProgress {
  universeSeed: number;
  suitInventory: MaterialCounts;
  shipStorage: MaterialCounts;
  equipment: EquipmentState;
  discoveredPlanets: PlanetData[];
  shipHull: number;
}

export class SpaceExplorerEngine {
  private container: HTMLElement;
  private onHudUpdate: (state: GameHudState) => void;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private isSoftwareGl = false;
  private maxAnisotropy = 4;

  // Groups separating Orbital Space vs Landed Planet Surface
  private spaceGroup = new THREE.Group();
  private surfaceGroupContainer = new THREE.Group();
  private activeSurface: PlanetSurfaceRefs | null = null;

  // Lighting
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private headlamp!: THREE.PointLight;

  // Player & Ship actors
  private shipExterior!: SpaceshipExteriorRefs;
  private shipInterior!: SpaceshipInteriorRefs;
  private astronautMesh!: THREE.Group;
  private heldTool!: ReturnType<typeof buildHeldToolViewmodel>;

  // Beam & Grapple visual lines
  private laserLine!: THREE.Line;
  private grappleLine!: THREE.Line;
  private scannerRing!: THREE.Mesh;

  // Infinite Starfield & Sector Streaming
  private starField!: THREE.InstancedMesh;
  private starMesh!: THREE.Mesh;
  private activeSectors = new Map<string, ActiveSectorChunk>();
  private currentSector: [number, number, number] = [0, 0, 0];
  private lastStreamedSectorKey = '';

  // Shared asteroid/pickup geometry & materials
  private rockGeoBase = new THREE.DodecahedronGeometry(1, 1);
  private pickupGeo = new THREE.OctahedronGeometry(0.68, 0);
  private asteroidMatPool!: Record<MaterialId, THREE.MeshStandardMaterial>;
  private pickupMatPool!: Record<MaterialId, THREE.MeshStandardMaterial>;

  // Discovered planets cache across infinite sectors
  private universeSeed = 482917;
  private discoveredPlanetMap = new Map<string, PlanetData>();
  private collectedEntityIds = new Set<string>();

  // Flattened references across active streamed sectors
  private planets: PlanetData[] = [];
  private planetMeshes: PlanetMeshRefs[] = [];
  private stations: StationData[] = [];
  private stationRefs: StationRefs[] = [];
  private asteroids: SpaceAsteroid[] = [];
  private pickups: FloatingPickup[] = [];

  // Simulation state
  private started = false;
  private paused = false;
  private activeModal: GameHudState['activeModal'] = 'none';
  private pointerLocked = false;
  private isDraggingMouse = false;

  private mode: PlayerMode = 'pilot';
  private cameraMode: CameraMode = 'first';
  private activeTool: ToolId = 'hand_beam';

  // Physics states
  private shipPos = new THREE.Vector3(0, 8, 28);
  private shipQuat = new THREE.Quaternion();
  private shipVel = new THREE.Vector3();
  private shipAngVel = new THREE.Vector3();
  private shipBoost = 100;
  private shipHull = 100;
  private maxShipHull = 100;

  // Saved orbital ship coordinates when landed on a planet
  private orbitalShipPos = new THREE.Vector3(0, 8, 28);
  private orbitalShipQuat = new THREE.Quaternion();

  // Interior local player coordinates
  private interiorPos = new THREE.Vector3(0, 0.65, -1.6);
  private interiorYaw = 0;
  private interiorPitch = 0;

  // EVA / Planet player coordinates
  private evaPos = new THREE.Vector3(4, 8, 28);
  private evaVel = new THREE.Vector3();
  private evaYaw = 0;
  private evaPitch = 0;
  private onGround = false;
  private isUnderground = false;
  private dampenersEnabled = true;

  // Suit vitals (O2 & Jetpack Fuel only replenish on Refill Suit click!)
  private oxygen = 100;
  private jetpackFuel = 100;
  private suitHealth = 100;
  private maxSuitHealth = 100;

  // Grapple state
  private grappleActive = false;
  private grapplePoint = new THREE.Vector3();
  private grappleLength = 0;

  // Mining / Firing state
  private isPrimaryDown = false;
  private isSecondaryDown = false;
  private laserPulseTimer = 0;
  private crosshairTarget: string | null = null;
  private scannerPulseCooldown = 0;
  private scannerActiveUntil = 0;
  private scannerRingScale = 0;

  // Progression & Inventory
  private suitInventory: MaterialCounts = createStarterSuitInventory();
  private shipStorage: MaterialCounts = createStarterShipStorage();
  private equipment: EquipmentState = createStarterEquipment();
  private landedPlanet: PlanetData | null = null;
  private nearPlanet: PlanetData | null = null;
  private nearStation: StationData | null = null;
  private hazardWarning: string | null = null;

  // Input tracking
  private keys: Record<string, boolean> = {};
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private raycaster = new THREE.Raycaster();

  // Toast & HUD throttle
  private toastCounter = 1;
  private currentToast: ToastNotice | null = null;
  private toastExpireAt = 0;
  private hudEmitTimer = 0;
  private simTime = 0;
  private fuelEmptyNotified = false;

  // Loop management
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  constructor(container: HTMLElement, onHudUpdate: (state: GameHudState) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    this.loadSavedState();
    this.initRendererAndScene();
    this.initSharedPools();
    this.buildInfiniteBackdrop();
    this.syncActiveSectors(true);
    this.bindEvents();
    this.updateVisibilityForMode();
    this.emitHud();
    this.startLoop();
  }

  private loadSavedState() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SavedProgress>;
      if (typeof parsed.universeSeed === 'number') this.universeSeed = parsed.universeSeed;
      if (parsed.suitInventory) this.suitInventory = { ...createStarterSuitInventory(), ...parsed.suitInventory };
      if (parsed.shipStorage) this.shipStorage = { ...createStarterShipStorage(), ...parsed.shipStorage };
      if (parsed.equipment) this.equipment = { ...createStarterEquipment(), ...parsed.equipment };
      if (Array.isArray(parsed.discoveredPlanets)) {
        for (const p of parsed.discoveredPlanets) {
          this.discoveredPlanetMap.set(p.id, { ...p, discovered: true });
        }
      }
      if (typeof parsed.shipHull === 'number') {
        this.shipHull = THREE.MathUtils.clamp(parsed.shipHull, 20, this.maxShipHull);
      }
    } catch {
      // Ignore corrupt save
    }
  }

  private saveProgress() {
    try {
      const payload: SavedProgress = {
        universeSeed: this.universeSeed,
        suitInventory: this.suitInventory,
        shipStorage: this.shipStorage,
        equipment: this.equipment,
        discoveredPlanets: Array.from(this.discoveredPlanetMap.values()),
        shipHull: this.shipHull,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota issues
    }
  }

  private initRendererAndScene() {
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy() || 1);

    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030610);
    this.scene.fog = new THREE.FogExp2(0x030610, 0.00011);

    const aspect = (this.container.clientWidth || window.innerWidth) / (this.container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(72, aspect, 0.12, 14000);
    this.scene.add(this.camera);

    // Mandatory studio environment reflection map
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Balanced lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.65);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 2.1);
    this.sunLight.position.set(160, 180, -280);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.left = -55;
    this.sunLight.shadow.camera.right = 55;
    this.sunLight.shadow.camera.top = 55;
    this.sunLight.shadow.camera.bottom = -55;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    // Suit Headlamp for subterranean cave mining
    this.headlamp = new THREE.PointLight(0xe0f2fe, 0, 38, 1.5);
    this.camera.add(this.headlamp);

    // Rim backlight
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.6);
    rimLight.position.set(-80, -40, 120);
    this.scene.add(rimLight);

    this.scene.add(this.spaceGroup);
    this.scene.add(this.surfaceGroupContainer);
    this.surfaceGroupContainer.visible = false;

    // Build Spaceship Exterior & Interior
    this.shipExterior = buildSpaceshipExterior(this.isSoftwareGl, this.maxAnisotropy);
    this.scene.add(this.shipExterior.group);

    this.shipInterior = buildSpaceshipInterior(this.isSoftwareGl, this.maxAnisotropy);
    this.scene.add(this.shipInterior.group);

    // Astronaut 3D actor (for 3rd-person EVA/Planet)
    this.astronautMesh = buildAstronautModel();
    this.scene.add(this.astronautMesh);

    // Held Tool Viewmodel attached to camera
    this.heldTool = buildHeldToolViewmodel();
    this.camera.add(this.heldTool.group);

    // Laser & Grapple Lines
    const lineGeo1 = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.laserLine = new THREE.Line(
      lineGeo1,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 })
    );
    this.laserLine.frustumCulled = false;
    this.laserLine.visible = false;
    this.scene.add(this.laserLine);

    const lineGeo2 = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.grappleLine = new THREE.Line(
      lineGeo2,
      new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.95 })
    );
    this.grappleLine.frustumCulled = false;
    this.grappleLine.visible = false;
    this.scene.add(this.grappleLine);

    // Scanner expanding ring
    this.scannerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.scannerRing.rotation.x = Math.PI / 2;
    this.scannerRing.visible = false;
    this.scene.add(this.scannerRing);
  }

  private initSharedPools() {
    this.asteroidMatPool = {
      iron: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85, metalness: 0.25 }),
      copper: new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.75, metalness: 0.35 }),
      titanium: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.55, metalness: 0.6 }),
      crystal: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.2,
      }),
      alien_mineral: new THREE.MeshStandardMaterial({
        color: 0xa855f7,
        emissive: 0x6b21a8,
        emissiveIntensity: 0.5,
        roughness: 0.35,
      }),
      space_energy: new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xca8a04,
        emissiveIntensity: 0.65,
        roughness: 0.25,
      }),
      rare_metal: new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x0f766e,
        emissiveIntensity: 0.4,
        roughness: 0.3,
        metalness: 0.75,
      }),
    };

    this.pickupMatPool = {
      iron: new THREE.MeshStandardMaterial({ color: MATERIALS.iron.color, emissive: MATERIALS.iron.color, emissiveIntensity: 0.7, roughness: 0.2, metalness: 0.5 }),
      copper: new THREE.MeshStandardMaterial({ color: MATERIALS.copper.color, emissive: MATERIALS.copper.color, emissiveIntensity: 0.7, roughness: 0.2, metalness: 0.5 }),
      titanium: new THREE.MeshStandardMaterial({ color: MATERIALS.titanium.color, emissive: MATERIALS.titanium.color, emissiveIntensity: 0.7, roughness: 0.2, metalness: 0.5 }),
      crystal: new THREE.MeshStandardMaterial({ color: MATERIALS.crystal.color, emissive: MATERIALS.crystal.color, emissiveIntensity: 0.75, roughness: 0.2, metalness: 0.5 }),
      alien_mineral: new THREE.MeshStandardMaterial({ color: MATERIALS.alien_mineral.color, emissive: MATERIALS.alien_mineral.color, emissiveIntensity: 0.75, roughness: 0.2, metalness: 0.5 }),
      space_energy: new THREE.MeshStandardMaterial({ color: MATERIALS.space_energy.color, emissive: MATERIALS.space_energy.color, emissiveIntensity: 0.75, roughness: 0.2, metalness: 0.5 }),
      rare_metal: new THREE.MeshStandardMaterial({ color: MATERIALS.rare_metal.color, emissive: MATERIALS.rare_metal.color, emissiveIntensity: 0.75, roughness: 0.2, metalness: 0.5 }),
    };
  }

  private buildInfiniteBackdrop() {
    const rng = mulberry32(this.universeSeed + 101);

    // Camera-anchored infinite 360-degree starfield (2000 stars)
    const starCount = 2000;
    const starGeo = new THREE.OctahedronGeometry(1.4, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.starField = new THREE.InstancedMesh(starGeo, starMat, starCount);
    this.starField.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const starCol = new THREE.Color();
    const tints = [0xffffff, 0xbae6fd, 0xfef08a, 0xfed7aa, 0xe9d5ff];

    for (let i = 0; i < starCount; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const r = 4500 + rng() * 4500;
      dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.sin(phi) * Math.sin(theta),
        r * Math.cos(phi)
      );
      dummy.scale.setScalar(1.1 + rng() * 3.8);
      dummy.updateMatrix();
      this.starField.setMatrixAt(i, dummy.matrix);
      starCol.setHex(tints[Math.floor(rng() * tints.length)]);
      this.starField.setColorAt(i, starCol);
    }
    this.starField.instanceMatrix.needsUpdate = true;
    if (this.starField.instanceColor) this.starField.instanceColor.needsUpdate = true;
    this.spaceGroup.add(this.starField);

    // Central Origin Sun
    this.starMesh = new THREE.Mesh(
      new THREE.SphereGeometry(72, 32, 24),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    this.starMesh.position.set(420, 260, -1100);
    const corona = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createRadialGlowTexture('rgba(254, 240, 138, 0.95)', 'rgba(249, 115, 22, 0)'),
        transparent: true,
        depthWrite: false,
      })
    );
    corona.scale.set(360, 360, 1);
    this.starMesh.add(corona);
    this.spaceGroup.add(this.starMesh);
  }

  private clearAllSectors() {
    for (const chunk of this.activeSectors.values()) {
      this.disposeChunk(chunk);
    }
    this.activeSectors.clear();
    this.lastStreamedSectorKey = '';
    this.rebuildActiveLists();
  }

  private disposeChunk(chunk: ActiveSectorChunk) {
    this.spaceGroup.remove(chunk.group);
    chunk.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry !== this.rockGeoBase && mesh.geometry !== this.pickupGeo) {
          mesh.geometry?.dispose();
        }
      }
    });
    // Dispose planet textures generated for this chunk
    for (const p of chunk.planets) {
      const mat = p.surfaceMesh.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
  }

  private rebuildActiveLists() {
    this.planets = [];
    this.planetMeshes = [];
    this.stations = [];
    this.stationRefs = [];
    this.asteroids = [];
    this.pickups = [];

    for (const chunk of this.activeSectors.values()) {
      for (const pRef of chunk.planets) {
        this.planetMeshes.push(pRef);
        this.planets.push(pRef.data);
      }
      for (const sRef of chunk.stations) {
        this.stationRefs.push(sRef);
        this.stations.push(sRef.data);
      }
      this.asteroids.push(...chunk.asteroids);
      this.pickups.push(...chunk.pickups);
    }
  }

  private syncActiveSectors(force = false) {
    const [sx, sy, sz] = getSectorCoords(this.shipPos.x, this.shipPos.y, this.shipPos.z);
    this.currentSector = [sx, sy, sz];
    const centerKey = getSectorKey(sx, sy, sz);
    if (!force && centerKey === this.lastStreamedSectorKey) return;
    this.lastStreamedSectorKey = centerKey;

    const neededKeys = new Set<string>();
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          neededKeys.add(getSectorKey(sx + dx, sy + dy, sz + dz));
        }
      }
    }

    // Unload sectors no longer in 3x3x3 streaming radius
    for (const [key, chunk] of this.activeSectors.entries()) {
      if (!neededKeys.has(key)) {
        this.disposeChunk(chunk);
        this.activeSectors.delete(key);
      }
    }

    // Load new sectors ahead
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const nsx = sx + dx;
          const nsy = sy + dy;
          const nsz = sz + dz;
          const key = getSectorKey(nsx, nsy, nsz);
          if (this.activeSectors.has(key)) continue;

          const sectorData = generateSector(this.universeSeed, nsx, nsy, nsz);
          const group = new THREE.Group();
          const chunkPlanets: PlanetMeshRefs[] = [];
          const chunkStations: StationRefs[] = [];
          const chunkAsteroids: SpaceAsteroid[] = [];
          const chunkPickups: FloatingPickup[] = [];

          for (const p of sectorData.planets) {
            if (this.discoveredPlanetMap.has(p.id)) {
              p.discovered = true;
            }
            const pRef = buildPlanetMesh(p, this.maxAnisotropy);
            group.add(pRef.group);
            chunkPlanets.push(pRef);
          }

          for (const st of sectorData.stations) {
            const sRef = buildSpaceStation(st, this.maxAnisotropy);
            group.add(sRef.group);
            chunkStations.push(sRef);
          }

          for (const astSpec of sectorData.asteroids) {
            if (this.collectedEntityIds.has(astSpec.id)) continue;
            const mesh = new THREE.Mesh(this.rockGeoBase, this.asteroidMatPool[astSpec.material]);
            mesh.position.set(...astSpec.position);
            mesh.scale.set(astSpec.radius * 0.95, astSpec.radius * 0.85, astSpec.radius * 1.05);
            mesh.userData.grappleable = true;
            mesh.userData.label = `${MATERIALS[astSpec.material].shortName} Asteroid`;
            group.add(mesh);
            chunkAsteroids.push({
              id: astSpec.id,
              mesh,
              material: astSpec.material,
              hp: astSpec.radius * 6,
              maxHp: astSpec.radius * 6,
              amount: Math.max(2, Math.round(astSpec.radius * 0.7)),
              radius: astSpec.radius * 1.15,
              rotSpeed: new THREE.Vector3(...astSpec.rotSpeed),
            });
          }

          for (const podSpec of sectorData.pickups) {
            if (this.collectedEntityIds.has(podSpec.id)) continue;
            const mesh = new THREE.Mesh(this.pickupGeo, this.pickupMatPool[podSpec.material]);
            mesh.position.set(...podSpec.position);
            group.add(mesh);
            chunkPickups.push({
              id: podSpec.id,
              mesh,
              material: podSpec.material,
              amount: podSpec.amount,
              collected: false,
              bobPhase: Math.random() * Math.PI * 2,
            });
          }

          this.spaceGroup.add(group);
          this.activeSectors.set(key, {
            key,
            group,
            planets: chunkPlanets,
            stations: chunkStations,
            asteroids: chunkAsteroids,
            pickups: chunkPickups,
          });
        }
      }
    }

    this.rebuildActiveLists();
    if (!this.isSoftwareGl && force) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('contextmenu', this.handleContextMenu);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private handleContextMenu = (e: MouseEvent) => {
    if (this.started && this.activeModal === 'none') {
      e.preventDefault();
    }
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (!this.started || this.paused || this.activeModal !== 'none') return;
    if (this.pointerLocked || this.isDraggingMouse) {
      this.mouseDeltaX += e.movementX || 0;
      this.mouseDeltaY += e.movementY || 0;
    }
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (!this.started || this.paused || this.activeModal !== 'none') return;
    if (e.target !== this.renderer.domElement) return;

    if (!this.pointerLocked && this.renderer.domElement.requestPointerLock) {
      try {
        this.renderer.domElement.requestPointerLock();
      } catch {
        // Fallback to drag-look
      }
    }

    if (e.button === 0) {
      this.isDraggingMouse = true;
      this.isPrimaryDown = true;
      this.onPrimaryPress();
    } else if (e.button === 2) {
      this.isSecondaryDown = true;
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.isDraggingMouse = false;
      this.isPrimaryDown = false;
      this.laserLine.visible = false;
    } else if (e.button === 2) {
      this.isSecondaryDown = false;
    }
  };

  private handleWheel = (e: WheelEvent) => {
    if (!this.started || this.activeModal !== 'none') return;
    if (this.mode === 'eva' || this.mode === 'planet') {
      const tools = this.getUnlockedTools();
      const idx = tools.indexOf(this.activeTool);
      const dir = e.deltaY > 0 ? 1 : -1;
      const next = tools[(idx + dir + tools.length) % tools.length];
      this.setActiveTool(next);
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    this.keys[e.code] = true;

    if (!this.started) return;

    if (e.code === 'Escape') {
      if (this.activeModal !== 'none') {
        this.setActiveModal('none');
      }
      return;
    }

    if (this.activeModal !== 'none') {
      if (e.code === 'KeyI' || e.code === 'Tab') {
        e.preventDefault();
        this.setActiveModal(this.activeModal === 'inventory' ? 'none' : 'inventory');
      } else if (e.code === 'KeyC' && this.activeModal === 'crafting') {
        this.setActiveModal('none');
      } else if (e.code === 'KeyM' && this.activeModal === 'starmap') {
        this.setActiveModal('none');
      }
      return;
    }

    switch (e.code) {
      case 'KeyV':
        this.toggleCameraMode();
        break;
      case 'KeyF':
        if (this.mode === 'pilot') {
          this.enterInteriorFromPilot();
        } else if (this.mode === 'interior') {
          this.sitAtPilotConsole();
        }
        break;
      case 'KeyE':
        if (this.mode !== 'pilot') {
          this.handleContextAction();
        }
        break;
      case 'KeyL':
        if (this.mode === 'pilot' && this.nearPlanet && !this.landedPlanet) {
          this.landOnPlanet(this.nearPlanet);
        } else if (this.landedPlanet && (this.mode === 'pilot' || this.mode === 'interior')) {
          this.launchFromPlanet();
        }
        break;
      case 'KeyZ':
        if (this.mode === 'eva') {
          if (this.jetpackFuel <= 0) {
            this.showToast('Jetpack Fuel Empty', 'Drifting in zero-G! Use Grappling Hook or Refill Suit in ship.', 'warning');
          } else {
            this.dampenersEnabled = !this.dampenersEnabled;
            this.showToast(
              this.dampenersEnabled ? 'Inertial Dampeners Enabled' : 'Free Zero-G Drift Enabled',
              this.dampenersEnabled ? 'Jetpack stabilizes momentum.' : 'Pure Newtonian drift.',
              'info'
            );
          }
          this.emitHud();
        }
        break;
      case 'KeyT':
        if (this.mode === 'eva') {
          this.activateReturnTether();
        }
        break;
      case 'KeyG':
        this.triggerScannerPulse();
        break;
      case 'KeyI':
      case 'Tab':
        e.preventDefault();
        this.setActiveModal('inventory');
        break;
      case 'KeyC':
        if (this.mode === 'interior') {
          this.setActiveModal('crafting');
        }
        break;
      case 'KeyM':
        this.setActiveModal('starmap');
        break;
      case 'Digit1':
        this.setActiveTool('hand_beam');
        break;
      case 'Digit2':
        if (this.equipment.mining_laser > 0) this.setActiveTool('mining_laser');
        break;
      case 'Digit3':
        if (this.equipment.grappling_hook > 0) this.setActiveTool('grappling_hook');
        break;
      case 'Digit4':
        if (this.equipment.repair_tool > 0) this.setActiveTool('repair_tool');
        break;
      case 'Digit5':
        if (this.equipment.scanner > 0) {
          this.setActiveTool('scanner');
          this.triggerScannerPulse();
        }
        break;
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  // --- Public API for React UI ---

  public startGame() {
    this.started = true;
    this.paused = false;
    this.activeModal = 'none';
    soundEngine.playTone(300, 520, 0.2, 'sine', 0.06);
    if (this.renderer.domElement.requestPointerLock) {
      try {
        this.renderer.domElement.requestPointerLock();
      } catch {
        // Safe fallback
      }
    }
    this.emitHud();
  }

  public setActiveModal(modal: GameHudState['activeModal']) {
    this.activeModal = modal;
    if (modal !== 'none' && document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.isPrimaryDown = false;
    this.isSecondaryDown = false;
    this.laserLine.visible = false;
    this.emitHud();
  }

  public toggleCameraMode() {
    this.cameraMode = this.cameraMode === 'first' ? 'third' : 'first';
    this.updateVisibilityForMode();
    this.emitHud();
  }

  public setActiveTool(tool: ToolId) {
    if (tool === 'mining_laser' && this.equipment.mining_laser === 0) return;
    if (tool === 'grappling_hook' && this.equipment.grappling_hook === 0) return;
    if (tool === 'repair_tool' && this.equipment.repair_tool === 0) return;
    if (tool === 'scanner' && this.equipment.scanner === 0) return;
    this.activeTool = tool;

    const toolColors: Record<ToolId, number> = {
      hand_beam: 0x38bdf8,
      mining_laser: 0xef4444,
      grappling_hook: 0xf59e0b,
      repair_tool: 0x22c55e,
      scanner: 0xa855f7,
    };
    (this.heldTool.accentMesh.material as THREE.MeshBasicMaterial).color.setHex(toolColors[tool]);
    this.emitHud();
  }

  public getUnlockedTools(): ToolId[] {
    const list: ToolId[] = ['hand_beam'];
    if (this.equipment.mining_laser > 0) list.push('mining_laser');
    if (this.equipment.grappling_hook > 0) list.push('grappling_hook');
    if (this.equipment.repair_tool > 0) list.push('repair_tool');
    if (this.equipment.scanner > 0) list.push('scanner');
    return list;
  }

  public getMaxOxygen(): number {
    return 100 + this.equipment.oxygen_tank * 120;
  }

  public getMaxJetpackFuel(): number {
    return 100 + this.equipment.jetpack * 80;
  }

  public refillSuit() {
    if (this.mode !== 'interior') {
      this.showToast('Board Spaceship First', 'Enter your spaceship cabin and click Refill Suit.', 'warning');
      return;
    }
    this.oxygen = this.getMaxOxygen();
    this.jetpackFuel = this.getMaxJetpackFuel();
    this.suitHealth = this.maxSuitHealth;
    this.fuelEmptyNotified = false;
    soundEngine.playPickup(false);
    this.showToast('Suit Refilled', 'Oxygen, Jetpack Fuel & Integrity replenished to 100%.', 'success');
    this.emitHud();
  }

  public craftItem(id: CraftableId): boolean {
    if (this.mode !== 'interior') {
      this.showToast('Crafting Table Required', 'Walk to the Crafting Table inside your spaceship.', 'warning');
      return false;
    }

    const recipe = CRAFT_RECIPES.find((r) => r.id === id);
    if (!recipe) return false;

    const currentTier = this.equipment[id];
    if (currentTier >= recipe.maxTier) return false;

    const nextTier = currentTier + 1;
    const costs = getRecipeCost(recipe, nextTier);

    for (const mat of Object.keys(costs) as MaterialId[]) {
      const needed = costs[mat] ?? 0;
      if (this.suitInventory[mat] + this.shipStorage[mat] < needed) {
        this.showToast('Insufficient Materials', `Need ${needed} ${MATERIALS[mat].shortName}.`, 'warning');
        return false;
      }
    }

    for (const mat of Object.keys(costs) as MaterialId[]) {
      let remaining = costs[mat] ?? 0;
      const fromStorage = Math.min(this.shipStorage[mat], remaining);
      this.shipStorage[mat] -= fromStorage;
      remaining -= fromStorage;
      if (remaining > 0) {
        this.suitInventory[mat] -= remaining;
      }
    }

    this.equipment[id] = nextTier;
    if (id === 'oxygen_tank') {
      this.oxygen = this.getMaxOxygen();
    }
    if (id === 'jetpack') {
      this.jetpackFuel = this.getMaxJetpackFuel();
      this.fuelEmptyNotified = false;
    }
    if (recipe.equippableTool) {
      this.setActiveTool(recipe.equippableTool);
    }

    soundEngine.playCraft();
    this.showToast(`Crafted ${recipe.name}`, `Tier ${nextTier} active and ready.`, 'success');
    this.saveProgress();
    this.emitHud();
    return true;
  }

  public transferMaterial(mat: MaterialId, direction: 'toShip' | 'toSuit', amount: number) {
    if (amount <= 0) return;
    if (direction === 'toShip') {
      const moved = Math.min(this.suitInventory[mat], amount);
      if (moved <= 0) return;
      this.suitInventory[mat] -= moved;
      this.shipStorage[mat] += moved;
    } else {
      const moved = Math.min(this.shipStorage[mat], amount);
      if (moved <= 0) return;
      this.shipStorage[mat] -= moved;
      this.suitInventory[mat] += moved;
    }
    soundEngine.playTone(460, 560, 0.08, 'sine', 0.04);
    this.saveProgress();
    this.emitHud();
  }

  public triggerScannerPulse() {
    if (this.equipment.scanner === 0 && this.mode !== 'pilot') {
      this.showToast('Scanner Not Crafted', 'Craft the Deep Scanner at the Crafting Table to scan resources.', 'warning');
      return;
    }
    if (this.scannerPulseCooldown > 0) return;

    this.scannerPulseCooldown = 5.0;
    this.scannerActiveUntil = this.simTime + (this.equipment.scanner >= 2 ? 18 : 11);
    this.scannerRingScale = 1;
    this.scannerRing.visible = true;

    const origin = this.mode === 'pilot' ? this.shipPos : this.mode === 'interior' ? this.shipPos : this.evaPos;
    this.scannerRing.position.copy(origin);
    soundEngine.playScannerPing();
    this.showToast('Deep Scanner Pulse Sent', 'Highlighting nearby ores, cave veins, and worlds.', 'info');
    this.emitHud();
  }

  public activateReturnTether() {
    if (this.mode === 'eva') {
      this.grappleActive = false;
      this.grappleLine.visible = false;
      this.mode = 'interior';
      this.interiorPos.set(0, 0.65, 4.4);
      this.evaVel.set(0, 0, 0);
      soundEngine.playAirlock();
      this.updateVisibilityForMode();
      this.showToast('Emergency Tether Activated', 'Returned inside airlock. Click Refill Suit to restore O2 & Fuel.', 'success');
      this.emitHud();
    }
  }

  public quickEnterInterior() {
    if (this.mode === 'pilot') {
      this.enterInteriorFromPilot();
    } else if (this.mode === 'interior') {
      this.sitAtPilotConsole();
    }
  }

  public quickExitShip() {
    if (this.mode === 'interior' || this.mode === 'pilot') {
      if (this.landedPlanet) {
        this.exitShipToPlanet();
      } else {
        this.exitShipToEva();
      }
    }
  }

  public quickBoardShip() {
    if (this.mode === 'eva' || this.mode === 'planet') {
      const dist = this.evaPos.distanceTo(this.shipPos);
      if (dist < 22) {
        this.boardShipInterior();
      } else if (this.mode === 'eva') {
        this.activateReturnTether();
      } else {
        this.showToast('Too Far From Ship', 'Walk or grapple closer to your landed spaceship.', 'warning');
      }
    }
  }

  public landOnNearestPlanet() {
    if (this.mode === 'pilot' && this.nearPlanet && !this.landedPlanet) {
      this.landOnPlanet(this.nearPlanet);
    }
  }

  public launchShipFromPlanet() {
    if (this.landedPlanet) {
      this.launchFromPlanet();
    }
  }

  public newUniverseSeed() {
    const newSeed = Math.floor(100000 + Math.random() * 899999);
    this.universeSeed = newSeed;
    this.discoveredPlanetMap.clear();
    this.collectedEntityIds.clear();
    this.suitInventory = createStarterSuitInventory();
    this.shipStorage = createStarterShipStorage();
    this.equipment = createStarterEquipment();
    this.shipHull = this.maxShipHull;
    this.oxygen = 100;
    this.jetpackFuel = 100;
    this.suitHealth = 100;
    this.fuelEmptyNotified = false;
    this.landedPlanet = null;
    this.mode = 'pilot';
    this.shipPos.set(0, 8, 28);
    this.shipVel.set(0, 0, 0);
    this.shipQuat.identity();
    this.surfaceGroupContainer.visible = false;
    this.spaceGroup.visible = true;

    this.clearAllSectors();
    if (this.starField) {
      this.spaceGroup.remove(this.starField);
      this.starField.geometry.dispose();
    }
    if (this.starMesh) {
      this.spaceGroup.remove(this.starMesh);
    }
    this.buildInfiniteBackdrop();
    this.syncActiveSectors(true);
    this.updateVisibilityForMode();
    this.saveProgress();
    this.showToast('New Infinite Universe Generated', `Seed #${newSeed} — Infinite sectors & planets await.`, 'rare');
    this.emitHud();
  }

  // --- Mode Transitions ---

  private enterInteriorFromPilot() {
    this.mode = 'interior';
    this.shipVel.multiplyScalar(0.15);
    this.shipAngVel.set(0, 0, 0);
    this.interiorPos.set(0, 0.65, -2.2);
    this.interiorYaw = 0;
    this.interiorPitch = 0;
    this.updateVisibilityForMode();
    soundEngine.playTone(260, 340, 0.12, 'sine', 0.05);
    this.showToast('Cabin Mode', 'Click Refill Suit at the O2 station to replenish O2 & Jetpack Fuel.', 'info');
    this.emitHud();
  }

  private sitAtPilotConsole() {
    this.mode = 'pilot';
    this.updateVisibilityForMode();
    soundEngine.playTone(340, 480, 0.12, 'sine', 0.05);
    this.emitHud();
  }

  private exitShipToEva() {
    this.mode = 'eva';
    this.grappleActive = false;
    this.grappleLine.visible = false;
    this.shipExterior.group.updateMatrixWorld(true);
    this.shipExterior.airlockWorldMarker.getWorldPosition(this.evaPos);
    this.evaVel.copy(this.shipVel);
    this.evaYaw = 0;
    this.evaPitch = 0;
    this.updateVisibilityForMode();
    soundEngine.playAirlock();
    this.showToast('Zero-G Spacewalk', 'Jetpack uses fuel. If empty, drift & use Grappling Hook!', 'info');
    this.emitHud();
  }

  private exitShipToPlanet() {
    if (!this.landedPlanet || !this.activeSurface) return;
    this.mode = 'planet';
    this.grappleActive = false;
    this.grappleLine.visible = false;
    const spawnX = 6.5;
    const spawnZ = 4.0;
    const spawnY = this.activeSurface.heightAt(spawnX, spawnZ, 10) + 1.75;
    this.evaPos.set(spawnX, spawnY, spawnZ);
    this.evaVel.set(0, 0, 0);
    this.onGround = true;
    this.isUnderground = false;
    this.evaYaw = -0.6;
    this.evaPitch = 0;
    this.updateVisibilityForMode();
    soundEngine.playAirlock();
    this.showToast(
      `Exploring ${this.landedPlanet.name}`,
      'Follow the Mine Entrance beacons underground to mine minerals & crystals!',
      'info'
    );
    this.emitHud();
  }

  private boardShipInterior() {
    this.grappleActive = false;
    this.grappleLine.visible = false;
    this.isUnderground = false;
    this.headlamp.intensity = 0;
    this.mode = 'interior';
    this.interiorPos.set(0, 0.65, 4.4);
    this.evaVel.set(0, 0, 0);
    this.updateVisibilityForMode();
    soundEngine.playAirlock();
    this.showToast('Boarded Spaceship', 'Click "Refill Suit" to replenish Oxygen & Jetpack Fuel.', 'success');
    this.emitHud();
  }

  private landOnPlanet(planet: PlanetData) {
    this.orbitalShipPos.copy(this.shipPos);
    this.orbitalShipQuat.copy(this.shipQuat);

    this.landedPlanet = planet;
    if (!this.discoveredPlanetMap.has(planet.id)) {
      planet.discovered = true;
      this.discoveredPlanetMap.set(planet.id, { ...planet, discovered: true });
    }

    while (this.surfaceGroupContainer.children.length > 0) {
      this.surfaceGroupContainer.remove(this.surfaceGroupContainer.children[0]);
    }
    this.activeSurface = buildPlanetSurface(planet, this.maxAnisotropy);
    this.surfaceGroupContainer.add(this.activeSurface.group);

    this.spaceGroup.visible = false;
    this.surfaceGroupContainer.visible = true;

    const cfg = BIOME_CONFIG[planet.biome];
    this.scene.background = new THREE.Color(cfg.skyColor);
    this.scene.fog = new THREE.FogExp2(cfg.fogColor, 0.0055);

    this.shipPos.copy(this.activeSurface.shipLandPosition);
    this.shipQuat.identity();
    this.shipVel.set(0, 0, 0);
    this.shipAngVel.set(0, 0, 0);

    this.mode = 'interior';
    this.interiorPos.set(0, 0.65, 2.2);
    this.interiorYaw = Math.PI;
    this.updateVisibilityForMode();
    soundEngine.playLanding();
    this.saveProgress();
    this.showToast(
      `Landed on ${planet.name}`,
      `${cfg.label} · Exit Airlock [E], then descend the Mine Shaft for ores!`,
      'success'
    );
    this.emitHud();
  }

  private launchFromPlanet() {
    if (!this.landedPlanet) return;
    const prevName = this.landedPlanet.name;
    this.landedPlanet = null;
    this.activeSurface = null;
    this.isUnderground = false;
    this.headlamp.intensity = 0;
    this.surfaceGroupContainer.visible = false;
    this.spaceGroup.visible = true;

    this.scene.background = new THREE.Color(0x030610);
    this.scene.fog = new THREE.FogExp2(0x030610, 0.00011);

    this.shipPos.copy(this.orbitalShipPos);
    this.shipQuat.copy(this.orbitalShipQuat);
    this.shipVel.set(0, 0, 0);
    this.mode = 'pilot';
    this.updateVisibilityForMode();
    soundEngine.playTone(120, 420, 0.4, 'sawtooth', 0.07);
    this.showToast('Orbital Launch Complete', `Exited atmosphere of ${prevName}.`, 'info');
    this.emitHud();
  }

  private updateVisibilityForMode() {
    if (this.mode === 'pilot') {
      this.shipInterior.group.visible = this.cameraMode === 'first';
      this.shipExterior.group.visible = this.cameraMode === 'third';
      this.astronautMesh.visible = false;
      this.heldTool.group.visible = false;
    } else if (this.mode === 'interior') {
      this.shipInterior.group.visible = true;
      this.shipExterior.group.visible = false;
      this.astronautMesh.visible = false;
      this.heldTool.group.visible = false;
    } else {
      this.shipInterior.group.visible = false;
      this.shipExterior.group.visible = true;
      this.astronautMesh.visible = this.cameraMode === 'third';
      this.heldTool.group.visible = this.cameraMode === 'first';
    }
  }

  // --- Interaction & Tool Logic ---

  private getContextPrompt(): ContextPrompt | null {
    if (this.mode === 'interior') {
      const p = this.interiorPos;
      if (p.distanceTo(this.shipInterior.pilotStation) < 1.9) {
        return this.landedPlanet
          ? { key: 'E', label: 'Pilot / Launch to Orbit [L]', action: 'pilot' }
          : { key: 'E', label: 'Sit at Pilot Console', action: 'pilot' };
      }
      if (p.distanceTo(this.shipInterior.craftingStation) < 2.0) {
        return { key: 'E', label: 'Open Crafting Table', action: 'craft' };
      }
      if (p.distanceTo(this.shipInterior.storageStation) < 2.0) {
        return { key: 'E', label: 'Open Cargo Storage', action: 'storage' };
      }
      if (p.distanceTo(this.shipInterior.oxygenStation) < 2.1) {
        return { key: 'E', label: 'Refill Suit (O2 & Jetpack Fuel)', action: 'recharge' };
      }
      if (p.distanceTo(this.shipInterior.airlockStation) < 2.1) {
        return {
          key: 'E',
          label: this.landedPlanet ? `Exit onto ${this.landedPlanet.name}` : 'Exit Airlock (Zero-G Space)',
          action: 'exit',
        };
      }
    } else if (this.mode === 'eva' || this.mode === 'planet') {
      const distToShip = this.evaPos.distanceTo(this.shipPos);
      if (distToShip < 10.5) {
        return { key: 'E', label: 'Board Spaceship Interior', action: 'board' };
      }
      if (this.mode === 'eva') {
        for (const pk of this.pickups) {
          if (!pk.collected && pk.mesh.position.distanceTo(this.evaPos) < 5.5) {
            return { key: 'E', label: `Collect ${MATERIALS[pk.material].shortName}`, action: 'collect' };
          }
        }
      }
      if (this.mode === 'planet' && this.activeSurface) {
        for (const node of this.activeSurface.mineables) {
          if (node.isDiscovery && !node.discovered && node.mesh.position.distanceTo(this.evaPos) < 7.5) {
            return { key: 'E', label: 'Scan Ancient Relic', action: 'discover_relic' };
          }
        }
      }
    } else if (this.mode === 'pilot') {
      if (this.nearPlanet && !this.landedPlanet) {
        return { key: 'L', label: `Land on ${this.nearPlanet.name}`, action: 'land' };
      }
    }
    return null;
  }

  private handleContextAction() {
    const prompt = this.getContextPrompt();
    if (!prompt) return;

    switch (prompt.action) {
      case 'pilot':
        this.sitAtPilotConsole();
        break;
      case 'craft':
        this.setActiveModal('crafting');
        break;
      case 'storage':
        this.setActiveModal('inventory');
        break;
      case 'recharge':
        this.refillSuit();
        break;
      case 'exit':
        if (this.landedPlanet) this.exitShipToPlanet();
        else this.exitShipToEva();
        break;
      case 'board':
        this.boardShipInterior();
        break;
      case 'collect':
        this.collectNearbyPickups(6.0);
        break;
      case 'discover_relic':
        if (this.activeSurface && this.landedPlanet) {
          const relic = this.activeSurface.mineables.find((n) => n.isDiscovery && !n.discovered);
          if (relic) {
            relic.discovered = true;
            this.addMaterialToSuit(relic.material, relic.amount);
            this.addMaterialToSuit('rare_metal', 2);
            soundEngine.playDiscovery();
            this.showToast(
              'Ancient Relic Decoded',
              `+${relic.amount} ${MATERIALS[relic.material].shortName} & +2 Rare Metal`,
              'rare'
            );
            this.saveProgress();
            this.emitHud();
          }
        }
        break;
      case 'land':
        if (this.nearPlanet) this.landOnPlanet(this.nearPlanet);
        break;
    }
  }

  private onPrimaryPress() {
    if (this.mode !== 'eva' && this.mode !== 'planet') return;

    if (this.activeTool === 'scanner') {
      this.triggerScannerPulse();
      return;
    }

    if (this.activeTool === 'grappling_hook') {
      if (this.grappleActive) {
        this.grappleActive = false;
        this.grappleLine.visible = false;
        this.evaVel.y += this.mode === 'planet' ? 3.5 : 0;
        this.emitHud();
        return;
      }

      this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
      this.raycaster.far = this.equipment.grappling_hook >= 2 ? 220 : 155;

      const targets: THREE.Object3D[] = [];
      if (this.mode === 'eva') {
        for (const a of this.asteroids) {
          if (a.hp > 0 && a.mesh.visible) targets.push(a.mesh);
        }
        targets.push(...this.shipExterior.hullMeshes);
        for (const p of this.planetMeshes) {
          targets.push(p.surfaceMesh);
          for (const m of p.moons) targets.push(m.mesh);
        }
        for (const s of this.stationRefs) targets.push(s.group);
      } else if (this.activeSurface) {
        targets.push(...this.activeSurface.grappleTargets);
        targets.push(...this.shipExterior.hullMeshes);
      }

      const hits = this.raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        this.grappleActive = true;
        this.grapplePoint.copy(hits[0].point);
        this.grappleLength = Math.max(4, this.evaPos.distanceTo(this.grapplePoint));
        this.grappleLine.visible = true;
        soundEngine.playGrappleFire();
        setTimeout(() => soundEngine.playGrappleHit(), 70);
        this.emitHud();
      } else {
        soundEngine.playGrappleFire();
        this.showToast('Grapple Missed', 'Aim at an asteroid, cavern wall, planet, or spaceship hull.', 'info');
      }
    }
  }

  private addMaterialToSuit(mat: MaterialId, amount: number) {
    this.suitInventory[mat] = (this.suitInventory[mat] ?? 0) + amount;
  }

  private collectNearbyPickups(radius: number) {
    if (this.mode !== 'eva') return;
    for (const pk of this.pickups) {
      if (pk.collected) continue;
      if (pk.mesh.position.distanceTo(this.evaPos) <= radius) {
        pk.collected = true;
        pk.mesh.visible = false;
        this.collectedEntityIds.add(pk.id);
        this.addMaterialToSuit(pk.material, pk.amount);
        soundEngine.playPickup(pk.material === 'rare_metal' || pk.material === 'alien_mineral');
        this.showToast(`Collected +${pk.amount} ${MATERIALS[pk.material].shortName}`, undefined, 'success');
        this.saveProgress();
        this.emitHud();
      }
    }
  }

  private updateToolsAndTargeting(dt: number) {
    if (this.mode !== 'eva' && this.mode !== 'planet') {
      this.laserLine.visible = false;
      this.crosshairTarget = null;
      return;
    }

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    this.raycaster.far = 95;

    let targetLabel: string | null = null;
    let hitPoint: THREE.Vector3 | null = null;
    let hitAst: SpaceAsteroid | undefined;
    let hitNode: MineableNode | undefined;
    let hitShip = false;

    if (this.mode === 'eva') {
      const astMeshes = this.asteroids.filter((a) => a.hp > 0 && a.mesh.visible).map((a) => a.mesh);
      const checkList: THREE.Object3D[] = [...astMeshes, ...this.shipExterior.hullMeshes];
      const hits = this.raycaster.intersectObjects(checkList, false);
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        hitPoint = hits[0].point;
        hitAst = this.asteroids.find((a) => a.mesh === hitObj);
        if (hitAst) {
          targetLabel = `${MATERIALS[hitAst.material].shortName} Asteroid (${Math.ceil(hitAst.hp)} HP)`;
        } else if (this.shipExterior.hullMeshes.includes(hitObj as THREE.Mesh)) {
          hitShip = true;
          targetLabel = `Spaceship Hull (${Math.round(this.shipHull)}%)`;
        }
      }
    } else if (this.mode === 'planet' && this.activeSurface) {
      const nodeMeshes = this.activeSurface.mineables.filter((n) => n.hp > 0 && n.mesh.visible).map((n) => n.mesh);
      const checkList: THREE.Object3D[] = [...nodeMeshes, ...this.shipExterior.hullMeshes];
      const hits = this.raycaster.intersectObjects(checkList, true);
      if (hits.length > 0) {
        hitPoint = hits[0].point;
        let cur: THREE.Object3D | null = hits[0].object;
        while (cur && !hitNode) {
          hitNode = this.activeSurface.mineables.find((n) => n.mesh === cur);
          if (this.shipExterior.hullMeshes.includes(cur as THREE.Mesh)) {
            hitShip = true;
          }
          cur = cur.parent;
        }
        if (hitNode) {
          targetLabel = `${hitNode.label} (${Math.ceil(hitNode.hp)} HP)`;
        } else if (hitShip) {
          targetLabel = `Spaceship Hull (${Math.round(this.shipHull)}%)`;
        }
      }
    }

    this.crosshairTarget = targetLabel;

    const isBeamTool =
      this.activeTool === 'hand_beam' || this.activeTool === 'mining_laser' || this.activeTool === 'repair_tool';

    if (this.isPrimaryDown && isBeamTool) {
      const startPos = _v1;
      if (this.cameraMode === 'first') {
        this.heldTool.tip.getWorldPosition(startPos);
      } else {
        startPos.copy(this.evaPos).add(new THREE.Vector3(0, 0.35, 0));
      }

      const endPos = _v2;
      if (hitPoint && startPos.distanceTo(hitPoint) <= 46) {
        endPos.copy(hitPoint);
      } else {
        this.camera.getWorldDirection(_v3);
        endPos.copy(startPos).addScaledVector(_v3, 28);
      }

      const posAttr = this.laserLine.geometry.attributes.position as THREE.BufferAttribute;
      posAttr.setXYZ(0, startPos.x, startPos.y, startPos.z);
      posAttr.setXYZ(1, endPos.x, endPos.y, endPos.z);
      posAttr.needsUpdate = true;

      const beamColor =
        this.activeTool === 'repair_tool'
          ? 0x22c55e
          : this.activeTool === 'mining_laser'
          ? 0xef4444
          : 0x38bdf8;
      (this.laserLine.material as THREE.LineBasicMaterial).color.setHex(beamColor);
      this.laserLine.visible = true;

      this.laserPulseTimer -= dt;
      if (this.laserPulseTimer <= 0) {
        this.laserPulseTimer = 0.14;
        if (this.activeTool === 'repair_tool') {
          soundEngine.playRepairPulse();
        } else {
          soundEngine.playLaserPulse();
        }
      }

      if (hitPoint && startPos.distanceTo(hitPoint) <= 46) {
        if (this.activeTool === 'repair_tool' && hitShip) {
          if (this.shipHull < this.maxShipHull) {
            const repairRate = 12 * this.equipment.repair_tool;
            this.shipHull = Math.min(this.maxShipHull, this.shipHull + repairRate * dt);
          }
        } else if (this.activeTool === 'hand_beam' || this.activeTool === 'mining_laser') {
          const dps =
            this.activeTool === 'mining_laser' ? 18 + this.equipment.mining_laser * 14 : 9;

          if (hitAst) {
            hitAst.hp -= dps * dt;
            if (hitAst.hp <= 0) {
              hitAst.mesh.visible = false;
              this.collectedEntityIds.add(hitAst.id);
              this.addMaterialToSuit(hitAst.material, hitAst.amount);
              soundEngine.playPickup(hitAst.material === 'rare_metal' || hitAst.material === 'crystal');
              this.showToast(
                `Mined +${hitAst.amount} ${MATERIALS[hitAst.material].shortName}`,
                'Asteroid fractured cleanly.',
                'success'
              );
              this.saveProgress();
            }
          } else if (hitNode && !hitNode.isDiscovery) {
            hitNode.hp -= dps * dt;
            if (hitNode.hp <= 0) {
              hitNode.mesh.visible = false;
              this.addMaterialToSuit(hitNode.material, hitNode.amount);
              soundEngine.playPickup(hitNode.material === 'rare_metal' || hitNode.material === 'alien_mineral');
              this.showToast(
                `Mined +${hitNode.amount} ${MATERIALS[hitNode.material].shortName}`,
                hitNode.label,
                'success'
              );
              this.saveProgress();
            }
          }
        }
      }
    } else {
      this.laserLine.visible = false;
    }

    // Grapple Tether visual & physics (works even when Jetpack fuel is empty!)
    if (this.grappleActive) {
      const startPos = _v1;
      if (this.cameraMode === 'first') {
        this.heldTool.tip.getWorldPosition(startPos);
      } else {
        startPos.copy(this.evaPos).add(new THREE.Vector3(0, 0.35, 0));
      }
      const posAttr = this.grappleLine.geometry.attributes.position as THREE.BufferAttribute;
      posAttr.setXYZ(0, startPos.x, startPos.y, startPos.z);
      posAttr.setXYZ(1, this.grapplePoint.x, this.grapplePoint.y, this.grapplePoint.z);
      posAttr.needsUpdate = true;
      this.grappleLine.visible = true;

      const toAnchor = _v3.subVectors(this.grapplePoint, this.evaPos);
      const currentDist = toAnchor.length();

      if (currentDist < 3.4) {
        this.grappleActive = false;
        this.grappleLine.visible = false;
        this.evaVel.multiplyScalar(0.35);
      } else {
        const dir = toAnchor.divideScalar(currentDist);
        const reelStrength = this.equipment.grappling_hook >= 2 ? 48 : 36;

        if (this.isSecondaryDown || this.keys['ShiftLeft'] || this.keys['ShiftRight']) {
          this.grappleLength = Math.max(3.0, this.grappleLength - reelStrength * 0.78 * dt);
          this.evaVel.addScaledVector(dir, reelStrength * dt);
        } else {
          this.evaVel.addScaledVector(dir, 15 * dt);
          if (currentDist > this.grappleLength) {
            const stretch = currentDist - this.grappleLength;
            this.evaPos.addScaledVector(dir, stretch * 0.85);
            const radialSpeed = this.evaVel.dot(dir);
            if (radialSpeed < 0) {
              this.evaVel.addScaledVector(dir, -radialSpeed);
            }
          }
        }
      }
    } else {
      this.grappleLine.visible = false;
    }
  }

  // --- Per-Frame Physics ---

  private updatePilotPhysics(dt: number) {
    const sensitivity = 0.0022;
    if (this.mouseDeltaX !== 0 || this.mouseDeltaY !== 0) {
      this.shipAngVel.y -= this.mouseDeltaX * sensitivity;
      this.shipAngVel.x -= this.mouseDeltaY * sensitivity;
    }

    if (this.keys['ArrowLeft']) this.shipAngVel.y += 1.6 * dt;
    if (this.keys['ArrowRight']) this.shipAngVel.y -= 1.6 * dt;
    if (this.keys['ArrowUp']) this.shipAngVel.x += 1.4 * dt;
    if (this.keys['ArrowDown']) this.shipAngVel.x -= 1.4 * dt;

    if (this.keys['KeyQ']) this.shipAngVel.z += 2.2 * dt;
    if (this.keys['KeyE']) this.shipAngVel.z -= 2.2 * dt;

    const angDamp = Math.exp(-5.5 * dt);
    this.shipAngVel.multiplyScalar(angDamp);

    _euler.set(this.shipAngVel.x * dt * 2.2, this.shipAngVel.y * dt * 2.2, this.shipAngVel.z * dt * 2.2, 'YXZ');
    _q1.setFromEuler(_euler);
    this.shipQuat.multiply(_q1).normalize();

    const engineTier = this.equipment.ship_engine;
    const baseAccel = 56 + engineTier * 26;
    const maxSpeed = 115 + engineTier * 55;
    const boosting = (this.keys['ShiftLeft'] || this.keys['ShiftRight']) && this.shipBoost > 2 && this.keys['KeyW'];
    const boostMult = boosting ? 2.25 : 1.0;

    if (boosting) {
      this.shipBoost = Math.max(0, this.shipBoost - 24 * dt);
    } else {
      this.shipBoost = Math.min(100, this.shipBoost + (15 + engineTier * 5) * dt);
    }

    const forward = _v1.set(0, 0, -1).applyQuaternion(this.shipQuat);
    const right = _v2.set(1, 0, 0).applyQuaternion(this.shipQuat);
    const up = _v3.set(0, 1, 0).applyQuaternion(this.shipQuat);

    let thrustLevel = 0;
    if (this.keys['KeyW']) {
      this.shipVel.addScaledVector(forward, baseAccel * boostMult * dt);
      thrustLevel = boosting ? 1.8 : 1.0;
    }
    if (this.keys['KeyS']) {
      this.shipVel.addScaledVector(forward, -baseAccel * 0.7 * dt);
      thrustLevel = 0.3;
    }
    if (this.keys['KeyA']) {
      this.shipVel.addScaledVector(right, -baseAccel * 0.65 * dt);
    }
    if (this.keys['KeyD']) {
      this.shipVel.addScaledVector(right, baseAccel * 0.65 * dt);
    }
    if (this.keys['Space']) {
      this.shipVel.addScaledVector(up, baseAccel * 0.65 * dt);
    }
    if (this.keys['ControlLeft']) {
      this.shipVel.addScaledVector(up, -baseAccel * 0.65 * dt);
    }

    if (this.keys['KeyX'] || this.keys['KeyB']) {
      this.shipVel.multiplyScalar(Math.exp(-4.5 * dt));
    } else {
      this.shipVel.multiplyScalar(Math.exp(-0.5 * dt));
    }

    const cap = maxSpeed * boostMult;
    if (this.shipVel.length() > cap) {
      this.shipVel.setLength(cap);
    }

    this.shipPos.addScaledVector(this.shipVel, dt);
    this.syncActiveSectors(false);

    const targetFov = boosting ? 86 : 72;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
    this.camera.updateProjectionMatrix();

    const flameScale = 0.25 + thrustLevel * 0.95 + Math.sin(this.simTime * 28) * 0.08;
    this.shipExterior.thrusterLeft.scale.set(1, 1, flameScale);
    this.shipExterior.thrusterRight.scale.set(1, 1, flameScale);
    this.shipExterior.thrusterGlowLeft.intensity = 1.2 + thrustLevel * 3.0;

    for (const ast of this.asteroids) {
      if (ast.hp <= 0 || !ast.mesh.visible) continue;
      const dist = this.shipPos.distanceTo(ast.mesh.position);
      const minD = ast.radius + 3.4;
      if (dist < minD) {
        const push = _v4.subVectors(this.shipPos, ast.mesh.position).normalize();
        this.shipPos.copy(ast.mesh.position).addScaledVector(push, minD + 0.5);
        const speed = this.shipVel.length();
        this.shipVel.reflect(push).multiplyScalar(0.45);
        if (speed > 20) {
          const dmg = Math.min(22, (speed - 18) * 0.45);
          this.shipHull = Math.max(5, this.shipHull - dmg);
          soundEngine.playImpact();
          this.showToast('Hull Impact!', `Spaceship Hull at ${Math.round(this.shipHull)}%. Use Repair Tool to fix.`, 'warning');
        }
      }
    }

    for (const pRef of this.planetMeshes) {
      const dist = this.shipPos.distanceTo(pRef.group.position);
      const minD = pRef.data.radius + 6.5;
      if (dist < minD) {
        const push = _v4.subVectors(this.shipPos, pRef.group.position).normalize();
        this.shipPos.copy(pRef.group.position).addScaledVector(push, minD);
        this.shipVel.multiplyScalar(0.35);
      }
    }
  }

  private updateInteriorPhysics(dt: number) {
    this.interiorYaw -= this.mouseDeltaX * 0.0024;
    this.interiorPitch = THREE.MathUtils.clamp(
      this.interiorPitch - this.mouseDeltaY * 0.0024,
      -Math.PI * 0.44,
      Math.PI * 0.44
    );

    const moveSpeed = 4.6;
    const forward = new THREE.Vector3(-Math.sin(this.interiorYaw), 0, -Math.cos(this.interiorYaw));
    const right = new THREE.Vector3(Math.cos(this.interiorYaw), 0, -Math.sin(this.interiorYaw));

    if (this.keys['KeyW']) this.interiorPos.addScaledVector(forward, moveSpeed * dt);
    if (this.keys['KeyS']) this.interiorPos.addScaledVector(forward, -moveSpeed * dt);
    if (this.keys['KeyA']) this.interiorPos.addScaledVector(right, -moveSpeed * dt);
    if (this.keys['KeyD']) this.interiorPos.addScaledVector(right, moveSpeed * dt);

    this.interiorPos.x = THREE.MathUtils.clamp(this.interiorPos.x, -1.7, 1.7);
    this.interiorPos.z = THREE.MathUtils.clamp(this.interiorPos.z, -3.5, 5.0);
    this.interiorPos.y = 0.65;
    // Suit O2, Jetpack Fuel, and Integrity NO LONGER replenish automatically!
    // The player must click "Refill Suit" or activate the Suit Recharge Station.
  }

  private updateEvaPhysics(dt: number) {
    this.evaYaw -= this.mouseDeltaX * 0.0024;
    this.evaPitch = THREE.MathUtils.clamp(
      this.evaPitch - this.mouseDeltaY * 0.0024,
      -Math.PI * 0.48,
      Math.PI * 0.48
    );

    _euler.set(this.evaPitch, this.evaYaw, 0, 'YXZ');
    _q1.setFromEuler(_euler);

    const forward = _v1.set(0, 0, -1).applyQuaternion(_q1);
    const right = _v2.set(1, 0, 0).applyQuaternion(_q1);
    const up = _v3.set(0, 1, 0).applyQuaternion(_q1);

    const jetpackTier = this.equipment.jetpack;
    const accel = 20 + jetpackTier * 11;
    const maxEvaSpeed = 26 + jetpackTier * 14;
    const boosting = this.keys['ShiftLeft'] || this.keys['ShiftRight'];
    const boost = boosting ? 1.8 : 1.0;

    const isThrusting =
      this.keys['KeyW'] ||
      this.keys['KeyS'] ||
      this.keys['KeyA'] ||
      this.keys['KeyD'] ||
      this.keys['Space'] ||
      this.keys['ControlLeft'];

    if (this.jetpackFuel > 0) {
      if (isThrusting) {
        if (this.keys['KeyW']) this.evaVel.addScaledVector(forward, accel * boost * dt);
        if (this.keys['KeyS']) this.evaVel.addScaledVector(forward, -accel * boost * dt);
        if (this.keys['KeyA']) this.evaVel.addScaledVector(right, -accel * boost * dt);
        if (this.keys['KeyD']) this.evaVel.addScaledVector(right, accel * boost * dt);
        if (this.keys['Space']) this.evaVel.addScaledVector(up, accel * boost * dt);
        if (this.keys['ControlLeft']) this.evaVel.addScaledVector(up, -accel * boost * dt);

        const drainRate = boosting ? 13.5 : 7.0;
        this.jetpackFuel = Math.max(0, this.jetpackFuel - drainRate * dt);
        if (this.jetpackFuel === 0 && !this.fuelEmptyNotified) {
          this.fuelEmptyNotified = true;
          this.showToast(
            'Jetpack Fuel Depleted — Drifting!',
            'Use your Grappling Hook [3] to pull & swing around in space.',
            'warning'
          );
        }
      }

      if (this.dampenersEnabled) {
        this.evaVel.multiplyScalar(Math.exp(-2.1 * dt));
      } else {
        this.evaVel.multiplyScalar(Math.exp(-0.06 * dt));
      }

      if (this.evaVel.length() > maxEvaSpeed * boost) {
        this.evaVel.setLength(maxEvaSpeed * boost);
      }
    } else {
      // Out of Jetpack Fuel: Pure zero-G drifting! Only Grappling Hook changes trajectory.
      // Give a tiny minimum drift if completely stationary so the drifting state is unmistakable.
      if (this.evaVel.lengthSq() < 0.04 && !this.grappleActive) {
        this.evaVel.addScaledVector(forward, 0.35);
      }
    }

    this.evaPos.addScaledVector(this.evaVel, dt);
    this.collectNearbyPickups(3.2);

    for (const ast of this.asteroids) {
      if (ast.hp <= 0 || !ast.mesh.visible) continue;
      const dist = this.evaPos.distanceTo(ast.mesh.position);
      const minD = ast.radius + 1.0;
      if (dist < minD) {
        const push = _v4.subVectors(this.evaPos, ast.mesh.position).normalize();
        this.evaPos.copy(ast.mesh.position).addScaledVector(push, minD);
        this.evaVel.reflect(push).multiplyScalar(0.35);
      }
    }

    // Oxygen consumption in space
    this.oxygen = Math.max(0, this.oxygen - 1.15 * dt);
    if (this.oxygen <= 0) {
      this.suitHealth = Math.max(0, this.suitHealth - 4.5 * dt);
      if (this.suitHealth <= 0) {
        this.suitHealth = 45;
        this.oxygen = this.getMaxOxygen() * 0.25;
        this.activateReturnTether();
        this.showToast('Life Support Emergency Recall', 'Returned to ship. Click Refill Suit!', 'warning');
      }
    }
  }

  private updatePlanetPhysics(dt: number) {
    if (!this.activeSurface || !this.landedPlanet) return;

    this.evaYaw -= this.mouseDeltaX * 0.0024;
    this.evaPitch = THREE.MathUtils.clamp(
      this.evaPitch - this.mouseDeltaY * 0.0024,
      -Math.PI * 0.48,
      Math.PI * 0.48
    );

    const forward = new THREE.Vector3(-Math.sin(this.evaYaw), 0, -Math.cos(this.evaYaw));
    const right = new THREE.Vector3(Math.cos(this.evaYaw), 0, -Math.sin(this.evaYaw));

    const jetpackTier = this.equipment.jetpack;
    const walkSpeed = this.keys['ShiftLeft'] || this.keys['ShiftRight'] ? 15.0 : 9.5;
    const moveDir = _v1.set(0, 0, 0);
    if (this.keys['KeyW']) moveDir.add(forward);
    if (this.keys['KeyS']) moveDir.sub(forward);
    if (this.keys['KeyA']) moveDir.sub(right);
    if (this.keys['KeyD']) moveDir.add(right);

    if (moveDir.lengthSq() > 0) {
      moveDir.normalize();
      if (this.onGround) {
        this.evaVel.x = THREE.MathUtils.damp(this.evaVel.x, moveDir.x * walkSpeed, 12, dt);
        this.evaVel.z = THREE.MathUtils.damp(this.evaVel.z, moveDir.z * walkSpeed, 12, dt);
      } else {
        this.evaVel.x += moveDir.x * (16 + jetpackTier * 6) * dt;
        this.evaVel.z += moveDir.z * (16 + jetpackTier * 6) * dt;
      }
    } else if (this.onGround && !this.grappleActive) {
      this.evaVel.x *= Math.exp(-10 * dt);
      this.evaVel.z *= Math.exp(-10 * dt);
    }

    // Jump & Jetpack vertical thrust (uses fuel if hovering!)
    if (this.keys['Space']) {
      if (this.onGround) {
        this.evaVel.y = 10.5 + jetpackTier * 2.0;
        this.onGround = false;
      } else if (this.jetpackFuel > 0) {
        this.evaVel.y += (18 + jetpackTier * 6) * dt;
        this.jetpackFuel = Math.max(0, this.jetpackFuel - 10 * dt);
      }
    }

    // Gravity
    this.evaVel.y -= 21.0 * dt;
    this.evaPos.addScaledVector(this.evaVel, dt);

    // Clamp to expanded planet surface boundary (380x380m) & underground cavern walls
    this.evaPos.x = THREE.MathUtils.clamp(this.evaPos.x, -175, 175);
    this.evaPos.z = THREE.MathUtils.clamp(this.evaPos.z, -175, 175);
    this.activeSurface.clampCaveBounds(this.evaPos);

    const groundY = this.activeSurface.heightAt(this.evaPos.x, this.evaPos.z, this.evaPos.y);
    if (this.evaPos.y <= groundY + 1.65) {
      this.evaPos.y = groundY + 1.65;
      if (this.evaVel.y < 0) this.evaVel.y = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }

    // Underground cavern ceiling check
    const wasUnderground = this.isUnderground;
    this.isUnderground = this.activeSurface.isUndergroundAt(this.evaPos.x, this.evaPos.y, this.evaPos.z);
    if (this.isUnderground) {
      const ceil = this.activeSurface.ceilingAt(this.evaPos.x, this.evaPos.z);
      if (ceil !== null && this.evaPos.y > ceil - 1.2) {
        this.evaPos.y = ceil - 1.2;
        if (this.evaVel.y > 0) this.evaVel.y = 0;
      }
      this.headlamp.intensity = 3.2;
      if (!wasUnderground) {
        this.showToast('Entered Underground Mine', 'Use Extractor or Mining Laser on glowing mineral veins.', 'info');
      }
    } else {
      this.headlamp.intensity = 0;
    }

    // Biome Hazard & Oxygen check
    const cfg = BIOME_CONFIG[this.landedPlanet.biome];
    const suitTier = this.equipment.advanced_suit;
    let o2Drain = 0.85;
    this.hazardWarning = null;

    if (cfg.hazardLevel > 0) {
      if (suitTier < cfg.hazardLevel) {
        this.hazardWarning = `${cfg.hazardLabel} — Craft Advanced Space Suit!`;
        o2Drain = 2.4 * cfg.hazardLevel;
        this.suitHealth = Math.max(0, this.suitHealth - 2.8 * cfg.hazardLevel * dt);
      } else {
        this.hazardWarning = `${cfg.hazardLabel} (Shielded by Suit Tier ${suitTier})`;
      }
    }

    this.oxygen = Math.max(0, this.oxygen - o2Drain * dt);
    if (this.oxygen <= 0) {
      this.suitHealth = Math.max(0, this.suitHealth - 5.0 * dt);
    }
    if (this.suitHealth <= 0) {
      this.suitHealth = 50;
      this.oxygen = this.getMaxOxygen() * 0.25;
      this.boardShipInterior();
      this.showToast('Emergency Suit Recall', 'Returned to ship. Click Refill Suit to restore O2!', 'warning');
    }
  }

  private updateCameraAndActors(dt: number) {
    this.shipExterior.group.position.copy(this.shipPos);
    this.shipExterior.group.quaternion.copy(this.shipQuat);
    this.shipInterior.group.position.copy(this.shipPos);
    this.shipInterior.group.quaternion.copy(this.shipQuat);

    if (this.mode === 'pilot') {
      if (this.cameraMode === 'first') {
        _v1.set(0, 0.72, -2.9).applyQuaternion(this.shipQuat).add(this.shipPos);
        this.camera.position.copy(_v1);
        this.camera.quaternion.copy(this.shipQuat);
      } else {
        _v1.set(0, 4.6, 15.5).applyQuaternion(this.shipQuat).add(this.shipPos);
        this.camera.position.lerp(_v1, 1 - Math.exp(-10 * dt));
        _v2.set(0, 0.8, -14).applyQuaternion(this.shipQuat).add(this.shipPos);
        this.camera.lookAt(_v2);
      }
    } else if (this.mode === 'interior') {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 72, 8, dt);
      this.camera.updateProjectionMatrix();

      _v1.copy(this.interiorPos).applyQuaternion(this.shipQuat).add(this.shipPos);
      this.camera.position.copy(_v1);

      _euler.set(this.interiorPitch, this.interiorYaw, 0, 'YXZ');
      _q1.setFromEuler(_euler);
      this.camera.quaternion.copy(this.shipQuat).multiply(_q1);
    } else {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 74, 8, dt);
      this.camera.updateProjectionMatrix();

      _euler.set(this.evaPitch, this.evaYaw, 0, 'YXZ');
      _q1.setFromEuler(_euler);

      this.astronautMesh.position.copy(this.evaPos).add(new THREE.Vector3(0, -1.45, 0));
      _euler.set(0, this.evaYaw, 0);
      this.astronautMesh.quaternion.setFromEuler(_euler);

      if (this.cameraMode === 'first') {
        this.camera.position.copy(this.evaPos);
        this.camera.quaternion.copy(_q1);
      } else {
        const backOffset = _v1.set(0, 1.35, 5.2).applyQuaternion(_q1);
        this.camera.position.copy(this.evaPos).add(backOffset);
        this.camera.lookAt(this.evaPos.x, this.evaPos.y + 0.3, this.evaPos.z);
      }
    }

    // Keep distant stars infinite around camera
    if (this.starField) {
      this.starField.position.copy(this.camera.position);
    }
  }

  private updateWorldAnimationsAndDiscoveries(dt: number) {
    this.simTime += dt;
    if (this.scannerPulseCooldown > 0) {
      this.scannerPulseCooldown = Math.max(0, this.scannerPulseCooldown - dt);
    }

    if (this.scannerRing.visible) {
      this.scannerRingScale += 185 * dt;
      this.scannerRing.scale.setScalar(this.scannerRingScale);
      const mat = this.scannerRing.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.75 - this.scannerRingScale / 260);
      if (this.scannerRingScale > 260) {
        this.scannerRing.visible = false;
      }
    }

    this.shipInterior.holoEmitter.rotation.y += 1.4 * dt;
    this.shipInterior.holoEmitter.rotation.x += 0.7 * dt;

    if (!this.landedPlanet) {
      let nearestP: PlanetData | null = null;
      let nearestPDist = Infinity;
      let nearestS: StationData | null = null;
      let nearestSDist = Infinity;

      const refPos = this.mode === 'eva' ? this.evaPos : this.shipPos;

      for (const pRef of this.planetMeshes) {
        pRef.surfaceMesh.rotation.y += 0.03 * dt;
        for (const m of pRef.moons) {
          m.orbitPhase += m.orbitSpeed * dt;
          m.mesh.position.set(
            Math.cos(m.orbitPhase) * m.orbitDistance,
            0,
            Math.sin(m.orbitPhase) * m.orbitDistance
          );
        }

        const d = refPos.distanceTo(pRef.group.position);
        if (d < pRef.data.orbitRadius * 2.4 && !this.discoveredPlanetMap.has(pRef.data.id)) {
          pRef.data.discovered = true;
          this.discoveredPlanetMap.set(pRef.data.id, { ...pRef.data, discovered: true });
          soundEngine.playDiscovery();
          this.saveProgress();
          this.showToast(
            `Discovered ${pRef.data.name}!`,
            `${BIOME_CONFIG[pRef.data.biome].label} · Rare: ${MATERIALS[pRef.data.rareResource].shortName}`,
            'rare'
          );
        }

        if (d < pRef.data.orbitRadius && d < nearestPDist) {
          nearestPDist = d;
          nearestP = pRef.data;
        }
      }

      for (const sRef of this.stationRefs) {
        sRef.ring.rotation.z += 0.25 * dt;
        const d = refPos.distanceTo(sRef.group.position);
        if (d < 85) {
          if (!sRef.data.discovered) {
            sRef.data.discovered = true;
            soundEngine.playDiscovery();
            this.showToast(`Docking Range: ${sRef.data.name}`, 'Orbital station charted.', 'info');
          }
          if (d < nearestSDist) {
            nearestSDist = d;
            nearestS = sRef.data;
          }
        }
      }

      this.nearPlanet = nearestP;
      this.nearStation = nearestS;

      for (const ast of this.asteroids) {
        if (!ast.mesh.visible) continue;
        ast.mesh.rotation.x += ast.rotSpeed.x * dt;
        ast.mesh.rotation.y += ast.rotSpeed.y * dt;
      }

      for (const pk of this.pickups) {
        if (pk.collected) continue;
        pk.mesh.rotation.y += 1.6 * dt;
        pk.mesh.position.y += Math.sin(this.simTime * 2.2 + pk.bobPhase) * 0.012;
      }
    } else if (this.activeSurface) {
      const pAttr = this.activeSurface.particles.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pAttr.count; i++) {
        let py = pAttr.getY(i);
        py += (this.landedPlanet.biome === 'lava' ? 2.4 : -1.8) * dt;
        if (py < 0.5) py = 38;
        if (py > 40) py = 1;
        pAttr.setY(i, py);
      }
      pAttr.needsUpdate = true;
    }

    if (this.currentToast && this.simTime > this.toastExpireAt) {
      this.currentToast = null;
    }
  }

  private computeProjectedMarkers(): ProjectedMarker[] {
    const markers: ProjectedMarker[] = [];
    const camPos = this.camera.position;
    const camForward = _v4;
    this.camera.getWorldDirection(camForward);

    const project = (
      id: string,
      label: string,
      sublabel: string | undefined,
      worldPos: THREE.Vector3,
      color: string,
      kind: ProjectedMarker['kind']
    ) => {
      const dist = camPos.distanceTo(worldPos);
      if (dist < 4) return;
      _v1.copy(worldPos).sub(camPos);
      const inFront = _v1.dot(camForward) > 0;
      if (!inFront) return;

      _v2.copy(worldPos).project(this.camera);
      const x = (_v2.x + 1) * 0.5;
      const y = (-_v2.y + 1) * 0.5;
      if (x < 0.04 || x > 0.96 || y < 0.06 || y > 0.92) return;

      markers.push({ id, label, sublabel, x, y, distance: dist, color, kind, inFront });
    };

    if (this.mode === 'eva' || this.mode === 'planet') {
      project('ship_beacon', 'Your Spaceship', 'Safe Return', this.shipPos, '#f59e0b', 'ship');
    }

    const scannerOn = this.simTime < this.scannerActiveUntil;

    if (!this.landedPlanet) {
      for (const p of this.planets) {
        const d = camPos.distanceTo(_v3.set(...p.position));
        if (d < 1650 || p.discovered || scannerOn) {
          project(
            p.id,
            p.name,
            `${BIOME_CONFIG[p.biome].label.split(' ')[0]} · ${MATERIALS[p.rareResource].shortName}`,
            _v3.set(...p.position),
            p.atmosphereColor,
            'planet'
          );
        }
      }
      for (const s of this.stations) {
        project(s.id, s.name, 'Space Station', _v3.set(...s.position), '#38bdf8', 'station');
      }
      if (scannerOn) {
        let shown = 0;
        for (const ast of this.asteroids) {
          if (!ast.mesh.visible || ast.hp <= 0) continue;
          if (camPos.distanceTo(ast.mesh.position) < 260 && shown < 8) {
            shown++;
            project(
              ast.id,
              MATERIALS[ast.material].shortName,
              'Asteroid',
              ast.mesh.position,
              MATERIALS[ast.material].color,
              'resource'
            );
          }
        }
      }
    } else if (this.activeSurface) {
      if (!this.isUnderground) {
        project(
          'cave_entrance',
          'Underground Mine',
          'Mining Cavern',
          this.activeSurface.caveEntrancePos,
          '#f59e0b',
          'cave'
        );
      }
      for (const node of this.activeSurface.mineables) {
        if (!node.mesh.visible || node.hp <= 0) continue;
        if (node.isDiscovery && !node.discovered) {
          project(node.id, 'Ancient Relic', 'Discovery', node.mesh.position, '#a855f7', 'discovery');
        } else if (scannerOn || this.isUnderground) {
          if (camPos.distanceTo(node.mesh.position) < 75) {
            project(
              node.id,
              MATERIALS[node.material].shortName,
              'Underground Vein',
              node.mesh.position,
              MATERIALS[node.material].color,
              'resource'
            );
          }
        }
      }
    }

    return markers.slice(0, 18);
  }

  private showToast(title: string, detail: string | undefined, tone: ToastNotice['tone']) {
    this.currentToast = {
      id: this.toastCounter++,
      title,
      detail,
      tone,
    };
    this.toastExpireAt = this.simTime + 3.8;
  }

  private emitHud() {
    const distanceToShip =
      this.mode === 'eva' || this.mode === 'planet' ? this.evaPos.distanceTo(this.shipPos) : 0;

    // Combine discovered planets + active streamed planets for the Codex
    const mergedMap = new Map<string, PlanetData>();
    for (const p of this.discoveredPlanetMap.values()) {
      mergedMap.set(p.id, p);
    }
    for (const p of this.planets) {
      if (!mergedMap.has(p.id)) mergedMap.set(p.id, p);
    }

    this.onHudUpdate({
      started: this.started,
      paused: this.paused,
      pointerLocked: this.pointerLocked,
      universeSeed: this.universeSeed,
      currentSector: this.currentSector,
      mode: this.mode,
      cameraMode: this.cameraMode,
      activeTool: this.activeTool,
      oxygen: this.oxygen,
      maxOxygen: this.getMaxOxygen(),
      jetpackFuel: this.jetpackFuel,
      maxJetpackFuel: this.getMaxJetpackFuel(),
      suitHealth: this.suitHealth,
      maxSuitHealth: this.maxSuitHealth,
      shipHull: this.shipHull,
      maxShipHull: this.maxShipHull,
      shipBoost: this.shipBoost,
      shipSpeed: Math.round(this.shipVel.length()),
      evaSpeed: Math.round(this.evaVel.length()),
      dampenersEnabled: this.dampenersEnabled,
      isDrifting: this.mode === 'eva' && this.jetpackFuel <= 0,
      isUnderground: this.isUnderground,
      grappleActive: this.grappleActive,
      grappleDistance: this.grappleActive ? Math.round(this.evaPos.distanceTo(this.grapplePoint)) : 0,
      nearPlanet: this.nearPlanet,
      landedPlanet: this.landedPlanet,
      nearStation: this.nearStation,
      distanceToShip: Math.round(distanceToShip),
      canReturnTether: this.mode === 'eva',
      contextPrompt: this.getContextPrompt(),
      suitInventory: { ...this.suitInventory },
      shipStorage: { ...this.shipStorage },
      equipment: { ...this.equipment },
      discoveredPlanets: Array.from(this.discoveredPlanetMap.keys()),
      allPlanets: Array.from(mergedMap.values()),
      stations: [...this.stations],
      projectedMarkers: this.started && this.activeModal === 'none' ? this.computeProjectedMarkers() : [],
      scannerPulseCooldown: this.scannerPulseCooldown,
      scannerActiveUntil: this.scannerActiveUntil,
      activeModal: this.activeModal,
      toast: this.currentToast,
      crosshairTarget: this.crosshairTarget,
      hazardWarning: this.hazardWarning,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;

      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);

      if (this.started && !this.paused && this.activeModal === 'none') {
        if (this.mode === 'pilot') this.updatePilotPhysics(dt);
        else if (this.mode === 'interior') this.updateInteriorPhysics(dt);
        else if (this.mode === 'eva') this.updateEvaPhysics(dt);
        else if (this.mode === 'planet') this.updatePlanetPhysics(dt);

        this.updateToolsAndTargeting(dt);
      } else {
        if (!this.started) {
          this.simTime += dt;
          const angle = this.simTime * 0.14;
          this.camera.position.set(
            this.shipPos.x + Math.sin(angle) * 20,
            this.shipPos.y + 6.5,
            this.shipPos.z + Math.cos(angle) * 20
          );
          this.camera.lookAt(this.shipPos);
        }
      }

      this.mouseDeltaX = 0;
      this.mouseDeltaY = 0;

      if (this.started) {
        this.updateCameraAndActors(dt);
      } else {
        this.shipExterior.group.position.copy(this.shipPos);
        this.shipExterior.group.quaternion.copy(this.shipQuat);
        if (this.starField) {
          this.starField.position.copy(this.camera.position);
        }
      }

      this.updateWorldAnimationsAndDiscoveries(dt);

      this.renderer.render(this.scene, this.camera);

      this.hudEmitTimer += dt;
      if (this.hudEmitTimer >= 0.08) {
        this.hudEmitTimer = 0;
        this.emitHud();
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export function getMaterialList(): MaterialId[] {
  return MATERIAL_ORDER;
}
