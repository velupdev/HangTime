import { describe, expect, it } from "./expect-shim.ts";
import { hsvToRgb, ORANGE_BALL, toleranceFromLevel } from "./color.ts";
import { CALIBRATED_SIZE_FLOOR, ColorTracker, type TrackParams } from "./tracker.ts";

const orange = hsvToRgb(ORANGE_BALL.h, ORANGE_BALL.s, ORANGE_BALL.v);

function blank(width: number, height: number, rgb: [number, number, number]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = rgb[0];
    data[i * 4 + 1] = rgb[1];
    data[i * 4 + 2] = rgb[2];
    data[i * 4 + 3] = 255;
  }
  return data;
}

function disc(
  data: Uint8ClampedArray,
  width: number,
  cx: number,
  cy: number,
  radius: number,
  rgb: [number, number, number],
) {
  const r2 = radius * radius;
  const height = data.length / 4 / width;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > r2) continue;
      const o = (y * width + x) * 4;
      data[o] = rgb[0];
      data[o + 1] = rgb[1];
      data[o + 2] = rgb[2];
    }
  }
}

/** Down to the floor and back up, one sample per camera frame. */
function bouncePath(step: number): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  for (let y = 40; y <= 160; y += step) points.push({ x: 96, y });
  for (let y = 160 - step; y >= 40; y -= step) points.push({ x: 96, y });
  return points;
}

/**
 * Follows the ball the way a drill frame does: the last hit is the prior,
 * and a fast drop uses the same size and motion gates as the live tracker.
 */
function follow(step: number, frameScale?: number) {
  const tracker = new ColorTracker();
  const width = 192;
  const height = 240;
  const radius = 12;
  let prior: { x: number; y: number } | null = null;
  let area = 0;
  let prevY = 40;
  const misses: number[] = [];
  bouncePath(step).forEach((point, index) => {
    const data = blank(width, height, [28, 36, 32]);
    disc(data, width, point.x, point.y, radius, [orange.r, orange.g, orange.b]);
    const dropping = point.y - prevY > 3;
    const fast = Math.abs(point.y - prevY) > 3;
    const params: TrackParams = {
      target: ORANGE_BALL,
      tolerance: toleranceFromLevel(0.45),
      minArea: area > 0 ? Math.max(30, area * 0.5) : 36,
      maxAreaRatio: 0.28,
      prior,
      anchor: dropping ? null : prior,
      gatePx: prior ? 40 : 0,
      areaHint: area > 0 ? area : null,
      blur: fast,
      requireMotion: dropping,
      sizeFloor: dropping ? 0.5 : undefined,
      sizeCeil: dropping ? 1.8 : undefined,
      frameScale,
    };
    const hit = tracker.find(data, width, height, params);
    if (!hit) misses.push(index);
    else {
      prior = { x: hit.x, y: hit.y };
      area = hit.area;
      const off = Math.hypot(hit.x - point.x, hit.y - point.y);
      if (off > 10) misses.push(index);
    }
    prevY = point.y;
  });
  return misses;
}

describe("calibrated size versus the bouncing ball", () => {
  it("keeps a smaller ball when the calibration snapshot is several times larger", () => {
    const tracker = new ColorTracker();
    const width = 160;
    const height = 120;
    const data = blank(width, height, [28, 36, 32]);
    disc(data, width, 80, 60, 11, [orange.r, orange.g, orange.b]);
    const first = tracker.find(data, width, height, {
      target: ORANGE_BALL,
      tolerance: toleranceFromLevel(0.45),
      minArea: 20,
      maxAreaRatio: 0.28,
      prior: { x: 80, y: 60 },
      gatePx: 40,
    });
    expect(first).not.toBeNull();
    const calibrated = (first?.area ?? 0) * 4;
    const loose = tracker.find(data, width, height, {
      target: ORANGE_BALL,
      tolerance: toleranceFromLevel(0.45),
      minArea: Math.max(30, calibrated * CALIBRATED_SIZE_FLOOR),
      maxAreaRatio: 0.28,
      prior: { x: 80, y: 60 },
      gatePx: 40,
      areaHint: calibrated,
      sizeFloor: CALIBRATED_SIZE_FLOOR,
    });
    expect(loose).not.toBeNull();
    const strict = new ColorTracker().find(data, width, height, {
      target: ORANGE_BALL,
      tolerance: toleranceFromLevel(0.45),
      minArea: Math.max(30, calibrated * 0.5),
      maxAreaRatio: 0.28,
      prior: { x: 80, y: 60 },
      gatePx: 40,
      areaHint: calibrated,
      sizeFloor: 0.5,
    });
    expect(strict).toBeNull();
  });
});

describe("ball lock through a bounce", () => {
  it("keeps the orange ball on the default frame step", () => {
    expect(follow(8)).toEqual([]);
  });

  it("keeps the orange ball when frames arrive twice as often", () => {
    expect(follow(4, 0.5)).toEqual([]);
  });
});
