import { describe, expect, it } from "./expect-shim.ts";
import {
  hsvToRgb,
  adaptBallColor,
  matchesRgb,
  MAX_HUE_TOLERANCE,
  ORANGE_BALL,
  sampleColor,
  sampleIsSkin,
  toleranceFromLevel,
} from "./color.ts";
import { BallSizeMemory, ColorTracker, type TrackParams } from "./tracker.ts";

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
  const height = data.length / 4 / width;
  const r2 = radius * radius;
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

function params(extra: Partial<TrackParams> = {}): TrackParams {
  return {
    target: ORANGE_BALL,
    tolerance: toleranceFromLevel(0.45),
    minArea: 40,
    maxAreaRatio: 0.4,
    prior: null,
    gatePx: 0,
    ...extra,
  };
}

describe("ColorTracker", () => {
  it("finds the center of an orange ball", () => {
    const data = blank(160, 120, [36, 48, 56]);
    disc(data, 160, 80, 60, 14, [orange.r, orange.g, orange.b]);
    const hit = new ColorTracker().find(data, 160, 120, params());
    expect(hit).not.toBeNull();
    expect(hit?.x).toBeCloseTo(80, 0);
    expect(hit?.y).toBeCloseTo(60, 0);
  });

  it("bridges black seams instead of splitting the ball", () => {
    const data = blank(160, 120, [36, 48, 56]);
    disc(data, 160, 90, 50, 16, [orange.r, orange.g, orange.b]);
    for (let y = 34; y <= 66; y++) {
      const o = (y * 160 + 90) * 4;
      data[o] = 10;
      data[o + 1] = 8;
      data[o + 2] = 8;
    }
    for (let x = 74; x <= 106; x++) {
      const o = (50 * 160 + x) * 4;
      data[o] = 10;
      data[o + 1] = 8;
      data[o + 2] = 8;
    }
    const hit = new ColorTracker().find(data, 160, 120, params());
    expect(hit).not.toBeNull();
    expect(Math.abs((hit?.x ?? 0) - 90)).toBeLessThan(4);
    expect(Math.abs((hit?.y ?? 0) - 50)).toBeLessThan(4);
  });

  it("stays with the blob near the previous lock when a bigger orange thing is in frame", () => {
    const data = blank(160, 120, [36, 48, 56]);
    disc(data, 160, 30, 40, 10, [orange.r, orange.g, orange.b]);
    disc(data, 160, 120, 80, 18, [orange.r, orange.g, orange.b]);
    const hit = new ColorTracker().find(
      data,
      160,
      120,
      params({ prior: { x: 30, y: 40 }, gatePx: 30 }),
    );
    expect(hit).not.toBeNull();
    expect(hit?.x).toBeLessThan(50);
  });

  it("keeps a sampled ball instead of a face or a person", () => {
    const skin: [number, number, number] = [214, 156, 130];
    const data = blank(160, 120, [36, 48, 56]);
    disc(data, 160, 48, 36, 22, skin);
    disc(data, 160, 118, 86, 12, [orange.r, orange.g, orange.b]);
    const hit = new ColorTracker().find(data, 160, 120, params());
    expect(hit).not.toBeNull();
    expect(hit?.x ?? 0).toBeGreaterThan(90);

    const crowded = blank(160, 120, [36, 48, 56]);
    disc(crowded, 160, 28, 90, 11, [orange.r, orange.g, orange.b]);
    disc(crowded, 160, 130, 30, 16, [orange.r, orange.g, orange.b]);
    const stayed = new ColorTracker().find(
      crowded,
      160,
      120,
      params({ prior: { x: 28, y: 90 }, gatePx: 26, areaHint: 380 }),
    );
    expect(stayed).not.toBeNull();
    expect(stayed?.x ?? 999).toBeLessThan(55);
  });

  it("keeps the ball when an orange-ish face is in the frame", () => {
    const skin = hsvToRgb(20, 0.5, 0.74);
    const skinRgb: [number, number, number] = [skin.r, skin.g, skin.b];
    expect(sampleIsSkin({ h: 20, s: 0.5, v: 0.74 })).toBe(true);
    expect(sampleIsSkin(ORANGE_BALL)).toBe(false);
    const data = blank(160, 140, [36, 48, 56]);
    disc(data, 160, 80, 28, 18, skinRgb);
    disc(data, 160, 80, 100, 12, [orange.r, orange.g, orange.b]);
    const hit = new ColorTracker().find(data, 160, 140, params());
    expect(hit).not.toBeNull();
    expect(hit?.y ?? 0).toBeGreaterThan(70);
    const drifted = new ColorTracker().find(
      data,
      160,
      140,
      params({ target: { h: 20, s: 0.5, v: 0.74 } }),
    );
    expect(drifted === null || drifted.y > 70).toBe(true);
  });

  it("returns nothing when the only orange region is a wall", () => {
    const data = blank(80, 60, [orange.r, orange.g, orange.b]);
    const hit = new ColorTracker().find(data, 80, 60, params());
    expect(hit).toBeNull();
  });

  it("follows the moving ball instead of a larger still blob", () => {
    const tracker = new ColorTracker();
    const first = blank(160, 120, [36, 48, 56]);
    disc(first, 160, 30, 60, 16, [orange.r, orange.g, orange.b]);
    disc(first, 160, 120, 60, 9, [orange.r, orange.g, orange.b]);
    tracker.find(first, 160, 120, params());
    const next = blank(160, 120, [36, 48, 56]);
    disc(next, 160, 30, 60, 16, [orange.r, orange.g, orange.b]);
    disc(next, 160, 120, 90, 9, [orange.r, orange.g, orange.b]);
    const hit = tracker.find(next, 160, 120, params());
    expect(hit).not.toBeNull();
    expect(hit?.x ?? 0).toBeGreaterThan(90);
  });

  it("keeps a locked ball that has stopped inside the gate", () => {
    const tracker = new ColorTracker();
    const frame = blank(160, 120, [36, 48, 56]);
    disc(frame, 160, 40, 70, 12, [orange.r, orange.g, orange.b]);
    disc(frame, 160, 120, 40, 14, [orange.r, orange.g, orange.b]);
    const hit = tracker.find(
      frame,
      160,
      120,
      params({ prior: { x: 40, y: 70 }, gatePx: 28 }),
    );
    expect(hit).not.toBeNull();
    expect(hit?.x ?? 99).toBeLessThan(60);
  });

  it("ignores a glare pixel when sampling the ball", () => {
    const data = blank(80, 60, [30, 32, 34]);
    disc(data, 80, 40, 30, 12, [orange.r, orange.g, orange.b]);
    const glare = (40 * 80 + 40) * 4;
    data[glare] = 255;
    data[glare + 1] = 255;
    data[glare + 2] = 255;
    const sampled = sampleColor(data, 80, 60, 40, 30, 6);
    expect(sampled).not.toBeNull();
    expect(sampled?.v ?? 1).toBeLessThan(0.97);
    const tol = toleranceFromLevel(0.45);
    const red = { h: ORANGE_BALL.h + tol.hue + 3, s: 0.8, v: 0.5 };
    expect(matchesRgb(hsvToRgb(red.h, red.s, red.v).r, hsvToRgb(red.h, red.s, red.v).g, hsvToRgb(red.h, red.s, red.v).b, ORANGE_BALL, tol, true)).toBe(false);
    const shadow = hsvToRgb(ORANGE_BALL.h, 0.32, 0.16);
    expect(matchesRgb(shadow.r, shadow.g, shadow.b, ORANGE_BALL, tol, true)).toBe(true);
    const gray = hsvToRgb(ORANGE_BALL.h, 0.08, 0.4);
    expect(matchesRgb(gray.r, gray.g, gray.b, ORANGE_BALL, tol, true)).toBe(false);
  });

  it("samples a tap on the ball and rejects a gray wall", () => {
    const data = blank(80, 60, [210, 206, 200]);
    disc(data, 80, 40, 30, 12, [orange.r, orange.g, orange.b]);
    const sampled = sampleColor(data, 80, 60, 40, 30, 5);
    expect(sampled).not.toBeNull();
    expect(sampled?.h).toBeGreaterThan(10);
    expect(sampled?.h).toBeLessThan(35);
    expect(sampleColor(data, 80, 60, 8, 8, 4)).toBeNull();
    expect(matchesRgb(210, 206, 200, ORANGE_BALL, toleranceFromLevel(1))).toBe(false);
  });

  it("keeps a locked vertical pound streak and an upward rebound inside the last gate", () => {
    const data = blank(160, 120, [36, 48, 56]);
    for (let y = 30; y < 54; y++) {
      for (let x = 36; x < 46; x++) {
        const o = (y * 160 + x) * 4;
        data[o] = orange.r;
        data[o + 1] = orange.g;
        data[o + 2] = orange.b;
      }
    }
    const unlocked = new ColorTracker().find(data, 160, 120, params());
    expect(unlocked).toBeNull();
    const locked = new ColorTracker().find(
      data,
      160,
      120,
      params({ prior: { x: 41, y: 42 }, gatePx: 36 }),
    );
    expect(locked).not.toBeNull();
    const rebound = new ColorTracker().find(
      data,
      160,
      120,
      params({
        prior: { x: 41, y: 100 },
        anchor: { x: 41, y: 42 },
        gatePx: 24,
        blur: true,
      }),
    );
    expect(rebound).not.toBeNull();
    expect(rebound?.y ?? 0).toBeLessThan(60);
  });

  it("keeps hue inside 10 degrees even on the loosest color match", () => {
    expect(toleranceFromLevel(1).hue).toBeLessThan(10);
    expect(toleranceFromLevel(1).hue).toBeLessThanOrEqual(MAX_HUE_TOLERANCE);
    const red = hsvToRgb(2, 0.8, 0.6);
    expect(matchesRgb(red.r, red.g, red.b, ORANGE_BALL, toleranceFromLevel(1), true)).toBe(false);
  });

  it("does not let a stationary red shoe steal a moving ball", () => {
    const shoe = hsvToRgb(2, 0.82, 0.58);
    const tracker = new ColorTracker();
    const paint = (bx: number, by: number) => {
      const data = blank(160, 120, [36, 48, 56]);
      disc(data, 160, bx, by, 14, [orange.r, orange.g, orange.b]);
      disc(data, 160, 118, 102, 13, [shoe.r, shoe.g, shoe.b]);
      return data;
    };
    const first = tracker.find(paint(36, 48), 160, 120, params({ prior: { x: 36, y: 48 }, gatePx: 70 }));
    expect(first).not.toBeNull();
    const hit = tracker.find(
      paint(72, 80),
      160,
      120,
      params({
        prior: { x: 50, y: 62 },
        anchor: { x: 36, y: 48 },
        gatePx: 80,
        requireMotion: true,
        areaHint: first?.area ?? 400,
      }),
    );
    expect(hit).not.toBeNull();
    expect(Math.hypot((hit?.x ?? 0) - 72, (hit?.y ?? 0) - 80)).toBeLessThan(18);
  });

  it("rejects a still blob while the ball is in a bounce", () => {
    const tracker = new ColorTracker();
    const data = blank(160, 120, [36, 48, 56]);
    disc(data, 160, 40, 96, 12, [orange.r, orange.g, orange.b]);
    tracker.find(data, 160, 120, params());
    const still = tracker.find(
      data,
      160,
      120,
      params({ prior: { x: 40, y: 96 }, gatePx: 36, requireMotion: true }),
    );
    expect(still).toBeNull();
  });

  it("keeps a hand-covered half ball and refuses a much smaller blob", () => {
    const full = blank(160, 120, [36, 48, 56]);
    disc(full, 160, 80, 60, 16, [orange.r, orange.g, orange.b]);
    const whole = new ColorTracker().find(full, 160, 120, params());
    expect(whole).not.toBeNull();
    const half = blank(160, 120, [36, 48, 56]);
    const radius = 16;
    for (let y = 60; y <= 60 + radius; y++) {
      for (let x = 80 - radius; x <= 80 + radius; x++) {
        const dx = x - 80;
        const dy = y - 60;
        if (dx * dx + dy * dy > radius * radius) continue;
        const o = (y * 160 + x) * 4;
        half[o] = orange.r;
        half[o + 1] = orange.g;
        half[o + 2] = orange.b;
      }
    }
    const covered = new ColorTracker().find(
      half,
      160,
      120,
      params({ prior: { x: 80, y: 68 }, gatePx: 40, areaHint: whole?.area ?? 0 }),
    );
    expect(covered).not.toBeNull();
    expect(covered?.y ?? 0).toBeGreaterThan(60);

    const speck = blank(160, 120, [36, 48, 56]);
    disc(speck, 160, 80, 68, 5, [orange.r, orange.g, orange.b]);
    const tiny = new ColorTracker().find(
      speck,
      160,
      120,
      params({ prior: { x: 80, y: 68 }, gatePx: 30, areaHint: whole?.area ?? 400 }),
    );
    expect(tiny).toBeNull();
  });

  it("does not let a smaller blob replace the protected size", () => {
    const memory = new BallSizeMemory();
    memory.observe(400, 12);
    expect(memory.allows(150)).toBe(false);
    memory.observe(150, 6);
    expect(memory.area).toBe(400);
    memory.observe(250, 10);
    expect(memory.area).toBeGreaterThan(370);
    expect(memory.area).toBeLessThan(400);
  });

  it("lets a blurred ball shrink the working size a little", () => {
    const memory = new BallSizeMemory();
    memory.pin(400, 12);
    memory.observe(200, 8);
    expect(memory.area).toBeGreaterThan(370);
    expect(memory.area).toBeLessThan(400);
  });

  it("keeps a calibrated size when a much larger blob appears", () => {
    const memory = new BallSizeMemory();
    memory.pin(400, 12);
    memory.observe(2400, 30);
    expect(memory.area).toBe(400);
    memory.observe(430, 12.2);
    expect(memory.area).toBeGreaterThan(400);
    expect(memory.area).toBeLessThan(420);
  });

  it("keeps hue near the calibration and lets brightness fall", () => {
    const anchor = { h: 22, s: 0.8, v: 0.9 };
    const held = adaptBallColor(anchor, anchor, { h: 40, s: 0.3, v: 0.2 }, false);
    expect(held).toEqual(anchor);
    const darker = adaptBallColor(anchor, anchor, { h: 24, s: 0.4, v: 0.25 }, true);
    expect(darker.h).toBeGreaterThan(21);
    expect(darker.h).toBeLessThan(26);
    expect(darker.v).toBeLessThan(anchor.v);
    expect(darker.v).toBeGreaterThan(0.7);
    const drifted = { h: 26, s: 0.5, v: 0.4 };
    const capped = adaptBallColor(anchor, drifted, { h: 80, s: 0.9, v: 0.95 }, true);
    expect(capped.h).toBeLessThanOrEqual(anchor.h + 4.01);
    expect(capped.v).toBeLessThanOrEqual(anchor.v + 0.061);
  });

  it("scans for a head every fourth frame", () => {
    const tracker = new ColorTracker();
    const data = blank(96, 72, [36, 48, 56]);
    disc(data, 96, 40, 36, 10, [orange.r, orange.g, orange.b]);
    const started = performance.now();
    for (let i = 0; i < 8; i++) tracker.find(data, 96, 72, params());
    const elapsed = performance.now() - started;
    expect(tracker.headScans).toBe(2);
    const paced = new ColorTracker();
    for (let i = 0; i < 8; i++) paced.find(data, 96, 72, params({ frameScale: 0.5 }));
    expect(paced.headScans).toBe(1);
    console.log(
      `color tracker ${elapsed.toFixed(2)} ms for 8 frames on 96x72 (${(elapsed / 8).toFixed(2)} ms/frame), head scans ${tracker.headScans}`,
    );
  });
});
