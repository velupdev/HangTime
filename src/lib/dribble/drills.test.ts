import { describe, expect, it } from "./expect-shim.ts";
import {
  BOX_SCALE,
  BounceCoast,
  DrillRound,
  FLOOR_CANVAS,
  HIP_CANVAS,
  ballHitsTarget,
  bounceMatchesStep,
  canvasYFromHeight,
  circleHitsRect,
  sweptCircleHitsRect,
  drillPreviewSteps,
  heightFromCanvasY,
  HoldProgress,
  TargetHits,
  clampHipToFloor,
  heightTier,
  hipSliderRange,
  placeBox,
  scaleFromSize,
  screenSide,
  sizeFromScale,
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

  it("moves the box up the screen when the height slider goes up", () => {
    const lowY = canvasYFromHeight(0, FLOOR_CANVAS);
    const highY = canvasYFromHeight(1, FLOOR_CANVAS);
    expect(highY).toBeLessThan(lowY);
    expect(heightFromCanvasY(lowY, FLOOR_CANVAS)).toBeCloseTo(0);
    expect(heightFromCanvasY(highY, FLOOR_CANVAS)).toBeCloseTo(1);
    const low = placeBox(
      { side: "right", height: "floor" },
      true,
      false,
      { floorY: lowY, hipY: 0.42 },
      null,
    );
    const high = placeBox(
      { side: "right", height: "floor" },
      true,
      false,
      { floorY: highY, hipY: 0.42 },
      null,
    );
    expect(high.y).toBeLessThan(low.y);
    expect(low.y + low.h).toBeGreaterThan(0.97);

    const hipLow = canvasYFromHeight(0, HIP_CANVAS);
    const hipHigh = canvasYFromHeight(1, HIP_CANVAS);
    expect(hipHigh).toBeLessThan(hipLow);
    const hipDown = placeBox(
      { side: "left", height: "hip" },
      true,
      false,
      { floorY: 0.66, hipY: hipLow },
      null,
    );
    const hipUp = placeBox(
      { side: "left", height: "hip" },
      true,
      false,
      { floorY: 0.66, hipY: hipHigh },
      null,
    );
    expect(hipUp.y).toBeLessThan(hipDown.y);

    const floorY = canvasYFromHeight(0, FLOOR_CANVAS);
    const knee = canvasYFromHeight(0, hipSliderRange(floorY));
    const floorBox = placeBox(
      { side: "center", height: "floor" },
      true,
      false,
      { floorY, hipY: knee, scale: 1 },
      null,
    );
    const kneeBox = placeBox(
      { side: "left", height: "hip" },
      true,
      false,
      { floorY, hipY: knee, scale: 1 },
      null,
    );
    expect(floorBox.y + floorBox.h).toBeGreaterThan(0.97);
    expect(kneeBox.y).toBeGreaterThan(0.6);
    expect(kneeBox.y + kneeBox.h).toBeLessThanOrEqual(floorBox.y + 0.04);
    const right = placeBox(
      { side: "right", height: "hip" },
      true,
      false,
      { floorY, hipY: knee, scale: 1 },
      null,
    );
    expect(right.x).toBeGreaterThan((kneeBox.x + kneeBox.w));
  });

  it("grows the target box when the size slider goes up", () => {
    expect(scaleFromSize(0)).toBeCloseTo(BOX_SCALE.small);
    expect(scaleFromSize(1)).toBeCloseTo(BOX_SCALE.large);
    expect(sizeFromScale(scaleFromSize(0.4))).toBeCloseTo(0.4);
    const small = placeBox(
      { side: "center", height: "floor" },
      true,
      false,
      { floorY: 0.66, hipY: 0.42, scale: scaleFromSize(0) },
      null,
    );
    const large = placeBox(
      { side: "center", height: "floor" },
      true,
      false,
      { floorY: 0.66, hipY: 0.42, scale: scaleFromSize(1) },
      null,
    );
    expect(large.w).toBeGreaterThan(small.w);
    expect(large.h).toBeGreaterThan(small.h);
  });

  it("previews every distinct box for the selected drill", () => {
    expect(drillPreviewSteps("right-pound")).toEqual([
      { side: "right", height: "floor" },
      { side: "right", height: "hip" },
    ]);
    expect(drillPreviewSteps("crossover").map((step) => `${step.side}-${step.height}`)).toEqual([
      "center-floor",
      "left-hip",
      "right-hip",
    ]);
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
    expect(round.update(false, 900, "below")).toBe(false);
    expect(round.update(true, 1000)).toBe(true);
    expect(round.hits).toBe(1);
    expect(round.step()).toEqual({ side: "right", height: "hip" });
    expect(round.update(true, 1100)).toBe(false);
    expect(round.update(true, 1200)).toBe(false);
    expect(round.hits).toBe(1);
    expect(round.update(false, 1300)).toBe(false);
    expect(round.update(true, 1400)).toBe(false);
    expect(round.update(false, 1500, "below")).toBe(false);
    expect(round.update(true, 1700)).toBe(true);
    expect(round.hits).toBe(2);
    expect(round.bestSplitMs).toBe(700);
    expect(round.averageSplitMs()).toBe(700);
    expect(round.step()).toEqual({ side: "right", height: "floor" });
  });

  it("does not count a ball that is held still inside an active box", () => {
    const round = new DrillRound("pound-crossover", { pounds: 1 });
    expect(round.cue()).toBe("Right ×2");
    for (let t = 0; t <= 500; t += 50) expect(round.update(true, t)).toBe(false);
    expect(round.hits).toBe(0);
    expect(round.cue()).toBe("Right ×2");
  });

  it("counts two entries and ignores a ball that was already inside", () => {
    const entered = new DrillRound("pound-crossover", { pounds: 1 });
    expect(entered.update(false, 0, "below")).toBe(false);
    expect(entered.update(true, 200)).toBe(true);
    expect(entered.update(false, 280, "below")).toBe(false);
    expect(entered.update(true, 500)).toBe(true);
    expect(entered.hits).toBe(2);

    const waiting = new DrillRound("right-pound");
    expect(waiting.update(true, 0)).toBe(false);
    expect(waiting.update(true, 100)).toBe(false);
    expect(waiting.hits).toBe(0);
    expect(waiting.update(false, 200, "below")).toBe(false);
    expect(waiting.update(true, 400)).toBe(true);
    expect(waiting.hits).toBe(1);
  });

  it("does not let a second downward sample in the same pass score when the gap ends", () => {
    const hits = new TargetHits();
    expect(hits.push(false, 0, "left-hip", "below")).toBe(false);
    expect(hits.push(true, 200, "left-hip", "none", false, true)).toBe(true);
    expect(hits.push(false, 240, "left-hip", "below")).toBe(false);
    expect(hits.push(true, 300, "left-hip", "none", false, true)).toBe(false);
    expect(hits.push(true, 420, "left-hip", "none", false, true)).toBe(false);
    expect(hits.push(false, 500, "left-hip", "below")).toBe(false);
    expect(hits.push(true, 700, "left-hip", "none", false, true)).toBe(true);
  });

  it("counts one dribble once when the ball returns up through the same box", () => {
    const round = new DrillRound("pound-crossover");
    expect(round.cue()).toBe("Right ×2");
    expect(round.update(false, 0, "below")).toBe(false);
    expect(round.update(true, 200, "none", false, true)).toBe(true);
    expect(round.hits).toBe(1);
    expect(round.cue()).toBe("Right ×1");
    expect(round.update(false, 280, "below")).toBe(false);
    expect(round.update(true, 400, "none", false, false)).toBe(false);
    expect(round.hits).toBe(1);
    expect(round.cue()).toBe("Right ×1");
    expect(round.update(false, 520, "above")).toBe(false);
    expect(round.update(true, 700, "none", false, true)).toBe(true);
    expect(round.hits).toBe(2);
    expect(round.cue()).toBe("Cross");
  });

  it("counts a ball that is still touching the box on the way down", () => {
    const hits = new TargetHits();
    expect(hits.push(false, 0, "left-hip", "below")).toBe(false);
    expect(hits.push(true, 200, "left-hip", "none", false, true)).toBe(true);
    expect(hits.push(true, 260, "left-hip", "none", false, true)).toBe(false);
  });

  it("counts the next downward dribble that starts while the ball is still in the box", () => {
    const hits = new TargetHits();
    expect(hits.push(false, 0, "left-hip", "below")).toBe(false);
    expect(hits.push(true, 200, "left-hip", "none", false, true)).toBe(true);
    expect(hits.push(false, 280, "left-hip", "below")).toBe(false);
    expect(hits.push(true, 400, "left-hip", "none", false, false)).toBe(false);
    expect(hits.push(true, 560, "left-hip", "none", false, true)).toBe(true);
  });

  it("does not count a ball that leaves through the top and comes back down", () => {
    const round = new DrillRound("pound-crossover", { pounds: 1 });
    expect(round.update(false, 0, "below")).toBe(false);
    expect(round.update(true, 200)).toBe(true);
    expect(round.cue()).toBe("Right ×1");
    expect(round.update(false, 400, "above")).toBe(false);
    expect(round.update(true, 600)).toBe(false);
    expect(round.hits).toBe(1);
    expect(round.update(false, 700, "side")).toBe(false);
    expect(round.update(true, 900)).toBe(false);
    expect(round.hits).toBe(1);
    expect(round.update(false, 1000, "below")).toBe(false);
    expect(round.update(true, 1200)).toBe(true);
    expect(round.hits).toBe(2);
  });

  it("re-arms a floor-edge box from the side, not from above", () => {
    const hits = new TargetHits();
    expect(hits.push(false, 0, "floor", "below", true)).toBe(false);
    expect(hits.push(true, 200, "floor", "none", true)).toBe(true);
    expect(hits.push(false, 400, "floor", "above", true)).toBe(false);
    expect(hits.push(true, 600, "floor", "none", true)).toBe(false);
    expect(hits.push(false, 700, "floor", "side", true)).toBe(false);
    expect(hits.push(true, 900, "floor", "none", true)).toBe(true);
  });

  it("pounds twice on the right, crosses, then twice on the left", () => {
    const round = new DrillRound("pound-crossover");
    expect(round.cue()).toBe("Right ×2");
    expect(bounceMatchesStep(round.step(), "left")).toBe(false);
    expect(bounceMatchesStep(round.step(), "right")).toBe(true);

    const land = (side: "left" | "right" | "center", at: number) => {
      const overlapping = bounceMatchesStep(round.step(), side);
      if (!overlapping) return round.update(false, at, "below");
      round.update(false, at - 40, "below");
      return round.update(true, at);
    };

    expect(land("left", 1000)).toBe(false);
    expect(round.hits).toBe(0);
    expect(round.cue()).toBe("Right ×2");

    expect(round.update(bounceMatchesStep(round.step(), "right"), 1200)).toBe(true);
    expect(round.cue()).toBe("Right ×1");
    expect(round.update(true, 1300)).toBe(false);
    expect(round.hits).toBe(1);
    round.update(false, 1340);

    expect(land("right", 1500)).toBe(true);
    expect(round.cue()).toBe("Cross");
    expect(land("left", 1700)).toBe(false);
    expect(land("center", 1900)).toBe(true);
    expect(round.cue()).toBe("Left ×2");

    expect(land("left", 2100)).toBe(true);
    expect(round.cue()).toBe("Left ×1");
    expect(land("right", 2300)).toBe(false);
    expect(land("left", 2500)).toBe(true);
    expect(round.cue()).toBe("Cross");
    expect(land("center", 2700)).toBe(true);
    expect(round.cue()).toBe("Right ×2");
    expect(round.hits).toBe(6);

    expect(land("right", 3000)).toBe(true);
    expect(land("right", 3200)).toBe(true);
    expect(round.cue()).toBe("Cross");
    expect(round.step()).toEqual({ side: "center", height: "floor" });
  });

  it("adds one hip touch for each extra pound before the cross", () => {
    const land = (round: DrillRound, at: number) => {
      round.update(false, at - 40, "below");
      expect(round.update(true, at)).toBe(true);
    };
    const two = new DrillRound("pound-crossover", { pounds: 2 });
    expect(two.cue()).toBe("Right ×3");
    land(two, 1000);
    land(two, 1200);
    expect(two.cue()).toBe("Right ×1");
    land(two, 1400);
    expect(two.step()).toEqual({ side: "center", height: "floor" });

    const three = new DrillRound("pound-crossover", { pounds: 3 });
    expect(three.cue()).toBe("Right ×4");
    for (let i = 0; i < 4; i++) land(three, 2000 + i * 200);
    expect(three.step()).toEqual({ side: "center", height: "floor" });
  });

  it("keeps an air-stall hold through a short flicker and finishes it", () => {
    const hold = new HoldProgress(500, 180);
    expect(hold.push(true, 200)).toBe(false);
    expect(hold.fraction()).toBeCloseTo(0.2);
    expect(hold.push(false, 100)).toBe(false);
    expect(hold.fraction()).toBeCloseTo(0.2);
    expect(hold.push(false, 100)).toBe(false);
    expect(hold.fraction()).toBe(0);
    for (let i = 0; i < 4; i++) expect(hold.push(true, 100)).toBe(false);
    expect(hold.push(true, 100)).toBe(true);

    const round = new DrillRound("air-stall", { holdMs: 100 });
    expect(round.cue()).toBe("Hold right");
    expect(round.updateHold(true, 1000)).toBe(false);
    expect(round.updateHold(false, 1080)).toBe(false);
    expect(round.updateHold(true, 1200)).toBe(true);
    expect(round.hits).toBe(1);
    expect(round.cue()).toBe("Cross");
  });

  it("calls a short hip-to-floor gap low and a tall gap high", () => {
    expect(heightTier(0.7, 0.62)).toBe("low");
    expect(heightTier(0.7, 0.52)).toBe("mid");
    expect(heightTier(0.74, 0.42)).toBe("high");
    expect(hipSliderRange(0.74).low).toBeLessThan(0.74);
    expect(hipSliderRange(0.74).low).toBeGreaterThan(0.6);
    expect(clampHipToFloor(0.6, 0.68)).toBeLessThan(0.6);
  });

  it("follows the crossover order as hits land", () => {
    const round = new DrillRound("crossover");
    const seen = [round.step()];
    for (let i = 0; i < 4; i++) {
      expect(round.update(false, i * 500, "below")).toBe(false);
      expect(round.update(true, i * 500 + 40)).toBe(true);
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

  it("scores a fast pound that only crosses the box between frames", () => {
    const box = { x: 100, y: 80, w: 24, h: 18 };
    expect(circleHitsRect(40, 89, 4, box)).toBe(false);
    expect(circleHitsRect(160, 89, 4, box)).toBe(false);
    expect(sweptCircleHitsRect(40, 89, 160, 89, 4, box)).toBe(true);
    expect(sweptCircleHitsRect(40, 40, 70, 40, 3, box)).toBe(false);
    expect(ballHitsTarget(null, { x: 112, y: 88 }, 4, box)).toBe(true);
    expect(ballHitsTarget({ x: 40, y: 89 }, { x: 160, y: 89 }, 4, box)).toBe(true);
    expect(ballHitsTarget({ x: 40, y: 89 }, null, 4, box)).toBe(false);
  });

  it("keeps the pre-flicker position through a short bounce dropout", () => {
    const coast = new BounceCoast();
    coast.push({ x: 10, y: 90, r: 6 }, 0);
    expect(coast.push(null, 40).present).toBe(false);
    const back = coast.push({ x: 48, y: 88, r: 6 }, 90);
    expect(back.present).toBe(true);
    expect(back.from).toEqual({ x: 10, y: 90 });
    expect(back.to).toEqual({ x: 48, y: 88 });
    const later = new BounceCoast();
    later.push({ x: 10, y: 90, r: 6 }, 0);
    later.push(null, 180);
    const fresh = later.push({ x: 80, y: 20, r: 6 }, 200);
    expect(fresh.from).toBeNull();
  });
});
