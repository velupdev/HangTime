/** How long a fast ball may be drawn from physics after the color match drops. */
export const COAST_MS = 180;
/** Pixels per frame squared, downward, in the small tracking image. */
export const COAST_GRAVITY = 0.55;

export type CoastBody = { x: number; y: number; vx: number; vy: number };

/**
 * Step a fast ball forward. Downward speed grows, and a downward hit on the
 * floor line (the bottom of the picture) bounces back up.
 */
export function stepCoast(
  body: CoastBody,
  frames: number,
  floorY: number,
  gravity = COAST_GRAVITY,
): CoastBody {
  let { x, y, vx, vy } = body;
  const steps = Math.max(0, Math.min(12, Math.round(frames)));
  for (let i = 0; i < steps; i++) {
    vy += gravity;
    x += vx;
    y += vy;
    if (y >= floorY && vy > 0) {
      y = floorY;
      vy = -Math.abs(vy) * 0.72;
    }
  }
  return { x, y, vx, vy };
}

/**
 * Advance the coast by `scale` tuned frames (1 at 30fps). One tuned frame
 * matches `stepCoast(..., 1)`.
 */
export function stepCoastFor(body: CoastBody, scale: number, floorY: number): CoastBody {
  if (scale === 1) return stepCoast(body, 1, floorY);
  let { x, y, vx, vy } = body;
  vy += COAST_GRAVITY * scale;
  x += vx * scale;
  y += vy * scale;
  if (y >= floorY && vy > 0) {
    y = floorY;
    vy = -Math.abs(vy) * 0.72;
  }
  return { x, y, vx, vy };
}

/**
 * During a bounce, a blob counts only if it sits on the predicted path,
 * is about the learned ball size, and is actually moving.
 */
export function candidateNearCoast(input: {
  x: number;
  y: number;
  radius: number;
  motion: number;
  predictedX: number;
  predictedY: number;
  protectedRadius: number;
  gate: number;
}): boolean {
  const dist = Math.hypot(input.x - input.predictedX, input.y - input.predictedY);
  if (dist > input.gate) return false;
  if (input.motion < 0.03) return false;
  if (input.protectedRadius > 0) {
    const ratio = input.radius / input.protectedRadius;
    if (ratio < 0.22 || ratio > 3.2) return false;
  }
  return true;
}

/**
 * A coast should give the ring back to a real ball that is low in the picture,
 * even when the predicted bounce has already started back up toward the hand.
 */
export function acceptCoastHandoff(input: {
  x: number;
  y: number;
  radius: number;
  motion: number;
  predictedX: number;
  predictedY: number;
  protectedRadius: number;
  gate: number;
  fallX: number;
  fallY: number;
  floorY: number;
}): boolean {
  if (input.motion < 0.025) return false;
  if (input.protectedRadius > 0) {
    const ratio = input.radius / input.protectedRadius;
    if (ratio < 0.22 || ratio > 3.4) return false;
  }
  const dist = Math.hypot(input.x - input.predictedX, input.y - input.predictedY);
  if (dist <= input.gate * 1.8) return true;
  const low = input.y > input.fallY + 6 && input.y <= input.floorY + 6;
  const onLine = Math.abs(input.x - input.fallX) <= Math.max(input.gate, 32);
  return low && onLine;
}
