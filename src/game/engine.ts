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
import { drawGameFrame, FloatingText, Particle, RivalRenderState } from './renderer';
import { SoundEngine } from './audio';

const PARTICLE_POOL_SIZE = 140;
const FLOAT_POOL_SIZE = 24;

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

export class CanopyEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;
  public sound = new SoundEngine();

  private rafId: number | null = null;
  private lastTs = 0;
  private time = 0;
  private width = 1280;
  private height = 720;
  private worldScale = 1;
  private resizeObserver: ResizeObserver | null = null;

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

  // Player physics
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

  // Camera
  private cameraX = 0;
  private cameraY = 0;

  // Run scoring & state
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

  // Pre-allocated object pools (zero GC inside RAF)
  private particles: Particle[] = [];
  private particleIdx = 0;
  private floatingTexts: FloatingText[] = [];
  private floatIdx = 0;

  constructor(
    canvas: HTMLCanvasElement,
    profile: PlayerProfile,
    callbacks: EngineCallbacks
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;
    this.profile = profile;
    this.callbacks = callbacks;
    this.sound.setMuted(profile.muted);

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 4,
        color: '#86efac',
        shape: 'circle',
        rot: 0,
        vrot: 0,
      });
    }
    for (let i = 0; i < FLOAT_POOL_SIZE; i++) {
      this.floatingTexts.push({
        active: false,
        x: 0,
        y: 0,
        vy: -50,
        life: 0,
        maxLife: 0.8,
        text: '',
        color: '#fef08a',
      });
    }

    this.setupTitleScene();
    this.attachEvents();
    this.handleResize();
    this.startLoop();
  }

  public setProfile(profile: PlayerProfile): void {
    this.profile = profile;
    this.sound.setMuted(profile.muted);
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
    this.px = 210;
    this.py = BASE_BRANCH_Y;
    this.cameraX = 0;
    this.cameraY = 0;
    this.setPhase('title');
  }

  private resetWorld(seed: number, targetMeters: number | null): void {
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

    for (const p of this.particles) p.active = false;
    for (const ft of this.floatingTexts) ft.active = false;

    this.cameraX = this.px - 220;
    this.cameraY = 0;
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

  public triggerJumpDown(): void {
    this.sound.unlock();
    if (this.phase === 'title') {
      return;
    }
    if (this.phase !== 'playing') return;
    this.jumpHeld = true;
    this.jumpBufferTimer = JUMP_BUFFER_TIME;
  }

  public triggerJumpUp(): void {
    this.jumpHeld = false;
    if (this.phase === 'playing' && !this.activeVine && this.pvy < 0) {
      this.pvy = applyVariableJumpCut(this.pvy);
    }
  }

  public triggerDash(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (this.dashCooldown > 0 || this.activeVine) return;
    this.dashTimer = DASH_DURATION;
    this.dashCooldown = DASH_COOLDOWN;
    this.invulnTimer = Math.max(this.invulnTimer, DASH_DURATION + 0.12);
    this.pvy = Math.min(this.pvy, 40);
    this.scaleX = 1.28;
    this.scaleY = 0.78;
    this.trauma = Math.min(1, this.trauma + 0.25);
    this.sound.dash();
    const trail = getTrailDef(this.profile.equippedTrail);
    this.spawnBurst(this.px - 10, this.py - 20, 12, trail.colors, 'leaf', -220, 180);
  }

  private handleResize = (): void => {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : { width: window.innerWidth, height: window.innerHeight };
    this.width = Math.max(320, Math.round(rect.width));
    this.height = Math.max(240, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.worldScale = Math.max(0.66, Math.min(1.12, this.height / 720));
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

  private attachEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onBlur);
    this.resizeObserver = new ResizeObserver(this.handleResize);
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }
    window.addEventListener('resize', this.handleResize);
  }

  public destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onBlur);
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
  }

  private lastIdleDraw = 0;
  private modalOpen = false;

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (!open) this.lastIdleDraw = 0;
  }

  private startLoop(): void {
    this.lastTs = performance.now();
    const tick = (ts: number) => {
      const rawDt = (ts - this.lastTs) / 1000;
      this.lastTs = ts;
      const dt = clampDt(rawDt);

      if (!this.modalOpen) {
        this.update(dt);
        const isIdle = this.phase === 'title' || this.phase === 'paused' || this.phase === 'gameover';
        if (!isIdle || ts - this.lastIdleDraw >= 55) {
          this.lastIdleDraw = ts;
          this.render();
        }
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.time += dt;

    // Gentle idle living jungle on Title Screen (monkey framed in open center-right spot!)
    if (this.phase === 'title') {
      this.cameraX = Math.sin(this.time * 0.25) * 26;
      this.px = 590 + this.cameraX * 0.35;
      this.py = BASE_BRANCH_Y + Math.abs(Math.sin(this.time * 3.1)) * -8;
      this.runCycle = this.time * 2.6;
      for (const v of this.world.vines) {
        v.angle = Math.sin(this.time * 1.4 + v.id) * 0.14;
      }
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
      return;
    }

    // Decay trauma and flash even during hitstop
    this.trauma = Math.max(0, this.trauma - dt * 2.8);
    this.feverFlash = Math.max(0, this.feverFlash - dt * 1.9);
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastText = null;
    }

    // Hitstop freeze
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
      this.flow = Math.max(0, this.flow - dt * 2.5);
    }

    // Smooth squash & stretch recovery
    this.scaleX += (1 - this.scaleX) * Math.min(1, dt * 14);
    this.scaleY += (1 - this.scaleY) * Math.min(1, dt * 14);

    // World generation ahead
    const viewW = this.width / this.worldScale;
    this.worldGen.generateAhead(this.world, this.px + viewW + 1800);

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

    // Handle active vine swing
    if (this.activeVine) {
      const v = this.activeVine;
      v.angVel += -Math.sin(v.angle) * 26 * dt;
      v.angVel *= 0.996;
      v.angle += v.angVel * dt;
      // Gentle forward drive so swings always feel awesome
      if (v.angle < 0.75) {
        v.angle += dt * 1.15;
      }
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
        this.dashCooldown = 0; // vine release refills dash!
        this.scaleX = 0.82;
        this.scaleY = 1.24;
        this.sound.vineLaunch();
        if (perfect) {
          this.bumpCombo(2, 'Perfect Swing!', '#fde047');
        }
        this.spawnBurst(this.px, this.py - 20, 10, ['#86efac', '#fde047'], 'leaf', -120, 220);
      }
    } else {
      // Execute buffered jump
      const maxJumps = this.activePowerUps.glider > 0 ? 3 : 2;
      if (this.jumpBufferTimer > 0) {
        if (this.coyoteTimer > 0) {
          this.pvy = JUMP_VELOCITY;
          this.grounded = false;
          this.coyoteTimer = 0;
          this.jumpsUsed = 1;
          this.jumpBufferTimer = 0;
          this.scaleX = 0.84;
          this.scaleY = 1.2;
          this.sound.jump(false);
          this.spawnBurst(this.px, this.py, 5, ['#86efac', '#d9f99d'], 'leaf', -80, 110);
        } else if (this.jumpsUsed < maxJumps) {
          this.pvy = DOUBLE_JUMP_VELOCITY;
          this.jumpsUsed++;
          this.jumpBufferTimer = 0;
          this.scaleX = 0.82;
          this.scaleY = 1.22;
          this.sound.jump(true);
          const trail = getTrailDef(this.profile.equippedTrail);
          this.spawnBurst(this.px, this.py - 8, 8, trail.colors, 'leaf', -100, 160);
        }
      }

      const prevY = this.py;
      this.px += this.pvx * dt;

      if (this.activePowerUps.rocket > 0) {
        const cruiseY = BASE_BRANCH_Y - 110 + Math.sin(this.time * 7) * 18;
        this.py += (cruiseY - this.py) * Math.min(1, dt * 8);
        this.pvy = 0;
        this.grounded = false;
        this.spawnBurst(this.px - 26, this.py - 18, 1, ['#fb7185', '#fde047'], 'spark', -260, 80);
      } else {
        const gScale = this.activePowerUps.glider > 0 && this.pvy > 0 && this.jumpHeld ? 0.34 : 1;
        this.pvy += GRAVITY * gScale * dt;
        this.py += this.pvy * dt;
      }

      // Check branch landing collisions
      let landedBranch = false;
      for (let i = 0; i < this.world.branches.length; i++) {
        const b = this.world.branches[i];
        if (b.crumbled) continue;

        // Crumble tick
        if (b.crumbleTimer > 0) {
          b.crumbleTimer -= dt;
          if (b.crumbleTimer <= 0) {
            b.crumbled = true;
            this.spawnBurst(b.x + b.width * 0.5, b.y + 12, 16, ['#78563c', '#a8a29e'], 'circle', 0, 260);
            continue;
          }
        }

        // Branch passed counter
        if (!b.passed && this.px > b.x + b.width * 0.35) {
          b.passed = true;
          this.treesJumped++;
          this.score += calculateScoreGain(25, getFlowMultiplier(this.combo), this.fever);
          if (b.isFinish && (this.mode === 'race_ghost' || this.mode === 'race_live')) {
            this.handleFinishRace();
            return;
          }
        }

        // One-way top surface landing
        if (
          this.pvy >= 0 &&
          this.px + 14 > b.x &&
          this.px - 14 < b.x + b.width &&
          prevY <= b.y + 18 &&
          this.py >= b.y
        ) {
          const wasAirborne = !this.grounded;
          this.py = b.y;
          this.pvy = 0;
          this.grounded = true;
          landedBranch = true;
          if (wasAirborne) {
            this.scaleX = 1.2;
            this.scaleY = 0.8;
            this.sound.land();
            this.spawnBurst(this.px, this.py, 5, ['#86efac', '#6b4226'], 'circle', -40, 110);
          }
          if (b.kind === 'crumble' && b.crumbleTimer === 0) {
            b.crumbleTimer = 0.55;
          }
        }

        // Thorns hazard check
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

      if (!landedBranch) {
        this.grounded = false;
      }

      // Vine grab check
      if (!this.grounded && this.activePowerUps.rocket <= 0) {
        for (let i = 0; i < this.world.vines.length; i++) {
          const v = this.world.vines[i];
          if (v.used || v.grabbed) continue;
          const endX = v.anchorX + Math.sin(v.angle) * v.length;
          const endY = v.anchorY + Math.cos(v.angle) * v.length;
          const dx = this.px - endX;
          const dy = this.py - 28 - endY;
          if (dx * dx + dy * dy < 64 * 64) {
            v.grabbed = true;
            v.angVel = 2.6;
            this.activeVine = v;
            this.vinesSwung++;
            this.sound.vineGrab();
            this.bumpCombo(1, 'Vine!', '#86efac');
            break;
          }
        }
      }
    }

    // Check bouncy mushrooms
    for (let i = 0; i < this.world.mushrooms.length; i++) {
      const m = this.world.mushrooms[i];
      if (m.bounceAnim > 0) m.bounceAnim = Math.max(0, m.bounceAnim - dt * 4);
      const dx = this.px - m.x;
      const dy = this.py - (m.y - 16);
      if (this.pvy >= -80 && Math.abs(dx) < m.radius + 12 && Math.abs(dy) < 28) {
        this.pvy = MUSHROOM_BOUNCE_VELOCITY;
        this.grounded = false;
        this.jumpsUsed = 1;
        this.dashCooldown = 0;
        m.bounceAnim = 1;
        this.scaleX = 0.78;
        this.scaleY = 1.3;
        this.hitstopTimer = 0.035;
        this.trauma = Math.min(1, this.trauma + 0.3);
        this.sound.bounce();
        this.bumpCombo(2, 'Boing!', '#fb7185');
        this.spawnBurst(m.x, m.y - 16, 12, ['#f43f5e', '#fef08a'], 'circle', 0, 220);
      }
    }

    // Collect bananas (with magnet attraction!)
    const magnetRange = this.activePowerUps.magnet > 0 || this.fever ? 240 : 0;
    for (let i = 0; i < this.world.bananas.length; i++) {
      const ba = this.world.bananas[i];
      if (ba.collected) continue;
      if (magnetRange > 0) {
        const dx = this.px - ba.x;
        const dy = this.py - 20 - ba.baseY;
        const dist = Math.hypot(dx, dy);
        if (dist < magnetRange && dist > 1) {
          ba.x += (dx / dist) * 680 * dt;
          ba.baseY += (dy / dist) * 680 * dt;
        }
      }
      const dx = this.px - ba.x;
      const dy = this.py - 22 - ba.baseY;
      if (dx * dx + dy * dy < 34 * 34) {
        ba.collected = true;
        const baseVal = ba.golden ? 5 : 1;
        const mult = (this.activePowerUps.doubleBanana > 0 ? 2 : 1) * (this.fever ? 2 : 1);
        this.bananas += baseVal * mult;
        this.score += calculateScoreGain(ba.golden ? 60 : 15, getFlowMultiplier(this.combo), this.fever);
        this.bumpCombo(ba.golden ? 2 : 1, ba.golden ? '+5 Gold!' : undefined, '#fde047');
        this.sound.banana(this.combo, ba.golden);
        this.spawnBurst(ba.x, ba.baseY, ba.golden ? 10 : 5, ['#fde047', '#f59e0b'], 'spark', 0, 140);
      }
    }

    // Collect power-ups
    for (let i = 0; i < this.world.powerUps.length; i++) {
      const pu = this.world.powerUps[i];
      if (pu.collected) continue;
      const dx = this.px - pu.x;
      const dy = this.py - 22 - pu.baseY;
      if (dx * dx + dy * dy < 40 * 40) {
        pu.collected = true;
        this.powerUpsCollected++;
        this.activatePowerUp(pu.type);
        this.spawnBurst(pu.x, pu.baseY, 14, ['#fffbeb', '#fde047', '#34d399'], 'spark', 0, 220);
      }
    }

    // Update & collide toucans
    for (let i = 0; i < this.world.toucans.length; i++) {
      const t = this.world.toucans[i];
      if (t.koTimer > 0) {
        t.koTimer += dt;
        t.y += t.koVy * dt;
        t.koVy += 1200 * dt;
        t.x += 220 * dt;
        continue;
      }
      if (!t.triggered && t.x - this.px < viewW + 320) {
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
        this.bumpCombo(1, 'Close!', '#7dd3fc');
      }
      const dx = this.px - t.x;
      const dy = this.py - 24 - t.y;
      if (dx * dx + dy * dy < 34 * 34) {
        if (this.activePowerUps.rocket > 0 || this.dashTimer > 0) {
          t.koTimer = 0.01;
          t.koVy = -420;
          this.hitstopTimer = 0.04;
          this.trauma = Math.min(1, this.trauma + 0.35);
          this.bumpCombo(2, 'Smash!', '#fb7185');
          this.sound.bounce();
          this.spawnBurst(t.x, t.y, 16, ['#fde047', '#0f172a', '#fb923c'], 'leaf', 0, 260);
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
      this.spawnBurst(this.px, this.py - 40, 26, ['#fde047', '#f59e0b', '#10b981'], 'spark', 0, 280);
    }

    // Run cycle synced to speed
    if (this.grounded) {
      this.runCycle += (this.pvx / 26) * dt;
    }

    // Trail particles while running/jumping fast
    if (Math.random() < (this.fever || this.dashTimer > 0 ? 0.65 : 0.16)) {
      const trail = getTrailDef(this.profile.equippedTrail);
      const col = trail.colors[Math.floor(Math.random() * trail.colors.length)];
      this.spawnBurst(this.px - 10, this.py - 12, 1, [col], 'leaf', -60, 70);
    }

    // Record ghost sample every 0.25s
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

    // Check ghost/live opponent crossing finish line
    if (this.mode === 'race_live' && this.liveOpponentFinished && this.distance < this.raceTargetMeters) {
      this.endRun('lost');
      return;
    }

    // Fall rescue with Shield or Game Over
    if (this.py > 760) {
      if (this.activePowerUps.shield > 0) {
        this.activePowerUps.shield--;
        this.py = BASE_BRANCH_Y - 220;
        this.pvy = -680;
        this.invulnTimer = 1.6;
        this.trauma = 0.45;
        this.sound.shieldBreak();
        this.spawnToast('Shield Rescue!');
        this.spawnBurst(this.px, this.py, 18, ['#34d399', '#a7f3d0'], 'leaf', 0, 260);
      } else {
        this.sound.fall();
        this.endRun(this.mode === 'race_ghost' || this.mode === 'race_live' ? 'lost' : 'fell');
        return;
      }
    }

    // Camera follow with slight lookahead
    const targetCamX = this.px - viewW * 0.27;
    const targetCamY = Math.max(-130, Math.min(40, (this.py - BASE_BRANCH_Y) * 0.45));
    this.cameraX += (targetCamX - this.cameraX) * Math.min(1, dt * 10);
    this.cameraY += (targetCamY - this.cameraY) * Math.min(1, dt * 4.5);

    this.updateParticles(dt);
    this.emitHud(false);
  }

  private activatePowerUp(type: PowerUpType): void {
    const level = this.profile.upgrades[type];
    const dur = getPowerUpDuration(type, level);
    if (type === 'shield') {
      this.activePowerUps.shield = Math.min(3, Math.max(this.activePowerUps.shield, dur));
      this.spawnFloat(this.px, this.py - 56, 'Shield!', '#34d399');
    } else if (type === 'magnet') {
      this.activePowerUps.magnet = dur;
      this.spawnFloat(this.px, this.py - 56, 'Magnet!', '#fde047');
    } else if (type === 'rocket') {
      this.activePowerUps.rocket = dur;
      this.spawnFloat(this.px, this.py - 56, 'Rocket!', '#fb7185');
    } else if (type === 'glider') {
      this.activePowerUps.glider = dur;
      this.spawnFloat(this.px, this.py - 56, 'Glider!', '#86efac');
    } else {
      this.activePowerUps.doubleBanana = dur;
      this.spawnFloat(this.px, this.py - 56, '2x Bananas!', '#facc15');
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
      this.spawnFloat(hx, hy - 20, 'Blocked!', '#34d399');
      this.spawnBurst(hx, hy, 16, ['#34d399', '#d1fae5'], 'spark', 0, 240);
      return;
    }
    // Knockback & combo break (forgiving bounce instead of cheap instant death!)
    this.combo = 0;
    this.flow = Math.max(0, this.flow - 35);
    this.invulnTimer = 1.1;
    this.pvy = -460;
    this.hitstopTimer = 0.055;
    this.trauma = 0.65;
    this.sound.shieldBreak();
    this.spawnFloat(this.px, this.py - 50, 'Ouch!', '#fb7185');
    this.spawnBurst(this.px, this.py - 20, 14, ['#fb7185', '#fef08a'], 'circle', 0, 220);
  }

  private bumpCombo(amount: number, label?: string, color = '#fde047'): void {
    this.combo += amount;
    const mult = getFlowMultiplier(this.combo);
    this.maxCombo = Math.max(this.maxCombo, mult);
    if (!this.fever) {
      this.flow = Math.min(100, this.flow + amount * 6.5);
      if (this.flow >= 100) {
        this.fever = true;
        this.feverTimer = 8;
        this.feverFlash = 1;
        this.sound.fever();
        this.spawnToast('Golden Fever!');
      }
    }
    if (label) {
      this.spawnFloat(this.px, this.py - 56, label, color);
    }
  }

  private handleFinishRace(): void {
    this.sound.win();
    this.spawnBurst(this.px, this.py - 40, 32, ['#fde047', '#10b981', '#f43f5e'], 'spark', 0, 320);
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
    this.toastTimer = 2.0;
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    colors: string[],
    shape: Particle['shape'],
    baseVx: number,
    spread: number
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleIdx];
      this.particleIdx = (this.particleIdx + 1) % PARTICLE_POOL_SIZE;
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * spread;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = baseVx + Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 60;
      p.maxLife = 0.38 + Math.random() * 0.36;
      p.life = p.maxLife;
      p.size = 3 + Math.random() * 4.5;
      p.color = colors[i % colors.length];
      p.shape = shape;
      p.rot = Math.random() * Math.PI;
      p.vrot = (Math.random() - 0.5) * 9;
    }
  }

  private spawnFloat(x: number, y: number, text: string, color: string): void {
    const ft = this.floatingTexts[this.floatIdx];
    this.floatIdx = (this.floatIdx + 1) % FLOAT_POOL_SIZE;
    ft.active = true;
    ft.x = x;
    ft.y = y;
    ft.vy = -58;
    ft.maxLife = 0.85;
    ft.life = ft.maxLife;
    ft.text = text;
    ft.color = color;
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
      p.rot += p.vrot * dt;
    }
    for (let i = 0; i < this.floatingTexts.length; i++) {
      const ft = this.floatingTexts[i];
      if (!ft.active) continue;
      ft.life -= dt;
      if (ft.life <= 0) {
        ft.active = false;
        continue;
      }
      ft.y += ft.vy * dt;
    }
  }

  private getRivalRenderState(): RivalRenderState | null {
    if (!this.rivalName || this.phase === 'title') return null;
    if (this.mode === 'race_live') {
      return {
        name: this.rivalName,
        x: 120 + this.liveOpponentDistance * PIXELS_PER_METER,
        y: this.liveOpponentY,
        skin: this.rivalSkin,
        gapMeters: this.distance - this.liveOpponentDistance,
      };
    }
    if (this.rivalGhost && this.rivalGhost.length > 0) {
      const sample = sampleGhostAtTime(this.rivalGhost, this.elapsedSec);
      return {
        name: this.rivalName,
        x: 120 + sample.x * PIXELS_PER_METER,
        y: BASE_BRANCH_Y - Math.max(0, sample.y),
        skin: this.rivalSkin,
        gapMeters: this.distance - sample.x,
      };
    }
    return null;
  }

  private render(): void {
    const shakeMag = this.trauma * this.trauma * 16;
    const shakeX = (Math.random() - 0.5) * shakeMag;
    const shakeY = (Math.random() - 0.5) * shakeMag;
    const biome = getBiomeForDistance(this.distance, this.fever);

    drawGameFrame(this.ctx, {
      width: this.width,
      height: this.height,
      worldScale: this.worldScale,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      shakeX,
      shakeY,
      time: this.time,
      biome,
      branches: this.world.branches,
      vines: this.world.vines,
      bananas: this.world.bananas,
      mushrooms: this.world.mushrooms,
      powerUps: this.world.powerUps,
      toucans: this.world.toucans,
      monkey: {
        x: this.px,
        y: this.py,
        vx: this.pvx,
        vy: this.pvy,
        grounded: this.grounded,
        onVine: this.activeVine !== null,
        scaleX: this.scaleX,
        scaleY: this.scaleY,
        runCycle: this.runCycle,
        skin: this.profile.equippedSkin,
        trail: this.profile.equippedTrail,
        dashing: this.dashTimer > 0,
        fever: this.fever,
        invulnTimer: this.invulnTimer,
        powerUps: this.activePowerUps,
      },
      rival: this.getRivalRenderState(),
      bestDistanceMeters: this.profile.bestDistance,
      particles: this.particles,
      floatingTexts: this.floatingTexts,
      feverFlash: this.feverFlash,
      isTitle: this.phase === 'title',
    });
  }

  private emitHud(force: boolean): void {
    if (!force && this.time - this.lastHudEmit < 0.08) return;
    this.lastHudEmit = this.time;

    const rival = this.getRivalRenderState();
    const oppDist = rival ? (this.mode === 'race_live' ? this.liveOpponentDistance : this.distance - rival.gapMeters) : 0;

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
      opponentGapMeters: rival ? Math.round(rival.gapMeters) : 0,
      elapsedSec: this.elapsedSec,
      biomeName: getBiomeForDistance(this.distance, this.fever).name,
      toastText: this.toastText,
      newBestPassed: this.newBestPassed,
    });
  }
}
