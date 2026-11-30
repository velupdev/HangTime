import { describe, expect, it } from "./expect-shim.ts";
import { BounceDetector, type BounceDetectorOptions } from "./bounceDetector.ts";
import { AxisPicker } from "./axisPicker.ts";

const crisp: BounceDetectorOptions = {
  minAmplitudePx: 20,
  cooldownMs: 180,
  smoothAlpha: 1,
  maxGapMs: 300,
};

function countSeries(
  ys: Array<number | null>,
  dt: number,
  options: BounceDetectorOptions = crisp,
): number {
  const detector = new BounceDetector(options);
  let count = 0;
  let t = 0;
  for (const y of ys) {
    if (detector.push(t, y).bounce) count += 1;
    t += dt;
  }
  return count;
}

function dribble(cycles: number, low = 40, high = 140, step = 5): number[] {
  const ys: number[] = [];
  for (let i = 0; i < cycles; i++) {
    for (let y = low; y <= high; y += step) ys.push(y);
    for (let y = high; y >= low; y -= step) ys.push(y);
  }
  return ys;
}

describe("BounceDetector", () => {
  it("counts one reversal per dribble", () => {
    expect(countSeries(dribble(1), 20)).toBe(1);
    expect(countSeries(dribble(6), 20)).toBe(6);
  });

  it("ignores a ball that only shivers", () => {
    const ys: number[] = [];
    for (let i = 0; i < 50; i++) ys.push(80 + (i % 2 === 0 ? 3 : -3));
    expect(countSeries(ys, 33)).toBe(0);
  });

  it("ignores a drop that is smaller than the threshold", () => {
    const ys: number[] = [];
    for (let i = 0; i < 4; i++) {
      for (let y = 80; y <= 92; y += 2) ys.push(y);
      for (let y = 92; y >= 80; y -= 2) ys.push(y);
    }
    expect(countSeries(ys, 30)).toBe(0);
  });

  it("does not double-count a bounce that wobbles at the floor", () => {
    const ys: number[] = [];
    for (let y = 30; y <= 140; y += 6) ys.push(y);
    // Ball compression: a few pixels of chatter, then the real rise.
    ys.push(136, 142, 137, 141);
    for (let y = 140; y >= 40; y -= 6) ys.push(y);
    expect(countSeries(ys, 16)).toBe(1);
  });

  it("blocks a second bounce inside the cooldown and allows it when the gap is long enough", () => {
    const pair = dribble(2, 20, 120, 10);
    // Each half-trip is 10 steps. A full cycle is 20 steps.
    expect(countSeries(pair, 8, { ...crisp, cooldownMs: 250 })).toBe(1);
    expect(countSeries(pair, 8, { ...crisp, cooldownMs: 80 })).toBe(2);
  });

  it("keeps counting through a short hide and drops a trip lost for too long", () => {
    const down: number[] = [];
    for (let y = 30; y <= 80; y += 5) down.push(y);
    const rest: number[] = [];
    for (let y = 90; y <= 150; y += 5) rest.push(y);
    const up: number[] = [];
    for (let y = 150; y >= 40; y -= 5) up.push(y);

    const shortHole: Array<number | null> = [...down, null, null, null, ...rest, ...up];
    expect(countSeries(shortHole, 30)).toBe(1);

    // The bottom of the trip was missed. We only see the ball coming back up.
    const longHole: Array<number | null> = [...down];
    for (let i = 0; i < 20; i++) longHole.push(null);
    longHole.push(...up);
    expect(countSeries(longHole, 30)).toBe(0);
  });

  it("still counts when the samples are smoothed and a little noisy", () => {
    const noisy = dribble(5, 30, 150, 4).map(
      (y, i) => y + (i % 3 === 0 ? 2 : i % 3 === 1 ? -2 : 0),
    );
    expect(
      countSeries(noisy, 25, {
        minAmplitudePx: 24,
        cooldownMs: 160,
        smoothAlpha: 0.5,
        maxGapMs: 300,
      }),
    ).toBe(5);
  });
});

describe("AxisPicker", () => {
  it("counts sideways bounces when the phone is landscape", () => {
    const picker = new AxisPicker();
    const detector = new BounceDetector(crisp);
    let axis = picker.axis;
    let count = 0;
    let t = 0;
    for (let cycle = 0; cycle < 6; cycle++) {
      for (let x = 20; x <= 140; x += 5) {
        const next = picker.push(x, 100 + (t % 2));
        if (next !== axis) {
          detector.reset();
          axis = next;
        }
        if (detector.push(t, axis === "x" ? x : 100).bounce) count += 1;
        t += 20;
      }
      for (let x = 140; x >= 20; x -= 5) {
        const next = picker.push(x, 100);
        if (next !== axis) {
          detector.reset();
          axis = next;
        }
        if (detector.push(t, axis === "x" ? x : 100).bounce) count += 1;
        t += 20;
      }
    }
    expect(picker.axis).toBe("x");
    expect(count).toBeGreaterThanOrEqual(5);
    expect(count).toBeLessThanOrEqual(6);
  });
});
