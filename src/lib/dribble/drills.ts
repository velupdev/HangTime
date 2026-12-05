/**
 * Target drills. The phone is the front camera, so the picture is a mirror:
 * the player's right hand is on the right side of the screen. A rear camera
 * (Flip) is not a mirror, so that same hand appears on the left. Swap sides
 * flips either view.
 */

export type DrillId =
  | "right-pound"
  | "left-pound"
  | "crossover"
  | "pound-crossover"
  | "air-stall";
export type PoundCount = 1 | 2 | 3;
export type HeightTier = "low" | "mid" | "high";
export type DrillTuning = { pounds?: PoundCount; holdMs?: number };
export type PlayerSide = "left" | "right" | "center";
export type TargetHeight = "floor" | "hip";
export type TargetStep = { side: PlayerSide; height: TargetHeight };

export type NormRect = { x: number; y: number; w: number; h: number };

export type ZoneLayout = { floorY: number; hipY: number; scale?: number };

/** Phone at about waist height: hips around the middle, the ball lower, above the buttons. */
export const DEFAULT_ZONES: ZoneLayout = { floorY: 0.66, hipY: 0.42, scale: 1 };

/**
 * Canvas Y grows downward. `low` is the bottom of the slider (larger Y, lower
 * on screen). `high` is the top of the slider (smaller Y, higher on screen).
 */
/**
 * Slider low puts the floor box on the bottom edge of the visible picture.
 * Slider high lifts it toward the waist.
 */
export const FLOOR_CANVAS = { low: 0.92, high: 0.5 };
/** Hip low is about knee height. It can still sit just above a raised floor box. */
export const HIP_CANVAS = { low: 0.78, high: 0.28 };
export const HIP_CLEARANCE = 0.06;
export const BOX_SCALE = { small: 0.72, large: 1.35 };
export const DEFAULT_HOLD_MS = 600;
export const HOLD_TIERS = [
  { id: 300, label: "Quick" },
  { id: 600, label: "Medium" },
  { id: 1000, label: "Long" },
] as const;

/** Slider 0 sits at the low end of the screen. Slider 1 sits at the high end. */
export function canvasYFromHeight(height: number, range: { low: number; high: number }): number {
  const t = clamp(height, 0, 1);
  return range.low + t * (range.high - range.low);
}

export function heightFromCanvasY(canvasY: number, range: { low: number; high: number }): number {
  const span = range.high - range.low;
  if (span === 0) return 0;
  return clamp((canvasY - range.low) / span, 0, 1);
}

export function scaleFromSize(size: number): number {
  const t = clamp(size, 0, 1);
  return BOX_SCALE.small + t * (BOX_SCALE.large - BOX_SCALE.small);
}

export function sizeFromScale(scale: number): number {
  const span = BOX_SCALE.large - BOX_SCALE.small;
  if (span === 0) return 0;
  return clamp((scale - BOX_SCALE.small) / span, 0, 1);
}

/** Slider range for the hip box, kept a little above the current floor box. */
export function hipSliderRange(floorY: number): { low: number; high: number } {
  const high = HIP_CANVAS.high;
  const low = Math.min(HIP_CANVAS.low, Math.max(high + 0.08, floorY - HIP_CLEARANCE));
  return { low, high };
}

export function clampHipToFloor(floorY: number, hipY: number): number {
  const range = hipSliderRange(floorY);
  return Math.min(range.low, Math.max(range.high, hipY));
}

/** Low when the hip box is close to the floor, high when there is a tall gap. */
export function heightTier(floorY: number, hipY: number): HeightTier {
  const gap = floorY - hipY;
  if (gap < 0.14) return "low";
  if (gap < 0.24) return "mid";
  return "high";
}

export function heightTierLabel(tier: HeightTier): string {
  if (tier === "low") return "Low";
  if (tier === "mid") return "Mid";
  return "High";
}

/** 1 pound is two hip touches, 2 pounds is three, 3 pounds is four. */
export function poundHipHits(pounds: PoundCount): number {
  return pounds + 1;
}

/** Air stall stays in the code. Turn this on when its tracking is ready to show. */
export const AIR_STALL_ENABLED = false;

const DRILL_ORDER: DrillId[] = [
  "right-pound",
  "left-pound",
  "crossover",
  "pound-crossover",
  "air-stall",
];

/** Drills a player can start. Hidden drills stay out of every picker and list. */
export function listedDrills(): DrillId[] {
  return DRILL_ORDER.filter((id) => id !== "air-stall" || AIR_STALL_ENABLED);
}

