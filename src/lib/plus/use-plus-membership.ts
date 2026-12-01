import { useEffect, useState } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getPlusStatus } from "@/lib/plus/server";

/**
 * One Plus check for the jump page, the roster, and Dribble Lab.
 *
 * The session user object is a new value on every render, so this keys off
 * `user.id`. Drills stay locked only after this user's check has finished
 * and said they are not a member. A thrown request is an error, not "free".
 */
export function usePlusMembership() {
  const { user, isPending } = useCurrentUserState();
  const userId = user?.id ?? null;
  const [checkedFor, setCheckedFor] = useState<string | null>(null);
  const [isPlus, setIsPlus] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (isPending) return;
    if (!userId) {
      setCheckedFor(null);
      setIsPlus(false);
      setIsAdmin(false);
      setFailed(false);
      return;
    }
    let cancelled = false;
    void getPlusStatus()
      .then((status) => {
        if (cancelled) return;
        setIsPlus(status.plus === true);
        setIsAdmin(status.admin === true);
        setFailed(false);
        setCheckedFor(userId);
      })
      .catch(() => {
        if (cancelled) return;
        setIsPlus(false);
        setIsAdmin(false);
        setFailed(true);
        setCheckedFor(userId);
      });
    return () => {
      cancelled = true;
    };
  }, [isPending, userId, attempt]);

  const checkReady = userId === null || checkedFor === userId;
  return {
    user,
    userId,
    /** The session request has finished. The Plus lookup may still be running. */
    authReady: !isPending,
    /** Auth has settled and, if someone is signed in, their Plus check has too. */
    ready: !isPending && checkReady,
    isPlus: !isPending && checkReady && userId !== null && isPlus && !failed,
    isAdmin: !isPending && checkReady && isAdmin && !failed,
    failed: !isPending && checkReady && userId !== null && failed,
    retry: () => setAttempt((n) => n + 1),
    /** After a successful checkout, skip waiting for another round trip. */
    markMember: () => {
      setIsPlus(true);
      setFailed(false);
      setCheckedFor(userId);
    },
  };
}
