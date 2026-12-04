import { describe, expect, it } from "./expect-shim.ts";
import { candidateNearCoast, stepCoast } from "./coast.ts";

describe("bounce coast", () => {
  it("carries a fast downward ball to the floor and back up", () => {
    const bounced = stepCoast({ x: 40, y: 20, vx: 0, vy: 8 }, 8, 70);
    expect(bounced.y).toBeLessThan(70);
    expect(bounced.vy).toBeLessThan(0);
    const falling = stepCoast({ x: 40, y: 20, vx: 1, vy: 4 }, 2, 200);
    expect(falling.y).toBeGreaterThan(20);
    expect(falling.vy).toBeGreaterThan(4);
  });

  it("rejects a still leg blob and keeps a moving ball on the predicted path", () => {
    expect(
      candidateNearCoast({
        x: 40,
        y: 90,
        radius: 12,
        motion: 0,
        predictedX: 42,
        predictedY: 88,
        protectedRadius: 12,
        gate: 24,
      }),
    ).toBe(false);
    expect(
      candidateNearCoast({
        x: 48,
        y: 70,
        radius: 11,
        motion: 0.08,
        predictedX: 50,
        predictedY: 72,
        protectedRadius: 12,
        gate: 24,
      }),
    ).toBe(true);
    expect(
      candidateNearCoast({
        x: 90,
        y: 20,
        radius: 12,
        motion: 0.2,
        predictedX: 40,
        predictedY: 80,
        protectedRadius: 12,
        gate: 20,
      }),
    ).toBe(false);
  });
});
