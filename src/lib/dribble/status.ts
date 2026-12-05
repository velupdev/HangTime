/** Shown before a drill or the 30-second timer locks the ball. */
export const CALIBRATE_DIRECTIONS =
  "Hold the ball on your body. Chest if you're shorter, hips if you're taller. Step forward or back until the circle fills up. That sets your distance from the camera. Use the same spot every time.";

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
