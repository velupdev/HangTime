import { isSkinPixel, rgbToHsv, type ColorTarget } from "./color.ts";

/** How long a steady ball has to sit in the circle. Kept under two seconds end to end. */
export const CALIBRATE_HOLD_MS = 800;

/**
 * Circle center, as a fraction of the stage. It sits in the open video,
 * above the bottom controls. The diameter comes from the camera.
 */
export const CALIBRATE_CIRCLE = { cx: 0.5, cy: 0.4 };

/** A men's basketball is about 24 cm across. */
export const BALL_DIAMETER_M = 0.24;
/** Where someone stands to dribble in front of a phone. */
export const DRIBBLE_DISTANCE_M = 7 * 0.3048;
/** Typical phone main-camera horizontal field of view. */
export const PHONE_HFOV_DEG = 67;

/** How much of the picture width a ball fills at dribble distance. */
export function ballWidthFraction(
  fovDeg = PHONE_HFOV_DEG,
  distanceM = DRIBBLE_DISTANCE_M,
  diameterM = BALL_DIAMETER_M,
): number {
  const angle = 2 * Math.atan(diameterM / 2 / distanceM);
  const fov = (fovDeg * Math.PI) / 180;
  return angle / fov;
}

/** Circle diameter in stage pixels. A bit larger than the ball, still easy to see. */
export function calibrateDiameterPx(stageW: number, stageH: number): number {
  const raw = stageW * ballWidthFraction() * 1.45;
  const minPx = 72;
  const maxPx = Math.min(stageW, stageH) * 0.3;
  return Math.min(maxPx, Math.max(minPx, raw));
}

export function calibrateDiameterFraction(stageW: number, stageH: number): number {
  if (stageW <= 0) return 0.12;
  return calibrateDiameterPx(stageW, stageH) / stageW;
}

export class CalibrateHold {
  private started: number | null = null;
  private seen: number | null = null;
  readonly holdMs: number;
  readonly gapMs: number;

  constructor(holdMs = CALIBRATE_HOLD_MS, gapMs = 180) {
    this.holdMs = holdMs;
    this.gapMs = gapMs;
  }

  reset() {
    this.started = null;
    this.seen = null;
  }

  push(present: boolean, now: number): { progress: number; done: boolean } {
    if (!present) {
      if (this.seen == null || now - this.seen > this.gapMs) {
        this.started = null;
        this.seen = null;
        return { progress: 0, done: false };
      }
      const progress =
        this.started == null ? 0 : Math.min(1, (this.seen - this.started) / this.holdMs);
      return { progress, done: false };
    }
    if (this.started == null || this.seen == null || now - this.seen > this.gapMs) {
      this.started = now;
    }
    this.seen = now;
    const progress = Math.min(1, (now - (this.started ?? now)) / this.holdMs);
    return { progress, done: progress >= 1 };
  }
}

export type RegionSample = {
  area: number;
  cx: number;
  cy: number;
  radius: number;
  target: ColorTarget;
  hueSpread: number;
  satSpread: number;
  valSpread: number;
};

/** Orange basketball pixels. Red shoes (hue under 8°) and skin are left out. */
export function plausibleBallPixel(h: number, s: number, v: number): boolean {
  if (h < 8 || h > 42) return false;
  if (s < 0.42 || v < 0.2 || v >= 0.97) return false;
  if (isSkinPixel({ h, s, v })) return false;
  return true;
}

function inEllipse(
  x: number,
  y: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): boolean {
  if (rx <= 0 || ry <= 0) return false;
  const dx = (x - cx) / rx;
  const dy = (y - cy) / ry;
  return dx * dx + dy * dy <= 1;
}

/**
 * Looks for a ball mostly inside the circle. Color comes from the blob's
 * inner core only, so a hand or a sleeve around it does not set the range.
 */
export function sampleBallInRect(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  rect: { x: number; y: number; w: number; h: number },
): RegionSample | null {
  const cx0 = rect.x + rect.w / 2;
  const cy0 = rect.y + rect.h / 2;
  const rx = rect.w / 2;
  const ry = rect.h / 2;
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(width - 1, Math.ceil(rect.x + rect.w));
  const y1 = Math.min(height - 1, Math.ceil(rect.y + rect.h));
  if (x1 <= x0 || y1 <= y0) return null;
  let area = 0;
  let sumX = 0;
  let sumY = 0;
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!inEllipse(x, y, cx0, cy0, rx, ry)) continue;
      const o = (y * width + x) * 4;
      const hsv = rgbToHsv(data[o] ?? 0, data[o + 1] ?? 0, data[o + 2] ?? 0);
      if (!plausibleBallPixel(hsv.h, hsv.s, hsv.v)) continue;
      area += 1;
      sumX += x;
      sumY += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const circleArea = Math.PI * rx * ry;
  if (area < 40 || area < circleArea * 0.4) return null;
  const cx = sumX / area;
  const cy = sumY / area;
  if (!inEllipse(cx, cy, cx0, cy0, rx, ry)) return null;
  const radius = (maxX - minX + maxY - minY + 2) / 4;
  const core = radius * 0.6;
  const hues: number[] = [];
  const sats: number[] = [];
  const vals: number[] = [];
  const core2 = core * core;
  for (let y = Math.max(0, Math.floor(cy - core)); y <= Math.min(height - 1, Math.ceil(cy + core)); y++) {
    for (let x = Math.max(0, Math.floor(cx - core)); x <= Math.min(width - 1, Math.ceil(cx + core)); x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > core2) continue;
      const o = (y * width + x) * 4;
      const hsv = rgbToHsv(data[o] ?? 0, data[o + 1] ?? 0, data[o + 2] ?? 0);
      if (hsv.v < 0.18 || hsv.v >= 0.93) continue;
      if (hsv.s < 0.35) continue;
      if (isSkinPixel(hsv)) continue;
      if (hsv.h < 8 || hsv.h > 42) continue;
      hues.push(hsv.h);
      sats.push(hsv.s);
      vals.push(hsv.v);
    }
  }
  if (hues.length < 8) return null;
  return {
    area,
    cx,
    cy,
    radius,
    target: { h: circularMean(hues), s: median(sats), v: median(vals) },
    hueSpread: hueSpread(hues),
    satSpread: percentileSpread(sats),
    valSpread: percentileSpread(vals),
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

function circularMean(hues: number[]): number {
  let sumSin = 0;
  let sumCos = 0;
  for (const hue of hues) {
    const rad = (hue * Math.PI) / 180;
    sumSin += Math.sin(rad);
    sumCos += Math.cos(rad);
  }
  let h = (Math.atan2(sumSin, sumCos) * 180) / Math.PI;
  if (h < 0) h += 360;
  return h;
}

function hueSpread(hues: number[]): number {
  const center = circularMean(hues);
  const distances = hues.map((hue) => {
    const d = Math.abs(hue - center) % 360;
    return d > 180 ? 360 - d : d;
  });
  distances.sort((a, b) => a - b);
  return distances[Math.floor(distances.length * 0.8)] ?? 0;
}

function percentileSpread(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))] ?? 0;
  return at(0.75) - at(0.25);
}
