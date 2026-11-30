/**
 * Counts dribbles from the ball's position over time.
 *
 * A dribble is one down-and-up. We count the turnaround at the bottom of that
 * trip (or the top, if the phone is sideways and the axis is flipped). Small
 * wiggles are ignored, and a second count too soon after the first is ignored
 * so one bounce cannot register twice.
 *
 * `y` does not have to be screen-down. Any 1D coordinate works. Pass `null`
 * when the ball is hidden.
 */

export type BouncePhase = "seeking" | "falling" | "rising";

export type BounceDetectorOptions = {
  /** How far the ball must travel, in processed-frame pixels, to count. */
  minAmplitudePx: number;
  /** Shortest gap between two counts. */
  cooldownMs: number;
  /** 1 keeps every sample. Lower values calm camera shake. */
  smoothAlpha: number;
  /** If the ball disappears longer than this, forget the in-progress trip. */
  maxGapMs: number;
};

export type BounceSample = {
  bounce: boolean;
  smoothY: number | null;
  /** Pixels per second. Positive means the coordinate is increasing. */
  velocity: number;
  phase: BouncePhase;
};

export const DEFAULT_MIN_AMPLITUDE_PX = 14;
export const DEFAULT_COOLDOWN_MS = 220;
export const DEFAULT_SMOOTH_ALPHA = 0.5;
export const DEFAULT_MAX_GAP_MS = 340;

export const DEFAULT_BOUNCE_OPTIONS: BounceDetectorOptions = {
  minAmplitudePx: DEFAULT_MIN_AMPLITUDE_PX,
  cooldownMs: DEFAULT_COOLDOWN_MS,
  smoothAlpha: DEFAULT_SMOOTH_ALPHA,
  maxGapMs: DEFAULT_MAX_GAP_MS,
};

export function confirmDistance(minAmplitudePx: number): number {
  const scaled = Math.max(3, minAmplitudePx * 0.22);
  return Math.min(scaled, Math.max(3, minAmplitudePx * 0.55));
}

export class BounceDetector {
  private options: BounceDetectorOptions;
  private smoothY: number | null = null;
  private lastT: number | null = null;
  private phase: BouncePhase = "seeking";
  private anchorY = 0;
  private fallStartY = 0;
  private fallLowY = 0;
  private riseHighY = 0;
  private lastBounceT = Number.NEGATIVE_INFINITY;

  constructor(options: BounceDetectorOptions = DEFAULT_BOUNCE_OPTIONS) {
    this.options = { ...options };
  }

  setOptions(patch: Partial<BounceDetectorOptions>) {
    this.options = { ...this.options, ...patch };
  }

  reset() {
    this.smoothY = null;
    this.lastT = null;
    this.phase = "seeking";
    this.anchorY = 0;
    this.fallStartY = 0;
    this.fallLowY = 0;
    this.riseHighY = 0;
    this.lastBounceT = Number.NEGATIVE_INFINITY;
  }

  push(t: number, y: number | null): BounceSample {
    if (y == null || Number.isNaN(y)) {
      return this.sample(false, 0);
    }

    const gap = this.lastT == null ? 0 : t - this.lastT;
    if (this.smoothY == null || this.lastT == null || gap > this.options.maxGapMs) {
      this.smoothY = y;
      this.lastT = t;
      this.phase = "seeking";
      this.anchorY = y;
      this.fallStartY = y;
      this.fallLowY = y;
      this.riseHighY = y;
      return this.sample(false, 0);
    }

    const alpha = clamp01(this.options.smoothAlpha);
    const previous = this.smoothY;
    this.smoothY = alpha * y + (1 - alpha) * this.smoothY;
    const dt = (t - this.lastT) / 1000;
    const velocity = dt > 0 ? (this.smoothY - previous) / dt : 0;
    this.lastT = t;

    const confirm = confirmDistance(this.options.minAmplitudePx);
    let bounce = false;

    if (this.phase === "seeking") {
      if (this.smoothY - this.anchorY >= confirm) {
        this.phase = "falling";
        this.fallStartY = this.anchorY;
        this.fallLowY = this.smoothY;
      } else if (this.anchorY - this.smoothY >= confirm) {
        this.phase = "rising";
        this.riseHighY = this.smoothY;
      }
    } else if (this.phase === "falling") {
      if (this.smoothY > this.fallLowY) this.fallLowY = this.smoothY;
      if (this.fallLowY - this.smoothY >= confirm) {
        const drop = this.fallLowY - this.fallStartY;
        if (
          drop >= this.options.minAmplitudePx &&
          t - this.lastBounceT >= this.options.cooldownMs
        ) {
          bounce = true;
          this.lastBounceT = t;
        }
        this.phase = "rising";
        this.riseHighY = this.smoothY;
      }
    } else if (this.smoothY < this.riseHighY) {
      this.riseHighY = this.smoothY;
    } else if (this.smoothY - this.riseHighY >= confirm) {
      this.phase = "falling";
      this.fallStartY = this.riseHighY;
      this.fallLowY = this.smoothY;
    }

    return this.sample(bounce, velocity);
  }

  private sample(bounce: boolean, velocity: number): BounceSample {
    return {
      bounce,
      smoothY: this.smoothY,
      velocity,
      phase: this.phase,
    };
  }
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0.05, value));
}
