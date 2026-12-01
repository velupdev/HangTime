import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { listDribbleHistory, type DribbleHistory } from "@/lib/dribble/server";
import { dribbleAccess } from "@/lib/plus/plus-access";
import { usePlusMembership } from "@/lib/plus/use-plus-membership";
import { addPlayer, listPlayers, listTeams, type PlayerRow } from "@/lib/plus/server";

const DribbleLab = lazy(() => import("@/components/dribble/dribble-lab"));

const emptyHistory: DribbleHistory = { sessions: [], bests: [] };

export function DribbleGate() {
  const membership = usePlusMembership();
  const access = dribbleAccess({
    authReady: membership.authReady,
    userId: membership.userId,
    checkReady: membership.ready,
    isPlus: membership.isPlus,
    checkFailed: membership.failed,
  });
  const plus = access === "member";
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [teamId, setTeamId] = useState<number | null>(null);
  const [playerId, setPlayerId] = useState<number | null>(null);
  const [history, setHistory] = useState<DribbleHistory>(emptyHistory);
  const [error, setError] = useState<string | null>(null);
  const playerIdRef = useRef<number | null>(null);
  playerIdRef.current = playerId;

  const loadRoster = useCallback(async () => {
    const teams = await listTeams();
    const id = teams[0]?.id ?? null;
    setTeamId(id);
    const rows = await listPlayers({ data: id });
    setPlayers(rows);
    setPlayerId((current) => {
      if (current && rows.some((player) => player.id === current)) return current;
      return rows[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    if (!plus) return;
    void loadRoster().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Could not load the roster.");
    });
  }, [plus, loadRoster]);

  const refreshHistory = useCallback(async (id: number) => {
    const next = await listDribbleHistory({ data: id });
    if (playerIdRef.current !== id) return;
    setHistory(next);
  }, []);

  useEffect(() => {
    if (!plus || playerId == null) {
      setHistory(emptyHistory);
      return;
    }
    let cancelled = false;
    setHistory(emptyHistory);
    void listDribbleHistory({ data: playerId })
      .then((next) => {
        if (!cancelled) setHistory(next);
      })
      .catch(() => {
        if (!cancelled) setHistory(emptyHistory);
      });
    return () => {
      cancelled = true;
    };
  }, [plus, playerId]);

  async function onAddName(nextName: string) {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    setError(null);
    try {
      const row = await addPlayer({ data: { name: trimmed, teamId, groupName: "" } });
      if (row) {
        setPlayers((prev) => [...prev, row]);
        setPlayerId(row.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add that player.");
    }
  }

  if (access === "loading") {
    return (
      <div className="dribble-lab flex min-h-dvh items-center justify-center bg-court text-paper">
        <p className="text-sm font-semibold tracking-[0.18em] text-hoop uppercase">Dribble Lab</p>
      </div>
    );
  }

  if (access === "error") {
    return (
      <div className="dribble-lab mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-5 text-paper">
        <p className="text-sm font-semibold tracking-[0.18em] text-hoop uppercase">HangTime Plus</p>
        <h1 className="font-display text-4xl font-extrabold tracking-wide">
          We couldn't confirm Plus
        </h1>
        <p className="text-sm text-paper/80">
          You're signed in. The membership check didn't finish, so drills stay closed until it
          does. This is not an upgrade prompt.
        </p>
        <button
          type="button"
          className="h-12 rounded-2xl bg-hoop text-base font-semibold text-ink"
          onClick={membership.retry}
        >
          Try again
        </button>
      </div>
    );
  }

  const member = access === "member";
  const player = players.find((row) => row.id === playerId) ?? null;

  return (
    <div className="dribble-lab relative h-dvh bg-court text-paper">
      <Suspense
        fallback={
          <div className="flex h-dvh items-center justify-center">
            <p className="text-sm font-semibold tracking-[0.18em] text-hoop uppercase">Loading</p>
          </div>
        }
      >
        <DribbleLab
          key={member ? (player?.id ?? "plus") : "free"}
          plus={member}
          signedIn={membership.userId !== null}
          playerId={member ? (player?.id ?? null) : null}
          playerName={member ? (player?.name ?? null) : null}
          players={member ? players : []}
          onSelectPlayer={setPlayerId}
          onAddPlayer={onAddName}
          history={member ? history : emptyHistory}
          onSaved={() => {
            if (player) void refreshHistory(player.id);
          }}
        />
      </Suspense>
      {error ? (
        <p className="pointer-events-none absolute right-3 bottom-3 left-3 rounded-xl bg-ink/90 px-3 py-2 text-sm text-coral">
          {error}
        </p>
      ) : null}
    </div>
  );
}
