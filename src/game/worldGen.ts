import { Banana, Branch, Mushroom, PowerUpPickup, PowerUpType, Toucan, Vine } from './types';
import { mulberry32 } from './daily';

export const PIXELS_PER_METER = 24;
export const BASE_BRANCH_Y = 470;
export const MIN_BRANCH_Y = 230;
export const MAX_BRANCH_Y = 535;

export interface WorldEntities {
  branches: Branch[];
  vines: Vine[];
  bananas: Banana[];
  mushrooms: Mushroom[];
  powerUps: PowerUpPickup[];
  toucans: Toucan[];
}

export class WorldGenerator {
  private rng: () => number;
  private nextBranchId = 1;
  private nextItemId = 1;
  private lastBranch: Branch | null = null;
  private targetFinishMeters: number | null;
  private finishSpawned = false;

  constructor(seed: number, targetFinishMeters: number | null = null) {
    this.rng = mulberry32(seed);
    this.targetFinishMeters = targetFinishMeters;
  }

  public getLastX(): number {
    return this.lastBranch ? this.lastBranch.x + this.lastBranch.width : 0;
  }

  public seedInitial(world: WorldEntities): void {
    // Safe wide starting runway so player survives the opening seconds with zero input
    const startBranch: Branch = {
      id: this.nextBranchId++,
      x: -160,
      y: BASE_BRANCH_Y,
      width: 1220,
      thickness: 34,
      trunkX: 160,
      trunkWidth: 96,
      kind: 'solid',
      crumbleTimer: 0,
      crumbled: false,
      hasThorns: false,
      thornX: 0,
      thornWidth: 0,
      foliageSeed: Math.floor(this.rng() * 10000),
      passed: true,
    };
    world.branches.push(startBranch);
    this.lastBranch = startBranch;

    // Gentle welcoming banana arc on starting runway
    for (let i = 0; i < 6; i++) {
      const bx = 380 + i * 56;
      const by = BASE_BRANCH_Y - 46 - (i === 2 || i === 3 ? 28 : 10);
      world.bananas.push({
        id: this.nextItemId++,
        x: bx,
        y: by,
        baseY: by,
        collected: false,
        golden: i === 5,
        phase: i * 0.6,
      });
    }

    this.generateAhead(world, 3400);
  }

