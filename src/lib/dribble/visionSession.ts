import { AxisPicker, type MotionAxis } from "./axisPicker.ts";
import { BounceDetector, type BouncePhase } from "./bounceDetector.ts";
import { sampleColor, sampleIsSkin, toleranceFromLevel, type ColorTarget } from "./color.ts";
import { fuseBallTrack, type AiBall } from "./hybrid.ts";
import type { BallAi } from "./ball-ai.ts";
import {
  coverTransform,
  displayToSource,
  orientedSize,
  rotationToUpright,
  sourceToDisplay,
  type BufferRotation,
  type CoverTransform,
} from "./geometry.ts";
import { ColorTracker } from "./tracker.ts";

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
};

export type VisionSettings = {
  target: ColorTarget;
  toleranceLevel: number;
  minAmplitudePx: number;
  cooldownMs: number;
  counting: boolean;
  debug: boolean;
  mirrored: boolean;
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
  private adapted: ColorTarget | null = null;
  private ballAi: BallAi | null = null;
  private aiStarted = false;
  private aiBusy = false;
  private lastAi = 0;
  private lastRadius = 12;
  private misses = 0;
  private axis: MotionAxis = "y";
  private trace: TracePoint[] = [];
  private lastMediaTime = -1;
  private frames = 0;
  private fpsStamp = 0;
  private fps = 0;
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
      ball: { x: number; y: number; r: number } | null,
      stageW: number,
      stageH: number,
      now: number,
    ) => void;
    onAdaptColor?: (color: ColorTarget) => void;
  };

  constructor(els: {
    getOverlay: () => HTMLCanvasElement | null;
    getSettings: () => VisionSettings;
    getDebug: () => DebugSurfaces;
    onBounce: () => void;
    onHud: (hud: HudSnapshot) => void;
    onFrame: (now: number) => void;
    onBall: (
      ball: { x: number; y: number; r: number } | null,
      stageW: number,
      stageH: number,
      now: number,
    ) => void;
    onAdaptColor?: (color: ColorTarget) => void;
  }) {
    this.els = els;
    this.processCtx = this.process.getContext("2d", { willReadFrequently: true });
    this.kickAi();
  }

  private kickAi() {
    if (this.aiStarted || typeof window === "undefined") return;
    this.aiStarted = true;
    void import("./ball-ai.ts")
      .then((mod) => mod.createBallAi())
      .then((ai) => {
        this.ballAi = ai;
      })
      .catch(() => {
        this.ballAi = null;
      });
  }

  private applyAi(ball: AiBall | null) {
    const decision = fuseBallTrack({
      ai: ball,
      color: this.prior,
      locked: this.prior != null && this.misses < 8,
    });
    if (decision.snap) {
      this.prior = { x: decision.snap.x, y: decision.snap.y };
      this.lastRadius = Math.max(8, decision.snap.radius);
      this.vx = 0;
      this.vy = 0;
      this.misses = 0;
    }
    if (!decision.adaptColor || !ball || !this.lastImage) return;
    const color = sampleColor(
      this.lastImage.data,
      this.lastImage.width,
      this.lastImage.height,
      ball.cx,
      ball.cy,
      Math.max(4, ball.radius * 0.45),
    );
    if (!color || sampleIsSkin(color)) return;
    const previous = this.adapted;
    this.adapted = color;
    const shifted =
      !previous ||
      Math.abs(previous.h - color.h) > 2 ||
      Math.abs(previous.s - color.s) > 0.04 ||
      Math.abs(previous.v - color.v) > 0.04;
    if (shifted) this.els.onAdaptColor?.(color);
  }

  /** Drop the color lock and the in-progress bounce, but keep the score. */
  resetLock() {
    this.prior = null;
    this.adapted = null;
    this.vx = 0;
    this.vy = 0;
    this.misses = 0;
    this.lastArea = 0;
    this.detector.reset();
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

  resetMotion() {
    this.resetLock();
    this.axisPicker.reset();
    this.axis = "y";
    this.trace = [];
    this.lastMediaTime = -1;
  }

  tick(now: number, source: FrameSource | null) {
    this.els.onFrame(now);
    const overlay = this.els.getOverlay();
    const ctx2d = this.processCtx;
    if (!source || !overlay || !ctx2d) return;
    if (source.width < 2 || source.height < 2) return;

    if (source.image instanceof HTMLVideoElement) {
      if (source.image.currentTime === this.lastMediaTime) return;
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
    if (this.ballAi && !this.aiBusy && (now - this.lastAi > 130 || !this.prior)) {
      this.aiBusy = true;
      this.lastAi = now;
      const canvas = this.process;
      void Promise.resolve()
        .then(() => {
          try {
            return this.ballAi?.detect(canvas) ?? null;
          } catch {
            return null;
          }
        })
        .then((ball) => this.applyAi(ball))
        .finally(() => {
          this.aiBusy = false;
        });
    }
    this.sourceSize = { width: oriented.width, height: oriented.height };

    const diag = Math.hypot(pw, ph);
    const gate = this.prior ? Math.min(Math.max(24, this.lastRadius * 3), diag * 0.22) : 0;
    const speed = Math.hypot(this.vx, this.vy);
    const predicted = this.prior
      ? { x: this.prior.x + this.vx, y: this.prior.y + this.vy }
      : null;
    const hit = this.tracker.find(image.data, pw, ph, {
      target: this.adapted ?? settings.target,
      tolerance: toleranceFromLevel(settings.toleranceLevel),
      minArea: this.lastArea > 0 ? Math.max(30, this.lastArea * 0.35) : 36,
      maxAreaRatio: 0.28,
      prior: predicted,
      anchor: this.prior,
      gatePx: gate,
      areaHint: this.misses < 12 ? this.lastArea : null,
      blur: speed > 2.2,
    });

    if (hit) {
      if (this.prior) {
        const dx = hit.x - this.prior.x;
        const dy = hit.y - this.prior.y;
        this.vx = this.vx * 0.55 + dx * 0.45;
        this.vy = this.vy * 0.55 + dy * 0.45;
      }
      this.misses = 0;
      this.prior = { x: hit.x, y: hit.y };
      this.lastRadius = hit.radius;
      this.lastArea = hit.area;
      const nextAxis = this.axisPicker.push(hit.x, hit.y);
      if (nextAxis !== this.axis) {
        this.axis = nextAxis;
        this.detector.reset();
      }
    } else {
      this.misses += 1;
      // Keep the last spot for a while so a person walking in doesn't become the ball.
      if (this.misses > 25) {
        this.prior = null;
        this.vx = 0;
        this.vy = 0;
        this.lastArea = 0;
      } else {
        this.vx *= 0.85;
        this.vy *= 0.85;
      }
    }

    this.detector.setOptions({
      minAmplitudePx: settings.minAmplitudePx,
      cooldownMs: settings.cooldownMs,
    });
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

    let point: { x: number; y: number } | null = null;
    if (hit) {
      point = sourceToDisplay(
        (hit.x / pw) * oriented.width,
        (hit.y / ph) * oriented.height,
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

    const radius = hit && point ? hit.radius * (oriented.height / ph) * transform.scale : 0;
    if (hit && point) drawReticle(ctx, point.x, point.y, radius);
    this.els.onBall(
      hit && point ? { x: point.x, y: point.y, r: radius } : null,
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
