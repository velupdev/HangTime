import { describe, expect, it } from "./expect-shim.ts";
import {
  coverTransform,
  imageNormToStage,
  displayToSource,
  fitTransform,
  orientedSize,
  rotatePoint,
  rotationToUpright,
  sourceToDisplay,
} from "./geometry.ts";
import { challengeSecondsLeft, armLabel, resultTitle } from "./challenge.ts";
import { isBetterScore } from "./storage.ts";

describe("cover mapping", () => {
  it("keeps the center of a portrait video in the center of a landscape screen", () => {
    const transform = coverTransform(100, 200, 400, 300);
    const center = sourceToDisplay(50, 100, transform, false, 400);
    expect(center.x).toBeCloseTo(200);
    expect(center.y).toBeCloseTo(150);
    const back = displayToSource(center.x, center.y, transform, false, 400);
    expect(back.x).toBeCloseTo(50);
    expect(back.y).toBeCloseTo(100);
  });

  it("maps a 1920x1080 stream shown on a portrait phone", () => {
    const stageW = 430;
    const stageH = 932;
    const cover = coverTransform(1920, 1080, stageW, stageH);
    const center = sourceToDisplay(960, 540, cover, false, stageW);
    expect(center.x).toBeCloseTo(stageW / 2);
    expect(center.y).toBeCloseTo(stageH / 2);
    const back = displayToSource(center.x, center.y, cover, false, stageW);
    expect(back.x).toBeCloseTo(960);
    expect(back.y).toBeCloseTo(540);

    const contain = fitTransform(1920, 1080, stageW, stageH, "contain");
    const contained = sourceToDisplay(960, 540, contain, false, stageW);
    expect(contained.x).toBeCloseTo(stageW / 2);
    const above = displayToSource(stageW / 2, 8, contain, false, stageW);
    expect(above.y).toBeLessThan(0);

    // The buffer is sideways, so rotate it upright before placing the ball.
    expect(rotationToUpright(1920, 1080, true, false)).toBe(90);
    expect(orientedSize(1920, 1080, 90)).toEqual({ width: 1080, height: 1920 });
    const upright = rotatePoint(1700, 540, 1920, 1080, 90);
    expect(upright.x).toBeCloseTo(540);
    expect(upright.y).toBeCloseTo(1700);
    const portrait = coverTransform(1080, 1920, stageW, stageH);
    const onScreen = sourceToDisplay(upright.x, upright.y, portrait, false, stageW);
    expect(onScreen.x).toBeGreaterThan(stageW * 0.35);
    expect(onScreen.x).toBeLessThan(stageW * 0.65);
    expect(onScreen.y).toBeGreaterThan(stageH * 0.7);
    const roundTrip = displayToSource(onScreen.x, onScreen.y, portrait, false, stageW);
    expect(roundTrip.x).toBeCloseTo(upright.x);
    expect(roundTrip.y).toBeCloseTo(upright.y);
  });

  it("samples the front-camera pixel under the finger, not the mirrored twin or the face", () => {
    const stageW = 390;
    const stageH = 844;
    const imageW = 1080;
    const imageH = 1920;
    const transform = coverTransform(imageW, imageH, stageW, stageH);
    const ball = { x: 820, y: 1280 };
    const face = { x: 540, y: 280 };
    const ballOnScreen = sourceToDisplay(ball.x, ball.y, transform, true, stageW);
    const faceOnScreen = sourceToDisplay(face.x, face.y, transform, true, stageW);
    expect(ballOnScreen.y).toBeGreaterThan(faceOnScreen.y + 80);
    const sampled = displayToSource(ballOnScreen.x, ballOnScreen.y, transform, true, stageW);
    expect(sampled.x).toBeCloseTo(ball.x, 0);
    expect(sampled.y).toBeCloseTo(ball.y, 0);
    expect(Math.hypot(sampled.x - face.x, sampled.y - face.y)).toBeGreaterThan(400);
    const offCenter = sourceToDisplay(200, 1400, transform, true, stageW);
    const back = displayToSource(offCenter.x, offCenter.y, transform, true, stageW);
    expect(back.x).toBeCloseTo(200, 0);
    expect(back.y).toBeCloseTo(1400, 0);
    const unmirrored = sourceToDisplay(200, 1400, transform, false, stageW);
    expect(offCenter.x).toBeCloseTo(stageW - unmirrored.x, 0);
  });

  it("keeps the bottom of a side-cropped camera image on the bottom of the screen", () => {
    const bottom = imageNormToStage(0.5, 1, 1080, 1440, 390, 844, false);
    expect(bottom.y).toBeCloseTo(1, 2);
    expect(bottom.x).toBeCloseTo(0.5, 2);
    const wide = imageNormToStage(0.5, 1, 1080, 1920, 800, 450, false);
    expect(wide.y).toBeGreaterThan(1);
    const croppedTop = imageNormToStage(0.5, 0, 1080, 1920, 800, 450, false);
    expect(croppedTop.y).toBeLessThan(0);
  });

  it("mirrors the front camera and round-trips a tap", () => {
    const transform = coverTransform(1280, 720, 390, 844);
    const shown = sourceToDisplay(200, 360, transform, true, 390);
    const raw = sourceToDisplay(200, 360, transform, false, 390);
    expect(shown.x).toBeCloseTo(390 - raw.x);
    const source = displayToSource(shown.x, shown.y, transform, true, 390);
    expect(source.x).toBeCloseTo(200);
    expect(source.y).toBeCloseTo(360);
  });
});

describe("challenge and bests", () => {
  it("counts the get-ready call and the 30 second clock", () => {
    expect(armLabel(0)).toBe("3");
    expect(armLabel(1500)).toBe("2");
    expect(armLabel(2500)).toBe("1");
    expect(armLabel(3000)).toBe("GO");
    expect(challengeSecondsLeft(0, 30_000)).toBe(30);
    expect(challengeSecondsLeft(29_100, 30_000)).toBe(1);
    expect(challengeSecondsLeft(30_000, 30_000)).toBe(0);
  });

  it("saves a best only when the new score is higher", () => {
    expect(isBetterScore(0, null)).toBe(false);
    expect(isBetterScore(4, null)).toBe(true);
    expect(isBetterScore(4, 4)).toBe(false);
    expect(isBetterScore(5, 4)).toBe(true);
    expect(resultTitle(0, 4, false)).toBe("No bounces that time");
    expect(resultTitle(8, 4, true)).toBe("New personal best");
    expect(resultTitle(4, 4, false)).toBe("You matched your best");
  });
});
