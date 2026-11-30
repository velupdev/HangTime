import { describe, expect, it } from "./expect-shim.ts";
import {
  DrillRound,
  circleHitsRect,
  placeBox,
  screenSide,
  targetAt,
  targetLabel,
  type PoseAnchors,
} from "./drills.ts";

describe("drill sequences", () => {
  it("alternates the right-hand pound between the floor and the right hip", () => {
    expect(targetAt("right-pound", 0)).toEqual({ side: "right", height: "floor" });
    expect(targetAt("right-pound", 1)).toEqual({ side: "right", height: "hip" });
    expect(targetAt("right-pound", 2)).toEqual({ side: "right", height: "floor" });
    expect(targetAt("right-pound", 5)).toEqual({ side: "right", height: "hip" });
  });

  it("alternates the left-hand pound between the floor and the left hip", () => {
    expect(targetAt("left-pound", 0)).toEqual({ side: "left", height: "floor" });
    expect(targetAt("left-pound", 1)).toEqual({ side: "left", height: "hip" });
    expect(targetAt("left-pound", 4)).toEqual({ side: "left", height: "floor" });
  });

  it("crosses from the middle to the left hip, then the right hip", () => {
    const pattern = [0, 1, 2, 3, 4, 5].map((index) => targetAt("crossover", index));
    expect(pattern).toEqual([
      { side: "center", height: "floor" },
      { side: "left", height: "hip" },
      { side: "center", height: "floor" },
      { side: "right", height: "hip" },
      { side: "center", height: "floor" },
      { side: "left", height: "hip" },
    ]);
  });
});

describe("screen sides", () => {
  it("puts the player's right hand on the left of a rear camera", () => {
    expect(screenSide("right", false, false)).toBe("left");
    expect(screenSide("left", false, false)).toBe("right");
    const box = placeBox(
      { side: "right", height: "floor" },
      false,
      false,
      { floorY: 0.64, hipY: 0.4 },
      null,
    );
    expect(box.x + box.w / 2).toBeLessThan(0.4);
    expect(targetLabel({ side: "right", height: "floor" })).toBe("Right hand · floor");
  });

  it("puts the player's right hand on the right of a mirrored front camera", () => {
    expect(screenSide("right", true, false)).toBe("right");
    const box = placeBox(
      { side: "right", height: "hip" },
      true,
      false,
      { floorY: 0.64, hipY: 0.4 },
      null,
    );
    expect(box.x + box.w / 2).toBeGreaterThan(0.6);
  });

  it("flips both cameras when sides are swapped", () => {
    expect(screenSide("right", false, true)).toBe("right");
    expect(screenSide("right", true, true)).toBe("left");
  });

  it("anchors a hip box on the pose landmark for that side", () => {
    const pose: PoseAnchors = {
      rightHip: { x: 0.3, y: 0.45 },
      leftHip: { x: 0.7, y: 0.46 },
      rightAnkle: { x: 0.28, y: 0.7 },
      leftAnkle: { x: 0.72, y: 0.71 },
    };
    const box = placeBox(
      { side: "right", height: "hip" },
      false,
      false,
      { floorY: 0.64, hipY: 0.2 },
      pose,
    );
    expect(box.x + box.w / 2).toBeCloseTo(0.3, 1);
    expect(box.y + box.h / 2).toBeCloseTo(0.45, 1);
  });
});

describe("hit detection", () => {
  it("counts a box once until the ball leaves and comes back", () => {
    const round = new DrillRound("right-pound");
    expect(round.update(true, 1000)).toBe(true);
    expect(round.hits).toBe(1);
    expect(round.step()).toEqual({ side: "right", height: "hip" });
    expect(round.update(true, 1100)).toBe(false);
    expect(round.update(true, 1200)).toBe(false);
    expect(round.hits).toBe(1);
    expect(round.update(false, 1300)).toBe(false);
    expect(round.update(true, 1600)).toBe(true);
    expect(round.hits).toBe(2);
    expect(round.bestSplitMs).toBe(600);
    expect(round.averageSplitMs()).toBe(600);
    expect(round.step()).toEqual({ side: "right", height: "floor" });
  });

  it("follows the crossover order as hits land", () => {
    const round = new DrillRound("crossover");
    const seen = [round.step()];
    for (let i = 0; i < 4; i++) {
      expect(round.update(true, i * 500)).toBe(true);
      expect(round.update(false, i * 500 + 100)).toBe(false);
      seen.push(round.step());
    }
    expect(seen.map((step) => `${step.side}-${step.height}`)).toEqual([
      "center-floor",
      "left-hip",
      "center-floor",
      "right-hip",
      "center-floor",
    ]);
  });

  it("treats a ball touching the box edge as a hit and a miss outside it", () => {
    const rect = { x: 0.1, y: 0.6, w: 0.3, h: 0.15 };
    expect(circleHitsRect(0.25, 0.67, 0.02, rect)).toBe(true);
    expect(circleHitsRect(0.4, 0.75, 0.01, rect)).toBe(true);
    expect(circleHitsRect(0.5, 0.3, 0.02, rect)).toBe(false);
  });
});
