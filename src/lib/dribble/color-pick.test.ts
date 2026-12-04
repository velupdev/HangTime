import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ORANGE_BALL } from "./color.ts";
import {
  RETAP_PROMPT,
  acceptColorSample,
  colorSourceLabel,
  resetToOrange,
  retapBallColor,
  tapSamplesColor,
} from "./color-pick.ts";

const custom = { h: 40, s: 0.7, v: 0.8 };

describe("ball color retap", () => {
  it("arms a new tap and closes the sheet without keeping the lock", () => {
    const next = retapBallColor({
      target: custom,
      calibrated: true,
      armTap: false,
      sheetOpen: true,
    });
    assert.equal(next.armTap, true);
    assert.equal(next.sheetOpen, false);
    assert.equal(next.calibrated, true);
    assert.equal(RETAP_PROMPT, "Tap the ball on your screen");
    assert.equal(tapSamplesColor({ armTap: next.armTap, phase: "drill" }), true);

    const picked = acceptColorSample(next, { h: 18, s: 0.9, v: 0.95 });
    assert.equal(picked.armTap, false);
    assert.equal(picked.calibrated, true);
    assert.equal(picked.target.h, 18);
    assert.equal(colorSourceLabel(picked.calibrated), "Custom color");
  });

  it("resets tracking to the default orange ball and clears the custom color", () => {
    const next = resetToOrange({
      target: custom,
      calibrated: true,
      armTap: true,
      sheetOpen: true,
    });
    assert.deepEqual(next.target, ORANGE_BALL);
    assert.equal(next.calibrated, false);
    assert.equal(next.armTap, false);
    assert.equal(next.sheetOpen, true);
    assert.equal(colorSourceLabel(next.calibrated), "Default orange");
    assert.equal(tapSamplesColor({ armTap: false, phase: "drill" }), false);
    assert.equal(tapSamplesColor({ armTap: false, phase: "idle" }), true);
    assert.equal(tapSamplesColor({ armTap: false, phase: "idle", calibrating: true }), false);
  });
});
