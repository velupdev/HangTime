import {
  isSkinPixel,
  matchesRgb,
  rgbToHsv,
  type ColorTarget,
  type ColorTolerance,
} from "./color.ts";
import { blendMotion } from "./frameRate.ts";

export type BallHit = {
  /** Center, in pixels of the small processed frame. */
  x: number;
  y: number;
  radius: number;
  area: number;
  /** 0 is still, about 1 is a cell that just changed a lot. */
  motion: number;
};

export type HeadBox = { minX: number; minY: number; maxX: number; maxY: number };

/** Largest skin patch in the upper frame. The ball is held below this. */
export function findHeadBox(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): HeadBox | null {
  const cols = 12;
  const rows = 16;
  const counts = new Int32Array(cols * rows);
  const cellW = width / cols;
  const cellH = height / rows;
  const yLimit = height * 0.58;
  for (let y = 0; y < yLimit; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const hsv = rgbToHsv(data[o] ?? 0, data[o + 1] ?? 0, data[o + 2] ?? 0);
      if (!isSkinPixel(hsv)) continue;
      const gx = Math.min(cols - 1, Math.floor(x / cellW));
      const gy = Math.min(rows - 1, Math.floor(y / cellH));
      const cell = gy * cols + gx;
      counts[cell] = (counts[cell] ?? 0) + 1;
    }
  }
  const topCells = Math.floor(rows * 0.48) * cols;
  let best = 0;
  let bestI = -1;
  for (let i = 0; i < topCells; i++) {
    const count = counts[i] ?? 0;
    if (count > best) {
      best = count;
      bestI = i;
    }
  }
  const minCount = cellW * cellH * 0.22;
  if (bestI < 0 || best < minCount) return null;
  const seen = new Uint8Array(cols * rows);
  const stack = [bestI];
  seen[bestI] = 1;
  let minGX = cols;
  let maxGX = 0;
  let minGY = rows;
  let maxGY = 0;
  const thresh = minCount * 0.4;
  while (stack.length > 0) {
    const i = stack.pop() ?? 0;
    const gx = i % cols;
    const gy = Math.floor(i / cols);
    if (gx < minGX) minGX = gx;
    if (gx > maxGX) maxGX = gx;
    if (gy < minGY) minGY = gy;
    if (gy > maxGY) maxGY = gy;
    const neighbors = [i - 1, i + 1, i - cols, i + cols];
    for (const next of neighbors) {
      if (next < 0 || next >= cols * rows) continue;
      if (seen[next]) continue;
      if (gx === 0 && next === i - 1) continue;
      if (gx === cols - 1 && next === i + 1) continue;
      if (Math.floor(next / cols) > rows * 0.42) continue;
      if ((counts[next] ?? 0) < thresh) continue;
      seen[next] = 1;
      stack.push(next);
    }
  }
  return {
    minX: Math.max(0, minGX * cellW - cellW * 0.35),
    minY: Math.max(0, minGY * cellH - cellH * 0.25),
    maxX: Math.min(width - 1, (maxGX + 1) * cellW + cellW * 0.35),
    maxY: Math.min(height * 0.48, (maxGY + 1) * cellH + cellH * 0.25),
  };
}

export type TrackParams = {
  target: ColorTarget;
  tolerance: ColorTolerance;
  minArea: number;
  /** Reject a blob bigger than this fraction of the frame (an orange wall). */
  maxAreaRatio: number;
  /** Last ball center. When set, we stay with a blob near it. */
  prior: { x: number; y: number } | null;
  /** Search radius around `prior`. 0 searches the whole frame. */
  gatePx: number;
  /** When we already have a lock, ignore blobs much bigger or smaller than the ball. */
  areaHint?: number | null;
  /**
   * The lock is moving fast. Pixels inside the gate may match a dimmer,
   * less saturated ball. Hue is not widened.
   */
  blur?: boolean;
  /** Last real ball center. The gate includes this point and `prior`. */
  anchor?: { x: number; y: number } | null;
  /**
   * The ball was just moving fast. A still blob in the gate is a shoe, not a hold.
   * A hold is allowed only after the speed has fallen for a few frames.
   */
  requireMotion?: boolean;
  /** Fraction of `areaHint` kept. Defaults to the locked floor. */
  sizeFloor?: number;
  sizeCeil?: number;
  /**
   * Set only on the `?fps=` path. When it is omitted or 1, motion and the
   * head scan use the original per-frame step.
   */
  frameScale?: number;
};

