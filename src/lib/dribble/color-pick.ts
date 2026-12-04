import { ORANGE_BALL, type ColorTarget } from "./color.ts";
import type { SessionPhase } from "./status.ts";

export type ColorPick = {
  target: ColorTarget;
  calibrated: boolean;
  /** When true, the next tap on the picture samples a new ball color. */
  armTap: boolean;
  sheetOpen: boolean;
};

export const RETAP_PROMPT = "Tap the ball on your screen";

export function colorSourceLabel(calibrated: boolean): "Custom color" | "Default orange" {
  return calibrated ? "Custom color" : "Default orange";
}

/**
 * Taps on the picture sample a color while a retap is armed, and also while
 * the session is idle so a paused screen can be corrected without a drill running.
 */
export function tapSamplesColor(input: {
  armTap: boolean;
  phase: SessionPhase;
  calibrating?: boolean;
}): boolean {
  if (input.armTap) return true;
  if (input.calibrating) return false;
  return input.phase === "idle";
}

/** Close the sheet and wait for the next tap to replace the locked color. */
export function retapBallColor(state: ColorPick): ColorPick {
  return {
    ...state,
    armTap: true,
    sheetOpen: false,
  };
}

/** Drop a custom sample and track the usual orange basketball again. */
export function resetToOrange(state: ColorPick): ColorPick {
  return {
    ...state,
    target: ORANGE_BALL,
    calibrated: false,
    armTap: false,
  };
}

export function acceptColorSample(state: ColorPick, color: ColorTarget): ColorPick {
  return {
    ...state,
    target: color,
    calibrated: true,
    armTap: false,
  };
}
