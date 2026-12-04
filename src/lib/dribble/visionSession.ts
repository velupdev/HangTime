import { AxisPicker, type MotionAxis } from "./axisPicker.ts";
import { BounceDetector, type BouncePhase } from "./bounceDetector.ts";
import {
  CALIBRATE_CIRCLE,
  CalibrateHold,
  calibrateDiameterPx,
  sampleBallInRect,
} from "./calibrate.ts";
import { sampleColor, toleranceFromLevel, type ColorTarget } from "./color.ts";
import {
  coverTransform,
  displayToSource,
  orientedSize,
  rotationToUpright,
  sourceToDisplay,
  type BufferRotation,
  type CoverTransform,
} from "./geometry.ts";
import { candidateNearCoast, COAST_MS, stepCoast, stepCoastFor } from "./coast.ts";
import { decayKeep, ema, frameScale, NOMINAL_FRAME_MS, sampleAlpha } from "./frameRate.ts";
import { BallSizeMemory, CALIBRATED_SIZE_FLOOR, ColorTracker, lockNeedsMotion } from "./tracker.ts";
import type { RegionSample } from "./calibrate.ts";

export type HudSnapshot = {
  fps: number;
  found: boolean;
  x: number;
  y: number;
  radius: number;
  area: number;
  phase: BouncePhase;
  velocity: number;
  axis: MotionAxis;
  coasting: boolean;
};

export const EMPTY_HUD: HudSnapshot = {
  fps: 0,
  found: false,
  x: 0,
  y: 0,
  radius: 0,
  area: 0,
  phase: "seeking",
  velocity: 0,
  axis: "y",
  coasting: false,
};

export type VisionSettings = {
  target: ColorTarget;
  toleranceLevel: number;
  minAmplitudePx: number;
  cooldownMs: number;
  counting: boolean;
  debug: boolean;
  mirrored: boolean;
  /** Hold-the-ball circle. Never set while a drill or the counter is running. */
  calibrating: boolean;
  /** Only a running drill may nudge the learned ball size, and only a little. */
  learnSize: boolean;
  /**
   * `?fps=` is set. Thresholds follow the clock. Off, every formula stays
   * the per-frame math tuned at 30fps.
   */
  pace: boolean;
};

export type FrameSource = {
  image: CanvasImageSource;
  width: number;
  height: number;
  /**
   * "auto" rotates a sideways camera buffer so it matches the phone.
   * The practice ball is already upright, so it passes 0.
   */
  rotation: "auto" | BufferRotation;
  /**
   * From requestVideoFrameCallback. Live cameras often leave `currentTime`
   * stuck at 30Hz even when the track is 60fps, so this is what we dedupe on.
   */
  presentedFrames?: number;
};

type TracePoint = {
  t: number;
  x: number;
  y: number;
  signal: number | null;
  bounce: boolean;
};

type DebugSurfaces = {
  mask: HTMLCanvasElement | null;
  spark: HTMLCanvasElement | null;
};

/**
 * Pulls frames, finds the ball, updates the bounce counter, and draws the ring.
 * The React layer only hears about bounces and a few status updates per second.
 */
