/**
 * The tracker was tuned at one camera frame ≈ 1/30s. Higher rates pass a
 * scale of (dt / that frame) so the same real-world motion keeps the same
 * thresholds. A scale of 1 is the original per-frame math.
 */

export const NOMINAL_FPS = 30;
export const NOMINAL_FRAME_MS = 1000 / NOMINAL_FPS;

/** Phones in this drill. 120 is a real slow-motion mode; above that is not useful here. */
export const FPS_MIN = 15;
export const FPS_MAX = 120;

/** What /dribble asks the camera for when `fps` is missing or unusable. */
export const DEFAULT_FPS = 60;

/**
 * `?fps=` on /dribble. Missing or unusable values return null so the readout
 * can stay quiet. The camera still asks for {@link DEFAULT_FPS} in that case.
 */
export function parseFpsQuery(search: string): number | null {
  const raw = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("fps");
  if (raw == null || raw.trim() === "") return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  return clampFps(value);
}

/** Rate to request. No `fps` query is 60. `?fps=30` opts out. */
export function requestedFps(search: string): number {
  return parseFpsQuery(search) ?? DEFAULT_FPS;
}

export function clampFps(value: number): number {
  return Math.min(FPS_MAX, Math.max(FPS_MIN, value));
}

/** How many tuned frames fit in this gap. Exactly 1 at 30fps, 0.5 at 60fps. */
export function frameScale(dtMs: number): number {
  if (!Number.isFinite(dtMs) || dtMs <= 0) return 1;
  const scale = dtMs / NOMINAL_FRAME_MS;
  return Math.min(4, Math.max(1 / 8, scale));
}

/** Displacement since the last frame, written as pixels per tuned frame. */
export function perNominalFrame(deltaPx: number, scale: number): number {
  if (scale === 1) return deltaPx;
  return deltaPx / scale;
}

/** `previous * keep` after `scale` tuned frames. `keep` itself when scale is 1. */
export function decayKeep(keep: number, scale: number): number {
  if (scale === 1) return keep;
  return Math.pow(keep, scale);
}

/** `previous * keep + sample * (1 - keep)`, over `scale` tuned frames. */
export function ema(previous: number, sample: number, keep: number, scale: number): number {
  const kept = decayKeep(keep, scale);
  return previous * kept + sample * (1 - kept);
}

/**
 * Weight of the new sample for a smoother that used `perFrame` at 30fps.
 * One tuned frame returns `perFrame` exactly.
 */
export function sampleAlpha(perFrame: number, scale: number): number {
  if (scale === 1) return perFrame;
  return 1 - Math.pow(1 - perFrame, scale);
}

/** Motion cell blend. At one tuned frame this is `previous * 0.45 + delta`. */
export function blendMotion(previous: number, delta: number, scale: number): number {
  if (scale === 1) return previous * 0.45 + delta;
  const keep = Math.pow(0.45, scale);
  const perFrame = delta / scale;
  return previous * keep + perFrame * ((1 - keep) / (1 - 0.45));
}
