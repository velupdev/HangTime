import { isSkinPixel, rgbToHsv, type ColorTarget } from "./color.ts";

/** How long the ball has to sit in the circle before we trust the sample. */
export const CALIBRATE_HOLD_MS = 1200;

/**
 * Circle on the camera, in fractions of the stage.
 * It sits where a dribble happens: centered, just above the floor.
 */
export const CALIBRATE_CIRCLE = { cx: 0.5, cy: 0.6, radius: 0.17 };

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

/**
 * One pass over the calibrate circle. Glare and skin are ignored.
 * Returns null when the pixels are not a ball-sized orange blob.
 */
export function sampleBallInRect(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  rect: { x: number; y: number; w: number; h: number },
): RegionSample | null {
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(width - 1, Math.ceil(rect.x + rect.w));
  const y1 = Math.min(height - 1, Math.ceil(rect.y + rect.h));
  if (x1 <= x0 || y1 <= y0) return null;
  const hues: number[] = [];
  const sats: number[] = [];
  const vals: number[] = [];
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  let sumX = 0;
  let sumY = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x - (rect.x + rect.w / 2)) / (rect.w / 2);
      const dy = (y - (rect.y + rect.h / 2)) / (rect.h / 2);
      if (dx * dx + dy * dy > 1) continue;
      const o = (y * width + x) * 4;
      const hsv = rgbToHsv(data[o] ?? 0, data[o + 1] ?? 0, data[o + 2] ?? 0);
      if (!plausibleBallPixel(hsv.h, hsv.s, hsv.v)) continue;
      hues.push(hsv.h);
      sats.push(hsv.s);
      vals.push(hsv.v);
      sumX += x;
      sumY += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const area = hues.length;
  const boxArea = Math.max(1, (x1 - x0) * (y1 - y0));
  if (area < 70 || area > boxArea * 0.72) return null;
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const aspect = bw / Math.max(1, bh);
  if (aspect < 0.55 || aspect > 1.8) return null;
  const fill = area / (bw * bh);
  if (fill < 0.4) return null;
  const cx = sumX / area;
  const cy = sumY / area;
  return {
    area,
    cx,
    cy,
    radius: (bw + bh) / 4,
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