/** Blobs smaller than this fraction of the learned ball are rejected, even while locked. */
export const SIZE_FLOOR = 0.4;
/**
 * A per-run calibration can see a much larger ball than the one that is
 * bouncing. The finder may keep a blob this small, and the size memory may
 * walk down toward it. Shoes are still blocked by the tighter 0.4 observe path.
 */
export const CALIBRATED_SIZE_FLOOR = 0.12;

/** Speed, in process pixels per frame, that still counts as a bounce. */
export const BOUNCE_SPEED = 2.8;

export class BallSizeMemory {
  area = 0;
  radius = 0;

  allows(area: number): boolean {
    if (this.area <= 0) return true;
    return area >= this.area * SIZE_FLOOR;
  }

  /** A smaller sighting may nudge the memory. It cannot replace it in one frame. */
  observe(area: number, radius: number, scale = 1) {
    if (!this.allows(area)) return;
    if (this.area <= 0) {
      this.area = area;
      this.radius = radius;
      return;
    }
    const alpha = area < this.area * 0.9 ? 0.05 : 0.15;
    if (scale === 1) {
      this.area = this.area * (1 - alpha) + area * alpha;
      this.radius = this.radius * (1 - alpha) + radius * alpha;
      return;
    }
    const used = 1 - Math.pow(1 - alpha, scale);
    this.area = this.area * (1 - used) + area * used;
    this.radius = this.radius * (1 - used) + radius * used;
  }

  /**
   * Pull a too-large calibration size toward the ball we are actually tracking.
   * Stops at `CALIBRATED_SIZE_FLOOR` so a speck cannot replace the ball.
   */
  follow(area: number, radius: number) {
    if (this.area <= 0) {
      this.area = area;
      this.radius = radius;
      return;
    }
    if (area < this.area * CALIBRATED_SIZE_FLOOR) return;
    const alpha = 0.15;
    this.area = this.area * (1 - alpha) + area * alpha;
    this.radius = this.radius * (1 - alpha) + radius * alpha;
  }

  reset() {
    this.area = 0;
    this.radius = 0;
  }
}

/** Stillness is allowed only after a fast ball has slowed down on its own. */
export function lockNeedsMotion(input: { recentSpeed: number; calmFrames: number }): boolean {
  return input.recentSpeed >= BOUNCE_SPEED && input.calmFrames < 4;
}

/**
 * Finds the roundest large blob of the target color.
 * The mask is valid until the next `find` call: 0 background, 1 other color,
 * 2 the blob we kept. A 2-pixel dilate bridges basketball seams.
 */
export class ColorTracker {
  private width = 0;
  private height = 0;
  private match = new Uint8Array(0);
  private dilated = new Uint8Array(0);
  private labels = new Int32Array(0);
  private parent = new Int32Array(0);
  private rank = new Int16Array(0);
  private area = new Int32Array(0);
  private sumX = new Float64Array(0);
  private sumY = new Float64Array(0);
  private minX = new Int32Array(0);
  private maxX = new Int32Array(0);
  private minY = new Int32Array(0);
  private maxY = new Int32Array(0);
  mask = new Uint8Array(0);
  private readonly motionCols = 16;
  private readonly motionRows = 12;
  private motion = new Float32Array(16 * 12);
  private prevLuma = new Uint8Array(16 * 12);
  private seenMotion = false;
  private cachedHead: HeadBox | null = null;
  private headAge = 4;
  headScans = 0;

