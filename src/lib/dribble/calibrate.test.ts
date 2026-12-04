import { describe, expect, it } from "./expect-shim.ts";
import { hsvToRgb, ORANGE_BALL } from "./color.ts";
import { CalibrateHold, plausibleBallPixel, sampleBallInRect } from "./calibrate.ts";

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
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > radius * radius) continue;
      const o = (y * width + x) * 4;
      data[o] = rgb[0];
      data[o + 1] = rgb[1];
      data[o + 2] = rgb[2];
    }
  }
}

describe("ball calibration", () => {
  it("finishes after a steady hold and restarts when the ball leaves", () => {
    const hold = new CalibrateHold(1200, 180);
    let last = hold.push(true, 0);
    expect(last.done).toBe(false);
    for (let t = 50; t <= 600; t += 50) last = hold.push(true, t);
    expect(last.progress).toBeCloseTo(0.5, 1);
    expect(hold.push(false, 700).progress).toBeGreaterThan(0.4);
    for (let t = 750; t <= 1200; t += 50) last = hold.push(true, t);
    expect(last.done).toBe(true);

    const dropped = new CalibrateHold(1200, 180);
    dropped.push(true, 0);
    expect(dropped.push(false, 400).progress).toBe(0);
    expect(dropped.push(true, 500).done).toBe(false);
  });

  it("samples an orange ball and ignores a red shoe, glare, and skin", () => {
    expect(plausibleBallPixel(2, 0.8, 0.6)).toBe(false);
    expect(plausibleBallPixel(22, 0.8, 0.9)).toBe(true);
    const data = blank(120, 90, [30, 32, 36]);
    disc(data, 120, 60, 45, 16, [orange.r, orange.g, orange.b]);
    const glare = (45 * 120 + 60) * 4;
    data[glare] = 255;
    data[glare + 1] = 255;
    data[glare + 2] = 255;
    const skin = hsvToRgb(18, 0.4, 0.7);
    disc(data, 120, 20, 20, 8, [skin.r, skin.g, skin.b]);
    const sample = sampleBallInRect(data, 120, 90, { x: 20, y: 10, w: 80, h: 70 });
    expect(sample).not.toBeNull();
    expect(sample?.target.h ?? 0).toBeGreaterThan(12);
    expect(sample?.target.h ?? 99).toBeLessThan(32);
    expect(sample?.target.v ?? 1).toBeLessThan(0.97);
    expect(sample?.area ?? 0).toBeGreaterThan(70);

    const red = hsvToRgb(2, 0.8, 0.55);
    const shoes = blank(120, 90, [30, 32, 36]);
    disc(shoes, 120, 60, 45, 16, [red.r, red.g, red.b]);
    expect(sampleBallInRect(shoes, 120, 90, { x: 20, y: 10, w: 80, h: 70 })).toBeNull();
  });
});