export class VisionSession {
  private tracker = new ColorTracker();
  private detector = new BounceDetector();
  private axisPicker = new AxisPicker();
  private process = document.createElement("canvas");
  private processCtx: CanvasRenderingContext2D | null;
  private prior: { x: number; y: number } | null = null;
  private vx = 0;
  private vy = 0;
  private sizes = new BallSizeMemory();
  private recentSpeed = 0;
  private calmFrames = 0;
  private coastUntil = 0;
  private coasting = false;
  private calibrateHold = new CalibrateHold();
  private calibrateSpot: { x: number; y: number } | null = null;
  private lastRadius = 12;
  private misses = 0;
  private axis: MotionAxis = "y";
  private trace: TracePoint[] = [];
  private lastMediaTime = -1;
  private lastPresented = -1;
  /** Frames since a real ball was seen. After a few, search the whole picture. */
  private blind = 0;
  private frames = 0;
  private fpsStamp = 0;
  private fps = 0;
  private lastPace = 0;
  private lastHud = 0;
  private lastFound = false;
  private lastImage: ImageData | null = null;
  private sourceSize = { width: 0, height: 0 };
  private lastArea = 0;
  private view: {
    transform: CoverTransform;
    stageW: number;
    stageH: number;
    mirrored: boolean;
  } | null = null;
  private tapMark: { x: number; y: number; until: number; color: string | null } | null = null;
  private readonly els: {
    getOverlay: () => HTMLCanvasElement | null;
    getSettings: () => VisionSettings;
    getDebug: () => DebugSurfaces;
    onBounce: () => void;
    onHud: (hud: HudSnapshot) => void;
    onFrame: (now: number) => void;
    onBall: (
      ball: { x: number; y: number; r: number; coasting?: boolean } | null,
      stageW: number,
      stageH: number,
      now: number,
    ) => void;
    onCalibrate?: (update: { progress: number; sample: RegionSample | null }) => void;
  };

  constructor(els: {
    getOverlay: () => HTMLCanvasElement | null;
    getSettings: () => VisionSettings;
    getDebug: () => DebugSurfaces;
    onBounce: () => void;
    onHud: (hud: HudSnapshot) => void;
    onFrame: (now: number) => void;
    onBall: (
      ball: { x: number; y: number; r: number; coasting?: boolean } | null,
      stageW: number,
      stageH: number,
      now: number,
    ) => void;
    onCalibrate?: (update: { progress: number; sample: RegionSample | null }) => void;
  }) {
    this.els = els;
    this.processCtx = this.process.getContext("2d", { willReadFrequently: true });
  }

  /** Remember a ball measured in the calibrate circle, or loaded from this phone. */
  rememberBall(sample: { area: number; radius: number; h?: number; s?: number; v?: number }) {
    this.sizes.area = sample.area;
    this.sizes.radius = sample.radius;
    this.lastArea = sample.area;
    this.lastRadius = Math.max(8, sample.radius);
  }

  /**
   * A close-up calibration is often much larger than the bouncing ball.
   * Shrink toward that ball. A normal-sized sighting uses the usual nudge,
   * which still refuses a speck.
   */
  private learnHitSize(area: number, radius: number, scale: number) {
    if (this.sizes.area > 0 && area < this.sizes.area * CALIBRATED_SIZE_FLOOR) return;
    if (this.sizes.area > 0 && area < this.sizes.area * 0.4) {
      this.sizes.follow(area, radius);
      return;
    }
    if (scale === 1) this.sizes.observe(area, radius);
    else this.sizes.observe(area, radius, scale);
  }

  /** Drop the color lock and the in-progress bounce, but keep the score. */
  resetLock() {
    this.prior = null;
    this.vx = 0;
    this.vy = 0;
    this.recentSpeed = 0;
    this.calmFrames = 0;
    this.misses = 0;
    this.blind = 0;
    this.detector.reset();
  }

  /** Drop the learned size. Used when the player resets to the default orange ball. */
  forgetBall() {
    this.sizes.reset();
    this.lastArea = 0;
  }

  /** After a tap, stay with the blob at that spot instead of jumping to a person. */
  lockAt(processX: number, processY: number) {
    this.detector.reset();
    this.prior = { x: processX, y: processY };
    this.vx = 0;
    this.vy = 0;
    this.misses = 0;
    this.lastRadius = 14;
  }

  markTap(displayX: number, displayY: number, color: string | null) {
    this.tapMark = { x: displayX, y: displayY, until: performance.now() + 1400, color };
  }

  private lastProgress = -1;

