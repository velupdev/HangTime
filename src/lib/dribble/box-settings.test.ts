import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BOX_SCALE, FLOOR_CANVAS, HIP_CANVAS } from "./drills.ts";
import {
  defaultBoxSettings,
  loadBoxSettings,
  resetBoxSettings,
  resetCountKeepingBoxes,
  saveBoxSettings,
} from "./storage.ts";

function memoryStore() {
  const values = new Map<string, string>();
  return {
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
  };
}

describe("dribble box settings", () => {
  it("remembers floor, hip, and size across a reload and a counter reset", () => {
    const store = memoryStore();
    const tuned = saveBoxSettings({ floorY: 0.55, hipY: 0.31, scale: 1.1 }, store);

    const reloaded = loadBoxSettings(store);
    assert.equal(reloaded.floorY, tuned.floorY);
    assert.equal(reloaded.hipY, tuned.hipY);
    assert.equal(reloaded.scale, tuned.scale);

    const before = store.getItem("dribble-lab.boxes.v1");
    const reset = resetCountKeepingBoxes({ count: 14, boxes: reloaded });
    assert.equal(reset.count, 0);
    assert.equal(reset.boxes, reloaded);
    assert.equal(store.getItem("dribble-lab.boxes.v1"), before);
    assert.deepEqual(loadBoxSettings(store), reloaded);
  });

  it("clamps saved values to the slider bounds and can restore the defaults", () => {
    const store = memoryStore();
    const clamped = saveBoxSettings({ floorY: 9, hipY: -1, scale: 20 }, store);
    assert.equal(clamped.floorY, Math.max(FLOOR_CANVAS.low, FLOOR_CANVAS.high));
    assert.equal(clamped.hipY, Math.min(HIP_CANVAS.low, HIP_CANVAS.high));
    assert.equal(clamped.scale, BOX_SCALE.large);
    assert.deepEqual(loadBoxSettings(store), clamped);

    store.setItem("dribble-lab.boxes.v1", "{not json");
    assert.deepEqual(loadBoxSettings(store), defaultBoxSettings());

    const restored = resetBoxSettings(store);
    assert.deepEqual(restored, defaultBoxSettings());
    assert.deepEqual(loadBoxSettings(store), defaultBoxSettings());
  });
});
