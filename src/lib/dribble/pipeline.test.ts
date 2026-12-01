import { describe, expect, it } from "./expect-shim.ts";
import { BounceDetector } from "./bounceDetector.ts";
import { toleranceFromLevel, ORANGE_BALL, matchesRgb, rgbToHsv } from "./color.ts";
import { COURT_FLOOR, COURT_WALL, DemoWorld, paintDemo } from "./demoWorld.ts";
import { ColorTracker } from "./tracker.ts";

describe("demo dribble pipeline", () => {
  it("does not treat the court colors as the ball", () => {
    const tol = toleranceFromLevel(0.45);
    expect(matchesRgb(COURT_FLOOR.r, COURT_FLOOR.g, COURT_FLOOR.b, ORANGE_BALL, tol)).toBe(false);
    expect(matchesRgb(COURT_WALL.r, COURT_WALL.g, COURT_WALL.b, ORANGE_BALL, tol)).toBe(false);
    const floor = rgbToHsv(COURT_FLOOR.r, COURT_FLOOR.g, COURT_FLOOR.b);
    expect(floor.h).toBeGreaterThan(80);
  });

  it("counts the same bounces the physics simulation reports", () => {
    const world = new DemoWorld();
    const tracker = new ColorTracker();
    const detector = new BounceDetector({
      minAmplitudePx: 12,
      cooldownMs: 160,
      smoothAlpha: 0.65,
      maxGapMs: 280,
    });
    const width = 192;
    const height = 108;
    const data = new Uint8ClampedArray(width * height * 4);
    let detected = 0;
    let prior: { x: number; y: number } | null = null;
    let misses = 0;
    let worst = 0;

    for (let frame = 0; frame < 300; frame++) {
      world.advance(1 / 30);
      paintDemo(world, data, width, height, frame);
      const gate = prior ? Math.max(48, 16 * 5) : 0;
      const hit = tracker.find(data, width, height, {
        target: ORANGE_BALL,
        tolerance: toleranceFromLevel(0.45),
        minArea: 40,
        maxAreaRatio: 0.4,
        prior,
        gatePx: gate,
      });
      expect(hit, `frame ${frame}`).not.toBeNull();
      const expectX = (world.x / world.width) * width;
      const expectY = (world.y / world.height) * height;
      const err = Math.hypot((hit?.x ?? 0) - expectX, (hit?.y ?? 0) - expectY);
      if (err > worst) worst = err;
      expect(err).toBeLessThan(8);
      if (hit) {
        prior = { x: hit.x, y: hit.y };
        misses = 0;
        if (detector.push(frame * (1000 / 30), hit.y).bounce) detected += 1;
      } else {
        misses += 1;
        if (misses > 8) prior = null;
        detector.push(frame * (1000 / 30), null);
      }
    }

    expect(worst).toBeLessThan(8);
    expect(detected).toBe(world.truth);
    expect(world.truth).toBeGreaterThan(8);
  });
});
