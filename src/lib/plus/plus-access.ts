/**
 * How Dribble Lab should treat drills and roster saves.
 *
 * A signed-in person's check has to finish before we call them free.
 * A failed check is not the same as "no Plus" — that was showing
 * "Upgrade to Plus" to people who already pay.
 * Both `paid` and `comp` rows in plus_members are real memberships.
 */
export type DribbleAccess = "loading" | "member" | "free" | "error";

export function dribbleAccess(input: {
  authReady: boolean;
  userId: string | null;
  checkReady: boolean;
  isPlus: boolean;
  checkFailed: boolean;
}): DribbleAccess {
  if (!input.authReady) return "loading";
  if (!input.userId) return "free";
  if (!input.checkReady) return "loading";
  if (input.checkFailed) return "error";
  return input.isPlus ? "member" : "free";
}

/** A plus_members row unlocks Plus. Paid purchases and gifted (`comp`) rows both count. */
export function rowGrantsPlus(source: string | null | undefined, present: boolean): boolean {
  if (!present) return false;
  return source == null || source === "paid" || source === "comp";
}
