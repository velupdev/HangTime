import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { formatSplit } from "@/lib/dribble/drills";
import { heightTierLabel } from "@/lib/dribble/drills";
import { drillLabel, roundTitle, type DribbleHistory } from "@/lib/dribble/history-model";
import { deleteDribbleSession, listDribbleHistory } from "@/lib/dribble/server";

export function DribbleLog({ playerId, playerName }: { playerId: number; playerName: string }) {
  const [history, setHistory] = useState<DribbleHistory | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setHistory(null);
    void listDribbleHistory({ data: playerId })
      .then((next) => {
        if (!cancelled) setHistory(next);
      })
      .catch(() => {
        if (!cancelled) setHistory({ sessions: [], bests: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [playerId]);

  async function remove(id: number) {
    setBusy(true);
    setError(null);
    try {
      await deleteDribbleSession({ data: id });
      const next = await listDribbleHistory({ data: playerId });
      setHistory(next);
      setConfirmId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete that round.");
    } finally {
      setBusy(false);
    }
  }

  if (!history) {
    return <div className="mt-4 h-24 animate-pulse rounded-md bg-bg" />;
  }

  return (
    <div className="mt-4" data-testid="plus-dribble-history">
      <p className="text-sm text-muted">
        30-second rounds from Dribble Lab. Separate from jump height.{" "}
        <Link to="/dribble" className="font-semibold text-[#ff6a1a] hover:underline">
          Open Dribble Lab
        </Link>
      </p>
      {history.sessions.length === 0 ? (
        <p className="mt-3 text-sm text-muted">
          No dribble rounds for {playerName} yet. Finish a 30-second drill and it shows up here.
        </p>
      ) : (
        <>
          {history.bests.length > 0 ? (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {history.bests.map((best) => (
                <li key={best.drill} className="rounded-md bg-bg px-3 py-3">
                  <p className="text-xs font-semibold tracking-[0.16em] text-[#ff6a1a] uppercase">
                    Best
                  </p>
                  <p className="font-display text-xl font-extrabold tracking-wide">
                    {drillLabel(best.drill)}
                  </p>
                  <p className="font-display text-3xl font-extrabold tabular-nums text-[#ff6a1a]">
                    {best.hits}
                    <span className="ml-1 text-base text-muted">
                      {best.drill === "challenge" ? "bounces" : "hits"}
                    </span>
                  </p>
                  {best.fastestSplitMs != null ? (
                    <p className="text-sm text-muted">
                      Fastest split {formatSplit(best.fastestSplitMs)}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {error ? <p className="mt-3 text-sm text-coral">{error}</p> : null}
          <ul className="mt-4 divide-y divide-border">
            {history.sessions.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {roundTitle(row)}
                    {row.heightTier ? (
                      <span className="ml-2 rounded-full bg-fg/8 px-2 py-0.5 text-xs font-semibold tracking-wide text-muted uppercase">
                        {heightTierLabel(row.heightTier)}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-sm text-muted">
                    {row.createdAt.slice(0, 10)}
                    {row.averageSplitMs != null ? ` · avg ${formatSplit(row.averageSplitMs)}` : ""}
                    {row.fastestSplitMs != null
                      ? ` · fastest ${formatSplit(row.fastestSplitMs)}`
                      : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <p className="font-display text-2xl font-extrabold tabular-nums text-[#ff6a1a]">
                    {row.hits}
                  </p>
                  {confirmId === row.id ? (
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        data-testid="dribble-delete-confirm"
                        onClick={() => void remove(row.id)}
                      >
                        Delete
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => setConfirmId(null)}
                      >
                        Keep
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      data-testid={`dribble-delete-${row.id}`}
                      onClick={() => setConfirmId(row.id)}
                    >
                      Delete
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