  /** Looks only inside the on-screen circle. Stays off while a drill is counting. */
  private watchCalibration(image: ImageData, pw: number, ph: number, now: number) {
    const overlay = this.els.getOverlay();
    const oriented = this.sourceSize;
    if (!overlay || oriented.width < 2 || oriented.height < 2) return;
    const stageW = overlay.clientWidth;
    const stageH = overlay.clientHeight;
    if (stageW < 2 || stageH < 2) return;
    const transform = coverTransform(oriented.width, oriented.height, stageW, stageH);
    const mirrored = this.els.getSettings().mirrored;
    const diameter = calibrateDiameterPx(stageW, stageH);
    const cx = stageW * CALIBRATE_CIRCLE.cx;
    const cy = stageH * CALIBRATE_CIRCLE.cy;
    const box = { x: cx - diameter / 2, y: cy - diameter / 2, w: diameter, h: diameter };
    const toProcess = (x: number, y: number) => {
      const src = displayToSource(x, y, transform, mirrored, stageW);
      return { x: (src.x / oriented.width) * pw, y: (src.y / oriented.height) * ph };
    };
    const a = toProcess(box.x, box.y);
    const b = toProcess(box.x + box.w, box.y + box.h);
    const sample = sampleBallInRect(image.data, pw, ph, {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      w: Math.abs(b.x - a.x),
      h: Math.abs(b.y - a.y),
    });
    let present = sample != null;
    if (sample && this.calibrateSpot) {
      const jump = Math.hypot(sample.cx - this.calibrateSpot.x, sample.cy - this.calibrateSpot.y);
      if (jump > Math.max(8, sample.radius * 0.6)) present = false;
    }
    this.calibrateSpot = present && sample ? { x: sample.cx, y: sample.cy } : null;
    const held = this.calibrateHold.push(present, now);
    if (held.done || Math.abs(held.progress - this.lastProgress) >= 0.04) {
      this.lastProgress = held.done ? 1 : held.progress;
      this.els.onCalibrate?.({ progress: held.progress, sample: held.done && sample ? sample : null });
    }
    if (held.done) {
      this.calibrateHold.reset();
      this.calibrateSpot = null;
      this.lastProgress = -1;
    }
  }

  resetMotion() {
    this.resetLock();
    this.axisPicker.reset();
    this.axis = "y";
    this.trace = [];
    this.lastMediaTime = -1;
    this.lastPresented = -1;
    this.blind = 0;
    this.lastPace = 0;
  }

  /** Tuned frames since the previous picture. The first picture counts as 30fps. */
  private paceScale(now: number): number {
    const dt = this.lastPace > 0 ? now - this.lastPace : NOMINAL_FRAME_MS;
    this.lastPace = now;
    return frameScale(dt);
  }