export const DRILL_INFO: Record<DrillId, { name: string; blurb: string }> = {
  "right-pound": {
    name: "Right-hand pound",
    blurb: "Floor, then your right hip. Keep going.",
  },
  "left-pound": {
    name: "Left-hand pound",
    blurb: "Floor, then your left hip. Keep going.",
  },
  crossover: {
    name: "Crossover",
    blurb: "Middle, left hip, middle, right hip.",
  },
  "pound-crossover": {
    name: "Pound crossover",
    blurb: "Pounds on one hip, then cross to the other.",
  },
  "air-stall": {
    name: "Air stall",
    blurb: "Hold the ball in the hip box, then cross.",
  },
};

const SEQUENCES: Record<
  Exclude<DrillId, "pound-crossover" | "air-stall">,
  readonly TargetStep[]
> = {
  "right-pound": [
    { side: "right", height: "floor" },
    { side: "right", height: "hip" },
  ],
  "left-pound": [
    { side: "left", height: "floor" },
    { side: "left", height: "hip" },
  ],
  crossover: [
    { side: "center", height: "floor" },
    { side: "left", height: "hip" },
    { side: "center", height: "floor" },
    { side: "right", height: "hip" },
  ],
};

const AIR_STALL: readonly TargetStep[] = [
  { side: "right", height: "hip" },
  { side: "center", height: "floor" },
  { side: "left", height: "hip" },
  { side: "center", height: "floor" },
];

export function stepsFor(drill: DrillId, tuning: DrillTuning = {}): readonly TargetStep[] {
  if (drill === "pound-crossover") {
    const hits = poundHipHits(tuning.pounds ?? 1);
    const right: TargetStep[] = Array.from({ length: hits }, () => ({
      side: "right",
      height: "hip",
    }));
    const left: TargetStep[] = Array.from({ length: hits }, () => ({
      side: "left",
      height: "hip",
    }));
    return [...right, { side: "center", height: "floor" }, ...left, { side: "center", height: "floor" }];
  }
  if (drill === "air-stall") return AIR_STALL;
  return SEQUENCES[drill];
}

export function targetAt(drill: DrillId, index: number, tuning: DrillTuning = {}): TargetStep {
  const steps = stepsFor(drill, tuning);
  return steps[index % steps.length]!;
}

export function stepIsHold(drill: DrillId, step: TargetStep): boolean {
  return drill === "air-stall" && step.height === "hip";
}

/** One box per distinct target, in drill order, for the live placement preview. */
export function drillPreviewSteps(drill: DrillId, tuning: DrillTuning = {}): TargetStep[] {
  const seen = new Set<string>();
  const steps: TargetStep[] = [];
  for (const step of stepsFor(drill, tuning)) {
    const key = `${step.side}-${step.height}`;
    if (seen.has(key)) continue;
    seen.add(key);
    steps.push(step);
  }
  return steps;
}

/**
 * Where a body side sits on screen.
 * Rear camera (not mirrored): player's right is screen-left.
 * Front camera (mirrored): player's right is screen-right.
 * Swap sides flips the result.
 */
export function screenSide(
  playerSide: "left" | "right",
  mirrored: boolean,
  swapped: boolean,
): "left" | "right" {
  let side: "left" | "right" = playerSide === "right" ? "left" : "right";
  if (mirrored) side = side === "left" ? "right" : "left";
  if (swapped) side = side === "left" ? "right" : "left";
  return side;
}

export type PoseAnchors = {
  rightHip: { x: number; y: number } | null;
  leftHip: { x: number; y: number } | null;
  rightAnkle: { x: number; y: number } | null;
  leftAnkle: { x: number; y: number } | null;
};

/** How many identical boxes are left, including the current one. */
export function repeatsLeft(drill: DrillId, index: number, tuning: DrillTuning = {}): number {
  const current = targetAt(drill, index, tuning);
  const length = stepsFor(drill, tuning).length;
  let left = 0;
  for (let offset = 0; offset < length; offset += 1) {
    const step = targetAt(drill, index + offset, tuning);
    if (step.side !== current.side || step.height !== current.height) break;
    left += 1;
  }
  return left;
}

/** A bounce on another side does not count. Only the box that is lit counts. */
export function bounceMatchesStep(step: TargetStep, ballSide: PlayerSide): boolean {
  return step.side === ballSide;
}