  find(
    data: Uint8ClampedArray,
    width: number,
    height: number,
    params: TrackParams,
  ): BallHit | null {
    const n = width * height;
    this.ensure(width, height);
    const { match, dilated, labels } = this;

    const paced = params.frameScale != null && params.frameScale !== 1;
    this.updateMotion(data, width, height, paced ? params.frameScale! : 1);
    const blur = Boolean(params.blur && params.gatePx > 0 && (params.prior || params.anchor));
    const gate2 = params.gatePx * params.gatePx;
    const nearGate = (x: number, y: number) => {
      if (params.gatePx <= 0) return false;
      const closeTo = (point: { x: number; y: number } | null | undefined) => {
        if (!point) return false;
        const dx = x - point.x;
        const dy = y - point.y;
        return dx * dx + dy * dy <= gate2;
      };
      return closeTo(params.prior) || closeTo(params.anchor);
    };
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const o = i * 4;
        const relax = blur && nearGate(x, y);
        match[i] = matchesRgb(
          data[o] ?? 0,
          data[o + 1] ?? 0,
          data[o + 2] ?? 0,
          params.target,
          params.tolerance,
          relax,
        )
          ? 1
          : 0;
      }
    }

    dilated.fill(0);
    const radius = 2;
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        if (!match[row + x]) continue;
        const y0 = Math.max(0, y - radius);
        const y1 = Math.min(height - 1, y + radius);
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(width - 1, x + radius);
        for (let yy = y0; yy <= y1; yy++) {
          const drow = yy * width;
          for (let xx = x0; xx <= x1; xx++) dilated[drow + xx] = 1;
        }
      }
    }

    labels.fill(0);
    let nextLabel = 1;

    const findRoot = (id: number): number => {
      let root = id;
      while (this.parent[root] !== root) root = this.parent[root] ?? root;
      let cursor = id;
      while (cursor !== root) {
        const next = this.parent[cursor] ?? root;
        this.parent[cursor] = root;
        cursor = next;
      }
      return root;
    };

    const union = (a: number, b: number) => {
      const ra = findRoot(a);
      const rb = findRoot(b);
      if (ra === rb) return;
      const rankA = this.rank[ra] ?? 0;
      const rankB = this.rank[rb] ?? 0;
      if (rankA < rankB) this.parent[ra] = rb;
      else if (rankA > rankB) this.parent[rb] = ra;
      else {
        this.parent[rb] = ra;
        this.rank[ra] = rankA + 1;
      }
    };

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (!dilated[i]) continue;
        let primary = 0;
        const consider = (nx: number, ny: number) => {
          if (nx < 0 || ny < 0 || nx >= width) return;
          const lab = labels[ny * width + nx] ?? 0;
          if (!lab) return;
          if (!primary) primary = lab;
          else if (lab !== primary) union(primary, lab);
        };
        consider(x - 1, y);
        consider(x - 1, y - 1);
        consider(x, y - 1);
        consider(x + 1, y - 1);
        if (!primary) {
          this.parent[nextLabel] = nextLabel;
          this.rank[nextLabel] = 0;
          labels[i] = nextLabel;
          nextLabel += 1;
        } else {
          labels[i] = primary;
        }
      }
    }

    this.area.fill(0);
    for (let i = 0; i < n; i++) {
      const lab = labels[i] ?? 0;
      if (!lab) continue;
      const root = findRoot(lab);
      labels[i] = root;
      const x = i % width;
      const y = (i / width) | 0;
      const area = this.area[root] ?? 0;
      if (area === 0) {
        this.area[root] = 1;
        this.sumX[root] = x;
        this.sumY[root] = y;
        this.minX[root] = x;
        this.maxX[root] = x;
        this.minY[root] = y;
        this.maxY[root] = y;
      } else {
        this.area[root] = area + 1;
        this.sumX[root] = (this.sumX[root] ?? 0) + x;
        this.sumY[root] = (this.sumY[root] ?? 0) + y;
        if (x < (this.minX[root] ?? x)) this.minX[root] = x;
        if (x > (this.maxX[root] ?? x)) this.maxX[root] = x;
        if (y < (this.minY[root] ?? y)) this.minY[root] = y;
        if (y > (this.maxY[root] ?? y)) this.maxY[root] = y;
      }
    }

    const frameArea = width * height;
    this.headAge += params.frameScale != null && params.frameScale !== 1 ? params.frameScale : 1;
    if (this.headAge >= 4) {
      this.cachedHead = findHeadBox(data, width, height);
      this.headAge = 0;
      this.headScans += 1;
    }
    const head = this.cachedHead;
    let bestRoot = 0;
    let bestArea = 0;
    let best: BallHit | null = null;

    for (let root = 1; root < nextLabel; root++) {
      const area = this.area[root] ?? 0;
      if (area === 0) continue;
      if (area < params.minArea) continue;
      if (area > frameArea * params.maxAreaRatio) continue;
      const minX = this.minX[root] ?? 0;
      const maxX = this.maxX[root] ?? 0;
      const minY = this.minY[root] ?? 0;
      const maxY = this.maxY[root] ?? 0;
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      // A ball is round. A person, arm, or face is long.
      // Once locked, a hand or a vertical blur can squash that outline.
      const locked = Boolean(params.gatePx > 0 && (params.prior || params.anchor));
      if (bw > width * (locked ? 0.55 : 0.42) || bh > height * (locked ? 0.7 : 0.55)) continue;
      const aspect = bw / bh;
      if (locked) {
        if (aspect < 0.38 || aspect > 2.6) continue;
      } else if (aspect < 0.62 || aspect > 1.6) continue;
      const fill = area / (bw * bh);
      if (fill < (locked ? 0.3 : 0.46)) continue;
      if (params.areaHint && params.areaHint > 0) {
        const floor = params.sizeFloor ?? SIZE_FLOOR;
        const ceil = params.sizeCeil ?? 2.4;
        if (area > params.areaHint * ceil || area < params.areaHint * floor) continue;
      }
      const cx = (this.sumX[root] ?? 0) / area;
      const cy = (this.sumY[root] ?? 0) / area;
      if (head && cx >= head.minX && cx <= head.maxX && cy >= head.minY && cy <= head.maxY) {
        continue;
      }
      if (locked && !nearGate(cx, cy)) continue;
      // Prefer round blobs near the last ball, not the biggest warm patch.
      const roundness = fill * (1 - Math.min(1, Math.abs(aspect - 1)));
      let score = roundness * Math.sqrt(area);
      const motion = this.motionAt(cx, cy, width, height);
      if (params.requireMotion && motion < 0.03) continue;
      if (params.prior && params.gatePx > 0) {
        const dist = Math.hypot(cx - params.prior.x, cy - params.prior.y);
        score /= 1 + dist / Math.max(8, params.gatePx);
        // A held ball may sit still inside the gate. Do not demand motion.
      } else {
        // No lock yet: a moving blob beats a stationary shoe or cone.
        score *= 0.12 + 0.88 * Math.min(1, motion / 0.06);
      }
      if (head && cy < head.maxY) score *= 0.2;
      if (score > bestArea) {
        bestArea = score;
        bestRoot = root;
        best = { x: cx, y: cy, radius: (bw + bh) / 4, area, motion };
      }
    }

    const mask = this.mask;
    if (bestRoot === 0) {
      for (let i = 0; i < n; i++) mask[i] = dilated[i] ? 1 : 0;
    } else {
      for (let i = 0; i < n; i++) {
        if (labels[i] === bestRoot) mask[i] = 2;
        else if (dilated[i]) mask[i] = 1;
        else mask[i] = 0;
      }
    }

    return best;
  }

  /** 0 is still, about 1 is a cell that just changed a lot. */
  private motionAt(x: number, y: number, width: number, height: number): number {
    const cols = this.motionCols;
    const rows = this.motionRows;
    const gx = Math.min(cols - 1, Math.max(0, Math.floor((x / width) * cols)));
    const gy = Math.min(rows - 1, Math.max(0, Math.floor((y / height) * rows)));
    return this.motion[gy * cols + gx] ?? 0;
  }

  private updateMotion(data: Uint8ClampedArray, width: number, height: number, scale = 1) {
    const cols = this.motionCols;
    const rows = this.motionRows;
    const n = cols * rows;
    const sum = new Float64Array(n);
    const count = new Uint32Array(n);
    const cellW = width / cols;
    const cellH = height / rows;
    for (let y = 0; y < height; y++) {
      const gy = Math.min(rows - 1, Math.floor(y / cellH));
      for (let x = 0; x < width; x++) {
        const gx = Math.min(cols - 1, Math.floor(x / cellW));
        const i = gy * cols + gx;
        const o = (y * width + x) * 4;
        const luma =
          0.299 * (data[o] ?? 0) + 0.587 * (data[o + 1] ?? 0) + 0.114 * (data[o + 2] ?? 0);
        sum[i] = (sum[i] ?? 0) + luma;
        count[i] = (count[i] ?? 0) + 1;
      }
    }
    for (let i = 0; i < n; i++) {
      const luma = (sum[i] ?? 0) / Math.max(1, count[i] ?? 1);
      const prev = this.prevLuma[i] ?? 0;
      const delta = this.seenMotion ? Math.abs(luma - prev) / 255 : 0;
      const previous = this.motion[i] ?? 0;
      this.motion[i] = scale === 1 ? previous * 0.45 + delta : blendMotion(previous, delta, scale);
      this.prevLuma[i] = luma;
    }
    this.seenMotion = true;
  }

  private ensure(width: number, height: number) {
    const n = width * height;
    if (this.match.length === n && this.width === width && this.height === height) return;
    this.width = width;
    this.height = height;
    this.match = new Uint8Array(n);
    this.dilated = new Uint8Array(n);
    this.labels = new Int32Array(n);
    this.parent = new Int32Array(n + 1);
    this.rank = new Int16Array(n + 1);
    this.area = new Int32Array(n + 1);
    this.sumX = new Float64Array(n + 1);
    this.sumY = new Float64Array(n + 1);
    this.minX = new Int32Array(n + 1);
    this.maxX = new Int32Array(n + 1);
    this.minY = new Int32Array(n + 1);
    this.maxY = new Int32Array(n + 1);
    this.mask = new Uint8Array(n);
  }
}