  tick(now: number, source: FrameSource | null) {
    this.els.onFrame(now);
    const overlay = this.els.getOverlay();
    const ctx2d = this.processCtx;
    if (!source || !overlay || !ctx2d) return;
    if (source.width < 2 || source.height < 2) return;

    if (source.image instanceof HTMLVideoElement) {
      if (typeof source.presentedFrames === "number") {
        if (source.presentedFrames === this.lastPresented) return;
        this.lastPresented = source.presentedFrames;
      } else if (source.image.currentTime === this.lastMediaTime) {
        return;
      }
      this.lastMediaTime = source.image.currentTime;
    }

    const settings = this.els.getSettings();
    const stageW = overlay.clientWidth;
    const stageH = overlay.clientHeight;
    const screenPortrait = stageH >= stageW;
    const rotation =
      source.rotation === "auto"
        ? rotationToUpright(source.width, source.height, screenPortrait, settings.mirrored)
        : source.rotation;
    const oriented = orientedSize(source.width, source.height, rotation);
    const pw = 192;
    const ph = Math.max(64, Math.round((pw * oriented.height) / oriented.width));
    if (this.process.width !== pw || this.process.height !== ph) {
      this.process.width = pw;
      this.process.height = ph;
    }
    drawOriented(ctx2d, source.image, rotation, pw, ph);
    const image = ctx2d.getImageData(0, 0, pw, ph);
    this.lastImage = image;
    this.sourceSize = { width: oriented.width, height: oriented.height };
    if (settings.calibrating && !settings.counting) this.watchCalibration(image, pw, ph, now);

    const diag = Math.hypot(pw, ph);
    const paced = settings.pace;
    const scale = paced ? this.paceScale(now) : 1;
    const fastClock = paced && scale !== 1;
    const speed = Math.hypot(this.vx, this.vy);
    const fast = speed > 2.2;
    const dropping = fast && this.vy > 0.8;
    const coastActive = now < this.coastUntil;
    const floorY = ph - 3;
    const floorBand = ph * 0.94;
    if (this.prior && this.prior.y >= floorBand) {
      this.prior = null;
      this.vx = 0;
      this.vy = 0;
      this.coasting = false;
      this.coastUntil = 0;
      this.blind = Math.max(this.blind, 3);
    }
    const reacquire = this.blind >= 3;
    const predictedBody =
      this.prior == null
        ? null
        : dropping || coastActive
          ? fastClock
            ? stepCoastFor({ x: this.prior.x, y: this.prior.y, vx: this.vx, vy: this.vy }, scale, floorY)
            : stepCoast({ x: this.prior.x, y: this.prior.y, vx: this.vx, vy: this.vy }, 1, floorY)
          : fastClock
            ? {
                x: this.prior.x + this.vx * scale,
                y: this.prior.y + this.vy * scale,
                vx: this.vx,
                vy: this.vy,
              }
            : {
                x: this.prior.x + this.vx,
                y: this.prior.y + this.vy,
                vx: this.vx,
                vy: this.vy,
              };
    const predicted = predictedBody ? { x: predictedBody.x, y: predictedBody.y } : null;
    const gate = this.prior ? Math.min(Math.max(24, this.lastRadius * 3), diag * 0.22) : 0;
    let hit = this.tracker.find(image.data, pw, ph, {
      target: settings.target,
      tolerance: toleranceFromLevel(settings.toleranceLevel),
      minArea: this.sizes.area > 0 ? Math.max(30, this.sizes.area * CALIBRATED_SIZE_FLOOR) : 36,
      maxAreaRatio: 0.28,
      prior: reacquire ? null : predicted,
      anchor: reacquire ? null : dropping || coastActive ? null : this.prior,
      gatePx: reacquire ? 0 : gate,
      areaHint: this.misses < 12 ? this.sizes.area : null,
      blur: fast,
      frameScale: fastClock ? scale : undefined,
      requireMotion:
        dropping ||
        coastActive ||
        lockNeedsMotion({
          recentSpeed: this.recentSpeed,
          calmFrames: this.calmFrames,
        }),
      sizeFloor: this.sizes.area > 0 ? CALIBRATED_SIZE_FLOOR : undefined,
      sizeCeil: dropping || coastActive ? 1.8 : undefined,
    });
    if (hit && hit.y >= floorBand) hit = null;
    if (
      hit &&
      !reacquire &&
      predicted &&
      (dropping || coastActive) &&
      !candidateNearCoast({
        x: hit.x,
        y: hit.y,
        radius: hit.radius,
        motion: hit.motion,
        predictedX: predicted.x,
        predictedY: predicted.y,
        protectedRadius: this.sizes.radius,
        gate: Math.max(18, this.lastRadius * 2.4),
      })
    ) {
      hit = null;
    }

    let coastPoint: { x: number; y: number } | null = null;
    if (hit && this.prior) {
      const dx = hit.x - this.prior.x;
      const dy = hit.y - this.prior.y;
      if (fastClock) {
        const ndx = dx / scale;
        const ndy = dy / scale;
        if (fast) {
          this.vx = ndx;
          this.vy = ndy;
        } else {
          this.vx = ema(this.vx, ndx, 0.65, scale);
          this.vy = ema(this.vy, ndy, 0.65, scale);
        }
      } else if (fast) {
        this.vx = dx;
        this.vy = dy;
      } else {
        this.vx = this.vx * 0.65 + dx * 0.35;
        this.vy = this.vy * 0.65 + dy * 0.35;
      }
      this.misses = 0;
      this.blind = 0;
      this.prior = { x: hit.x, y: hit.y };
      if (settings.learnSize) this.learnHitSize(hit.area, hit.radius, fastClock ? scale : 1);
      this.lastRadius = this.sizes.radius || hit.radius;
      this.lastArea = this.sizes.area || hit.area;
      this.coastUntil = 0;
      this.coasting = false;
      const nextAxis = fastClock
        ? this.axisPicker.push(hit.x, hit.y, scale)
        : this.axisPicker.push(hit.x, hit.y);
      if (nextAxis !== this.axis) {
        this.axis = nextAxis;
        this.detector.reset();
      }
    } else if (hit) {
      this.misses = 0;
      this.blind = 0;
      this.prior = { x: hit.x, y: hit.y };
      if (settings.learnSize) this.learnHitSize(hit.area, hit.radius, fastClock ? scale : 1);
      this.lastRadius = this.sizes.radius || hit.radius;
      this.lastArea = this.sizes.area || hit.area;
      this.coastUntil = 0;
      this.coasting = false;
    } else if (this.prior && (dropping || coastActive) && !reacquire) {
      if (this.coastUntil < now) this.coastUntil = now + COAST_MS;
      const stepped = fastClock
        ? stepCoastFor({ x: this.prior.x, y: this.prior.y, vx: this.vx, vy: this.vy }, scale, floorY)
        : stepCoast({ x: this.prior.x, y: this.prior.y, vx: this.vx, vy: this.vy }, 1, floorY);
      const step = fastClock ? scale : 1;
      this.misses += step;
      this.blind += step;
      if (stepped.y >= floorBand) {
        this.coasting = false;
        this.coastUntil = 0;
        this.vx = 0;
        this.vy = 0;
      } else {
        this.vx = stepped.vx;
        this.vy = stepped.vy;
        this.prior = { x: stepped.x, y: stepped.y };
        this.coasting = true;
        coastPoint = { x: stepped.x, y: stepped.y };
      }
    } else {
      this.coasting = false;
      const step = fastClock ? scale : 1;
      this.misses += step;
      this.blind += step;
      if (this.misses > 25) {
        this.prior = null;
        this.vx = 0;
        this.vy = 0;
        this.coastUntil = 0;
      } else if (fastClock) {
        const keep = decayKeep(0.85, scale);
        this.vx *= keep;
        this.vy *= keep;
      } else {
        this.vx *= 0.85;
        this.vy *= 0.85;
      }
    }

    const travel = Math.hypot(this.vx, this.vy);
    if (fastClock) {
      this.recentSpeed = Math.max(travel, this.recentSpeed * decayKeep(0.82, scale));
      this.calmFrames = travel < 1.4 ? this.calmFrames + scale : 0;
    } else {
      this.recentSpeed = Math.max(travel, this.recentSpeed * 0.82);
      this.calmFrames = travel < 1.4 ? this.calmFrames + 1 : 0;
    }

    this.detector.setOptions(
      fastClock
        ? {
            minAmplitudePx: settings.minAmplitudePx,
            cooldownMs: settings.cooldownMs,
            smoothAlpha: sampleAlpha(0.5, scale),
          }
        : {
            minAmplitudePx: settings.minAmplitudePx,
            cooldownMs: settings.cooldownMs,
          },
    );
    const signal = hit ? (this.axis === "y" ? hit.y : hit.x) : null;
    const sample = this.detector.push(now, signal);
    if (sample.bounce && settings.counting) this.els.onBounce();

    if (stageW < 2 || stageH < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bitmapW = Math.round(stageW * dpr);
    const bitmapH = Math.round(stageH * dpr);
    if (overlay.width !== bitmapW || overlay.height !== bitmapH) {
      overlay.width = bitmapW;
      overlay.height = bitmapH;
    }
    const ctx = overlay.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stageW, stageH);

    const transform = coverTransform(oriented.width, oriented.height, stageW, stageH);
    this.view = { transform, stageW, stageH, mirrored: settings.mirrored };
    ctx.fillStyle = "#10241c";
    ctx.fillRect(0, 0, stageW, stageH);
    drawOrientedCover(
      ctx,
      source.image,
      source.width,
      source.height,
      rotation,
      stageW,
      stageH,
      settings.mirrored,
    );

    const tracked = hit ?? (coastPoint ? { x: coastPoint.x, y: coastPoint.y, radius: this.lastRadius } : null);
    let point: { x: number; y: number } | null = null;
    if (tracked) {
      point = sourceToDisplay(
        (tracked.x / pw) * oriented.width,
        (tracked.y / ph) * oriented.height,
        transform,
        settings.mirrored,
        stageW,
      );
    }

    this.trace.push({
      t: now,
      x: point?.x ?? Number.NaN,
      y: point?.y ?? Number.NaN,
      signal: hit ? sample.smoothY : null,
      bounce: sample.bounce && settings.counting,
    });
    const cutoff = now - 2500;
    if (this.trace.length > 160) this.trace = this.trace.filter((p) => p.t >= cutoff);

    if (settings.debug) {
      drawTrace(ctx, this.trace, now);
      const debug = this.els.getDebug();
      if (debug.mask) paintMask(debug.mask, this.tracker.mask, pw, ph);
      if (debug.spark) paintSpark(debug.spark, this.trace);
    }

    const radius =
      tracked && point ? tracked.radius * (oriented.height / ph) * transform.scale : 0;
    if (tracked && point) drawReticle(ctx, point.x, point.y, radius);
    this.els.onBall(
      tracked && point
        ? { x: point.x, y: point.y, r: radius, coasting: this.coasting && !hit }
        : null,
      stageW,
      stageH,
      now,
    );
    if (this.tapMark && now < this.tapMark.until) {
      drawTapFeedback(ctx, this.tapMark.x, this.tapMark.y, this.tapMark.color);
    } else if (this.tapMark) {
      this.tapMark = null;
    }

    this.frames += 1;
    if (this.fpsStamp === 0) this.fpsStamp = now;
    if (now - this.fpsStamp >= 500) {
      this.fps = (this.frames * 1000) / (now - this.fpsStamp);
      this.frames = 0;
      this.fpsStamp = now;
    }

    const found = hit != null;
    if (found !== this.lastFound || now - this.lastHud > 250) {
      this.lastFound = found;
      this.lastHud = now;
      this.els.onHud({
        fps: this.fps,
        found,
        x: hit?.x ?? 0,
        y: hit?.y ?? 0,
        radius: hit?.radius ?? 0,
        area: hit?.area ?? 0,
        phase: sample.phase,
        velocity: sample.velocity,
        axis: this.axis,
        coasting: this.coasting,
      });
    }
  }

