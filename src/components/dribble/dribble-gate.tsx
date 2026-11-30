import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { addPlayer, listPlayers, listTeams, type PlayerRow } from "@/lib/plus/server";
import { listDribbleHistory, type DribbleHistory } from "@/lib/dribble/server";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getPlusStatus } from "@/lib/plus/server";

const DribbleLab = lazy(() => import("@/components/dribble/dribble-lab"));

const emptyHistory: DribbleHistory = { sessions: [], bests: [] };

export function DribbleGate() {
  const { user, isPending } = useCurrentUserState();
  const [plus, setPlus] = useState<boolean | null>(null);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [teamId, setTeamId] = useState<number | null>(null);
  const [playerId, setPlayerId] = useState<number | null>(null);
  const [history, setHistory] = useState<DribbleHistory>(emptyHistory);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const playerIdRef = useRef<number | null>(null);
  playerIdRef.current = playerId;

  useEffect(() => {
    if (isPending) return;
    if (!user) {
      setPlus(false);
      return;
    }
    void getPlusStatus()
      .then((status) => setPlus(status.plus))
      .catch(() => setPlus(false));
  }, [isPending, user]);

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

  async function onAdd(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      const row = await addPlayer({ data: { name: trimmed, teamId, groupName: "" } });
      setName("");
      if (row) {
        setPlayers((prev) => [...prev, row]);
        setPlayerId(row.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add that player.");
    } finally {
      setBusy(false);
    }
  }

  if (isPending || (user && plus === null)) {
    return (
      <div className="dribble-lab flex min-h-dvh items-center justify-center bg-court text-paper">
        <p className="text-sm font-semibold tracking-[0.18em] text-hoop uppercase">Dribble Lab</p>
      </div>
    );
  }

  if (!user || !plus) {
    return <DribbleUpsell signedIn={Boolean(user)} />;
  }

  const player = players.find((row) => row.id === playerId) ?? null;

  if (!player) {
    return (
      <div className="dribble-lab min-h-dvh bg-court px-5 py-8 text-paper">
        <div className="mx-auto flex max-w-md flex-col gap-4">
          <Link to="/" className="text-sm font-semibold text-paper/70 hover:text-paper">
            HangTime
          </Link>
          <p className="text-sm font-semibold tracking-[0.22em] text-hoop uppercase">Dribble Lab</p>
          <h1 className="font-display text-5xl leading-none font-extrabold tracking-wide">
            Who is dribbling?
          </h1>
          <p className="text-base text-paper/80">
            Add a name to the HangTime Plus roster. Finished 30-second rounds save to that player.
            The camera video stays on this phone.
          </p>
          <form onSubmit={(event) => void onAdd(event)} className="flex flex-col gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Player name"
              className="h-12 rounded-2xl bg-[#1c1612] px-3 text-base text-paper"
              data-testid="dribble-new-player"
            />
            <button
              type="submit"
              disabled={busy || !name.trim()}
              className="h-12 rounded-2xl bg-hoop text-base font-semibold text-ink disabled:opacity-50"
            >
              {busy ? "Adding…" : "Add player and start"}
            </button>
          </form>
          {error ? <p className="text-sm font-semibold text-coral">{error}</p> : null}
        </div>
      </div>
    );
  }

  return (
    <div className="dribble-lab h-dvh bg-court text-paper">
      <Suspense
        fallback={
          <div className="flex h-dvh items-center justify-center">
            <p className="text-sm font-semibold tracking-[0.18em] text-hoop uppercase">Loading</p>
          </div>
        }
      >
        <DribbleLab
          key={player.id}
          playerId={player.id}
          playerName={player.name}
          players={players}
          onSelectPlayer={setPlayerId}
          history={history}
          onSaved={() => {
            void refreshHistory(player.id);
          }}
        />
      </Suspense>
    </div>
  );
}

function DribbleUpsell({ signedIn }: { signedIn: boolean }) {
  return (
    <main
      className="dribble-lab mx-auto flex min-h-dvh max-w-lg flex-col px-5 py-8 text-paper"
      data-testid="dribble-upsell"
    >
      <Link to="/" className="text-sm font-semibold text-paper/70 hover:text-paper">
        HangTime
      </Link>
      <p className="mt-6 text-sm font-semibold tracking-[0.22em] text-hoop uppercase">
        Included with Plus
      </p>
      <h1 className="mt-1 font-display text-5xl leading-none font-extrabold tracking-wide">
        Dribble Lab
      </h1>
      <p className="mt-4 text-lg leading-snug text-paper/85">
        Prop the phone, use the front camera, and count real bounces. Right-hand pound, left-hand
        pound, crossover, a free counter, and a 30-second challenge. The video stays on the phone.
        Finished rounds save to the same roster as your jumps.
      </p>
      <ul className="mt-6 space-y-2 text-sm text-paper/80">
        <li>Orange ball tracking, with a tap to teach another color</li>
        <li>Hit counts, average split, and fastest split</li>
        <li>Personal bests on the player you already track in HangTime Plus</li>
      </ul>
      <div className="mt-8 flex flex-col gap-2">
        {signedIn ? (
          <Link
            to="/plus"
            className="inline-flex h-12 items-center justify-center rounded-2xl bg-hoop text-base font-semibold text-ink"
          >
            Unlock with HangTime Plus
          </Link>
        ) : (
          <a
            href="/login?callbackURL=/dribble"
            className="inline-flex h-12 items-center justify-center rounded-2xl bg-hoop text-base font-semibold text-ink"
          >
            Sign in to HangTime Plus
          </a>
        )}
        <Link
          to="/plus"
          className="inline-flex h-12 items-center justify-center rounded-2xl bg-white/10 text-base font-semibold"
        >
          See what Plus includes
        </Link>
      </div>
      <p className="mt-4 text-xs text-paper/60">
        Measuring a vertical on the home page stays free. Dribble Lab is part of a HangTime Plus
        membership, including gifted and coach-invite access.
      </p>
    </main>
  );
}
