/** One short line over the camera, above the circle, during the countdown and the lock. */
export const CALIBRATE_CUE = "Hold the ball to your body and put it in the circle.";

export type SessionPhase =
  "idle" | "placing" | "arming" | "free" | "challenge" | "result" | "drill" | "drill-result";
export type CameraState = "off" | "starting" | "on" | "error";
export type SessionMode = "camera" | "demo";

export function statusLine(input: {
  mode: SessionMode;
  cameraState: CameraState;
  found: boolean;
  calibrated: boolean;
  armTap: boolean;
  phase: SessionPhase;
  calibrating?: boolean;
}): string {
  if (input.calibrating) return "";
  if (input.phase === "placing") return "Slide the boxes, then start";
  if (input.phase === "drill") return "Hit the yellow box";
  if (input.phase === "drill-result") return "Round over";
  if (input.phase === "arming") return "Get ready";
  if (input.mode === "camera" && input.cameraState === "error") return "Camera isn't on";
  if (input.armTap) return "Tap the ball on your screen";
  if (input.mode === "demo") {
    return input.found ? "Practice ball locked" : "Looking for the practice ball";
  }
  if (input.cameraState === "starting") return "Starting the camera…";
  if (input.cameraState !== "on") return "Waiting for the camera";
  if (!input.calibrated) {
    return input.found
      ? "Orange ball locked. Tap it if the ring is in the wrong spot."
      : "Looking for an orange ball. Tap yours if you don't see a ring.";
  }
  return input.found ? "Ball locked" : "Looking for the ball";
}

/**
 * Camera is up and nothing else owns the middle of the picture.
 * The center "Pick your drill" button uses this, and stays up while the
 * drill list is open so the bottom row doesn't grow a second Drills control.
 */
export function cameraAwaitingDrillChoice(input: {
  mode: SessionMode;
  phase: SessionPhase;
  cameraState: CameraState;
  calibrating: boolean;
  showCircle: boolean;
  ballReady: boolean;
  armTap: boolean;
  placing: boolean;
}): boolean {
  if (input.mode !== "camera") return false;
  if (input.phase !== "idle") return false;
  if (input.cameraState !== "on" && input.cameraState !== "starting") return false;
  if (input.placing || input.calibrating || input.showCircle || input.ballReady || input.armTap) {
    return false;
  }
  return true;
}

/** Center drill button. Hidden while the drill list itself is open. */
export function showPickDrillButton(
  input: Parameters<typeof cameraAwaitingDrillChoice>[0] & { pickerOpen: boolean },
): boolean {
  return cameraAwaitingDrillChoice(input) && !input.pickerOpen;
}