  sampleAt(
    displayX: number,
    displayY: number,
  ): { color: ColorTarget; x: number; y: number } | null {
    const image = this.lastImage;
    const view = this.view;
    if (!image || !view || this.sourceSize.width < 2) return null;
    const src = displayToSource(displayX, displayY, view.transform, view.mirrored, view.stageW);
    if (
      src.x < 0 ||
      src.y < 0 ||
      src.x >= this.sourceSize.width ||
      src.y >= this.sourceSize.height
    ) {
      return null;
    }
    const px = (src.x / this.sourceSize.width) * image.width;
    const py = (src.y / this.sourceSize.height) * image.height;
    const color = sampleColor(image.data, image.width, image.height, px, py, 6);
    if (!color) return null;
    return { color, x: px, y: py };
  }
}

function drawOriented(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  rotation: BufferRotation,
  destW: number,
  destH: number,
) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, destW, destH);
  if (rotation === 0) {
    ctx.drawImage(image, 0, 0, destW, destH);
    return;
  }
  ctx.save();
  if (rotation === 90) {
    ctx.translate(destW, 0);
    ctx.rotate(Math.PI / 2);
  } else {
    ctx.translate(0, destH);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.drawImage(image, 0, 0, destH, destW);
  ctx.restore();
}

function drawOrientedCover(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  bufferW: number,
  bufferH: number,
  rotation: BufferRotation,
  stageW: number,
  stageH: number,
  mirrored: boolean,
) {
  const oriented = orientedSize(bufferW, bufferH, rotation);
  const transform = coverTransform(oriented.width, oriented.height, stageW, stageH);
  const dw = oriented.width * transform.scale;
  const dh = oriented.height * transform.scale;
  ctx.save();
  if (mirrored) {
    ctx.translate(stageW, 0);
    ctx.scale(-1, 1);
  }
  if (rotation === 0) {
    ctx.drawImage(image, transform.offsetX, transform.offsetY, dw, dh);
  } else if (rotation === 90) {
    ctx.translate(transform.offsetX + dw, transform.offsetY);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(image, 0, 0, dh, dw);
  } else {
    ctx.translate(transform.offsetX, transform.offsetY + dh);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(image, 0, 0, dh, dw);
  }
  ctx.restore();
}