/** Short cue a player can read while dribbling. Pound crossover counts down each pair. */
export function liveLabel(drill: DrillId, index: number, tuning: DrillTuning = {}): string {
  const step = targetAt(drill, index, tuning);
  if (drill === "air-stall") {
    if (step.side === "center") return "Cross";
    return step.side === "right" ? "Hold right" : "Hold left";
  }
  if (drill !== "pound-crossover") return targetLabel(step);
  if (step.side === "center") return "Cross";
  const hand = step.side === "right" ? "Right" : "Left";
  return `${hand} ×${repeatsLeft(drill, index, tuning)}`;
}

export function previewLabel(drill: DrillId, step: TargetStep): string {
  if (drill !== "pound-crossover") return targetLabel(step);
  if (step.side === "center") return "Cross";
  return step.side === "right" ? "Right" : "Left";
}

export function targetLabel(step: TargetStep): string {
  if (step.side === "center") return "Middle floor";
  const hand = step.side === "right" ? "Right hand" : "Left hand";
  return step.height === "floor" ? `${hand} · floor` : `${hand} · hip`;
}

export function placeBox(
  step: TargetStep,
  mirrored: boolean,
  swapped: boolean,
  zones: ZoneLayout,
  pose: PoseAnchors | null,
): NormRect {
  const scale = zones.scale ?? 1;
  const w = 0.26 * scale;
  const h = 0.16 * scale;
  const fromPose = posePoint(pose, step, swapped);
  let cx = fromPose?.x ?? screenCenterX(step, mirrored, swapped);
  let cy = fromPose?.y ?? (step.height === "floor" ? zones.floorY : zones.hipY);
  cx = clamp(cx, w / 2 + 0.01, 1 - w / 2 - 0.01);
  cy = clamp(cy, h / 2, 1 - h / 2);
  return {
    x: clamp(cx - w / 2, 0.01, 0.99 - w),
    y: clamp(cy - h / 2, 0, 1 - h),
    w,
    h,
  };
}

function screenCenterX(step: TargetStep, mirrored: boolean, swapped: boolean): number {
  if (step.side === "center") return 0.5;
  return screenSide(step.side, mirrored, swapped) === "left" ? 0.2 : 0.8;
}

function posePoint(
  pose: PoseAnchors | null,
  step: TargetStep,
  swapped: boolean,
): { x: number; y: number } | null {
  if (!pose) return null;
  let point: { x: number; y: number } | null = null;
  if (step.side === "center") {
    point = midpoint(pose.leftAnkle, pose.rightAnkle) ?? midpoint(pose.leftHip, pose.rightHip);
    if (point && step.height === "floor") point = { x: point.x, y: Math.min(0.72, point.y + 0.06) };
  } else if (step.side === "right") {
    point = step.height === "hip" ? pose.rightHip : (pose.rightAnkle ?? pose.rightHip);
  } else {
    point = step.height === "hip" ? pose.leftHip : (pose.leftAnkle ?? pose.leftHip);
  }
  if (!point) return null;
  return { x: swapped ? 1 - point.x : point.x, y: point.y };
}

