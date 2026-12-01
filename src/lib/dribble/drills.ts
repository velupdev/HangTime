/**
 * Target drills. The phone is the front camera, so the picture is a mirror:
 * the player's right hand is on the right side of the screen. A rear camera
 * (Flip) is not a mirror, so that same hand appears on the left. Swap sides
 * flips either view.
 */

export type DrillId = "right-pound" | "left-pound" | "crossover" | "pound-crossover";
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
export const FLOOR_CANVAS = { low: 0.74, high: 0.5 };
export const HIP_CANVAS = { low: 0.55, high: 0.28 };
export const BOX_SCALE = { small: 0.72, large: 1.35 };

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
    blurb: "Two on the right, cross, two on the left.",
  },
};

const SEQUENCES: Record<DrillId, readonly TargetStep[]> = {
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
  "pound-crossover": [
    { side: "right", height: "hip" },
    { side: "right", height: "hip" },
    { side: "center", height: "floor" },
    { side: "left", height: "hip" },
    { side: "left", height: "hip" },
    { side: "center", height: "floor" },
  ],
};

export function targetAt(drill: DrillId, index: number): TargetStep {
  const steps = SEQUENCES[drill];
  return steps[index % steps.length]!;
}

/** One box per distinct target, in drill order, for the live placement preview. */
export function drillPreviewSteps(drill: DrillId): TargetStep[] {
  const seen = new Set<string>();
  const steps: TargetStep[] = [];
  for (const step of SEQUENCES[drill]) {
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
export function repeatsLeft(drill: DrillId, index: number): number {
  const current = targetAt(drill, index);
  const length = SEQUENCES[drill].length;
  let left = 0;
  for (let offset = 0; offset < length; offset += 1) {
    const step = targetAt(drill, index + offset);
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
export function liveLabel(drill: DrillId, index: number): string {
  const step = targetAt(drill, index);
  if (drill !== "pound-crossover") return targetLabel(step);
  if (step.side === "center") return "Cross";
  const hand = step.side === "right" ? "Right" : "Left";
  return `${hand} ×${repeatsLeft(drill, index)}`;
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
  const w = 0.3 * scale;
  const h = 0.15 * scale;
  const fromPose = posePoint(pose, step, swapped);
  let cx = fromPose?.x ?? screenCenterX(step, mirrored, swapped);
  let cy = fromPose?.y ?? (step.height === "floor" ? zones.floorY : zones.hipY);
  cx = clamp(cx, w / 2 + 0.02, 1 - w / 2 - 0.02);
  cy = clamp(cy, h / 2 + 0.02, 1 - h / 2 - 0.02);
  return {
    x: clamp(cx - w / 2, 0.02, 0.98 - w),
    y: clamp(cy - h / 2, 0.02, 0.98 - h),
    w,
    h,
  };
}

function screenCenterX(step: TargetStep, mirrored: boolean, swapped: boolean): number {
  if (step.side === "center") return 0.5;
  return screenSide(step.side, mirrored, swapped) === "left" ? 0.22 : 0.78;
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

/**
 * Counts an overlap once. The ball has to leave the box before the next
 * overlap counts, so one touch cannot score twice.
 */
export class TargetHits {
  private armed = true;

  reset() {
    this.armed = true;
  }

  push(overlapping: boolean): boolean {
    if (!overlapping) {
      this.armed = true;
      return false;
    }
    if (!this.armed) return false;
    this.armed = false;
    return true;
  }
}

export class DrillRound {
  hits = 0;
  index = 0;
  bestSplitMs: number | null = null;
  private readonly splits: number[] = [];
  private lastHitAt: number | null = null;
  private readonly sensor = new TargetHits();

  private readonly drill: DrillId;

  constructor(drill: DrillId) {
    this.drill = drill;
  }

  step(): TargetStep {
    return targetAt(this.drill, this.index);
  }

  cue(): string {
    return liveLabel(this.drill, this.index);
  }

  /**
   * `overlapping` is whether the ball touches the current box.
   * After a hit, the current box changes. The sensor stays closed until a
   * later sample says the ball is outside that new box.
   */
  update(overlapping: boolean, now: number): boolean {
    if (!this.sensor.push(overlapping)) return false;
    if (this.lastHitAt != null) {
      const split = now - this.lastHitAt;
      this.splits.push(split);
      if (this.bestSplitMs == null || split < this.bestSplitMs) this.bestSplitMs = split;
    }
    this.lastHitAt = now;
    this.hits += 1;
    this.index += 1;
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
