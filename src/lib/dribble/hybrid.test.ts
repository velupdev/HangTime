import { describe, expect, it } from "./expect-shim.ts";
import { fuseBallTrack, sportsBallFromDetections } from "./hybrid.ts";

describe("hybrid ball fusion", () => {
  it("auto-acquires when the detector sees a ball and the color tracker has no lock", () => {
    const decision = fuseBallTrack({
      ai: { cx: 40, cy: 70, radius: 12, score: 0.72 },
      color: null,
      locked: false,
    });
    expect(decision.snap).toEqual({ x: 40, y: 70, radius: 12 });
    expect(decision.adaptColor).toBe(true);
  });

  it("snaps off a distant false lock and keeps a lock that already sits on the ball", () => {
    const stolen = fuseBallTrack({
      ai: { cx: 90, cy: 40, radius: 10, score: 0.8 },
      color: { x: 12, y: 100 },
      locked: true,
    });
    expect(stolen.snap).toEqual({ x: 90, y: 40, radius: 10 });
    const same = fuseBallTrack({
      ai: { cx: 90, cy: 40, radius: 10, score: 0.8 },
      color: { x: 94, y: 42 },
      locked: true,
    });
    expect(same.snap).toBeNull();
    expect(same.adaptColor).toBe(true);
  });

  it("ignores a weak detection and non-ball categories", () => {
    expect(
      fuseBallTrack({
        ai: { cx: 10, cy: 10, radius: 8, score: 0.2 },
        color: null,
        locked: false,
      }).adaptColor,
    ).toBe(false);
    expect(
      sportsBallFromDetections([
        {
          boundingBox: { originX: 10, originY: 20, width: 30, height: 20 },
          categories: [{ categoryName: "person", score: 0.9 }],
        },
        {
          boundingBox: { originX: 40, originY: 50, width: 16, height: 16 },
          categories: [{ categoryName: "sports ball", score: 0.66 }],
        },
      ]),
    ).toEqual({ cx: 48, cy: 58, radius: 8, score: 0.66 });
  });
});