  public generateAhead(world: WorldEntities, horizonX: number): void {
    while (this.lastBranch && this.lastBranch.x + this.lastBranch.width < horizonX) {
      if (this.finishSpawned) {
        // Keep adding safe victory branches after the finish line
        const prev = this.lastBranch;
        const b: Branch = {
          id: this.nextBranchId++,
          x: prev.x + prev.width + 110,
          y: BASE_BRANCH_Y,
          width: 480,
          thickness: 34,
          trunkX: prev.x + prev.width + 320,
          trunkWidth: 90,
          kind: 'solid',
          crumbleTimer: 0,
          crumbled: false,
          hasThorns: false,
          thornX: 0,
          thornWidth: 0,
          foliageSeed: Math.floor(this.rng() * 10000),
          passed: false,
        };
        world.branches.push(b);
        this.lastBranch = b;
        continue;
      }

      const prev = this.lastBranch;
      const distMeters = Math.max(0, (prev.x + prev.width) / PIXELS_PER_METER);

      // Multi-knob difficulty ramp (0..1 over ~1400m)
      const diff = Math.min(1, distMeters / 1400);

      // Check finish line spawn for race modes
      if (this.targetFinishMeters && distMeters + 16 >= this.targetFinishMeters) {
        const finishX = Math.max(prev.x + prev.width + 120, this.targetFinishMeters * PIXELS_PER_METER);
        const finishBranch: Branch = {
          id: this.nextBranchId++,
          x: finishX,
          y: BASE_BRANCH_Y - 10,
          width: 660,
          thickness: 38,
          trunkX: finishX + 260,
          trunkWidth: 112,
          kind: 'solid',
          crumbleTimer: 0,
          crumbled: false,
          hasThorns: false,
          thornX: 0,
          thornWidth: 0,
          foliageSeed: Math.floor(this.rng() * 10000),
          passed: false,
          isFinish: true,
        };
        world.branches.push(finishBranch);
        this.lastBranch = finishBranch;
        this.finishSpawned = true;
        continue;
      }

      // Compute jumpable gap
      const minGap = 95 + diff * 42;
      const maxGap = 170 + diff * 115;
      const spawnVine = distMeters > 35 && this.rng() < 0.24 + diff * 0.14;
      const gap = spawnVine
        ? 235 + this.rng() * (95 + diff * 75)
        : minGap + this.rng() * (maxGap - minGap);

      // Elevation delta (always reachable with double jump)
      const deltaRange = 65 + diff * 75;
      let nextY = prev.y + (this.rng() * 2 - 1) * deltaRange;
      nextY = Math.max(MIN_BRANCH_Y, Math.min(MAX_BRANCH_Y, nextY));

      // Keep width comfortable early, tighter later
      const width = Math.max(170, 390 - diff * 135 + (this.rng() * 160 - 40));
      const x = prev.x + prev.width + gap;

      // Branch kind
      let kind: Branch['kind'] = 'solid';
      if (distMeters > 110 && this.rng() < 0.14 + diff * 0.16 && !spawnVine) {
        kind = 'crumble';
      } else if (nextY < prev.y - 35) {
        kind = 'high';
      }

      // Thorns hazard on wider solid branches past 80m
      const hasThorns =
        kind === 'solid' && width > 280 && distMeters > 80 && this.rng() < 0.2 + diff * 0.28;
      const thornWidth = 44 + (this.rng() > 0.65 ? 16 : 0);
      const thornX = width * (0.36 + this.rng() * 0.28);

      const branch: Branch = {
        id: this.nextBranchId++,
        x,
        y: nextY,
        width,
        thickness: kind === 'crumble' ? 24 : 32,
        trunkX: x + width * (0.38 + this.rng() * 0.24),
        trunkWidth: 68 + this.rng() * 34,
        kind,
        crumbleTimer: 0,
        crumbled: false,
        hasThorns,
        thornX,
        thornWidth,
        foliageSeed: Math.floor(this.rng() * 10000),
        passed: false,
      };
      world.branches.push(branch);

      // Vine in wide gap
      if (spawnVine) {
        const anchorX = prev.x + prev.width + gap * 0.5;
        const anchorY = Math.min(prev.y, nextY) - 210;
        const length = Math.max(115, Math.min(185, (Math.min(prev.y, nextY) - anchorY) * 0.78));
        world.vines.push({
          id: this.nextItemId++,
          anchorX,
          anchorY,
          length,
          angle: 0.22,
          angVel: 0,
          grabbed: false,
          used: false,
        });
      }

      // Bouncy mushroom on occasional branches
      if (!hasThorns && kind !== 'crumble' && width > 220 && this.rng() < 0.22) {
        world.mushrooms.push({
          id: this.nextItemId++,
          x: x + width * 0.72,
          y: nextY,
          radius: 26,
          bounceAnim: 0,
        });
      }

      // Banana arcs across gaps or along branches
      const arcRoll = this.rng();
      if (arcRoll < 0.78) {
        const count = spawnVine ? 5 : 4;
        const arcPeak = Math.min(prev.y, nextY) - (spawnVine ? 92 : 108);
        for (let i = 0; i < count; i++) {
          const t = (i + 0.5) / count;
          const bx = prev.x + prev.width + gap * t;
          const linearY = prev.y + (nextY - prev.y) * t;
          const parabola = 4 * t * (1 - t);
          const by = linearY + (arcPeak - linearY) * parabola;
          world.bananas.push({
            id: this.nextItemId++,
            x: bx,
            y: by,
            baseY: by,
            collected: false,
            golden: i === Math.floor(count / 2) && this.rng() < 0.35,
            phase: this.rng() * Math.PI * 2,
          });
        }
      } else {
        // Straight sprint line on the branch
        const count = Math.min(5, Math.floor((width - 80) / 52));
        for (let i = 0; i < count; i++) {
          const bx = x + 46 + i * 50;
          const nearThorn = hasThorns && bx > x + thornX - 24 && bx < x + thornX + thornWidth + 24;
          const by = nearThorn ? nextY - 96 : nextY - 40;
          world.bananas.push({
            id: this.nextItemId++,
            x: bx,
            y: by,
            baseY: by,
            collected: false,
            golden: false,
            phase: i * 0.5,
          });
        }
      }

      // Power-up pickups
      if (distMeters > 45 && this.rng() < 0.14) {
        const pool: PowerUpType[] = ['magnet', 'shield', 'rocket', 'glider', 'doubleBanana'];
        const chosen = pool[Math.floor(this.rng() * pool.length)];
        const px = x + width * (0.28 + this.rng() * 0.4);
        const py = nextY - 92;
        world.powerUps.push({
          id: this.nextItemId++,
          x: px,
          y: py,
          baseY: py,
          type: chosen,
          collected: false,
          phase: this.rng() * Math.PI * 2,
        });
      }

      // Swooping toucan hazard past 100m
      if (distMeters > 100 && this.rng() < 0.13 + diff * 0.2) {
        const ty = nextY - (78 + this.rng() * 72);
        world.toucans.push({
          id: this.nextItemId++,
          x: x + width + 220,
          y: ty,
          baseY: ty,
          vx: -(240 + diff * 140),
          active: false,
          telegraphTimer: 0,
          triggered: false,
          wingPhase: this.rng() * Math.PI * 2,
          dodged: false,
          koTimer: 0,
          koVy: 0,
        });
      }

      this.lastBranch = branch;
    }
  }
}
