import { describe, expect, it } from "./expect-shim.ts";
import { hsvToRgb, ORANGE_BALL } from "./color.ts";
import {
  CALIBRATE_CIRCLE,
  CalibrateHold,
  calibrateDiameterPx,
  plausibleBallPixel,
  sampleBallInRect,
} from "./calibrate.ts";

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

  it("samples the ball core and ignores a red shoe or a hand around it", () => {
    expect(plausibleBallPixel(2, 0.8, 0.6)).toBe(false);
    expect(plausibleBallPixel(22, 0.8, 0.9)).toBe(true);
    const phone = calibrateDiameterPx(390, 844);
    expect(phone).toBeGreaterThan(70);
    expect(phone).toBeLessThan(120);
    expect(CALIBRATE_CIRCLE.cy).toBeLessThan(0.5);

    const data = blank(80, 80, [30, 32, 36]);
    disc(data, 80, 40, 40, 16, [orange.r, orange.g, orange.b]);
    const glare = (40 * 80 + 40) * 4;
    data[glare] = 255;
    data[glare + 1] = 255;
    data[glare + 2] = 255;
    const skin = hsvToRgb(18, 0.45, 0.7);
    for (let y = 24; y <= 56; y++) {
      for (let x = 24; x <= 56; x++) {
        const dx = x - 40;
        const dy = y - 40;
        const d2 = dx * dx + dy * dy;
        if (d2 < 14 * 14 || d2 > 22 * 22) continue;
        const o = (y * 80 + x) * 4;
        data[o] = skin.r;
        data[o + 1] = skin.g;
        data[o + 2] = skin.b;
      }
    }
    const sample = sampleBallInRect(data, 80, 80, { x: 22, y: 22, w: 36, h: 36 });
    expect(sample).not.toBeNull();
    expect(sample?.target.h ?? 0).toBeGreaterThan(12);
    expect(sample?.target.h ?? 99).toBeLessThan(32);
    expect(sample?.target.s ?? 0).toBeGreaterThan(0.5);
    expect(sample?.target.v ?? 1).toBeLessThan(0.97);

    const red = hsvToRgb(2, 0.8, 0.55);
    const shoes = blank(80, 80, [30, 32, 36]);
    disc(shoes, 80, 40, 40, 16, [red.r, red.g, red.b]);
    expect(sampleBallInRect(shoes, 80, 80, { x: 16, y: 16, w: 48, h: 48 })).toBeNull();
  });
});
