import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from './audio';
import {
  BIOME_CONFIG,
  CRAFT_RECIPES,
  createStarterEquipment,
  createStarterShipStorage,
  createStarterSuitInventory,
  FISH_SELL_PRICE,
  FISH_SPECIES,
  getRecipeCost,
  MATERIAL_SELL_PRICES,
  MATERIALS,
  MATERIAL_ORDER,
  SHOP_ITEMS,
  TUTORIAL_STEPS,
} from './constants';
import {
  buildAstronautModel,
  buildHeldToolViewmodel,
  buildPlanetAnimal,
  buildPlanetMesh,
  buildPlanetSurface,
  buildSpaceshipExterior,
  buildSpaceshipInterior,
  buildSpaceStation,
  ForageBushRef,
  MineableNode,
  PlanetAnimalRef,
  PlanetFishRef,
  PlanetMeshRefs,
  PlanetSurfaceRefs,
  SpaceshipExteriorRefs,
  SpaceshipInteriorRefs,
  StationRefs,
} from './models';
import { createRadialGlowTexture } from './textures';
import {
  AutopilotMode,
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
  ShopItem,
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
const _mat4 = new THREE.Matrix4();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _altUp = new THREE.Vector3(0, 0, 1);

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

interface SpaceMeteor {
  group: THREE.Group;
  rockMesh: THREE.Mesh;
  trailMesh: THREE.Mesh;
  velocity: THREE.Vector3;
  radius: number;
  hp: number;
  maxHp: number;
  reward: MaterialId;
  rotSpeed: THREE.Vector3;
}

const SAVE_KEY = 'aetheris_space_explorer_save_v2';

interface SavedProgress {
  universeSeed: number;
  suitInventory: MaterialCounts;
  shipStorage: MaterialCounts;
  equipment: EquipmentState;
  discoveredPlanets: PlanetData[];
  shipHull: number;
  hunger?: number;
  food?: number;
  tamedWolvesCount?: number;
  tutorialStep?: number;
  tutorialDismissed?: boolean;
  credits?: number;
  fishCount?: number;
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
  private shipLaserLineR!: THREE.Line;
  private grappleLine!: THREE.Line;
  private fishingLine!: THREE.Line;
  private fishingBobber!: THREE.Group;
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
  private hunger = 100;
  private maxHunger = 100;
  private food = 4;
  private tamedWolvesCount = 0;
  private interiorWolves: PlanetAnimalRef[] = [];
  private starvationNotified = false;

  // Space Meteors
  private meteors: SpaceMeteor[] = [];
  private meteorImpactCooldown = 0;

  // Grapple state
  private grappleActive = false;
  private grapplePoint = new THREE.Vector3();
  private grappleLength = 0;
  private grappleAttachedToShip = false;
  private grappleLocalOffset = new THREE.Vector3();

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
  private credits = 150;
  private fishCount = 0;
  private fishingState: 'idle' | 'waiting' | 'biting' = 'idle';
  private fishingBiteTimer = 0;
  private fishingWindowTimer = 0;
  private targetFish: PlanetFishRef | null = null;
  private landedPlanet: PlanetData | null = null;
  private nearPlanet: PlanetData | null = null;
  private nearStation: StationData | null = null;
  private hazardWarning: string | null = null;

  // Autopilot state
  public readonly LUNA_PROXIMITY_RANGE = 35;
  private autopilotActive = false;
  private autopilotMode: AutopilotMode = 'off';
  private autopilotTargetName: string | null = null;
  private autopilotTargetPos = new THREE.Vector3();
  private autopilotStopDist = 54;
  private autopilotTargetKind: 'planet' | 'station' | 'home' = 'planet';
  private onLunaToggleRequested?: () => void;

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

  // Interactive skippable tutorial
  private tutorialStep = 0;
  private tutorialDismissed = false;
  private tutorialFlightTimer = 0;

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
    this.initMeteorPool();
    this.applyShipSizeUpgrades();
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
      this.maxShipHull = this.getMaxShipHull();
      if (Array.isArray(parsed.discoveredPlanets)) {
        for (const p of parsed.discoveredPlanets) {
          this.discoveredPlanetMap.set(p.id, { ...p, discovered: true });
        }
      }
      if (typeof parsed.shipHull === 'number') {
        this.shipHull = THREE.MathUtils.clamp(parsed.shipHull, 15, this.maxShipHull);
      }
      if (typeof parsed.hunger === 'number') {
        this.hunger = THREE.MathUtils.clamp(parsed.hunger, 10, this.maxHunger);
      }
      if (typeof parsed.food === 'number') {
        this.food = Math.max(0, Math.round(parsed.food));
      }
      if (typeof parsed.tamedWolvesCount === 'number') {
        this.tamedWolvesCount = Math.max(0, Math.round(parsed.tamedWolvesCount));
      }
      if (typeof parsed.tutorialStep === 'number') {
        this.tutorialStep = THREE.MathUtils.clamp(Math.round(parsed.tutorialStep), 0, TUTORIAL_STEPS.length - 1);
      }
      if (typeof parsed.tutorialDismissed === 'boolean') {
        this.tutorialDismissed = parsed.tutorialDismissed;
      }
      if (typeof parsed.credits === 'number') {
        this.credits = Math.max(0, Math.round(parsed.credits));
      }
      if (typeof parsed.fishCount === 'number') {
        this.fishCount = Math.max(0, Math.round(parsed.fishCount));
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
        hunger: this.hunger,
        food: this.food,
        tamedWolvesCount: this.tamedWolvesCount,
        tutorialStep: this.tutorialStep,
        tutorialDismissed: this.tutorialDismissed,
        credits: this.credits,
        fishCount: this.fishCount,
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

    const lineGeo1R = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.shipLaserLineR = new THREE.Line(
      lineGeo1R,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 })
    );
    this.shipLaserLineR.frustumCulled = false;
    this.shipLaserLineR.visible = false;
    this.scene.add(this.shipLaserLineR);

    const lineGeo2 = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.grappleLine = new THREE.Line(
      lineGeo2,
      new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.95 })
    );
    this.grappleLine.frustumCulled = false;
    this.grappleLine.visible = false;
    this.scene.add(this.grappleLine);

    const lineGeoFish = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.fishingLine = new THREE.Line(
      lineGeoFish,
      new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.85 })
    );
    this.fishingLine.frustumCulled = false;
    this.fishingLine.visible = false;
    this.scene.add(this.fishingLine);

    this.fishingBobber = new THREE.Group();
    const bobTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    const bobBottom = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    );
    const bobRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.03, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee })
    );
    bobRing.rotation.x = Math.PI / 2;
    this.fishingBobber.add(bobTop, bobBottom, bobRing);
    this.fishingBobber.visible = false;
    this.scene.add(this.fishingBobber);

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
    const streamAnchor = this.mode === 'eva' ? this.evaPos : this.shipPos;
    const [sx, sy, sz] = getSectorCoords(streamAnchor.x, streamAnchor.y, streamAnchor.z);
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
    soundEngine.startBackgroundMusic();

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
      this.shipLaserLineR.visible = false;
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
      } else if (e.code === 'KeyO' && this.activeModal === 'shop') {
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
      case 'KeyO':
        this.setActiveModal('shop');
        break;
      case 'KeyM':
        this.setActiveModal('starmap');
        break;
      case 'KeyK':
        this.onLunaToggleRequested?.();
        break;
      case 'KeyH':
        this.eatFood();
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
      case 'Digit6':
        if (this.equipment.fishing_rod > 0) this.setActiveTool('fishing_rod');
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
    soundEngine.startBackgroundMusic();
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
    if (modal === 'crafting') {
      this.advanceTutorialStep(2);
    }
    if (modal !== 'none') {
      this.resetFishing();
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    }
    this.isPrimaryDown = false;
    this.isSecondaryDown = false;
    this.laserLine.visible = false;
    this.shipLaserLineR.visible = false;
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
    if (tool === 'fishing_rod' && this.equipment.fishing_rod === 0) return;
    if (tool !== 'fishing_rod') {
      this.resetFishing();
    }
    this.activeTool = tool;

    const toolColors: Record<ToolId, number> = {
      hand_beam: 0x38bdf8,
      mining_laser: 0xef4444,
      grappling_hook: 0xf59e0b,
      repair_tool: 0x22c55e,
      scanner: 0xa855f7,
      fishing_rod: 0x06b6d4,
    };
    (this.heldTool.accentMesh.material as THREE.MeshBasicMaterial).color.setHex(toolColors[tool]);
    this.heldTool.rodMesh.visible = tool === 'fishing_rod';
    this.emitHud();
  }

  public getUnlockedTools(): ToolId[] {
    const list: ToolId[] = ['hand_beam'];
    if (this.equipment.mining_laser > 0) list.push('mining_laser');
    if (this.equipment.grappling_hook > 0) list.push('grappling_hook');
    if (this.equipment.repair_tool > 0) list.push('repair_tool');
    if (this.equipment.scanner > 0) list.push('scanner');
    if (this.equipment.fishing_rod > 0) list.push('fishing_rod');
    return list;
  }

  public getMaxOxygen(): number {
    return 100 + this.equipment.oxygen_tank * 120;
  }

  public getMaxJetpackFuel(): number {
    return 100 + this.equipment.jetpack * 80;
  }

  public getShipScaleFactor(): number {
    return 1 + this.equipment.ship_size * 0.28;
  }

  public getInteriorScale(): { x: number; y: number; z: number } {
    const t = this.equipment.ship_size;
    return {
      x: 1 + t * 0.25,
      y: 1 + t * 0.08,
      z: 1 + t * 0.28,
    };
  }

  public getMaxShipHull(): number {
    return 100 + this.equipment.ship_size * 60;
  }

  public getMaxInteriorWolves(): number {
    const t = this.equipment.ship_size;
    if (t <= 0) return 0;
    if (t === 1) return 3;
    if (t === 2) return 6;
    return 10;
  }

  private syncInteriorWolves() {
    if (!this.shipInterior) return;

    for (const w of this.interiorWolves) {
      this.shipInterior.group.remove(w.group);
      w.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material?.dispose();
        }
      });
    }
    this.interiorWolves = [];

    const capacity = this.getMaxInteriorWolves();
    const count = Math.min(this.tamedWolvesCount, capacity);
    if (count <= 0) return;

    const intS = this.getInteriorScale();
    const slots: Array<{ x: number; z: number; yaw: number }> = [
      { x: 1.05, z: -2.45, yaw: -0.45 },
      { x: -0.9, z: 1.35, yaw: 0.65 },
      { x: 1.05, z: 2.35, yaw: -2.3 },
      { x: -0.85, z: -1.75, yaw: 0.45 },
      { x: 0.95, z: 3.8, yaw: -2.7 },
      { x: -0.95, z: 3.75, yaw: 2.5 },
      { x: 0.15, z: 0.9, yaw: Math.PI },
      { x: -0.25, z: 2.9, yaw: 0.3 },
      { x: 0.45, z: -1.1, yaw: -0.8 },
      { x: -0.45, z: 4.1, yaw: 2.9 },
    ];

    for (let i = 0; i < count; i++) {
      const slot = slots[i % slots.length];
      const wolf = buildPlanetAnimal(
        `interior_wolf_${i}`,
        'wolf',
        'forest',
        new THREE.Vector3(slot.x, -1.0, slot.z),
        (i + 1) * 0.31,
        true
      );
      wolf.group.scale.set(0.82 / intS.x, 0.82 / intS.y, 0.82 / intS.z);
      wolf.group.rotation.y = slot.yaw;
      this.shipInterior.group.add(wolf.group);
      this.interiorWolves.push(wolf);
    }
  }

  private applyShipSizeUpgrades() {
    this.maxShipHull = this.getMaxShipHull();
    if (this.shipExterior) {
      this.shipExterior.group.scale.setScalar(this.getShipScaleFactor());
      this.shipExterior.upgradePods.forEach((pod, idx) => {
        pod.visible = this.equipment.ship_size >= idx + 1;
      });
    }
    if (this.shipInterior) {
      const s = this.getInteriorScale();
      this.shipInterior.group.scale.set(s.x, s.y, s.z);
      this.syncInteriorWolves();
    }
  }

  public nextTutorialStep() {
    if (this.tutorialDismissed) return;
    if (this.tutorialStep >= TUTORIAL_STEPS.length - 1) {
      this.tutorialDismissed = true;
      this.showToast('Tutorial Complete', 'Safe travels across the infinite universe, Explorer!', 'success');
    } else {
      this.tutorialStep += 1;
    }
    this.saveProgress();
    this.emitHud();
  }

  public skipTutorial() {
    this.tutorialDismissed = true;
    this.saveProgress();
    this.emitHud();
  }

  public restartTutorial() {
    this.tutorialDismissed = false;
    this.tutorialStep = 0;
    this.tutorialFlightTimer = 0;
    this.saveProgress();
    this.emitHud();
  }

  private advanceTutorialStep(expectedStep: number) {
    if (this.tutorialDismissed || this.tutorialStep !== expectedStep) return;
    if (this.tutorialStep >= TUTORIAL_STEPS.length - 1) {
      this.tutorialDismissed = true;
      soundEngine.playDiscovery();
      this.showToast('Tutorial Complete!', 'You are ready to conquer deep space.', 'success');
    } else {
      this.tutorialStep += 1;
      soundEngine.playTone(420, 620, 0.14, 'sine', 0.04);
    }
    this.saveProgress();
  }

  public eatFood(): { ok: boolean; message: string } {
    if (this.food <= 0) {
      this.showToast('No Food Rations', 'Harvest Starberry Bushes [E] or hunt wildlife on planets.', 'warning');
      return { ok: false, message: 'No food rations available.' };
    }
    this.food -= 1;
    this.hunger = Math.min(this.maxHunger, this.hunger + 35);
    this.suitHealth = Math.min(this.maxSuitHealth, this.suitHealth + 10);
    this.starvationNotified = false;
    this.advanceTutorialStep(3);
    soundEngine.playPickup(false);
    this.showToast('Ate Food Ration', `+35 Hunger · ${this.food} Food remaining.`, 'success');
    this.saveProgress();
    this.emitHud();
    return {
      ok: true,
      message: `Ate 1 food ration. Hunger is now ${Math.round(this.hunger)}%, ${this.food} food left.`,
    };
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
    this.advanceTutorialStep(3);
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
    if (id === 'ship_size') {
      this.applyShipSizeUpgrades();
      this.shipHull = Math.min(this.maxShipHull, this.shipHull + 60);
    }
    if (recipe.equippableTool) {
      this.setActiveTool(recipe.equippableTool);
    }

    soundEngine.playCraft();
    if (id === 'ship_size' && this.tamedWolvesCount > 0) {
      this.showToast(
        `Crafted ${recipe.name} — Pet Wolves Aboard!`,
        `Your expanded cabin now houses your pet ${this.tamedWolvesCount === 1 ? 'wolf' : 'wolves'} inside.`,
        'success'
      );
    } else {
      this.showToast(`Crafted ${recipe.name}`, `Tier ${nextTier} active and ready.`, 'success');
    }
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
    this.applyShipSizeUpgrades();
    this.shipHull = this.maxShipHull;
    this.oxygen = 100;
    this.jetpackFuel = 100;
    this.hunger = 100;
    this.food = 4;
    this.credits = 150;
    this.fishCount = 0;
    this.resetFishing();
    this.tamedWolvesCount = 0;
    this.syncInteriorWolves();
    this.starvationNotified = false;
    this.suitHealth = 100;
    this.fuelEmptyNotified = false;
    this.autopilotActive = false;
    this.autopilotMode = 'off';
    this.autopilotTargetName = null;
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
    this.advanceTutorialStep(2);
    if (!this.autopilotActive) {
      this.shipVel.multiplyScalar(0.15);
      this.shipAngVel.set(0, 0, 0);
    }
    this.interiorPos.set(0, 0.65, -2.2);
    this.interiorYaw = 0;
    this.interiorPitch = 0;
    this.updateVisibilityForMode();
    soundEngine.playTone(260, 340, 0.12, 'sine', 0.05);
    this.showToast(
      'Cabin Mode',
      this.autopilotActive
        ? `Autopilot flying to ${this.autopilotTargetName}. Walk freely inside.`
        : 'Click Refill Suit at the O2 station to replenish O2 & Jetpack Fuel.',
      'info'
    );
    this.emitHud();
  }

  private sitAtPilotConsole() {
    this.mode = 'pilot';
    this.updateVisibilityForMode();
    soundEngine.playTone(340, 480, 0.12, 'sine', 0.05);
    this.emitHud();
  }

  public setOnLunaToggle(cb: () => void) {
    this.onLunaToggleRequested = cb;
  }

  public isLunaInRange(): boolean {
    if (this.mode === 'pilot' || this.mode === 'interior') return true;
    if (this.equipment.luna_relay >= 1) return true;
    return this.evaPos.distanceTo(this.shipPos) <= this.LUNA_PROXIMITY_RANGE;
  }

  public notifyLunaOutOfRange() {
    this.showToast(
      'Luna Out of Range',
      `Move within ${this.LUNA_PROXIMITY_RANGE}m of your ship or craft the Luna Comms Relay.`,
      'warning'
    );
    this.emitHud();
  }

  public disengageAutopilot(notify = true) {
    if (!this.autopilotActive) return;
    this.autopilotActive = false;
    this.autopilotMode = 'off';
    this.autopilotTargetName = null;
    if (notify) {
      this.showToast('Autopilot Disengaged', 'Manual flight control restored.', 'info');
    }
    this.emitHud();
  }

  public brakeShip() {
    this.autopilotActive = false;
    this.autopilotMode = 'off';
    this.autopilotTargetName = null;
    this.shipVel.set(0, 0, 0);
    this.shipAngVel.set(0, 0, 0);
    soundEngine.playTone(240, 140, 0.16, 'triangle', 0.05);
    this.showToast('Inertial Brakes Engaged', 'Spaceship brought to a full stop.', 'info');
    this.emitHud();
  }

  public setAutopilot(
    enabled: boolean,
    destination?: string,
    mode?: 'space_drift' | 'planet'
  ): {
    ok: boolean;
    autopilotActive: boolean;
    autopilotMode: AutopilotMode;
    targetName: string | null;
    distanceMeters: number;
    message: string;
  } {
    if (!enabled) {
      this.disengageAutopilot(true);
      return {
        ok: true,
        autopilotActive: false,
        autopilotMode: 'off',
        targetName: null,
        distanceMeters: 0,
        message: 'Autopilot disengaged. Manual flight control active.',
      };
    }

    if (this.landedPlanet || this.mode === 'planet') {
      return {
        ok: false,
        autopilotActive: false,
        autopilotMode: this.autopilotMode,
        targetName: null,
        distanceMeters: 0,
        message: `Ship is currently landed on ${this.landedPlanet?.name ?? 'a planet'}. Launch to orbit before engaging autopilot.`,
      };
    }

    const query = (destination || '').trim().toLowerCase();
    const wantSpaceDrift =
      mode === 'space_drift' ||
      query === 'space_drift' ||
      query === 'space' ||
      query === 'drift' ||
      query === 'deep_space';

    if (wantSpaceDrift) {
      this.autopilotActive = true;
      this.autopilotMode = 'space_drift';
      this.autopilotTargetName = 'Deep Space Drift';
      this.autopilotStopDist = 0;
      soundEngine.playTone(320, 480, 0.18, 'sine', 0.05);
      this.showToast(
        'Autopilot: Space Drift',
        'Cruising endlessly through deep space. Walk inside or steer manually anytime.',
        'info'
      );
      this.emitHud();
      return {
        ok: true,
        autopilotActive: true,
        autopilotMode: 'space_drift',
        targetName: 'Deep Space Drift',
        distanceMeters: 0,
        message: 'Space drift autopilot engaged. The ship is now drifting steadily forward through open space.',
      };
    }

    if (query === 'home' || query === 'home_sector' || query === 'origin' || query === '0,0,0') {
      this.autopilotTargetPos.set(0, 12, 40);
      this.autopilotTargetName = 'Home Sector (0,0,0)';
      this.autopilotStopDist = 24;
      this.autopilotTargetKind = 'home';
    } else if (query === 'nearest_station' || query === 'station' || query === 'space station') {
      let bestStation: StationData | null = null;
      let bestDist = Infinity;
      for (const s of this.stations) {
        const d = this.shipPos.distanceTo(_v1.set(...s.position));
        if (d < bestDist) {
          bestDist = d;
          bestStation = s;
        }
      }
      if (!bestStation) {
        return {
          ok: false,
          autopilotActive: false,
          autopilotMode: 'off',
          targetName: null,
          distanceMeters: 0,
          message: 'No space stations detected in nearby sectors.',
        };
      }
      this.autopilotTargetPos.set(...bestStation.position);
      this.autopilotTargetName = bestStation.name;
      this.autopilotStopDist = 38;
      this.autopilotTargetKind = 'station';
    } else if (
      query &&
      query !== 'nearest_planet' &&
      query !== 'planet' &&
      query !== 'closest_planet' &&
      query !== 'undiscovered_planet' &&
      query !== 'new_planet'
    ) {
      const candidates = [...this.planets, ...Array.from(this.discoveredPlanetMap.values())];
      const matchedPlanet =
        candidates.find((p) => p.name.toLowerCase() === query) ||
        candidates.find((p) => p.name.toLowerCase().includes(query));

      if (matchedPlanet) {
        this.autopilotTargetPos.set(...matchedPlanet.position);
        this.autopilotTargetName = matchedPlanet.name;
        this.autopilotStopDist = matchedPlanet.radius + 54;
        this.autopilotTargetKind = 'planet';
      } else {
        const matchedStation =
          this.stations.find((s) => s.name.toLowerCase() === query) ||
          this.stations.find((s) => s.name.toLowerCase().includes(query));
        if (matchedStation) {
          this.autopilotTargetPos.set(...matchedStation.position);
          this.autopilotTargetName = matchedStation.name;
          this.autopilotStopDist = 38;
          this.autopilotTargetKind = 'station';
        } else {
          const nearbyNames = this.planets
            .slice()
            .sort(
              (a, b) =>
                this.shipPos.distanceTo(_v1.set(...a.position)) -
                this.shipPos.distanceTo(_v2.set(...b.position))
            )
            .slice(0, 4)
            .map((p) => p.name)
            .join(', ');
          return {
            ok: false,
            autopilotActive: false,
            autopilotMode: 'off',
            targetName: null,
            distanceMeters: 0,
            message: `Destination "${destination}" not found in sensor range. Nearby planets are: ${nearbyNames}.`,
          };
        }
      }
    } else {
      const wantUndiscovered = query === 'undiscovered_planet' || query === 'new_planet';
      const sorted = this.planets
        .slice()
        .map((p) => ({
          planet: p,
          dist: this.shipPos.distanceTo(_v1.set(...p.position)),
        }))
        .sort((a, b) => a.dist - b.dist);

      let chosen = sorted.find(
        (entry) =>
          (!wantUndiscovered || !entry.planet.discovered) &&
          entry.dist > entry.planet.radius + 78
      );
      if (!chosen) {
        chosen = sorted.find((entry) => entry.dist > entry.planet.radius + 78) || sorted[0];
      }

      if (!chosen) {
        return {
          ok: false,
          autopilotActive: false,
          autopilotMode: 'off',
          targetName: null,
          distanceMeters: 0,
          message: 'No planets found in nearby sectors.',
        };
      }

      this.autopilotTargetPos.set(...chosen.planet.position);
      this.autopilotTargetName = chosen.planet.name;
      this.autopilotStopDist = chosen.planet.radius + 54;
      this.autopilotTargetKind = 'planet';
    }

    this.autopilotActive = true;
    this.autopilotMode = 'planet';
    const distMeters = Math.max(
      0,
      Math.round(this.shipPos.distanceTo(this.autopilotTargetPos) - this.autopilotStopDist)
    );
    soundEngine.playTone(380, 580, 0.18, 'sine', 0.06);
    this.showToast(
      'Autopilot: Planet Approach',
      `Drifting toward ${this.autopilotTargetName} (${distMeters}m).`,
      'info'
    );
    this.emitHud();

    return {
      ok: true,
      autopilotActive: true,
      autopilotMode: 'planet',
      targetName: this.autopilotTargetName,
      distanceMeters: distMeters,
      message: `Planet autopilot engaged. Drifting toward ${this.autopilotTargetName}, approximately ${distMeters} meters away.`,
    };
  }

  public executeShipAction(action: string): { ok: boolean; message: string } {
    switch (action) {
      case 'land': {
        if (this.landedPlanet) {
          return { ok: false, message: `Already landed on ${this.landedPlanet.name}.` };
        }
        if (this.mode !== 'pilot' && this.mode !== 'interior') {
          return { ok: false, message: 'Board the ship first before landing.' };
        }
        if (!this.nearPlanet) {
          return {
            ok: false,
            message: 'No planet is currently within orbital landing range. Engage planet autopilot to approach a planet first.',
          };
        }
        const planetName = this.nearPlanet.name;
        this.autopilotActive = false;
        this.autopilotMode = 'off';
        this.autopilotTargetName = null;
        this.landOnPlanet(this.nearPlanet);
        return { ok: true, message: `Touchdown confirmed on ${planetName}.` };
      }
      case 'launch': {
        if (!this.landedPlanet) {
          return { ok: false, message: 'Ship is already in space.' };
        }
        const prev = this.landedPlanet.name;
        this.launchFromPlanet();
        return { ok: true, message: `Launched from ${prev} back into orbit.` };
      }
      case 'scan': {
        if (this.equipment.scanner === 0 && this.mode !== 'pilot') {
          return { ok: false, message: 'Deep Scanner has not been crafted yet.' };
        }
        if (this.scannerPulseCooldown > 0) {
          return {
            ok: false,
            message: `Scanner recharging, ready in ${Math.ceil(this.scannerPulseCooldown)} seconds.`,
          };
        }
        this.triggerScannerPulse();
        return { ok: true, message: 'Deep scanner pulse transmitted.' };
      }
      case 'refill_suit': {
        if (this.mode !== 'interior') {
          return {
            ok: false,
            message: 'You must be inside the spaceship cabin to refill your suit.',
          };
        }
        this.refillSuit();
        return {
          ok: true,
          message: 'Suit oxygen, jetpack fuel, and integrity refilled to 100%.',
        };
      }
      case 'walk_interior': {
        if (this.mode === 'interior') {
          return { ok: true, message: 'Already walking inside the ship cabin.' };
        }
        if (this.mode !== 'pilot') {
          return { ok: false, message: 'You are outside the ship. Board the ship first.' };
        }
        this.enterInteriorFromPilot();
        return { ok: true, message: 'Stepped away from the pilot seat into the ship cabin.' };
      }
      case 'pilot_seat': {
        if (this.mode === 'pilot') {
          return { ok: true, message: 'Already seated at the pilot console.' };
        }
        if (this.mode !== 'interior') {
          return { ok: false, message: 'Board the ship interior first.' };
        }
        this.sitAtPilotConsole();
        return { ok: true, message: 'Seated at the pilot console.' };
      }
      case 'exit_ship': {
        if (this.mode !== 'pilot' && this.mode !== 'interior') {
          return { ok: false, message: 'You are already outside the spaceship.' };
        }
        if (this.landedPlanet) {
          this.autopilotActive = false;
          this.autopilotMode = 'off';
          this.autopilotTargetName = null;
        }
        this.quickExitShip();
        return {
          ok: true,
          message: this.landedPlanet
            ? `Exited airlock onto ${this.landedPlanet.name}.`
            : this.autopilotActive
            ? `Exited airlock into zero-G space. Ship autopilot (${this.autopilotTargetName}) remains active.`
            : 'Exited airlock into zero-G space.',
        };
      }
      case 'board_ship': {
        if (this.mode === 'interior' || this.mode === 'pilot') {
          return { ok: true, message: 'Already aboard the spaceship.' };
        }
        if (this.mode === 'eva') {
          this.activateReturnTether();
          return { ok: true, message: 'Emergency tether engaged. Returned inside airlock.' };
        }
        const dist = this.evaPos.distanceTo(this.shipPos);
        if (dist < 22) {
          this.boardShipInterior();
          return { ok: true, message: 'Boarded spaceship cabin.' };
        }
        return {
          ok: false,
          message: `You are ${Math.round(dist)} meters from the landed ship. Move closer to board.`,
        };
      }
      case 'toggle_camera': {
        this.toggleCameraMode();
        return {
          ok: true,
          message: `Camera switched to ${this.cameraMode}-person perspective.`,
        };
      }
      case 'brake': {
        if (this.mode !== 'pilot' && this.mode !== 'interior') {
          return { ok: false, message: 'Ship brakes are only available aboard the ship.' };
        }
        this.brakeShip();
        return { ok: true, message: 'Full inertial brakes applied. Ship stopped.' };
      }
      case 'eat_food': {
        return this.eatFood();
      }
      default:
        return { ok: false, message: `Unknown ship action: ${action}` };
    }
  }

  public getShipTelemetry() {
    const nearbyPlanets = this.planets
      .slice()
      .map((p) => ({
        name: p.name,
        biome: BIOME_CONFIG[p.biome].label,
        distanceMeters: Math.round(this.shipPos.distanceTo(_v1.set(...p.position))),
        discovered: p.discovered || this.discoveredPlanetMap.has(p.id),
        rareResource: MATERIALS[p.rareResource].shortName,
      }))
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, 5);

    const nearbyStations = this.stations
      .slice()
      .map((s) => ({
        name: s.name,
        distanceMeters: Math.round(this.shipPos.distanceTo(_v1.set(...s.position))),
      }))
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, 3);

    const ores = MATERIAL_ORDER.map((id) => ({
      id,
      name: MATERIALS[id].name,
      shortName: MATERIALS[id].shortName,
      inSuit: this.suitInventory[id] ?? 0,
      inShipCargo: this.shipStorage[id] ?? 0,
      total: (this.suitInventory[id] ?? 0) + (this.shipStorage[id] ?? 0),
    }));

    const totalOreUnits = ores.reduce((sum, item) => sum + item.total, 0);

    return {
      mode: this.mode,
      cameraMode: this.cameraMode,
      sector: this.currentSector,
      autopilotActive: this.autopilotActive,
      autopilotMode: this.autopilotMode,
      autopilotTarget: this.autopilotTargetName,
      autopilotDistanceMeters:
        this.autopilotActive && this.autopilotMode === 'planet'
          ? Math.max(
              0,
              Math.round(this.shipPos.distanceTo(this.autopilotTargetPos) - this.autopilotStopDist)
            )
          : 0,
      shipSpeedMetersPerSec: Math.round(this.shipVel.length()),
      shipHull: Math.round(this.shipHull),
      maxShipHull: this.maxShipHull,
      shipHullPercent: Math.round((this.shipHull / this.maxShipHull) * 100),
      shipSizeTier: this.equipment.ship_size,
      oxygenPercent: Math.round((this.oxygen / this.getMaxOxygen()) * 100),
      jetpackFuelPercent: Math.round((this.jetpackFuel / this.getMaxJetpackFuel()) * 100),
      hungerPercent: Math.round(this.hunger),
      foodRations: this.food,
      credits: this.credits,
      fishCount: this.fishCount,
      fishingRodTier: this.equipment.fishing_rod,
      tamedWolves: this.tamedWolvesCount,
      suitHealthPercent: Math.round((this.suitHealth / this.maxSuitHealth) * 100),
      lunaCommsRelayInstalled: this.equipment.luna_relay >= 1,
      lunaInRange: this.isLunaInRange(),
      distanceToShipMeters:
        this.mode === 'eva' || this.mode === 'planet'
          ? Math.round(this.evaPos.distanceTo(this.shipPos))
          : 0,
      landedOnPlanet: this.landedPlanet ? this.landedPlanet.name : null,
      inOrbitalApproachOf: this.nearPlanet ? this.nearPlanet.name : null,
      ores,
      totalOreUnits,
      nearbyPlanets,
      nearbyStations,
    };
  }

  private exitShipToEva() {
    this.mode = 'eva';
    this.resetFishing();
    this.grappleActive = false;
    this.grappleLine.visible = false;
    this.shipExterior.group.updateMatrixWorld(true);
    this.shipExterior.airlockWorldMarker.getWorldPosition(this.evaPos);
    this.evaVel.copy(this.shipVel);
    this.evaYaw = 0;
    this.evaPitch = 0;
    this.updateVisibilityForMode();
    soundEngine.playAirlock();
    this.showToast(
      'Zero-G Spacewalk',
      this.autopilotActive
        ? `Ship autopilot (${this.autopilotTargetName}) is still active — use [T] Tether or Grapple [3] to return.`
        : 'Jetpack uses fuel. If empty, drift & use Grappling Hook!',
      'info'
    );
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
    this.resetFishing();
    this.grappleActive = false;
    this.grappleLine.visible = false;
    this.isUnderground = false;
    this.headlamp.intensity = 0;
    this.mode = 'interior';
    this.interiorPos.set(0, 0.65, 4.4);
    this.evaVel.set(0, 0, 0);
    this.updateVisibilityForMode();
    soundEngine.playAirlock();
    if (this.tamedWolvesCount > 0 && this.equipment.ship_size === 0) {
      this.showToast(
        'Boarded Spaceship',
        'Craft Ship Hull Expansion [C] to make your ship big enough to see pet wolves inside!',
        'info'
      );
    } else if (this.tamedWolvesCount > 0 && this.equipment.ship_size >= 1) {
      this.showToast(
        'Boarded Spaceship',
        'Your pet wolves are aboard! Click "Refill Suit" to replenish O2 & Fuel.',
        'success'
      );
    } else {
      this.showToast('Boarded Spaceship', 'Click "Refill Suit" to replenish Oxygen & Jetpack Fuel.', 'success');
    }
    this.emitHud();
  }

  private landOnPlanet(planet: PlanetData) {
    this.autopilotActive = false;
    this.autopilotMode = 'off';
    this.autopilotTargetName = null;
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

    // Spawn player's previously tamed wolf companions near the landing pad
    for (let w = 0; w < this.tamedWolvesCount; w++) {
      const ang = (w / Math.max(1, this.tamedWolvesCount)) * Math.PI * 2;
      const wx = 8.5 + Math.cos(ang) * 3.5;
      const wz = 4.5 + Math.sin(ang) * 3.5;
      const wy = this.activeSurface.heightAt(wx, wz);
      const companion = buildPlanetAnimal(
        `companion_wolf_${w}_${Date.now()}`,
        'wolf',
        planet.biome,
        new THREE.Vector3(wx, wy, wz),
        (w + 1) * 0.27,
        true
      );
      this.activeSurface.group.add(companion.group);
      this.activeSurface.animals.push(companion);
    }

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
    this.advanceTutorialStep(4);
    this.saveProgress();
    this.showToast(
      `Landed on ${planet.name}`,
      `${cfg.label} · Breathable O2 · Watch for Bears, forage Berries & tame Wolves!`,
      'success'
    );
    this.emitHud();
  }

  private launchFromPlanet() {
    if (!this.landedPlanet) return;
    const prevName = this.landedPlanet.name;
    this.resetFishing();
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
      const s = this.getInteriorScale();
      const nearStation = (st: THREE.Vector3, dist: number) =>
        Math.hypot(p.x - st.x * s.x, p.z - st.z * s.z) < dist;

      if (nearStation(this.shipInterior.pilotStation, 2.0)) {
        return this.landedPlanet
          ? { key: 'E', label: 'Pilot / Launch to Orbit [L]', action: 'pilot' }
          : { key: 'E', label: 'Sit at Pilot Console', action: 'pilot' };
      }
      if (nearStation(this.shipInterior.craftingStation, 2.1)) {
        return { key: 'E', label: 'Open Crafting Table', action: 'craft' };
      }
      if (nearStation(this.shipInterior.storageStation, 2.1)) {
        return { key: 'E', label: 'Open Cargo Storage', action: 'storage' };
      }
      if (nearStation(this.shipInterior.oxygenStation, 2.2)) {
        return { key: 'E', label: 'Refill Suit (O2 & Jetpack Fuel)', action: 'recharge' };
      }
      if (nearStation(this.shipInterior.airlockStation, 2.2)) {
        return {
          key: 'E',
          label: this.landedPlanet ? `Exit onto ${this.landedPlanet.name}` : 'Exit Airlock (Zero-G Space)',
          action: 'exit',
        };
      }
      for (const wolf of this.interiorWolves) {
        if (Math.hypot(p.x - wolf.group.position.x * s.x, p.z - wolf.group.position.z * s.z) < 2.2) {
          return { key: 'E', label: 'Pet Companion Wolf', action: 'pet_wolf' };
        }
      }
    } else if (this.mode === 'eva' || this.mode === 'planet') {
      const distToShip = this.evaPos.distanceTo(this.shipPos);
      if (distToShip < 10.5 * this.getShipScaleFactor()) {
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
        for (const animal of this.activeSurface.animals) {
          if (
            animal.hp > 0 &&
            animal.kind === 'wolf' &&
            !animal.tamed &&
            !animal.hostile &&
            animal.group.position.distanceTo(this.evaPos) < 5.5
          ) {
            return {
              key: 'E',
              label: this.food > 0 ? 'Feed & Tame Wolf (1 Food)' : 'Need Food to Tame Wolf (Harvest Bushes)',
              action: 'tame_wolf',
            };
          }
        }
        for (const bush of this.activeSurface.forageBushes) {
          if (!bush.harvested && bush.group.position.distanceTo(this.evaPos) < 4.5) {
            return {
              key: 'E',
              label: `Harvest Starberry Food (+${bush.foodAmount})`,
              action: 'harvest_food',
            };
          }
        }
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
      case 'pet_wolf':
        soundEngine.playPickup(false);
        this.showToast('Happy Companion Wolf!', 'Your pet wolf wags its tail beside you.', 'success');
        break;
      case 'tame_wolf':
        if (this.activeSurface) {
          if (this.food <= 0) {
            this.showToast('No Food to Feed Wolf', 'Harvest Starberry Bushes or hunt Bears/Boars first.', 'warning');
            break;
          }
          let nearestWolf: PlanetAnimalRef | null = null;
          let bestDist = 5.6;
          for (const a of this.activeSurface.animals) {
            if (a.hp > 0 && a.kind === 'wolf' && !a.tamed && !a.hostile) {
              const d = a.group.position.distanceTo(this.evaPos);
              if (d < bestDist) {
                bestDist = d;
                nearestWolf = a;
              }
            }
          }
          if (nearestWolf) {
            this.food -= 1;
            nearestWolf.tamed = true;
            nearestWolf.hostile = false;
            nearestWolf.name = 'Tamed Wolf';
            nearestWolf.hp = nearestWolf.maxHp;
            if (nearestWolf.collarMesh) nearestWolf.collarMesh.visible = true;
            if (nearestWolf.eyeMeshes) {
              nearestWolf.eyeMeshes.forEach((eye) => {
                (eye.material as THREE.MeshBasicMaterial).color.setHex(0x22d3ee);
              });
            }
            this.tamedWolvesCount += 1;
            this.syncInteriorWolves();
            this.advanceTutorialStep(5);
            soundEngine.playDiscovery();
            this.showToast(
              'Wolf Tamed!',
              this.equipment.ship_size >= 1
                ? 'Your companion wolf follows you outside and rests inside your expanded ship!'
                : 'Follows you outside! Upgrade Ship Hull Size [C] to also see pets inside.',
              'success'
            );
            this.saveProgress();
            this.emitHud();
          }
        }
        break;
      case 'harvest_food':
        if (this.activeSurface) {
          let nearestBush: ForageBushRef | null = null;
          let bestDist = 4.6;
          for (const b of this.activeSurface.forageBushes) {
            if (!b.harvested) {
              const d = b.group.position.distanceTo(this.evaPos);
              if (d < bestDist) {
                bestDist = d;
                nearestBush = b;
              }
            }
          }
          if (nearestBush) {
            nearestBush.harvested = true;
            nearestBush.berries.forEach((berry) => {
              berry.visible = false;
            });
            this.food += nearestBush.foodAmount;
            this.advanceTutorialStep(5);
            soundEngine.playPickup(false);
            this.showToast(
              `Harvested +${nearestBush.foodAmount} Food`,
              'Press [H] to eat or feed to a Wild Wolf [E] to tame it.',
              'success'
            );
            this.saveProgress();
            this.emitHud();
          }
        }
        break;
      case 'discover_relic':
        if (this.activeSurface && this.landedPlanet) {
          const relic = this.activeSurface.mineables.find((n) => n.isDiscovery && !n.discovered);
          if (relic) {
            relic.discovered = true;
            this.addMaterialToSuit(relic.material, relic.amount);
            this.addMaterialToSuit('rare_metal', 2);
            this.credits += 30;
            this.advanceTutorialStep(5);
            soundEngine.playDiscovery();
            this.showToast(
              'Ancient Relic Decoded (+30 CR)',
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

    if (this.activeTool === 'fishing_rod') {
      if (this.mode !== 'planet' || !this.activeSurface || this.activeSurface.waterLevel === null) {
        this.showToast(
          'No Water Here',
          'Land on a Forest, Ocean, or Island Alien world with water lagoons to fish!',
          'warning'
        );
        return;
      }

      if (this.fishingState === 'biting') {
        this.reelInFishCatch();
        return;
      }

      if (this.fishingState === 'waiting') {
        this.resetFishing();
        this.showToast('Reeled In Line', 'Cast onto water when ready to fish.', 'info');
        this.emitHud();
        return;
      }

      const waterY = this.activeSurface.waterLevel;
      this.camera.getWorldDirection(_v1);
      const maxRange = this.equipment.fishing_rod >= 2 ? 38 : 26;
      let castX: number | null = null;
      let castZ: number | null = null;

      if (_v1.y < -0.02) {
        const t = (waterY - this.camera.position.y) / _v1.y;
        if (t > 1.5 && t <= maxRange) {
          const hx = this.camera.position.x + _v1.x * t;
          const hz = this.camera.position.z + _v1.z * t;
          if (Math.abs(hx) < 168 && Math.abs(hz) < 168) {
            const ground = this.activeSurface.heightAt(hx, hz, waterY);
            if (ground < waterY - 0.35) {
              castX = hx;
              castZ = hz;
            }
          }
        }
      }

      // Helpful forward-water fallback when standing right on the shoreline looking slightly up
      if (castX === null || castZ === null) {
        for (const dist of [7, 11, 15, 20]) {
          const fx = this.evaPos.x - Math.sin(this.evaYaw) * dist;
          const fz = this.evaPos.z - Math.cos(this.evaYaw) * dist;
          if (Math.abs(fx) < 168 && Math.abs(fz) < 168) {
            const g = this.activeSurface.heightAt(fx, fz, waterY);
            if (g < waterY - 0.45) {
              castX = fx;
              castZ = fz;
              break;
            }
          }
        }
      }

      if (castX !== null && castZ !== null) {
        this.fishingState = 'waiting';
        this.fishingBobber.position.set(castX, waterY, castZ);
        this.fishingBobber.visible = true;
        this.fishingLine.visible = true;
        this.targetFish = null;
        this.fishingBiteTimer =
          this.equipment.fishing_rod >= 2 ? 1.1 + Math.random() * 1.4 : 1.9 + Math.random() * 2.1;
        soundEngine.playSplash();
        this.showToast('Line Cast!', 'Wait for the bobber to plunge, then Left-Click to reel in!', 'info');
        this.emitHud();
      } else {
        this.showToast(
          'Aim at Water',
          'Walk to a water lagoon or ocean shoreline and Left-Click to cast your rod.',
          'info'
        );
      }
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
        this.grappleAttachedToShip = this.shipExterior.hullMeshes.includes(hits[0].object as THREE.Mesh);
        if (this.grappleAttachedToShip) {
          this.shipExterior.group.updateMatrixWorld(true);
          this.grappleLocalOffset.copy(hits[0].point);
          this.shipExterior.group.worldToLocal(this.grappleLocalOffset);
        }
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
    this.shipLaserLineR.visible = false;

    // Spaceship Twin Pulse Cannons in Pilot Mode (can blast incoming meteors & asteroids!)
    if (this.mode === 'pilot' && !this.landedPlanet) {
      this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
      this.raycaster.far = 360;

      const meteorMeshes = this.meteors
        .filter((m) => m.hp > 0 && m.group.visible)
        .map((m) => m.rockMesh);
      const astMeshes = this.asteroids
        .filter((a) => a.hp > 0 && a.mesh.visible)
        .map((a) => a.mesh);

      let hitPoint: THREE.Vector3 | null = null;
      let hitMeteor: SpaceMeteor | undefined;
      let hitAst: SpaceAsteroid | undefined;
      let targetLabel: string | null = null;

      const hits = this.raycaster.intersectObjects([...meteorMeshes, ...astMeshes], false);
      if (hits.length > 0) {
        hitPoint = hits[0].point;
        const hitObj = hits[0].object;
        hitMeteor = this.meteors.find((m) => m.rockMesh === hitObj);
        if (hitMeteor) {
          targetLabel = `Incoming Meteor (${Math.ceil(hitMeteor.hp)} HP · Left-Click to Shoot)`;
        } else {
          hitAst = this.asteroids.find((a) => a.mesh === hitObj);
          if (hitAst) {
            targetLabel = `${MATERIALS[hitAst.material].shortName} Asteroid (${Math.ceil(hitAst.hp)} HP · Left-Click to Blast)`;
          }
        }
      }

      this.crosshairTarget = targetLabel;

      if (this.isPrimaryDown) {
        const extScale = this.getShipScaleFactor();
        const portStart = _v1.set(-2.0 * extScale, -0.1, -2.5 * extScale).applyQuaternion(this.shipQuat).add(this.shipPos);
        const starStart = _v2.set(2.0 * extScale, -0.1, -2.5 * extScale).applyQuaternion(this.shipQuat).add(this.shipPos);
        const endPos = _v3;

        if (hitPoint && this.camera.position.distanceTo(hitPoint) <= 350) {
          endPos.copy(hitPoint);
        } else {
          this.camera.getWorldDirection(_v4);
          endPos.copy(this.camera.position).addScaledVector(_v4, 240);
        }

        const posL = this.laserLine.geometry.attributes.position as THREE.BufferAttribute;
        posL.setXYZ(0, portStart.x, portStart.y, portStart.z);
        posL.setXYZ(1, endPos.x, endPos.y, endPos.z);
        posL.needsUpdate = true;

        const posR = this.shipLaserLineR.geometry.attributes.position as THREE.BufferAttribute;
        posR.setXYZ(0, starStart.x, starStart.y, starStart.z);
        posR.setXYZ(1, endPos.x, endPos.y, endPos.z);
        posR.needsUpdate = true;

        const cannonColor = hitMeteor ? 0xfacc15 : 0x38bdf8;
        (this.laserLine.material as THREE.LineBasicMaterial).color.setHex(cannonColor);
        (this.shipLaserLineR.material as THREE.LineBasicMaterial).color.setHex(cannonColor);
        this.laserLine.visible = true;
        this.shipLaserLineR.visible = true;
        this.advanceTutorialStep(1);

        this.laserPulseTimer -= dt;
        if (this.laserPulseTimer <= 0) {
          this.laserPulseTimer = 0.14;
          soundEngine.playLaserPulse();
        }

        if (hitPoint && this.camera.position.distanceTo(hitPoint) <= 350) {
          if (hitMeteor) {
            hitMeteor.hp -= 44 * dt;
            if (hitMeteor.hp <= 0) {
              const rewardAmt = hitMeteor.radius > 2.2 ? 2 : 1;
              this.shipStorage[hitMeteor.reward] = (this.shipStorage[hitMeteor.reward] ?? 0) + rewardAmt;
              this.credits += 15;
              soundEngine.playImpact();
              soundEngine.playPickup(hitMeteor.reward === 'crystal');
              this.showToast(
                `Meteor Destroyed! (+${rewardAmt} ${MATERIALS[hitMeteor.reward].shortName}, +15 CR)`,
                'Threat neutralized & ore added to Ship Cargo.',
                'success'
              );
              this.resetMeteor(hitMeteor, false);
              this.saveProgress();
            }
          } else if (hitAst) {
            hitAst.hp -= 24 * dt;
            if (hitAst.hp <= 0) {
              hitAst.mesh.visible = false;
              this.collectedEntityIds.add(hitAst.id);
              this.shipStorage[hitAst.material] = (this.shipStorage[hitAst.material] ?? 0) + hitAst.amount;
              soundEngine.playPickup(hitAst.material === 'rare_metal' || hitAst.material === 'crystal');
              this.showToast(
                `Blasted +${hitAst.amount} ${MATERIALS[hitAst.material].shortName}`,
                'Asteroid ore beamed into Ship Cargo.',
                'success'
              );
              this.saveProgress();
            }
          }
        }
      } else {
        this.laserLine.visible = false;
        this.shipLaserLineR.visible = false;
      }
      return;
    }

    if (this.mode !== 'eva' && this.mode !== 'planet') {
      this.laserLine.visible = false;
      this.crosshairTarget = null;
      return;
    }

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    this.raycaster.far = this.mode === 'eva' ? 165 : 95;

    let targetLabel: string | null = null;
    let hitPoint: THREE.Vector3 | null = null;
    let hitAst: SpaceAsteroid | undefined;
    let hitMeteor: SpaceMeteor | undefined;
    let hitNode: MineableNode | undefined;
    let hitAnimal: PlanetAnimalRef | undefined;
    let hitShip = false;

    if (this.mode === 'eva') {
      const meteorMeshes = this.meteors.filter((m) => m.hp > 0 && m.group.visible).map((m) => m.rockMesh);
      const astMeshes = this.asteroids.filter((a) => a.hp > 0 && a.mesh.visible).map((a) => a.mesh);
      const checkList: THREE.Object3D[] = [...meteorMeshes, ...astMeshes, ...this.shipExterior.hullMeshes];
      const hits = this.raycaster.intersectObjects(checkList, false);
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        hitPoint = hits[0].point;
        hitMeteor = this.meteors.find((m) => m.rockMesh === hitObj);
        if (hitMeteor) {
          targetLabel = `Incoming Meteor (${Math.ceil(hitMeteor.hp)} HP)`;
        } else {
          hitAst = this.asteroids.find((a) => a.mesh === hitObj);
          if (hitAst) {
            targetLabel = `${MATERIALS[hitAst.material].shortName} Asteroid (${Math.ceil(hitAst.hp)} HP)`;
          } else if (this.shipExterior.hullMeshes.includes(hitObj as THREE.Mesh)) {
            hitShip = true;
            targetLabel = `Spaceship Hull (${Math.round(this.shipHull)}/${this.maxShipHull})`;
          }
        }
      }
    } else if (this.mode === 'planet' && this.activeSurface) {
      const nodeMeshes = this.activeSurface.mineables.filter((n) => n.hp > 0 && n.mesh.visible).map((n) => n.mesh);
      const animalGroups = this.activeSurface.animals.filter((a) => a.hp > 0 && a.group.visible).map((a) => a.group);
      const checkList: THREE.Object3D[] = [...nodeMeshes, ...animalGroups, ...this.shipExterior.hullMeshes];
      const hits = this.raycaster.intersectObjects(checkList, true);
      if (hits.length > 0) {
        hitPoint = hits[0].point;
        let cur: THREE.Object3D | null = hits[0].object;
        while (cur && !hitNode && !hitAnimal) {
          hitNode = this.activeSurface.mineables.find((n) => n.mesh === cur);
          hitAnimal = this.activeSurface.animals.find((a) => a.group === cur);
          if (this.shipExterior.hullMeshes.includes(cur as THREE.Mesh)) {
            hitShip = true;
          }
          cur = cur.parent;
        }
        if (hitAnimal) {
          targetLabel = hitAnimal.tamed
            ? `${hitAnimal.name} · Loyal Companion`
            : hitAnimal.kind === 'wolf' && hitAnimal.hostile
            ? `${hitAnimal.name} (${Math.ceil(hitAnimal.hp)} HP · Hostile)`
            : hitAnimal.kind === 'wolf'
            ? `${hitAnimal.name} (${Math.ceil(hitAnimal.hp)} HP · Neutral · Feed [E] to Tame)`
            : hitAnimal.kind === 'deer'
            ? `${hitAnimal.name} (${Math.ceil(hitAnimal.hp)} HP · Neutral)`
            : hitAnimal.kind === 'bear'
            ? `${hitAnimal.name} (${Math.ceil(hitAnimal.hp)} HP · Aggressive)`
            : `${hitAnimal.name} (${Math.ceil(hitAnimal.hp)} HP)`;
        } else if (hitNode) {
          targetLabel = `${hitNode.label} (${Math.ceil(hitNode.hp)} HP)`;
        } else if (hitShip) {
          targetLabel = `Spaceship Hull (${Math.round(this.shipHull)}/${this.maxShipHull})`;
        }
      }
    }

    if (!targetLabel && this.mode === 'planet' && this.activeTool === 'fishing_rod') {
      if (this.fishingState === 'biting') {
        targetLabel = 'FISH ON HOOK! Left-Click to Reel In!';
      } else if (this.fishingState === 'waiting') {
        targetLabel = 'Bobber Floating... Watch for a Bite!';
      } else if (this.activeSurface?.waterLevel !== null && this.activeSurface) {
        this.camera.getWorldDirection(_v1);
        if (_v1.y < -0.02) {
          const t = (this.activeSurface.waterLevel - this.camera.position.y) / _v1.y;
          const maxR = this.equipment.fishing_rod >= 2 ? 38 : 26;
          if (t > 1.5 && t <= maxR) {
            const hx = this.camera.position.x + _v1.x * t;
            const hz = this.camera.position.z + _v1.z * t;
            if (this.activeSurface.heightAt(hx, hz, this.activeSurface.waterLevel) < this.activeSurface.waterLevel - 0.35) {
              targetLabel = 'Water Lagoon · Left-Click to Cast Fishing Rod';
            }
          }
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

      const beamReach = hitMeteor ? 155 : 46;
      const endPos = _v2;
      if (hitPoint && startPos.distanceTo(hitPoint) <= beamReach) {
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

      if (hitPoint && startPos.distanceTo(hitPoint) <= beamReach) {
        if (this.activeTool === 'repair_tool' && hitShip) {
          if (this.shipHull < this.maxShipHull) {
            const repairRate = 14 * this.equipment.repair_tool;
            this.shipHull = Math.min(this.maxShipHull, this.shipHull + repairRate * dt);
          }
        } else if (this.activeTool === 'hand_beam' || this.activeTool === 'mining_laser') {
          const dps =
            this.activeTool === 'mining_laser' ? 18 + this.equipment.mining_laser * 14 : 9;

          if (hitMeteor) {
            hitMeteor.hp -= (dps + 16) * dt;
            this.advanceTutorialStep(1);
            if (hitMeteor.hp <= 0) {
              const rewardAmt = hitMeteor.radius > 2.2 ? 2 : 1;
              this.addMaterialToSuit(hitMeteor.reward, rewardAmt);
              this.credits += 15;
              soundEngine.playImpact();
              soundEngine.playPickup(hitMeteor.reward === 'crystal');
              this.showToast(
                `Meteor Destroyed! (+${rewardAmt} ${MATERIALS[hitMeteor.reward].shortName}, +15 CR)`,
                'Collected ore & bounty Credits from shattered meteor.',
                'success'
              );
              this.resetMeteor(hitMeteor, false);
              this.saveProgress();
            }
          } else if (hitAst) {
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
          } else if (hitAnimal && !hitAnimal.tamed) {
            if (hitAnimal.kind === 'wolf' && !hitAnimal.hostile) {
              hitAnimal.hostile = true;
              hitAnimal.name = 'Angry Wolf';
              if (hitAnimal.eyeMeshes) {
                hitAnimal.eyeMeshes.forEach((eye) => {
                  (eye.material as THREE.MeshBasicMaterial).color.setHex(0xef4444);
                });
              }
              this.showToast(
                'Wild Wolf Provoked!',
                'Wolves fight back when attacked — watch out!',
                'warning'
              );
            } else if (hitAnimal.kind === 'bear') {
              hitAnimal.provoked = true;
            } else if (hitAnimal.kind === 'deer') {
              hitAnimal.fleeTimer = 4.5;
            }

            hitAnimal.hp -= dps * dt;
            if (hitAnimal.hp <= 0) {
              hitAnimal.group.visible = false;
              this.food += hitAnimal.foodDrop;
              soundEngine.playPickup(false);
              this.showToast(
                `Collected +${hitAnimal.foodDrop} Food`,
                `Harvested from ${hitAnimal.name}.`,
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
      if (this.grappleAttachedToShip) {
        this.grapplePoint
          .copy(this.grappleLocalOffset)
          .applyQuaternion(this.shipQuat)
          .add(this.shipPos);
      }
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

    // Fishing line from rod tip to floating bobber
    if (this.fishingState !== 'idle' && this.fishingBobber.visible) {
      const startPos = _v1;
      if (this.cameraMode === 'first') {
        this.heldTool.rodTip.getWorldPosition(startPos);
      } else {
        startPos.copy(this.evaPos).add(new THREE.Vector3(0.25, 0.35, 0));
      }
      const posAttr = this.fishingLine.geometry.attributes.position as THREE.BufferAttribute;
      posAttr.setXYZ(0, startPos.x, startPos.y, startPos.z);
      posAttr.setXYZ(1, this.fishingBobber.position.x, this.fishingBobber.position.y, this.fishingBobber.position.z);
      posAttr.needsUpdate = true;
      this.fishingLine.visible = true;
    } else {
      this.fishingLine.visible = false;
    }
  }

  // --- Per-Frame Physics ---

  private updateAutopilot(dt: number) {
    if (!this.autopilotActive || this.landedPlanet) return;

    if (this.autopilotMode === 'space_drift') {
      const outsideShip = this.mode === 'eva';
      const cruiseSpeed = outsideShip ? 12 : 62 + this.equipment.ship_engine * 25;

      this.tutorialFlightTimer += dt;
      if (this.tutorialFlightTimer >= 1.2) {
        this.advanceTutorialStep(0);
      }

      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.shipQuat).normalize();
      const steerDir = forward.clone();
      const away = new THREE.Vector3();
      const tangent = new THREE.Vector3();
      let avoidingPlanet = false;

      // Smoothly bank and curve tangentially around planets in our drift path
      for (const pRef of this.planetMeshes) {
        const dP = this.shipPos.distanceTo(pRef.group.position);
        const avoidRadius = pRef.data.radius + 118;
        const minSafe = pRef.data.radius + 36;
        if (dP < avoidRadius) {
          away.subVectors(this.shipPos, pRef.group.position).normalize();
          const towardDot = forward.dot(away);
          if (towardDot < 0.45 || dP < minSafe + 24) {
            avoidingPlanet = true;
            tangent.copy(forward).addScaledVector(away, -towardDot);
            if (tangent.lengthSq() < 0.001) {
              tangent.crossVectors(away, Math.abs(away.y) > 0.9 ? _altUp : _worldUp);
            }
            tangent.normalize();
            const urgency = THREE.MathUtils.clamp(
              (avoidRadius - dP) / (avoidRadius - minSafe),
              0.08,
              1.35
            );
            const radialBias = dP < minSafe + 18 ? 1.5 : 0.45;
            steerDir
              .addScaledVector(tangent, urgency * 2.4)
              .addScaledVector(away, urgency * radialBias);
          }
        }
      }

      if (avoidingPlanet && steerDir.lengthSq() > 0.0001) {
        steerDir.normalize();
        const upRef = Math.abs(steerDir.y) > 0.92 ? _altUp : _worldUp;
        _v1.copy(this.shipPos).addScaledVector(steerDir, 60);
        _mat4.lookAt(this.shipPos, _v1, upRef);
        _q1.setFromRotationMatrix(_mat4);
        this.shipQuat.slerp(_q1, 1 - Math.exp(-3.2 * dt));
      }

      const updatedForward = _v4.set(0, 0, -1).applyQuaternion(this.shipQuat);
      const desiredVel = _v3.copy(updatedForward).multiplyScalar(cruiseSpeed);
      this.shipVel.lerp(desiredVel, 1 - Math.exp(-2.4 * dt));
      this.shipPos.addScaledVector(this.shipVel, dt);
      this.syncActiveSectors(false);

      // Gentle obstacle clearance while drifting through infinite space
      for (const ast of this.asteroids) {
        if (ast.hp <= 0 || !ast.mesh.visible) continue;
        const dAst = this.shipPos.distanceTo(ast.mesh.position);
        const minD = ast.radius + 5.5;
        if (dAst < minD) {
          const push = _v4.subVectors(this.shipPos, ast.mesh.position).normalize();
          this.shipPos.copy(ast.mesh.position).addScaledVector(push, minD + 0.5);
        }
      }
      for (const pRef of this.planetMeshes) {
        const dP = this.shipPos.distanceTo(pRef.group.position);
        const minD = pRef.data.radius + 26;
        if (dP < minD) {
          const push = _v4.subVectors(this.shipPos, pRef.group.position).normalize();
          this.shipPos.copy(pRef.group.position).addScaledVector(push, minD);
        }
      }

      const flameScale = 0.55 + Math.sin(this.simTime * 18) * 0.06;
      this.shipExterior.thrusterLeft.scale.set(1, 1, flameScale);
      this.shipExterior.thrusterRight.scale.set(1, 1, flameScale);
      this.shipExterior.thrusterGlowLeft.intensity = 1.6;

      if (this.mode === 'pilot') {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 74, 5, dt);
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    let standoffPos: THREE.Vector3;
    if (this.autopilotTargetKind === 'home') {
      standoffPos = _v1.copy(this.autopilotTargetPos);
    } else {
      const offset = _v4.copy(this.shipPos).sub(this.autopilotTargetPos);
      if (offset.lengthSq() < 1) {
        offset.set(0, 0, 1);
      } else {
        offset.normalize();
      }
      standoffPos = _v1.copy(this.autopilotTargetPos).addScaledVector(offset, this.autopilotStopDist);
    }

    const toDest = _v2.copy(standoffPos).sub(this.shipPos);
    const dist = toDest.length();

    if (dist < 14) {
      this.shipVel.multiplyScalar(Math.exp(-8 * dt));
      if (this.shipVel.length() < 3.5 || dist < 8) {
        this.shipVel.set(0, 0, 0);
        this.shipAngVel.set(0, 0, 0);
        const arrivedName = this.autopilotTargetName || 'Destination';
        const wasPlanet = this.autopilotTargetKind === 'planet';
        this.autopilotActive = false;
        this.autopilotMode = 'off';
        this.autopilotTargetName = null;
        this.shipExterior.thrusterLeft.scale.set(1, 1, 0.25);
        this.shipExterior.thrusterRight.scale.set(1, 1, 0.25);
        this.shipExterior.thrusterGlowLeft.intensity = 1.2;
        soundEngine.playTone(440, 660, 0.2, 'sine', 0.06);
        this.showToast(
          `Autopilot Arrived: ${arrivedName}`,
          wasPlanet ? 'In orbital approach — press [L] or ask Luna to Land.' : 'Destination reached.',
          'success'
        );
        this.emitHud();
        return;
      }
    } else {
      const dir = _v3.copy(toDest).divideScalar(dist);
      const upRef = Math.abs(dir.y) > 0.92 ? _altUp : _worldUp;
      _mat4.lookAt(this.shipPos, standoffPos, upRef);
      _q1.setFromRotationMatrix(_mat4);
      this.shipQuat.slerp(_q1, 1 - Math.exp(-3.4 * dt));

      const forward = _v4.set(0, 0, -1).applyQuaternion(this.shipQuat);
      const engineTier = this.equipment.ship_engine;
      const outsideShip = this.mode === 'eva';
      const cruiseMax = outsideShip
        ? 14
        : (115 + engineTier * 55) * (dist > 340 ? 1.65 : 1.0);
      const align = Math.max(0.18, forward.dot(dir));
      const desiredSpeed =
        Math.min(cruiseMax, Math.max(outsideShip ? 8 : 15, dist * 0.72)) * align;

      const desiredVel = _v3.multiplyScalar(desiredSpeed);
      this.shipVel.lerp(desiredVel, 1 - Math.exp(-2.8 * dt));
    }

    this.shipPos.addScaledVector(this.shipVel, dt);
    this.syncActiveSectors(false);

    // Gentle obstacle clearance under autopilot
    for (const ast of this.asteroids) {
      if (ast.hp <= 0 || !ast.mesh.visible) continue;
      const dAst = this.shipPos.distanceTo(ast.mesh.position);
      const minD = ast.radius + 4.2;
      if (dAst < minD) {
        const push = _v4.subVectors(this.shipPos, ast.mesh.position).normalize();
        this.shipPos.copy(ast.mesh.position).addScaledVector(push, minD + 0.5);
      }
    }
    for (const pRef of this.planetMeshes) {
      const dP = this.shipPos.distanceTo(pRef.group.position);
      const minD = pRef.data.radius + 10;
      if (dP < minD) {
        const push = _v4.subVectors(this.shipPos, pRef.group.position).normalize();
        this.shipPos.copy(pRef.group.position).addScaledVector(push, minD);
      }
    }

    const speedRatio = Math.min(1.6, this.shipVel.length() / 90);
    const flameScale = 0.35 + speedRatio * 0.85 + Math.sin(this.simTime * 28) * 0.08;
    this.shipExterior.thrusterLeft.scale.set(1, 1, flameScale);
    this.shipExterior.thrusterRight.scale.set(1, 1, flameScale);
    this.shipExterior.thrusterGlowLeft.intensity = 1.4 + speedRatio * 2.5;

    if (this.mode === 'pilot') {
      const targetFov = speedRatio > 1.2 ? 82 : 72;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private updatePilotPhysics(dt: number) {
    if (this.autopilotActive) {
      if (
        this.keys['KeyW'] ||
        this.keys['KeyS'] ||
        this.keys['KeyX'] ||
        this.keys['KeyB']
      ) {
        this.disengageAutopilot(true);
      } else {
        this.updateAutopilot(dt);
        return;
      }
    }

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
      this.tutorialFlightTimer += dt;
      if (this.tutorialFlightTimer >= 1.2) {
        this.advanceTutorialStep(0);
      }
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

    const shipColRadius = 3.4 * this.getShipScaleFactor();
    for (const ast of this.asteroids) {
      if (ast.hp <= 0 || !ast.mesh.visible) continue;
      const dist = this.shipPos.distanceTo(ast.mesh.position);
      const minD = ast.radius + shipColRadius;
      if (dist < minD) {
        const push = _v4.subVectors(this.shipPos, ast.mesh.position).normalize();
        this.shipPos.copy(ast.mesh.position).addScaledVector(push, minD + 0.5);
        const speed = this.shipVel.length();
        this.shipVel.reflect(push).multiplyScalar(0.45);
        if (speed > 20) {
          const dmg = Math.min(22, (speed - 18) * 0.45);
          this.shipHull = Math.max(5, this.shipHull - dmg);
          soundEngine.playImpact();
          this.showToast(
            'Hull Impact!',
            `Spaceship Hull at ${Math.round((this.shipHull / this.maxShipHull) * 100)}%. Use Repair Tool to fix.`,
            'warning'
          );
        }
      }
    }

    for (const pRef of this.planetMeshes) {
      const dist = this.shipPos.distanceTo(pRef.group.position);
      const minD = pRef.data.radius + 6.5 * this.getShipScaleFactor();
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

    const moveSpeed = 4.8;
    const forward = new THREE.Vector3(-Math.sin(this.interiorYaw), 0, -Math.cos(this.interiorYaw));
    const right = new THREE.Vector3(Math.cos(this.interiorYaw), 0, -Math.sin(this.interiorYaw));

    if (this.keys['KeyW']) this.interiorPos.addScaledVector(forward, moveSpeed * dt);
    if (this.keys['KeyS']) this.interiorPos.addScaledVector(forward, -moveSpeed * dt);
    if (this.keys['KeyA']) this.interiorPos.addScaledVector(right, -moveSpeed * dt);
    if (this.keys['KeyD']) this.interiorPos.addScaledVector(right, moveSpeed * dt);

    const intS = this.getInteriorScale();
    this.interiorPos.x = THREE.MathUtils.clamp(this.interiorPos.x, -1.7 * intS.x, 1.7 * intS.x);
    this.interiorPos.z = THREE.MathUtils.clamp(this.interiorPos.z, -3.5 * intS.z, 5.0 * intS.z);
    this.interiorPos.y = 0.65;

    if (this.autopilotActive) {
      this.updateAutopilot(dt);
    }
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
    const waterY = this.activeSurface.waterLevel;
    const inDeepWater =
      waterY !== null && !this.isUnderground && groundY < waterY - 0.55;

    if (inDeepWater && waterY !== null) {
      // Wading & floating buoyancy so explorer stays chest-high above the water surface
      const swimFloor = waterY + 1.05;
      if (this.evaPos.y <= swimFloor) {
        this.evaPos.y = swimFloor;
        if (this.evaVel.y < 0) this.evaVel.y = 0;
        this.onGround = true;
      } else {
        this.onGround = false;
      }
    } else if (this.evaPos.y <= groundY + 1.65) {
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
        this.advanceTutorialStep(5);
        this.showToast('Entered Underground Mine', 'Use Extractor or Mining Laser on glowing mineral veins.', 'info');
      }
    } else {
      this.headlamp.intensity = 0;
    }

    // Biome Hazard check (Planets have breathable atmosphere and do NOT consume oxygen!)
    const cfg = BIOME_CONFIG[this.landedPlanet.biome];
    const suitTier = this.equipment.advanced_suit;
    this.hazardWarning = null;

    if (cfg.hazardLevel > 0) {
      if (suitTier < cfg.hazardLevel) {
        this.hazardWarning = `${cfg.hazardLabel} — Craft Advanced Space Suit!`;
        this.suitHealth = Math.max(0, this.suitHealth - 2.6 * cfg.hazardLevel * dt);
      } else {
        this.hazardWarning = `${cfg.hazardLabel} (Shielded by Suit Tier ${suitTier})`;
      }
    }

    this.updatePlanetAnimals(dt);
    this.updatePlanetFish(dt);

    if (this.suitHealth <= 0) {
      this.suitHealth = 50;
      this.hunger = Math.max(25, this.hunger);
      this.boardShipInterior();
      this.showToast('Emergency Suit Recall', 'Returned to ship safely.', 'warning');
    }
  }

  private initMeteorPool() {
    const meteorRockMat = new THREE.MeshStandardMaterial({
      color: 0x57534e,
      emissive: 0xea580c,
      emissiveIntensity: 0.65,
      roughness: 0.78,
      metalness: 0.2,
    });
    const trailMat = new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const trailGeo = new THREE.ConeGeometry(0.95, 11, 8);
    trailGeo.rotateX(Math.PI / 2);
    trailGeo.translate(0, 0, -5.5);

    const rewards: MaterialId[] = ['iron', 'copper', 'titanium', 'crystal'];
    for (let i = 0; i < 8; i++) {
      const mGroup = new THREE.Group();
      const radius = 1.6 + (i % 4) * 0.7;
      const rockMesh = new THREE.Mesh(rockGeo, meteorRockMat);
      rockMesh.scale.setScalar(radius);
      mGroup.add(rockMesh);

      const trailMesh = new THREE.Mesh(trailGeo, trailMat);
      trailMesh.scale.set(radius * 0.85, radius * 0.85, 1 + radius * 0.4);
      mGroup.add(trailMesh);

      const maxHp = 24 + (i % 3) * 6;
      const meteor: SpaceMeteor = {
        group: mGroup,
        rockMesh,
        trailMesh,
        velocity: new THREE.Vector3(),
        radius,
        hp: maxHp,
        maxHp,
        reward: rewards[i % rewards.length],
        rotSpeed: new THREE.Vector3(1.2 + (i % 3) * 0.7, 1.5, 0.9),
      };
      this.resetMeteor(meteor, true);
      this.spaceGroup.add(mGroup);
      this.meteors.push(meteor);
    }
  }

  private resetMeteor(m: SpaceMeteor, staggerDistance = false) {
    m.hp = m.maxHp;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const dist = staggerDistance ? 180 + Math.random() * 250 : 230 + Math.random() * 190;

    const spawnOffset = new THREE.Vector3(
      dist * Math.sin(phi) * Math.cos(theta),
      dist * Math.sin(phi) * Math.sin(theta) * 0.55,
      dist * Math.cos(phi)
    );
    m.group.position.copy(this.shipPos).add(spawnOffset);

    // Only ~25% of meteors cross near the ship; most streak freely across surrounding space
    const nearShipPass = Math.random() < 0.25;
    const spreadXZ = nearShipPass ? 56 : 340;
    const spreadY = nearShipPass ? 32 : 180;
    const corridorAim = new THREE.Vector3(
      (Math.random() - 0.5) * spreadXZ,
      (Math.random() - 0.5) * spreadY,
      (Math.random() - 0.5) * spreadXZ
    );
    const targetPos = _v1.copy(this.shipPos).add(corridorAim);
    const speed = 34 + Math.random() * 34;
    m.velocity.subVectors(targetPos, m.group.position).normalize().multiplyScalar(speed);

    const lookAhead = _v2.copy(m.group.position).add(m.velocity);
    m.trailMesh.lookAt(lookAhead);
  }

  private updateMeteors(dt: number) {
    if (this.meteorImpactCooldown > 0) {
      this.meteorImpactCooldown = Math.max(0, this.meteorImpactCooldown - dt);
    }

    const inSpace = !this.landedPlanet;
    const shipRadius = 3.5 * this.getShipScaleFactor();

    for (const m of this.meteors) {
      m.group.visible = inSpace && m.hp > 0;
      if (!inSpace || m.hp <= 0) continue;

      m.group.position.addScaledVector(m.velocity, dt);
      m.rockMesh.rotation.x += m.rotSpeed.x * dt;
      m.rockMesh.rotation.y += m.rotSpeed.y * dt;

      const distToShip = m.group.position.distanceTo(this.shipPos);
      if (distToShip > 450) {
        this.resetMeteor(m, false);
        continue;
      }

      if (this.started && this.meteorImpactCooldown <= 0 && distToShip < m.radius + shipRadius) {
        const dmg = 14 + Math.round(m.radius * 3.5);
        this.shipHull = Math.max(5, this.shipHull - dmg);
        this.meteorImpactCooldown = 1.1;
        this.shipVel.addScaledVector(_v1.copy(m.velocity).normalize(), 6);
        soundEngine.playImpact();
        const hullPct = Math.round((this.shipHull / this.maxShipHull) * 100);
        this.showToast(
          `Meteor Impact! (-${dmg} Hull)`,
          `Ship Hull at ${hullPct}% — Repair hull with Repair Tool [4].`,
          'warning'
        );
        this.resetMeteor(m, false);
        this.saveProgress();
        continue;
      }

      if (this.started && this.mode === 'eva') {
        const distToEva = m.group.position.distanceTo(this.evaPos);
        if (distToEva < m.radius + 1.25) {
          this.suitHealth = Math.max(5, this.suitHealth - 18);
          this.evaVel.addScaledVector(_v1.copy(m.velocity).normalize(), 12);
          soundEngine.playImpact();
          this.showToast('Struck by Micrometeor!', 'Suit Integrity damaged.', 'warning');
          this.resetMeteor(m, false);
        }
      }
    }
  }

  private updateHunger(dt: number) {
    if (!this.started || this.paused || this.activeModal !== 'none') return;

    const sprinting = (this.keys['ShiftLeft'] || this.keys['ShiftRight']) && (this.mode === 'planet' || this.mode === 'eva');
    const drainRate =
      this.mode === 'interior' || this.mode === 'pilot'
        ? 0.14
        : sprinting
        ? 0.55
        : 0.34;

    this.hunger = Math.max(0, this.hunger - drainRate * dt);
    if (this.hunger <= 0) {
      if (!this.starvationNotified) {
        this.starvationNotified = true;
        this.showToast(
          'Starving!',
          this.food > 0
            ? 'Press [H] to eat a Food Ration!'
            : 'Harvest Starberry Bushes or hunt wildlife on planets!',
          'warning'
        );
      }
      this.suitHealth = Math.max(0, this.suitHealth - 1.9 * dt);
      if (this.suitHealth <= 0 && (this.mode === 'eva' || this.mode === 'planet')) {
        this.suitHealth = 45;
        this.hunger = 25;
        this.boardShipInterior();
        this.showToast('Emergency Hunger Recall', 'Returned to ship. Eat Food [H]!', 'warning');
      }
    }
  }

  private updatePlanetAnimals(dt: number) {
    if (!this.activeSurface || !this.landedPlanet) return;

    const surface = this.activeSurface;
    const biome = this.landedPlanet.biome;

    for (const animal of surface.animals) {
      if (animal.hp <= 0) {
        animal.group.visible = false;
        continue;
      }
      if (animal.attackCooldown > 0) {
        animal.attackCooldown = Math.max(0, animal.attackCooldown - dt);
      }

      const pos = animal.group.position;
      let moveX = 0;
      let moveZ = 0;
      let moveSpeed = 0;

      if (animal.kind === 'wolf' && animal.tamed) {
        // Loyal Tamed Wolf: defend player from nearby bears, otherwise follow player!
        let targetBear: PlanetAnimalRef | null = null;
        let bestBearDist = 24;
        for (const other of surface.animals) {
          if (other.hp > 0 && other.kind === 'bear') {
            const dPlayer = other.group.position.distanceTo(this.evaPos);
            const dWolf = other.group.position.distanceTo(pos);
            if (dPlayer < 22 || dWolf < 16) {
              if (dWolf < bestBearDist) {
                bestBearDist = dWolf;
                targetBear = other;
              }
            }
          }
        }

        if (targetBear) {
          const toBear = _v1.subVectors(targetBear.group.position, pos);
          const dist = Math.hypot(toBear.x, toBear.z);
          if (dist > 2.2) {
            moveX = toBear.x / dist;
            moveZ = toBear.z / dist;
            moveSpeed = 11.4;
          } else if (animal.attackCooldown <= 0) {
            animal.attackCooldown = 0.72;
            targetBear.hp -= 18;
            soundEngine.playImpact();
            if (targetBear.hp <= 0) {
              targetBear.group.visible = false;
              this.food += targetBear.foodDrop;
              soundEngine.playPickup(false);
              this.showToast(
                `Tamed Wolf defeated ${targetBear.name}!`,
                `Gained +${targetBear.foodDrop} Food.`,
                'success'
              );
              this.saveProgress();
            }
          }
        } else {
          const toPlayer = _v1.subVectors(this.evaPos, pos);
          const dist = Math.hypot(toPlayer.x, toPlayer.z);
          if (dist > 5.0) {
            moveX = toPlayer.x / dist;
            moveZ = toPlayer.z / dist;
            moveSpeed = dist > 11 ? 10.8 : 6.4;
          }
        }
      } else if (animal.kind === 'bear') {
        const toPlayer = _v1.subVectors(this.evaPos, pos);
        const dist = Math.hypot(toPlayer.x, toPlayer.z);
        const aggroRange = animal.provoked ? 44 : 26;
        if (dist < aggroRange && !this.isUnderground) {
          if (dist > 2.6) {
            moveX = toPlayer.x / dist;
            moveZ = toPlayer.z / dist;
            moveSpeed = 8.4;
          } else if (animal.attackCooldown <= 0) {
            animal.attackCooldown = 1.35;
            this.suitHealth = Math.max(0, this.suitHealth - 12);
            this.evaVel.x += (toPlayer.x / Math.max(0.5, dist)) * 8;
            this.evaVel.z += (toPlayer.z / Math.max(0.5, dist)) * 8;
            soundEngine.playImpact();
            this.showToast(
              `${animal.name} Attacked! (-12 Suit)`,
              'Tame Wolves [E] to guard you or fend it off with Mining Laser!',
              'warning'
            );
          }
        } else {
          animal.wanderTimer -= dt;
          if (animal.wanderTimer <= 0) {
            animal.wanderTimer = 2.5 + Math.random() * 3.5;
            animal.wanderAngle += (Math.random() - 0.5) * 2.2;
          }
          moveX = Math.sin(animal.wanderAngle);
          moveZ = Math.cos(animal.wanderAngle);
          moveSpeed = 2.6;
        }
      } else if (animal.kind === 'deer') {
        // Space Stags are neutral: calm around explorers and never attack, only fleeing briefly if struck
        if (animal.fleeTimer && animal.fleeTimer > 0) {
          animal.fleeTimer = Math.max(0, animal.fleeTimer - dt);
          const away = _v1.subVectors(pos, this.evaPos);
          const dist = Math.hypot(away.x, away.z);
          if (dist > 0.1) {
            moveX = away.x / dist;
            moveZ = away.z / dist;
            moveSpeed = 8.6;
          }
        } else {
          animal.wanderTimer -= dt;
          if (animal.wanderTimer <= 0) {
            animal.wanderTimer = 2.4 + Math.random() * 3.2;
            animal.wanderAngle += (Math.random() - 0.5) * 2.0;
          }
          moveX = Math.sin(animal.wanderAngle);
          moveZ = Math.cos(animal.wanderAngle);
          moveSpeed = 2.5;
        }
      } else if (animal.kind === 'wolf' && animal.hostile && !animal.tamed) {
        // Provoked Wild Wolf retaliates against the player!
        const toPlayer = _v1.subVectors(this.evaPos, pos);
        const dist = Math.hypot(toPlayer.x, toPlayer.z);
        if (dist < 38 && !this.isUnderground) {
          if (dist > 2.25) {
            moveX = toPlayer.x / dist;
            moveZ = toPlayer.z / dist;
            moveSpeed = 9.4;
          } else if (animal.attackCooldown <= 0) {
            animal.attackCooldown = 1.1;
            this.suitHealth = Math.max(0, this.suitHealth - 9);
            this.evaVel.x += (toPlayer.x / Math.max(0.5, dist)) * 6;
            this.evaVel.z += (toPlayer.z / Math.max(0.5, dist)) * 6;
            soundEngine.playImpact();
            this.showToast(
              `${animal.name} Bit You! (-9 Suit)`,
              'Wild wolves attack back when provoked!',
              'warning'
            );
          }
        } else {
          animal.wanderTimer -= dt;
          if (animal.wanderTimer <= 0) {
            animal.wanderTimer = 2.2 + Math.random() * 3.0;
            animal.wanderAngle += (Math.random() - 0.5) * 2.4;
          }
          moveX = Math.sin(animal.wanderAngle);
          moveZ = Math.cos(animal.wanderAngle);
          moveSpeed = 3.2;
        }
      } else {
        // Calm Wild Wolf & Boar gentle wandering
        animal.wanderTimer -= dt;
        if (animal.wanderTimer <= 0) {
          animal.wanderTimer = 2.2 + Math.random() * 3.2;
          animal.wanderAngle += (Math.random() - 0.5) * 2.4;
          if (pos.distanceTo(animal.homePos) > 28) {
            animal.wanderAngle = Math.atan2(animal.homePos.x - pos.x, animal.homePos.z - pos.z);
          }
        }
        moveX = Math.sin(animal.wanderAngle);
        moveZ = Math.cos(animal.wanderAngle);
        moveSpeed = 3.0;
      }

      if (moveSpeed > 0.05) {
        const nextX = THREE.MathUtils.clamp(pos.x + moveX * moveSpeed * dt, -165, 165);
        const nextZ = THREE.MathUtils.clamp(pos.z + moveZ * moveSpeed * dt, -165, 165);
        const nextY = surface.heightAt(nextX, nextZ, pos.y + 1.5);
        if (!(biome === 'ocean' && nextY < -0.6)) {
          pos.set(nextX, nextY, nextZ);
        } else {
          animal.wanderAngle += Math.PI * 0.75;
        }

        const targetYaw = Math.atan2(moveX, moveZ);
        let diff = targetYaw - animal.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        animal.group.rotation.y += diff * Math.min(1, 8 * dt);

        animal.walkPhase += moveSpeed * 1.4 * dt;
        const swing = Math.sin(animal.walkPhase) * 0.45;
        if (animal.legs.length >= 4) {
          animal.legs[0].rotation.x = swing;
          animal.legs[1].rotation.x = -swing;
          animal.legs[2].rotation.x = -swing;
          animal.legs[3].rotation.x = swing;
        }
      } else {
        for (const leg of animal.legs) {
          leg.rotation.x *= Math.exp(-8 * dt);
        }
      }

      if (animal.tail) {
        animal.tail.rotation.z = Math.sin(this.simTime * (animal.tamed ? 10 : 3)) * (animal.tamed ? 0.4 : 0.14);
      }
    }
  }

  private resetFishing() {
    this.fishingState = 'idle';
    this.fishingBiteTimer = 0;
    this.fishingWindowTimer = 0;
    this.targetFish = null;
    if (this.fishingBobber) this.fishingBobber.visible = false;
    if (this.fishingLine) this.fishingLine.visible = false;
  }

  private reelInFishCatch() {
    const fish = this.targetFish;
    const fallback = FISH_SPECIES[Math.floor(Math.random() * FISH_SPECIES.length)];
    const species = fish ? fish.species : fallback.species;
    const foodGain = fish ? fish.foodValue : fallback.foodValue;
    const crGain = (fish ? fish.creditValue : fallback.creditValue) + (this.equipment.fishing_rod >= 2 ? 15 : 0);
    const rareBonus = fish?.rareBonus ?? (this.equipment.fishing_rod >= 2 && Math.random() < 0.35 ? 'crystal' : undefined);

    if (fish) {
      fish.caught = true;
      fish.group.visible = false;
      fish.respawnTimer = 14 + Math.random() * 10;
    }

    this.fishCount += 1;
    this.food += foodGain;
    this.credits += crGain;
    if (rareBonus) {
      this.addMaterialToSuit(rareBonus, 1);
    }

    soundEngine.playDiscovery();
    this.showToast(
      `Caught ${species}!`,
      `+1 Fish · +${foodGain} Food · +${crGain} CR${rareBonus ? ` · +1 ${MATERIALS[rareBonus].shortName}` : ''}`,
      rareBonus ? 'rare' : 'success'
    );
    this.resetFishing();
    this.saveProgress();
    this.emitHud();
  }

  private updatePlanetFish(dt: number) {
    if (!this.activeSurface || this.activeSurface.fish.length === 0) return;
    const surface = this.activeSurface;
    const waterY = surface.waterLevel;
    if (waterY === null) return;

    let anyFishNearBobber = false;

    for (const fish of surface.fish) {
      if (fish.caught) {
        fish.respawnTimer -= dt;
        if (fish.respawnTimer <= 0) {
          fish.caught = false;
          fish.group.position.copy(fish.homePos);
          fish.group.visible = true;
        }
        continue;
      }

      let moveX = Math.sin(fish.swimAngle);
      let moveZ = Math.cos(fish.swimAngle);
      let speed = fish.swimSpeed;

      const distToBobber =
        this.fishingState !== 'idle' && this.fishingBobber.visible
          ? Math.hypot(
              this.fishingBobber.position.x - fish.group.position.x,
              this.fishingBobber.position.z - fish.group.position.z
            )
          : Infinity;

      if (distToBobber < 15) {
        const dx = this.fishingBobber.position.x - fish.group.position.x;
        const dz = this.fishingBobber.position.z - fish.group.position.z;
        if (distToBobber > 1.0) {
          moveX = dx / distToBobber;
          moveZ = dz / distToBobber;
          fish.swimAngle = Math.atan2(moveX, moveZ);
          speed = fish.swimSpeed * 1.45;
        } else {
          anyFishNearBobber = true;
          speed = 0.5;
        }
      } else {
        fish.swimTimer -= dt;
        if (fish.swimTimer <= 0) {
          fish.swimTimer = 1.6 + Math.random() * 2.6;
          fish.swimAngle += (Math.random() - 0.5) * 1.9;
          if (fish.group.position.distanceTo(fish.homePos) > 22) {
            fish.swimAngle = Math.atan2(
              fish.homePos.x - fish.group.position.x,
              fish.homePos.z - fish.group.position.z
            );
          }
        }
        moveX = Math.sin(fish.swimAngle);
        moveZ = Math.cos(fish.swimAngle);
      }

      const nextX = THREE.MathUtils.clamp(fish.group.position.x + moveX * speed * dt, -162, 162);
      const nextZ = THREE.MathUtils.clamp(fish.group.position.z + moveZ * speed * dt, -162, 162);
      const bedY = surface.heightAt(nextX, nextZ, waterY);
      if (bedY < waterY - 0.45) {
        const swimY = Math.max(bedY + 0.32, waterY - 0.55 + Math.sin(this.simTime * 2.2 + fish.swimPhase) * 0.14);
        fish.group.position.set(nextX, swimY, nextZ);
      } else {
        fish.swimAngle += Math.PI * 0.78;
      }

      let diff = fish.swimAngle - fish.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      fish.group.rotation.y += diff * Math.min(1, 6 * dt);
      fish.tail.rotation.y = Math.sin(this.simTime * 11 + fish.swimPhase) * 0.45;
    }

    if (this.fishingState !== 'idle') {
      if (
        this.mode !== 'planet' ||
        this.activeTool !== 'fishing_rod' ||
        this.evaPos.distanceTo(this.fishingBobber.position) > 46
      ) {
        this.resetFishing();
        this.emitHud();
        return;
      }

      if (this.fishingState === 'waiting') {
        this.fishingBobber.position.y = waterY + Math.sin(this.simTime * 4.5) * 0.05;
        this.fishingBiteTimer -= dt * (anyFishNearBobber ? 1.7 : 1.0);
        if (this.fishingBiteTimer <= 0) {
          let bestFish: PlanetFishRef | null = null;
          let bestDist = 14;
          for (const f of surface.fish) {
            if (f.caught) continue;
            const d = Math.hypot(
              f.group.position.x - this.fishingBobber.position.x,
              f.group.position.z - this.fishingBobber.position.z
            );
            if (d < bestDist) {
              bestDist = d;
              bestFish = f;
            }
          }
          this.targetFish = bestFish;
          this.fishingState = 'biting';
          this.fishingWindowTimer = 3.2;
          soundEngine.playBiteAlert();
          this.showToast('Fish Biting!', 'Left-Click right now to reel in your catch!', 'success');
          this.emitHud();
        }
      } else if (this.fishingState === 'biting') {
        this.fishingBobber.position.y = waterY - 0.18 + Math.sin(this.simTime * 24) * 0.12;
        this.fishingWindowTimer -= dt;
        if (this.fishingWindowTimer <= 0) {
          this.resetFishing();
          this.showToast('Fish Got Away!', 'Cast again and Left-Click quickly when the bobber plunges.', 'warning');
          this.emitHud();
        }
      }
    }
  }

  public buyShopItem(itemId: ShopItem['id']): boolean {
    const item = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!item) return false;

    if (itemId === 'fishing_rod' && this.equipment.fishing_rod >= 1) {
      this.showToast('Already Owned', 'You already own the Deepwater Fishing Rod!', 'info');
      return false;
    }
    if (itemId === 'pro_fishing_rod') {
      if (this.equipment.fishing_rod === 0) {
        this.showToast('Buy Basic Rod First', 'Purchase the Deepwater Fishing Rod before upgrading to Tier 2.', 'warning');
        return false;
      }
      if (this.equipment.fishing_rod >= 2) {
        this.showToast('Max Tier Owned', 'Quantum Angler Rod is already equipped!', 'info');
        return false;
      }
    }
    if (this.credits < item.price) {
      this.showToast('Not Enough Credits', `Need ${item.price} CR (you have ${this.credits} CR).`, 'warning');
      return false;
    }

    this.credits -= item.price;
    if (itemId === 'fishing_rod') {
      this.equipment.fishing_rod = 1;
      this.setActiveTool('fishing_rod');
    } else if (itemId === 'pro_fishing_rod') {
      this.equipment.fishing_rod = 2;
      this.setActiveTool('fishing_rod');
    } else if (itemId === 'food_pack') {
      this.food += 3;
    } else if (itemId === 'hull_patch') {
      this.shipHull = Math.min(this.maxShipHull, this.shipHull + 45);
    }

    soundEngine.playDiscovery();
    this.showToast(`Purchased ${item.name}`, `Remaining balance: ${this.credits} CR.`, 'success');
    this.saveProgress();
    this.emitHud();
    return true;
  }

  public sellAllFish(): number {
    if (this.fishCount <= 0) {
      this.showToast('No Fish to Sell', 'Catch fish from water lagoons first using your Fishing Rod!', 'info');
      return 0;
    }
    const sold = this.fishCount;
    const earned = sold * FISH_SELL_PRICE;
    this.fishCount = 0;
    this.credits += earned;
    soundEngine.playPickup(true);
    this.showToast(
      `Sold ${sold} Fish for +${earned} CR!`,
      `New balance: ${this.credits} CR.`,
      'success'
    );
    this.saveProgress();
    this.emitHud();
    return earned;
  }

  public sellMaterial(mat: MaterialId, amount = 1): boolean {
    const inSuit = this.suitInventory[mat] ?? 0;
    const inShip = this.shipStorage[mat] ?? 0;
    if (inSuit + inShip < amount) return false;

    let rem = amount;
    const takeSuit = Math.min(inSuit, rem);
    this.suitInventory[mat] -= takeSuit;
    rem -= takeSuit;
    if (rem > 0) {
      this.shipStorage[mat] -= rem;
    }

    const earned = MATERIAL_SELL_PRICES[mat] * amount;
    this.credits += earned;
    soundEngine.playPickup(false);
    this.showToast(
      `Sold ${amount} ${MATERIALS[mat].shortName} (+${earned} CR)`,
      `Balance: ${this.credits} CR.`,
      'success'
    );
    this.saveProgress();
    this.emitHud();
    return true;
  }

  private updateCameraAndActors(dt: number) {
    this.shipExterior.group.position.copy(this.shipPos);
    this.shipExterior.group.quaternion.copy(this.shipQuat);
    this.shipInterior.group.position.copy(this.shipPos);
    this.shipInterior.group.quaternion.copy(this.shipQuat);

    const extScale = this.getShipScaleFactor();
    const intS = this.getInteriorScale();

    if (this.mode === 'pilot') {
      if (this.cameraMode === 'first') {
        _v1.set(0, 0.72 * intS.y, -2.9 * intS.z).applyQuaternion(this.shipQuat).add(this.shipPos);
        this.camera.position.copy(_v1);
        this.camera.quaternion.copy(this.shipQuat);
      } else {
        _v1.set(0, 4.6 * extScale, 15.5 * extScale).applyQuaternion(this.shipQuat).add(this.shipPos);
        this.camera.position.lerp(_v1, 1 - Math.exp(-10 * dt));
        _v2.set(0, 0.8 * extScale, -14 * extScale).applyQuaternion(this.shipQuat).add(this.shipPos);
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

    if (this.shipInterior.group.visible && this.interiorWolves.length > 0) {
      const intS = this.getInteriorScale();
      for (let i = 0; i < this.interiorWolves.length; i++) {
        const w = this.interiorWolves[i];
        const phase = this.simTime * 1.4 + i * 1.7;
        w.group.position.x = w.homePos.x + Math.sin(phase * 0.65) * 0.18;
        w.group.position.z = w.homePos.z + Math.cos(phase * 0.55) * 0.22;
        if (this.mode === 'interior') {
          const dx = this.interiorPos.x / intS.x - w.group.position.x;
          const dz = this.interiorPos.z / intS.z - w.group.position.z;
          const targetYaw = Math.atan2(dx, dz);
          let diff = targetYaw - w.group.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          w.group.rotation.y += diff * Math.min(1, 3.5 * dt);
        }
        const legSwing = Math.sin(phase * 2.2) * 0.14;
        if (w.legs.length >= 4) {
          w.legs[0].rotation.x = legSwing;
          w.legs[1].rotation.x = -legSwing;
          w.legs[2].rotation.x = -legSwing;
          w.legs[3].rotation.x = legSwing;
        }
        if (w.tail) {
          w.tail.rotation.z = Math.sin(this.simTime * 8.5 + i) * 0.38;
        }
      }
    }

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
          this.credits += 35;
          soundEngine.playDiscovery();
          this.saveProgress();
          this.showToast(
            `Discovered ${pRef.data.name}! (+35 CR)`,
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
      for (const animal of this.activeSurface.animals) {
        if (animal.hp <= 0) continue;
        const d = camPos.distanceTo(animal.group.position);
        if (animal.tamed && d < 90) {
          project(animal.id, 'Tamed Wolf', 'Companion', animal.group.position, '#22d3ee', 'animal');
        } else if (scannerOn && d < 85) {
          project(
            animal.id,
            animal.name,
            animal.kind === 'wolf' ? 'Tameable (Food)' : animal.hostile ? 'Hostile' : 'Wildlife',
            animal.group.position,
            animal.hostile ? '#ef4444' : '#fbbf24',
            'animal'
          );
        }
      }
      if (scannerOn) {
        for (const bush of this.activeSurface.forageBushes) {
          if (!bush.harvested && camPos.distanceTo(bush.group.position) < 85) {
            project(bush.id, 'Starberry Bush', '+2 Food', bush.group.position, '#fb7185', 'food');
          }
        }
      }
      if (this.activeSurface.fish.length > 0 && (scannerOn || this.activeTool === 'fishing_rod')) {
        let shownFish = 0;
        for (const fish of this.activeSurface.fish) {
          if (fish.caught) continue;
          if (camPos.distanceTo(fish.group.position) < 62 && shownFish < 5) {
            shownFish++;
            project(fish.id, fish.species, 'Water Lagoon', fish.group.position, '#22d3ee', 'fish');
          }
        }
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
      hunger: this.hunger,
      maxHunger: this.maxHunger,
      food: this.food,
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
      tamedWolvesCount: this.tamedWolvesCount,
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
      autopilotActive: this.autopilotActive,
      autopilotMode: this.autopilotMode,
      autopilotTargetName: this.autopilotTargetName,
      autopilotTargetDistance:
        this.autopilotActive && this.autopilotMode === 'planet'
          ? Math.max(
              0,
              Math.round(this.shipPos.distanceTo(this.autopilotTargetPos) - this.autopilotStopDist)
            )
          : 0,
      lunaInRange: this.isLunaInRange(),
      lunaRangeLimit: this.LUNA_PROXIMITY_RANGE,
      tutorialStep: this.tutorialStep,
      tutorialDismissed: this.tutorialDismissed,
      credits: this.credits,
      fishCount: this.fishCount,
      fishingState: this.fishingState,
      hasWaterNearby: Boolean(this.activeSurface && this.activeSurface.waterLevel !== null),
    });

    if (this.started) {
      soundEngine.setMusicContext(
        this.mode === 'interior'
          ? 'interior'
          : this.mode === 'planet' && this.isUnderground
          ? 'underground'
          : this.mode === 'planet'
          ? 'planet'
          : 'space'
      );
    }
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
        else if (this.mode === 'eva') {
          if (this.autopilotActive && !this.landedPlanet) {
            this.updateAutopilot(dt);
          }
          this.updateEvaPhysics(dt);
        } else if (this.mode === 'planet') this.updatePlanetPhysics(dt);

        this.updateToolsAndTargeting(dt);
        this.updateMeteors(dt);
        this.updateHunger(dt);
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
    soundEngine.stopBackgroundMusic();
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