function drawTapFeedback(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string | null,
) {
  ctx.save();
  ctx.lineWidth = 4;
  ctx.strokeStyle = color ?? "#ff5a6a";
  ctx.beginPath();
  ctx.arc(x, y, 28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 10, 0, Math.PI * 2);
  ctx.fillStyle = color ?? "rgba(255,255,255,0.85)";
  ctx.fill();
  ctx.restore();
}

function drawReticle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  const r = Math.max(radius, 18);
  ctx.save();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#c6f54a";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#ff6a1a";
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTrace(ctx: CanvasRenderingContext2D, points: TracePoint[], now: number) {
  const recent = points.filter((p) => now - p.t < 2000 && Number.isFinite(p.x));
  if (recent.length < 2) return;
  ctx.save();
  ctx.beginPath();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(198, 245, 74, 0.9)";
  ctx.lineJoin = "round";
  const first = recent[0];
  if (!first) {
    ctx.restore();
    return;
  }
  ctx.moveTo(first.x, first.y);
  for (const point of recent) ctx.lineTo(point.x, point.y);
  ctx.stroke();
  for (const point of recent) {
    if (!point.bounce) continue;
    ctx.fillStyle = "#ffc53d";
    ctx.beginPath();
    ctx.arc(point.x, point.y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#1c1410";
    ctx.stroke();
  }
  ctx.restore();
}

function paintMask(canvas: HTMLCanvasElement, mask: Uint8Array, width: number, height: number) {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const image = ctx.createImageData(width, height);
  for (let i = 0; i < mask.length; i++) {
    const o = i * 4;
    const value = mask[i];
    image.data[o + 3] = 255;
    if (value === 2) {
      image.data[o] = 198;
      image.data[o + 1] = 245;
      image.data[o + 2] = 74;
    } else if (value === 1) {
      image.data[o] = 255;
      image.data[o + 1] = 140;
      image.data[o + 2] = 40;
    } else {
      image.data[o] = 16;
      image.data[o + 1] = 24;
      image.data[o + 2] = 22;
    }
  }
  ctx.putImageData(image, 0, 0);
}

function paintSpark(canvas: HTMLCanvasElement, points: TracePoint[]) {
  const width = canvas.width || 280;
  const height = canvas.height || 88;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#14201c";
  ctx.fillRect(0, 0, width, height);
  const signals = points.map((p) => p.signal).filter((y): y is number => y != null);
  if (signals.length < 2) return;
  let min = signals[0] ?? 0;
  let max = min;
  for (const y of signals) {
    if (y < min) min = y;
    if (y > max) max = y;
  }
  const span = Math.max(8, max - min);
  ctx.beginPath();
  ctx.strokeStyle = "#c6f54a";
  ctx.lineWidth = 2;
  let started = false;
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (!point || point.signal == null) {
      started = false;
      continue;
    }
    const x = (i / Math.max(1, points.length - 1)) * (width - 8) + 4;
    const y = 4 + ((point.signal - min) / span) * (height - 8);
    if (!started) {
      ctx.moveTo(x, y);
      started = true;
    } else ctx.lineTo(x, y);
  }
  ctx.stroke();
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (!point?.bounce || point.signal == null) continue;
    const x = (i / Math.max(1, points.length - 1)) * (width - 8) + 4;
    const y = 4 + ((point.signal - min) / span) * (height - 8);
    ctx.fillStyle = "#ffc53d";
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}
