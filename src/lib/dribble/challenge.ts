export const CHALLENGE_MS = 30_000;
export const ARM_MS = 3_000;

export type ArmLabel = "3" | "2" | "1" | "GO";

export function armLabel(elapsedMs: number): ArmLabel {
  if (elapsedMs < 1000) return "3";
  if (elapsedMs < 2000) return "2";
  if (elapsedMs < 3000) return "1";
  return "GO";
}

/** Whole seconds still showing, from 30 down to 1. Zero means time is up. */
export function challengeSecondsLeft(now: number, endsAt: number): number {
  const left = endsAt - now;
  if (left <= 0) return 0;
  return Math.ceil(left / 1000);
}

export function bounceWord(count: number): string {
  return count === 1 ? "bounce" : "bounces";
}

export function resultTitle(score: number, previousBest: number | null, improved: boolean): string {
  if (score <= 0) return "No bounces that time";
  if (improved) return "New personal best";
  if (previousBest != null && score === previousBest) return "You matched your best";
  return "Time";
}

export function resultDetail(
  score: number,
  previousBest: number | null,
  improved: boolean,
  savedOn: "player" | "phone" = "player",
): string {
  const place = savedOn === "phone" ? "on this phone" : "for this player";
  if (score <= 0) {
    return "The ring has to sit on the ball. Tap the ball, then try a bigger bounce.";
  }
  if (improved && previousBest == null) return `That's the first score saved ${place}.`;
  if (improved) return `The old best was ${previousBest}. This one takes its place.`;
  if (previousBest != null && score === previousBest) {
    return "One more bounce next time sets a new best.";
  }
  if (previousBest != null) {
    return savedOn === "phone"
      ? `The best on this phone is still ${previousBest}.`
      : `The best for this player is still ${previousBest}.`;
  }
  return "Try the challenge again whenever you want.";
}
