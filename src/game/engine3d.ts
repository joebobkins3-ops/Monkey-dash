import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ActivePowerUps,
  GameMode,
  GamePhase,
  GhostSample,
  HudSnapshot,
  PlayerProfile,
  PowerUpType,
  RunStats,
  SkinId,
  Vine,
} from './types';
import { getPowerUpDuration, getTrailDef } from './catalog';
import {
  applyVariableJumpCut,
  calculateScoreGain,
  clampDt,
  compactGhostSamples,
  COYOTE_TIME,
  DASH_COOLDOWN,
  DASH_DURATION,
  DASH_SPEED_BONUS,
  DOUBLE_JUMP_VELOCITY,
  getBiomeForDistance,
  getFlowMultiplier,
  getTargetRunSpeed,
  GRAVITY,
  JUMP_BUFFER_TIME,
  JUMP_VELOCITY,
  MUSHROOM_BOUNCE_VELOCITY,
  sampleGhostAtTime,
  VINE_RELEASE_BOOST_X,
  VINE_RELEASE_BOOST_Y,
} from './physics';
import { BASE_BRANCH_Y, PIXELS_PER_METER, WorldEntities, WorldGenerator } from './worldGen';
import { SoundEngine } from './audio';
import { createProceduralTextures, ProceduralTextureSet } from './textures3d';
import {
  createBranchGroup,
  createFlagMesh,
  createFloralRingGroup,
  createMonkeyRig,
  createPowerUpGroup,
  createSharedGeometries,
  createShockwaveRing,
  createToucanGroup,
  MonkeyRig,
  SharedGeoBank,
} from './models3d';
import {
  evaluateRingBonus,
  getNextMilestoneLabel,
  isCrownHopTakeoff,
} from './actionRules';

export interface StartRunOptions {
  mode: GameMode;
  seed?: number;
  targetMeters?: number;
  rivalName?: string;
  rivalSkin?: SkinId;
  rivalGhost?: GhostSample[];
  useHeadstart?: boolean;
  useBackupShield?: boolean;
  silentStart?: boolean;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPhaseChange: (phase: GamePhase) => void;
  onRunComplete: (stats: RunStats) => void;
  onLiveProgress?: (distanceMeters: number, y: number) => void;
  onLiveFinish?: (timeSec: number) => void;
}

// 1 world unit === 1 meter!
const PX_TO_WORLD = 1 / PIXELS_PER_METER;
const PARTICLE_POOL_SIZE = 88;
const BG_TREE_COUNT = 72;
const CLOUD_COUNT = 16;
const AMBIENT_MOTE_COUNT = 36;
const CALL_COOLDOWN = 2.0;
const STREAK_MAX_SEC = 3.2;

interface BlossomRing {
  id: number;
  x: number;
  y: number;
  passed: boolean;
  phase: number;
}

interface Shockwave {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface Particle3D {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  rotSpeed: number;
  baseScale: number;
}

interface BranchVisual {
  group: THREE.Group;
  baseY: number;
  isCrumble: boolean;
}

interface VineVisual {
  group: THREE.Group;
  rope: THREE.Mesh;
}

interface MushroomVisual {
  group: THREE.Group;
  cap: THREE.Mesh;
}

interface ToucanVisual {
  root: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
}

function toWorldX(px: number): number {
  return (px - 120) * PX_TO_WORLD;
}

function toWorldY(py: number): number {
  return (BASE_BRANCH_Y - py) * PX_TO_WORLD;
}

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      probeCanvas.getContext('webgl2') ||
      probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

export class CanopyEngine3D {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  public sound = new SoundEngine();

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget;
  private isSoftwareGl: boolean;
  private gl: WebGLRenderingContext | WebGL2RenderingContext;
  private contextLost = false;

  // Lights & sky
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private skyMat: THREE.ShaderMaterial;
  private fog: THREE.Fog;
  private skyDome: THREE.Mesh;
  private sunDisc: THREE.Mesh;

  // Reusable color temporaries (zero GC in loop)
  private tmpSkyTop = new THREE.Color();
  private tmpSkyMid = new THREE.Color();
  private tmpSkyBot = new THREE.Color();
  private tmpFog = new THREE.Color();
  private tmpSun = new THREE.Color();
  private tmpFar = new THREE.Color();
  private tmpMid = new THREE.Color();
  private tmpLeaf = new THREE.Color();
  private tmpCamTarget = new THREE.Vector3();
  private tmpLookTarget = new THREE.Vector3();
  private tmpVec = new THREE.Vector3();

  // Procedural assets & shared banks
  private textures: ProceduralTextureSet;
  private geo: SharedGeoBank;
  private mats: {
    bark: THREE.MeshStandardMaterial;
    crumbleBark: THREE.MeshStandardMaterial;
    moss: THREE.MeshStandardMaterial;
    crumbleMoss: THREE.MeshStandardMaterial;
    leaf: THREE.MeshStandardMaterial;
    thorn: THREE.MeshStandardMaterial;
    finishWhite: THREE.MeshStandardMaterial;
    finishBlack: THREE.MeshStandardMaterial;
    banana: THREE.MeshStandardMaterial;
    goldenBanana: THREE.MeshStandardMaterial;
    vineRope: THREE.MeshStandardMaterial;
    vineAnchor: THREE.MeshStandardMaterial;
    mushroomStem: THREE.MeshStandardMaterial;
    mushroomCap: THREE.MeshStandardMaterial;
    cloud: THREE.MeshStandardMaterial;
    farRidge: THREE.MeshStandardMaterial;
    midRidge: THREE.MeshStandardMaterial;
    bgTreeTrunk: THREE.MeshStandardMaterial;
    bgTreeLeaf: THREE.MeshStandardMaterial;
  };

  // World groups & entity maps
  private worldGroup = new THREE.Group();
  private envGroup = new THREE.Group();
  private branchMap = new Map<number, BranchVisual>();
  private vineMap = new Map<number, VineVisual>();
  private bananaMap = new Map<number, THREE.Mesh>();
  private mushroomMap = new Map<number, MushroomVisual>();
  private powerUpMap = new Map<number, THREE.Group>();
  private toucanMap = new Map<number, ToucanVisual>();
  private clouds: THREE.Group[] = [];
  private bgTreeInst!: THREE.InstancedMesh;
  private bgTrunkInst!: THREE.InstancedMesh;
  private bgTreeSeeds: { offsetX: number; z: number; y: number; scale: number; phase: number }[] = [];
  private pbFlag: THREE.Group | null = null;
  private pbFlagDist = -1;
  private ringMap = new Map<number, THREE.Group>();
  private blossomRings: BlossomRing[] = [];
  private spawnedRingBranches = new Set<number>();
  private nextRingId = 1;
  private shockwaves: Shockwave[] = [];
  private shockIdx = 0;
  private ambientMotes: { mesh: THREE.Mesh; ox: number; oy: number; oz: number; phase: number }[] = [];

  // Player & Rival 3D Rigs
  private monkeyRig: MonkeyRig;
  private contactShadow: THREE.Mesh;
  private rivalRig: MonkeyRig;

  // Particle pool
  private particles: Particle3D[] = [];
  private particleIdx = 0;

  // Loop & lifecycle
  private rafId: number | null = null;
  private pollTimer: number | null = null;
  private destroyed = false;
  private lastTs = 0;
  private time = 0;
  private width = 1280;
  private height = 720;
  private resizeObserver: ResizeObserver | null = null;
  private modalOpen = false;
  private lastIdleDraw = 0;

  // Game state
  private phase: GamePhase = 'title';
  private mode: GameMode = 'endless';
  private profile: PlayerProfile;
  private worldGen: WorldGenerator = new WorldGenerator(1337);
  private world: WorldEntities = {
    branches: [],
    vines: [],
    bananas: [],
    mushrooms: [],
    powerUps: [],
    toucans: [],
  };

  // Player physics (in game pixels for exact parity with WorldGenerator & physics.ts)
  private px = 120;
  private py = BASE_BRANCH_Y;
  private pvx = 0;
  private pvy = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private jumpsUsed = 0;
  private runCycle = 0;
  private scaleX = 1;
  private scaleY = 1;
  private activeVine: Vine | null = null;
  private dashTimer = 0;
  private dashCooldown = 0;
  private invulnTimer = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private feverFlash = 0;
  private jumpHeld = false;
  private keysDown = new Set<string>();

  // Unique Canopy Rush action & streak state
  private slamming = false;
  private actionText: string | null = null;
  private actionTextTimer = 0;
  private callCooldown = 0;
  private callPulseTimer = 0;
  private ringsPassed = 0;
  private consecutiveRings = 0;
  private streakTimer = 0; // seconds remaining before combo resets
  private currentBranchEndX = -1;
  private currentFov = 50;

  // Scoring & state
  private score = 0;
  private distance = 0;
  private bananas = 0;
  private treesJumped = 0;
  private vinesSwung = 0;
  private combo = 0;
  private maxCombo = 1;
  private flow = 0;
  private fever = false;
  private feverTimer = 0;
  private powerUpsCollected = 0;
  private elapsedSec = 0;
  private newBestPassed = false;
  private toastText: string | null = null;
  private toastTimer = 0;
  private countdownTimer = 0;
  private lastCountdownInt = 4;
  private raceTargetMeters = 500;
  private lastHudEmit = 0;
  private lastLiveEmit = 0;
  private lastGhostRecord = 0;
  private ghostSamples: GhostSample[] = [];

  private activePowerUps: ActivePowerUps = {
    magnet: 0,
    shield: 0,
    rocket: 0,
    glider: 0,
    doubleBanana: 0,
  };

  // Rival / opponent state
  private rivalName: string | null = null;
  private rivalSkin: SkinId = 'tamarin';
  private rivalGhost: GhostSample[] | null = null;
  private liveOpponentDistance = 0;
  private liveOpponentY = BASE_BRANCH_Y;
  private liveOpponentFinished = false;
  private liveOpponentFinishTime: number | null = null;

  constructor(
    container: HTMLElement,
    profile: PlayerProfile,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.profile = profile;
    this.callbacks = callbacks;
    this.sound.setMuted(profile.muted);

    this.isSoftwareGl = detectSoftwareGl();

    // Initialize WebGLRenderer inside isolated container
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.gl = this.renderer.getContext();

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // Scene & Soft Atmospheric Fog (matched dynamically to biome horizon!)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcff0eb);
    this.fog = new THREE.Fog(0xdff4ef, 22, 118);
    this.scene.fog = this.fog;

    // Camera (dynamic action angle)
    this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.4, 240);
    this.camera.position.set(-7.5, 4.2, 16);

    // Environment map (RoomEnvironment PMREM) for gentle indirect bounce fill
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.72;

    // Soft dreamy sunlit outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xf2fbff, 0x628c52, 1.4);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff6e0, 2.05);
    this.sunLight.position.set(14, 24, 18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 68;
    const d = 18;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0xa3ebe0, 1.05);
    this.rimLight.position.set(-14, 10, -14);
    this.scene.add(this.rimLight);

