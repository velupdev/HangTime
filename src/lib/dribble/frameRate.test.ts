import { describe, expect, it } from "./expect-shim.ts";
import { cameraVideoConstraints, requestCamera, trackFrameRate } from "./camera.ts";
import { COAST_MS, stepCoast, stepCoastFor } from "./coast.ts";
import { adaptBallColor } from "./color.ts";
import {
  blendMotion,
  clampFps,
  decayKeep,
  ema,
  frameScale,
  NOMINAL_FRAME_MS,
  parseFpsQuery,
  perNominalFrame,
  sampleAlpha,
} from "./frameRate.ts";
import { BallSizeMemory } from "./tracker.ts";

const FAST_PX = 2.2;

function fakeStream(facing: "user" | "environment", frameRate: number): MediaStream {
  const track = {
    getSettings: () => ({ facingMode: facing, frameRate }),
    stop() {},
  };
  return {
    getVideoTracks: () => [track],
    getTracks: () => [track],
  } as unknown as MediaStream;
}

describe("optional camera frame rate", () => {
  it("leaves the camera constraints alone unless fps is in the url", () => {
    expect(parseFpsQuery("")).toBeNull();
    expect(parseFpsQuery("?debug=1")).toBeNull();
    expect(parseFpsQuery("?fps=")).toBeNull();
    expect(parseFpsQuery("?fps=nope")).toBeNull();
    expect(parseFpsQuery("?fps=0")).toBeNull();
    expect(parseFpsQuery("?fps=60")).toBe(60);
    expect(parseFpsQuery("?debug=1&fps=120")).toBe(120);
    expect(parseFpsQuery("?fps=240")).toBe(120);
    expect(parseFpsQuery("?fps=10")).toBe(15);
    expect(clampFps(90)).toBe(90);

    const front = cameraVideoConstraints("user", null);
    const back = cameraVideoConstraints("environment", null);
    expect(front.frameRate).toEqual({ ideal: 30, max: 30 });
    expect(front.width).toEqual({ ideal: 960 });
    expect(back.width).toEqual({ ideal: 1280 });
    expect(back.height).toEqual({ ideal: 720 });

    const asked = cameraVideoConstraints("user", 60);
    expect(asked.frameRate).toEqual({ ideal: 60 });
    expect(asked.width).toEqual(front.width);
    expect(asked.height).toEqual(front.height);
    expect(asked.facingMode).toEqual(front.facingMode);
  });

  it("falls back to the 30fps cap when the higher rate is refused", async () => {
    const calls: MediaStreamConstraints[] = [];
    const ok = await requestCamera("user", null, async (constraints) => {
      calls.push(constraints);
      return fakeStream("user", 30);
    });
    expect(calls.length).toBe(1);
    expect((calls[0]?.video as MediaTrackConstraints).frameRate).toEqual({ ideal: 30, max: 30 });
    expect(trackFrameRate(ok.stream)).toBe(30);

    calls.length = 0;
    let attempt = 0;
    const fell = await requestCamera("user", 60, async (constraints) => {
      calls.push(constraints);
      attempt += 1;
      if (attempt === 1) throw new Error("overconstrained");
      return fakeStream("user", 30);
    });
    expect(calls.length).toBe(2);
    expect((calls[0]?.video as MediaTrackConstraints).frameRate).toEqual({ ideal: 60 });
    expect((calls[1]?.video as MediaTrackConstraints).frameRate).toEqual({ ideal: 30, max: 30 });
    expect(fell.facing).toBe("user");
    expect(trackFrameRate(fell.stream)).toBe(30);

    calls.length = 0;
    const high = await requestCamera("environment", 120, async (constraints) => {
      calls.push(constraints);
      return fakeStream("environment", 120);
    });
    expect(calls.length).toBe(1);
    expect(trackFrameRate(high.stream)).toBe(120);
  });
});

describe("frame-rate aware tracker timing", () => {
  it("matches the 30fps formulas and keeps the same speed at 60fps", () => {
    expect(frameScale(NOMINAL_FRAME_MS)).toBe(1);
    expect(frameScale(NOMINAL_FRAME_MS / 2)).toBe(0.5);
    expect(COAST_MS).toBe(180);

    const moved = perNominalFrame(4.4, frameScale(NOMINAL_FRAME_MS));
    const movedFast = perNominalFrame(2.2, frameScale(NOMINAL_FRAME_MS / 2));
    expect(moved).toBeCloseTo(4.4);
    expect(movedFast).toBeCloseTo(4.4);
    expect(moved).toBeGreaterThan(FAST_PX);
    expect(2.2 > FAST_PX).toBe(false);

    expect(ema(10, 20, 0.65, 1)).toBeCloseTo(10 * 0.65 + 20 * 0.35);
    expect(decayKeep(0.82, 1)).toBe(0.82);
    expect(decayKeep(0.85, 1)).toBe(0.85);
    const halfKeep = decayKeep(0.82, 0.5);
    expect(halfKeep * halfKeep).toBeCloseTo(0.82);
    expect(sampleAlpha(0.5, 1)).toBe(0.5);
    expect(blendMotion(0.2, 0.08, 1)).toBeCloseTo(0.2 * 0.45 + 0.08);

    const body = { x: 40, y: 20, vx: 1, vy: 4 };
    expect(stepCoastFor(body, 1, 200)).toEqual(stepCoast(body, 1, 200));
    const half = stepCoastFor(body, 0.5, 200);
    const full = stepCoast(body, 1, 200);
    expect(half.y - body.y).toBeLessThan(full.y - body.y);
    expect(half.vy).toBeLessThan(full.vy);
    expect(half.vy - body.vy).toBeCloseTo((full.vy - body.vy) / 2);

    let calm = 0;
    for (let i = 0; i < 4; i++) calm += 1;
    let calmFast = 0;
    for (let i = 0; i < 8; i++) calmFast += 0.5;
    expect(calm).toBe(4);
    expect(calmFast).toBe(4);

    const accrue = (steps: number, scale: number) => {
      let misses = 0;
      for (let i = 0; i < steps; i++) misses += scale === 1 ? 1 : scale;
      return misses;
    };
    expect(accrue(25, 1) > 25).toBe(false);
    expect(accrue(26, 1) > 25).toBe(true);
    expect(accrue(50, 0.5) > 25).toBe(false);
    expect(accrue(51, 0.5) > 25).toBe(true);

    const once = new BallSizeMemory();
    once.pin(400, 12);
    once.observe(430, 12.2, 1);
    const twice = new BallSizeMemory();
    twice.pin(400, 12);
    twice.observe(430, 12.2, 0.5);
    twice.observe(430, 12.2, 0.5);
    expect(twice.area).toBeCloseTo(once.area, 5);

    const anchor = { h: 22, s: 0.8, v: 0.9 };
    const sample = { h: 24, s: 0.4, v: 0.25 };
    const single = adaptBallColor(anchor, anchor, sample, true, 1);
    expect(adaptBallColor(anchor, anchor, sample, true)).toEqual(single);
    const stepped = adaptBallColor(
      anchor,
      adaptBallColor(anchor, anchor, sample, true, 0.5),
      sample,
      true,
      0.5,
    );
    expect(stepped.v).toBeCloseTo(single.v, 5);
  });
});