function midpoint(
  a: { x: number; y: number } | null,
  b: { x: number; y: number } | null,
): { x: number; y: number } | null {
  if (!a || !b) return null;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Circle-rect overlap. All numbers share one coordinate space. */
export function circleHitsRect(cx: number, cy: number, radius: number, rect: NormRect): boolean {
  const nearestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy <= radius * radius;
}

function cross(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

function segmentsCross(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number,
): boolean {
  const rx = x2 - x1;
  const ry = y2 - y1;
  const sx = x4 - x3;
  const sy = y4 - y3;
  const denom = cross(rx, ry, sx, sy);
  const qpx = x3 - x1;
  const qpy = y3 - y1;
  if (Math.abs(denom) < 1e-9) return false;
  const t = cross(qpx, qpy, sx, sy) / denom;
  const u = cross(qpx, qpy, rx, ry) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

function pointToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  const t = len2 === 0 ? 0 : clamp(((px - ax) * abx + (py - ay) * aby) / len2, 0, 1);
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

/**
 * The ball moved from one sample to the next. A hit counts if that swept
 * circle passes through the box, even when no single frame center lands inside.
 */
export function sweptCircleHitsRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  rect: NormRect,
): boolean {
  if (circleHitsRect(x0, y0, radius, rect) || circleHitsRect(x1, y1, radius, rect)) return true;
  const edges: Array<[number, number, number, number]> = [
    [rect.x, rect.y, rect.x + rect.w, rect.y],
    [rect.x + rect.w, rect.y, rect.x + rect.w, rect.y + rect.h],
    [rect.x + rect.w, rect.y + rect.h, rect.x, rect.y + rect.h],
    [rect.x, rect.y + rect.h, rect.x, rect.y],
  ];
  for (const [ax, ay, bx, by] of edges) {
    if (segmentsCross(x0, y0, x1, y1, ax, ay, bx, by)) return true;
    if (pointToSegment(ax, ay, x0, y0, x1, y1) <= radius) return true;
    if (pointToSegment(bx, by, x0, y0, x1, y1) <= radius) return true;
  }
  return false;
}

export function ballHitsTarget(
  from: { x: number; y: number } | null,
  to: { x: number; y: number } | null,
  radius: number,
  rect: NormRect,
): boolean {
  if (!to) return false;
  if (!from) return circleHitsRect(to.x, to.y, radius, rect);
  return sweptCircleHitsRect(from.x, from.y, to.x, to.y, radius, rect);
}

/** How long a vanished ball can be before a later sighting is a new path, not a bounce flicker. */
export const FLICKER_MS = 100;

/**
 * Bridges a 1–2 frame dropout at a floor bounce. The hold timer only sees a
 * ball that is actually in frame. The hit test uses the segment from the last
 * real position through the reappearance.
 */
export class BounceCoast {
  private last: { x: number; y: number; r: number; t: number } | null = null;
  private readonly flickerMs: number;

  constructor(flickerMs = FLICKER_MS) {
    this.flickerMs = flickerMs;
  }

  push(
    ball: { x: number; y: number; r: number; coasting?: boolean } | null,
    now: number,
  ): {
    present: boolean;
    from: { x: number; y: number } | null;
    to: { x: number; y: number } | null;
    radius: number;
  } {
    if (ball) {
      const recent = this.last != null && now - this.last.t <= this.flickerMs;
      const from = recent && this.last ? { x: this.last.x, y: this.last.y } : null;
      this.last = { x: ball.x, y: ball.y, r: ball.r, t: now };
      return {
        present: !ball.coasting,
        from,
        to: { x: ball.x, y: ball.y },
        radius: ball.r,
      };
    }
    if (this.last && now - this.last.t > this.flickerMs) this.last = null;
    return { present: false, from: null, to: null, radius: 0 };
  }
}

/** A second count on the same box has to wait this long. */
export const HIT_GAP_MS = 150;
/** Where the ball went when it was not in the box. Only "below" re-arms a scored box. */
export type BoxExit = "none" | "below" | "side" | "above";

/**
 * A target counts only when the ball enters it. After a count, the box arms
 * again only once the ball has dropped below the box. Leaving out the top and
 * falling back in does not count. A floor box that sits on the bottom of the
 * picture can also re-arm from a side exit.
 */
export class TargetHits {
  private boxKey = "";
  private armed = false;
  private latched = false;
  private scored = false;
  /** The ball rose through this box after it was armed. The next downward move is a new dribble. */
  private roseInside = false;
  private lastCountAt = new Map<string, number>();

  reset() {
    this.boxKey = "";
    this.armed = false;
    this.latched = false;
    this.scored = false;
    this.roseInside = false;
    this.lastCountAt.clear();
  }

  push(
    overlapping: boolean,
    now: number,
    boxKey: string,
    exit: BoxExit = "none",
    floorEdge = false,
    movingDown = true,
  ): boolean {
    const rearms = exit === "below" || (floorEdge && exit === "side");
    if (boxKey !== this.boxKey) {
      this.boxKey = boxKey;
      this.scored = false;
      this.roseInside = false;
      if (overlapping && !rearms) {
        this.latched = true;
        this.armed = false;
      } else {
        this.latched = false;
        this.armed = true;
      }
      return false;
    }
    if (!overlapping) {
      if (rearms) this.armed = true;
      this.latched = false;
      this.roseInside = false;
      return false;
    }
    // One dribble is one count. Rising back through the box does not score.
    // The next move downward, even if the ball never left the box, does.
    if (!movingDown) {
      this.roseInside = true;
      this.latched = true;
      return false;
    }
    if (this.roseInside && this.armed) {
      this.latched = false;
      this.roseInside = false;
    }
    if (!this.armed || this.latched) {
      this.latched = true;
      return false;
    }
    const previous = this.lastCountAt.get(boxKey) ?? -1_000_000;
    if (now - previous < HIT_GAP_MS) {
      this.latched = true;
      return false;
    }
    this.latched = true;
    this.armed = false;
    this.roseInside = false;
    this.scored = true;
    this.lastCountAt.set(boxKey, now);
    return true;
  }
}

/** Dwell timer for an air-stall hip box. A short gap does not wipe progress. */
export class HoldProgress {
  elapsed = 0;
  private gap = 0;
  readonly durationMs: number;
  readonly graceMs: number;

  constructor(durationMs: number, graceMs = 180) {
    this.durationMs = durationMs;
    this.graceMs = graceMs;
  }

  reset() {
    this.elapsed = 0;
    this.gap = 0;
  }

  /** True when this sample finishes the hold. */
  push(inside: boolean, dtMs: number): boolean {
    const dt = Math.max(0, Math.min(100, dtMs));
    if (inside) {
      this.gap = 0;
      this.elapsed += dt;
      if (this.elapsed >= this.durationMs) {
        this.reset();
        return true;
      }
      return false;
    }
    if (this.elapsed <= 0) return false;
    this.gap += dt;
    if (this.gap >= this.graceMs) this.reset();
    return false;
  }

  fraction(): number {
    if (this.durationMs <= 0) return 0;
    return Math.min(1, this.elapsed / this.durationMs);
  }
}

export class DrillRound {
  hits = 0;
  index = 0;
  bestSplitMs: number | null = null;
  holdFraction = 0;
  private readonly splits: number[] = [];
  private lastHitAt: number | null = null;
  private lastSampleAt: number | null = null;
  private readonly sensor = new TargetHits();
  private readonly hold: HoldProgress;

  private readonly drill: DrillId;
  private readonly tuning: DrillTuning;

  constructor(drill: DrillId, tuning: DrillTuning = {}) {
    this.drill = drill;
    this.tuning = tuning;
    this.hold = new HoldProgress(tuning.holdMs ?? DEFAULT_HOLD_MS);
  }

  step(): TargetStep {
    return targetAt(this.drill, this.index, this.tuning);
  }

  cue(): string {
    return liveLabel(this.drill, this.index, this.tuning);
  }

  holding(): boolean {
    return stepIsHold(this.drill, this.step());
  }

  /**
   * `overlapping` is whether the ball touches the current box.
   * A count is an entry: the ball was outside, then came in. A ball already
   * sitting in a box that just became active does not count.
   */
  update(
    overlapping: boolean,
    now: number,
    exit: BoxExit = "none",
    floorEdge = false,
    movingDown = true,
  ): boolean {
    const step = this.step();
    const boxKey = `${step.side}-${step.height}`;
    if (!this.sensor.push(overlapping, now, boxKey, exit, floorEdge, movingDown)) return false;
    if (this.lastHitAt != null) {
      const split = now - this.lastHitAt;
      this.splits.push(split);
      if (this.bestSplitMs == null || split < this.bestSplitMs) this.bestSplitMs = split;
    }
    this.lastHitAt = now;
    this.hits += 1;
    this.index += 1;
    this.hold.reset();
    this.holdFraction = 0;
    return true;
  }

  /**
   * Air-stall hip boxes. A flicker shorter than the grace period keeps the
   * countdown. Leaving for longer starts that hold over.
   */
  updateHold(inside: boolean, now: number): boolean {
    if (!this.holding()) return this.update(inside, now);
    const dt = this.lastSampleAt == null ? 16 : now - this.lastSampleAt;
    this.lastSampleAt = now;
    this.holdFraction = this.hold.fraction();
    if (!this.hold.push(inside, dt)) {
      this.holdFraction = this.hold.fraction();
      return false;
    }
    if (this.lastHitAt != null) {
      const split = now - this.lastHitAt;
      this.splits.push(split);
      if (this.bestSplitMs == null || split < this.bestSplitMs) this.bestSplitMs = split;
    }
    this.lastHitAt = now;
    this.hits += 1;
    this.index += 1;
    this.hold.reset();
    this.holdFraction = 0;
    return true;
  }

  averageSplitMs(): number | null {
    if (this.splits.length === 0) return null;
    let sum = 0;
    for (const split of this.splits) sum += split;
    return sum / this.splits.length;
  }

  lastSplitMs(): number | null {
    return this.splits.length === 0 ? null : this.splits[this.splits.length - 1]!;
  }
}

export function formatSplit(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  return `${(ms / 1000).toFixed(2)}s`;
}