    // Procedural textures & shared rounded geometries
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.geo = createSharedGeometries();

    this.mats = {
      bark: new THREE.MeshStandardMaterial({
        color: 0x8a5b3b,
        roughness: 0.9,
        metalness: 0.0,
      }),
      crumbleBark: new THREE.MeshStandardMaterial({
        color: 0xbba28b,
        roughness: 0.95,
        metalness: 0.0,
      }),
      moss: new THREE.MeshStandardMaterial({
        color: 0x52c97a,
        roughness: 0.84,
        metalness: 0.0,
      }),
      crumbleMoss: new THREE.MeshStandardMaterial({
        color: 0xe8c97b,
        roughness: 0.88,
        metalness: 0.0,
      }),
      leaf: new THREE.MeshStandardMaterial({
        color: 0x3eb368,
        roughness: 0.84,
        metalness: 0.0,
      }),
      thorn: new THREE.MeshStandardMaterial({
        color: 0xf1626d,
        emissive: 0x8f2431,
        emissiveIntensity: 0.2,
        roughness: 0.36,
        metalness: 0.08,
      }),
      finishWhite: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.55,
      }),
      finishBlack: new THREE.MeshStandardMaterial({
        color: 0x2a292e,
        roughness: 0.62,
      }),
      banana: new THREE.MeshStandardMaterial({
        color: 0xffe259,
        emissive: 0xd49a1a,
        emissiveIntensity: 0.22,
        roughness: 0.36,
        metalness: 0.06,
      }),
      goldenBanana: new THREE.MeshStandardMaterial({
        color: 0xffc83d,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.5,
        roughness: 0.2,
        metalness: 0.82,
      }),
      vineRope: new THREE.MeshStandardMaterial({
        color: 0x5ed689,
        roughness: 0.8,
      }),
      vineAnchor: new THREE.MeshStandardMaterial({
        color: 0x2b7546,
        roughness: 0.9,
      }),
      mushroomStem: new THREE.MeshStandardMaterial({
        color: 0xfff5db,
        roughness: 0.85,
      }),
      mushroomCap: new THREE.MeshStandardMaterial({
        color: 0xf5697e,
        emissive: 0x992b3f,
        emissiveIntensity: 0.2,
        roughness: 0.42,
        metalness: 0.04,
      }),
      cloud: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xf0f9ff,
        emissiveIntensity: 0.38,
        roughness: 1.0,
      }),
      farRidge: new THREE.MeshStandardMaterial({
        color: 0x5ca89a,
        roughness: 0.96,
      }),
      midRidge: new THREE.MeshStandardMaterial({
        color: 0x3b8c6b,
        roughness: 0.94,
      }),
      bgTreeTrunk: new THREE.MeshStandardMaterial({
        color: 0x6e4d37,
        roughness: 0.95,
      }),
      bgTreeLeaf: new THREE.MeshStandardMaterial({
        color: 0x48b070,
        roughness: 0.88,
      }),
    };

    // Sky dome shader (airy pastel daylight zenith -> creamy warm horizon)
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x2b9cd8) },
        midColor: { value: new THREE.Color(0x7fd6f5) },
        botColor: { value: new THREE.Color(0xfff3cf) },
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 botColor;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition).y;
          vec3 col = mix(botColor, midColor, smoothstep(-0.22, 0.28, h));
          col = mix(col, topColor, smoothstep(0.22, 0.78, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(185, 28, 18), this.skyMat);
    this.scene.add(this.skyDome);

    // Soft glowing atmospheric sun halo (zero hard polygon edge!)
    this.sunDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(42, 42),
      new THREE.MeshBasicMaterial({
        map: this.textures.sunGlow,
        transparent: true,
        depthWrite: false,
        fog: false,
      })
    );
    this.scene.add(this.sunDisc);

    // Environment & horizon depth
    this.scene.add(this.envGroup);
    this.buildEnvironmentScenery();

    // Dynamic world entities group
    this.scene.add(this.worldGroup);

    // Player monkey rig & soft contact shadow disc
    this.monkeyRig = createMonkeyRig(profile.equippedSkin, false);
    this.scene.add(this.monkeyRig.root);

    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 1.4),
      new THREE.MeshBasicMaterial({
        map: this.textures.shadowDisc,
        transparent: true,
        depthWrite: false,
        opacity: 0.75,
      })
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.contactShadow);

    // Rival / Ghost translucent monkey rig
    this.rivalRig = createMonkeyRig('tamarin', true);
    this.rivalRig.root.visible = false;
    this.scene.add(this.rivalRig.root);

    // Pre-allocated 3D soft particle pool (zero GC!)
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x86efac,
        emissive: 0x22c55e,
        emissiveIntensity: 0.4,
        roughness: 0.45,
      });
      const mesh = new THREE.Mesh(this.geo.particleBox, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        rotSpeed: 4,
        baseScale: 1,
      });
    }

    // Pre-allocated expanding Shockwave Rings (Crown Hop, Banana Call, Coconut Slam, Blossom Ring)
    for (let i = 0; i < 4; i++) {
      const sw = createShockwaveRing();
      this.scene.add(sw);
      this.shockwaves.push({ mesh: sw, active: false, life: 0, maxLife: 0.45, maxScale: 4.5 });
    }

    // Soft ambient floating golden pollen / firefly motes
    const moteGeo = new THREE.SphereGeometry(0.11, 8, 6);
    const moteMat = new THREE.MeshBasicMaterial({ color: 0xfef3a8, transparent: true, opacity: 0.7 });
    for (let i = 0; i < AMBIENT_MOTE_COUNT; i++) {
      const m = new THREE.Mesh(moteGeo, moteMat);
      const ox = (Math.random() - 0.5) * 34;
      const oy = (Math.random() - 0.25) * 11;
      const oz = (Math.random() - 0.5) * 10 - 2;
      m.position.set(ox, oy, oz);
      this.scene.add(m);
      this.ambientMotes.push({ mesh: m, ox, oy, oz, phase: Math.random() * Math.PI * 2 });
    }

    this.setupTitleScene();
    this.attachEvents();
    this.handleResize();
    this.startLoop();
  }

  private buildEnvironmentScenery(): void {
    // Distant valley mist floor far below branches so no void ever shows
    const valleyFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(360, 260),
      new THREE.MeshStandardMaterial({ color: 0x3b7a62, roughness: 1 })
    );
    valleyFloor.rotation.x = -Math.PI / 2;
    valleyFloor.position.set(0, -19.5, -20);
    this.envGroup.add(valleyFloor);

    // Soft rolling organic hills & valley domes (replaces sharp triangular cones!)
    const hillGeo = new THREE.SphereGeometry(19, 26, 16);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(hillGeo, i % 2 === 0 ? this.mats.farRidge : this.mats.midRidge);
      const spreadX = (i - 7.5) * 18;
      const z = i % 2 === 0 ? -64 - (i % 3) * 8 : -40 - (i % 3) * 6;
      const s = 0.85 + (i % 4) * 0.22;
      m.scale.set(s * 1.65, s * 0.92, s * 0.85);
      m.position.set(spreadX, -20 + (i % 3) * 2.2, z);
      this.envGroup.add(m);
    }

    // Instanced background rainforest canopy trees pushed deeper & lower so foreground runway pops cleanly!
    this.bgTrunkInst = new THREE.InstancedMesh(this.geo.trunkCyl, this.mats.bgTreeTrunk, BG_TREE_COUNT);
    this.bgTreeInst = new THREE.InstancedMesh(this.geo.leafCluster, this.mats.bgTreeLeaf, BG_TREE_COUNT);
    for (let i = 0; i < BG_TREE_COUNT; i++) {
      this.bgTreeSeeds.push({
        offsetX: (i / BG_TREE_COUNT) * 120 - 60,
        z: i % 3 === 0 ? -15 - Math.random() * 8 : -25 - Math.random() * 18,
        y: -12.0 + (Math.random() - 0.5) * 3.8,
        scale: 1.5 + Math.random() * 2.1,
        phase: Math.random() * Math.PI * 2,
      });
    }
    this.envGroup.add(this.bgTrunkInst, this.bgTreeInst);

    // Low-poly sunlit drifting clouds
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const c = new THREE.Group();
      const puffs = 3 + (i % 2);
      for (let p = 0; p < puffs; p++) {
        const mesh = new THREE.Mesh(this.geo.cloudPuff, this.mats.cloud);
        const s = 1.4 + (p === 1 ? 0.85 : 0.2) + (i % 3) * 0.25;
        mesh.scale.set(s * 1.45, s * 0.62, s);
        mesh.position.set((p - 1) * 1.9, p === 1 ? 0.55 : 0, (p % 2) * 0.35);
        c.add(mesh);
      }
      c.position.set((i - 8) * 14, 11 + (i % 4) * 3.2, -26 - (i % 3) * 16);
      this.clouds.push(c);
      this.envGroup.add(c);
    }
  }

  private clearWorldMeshes(): void {
    for (const bv of this.branchMap.values()) this.worldGroup.remove(bv.group);
    this.branchMap.clear();
    for (const vv of this.vineMap.values()) this.worldGroup.remove(vv.group);
    this.vineMap.clear();
    for (const m of this.bananaMap.values()) this.worldGroup.remove(m);
    this.bananaMap.clear();
    for (const mv of this.mushroomMap.values()) this.worldGroup.remove(mv.group);
    this.mushroomMap.clear();
    for (const pu of this.powerUpMap.values()) this.worldGroup.remove(pu);
    this.powerUpMap.clear();
    for (const tv of this.toucanMap.values()) this.worldGroup.remove(tv.root);
    this.toucanMap.clear();
    for (const r of this.ringMap.values()) this.worldGroup.remove(r);
    this.ringMap.clear();
    this.blossomRings = [];
    this.spawnedRingBranches.clear();
    if (this.pbFlag) {
      this.worldGroup.remove(this.pbFlag);
      this.pbFlag = null;
      this.pbFlagDist = -1;
    }
  }

  public setProfile(profile: PlayerProfile): void {
    this.profile = profile;
    this.sound.setMuted(profile.muted);
    this.monkeyRig.updateCosmetics(profile.equippedSkin);
  }

  public setLiveOpponentState(
    name: string,
    skin: SkinId,
    distance: number,
    y: number,
    finished: boolean,
    finishTimeSec: number | null
  ): void {
    this.rivalName = name;
    this.rivalSkin = skin;
    this.liveOpponentDistance = distance;
    this.liveOpponentY = y;
    this.liveOpponentFinished = finished;
    this.liveOpponentFinishTime = finishTimeSec;
    this.rivalRig.updateCosmetics(skin);
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    document.body.dataset.state = phase === 'countdown' ? 'playing' : phase;
    this.callbacks.onPhaseChange(phase);
    this.emitHud(true);
  }

  private setupTitleScene(): void {
    this.resetWorld(Date.now() % 100000, null);
    this.px = 540;
    this.py = BASE_BRANCH_Y;
    this.setPhase('title');
  }

  private resetWorld(seed: number, targetMeters: number | null): void {
    this.clearWorldMeshes();
    this.world = {
      branches: [],
      vines: [],
      bananas: [],
      mushrooms: [],
      powerUps: [],
      toucans: [],
    };
    this.worldGen = new WorldGenerator(seed, targetMeters);
    this.worldGen.seedInitial(this.world);

    this.px = 120;
    this.py = BASE_BRANCH_Y;
    this.pvx = 320;
    this.pvy = 0;
    this.grounded = true;
    this.coyoteTimer = COYOTE_TIME;
    this.jumpBufferTimer = 0;
    this.jumpsUsed = 0;
    this.scaleX = 1;
    this.scaleY = 1;
    this.activeVine = null;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.invulnTimer = 0;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.feverFlash = 0;
    this.jumpHeld = false;
    this.keysDown.clear();

    this.slamming = false;
    this.actionText = null;
    this.actionTextTimer = 0;
    this.callCooldown = 0;
    this.callPulseTimer = 0;
    this.ringsPassed = 0;
    this.consecutiveRings = 0;
    this.streakTimer = 0;
    this.currentBranchEndX = 1060;
    this.currentFov = 50;
    for (const sw of this.shockwaves) {
      sw.active = false;
      sw.mesh.visible = false;
    }

    this.score = 0;
    this.distance = 0;
    this.bananas = 0;
    this.treesJumped = 0;
    this.vinesSwung = 0;
    this.combo = 0;
    this.maxCombo = 1;
    this.flow = 0;
    this.fever = false;
    this.feverTimer = 0;
    this.powerUpsCollected = 0;
    this.elapsedSec = 0;
    this.newBestPassed = false;
    this.toastText = null;
    this.toastTimer = 0;
    this.lastGhostRecord = 0;
    this.ghostSamples = [{ t: 0, x: 0, y: 0 }];

    this.activePowerUps = {
      magnet: 0,
      shield: 0,
      rocket: 0,
      glider: 0,
      doubleBanana: 0,
    };

    for (const p of this.particles) {
      p.active = false;
      p.mesh.visible = false;
    }

    this.monkeyRig.bodyPivot.rotation.set(0, 0, 0);
    this.syncWorldMeshes();
    this.syncAtmosphere(0, false, 1);
  }

  public startRun(opts: StartRunOptions): void {
    if (!opts.silentStart) {
      this.sound.unlock();
    }
    this.mode = opts.mode;
    this.raceTargetMeters = opts.targetMeters ?? 500;
    const seed = opts.seed ?? Math.floor(Math.random() * 1_000_000_000);
    const finishTarget =
      opts.mode === 'race_ghost' || opts.mode === 'race_live' ? this.raceTargetMeters : null;

    this.resetWorld(seed, finishTarget);

    this.rivalName = opts.rivalName ?? null;
    this.rivalSkin = opts.rivalSkin ?? 'tamarin';
    this.rivalGhost = opts.rivalGhost ?? null;
    this.rivalRig.updateCosmetics(this.rivalSkin);
    this.liveOpponentDistance = 0;
    this.liveOpponentY = BASE_BRANCH_Y;
    this.liveOpponentFinished = false;
    this.liveOpponentFinishTime = null;

    if (opts.useHeadstart) {
      this.activePowerUps.rocket = getPowerUpDuration('rocket', this.profile.upgrades.rocket);
      this.spawnToast('Rocket Headstart!');
      this.sound.powerUp();
    }
    if (opts.useBackupShield) {
      this.activePowerUps.shield = Math.max(
        this.activePowerUps.shield,
        getPowerUpDuration('shield', this.profile.upgrades.shield)
      );
    }

    if (opts.mode === 'race_live' || opts.mode === 'race_ghost') {
      this.countdownTimer = 3.0;
      this.lastCountdownInt = 4;
      this.setPhase('countdown');
    } else {
      this.setPhase('playing');
    }
  }

  public returnToTitle(): void {
    this.rivalName = null;
    this.rivalGhost = null;
    this.rivalRig.root.visible = false;
    this.setupTitleScene();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.keysDown.clear();
      this.setPhase('paused');
    } else if (this.phase === 'paused') {
      this.keysDown.clear();
      this.lastTs = performance.now();
      this.setPhase('playing');
    }
  }

  public triggerJumpDown(superJump = false): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    this.jumpHeld = true;
    this.slamming = false;
    this.jumpBufferTimer = JUMP_BUFFER_TIME;
    if (superJump && (this.coyoteTimer > 0 || this.grounded)) {
      this.pvy = JUMP_VELOCITY * 1.12;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpsUsed = 1;
      this.jumpBufferTimer = 0;
      this.scaleX = 0.8;
      this.scaleY = 1.28;
      this.sound.jump(true);
      this.spawnBurst(toWorldX(this.px), toWorldY(this.py), 9, [0x86efac, 0xfde047], 4.2);
    }
  }

  public triggerJumpUp(): void {
    this.jumpHeld = false;
    if (this.phase === 'playing' && !this.activeVine && this.pvy < 0 && this.activePowerUps.glider <= 0) {
      this.pvy = applyVariableJumpCut(this.pvy);
    }
  }

  public triggerDash(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (this.dashCooldown > 0 || this.activeVine) return;
    this.dashTimer = DASH_DURATION;
    this.dashCooldown = DASH_COOLDOWN;
    this.slamming = false;
    this.invulnTimer = Math.max(this.invulnTimer, DASH_DURATION + 0.14);
    this.pvy = Math.min(this.pvy, 40);
    this.scaleX = 1.3;
    this.scaleY = 0.76;
    this.trauma = Math.min(1, this.trauma + 0.25);
    this.sound.dash();
    const trail = getTrailDef(this.profile.equippedTrail);
    const cols = trail.colors.map((c) => new THREE.Color(c).getHex());
    this.spawnBurst(toWorldX(this.px) - 0.6, toWorldY(this.py) + 0.7, 14, cols, 6.2);
  }

  /**
   * Unique monkey signature move: Banana Call Pulse!
   * Emits a golden radial shockwave that pulls nearby bananas right to you
   * and grants a gentle upward hangtime hop over tricky gaps.
   */
  public triggerBananaCall(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (this.callCooldown > 0 || this.activeVine) return;
    this.callCooldown = CALL_COOLDOWN;
    this.callPulseTimer = 0.65;
    if (!this.grounded && this.activePowerUps.rocket <= 0) {
      this.pvy = Math.min(this.pvy, -210);
    }
    this.scaleX = 1.18;
    this.scaleY = 0.88;
    this.sound.powerUp();
    this.spawnShockwave(toWorldX(this.px), toWorldY(this.py) + 0.8, 0xfde047, 5.8, 0.55);
    this.spawnBurst(toWorldX(this.px), toWorldY(this.py) + 0.85, 10, [0xfde047, 0xfda4af, 0x86efac], 4.8);
    this.showActionText('Banana Call!');
    // Pull nearby bananas aggressively toward monkey
    let pulled = 0;
    for (let i = 0; i < this.world.bananas.length; i++) {
      const ba = this.world.bananas[i];
      if (ba.collected) continue;
      const d = Math.hypot(this.px - ba.x, this.py - ba.baseY);
      if (d < 420) {
        pulled++;
      }
    }
    if (pulled >= 3) {
      this.streakTimer = STREAK_MAX_SEC;
    }
  }

  public triggerSlam(): void {
    this.sound.unlock();
    if (this.phase !== 'playing' || this.grounded || this.activeVine) return;
    if (this.activePowerUps.rocket > 0) return;
    this.slamming = true;
    this.pvy = Math.max(this.pvy, 1020);
    this.scaleX = 0.76;
    this.scaleY = 1.28;
    this.sound.dash();
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (!open) this.lastIdleDraw = 0;
  }

  private handleResize = (): void => {
    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(320, Math.round(rect.width));
    this.height = Math.max(240, Math.round(rect.height));
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;

    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      e.preventDefault();
      if (!e.repeat) {
        if (this.phase === 'title') {
          this.startRun({ mode: 'endless' });
          return;
        }
        this.triggerJumpDown();
      }
      this.keysDown.add(code);
    } else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyD' || code === 'ArrowRight') {
      if (!e.repeat && this.phase === 'playing') {
        this.triggerDash();
      }
    } else if (code === 'KeyA' || code === 'ArrowLeft' || code === 'KeyQ' || code === 'KeyE') {
      if (!e.repeat && this.phase === 'playing') {
        this.triggerBananaCall();
      }
    } else if (code === 'KeyS' || code === 'ArrowDown') {
      if (!e.repeat && this.phase === 'playing') {
        this.triggerSlam();
      }
    } else if (code === 'KeyP' || code === 'Escape') {
      if (!e.repeat && (this.phase === 'playing' || this.phase === 'paused')) {
        e.preventDefault();
        this.togglePause();
      }
    } else if (code === 'KeyM' && !e.repeat) {
      this.sound.setMuted(!this.sound.isMuted());
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.keysDown.delete(code);
    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      this.triggerJumpUp();
    }
  };

  private onBlur = (): void => {
    this.keysDown.clear();
    this.jumpHeld = false;
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
    this.lastTs = performance.now();
  };

  private attachEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onBlur);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResize);
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.pollTimer !== null) window.clearTimeout(this.pollTimer);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onBlur);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();

    this.clearWorldMeshes();
    this.textures.dispose();
    this.geo.dispose();
    Object.values(this.mats).forEach((m) => m.dispose());
    this.skyMat.dispose();
    this.skyDome.geometry.dispose();
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /**
   * Frame pacing safe on both hardware GPUs and software WebGL (SwiftShader/llvmpipe).
   * Waits for GPU commands to retire before scheduling the next tick on software GL.
   */
  private afterDraw(cb: FrameRequestCallback): void {
    if (this.destroyed) return;
    if (!this.isSoftwareGl) {
      this.rafId = requestAnimationFrame(cb);
      return;
    }
    const gl2 = this.gl as WebGL2RenderingContext;
    if (typeof gl2.fenceSync === 'function') {
      const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl2.flush();
      const poll = () => {
        if (this.destroyed) {
          if (sync) gl2.deleteSync(sync);
          return;
        }
        const status = sync ? gl2.getSyncParameter(sync, gl2.SYNC_STATUS) : gl2.SIGNALED;
        if (status === gl2.SIGNALED) {
          if (sync) gl2.deleteSync(sync);
          this.pollTimer = window.setTimeout(() => {
            if (!this.destroyed) {
              this.rafId = requestAnimationFrame(cb);
            }
          }, 80);
        } else {
          this.pollTimer = window.setTimeout(poll, 5);
        }
      };
      this.pollTimer = window.setTimeout(poll, 5);
    } else {
      this.pollTimer = window.setTimeout(() => {
        if (!this.destroyed) this.rafId = requestAnimationFrame(cb);
      }, 90);
    }
  }

  private startLoop(): void {
    this.lastTs = performance.now();
    const tick: FrameRequestCallback = (ts) => {
      if (this.destroyed) return;
      const rawDt = (ts - this.lastTs) / 1000;
      this.lastTs = ts;
      const dt = clampDt(rawDt);

      if (!this.modalOpen && !this.contextLost) {
        this.update(dt);
        const isIdle = this.phase === 'title' || this.phase === 'paused' || this.phase === 'gameover';
        if (!isIdle || ts - this.lastIdleDraw >= 55) {
          this.lastIdleDraw = ts;
          this.renderFrame(dt);
        }
      }
      this.afterDraw(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.time += dt;

    // Showcase scene on Title Screen
    if (this.phase === 'title') {
      this.px = 585 + Math.sin(this.time * 0.4) * 14;
      this.py = BASE_BRANCH_Y + Math.abs(Math.sin(this.time * 2.8)) * -10;
      this.runCycle = this.time * 2.4;
      for (const v of this.world.vines) {
        v.angle = Math.sin(this.time * 1.4 + v.id) * 0.14;
      }
      this.updateParticles(dt);
      this.syncWorldMeshes();
      this.syncMonkeyVisual(dt, true);
      this.syncAtmosphere(0, false, dt);
      return;
    }

    if (this.phase === 'paused' || this.phase === 'gameover') {
      this.trauma = Math.max(0, this.trauma - dt * 2.4);
      this.updateParticles(dt);
      return;
    }

    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const num = Math.max(0, Math.ceil(this.countdownTimer));
      if (num < this.lastCountdownInt && num > 0) {
        this.lastCountdownInt = num;
        this.sound.countdown(false);
        this.emitHud(true);
      }
      if (this.countdownTimer <= 0) {
        this.sound.countdown(true);
        this.setPhase('playing');
      }
      this.syncWorldMeshes();
      this.syncMonkeyVisual(dt, false);
      return;
    }

    // Active play timers
    this.trauma = Math.max(0, this.trauma - dt * 2.8);
    this.feverFlash = Math.max(0, this.feverFlash - dt * 1.9);
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastText = null;
    }
    if (this.actionTextTimer > 0) {
      this.actionTextTimer -= dt;
      if (this.actionTextTimer <= 0) this.actionText = null;
    }
    if (this.callCooldown > 0) this.callCooldown = Math.max(0, this.callCooldown - dt);
    if (this.callPulseTimer > 0) this.callPulseTimer = Math.max(0, this.callPulseTimer - dt);

    // Decaying addictive streak timer!
    if (this.streakTimer > 0) {
      this.streakTimer = Math.max(0, this.streakTimer - dt);
      if (this.streakTimer <= 0 && !this.fever) {
        this.combo = 0;
        this.consecutiveRings = 0;
      }
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateParticles(dt * 0.4);
      return;
    }

    this.elapsedSec += dt;

    // Power-up timers
    if (this.activePowerUps.magnet > 0) this.activePowerUps.magnet = Math.max(0, this.activePowerUps.magnet - dt);
    if (this.activePowerUps.rocket > 0) this.activePowerUps.rocket = Math.max(0, this.activePowerUps.rocket - dt);
    if (this.activePowerUps.glider > 0) this.activePowerUps.glider = Math.max(0, this.activePowerUps.glider - dt);
    if (this.activePowerUps.doubleBanana > 0) {
      this.activePowerUps.doubleBanana = Math.max(0, this.activePowerUps.doubleBanana - dt);
    }
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);

    // Fever timer
    if (this.fever) {
      this.feverTimer -= dt;
      this.flow = Math.max(0, (this.feverTimer / 8) * 100);
      if (this.feverTimer <= 0) {
        this.fever = false;
        this.flow = 0;
      }
    } else {
      this.flow = Math.max(0, this.flow - dt * 2.4);
    }

    // Squash & stretch recovery
    this.scaleX += (1 - this.scaleX) * Math.min(1, dt * 14);
    this.scaleY += (1 - this.scaleY) * Math.min(1, dt * 14);

    // Generate upcoming canopy ahead
    this.worldGen.generateAhead(this.world, this.px + 2900);

    // Input timers
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer -= dt;
    if (this.grounded) {
      this.coyoteTimer = COYOTE_TIME;
      this.jumpsUsed = 0;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // Target speed
    const targetSpeed = getTargetRunSpeed(this.distance, this.fever);
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.pvx = targetSpeed + DASH_SPEED_BONUS;
    } else if (this.activePowerUps.rocket > 0) {
      this.pvx = targetSpeed + 360;
    } else if (!this.activeVine) {
      this.pvx += (targetSpeed - this.pvx) * Math.min(1, dt * 6);
    }

    // Active vine swing
    if (this.activeVine) {
      const v = this.activeVine;
      v.angVel += -Math.sin(v.angle) * 26 * dt;
      v.angVel *= 0.996;
      v.angle += v.angVel * dt;
      if (v.angle < 0.75) v.angle += dt * 1.15;
      this.px = v.anchorX + Math.sin(v.angle) * v.length;
      this.py = v.anchorY + Math.cos(v.angle) * v.length + 34;
      this.pvy = 0;

      if (this.jumpBufferTimer > 0 || v.angle > 0.95) {
        this.jumpBufferTimer = 0;
        const perfect = v.angle > 0.25 && v.angle < 0.85;
        v.grabbed = false;
        v.used = true;
        this.activeVine = null;
        this.pvx = targetSpeed + (perfect ? VINE_RELEASE_BOOST_X + 75 : VINE_RELEASE_BOOST_X * 0.6);
        this.pvy = perfect ? VINE_RELEASE_BOOST_Y : VINE_RELEASE_BOOST_Y * 0.88;
        this.jumpsUsed = 1;
        this.dashCooldown = 0;
        this.scaleX = 0.82;
        this.scaleY = 1.24;
        this.sound.vineLaunch();
        if (perfect) {
          this.bumpCombo(2, 'Perfect Swing!');
        }
        this.spawnBurst(toWorldX(this.px), toWorldY(this.py) + 0.8, 12, [0x86efac, 0xfde047], 5.8);
      }
    } else {
      // Buffered jump execution
      const maxJumps = this.activePowerUps.glider > 0 ? 3 : 2;
      if (this.jumpBufferTimer > 0) {
        if (this.coyoteTimer > 0) {
          // Crown Hop bonus for leaping cleanly right off the sunlit tip of a branch!
          const crownHop = isCrownHopTakeoff(this.px, this.currentBranchEndX);
          this.pvy = crownHop ? JUMP_VELOCITY * 1.07 : JUMP_VELOCITY;
          this.grounded = false;
          this.coyoteTimer = 0;
          this.jumpsUsed = 1;
          this.jumpBufferTimer = 0;
          this.scaleX = 0.84;
          this.scaleY = crownHop ? 1.28 : 1.22;
          this.sound.jump(crownHop);
          if (crownHop) {
            this.score += calculateScoreGain(45, getFlowMultiplier(this.combo), this.fever);
            this.bumpCombo(1);
            this.showActionText('Crown Hop! +45');
            this.spawnShockwave(toWorldX(this.px), toWorldY(this.py) + 0.12, 0x86efac, 3.2, 0.38);
            this.spawnBurst(toWorldX(this.px), toWorldY(this.py), 10, [0xfde047, 0x86efac], 4.6);
          } else {
            this.spawnBurst(toWorldX(this.px), toWorldY(this.py), 6, [0x86efac, 0xd9f99d], 3.4);
          }
        } else if (this.jumpsUsed < maxJumps) {
          this.pvy = DOUBLE_JUMP_VELOCITY;
          this.jumpsUsed++;
          this.jumpBufferTimer = 0;
          this.scaleX = 0.82;
          this.scaleY = 1.22;
          this.sound.jump(true);
          const trail = getTrailDef(this.profile.equippedTrail);
          const cols = trail.colors.map((c) => new THREE.Color(c).getHex());
          this.spawnBurst(toWorldX(this.px), toWorldY(this.py) + 0.4, 9, cols, 4.5);
        }
      }

      const prevY = this.py;
      this.px += this.pvx * dt;

      if (this.activePowerUps.rocket > 0) {
        const cruiseY = BASE_BRANCH_Y - 120 + Math.sin(this.time * 7) * 18;
        this.py += (cruiseY - this.py) * Math.min(1, dt * 8);
        this.pvy = 0;
        this.grounded = false;
        this.slamming = false;
        if (Math.random() < 0.7) {
          this.spawnBurst(toWorldX(this.px) - 0.9, toWorldY(this.py) + 0.8, 2, [0xfb7185, 0xfde047], 3.2);
        }
      } else if (this.activePowerUps.glider > 0 && this.jumpHeld && !this.grounded && !this.slamming) {
        // Temporary Flight Boost: actively glide/soar upward gently when holding jump!
        const targetFlyVy = -140;
        this.pvy += (targetFlyVy - this.pvy) * Math.min(1, dt * 6.5);
        this.py = Math.max(120, this.py + this.pvy * dt);
      } else {
        this.pvy += GRAVITY * (this.slamming ? 1.55 : 1) * dt;
        this.py += this.pvy * dt;
      }

      // Branch landing collisions
      let landedBranch = false;
      for (let i = 0; i < this.world.branches.length; i++) {
        const b = this.world.branches[i];
        if (b.crumbled) continue;

        if (b.crumbleTimer > 0) {
          b.crumbleTimer -= dt;
          if (b.crumbleTimer <= 0) {
            b.crumbled = true;
            this.spawnBurst(toWorldX(b.x + b.width * 0.5), toWorldY(b.y), 16, [0x78563c, 0xd6b96d], 6.5);
            continue;
          }
        }

        if (!b.passed && this.px > b.x + b.width * 0.35) {
          b.passed = true;
          this.treesJumped++;
          this.score += calculateScoreGain(25, getFlowMultiplier(this.combo), this.fever);
          if (b.isFinish && (this.mode === 'race_ghost' || this.mode === 'race_live')) {
            this.handleFinishRace();
            return;
          }
        }

        if (
          this.pvy >= 0 &&
          this.px + 14 > b.x &&
          this.px - 14 < b.x + b.width &&
          prevY <= b.y + 20 &&
          this.py >= b.y
        ) {
          const wasAirborne = !this.grounded;
          this.py = b.y;
          this.pvy = 0;
          this.grounded = true;
          this.currentBranchEndX = b.x + b.width;
          landedBranch = true;
          if (wasAirborne) {
            this.onLanded(b.kind === 'crumble');
          }
          if (b.kind === 'crumble' && b.crumbleTimer === 0) {
            b.crumbleTimer = 0.55;
          }
        }

        // Thorns hazard
        if (
          b.hasThorns &&
          this.invulnTimer <= 0 &&
          this.activePowerUps.rocket <= 0 &&
          this.dashTimer <= 0 &&
          this.px + 10 > b.x + b.thornX + 4 &&
          this.px - 10 < b.x + b.thornX + b.thornWidth - 4 &&
          this.py > b.y - 18 &&
          this.py < b.y + 16
        ) {
          this.handleHazardHit(b.x + b.thornX + b.thornWidth * 0.5, b.y - 10);
        }
      }

      if (!landedBranch) this.grounded = false;

      // Vine grab
      if (!this.grounded && this.activePowerUps.rocket <= 0) {
        for (let i = 0; i < this.world.vines.length; i++) {
          const v = this.world.vines[i];
          if (v.used || v.grabbed) continue;
          const endX = v.anchorX + Math.sin(v.angle) * v.length;
          const endY = v.anchorY + Math.cos(v.angle) * v.length;
          const dx = this.px - endX;
          const dy = this.py - 28 - endY;
          if (dx * dx + dy * dy < 66 * 66) {
            v.grabbed = true;
            v.angVel = 2.6;
            this.activeVine = v;
            this.slamming = false;
            this.vinesSwung++;
            this.sound.vineGrab();
            this.bumpCombo(1, 'Vine!');
            break;
          }
        }
      }
    }

    // Bouncy mushrooms (extra juicy if Slamming onto them!)
    for (let i = 0; i < this.world.mushrooms.length; i++) {
      const m = this.world.mushrooms[i];
      if (m.bounceAnim > 0) m.bounceAnim = Math.max(0, m.bounceAnim - dt * 4);
      const dx = this.px - m.x;
      const dy = this.py - (m.y - 16);
      if (this.pvy >= -80 && Math.abs(dx) < m.radius + 14 && Math.abs(dy) < 30) {
        const superBounce = this.slamming ? 1.24 : 1.0;
        this.pvy = MUSHROOM_BOUNCE_VELOCITY * superBounce;
        this.grounded = false;
        this.jumpsUsed = 1;
        this.dashCooldown = 0;
        this.slamming = false;
        m.bounceAnim = 1;
        this.scaleX = 0.76;
        this.scaleY = 1.32;
        this.hitstopTimer = 0.035;
        this.trauma = Math.min(1, this.trauma + 0.32);
        this.sound.bounce();
        this.bumpCombo(superBounce > 1 ? 3 : 2, superBounce > 1 ? 'MEGA Boing!' : 'Boing!');
        this.spawnBurst(toWorldX(m.x), toWorldY(m.y) + 0.7, 14, [0xf43f5e, 0xfef08a], 6.4);
      }
    }

    // Bananas (with magnet OR Banana Call Pulse attraction!)
    const magnetRange = this.callPulseTimer > 0 ? 440 : this.activePowerUps.magnet > 0 || this.fever ? 280 : 0;
    for (let i = 0; i < this.world.bananas.length; i++) {
      const ba = this.world.bananas[i];
      if (ba.collected) continue;
      if (magnetRange > 0) {
        const dx = this.px - ba.x;
        const dy = this.py - 20 - ba.baseY;
        const dist = Math.hypot(dx, dy);
        if (dist < magnetRange && dist > 1) {
          const pullSpeed = this.callPulseTimer > 0 ? 980 : 760;
          ba.x += (dx / dist) * pullSpeed * dt;
          ba.baseY += (dy / dist) * pullSpeed * dt;
        }
      }
      const dx = this.px - ba.x;
      const dy = this.py - 22 - ba.baseY;
      if (dx * dx + dy * dy < 36 * 36) {
        ba.collected = true;
        const baseVal = ba.golden ? 5 : 1;
        const mult = (this.activePowerUps.doubleBanana > 0 ? 2 : 1) * (this.fever ? 2 : 1);
        this.bananas += baseVal * mult;
        this.score += calculateScoreGain(ba.golden ? 60 : 15, getFlowMultiplier(this.combo), this.fever);
        this.bumpCombo(ba.golden ? 2 : 1, ba.golden ? '+5 Gold!' : undefined);
        this.sound.banana(this.combo, ba.golden);
        this.spawnBurst(toWorldX(ba.x), toWorldY(ba.baseY), ba.golden ? 12 : 6, [0xfde047, 0xf59e0b], 4.2);
      }
    }

    // Power-ups
    for (let i = 0; i < this.world.powerUps.length; i++) {
      const pu = this.world.powerUps[i];
      if (pu.collected) continue;
      const dx = this.px - pu.x;
      const dy = this.py - 22 - pu.baseY;
      if (dx * dx + dy * dy < 42 * 42) {
        pu.collected = true;
        this.powerUpsCollected++;
        this.activatePowerUp(pu.type);
        this.spawnBurst(toWorldX(pu.x), toWorldY(pu.baseY), 16, [0xfffbeb, 0xfde047, 0x34d399], 6.4);
      }
    }

    // Toucans
    for (let i = 0; i < this.world.toucans.length; i++) {
      const t = this.world.toucans[i];
      if (t.koTimer > 0) {
        t.koTimer += dt;
        t.y += t.koVy * dt;
        t.koVy += 1200 * dt;
        t.x += 220 * dt;
        continue;
      }
      if (!t.triggered && t.x - this.px < 1200) {
        t.triggered = true;
        t.telegraphTimer = 0.72;
        this.sound.toucanWarn();
      }
      if (t.telegraphTimer > 0) {
        t.telegraphTimer -= dt;
        if (t.telegraphTimer <= 0) t.active = true;
      }
      if (t.active) {
        t.x += t.vx * dt;
        t.y = t.baseY + Math.sin(this.time * 5 + t.wingPhase) * 16;
      }
      if (!t.dodged && t.x < this.px - 60) {
        t.dodged = true;
        this.bumpCombo(1, 'Close!');
      }
      const dx = this.px - t.x;
      const dy = this.py - 24 - t.y;
      if (dx * dx + dy * dy < 36 * 36) {
        if (this.activePowerUps.rocket > 0 || this.dashTimer > 0 || this.slamming) {
          t.koTimer = 0.01;
          t.koVy = -420;
          this.hitstopTimer = 0.04;
          this.trauma = Math.min(1, this.trauma + 0.35);
          this.bumpCombo(2, 'Smash!');
          this.sound.bounce();
          this.spawnBurst(toWorldX(t.x), toWorldY(t.y), 16, [0xfde047, 0x0f172a, 0xfb923c], 6.8);
        } else if (this.invulnTimer <= 0) {
          t.koTimer = 0.01;
          t.koVy = -300;
          this.handleHazardHit(t.x, t.y);
        }
      }
    }

    // Distance & Personal Best celebration
    const nextDist = Math.max(this.distance, Math.floor((this.px - 120) / PIXELS_PER_METER));
    if (nextDist > this.distance) {
      this.score += (nextDist - this.distance) * getFlowMultiplier(this.combo);
      this.distance = nextDist;
    }
    if (!this.newBestPassed && this.profile.bestDistance > 25 && this.distance > this.profile.bestDistance) {
      this.newBestPassed = true;
      this.sound.newBest();
      this.spawnToast('New Personal Best!');
      this.spawnBurst(toWorldX(this.px), toWorldY(this.py) + 1.4, 24, [0xfde047, 0xf59e0b, 0x10b981], 7.4);
    }

    if (this.grounded) {
      this.runCycle += (this.pvx / 24) * dt;
    }

    // Subtle trail leaf particles
    if (Math.random() < (this.fever || this.dashTimer > 0 || this.activePowerUps.glider > 0 ? 0.55 : 0.14)) {
      const trail = getTrailDef(this.profile.equippedTrail);
      const col = new THREE.Color(trail.colors[Math.floor(Math.random() * trail.colors.length)]).getHex();
      this.spawnBurst(toWorldX(this.px) - 0.5, toWorldY(this.py) + 0.5, 1, [col], 2.2);
    }

    // Ghost recording
    if (this.elapsedSec - this.lastGhostRecord >= 0.25 && this.ghostSamples.length < 75) {
      this.lastGhostRecord = this.elapsedSec;
      this.ghostSamples.push({
        t: Math.round(this.elapsedSec * 10),
        x: Math.round(this.distance * 10),
        y: Math.round((BASE_BRANCH_Y - this.py) * 10),
      });
    }

    // Live multiplayer progress push (~10 Hz)
    if (this.mode === 'race_live' && this.callbacks.onLiveProgress && this.elapsedSec - this.lastLiveEmit >= 0.1) {
      this.lastLiveEmit = this.elapsedSec;
      this.callbacks.onLiveProgress(this.distance, this.py);
    }

    if (this.mode === 'race_live' && this.liveOpponentFinished && this.distance < this.raceTargetMeters) {
      this.endRun('lost');
      return;
    }

    // Fall rescue with Shield or Game Over
    if (this.py > 770) {
      if (this.activePowerUps.shield > 0) {
        this.activePowerUps.shield--;
        this.py = BASE_BRANCH_Y - 220;
        this.pvy = -680;
        this.invulnTimer = 1.6;
        this.trauma = 0.45;
        this.sound.shieldBreak();
        this.spawnToast('Shield Rescue!');
        this.spawnBurst(toWorldX(this.px), toWorldY(this.py), 18, [0x34d399, 0xa7f3d0], 6.5);
      } else {
        this.sound.fall();
        this.endRun(this.mode === 'race_ghost' || this.mode === 'race_live' ? 'lost' : 'fell');
        return;
      }
    }

    // Check enchanted Blossom Ring pass-throughs!
    for (let i = 0; i < this.blossomRings.length; i++) {
      const r = this.blossomRings[i];
      if (r.passed) continue;
      const dx = this.px - r.x;
      const dy = this.py - 22 - r.y;
      if (Math.abs(dx) < 34 && Math.abs(dy) < 52) {
        r.passed = true;
        this.ringsPassed++;
        this.consecutiveRings++;
        const reward = evaluateRingBonus(this.consecutiveRings, this.fever);
        this.score += calculateScoreGain(reward.basePoints, getFlowMultiplier(this.combo), this.fever);
        this.bananas += reward.bonusBananas;
        this.dashCooldown = 0; // Passing a ring instantly refills Dash for endless aerial flow!
        this.callCooldown = Math.max(0, this.callCooldown - 0.8);
        this.flow = Math.min(100, this.flow + reward.flowGain);
        this.bumpCombo(2);
        this.showActionText(reward.label);
        this.trauma = Math.min(1, this.trauma + 0.18);
        this.sound.banana(this.combo + 3, true);
        this.spawnShockwave(toWorldX(r.x), toWorldY(r.y), 0xfda4af, 5.2, 0.5);
        this.spawnBurst(toWorldX(r.x), toWorldY(r.y), 18, [0xfde047, 0xfda4af, 0x86efac], 6.4);
      }
    }

    this.updateParticles(dt);
    this.updateShockwaves(dt);
    this.syncWorldMeshes();
    this.syncMonkeyVisual(dt, false);
    this.syncAtmosphere(this.distance, this.fever, dt);
    this.emitHud(false);
  }

  private onLanded(isCrumble: boolean): void {
    if (this.slamming) {
      // Coconut Slam sends a lush radial shockwave & pops bonus bananas!
      this.score += calculateScoreGain(65, getFlowMultiplier(this.combo), this.fever);
      this.bananas += this.fever ? 2 : 1;
      this.bumpCombo(1);
      this.showActionText('Coconut Slam! +65');
      this.trauma = Math.min(1, this.trauma + 0.3);
      this.hitstopTimer = 0.03;
      this.sound.bounce();
      this.spawnShockwave(toWorldX(this.px), toWorldY(this.py) + 0.16, 0x52c97a, 5.2, 0.48);
      this.spawnBurst(toWorldX(this.px), toWorldY(this.py) + 0.2, 18, [0xfde047, 0x86efac, 0xfda4af], 6.2);
      // Knock nearby swooping toucans dizzy on Slam impact!
      for (let i = 0; i < this.world.toucans.length; i++) {
        const t = this.world.toucans[i];
        if (t.koTimer === 0 && Math.hypot(t.x - this.px, t.y - this.py) < 220) {
          t.koTimer = 0.01;
          t.koVy = -400;
          this.score += calculateScoreGain(50, getFlowMultiplier(this.combo), this.fever);
        }
      }
    } else {
      this.sound.land();
      this.spawnBurst(
        toWorldX(this.px),
        toWorldY(this.py),
        6,
        isCrumble ? [0xbba28b, 0xe8c97b] : [0x86efac, 0x8a5b3b],
        3.2
      );
    }

    this.scaleX = this.slamming ? 1.38 : 1.2;
    this.scaleY = this.slamming ? 0.65 : 0.8;
    this.slamming = false;
  }

  private showActionText(text: string): void {
    this.actionText = text;
    this.actionTextTimer = 1.25;
  }

  private spawnShockwave(x: number, y: number, colorHex: number, maxScale: number, duration: number): void {
    const sw = this.shockwaves[this.shockIdx];
    this.shockIdx = (this.shockIdx + 1) % this.shockwaves.length;
    sw.active = true;
    sw.life = duration;
    sw.maxLife = duration;
    sw.maxScale = maxScale;
    sw.mesh.position.set(x, y, 0);
    sw.mesh.scale.setScalar(0.3);
    sw.mesh.visible = true;
    const mat = sw.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.85;
  }

  private updateShockwaves(dt: number): void {
    for (let i = 0; i < this.shockwaves.length; i++) {
      const sw = this.shockwaves[i];
      if (!sw.active) continue;
      sw.life -= dt;
      if (sw.life <= 0) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const u = 1 - sw.life / sw.maxLife;
      const eased = 1 - (1 - u) * (1 - u);
      sw.mesh.scale.setScalar(0.4 + eased * sw.maxScale);
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.78;
    }
  }

  private activatePowerUp(type: PowerUpType): void {
    const level = this.profile.upgrades[type];
    const dur = getPowerUpDuration(type, level);
    if (type === 'shield') {
      this.activePowerUps.shield = Math.min(3, Math.max(this.activePowerUps.shield, dur));
      this.spawnToast('Bamboo Shield!');
    } else if (type === 'magnet') {
      this.activePowerUps.magnet = dur;
      this.spawnToast('Banana Magnet!');
    } else if (type === 'rocket') {
      this.activePowerUps.rocket = dur;
      this.spawnToast('Rocket Boost!');
    } else if (type === 'glider') {
      this.activePowerUps.glider = dur;
      this.spawnToast('Flight Wings! Hold Jump');
    } else {
      this.activePowerUps.doubleBanana = dur;
      this.spawnToast('2x Bananas!');
    }
    this.sound.powerUp();
    this.bumpCombo(1);
  }

  private handleHazardHit(hx: number, hy: number): void {
    if (this.activePowerUps.shield > 0) {
      this.activePowerUps.shield--;
      this.invulnTimer = 1.25;
      this.hitstopTimer = 0.045;
      this.trauma = 0.55;
      this.sound.shieldBreak();
      this.spawnToast('Shield Block!');
      this.spawnBurst(toWorldX(hx), toWorldY(hy), 16, [0x34d399, 0xd1fae5], 6.4);
      return;
    }
    this.combo = 0;
    this.flow = Math.max(0, this.flow - 35);
    this.invulnTimer = 1.1;
    this.pvy = -460;
    this.hitstopTimer = 0.055;
    this.trauma = 0.62;
    this.sound.shieldBreak();
    this.spawnToast('Ouch!');
    this.spawnBurst(toWorldX(this.px), toWorldY(this.py) + 0.8, 14, [0xfb7185, 0xfef08a], 6.0);
  }

  private bumpCombo(amount: number, label?: string): void {
    this.combo += amount;
    this.streakTimer = STREAK_MAX_SEC;
    const mult = getFlowMultiplier(this.combo);
    this.maxCombo = Math.max(this.maxCombo, mult);
    if (!this.fever) {
      this.flow = Math.min(100, this.flow + amount * 6.5);
      if (this.flow >= 100) {
        this.fever = true;
        this.feverTimer = 8;
        this.feverFlash = 1;
        this.sound.fever();
        this.spawnShockwave(toWorldX(this.px), toWorldY(this.py) + 0.8, 0xfde047, 7.2, 0.7);
        this.spawnToast('Golden Frenzy!');
      }
    }
    if (label) {
      this.spawnToast(label);
    }
  }

  private handleFinishRace(): void {
    this.sound.win();
    this.spawnBurst(toWorldX(this.px), toWorldY(this.py) + 1.4, 28, [0xfde047, 0x10b981, 0xf43f5e], 7.8);
    if (this.mode === 'race_live') {
      this.callbacks.onLiveFinish?.(this.elapsedSec);
    }
    const won =
      this.mode === 'race_live'
        ? !this.liveOpponentFinished
        : this.rivalGhost
          ? sampleGhostAtTime(this.rivalGhost, this.elapsedSec).x < this.raceTargetMeters
          : true;
    this.endRun(won ? 'won' : 'lost');
  }

  private endRun(outcome: RunStats['outcome']): void {
    const finalSamples = compactGhostSamples(this.ghostSamples, 72);
    const stats: RunStats = {
      mode: this.mode,
      outcome,
      score: Math.round(this.score),
      distance: Math.round(this.distance),
      bananas: Math.round(this.bananas),
      treesJumped: this.treesJumped,
      vinesSwung: this.vinesSwung,
      maxCombo: this.maxCombo,
      powerUpsCollected: this.powerUpsCollected,
      elapsedSec: Math.round(this.elapsedSec * 100) / 100,
      isNewBestScore: this.score > this.profile.bestScore,
      isNewBestDistance: this.distance > this.profile.bestDistance,
      rivalName: this.rivalName ?? undefined,
      rivalDistance:
        this.mode === 'race_live'
          ? Math.round(this.liveOpponentDistance)
          : this.rivalGhost
            ? Math.round(sampleGhostAtTime(this.rivalGhost, this.elapsedSec).x)
            : undefined,
      rivalTimeSec: this.liveOpponentFinishTime ?? undefined,
      ghostSamples: finalSamples,
      raceTargetMeters:
        this.mode === 'race_ghost' || this.mode === 'race_live' ? this.raceTargetMeters : undefined,
    };
    this.setPhase('gameover');
    this.callbacks.onRunComplete(stats);
  }

  private spawnToast(text: string): void {
    this.toastText = text;
    this.toastTimer = 1.6;
  }

  private spawnBurst(x: number, y: number, count: number, colors: number[], speed: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleIdx];
      this.particleIdx = (this.particleIdx + 1) % PARTICLE_POOL_SIZE;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.5) * 1.4;
      const spd = (0.35 + Math.random() * 0.75) * speed;
      p.active = true;
      p.mesh.visible = true;
      p.mesh.position.set(x, y, (Math.random() - 0.5) * 0.6);
      p.vx = Math.cos(theta) * spd;
      p.vy = Math.abs(Math.sin(theta)) * spd + 1.8;
      p.vz = Math.sin(phi) * spd * 0.65;
      p.maxLife = 0.35 + Math.random() * 0.35;
      p.life = p.maxLife;
      p.baseScale = 0.75 + Math.random() * 0.85;
      p.rotSpeed = (Math.random() - 0.5) * 10;
      const mat = p.mesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(colors[i % colors.length]);
      mat.emissive.setHex(colors[i % colors.length]);
      p.mesh.scale.setScalar(p.baseScale);
    }
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.rotSpeed * dt;
      p.mesh.rotation.y += p.rotSpeed * dt;
      const u = p.life / p.maxLife;
      p.mesh.scale.setScalar(p.baseScale * u);
    }
  }

  private syncWorldMeshes(): void {
    const minPx = this.px - 900;
    const maxPx = this.px + 2500;

    // Branches
    for (let i = 0; i < this.world.branches.length; i++) {
      const b = this.world.branches[i];
      const existing = this.branchMap.get(b.id);
      if (b.crumbled || b.x + b.width < minPx || b.x > maxPx) {
        if (existing) {
          this.worldGroup.remove(existing.group);
          this.branchMap.delete(b.id);
        }
        continue;
      }
      if (!existing) {
        const g = createBranchGroup(
          b.width * PX_TO_WORLD,
          b.kind === 'crumble',
          b.hasThorns,
          b.thornX * PX_TO_WORLD,
          b.thornWidth * PX_TO_WORLD,
          Boolean(b.isFinish),
          this.geo,
          this.textures,
          this.mats
        );
        const by = toWorldY(b.y);
        g.position.set(toWorldX(b.x), by, 0);
        this.worldGroup.add(g);
        this.branchMap.set(b.id, { group: g, baseY: by, isCrumble: b.kind === 'crumble' });
      } else if (existing.isCrumble && b.crumbleTimer > 0) {
        existing.group.position.y = existing.baseY + Math.sin(this.time * 48) * 0.08;
      }
    }

    // Personal Best flag planted on world path
    if (this.profile.bestDistance >= 25 && this.phase !== 'title') {
      if (!this.pbFlag || this.pbFlagDist !== this.profile.bestDistance) {
        if (this.pbFlag) this.worldGroup.remove(this.pbFlag);
        this.pbFlag = createFlagMesh(0xf59e0b);
        this.pbFlag.position.set(this.profile.bestDistance, 0, -0.95);
        this.worldGroup.add(this.pbFlag);
        this.pbFlagDist = this.profile.bestDistance;
      }
    }

    // Vines (anchored to thick canopy overhead boughs so never floating!)
    for (let i = 0; i < this.world.vines.length; i++) {
      const v = this.world.vines[i];
      const existing = this.vineMap.get(v.id);
      if (v.anchorX < minPx || v.anchorX > maxPx) {
        if (existing) {
          this.worldGroup.remove(existing.group);
          this.vineMap.delete(v.id);
        }
        continue;
      }
      let vv = existing;
      if (!vv) {
        const g = new THREE.Group();
        const lenW = v.length * PX_TO_WORLD;
        const rope = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.1, lenW, 6),
          this.mats.vineRope
        );
        rope.position.y = -lenW / 2;
        const knot = new THREE.Mesh(this.geo.leafCluster, this.mats.moss);
        knot.scale.setScalar(0.32);
        knot.position.y = -lenW;
        const anchorLeaf = new THREE.Mesh(this.geo.leafCluster, this.mats.vineAnchor);
        anchorLeaf.scale.set(1.6, 0.9, 1.3);
        anchorLeaf.position.y = 0.25;
        g.add(rope, knot, anchorLeaf);
        g.position.set(toWorldX(v.anchorX), toWorldY(v.anchorY), 0);
        this.worldGroup.add(g);
        vv = { group: g, rope };
        this.vineMap.set(v.id, vv);
      }
      vv.group.rotation.z = v.angle;
    }

    // Bananas
    for (let i = 0; i < this.world.bananas.length; i++) {
      const ba = this.world.bananas[i];
      const existing = this.bananaMap.get(ba.id);
      if (ba.collected || ba.x < minPx || ba.x > maxPx) {
        if (existing) {
          this.worldGroup.remove(existing);
          this.bananaMap.delete(ba.id);
        }
        continue;
      }
      let mesh = existing;
      if (!mesh) {
        mesh = new THREE.Mesh(this.geo.bananaTube, ba.golden ? this.mats.goldenBanana : this.mats.banana);
        mesh.scale.setScalar(ba.golden ? 1.55 : 1.18);
        this.worldGroup.add(mesh);
        this.bananaMap.set(ba.id, mesh);
      }
      mesh.position.set(
        toWorldX(ba.x),
        toWorldY(ba.baseY) + Math.sin(this.time * 4 + ba.phase) * 0.16,
        0
      );
      mesh.rotation.y = this.time * 2.4 + ba.phase;
      mesh.rotation.z = Math.sin(this.time * 2 + ba.phase) * 0.18;
    }

    // Bouncy Mushrooms
    for (let i = 0; i < this.world.mushrooms.length; i++) {
      const m = this.world.mushrooms[i];
      const existing = this.mushroomMap.get(m.id);
      if (m.x < minPx || m.x > maxPx) {
        if (existing) {
          this.worldGroup.remove(existing.group);
          this.mushroomMap.delete(m.id);
        }
        continue;
      }
      let mv = existing;
      if (!mv) {
        const g = new THREE.Group();
        const stem = new THREE.Mesh(this.geo.mushroomStem, this.mats.mushroomStem);
        stem.position.y = 0.28;
        const cap = new THREE.Mesh(this.geo.mushroomCap, this.mats.mushroomCap);
        cap.position.y = 0.62;
        cap.scale.set(1.45, 1.0, 1.45);
        cap.castShadow = !this.isSoftwareGl;
        g.add(stem, cap);
        g.position.set(toWorldX(m.x), toWorldY(m.y), 0);
        this.worldGroup.add(g);
        mv = { group: g, cap };
        this.mushroomMap.set(m.id, mv);
      }
      const squash = 1 + m.bounceAnim * 0.35;
      mv.group.scale.set(1 + m.bounceAnim * 0.22, squash, 1 + m.bounceAnim * 0.22);
    }

    // Power-up pickups
    for (let i = 0; i < this.world.powerUps.length; i++) {
      const pu = this.world.powerUps[i];
      const existing = this.powerUpMap.get(pu.id);
      if (pu.collected || pu.x < minPx || pu.x > maxPx) {
        if (existing) {
          this.worldGroup.remove(existing);
          this.powerUpMap.delete(pu.id);
        }
        continue;
      }
      let g = existing;
      if (!g) {
        g = createPowerUpGroup(pu.type, this.geo);
        this.worldGroup.add(g);
        this.powerUpMap.set(pu.id, g);
      }
      g.position.set(
        toWorldX(pu.x),
        toWorldY(pu.baseY) + Math.sin(this.time * 3.5 + pu.phase) * 0.22,
        0
      );
      g.rotation.y = this.time * 2.1 + pu.phase;
    }

    // Toucans
    for (let i = 0; i < this.world.toucans.length; i++) {
      const t = this.world.toucans[i];
      const existing = this.toucanMap.get(t.id);
      if (t.x < minPx || t.x > maxPx + 400 || t.koTimer > 2.2) {
        if (existing) {
          this.worldGroup.remove(existing.root);
          this.toucanMap.delete(t.id);
        }
        continue;
      }
      let tv = existing;
      if (!tv) {
        tv = createToucanGroup();
        this.worldGroup.add(tv.root);
        this.toucanMap.set(t.id, tv);
      }
      tv.root.position.set(toWorldX(t.x), toWorldY(t.y), 0);
      const flap = Math.sin(this.time * 18 + t.wingPhase) * 0.72;
      tv.wingL.rotation.x = flap;
      tv.wingR.rotation.x = -flap;
      tv.root.rotation.z = t.koTimer > 0 ? t.koTimer * 9 : 0;
    }

    // Spawn & animate enchanted Blossom Jump Rings above gaps!
    for (let i = 0; i < this.world.branches.length - 1; i++) {
      const b = this.world.branches[i];
      const next = this.world.branches[i + 1];
      if (!this.spawnedRingBranches.has(b.id) && (i === 0 || i % 2 === 1)) {
        this.spawnedRingBranches.add(b.id);
        const rx = i === 0 ? b.x + b.width - 260 : b.x + b.width + (next.x - (b.x + b.width)) * 0.5;
        const ry = i === 0 ? b.y - 120 : Math.min(b.y, next.y) - 108;
        this.blossomRings.push({
          id: this.nextRingId++,
          x: rx,
          y: ry,
          passed: false,
          phase: i * 1.1,
        });
      }
    }
    for (let i = 0; i < this.blossomRings.length; i++) {
      const r = this.blossomRings[i];
      const existing = this.ringMap.get(r.id);
      if (r.passed || r.x < minPx || r.x > maxPx) {
        if (existing) {
          this.worldGroup.remove(existing);
          this.ringMap.delete(r.id);
        }
        continue;
      }
      let g = existing;
      if (!g) {
        g = createFloralRingGroup();
        this.worldGroup.add(g);
        this.ringMap.set(r.id, g);
      }
      g.position.set(toWorldX(r.x), toWorldY(r.y) + Math.sin(this.time * 2.8 + r.phase) * 0.25, 0);
      g.rotation.x = this.time * 0.85 + r.phase;
    }
  }

  private syncMonkeyVisual(dt: number, isTitle: boolean): void {
    const wx = toWorldX(this.px);
    const wy = toWorldY(this.py);

    this.monkeyRig.root.position.set(wx, wy, 0);
    this.monkeyRig.root.scale.set(this.scaleX, this.scaleY, 1);

    // Invulnerability blink
    this.monkeyRig.root.visible =
      this.invulnTimer <= 0 || Math.floor(this.time * 18) % 2 === 0;

    // Power-up visuals
    this.monkeyRig.wingsGroup.visible = this.activePowerUps.glider > 0;
    if (this.activePowerUps.glider > 0) {
      const flap = this.jumpHeld ? Math.sin(this.time * 18) * 0.42 : Math.sin(this.time * 5) * 0.1;
      this.monkeyRig.wingsGroup.children[0].rotation.x = -0.14 + flap;
      this.monkeyRig.wingsGroup.children[1].rotation.x = 0.14 - flap;
    }
    this.monkeyRig.rocketGroup.visible = this.activePowerUps.rocket > 0;
    this.monkeyRig.shieldMesh.visible = this.activePowerUps.shield > 0;
    if (this.activePowerUps.shield > 0) {
      this.monkeyRig.shieldMesh.rotation.y += dt * 1.4;
      this.monkeyRig.shieldMesh.rotation.x += dt * 0.8;
    }
    this.monkeyRig.magnetRing.visible = this.activePowerUps.magnet > 0 || this.fever;
    if (this.monkeyRig.magnetRing.visible) {
      this.monkeyRig.magnetRing.rotation.z = this.time * 3.8;
      this.monkeyRig.magnetRing.scale.setScalar(1 + Math.sin(this.time * 8) * 0.08);
    }

    // Expressive rounded Monkey poses
    const body = this.monkeyRig.bodyPivot;
    if (isTitle) {
      body.rotation.set(0, 0.25 + Math.sin(this.time * 1.1) * 0.14, Math.sin(this.time * 2.4) * 0.05);
      this.monkeyRig.leftArm.rotation.z = 0.4 + Math.sin(this.time * 2.8) * 0.25;
      this.monkeyRig.rightArm.rotation.z = -0.35 - Math.sin(this.time * 2.8) * 0.25;
      this.monkeyRig.leftLeg.rotation.z = 0.12;
      this.monkeyRig.rightLeg.rotation.z = -0.12;
      this.monkeyRig.tail.rotation.z = Math.sin(this.time * 3.2) * 0.22;
    } else if (this.activeVine) {
      body.rotation.set(0, 0, -0.35);
      this.monkeyRig.leftArm.rotation.z = 2.6;
      this.monkeyRig.rightArm.rotation.z = 2.5;
      this.monkeyRig.leftLeg.rotation.z = -0.4;
      this.monkeyRig.rightLeg.rotation.z = -0.25;
    } else if (this.slamming) {
      body.rotation.set(0, 0, -0.65);
      this.monkeyRig.leftArm.rotation.z = -0.9;
      this.monkeyRig.rightArm.rotation.z = -0.9;
      this.monkeyRig.leftLeg.rotation.z = 1.05;
      this.monkeyRig.rightLeg.rotation.z = 1.05;
    } else if (this.callPulseTimer > 0.25) {
      body.rotation.set(0, 0, 0.18);
      this.monkeyRig.leftArm.rotation.z = 2.15;
      this.monkeyRig.rightArm.rotation.z = 2.15;
      this.monkeyRig.leftLeg.rotation.z = -0.25;
      this.monkeyRig.rightLeg.rotation.z = 0.25;
      this.monkeyRig.tail.rotation.z = 0.45;
    } else if (this.grounded) {
      const s = Math.sin(this.runCycle);
      body.rotation.set(0, 0, -0.16);
      this.monkeyRig.leftArm.rotation.z = s * 0.85;
      this.monkeyRig.rightArm.rotation.z = -s * 0.85;
      this.monkeyRig.leftLeg.rotation.z = -s * 0.88;
      this.monkeyRig.rightLeg.rotation.z = s * 0.88;
      this.monkeyRig.tail.rotation.z = Math.sin(this.runCycle * 1.4) * 0.28;
    } else {
      const tilt = Math.max(-0.55, Math.min(0.45, -this.pvy * 0.00055));
      body.rotation.set(0, 0, tilt);
      this.monkeyRig.leftArm.rotation.z = 1.1;
      this.monkeyRig.rightArm.rotation.z = 0.55;
      this.monkeyRig.leftLeg.rotation.z = -0.5;
      this.monkeyRig.rightLeg.rotation.z = 0.35;
      this.monkeyRig.tail.rotation.z = 0.35;
    }

    if (this.monkeyRig.scarf) {
      this.monkeyRig.scarf.rotation.z = Math.sin(this.time * 16) * 0.2;
    }

    // Grounded soft contact shadow directly onto nearest branch beneath monkey
    let shadowY = -999;
    for (let i = 0; i < this.world.branches.length; i++) {
      const b = this.world.branches[i];
      if (!b.crumbled && this.px >= b.x - 10 && this.px <= b.x + b.width + 10) {
        const by = toWorldY(b.y);
        if (by <= wy + 0.15 && by > shadowY) shadowY = by;
      }
    }
    if (shadowY > -500) {
      const h = Math.max(0, wy - shadowY);
      this.contactShadow.visible = true;
      this.contactShadow.position.set(wx, shadowY + 0.06, 0);
      const s = Math.max(0.42, 1.0 - h * 0.11);
      this.contactShadow.scale.set(s, s, 1);
      (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.16, 0.72 - h * 0.09);
    } else {
      this.contactShadow.visible = false;
    }

    // Sync Rival / Ghost 3D Monkey
    const showRival = this.rivalName && !isTitle;
    if (showRival) {
      let rx = this.px;
      let ry = this.py;
      if (this.mode === 'race_live') {
        rx = 120 + this.liveOpponentDistance * PIXELS_PER_METER;
        ry = this.liveOpponentY;
      } else if (this.rivalGhost && this.rivalGhost.length > 0) {
        const sample = sampleGhostAtTime(this.rivalGhost, this.elapsedSec);
        rx = 120 + sample.x * PIXELS_PER_METER;
        ry = BASE_BRANCH_Y - Math.max(0, sample.y);
      }
      this.rivalRig.root.visible = true;
      this.rivalRig.root.position.set(toWorldX(rx), toWorldY(ry), -0.95);
      this.rivalRig.bodyPivot.rotation.z = -0.18;
      this.rivalRig.leftArm.rotation.z = Math.sin(this.time * 12) * 0.8;
      this.rivalRig.rightArm.rotation.z = -Math.sin(this.time * 12) * 0.8;
    } else {
      this.rivalRig.root.visible = false;
    }
  }

  private syncAtmosphere(distMeters: number, fever: boolean, dt: number): void {
    const biome = getBiomeForDistance(distMeters, fever);
    const lerp = Math.min(1, dt * 1.4);

    this.tmpSkyTop.set(biome.skyTop);
    this.tmpSkyMid.set(biome.skyMid);
    this.tmpSkyBot.set(biome.skyBot);
    this.tmpSun.set(biome.sunColor);
    this.tmpFar.set(biome.farTree);
    this.tmpMid.set(biome.midTree);
    this.tmpLeaf.set(biome.canopyLeaf);
    this.tmpFog.set(biome.skyBot).lerp(this.tmpSkyMid, 0.35);

    (this.skyMat.uniforms.topColor.value as THREE.Color).lerp(this.tmpSkyTop, lerp);
    (this.skyMat.uniforms.midColor.value as THREE.Color).lerp(this.tmpSkyMid, lerp);
    (this.skyMat.uniforms.botColor.value as THREE.Color).lerp(this.tmpSkyBot, lerp);
    this.fog.color.lerp(this.tmpFog, lerp);
    (this.scene.background as THREE.Color).copy(this.fog.color);
    this.mats.farRidge.color.lerp(this.tmpFar, lerp);
    this.mats.midRidge.color.lerp(this.tmpMid, lerp);
    this.mats.bgTreeLeaf.color.lerp(this.tmpLeaf, lerp);
    (this.sunDisc.material as THREE.MeshBasicMaterial).color.lerp(this.tmpSun, lerp);

    // Keep sky dome, sun (cleanly placed in upper-RIGHT open sky!), ridges & trees centered around world X
    const wx = toWorldX(this.px);
    this.skyDome.position.set(wx, 0, 0);
    this.sunDisc.position.set(wx + 92, 23, -44);
    this.sunDisc.lookAt(this.camera.position);
    this.envGroup.children[0].position.x = wx; // valley floor

    // Wrap instanced background trees seamlessly downrange
    const dummy = this._tmpDummy;
    for (let i = 0; i < BG_TREE_COUNT; i++) {
      const s = this.bgTreeSeeds[i];
      const wrappedX = wx + ((((s.offsetX - wx * 0.42 + 60) % 120) + 120) % 120) - 60;
      dummy.position.set(wrappedX, s.y - 6, s.z);
      dummy.rotation.set(0, s.phase, 0);
      dummy.scale.set(s.scale * 0.42, 16, s.scale * 0.42);
      dummy.updateMatrix();
      this.bgTrunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(wrappedX, s.y + 3.2 + Math.sin(this.time * 0.8 + s.phase) * 0.14, s.z);
      dummy.scale.set(s.scale * 1.45, s.scale * 1.12, s.scale * 1.25);
      dummy.updateMatrix();
      this.bgTreeInst.setMatrixAt(i, dummy.matrix);
    }
    this.bgTrunkInst.instanceMatrix.needsUpdate = true;
    this.bgTreeInst.instanceMatrix.needsUpdate = true;

    // Scroll far ridges smoothly
    for (let i = 1; i <= 16; i++) {
      const ridge = this.envGroup.children[i];
      if (ridge) {
        const baseX = (i - 8.5) * 18;
        ridge.position.x = wx + ((((baseX - wx * 0.14 + 144) % 288) + 288) % 288) - 144;
      }
    }

    // Drift soft clouds
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      const baseX = (i - 8) * 14 - this.time * (0.45 + (i % 3) * 0.15);
      c.position.x = wx + ((((baseX - wx * 0.22 + 112) % 224) + 224) % 224) - 112;
    }

    // Float gentle sunlit pollen / firefly motes around the living canopy
    for (let i = 0; i < this.ambientMotes.length; i++) {
      const mote = this.ambientMotes[i];
      const mx = wx + ((((mote.ox - wx * 0.6 + 17) % 34) + 34) % 34) - 17;
      mote.mesh.position.set(
        mx + Math.sin(this.time * 0.9 + mote.phase) * 0.65,
        mote.oy + Math.cos(this.time * 1.15 + mote.phase) * 0.55,
        mote.oz
      );
    }
  }

  private _tmpDummy = new THREE.Object3D();

  private renderFrame(dt: number): void {
    const wx = toWorldX(this.px);
    const wy = toWorldY(this.py);
    const isTitle = this.phase === 'title';

    // Smooth side-3/4 chase camera (adapts pullback cleanly on portrait phones!)
    const aspect = this.width / Math.max(1, this.height);
    const portraitBoost = aspect < 1 ? (1 - aspect) * 9.5 : 0;

    if (isTitle) {
      // Frame the sunlit monkey cleanly in the open RIGHT area, leaving calm sky left for Title emblem!
      const sway = Math.sin(this.time * 0.3) * 0.6;
      this.tmpCamTarget.set(wx - 7.8 + sway, wy + 3.4, 12.6 + portraitBoost * 0.8);
      this.tmpLookTarget.set(wx - 1.9, wy + 1.4, 0);
    } else if (aspect < 1) {
      // Portrait phone framing: pull camera back and keep monkey clearly visible in center-left!
      this.tmpCamTarget.set(
        wx - 1.8,
        Math.max(0.2, Math.min(6.4, wy * 0.45 + 4.8)),
        15.8 + portraitBoost
      );
      this.tmpLookTarget.set(wx + 2.2, Math.max(-0.2, wy * 0.35 + 1.3), 0);
    } else {
      const speedExtra = Math.min(2.2, (this.pvx - 320) * 0.004);
      this.tmpCamTarget.set(
        wx - 6.8 - speedExtra * 0.7,
        Math.max(-1.2, Math.min(6.4, wy * 0.45 + 4.3)),
        15.2 + speedExtra
      );
      this.tmpLookTarget.set(wx + 5.8, Math.max(-0.5, wy * 0.35 + 1.25), 0);
    }

    const camLerp = Math.min(1, dt * (isTitle ? 3 : 6.5));
    this.camera.position.lerp(this.tmpCamTarget, camLerp);

    // Subtle camera shake
    const shakeMag = this.trauma * this.trauma * 0.65;
    if (shakeMag > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * shakeMag;
      this.camera.position.y += (Math.random() - 0.5) * shakeMag;
    }

    this.camera.lookAt(this.tmpLookTarget);

    // Smooth, steady Canopy Rush camera with gentle speed FOV surge (zero roll/banking!)
    const targetFov = isTitle
      ? 48
      : this.activePowerUps.rocket > 0 || this.fever
        ? 57
        : this.dashTimer > 0
          ? 54
          : 50;
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 5.5);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Track tight shadow frustum directly onto the monkey
    this.sunLight.position.set(wx + 12, wy + 22, 16);
    this.sunLight.target.position.set(wx + 3, wy, 0);

    this.renderer.render(this.scene, this.camera);
  }

  private emitHud(force: boolean): void {
    if (!force && this.time - this.lastHudEmit < 0.08) return;
    this.lastHudEmit = this.time;

    const oppDist = this.rivalName
      ? this.mode === 'race_live'
        ? this.liveOpponentDistance
        : this.rivalGhost
          ? sampleGhostAtTime(this.rivalGhost, this.elapsedSec).x
          : 0
      : 0;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      score: Math.round(this.score),
      distance: Math.round(this.distance),
      bananas: Math.round(this.bananas),
      combo: this.combo,
      multiplier: getFlowMultiplier(this.combo),
      flow: Math.round(this.flow),
      fever: this.fever,
      dashCharge: Math.max(0, Math.min(1, 1 - this.dashCooldown / DASH_COOLDOWN)),
      powerUps: { ...this.activePowerUps },
      bestDistance: this.profile.bestDistance,
      countdownNum: Math.max(0, Math.ceil(this.countdownTimer)),
      raceTargetMeters: this.raceTargetMeters,
      opponentName: this.rivalName,
      opponentDistance: Math.round(oppDist),
      opponentGapMeters: this.rivalName ? Math.round(this.distance - oppDist) : 0,
      elapsedSec: this.elapsedSec,
      biomeName: getBiomeForDistance(this.distance, this.fever).name,
      toastText: this.toastText,
      actionText: this.actionText,
      ringsPassed: this.ringsPassed,
      callCharge: Math.max(0, Math.min(1, 1 - this.callCooldown / CALL_COOLDOWN)),
      streakTimer: Math.max(0, Math.min(1, this.streakTimer / STREAK_MAX_SEC)),
      nextMilestone: getNextMilestoneLabel(
        this.distance,
        this.profile.bestDistance,
        this.flow,
        this.fever,
        this.mode === 'race_ghost' || this.mode === 'race_live',
        this.raceTargetMeters
      ),
      newBestPassed: this.newBestPassed,
    });
  }
}
