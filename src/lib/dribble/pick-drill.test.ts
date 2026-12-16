import { describe, expect, it } from "./expect-shim.ts";
import { cameraAwaitingDrillChoice, showPickDrillButton } from "./status.ts";

const idleCamera = {
  mode: "camera" as const,
  phase: "idle" as const,
  cameraState: "on" as const,
  calibrating: false,
  showCircle: false,
  ballReady: false,
  armTap: false,
  placing: false,
};

describe("pick your drill", () => {
  it("shows on an idle camera and hides once the list is open", () => {
    expect(showPickDrillButton({ ...idleCamera, pickerOpen: false })).toBe(true);
    expect(showPickDrillButton({ ...idleCamera, cameraState: "starting", pickerOpen: false })).toBe(
      true,
    );
    expect(showPickDrillButton({ ...idleCamera, pickerOpen: true })).toBe(false);
    expect(cameraAwaitingDrillChoice(idleCamera)).toBe(true);
    expect(cameraAwaitingDrillChoice({ ...idleCamera, phase: "free" })).toBe(false);
  });

  it("stays off the calibration circle, the lock flash, and every active phase", () => {
    for (const phase of [
      "placing",
      "arming",
      "free",
      "challenge",
      "result",
      "drill",
      "drill-result",
    ] as const) {
      expect(showPickDrillButton({ ...idleCamera, phase, pickerOpen: false })).toBe(false);
    }
    expect(showPickDrillButton({ ...idleCamera, calibrating: true, pickerOpen: false })).toBe(
      false,
    );
    expect(showPickDrillButton({ ...idleCamera, showCircle: true, pickerOpen: false })).toBe(false);
    expect(showPickDrillButton({ ...idleCamera, ballReady: true, pickerOpen: false })).toBe(false);
    expect(showPickDrillButton({ ...idleCamera, armTap: true, pickerOpen: false })).toBe(false);
    expect(showPickDrillButton({ ...idleCamera, placing: true, pickerOpen: false })).toBe(false);
    expect(showPickDrillButton({ ...idleCamera, cameraState: "error", pickerOpen: false })).toBe(
      false,
    );
    expect(showPickDrillButton({ ...idleCamera, mode: "demo", pickerOpen: false })).toBe(false);
  });
});
