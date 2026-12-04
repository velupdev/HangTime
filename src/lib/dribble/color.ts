/** Orange-ball color match. Hue is degrees (0–360). Saturation and value are 0–1. */

export type Hsv = { h: number; s: number; v: number };
export type Rgb = { r: number; g: number; b: number };

export type ColorTarget = { h: number; s: number; v: number };

export type ColorTolerance = {
  /** How far the hue may drift, in degrees. */
  hue: number;
  /** How far saturation may fall below the target. */
  sat: number;
  /** How far brightness may fall below the target. */
  val: number;
};

/** A typical indoor orange basketball. Tap-to-calibrate replaces this. */
export const ORANGE_BALL: ColorTarget = { h: 22, s: 0.82, v: 0.92 };

/**
 * 0 is strict, 1 is loose. This only widens saturation and brightness.
 * Hue stays under 10° so a red shoe cannot match an orange ball.
 */
export const DEFAULT_TOLERANCE_LEVEL = 0.45;
/** Hue window never reaches a red shoe. */
export const MAX_HUE_TOLERANCE = 9;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function rgbToHsv(r: number, g: number, b: number): Hsv {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  let h = 0;
  if (delta !== 0) {
    if (max === rn) h = ((gn - bn) / delta) % 6;
    else if (max === gn) h = (bn - rn) / delta + 2;
    else h = (rn - gn) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : delta / max, v: max };
}

export function hsvToRgb(h: number, s: number, v: number): Rgb {
  const c = v * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) {
    r = c;
    g = x;
  } else if (hp < 2) {
    r = x;
    g = c;
  } else if (hp < 3) {
    g = c;
    b = x;
  } else if (hp < 4) {
    g = x;
    b = c;
  } else if (hp < 5) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const m = v - c;
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

export function cssColor(target: ColorTarget): string {
  const { r, g, b } = hsvToRgb(target.h, target.s, target.v);
  return `rgb(${r} ${g} ${b})`;
}

export function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export function toleranceFromLevel(level: number): ColorTolerance {
  const t = clamp(level, 0, 1);
  // Hue stays tight. Saturation and brightness may fall a long way in shadow.
  return {
    hue: Math.min(MAX_HUE_TOLERANCE, 5 + t * 4),
    sat: 0.18 + t * 0.36,
    val: 0.28 + t * 0.4,
  };
}

const SKIN_HUE = 18;
const BALL_HUE = 22;
const SKIN_SAT = 0.45;
const BALL_SAT = 0.8;

/** Warm and not as saturated as a basketball, including orange-ish skin. */
export function isSkinPixel(hsv: Hsv): boolean {
  const warm = hsv.h <= 46 || hsv.h >= 345;
  return warm && hsv.s >= 0.1 && hsv.s <= 0.64 && hsv.v >= 0.22 && hsv.v <= 0.96;
}

export function looksLikeSkin(hsv: Hsv): boolean {
  return isSkinPixel(hsv);
}

/**
 * A tap is skin when it is closer to a typical face than to a basketball.
 * Orange-ish skin stays on the skin side of that line.
 */
export function sampleIsSkin(sample: ColorTarget): boolean {
  if (!isSkinPixel(sample) && sample.s >= 0.62) return false;
  return (
    colorDistance(sample, SKIN_HUE, SKIN_SAT) + 0.02 < colorDistance(sample, BALL_HUE, BALL_SAT)
  );
}

function colorDistance(sample: ColorTarget, hue: number, sat: number): number {
  return hueDistance(sample.h, hue) / 50 + Math.abs(sample.s - sat) * 1.6;
}

/**
 * Hue stays in a tight band around the ball. Saturation and brightness may
 * fall a long way, so a shadowed, motion-blurred ball still matches.
 * A red shoe and a gray floor do not.
 */
export function matchesHsv(
  hsv: Hsv,
  target: ColorTarget,
  tol: ColorTolerance,
  relax = false,
): boolean {
  if (hueDistance(hsv.h, target.h) > tol.hue) return false;
  if (hsv.s < (relax ? 0.16 : 0.22)) return false;
  if (hsv.s > target.s + tol.sat + 0.28) return false;
  if (hsv.v < (relax ? 0.05 : 0.08)) return false;
  // A bright, washed hand is skin. A dark orange ball is not.
  if (
    !sampleIsSkin(target) &&
    hsv.v > 0.5 &&
    isSkinPixel(hsv) &&
    hsv.s < Math.min(0.5, target.s - 0.18)
  ) {
    return false;
  }
  return true;
}

function wrapHue(hue: number): number {
  const spun = hue % 360;
  return spun < 0 ? spun + 360 : spun;
}

function signedHueDelta(from: number, to: number): number {
  let delta = (to - from) % 360;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return delta;
}

/**
 * Nudge the working color toward a confident moving ball. Hue cannot leave
 * the calibrated hue. Brightness can fall for the floor shadow, not rise
 * toward a close-up lamp.
 */
export function adaptBallColor(
  anchor: ColorTarget,
  current: ColorTarget,
  sample: ColorTarget,
  moving: boolean,
  scale = 1,
): ColorTarget {
  if (!moving) return current;
  const maxHue = 4;
  const hueStep = scale === 1 ? 0.15 : 1 - Math.pow(1 - 0.15, scale);
  const toneStep = scale === 1 ? 0.12 : 1 - Math.pow(1 - 0.12, scale);
  let hue = wrapHue(current.h + signedHueDelta(current.h, sample.h) * hueStep);
  const fromAnchor = signedHueDelta(anchor.h, hue);
  if (fromAnchor > maxHue) hue = wrapHue(anchor.h + maxHue);
  if (fromAnchor < -maxHue) hue = wrapHue(anchor.h - maxHue);
  return {
    h: hue,
    s: clamp(current.s + (sample.s - current.s) * toneStep, 0.15, anchor.s + 0.08),
    v: clamp(current.v + (sample.v - current.v) * toneStep, 0.08, anchor.v + 0.06),
  };
}

export function matchesRgb(
  r: number,
  g: number,
  b: number,
  target: ColorTarget,
  tol: ColorTolerance,
  relax = false,
): boolean {
  return matchesHsv(rgbToHsv(r, g, b), target, tol, relax);
}

/**
 * Average the colorful pixels around a tap. Returns null when the spot is too
 * dark or too gray to be a ball — the caller should ask for another tap.
 */
export function sampleColor(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  radius: number,
): ColorTarget | null {
  const cx = Math.round(x);
  const cy = Math.round(y);
  const r2 = radius * radius;
  const hues: number[] = [];
  const sats: number[] = [];
  const vals: number[] = [];
  const y0 = Math.max(0, cy - radius);
  const y1 = Math.min(height - 1, cy + radius);
  const x0 = Math.max(0, cx - radius);
  const x1 = Math.min(width - 1, cx + radius);
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const dx = px - cx;
      const dy = py - cy;
      if (dx * dx + dy * dy > r2) continue;
      const o = (py * width + px) * 4;
      const hsv = rgbToHsv(data[o] ?? 0, data[o + 1] ?? 0, data[o + 2] ?? 0);
      if (hsv.v < 0.15) continue;
      // Overhead lights blow out a few pixels. Leave those out of the sample.
      if (hsv.v >= 0.97 || (hsv.v >= 0.93 && hsv.s < 0.28)) continue;
      hues.push(hsv.h);
      sats.push(hsv.s);
      vals.push(hsv.v);
    }
  }
  if (hues.length < 6) return null;
  const s = median(sats);
  const v = median(vals);
  if (s < 0.22) return null;
  return { h: circularMean(hues), s, v };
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
