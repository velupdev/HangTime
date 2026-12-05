import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Camera, CircleHelp } from "lucide-react";
import { Button } from "@/components/dribble/ui/button";
import { UserButton } from "@/lib/auth/gates";
import { drillLabel, type DribbleSessionRow } from "@/lib/dribble/history-model";
import { formatSplit } from "@/lib/dribble/drills";
import type { BestRecord } from "@/lib/dribble/storage";
import type { PlayerRow } from "@/lib/plus/server";

const steps = [
  "Use the front camera, propped so you can see the screen.",
  "Frame your hips and the floor. Your right hand is on the right side of the picture.",
  "When a drill or the timer starts, hold the ball on your body. Chest if you're shorter, hips if you're taller. Step forward or back until the circle fills up. That sets your distance. Use the same spot every time.",
];

function formatWhen(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function HomeScreen({
  plus,
  signedIn,
  best,
  error,
  playerName,
  players,
  playerId,
  recent,
  onSelectPlayer,
  onAddPlayer,
  onCamera,
  onHelp,
}: {
  plus: boolean;
  signedIn: boolean;
  best: BestRecord | null;
  error: string | null;
  playerName: string | null;
  players: PlayerRow[];
  playerId: number | null;
  recent: DribbleSessionRow[];
  onSelectPlayer: (id: number) => void;
  onAddPlayer: (name: string) => Promise<void>;
  onCamera: () => void;
  onHelp: () => void;
}) {
  const [adding, setAdding] = useState("");
  const when = best ? formatWhen(best.at) : "";
  async function addPlayer(event: FormEvent) {
    event.preventDefault();
    const trimmed = adding.trim();
    if (!trimmed) return;
    await onAddPlayer(trimmed);
    setAdding("");
  }
  return (
    <div className="absolute inset-0 overflow-y-auto bg-court" data-testid="dribble-home">
      <div className="mx-auto flex min-h-full w-full max-w-lg flex-col px-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <nav className="flex flex-wrap items-center gap-2">
          <Link
            to="/"
            className="inline-flex h-11 min-h-11 items-center rounded-md px-3 text-sm font-semibold text-[#fff4ea]/70 hover:text-[#fff4ea]"
          >
            Home
          </Link>
          <Link
            to="/jump"
            className="inline-flex h-11 min-h-11 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-fg"
          >
            Jump Lab
          </Link>
          {plus ? (
            <Link
              to="/plus"
              className="inline-flex h-11 min-h-11 items-center rounded-md px-3 text-sm font-semibold text-[#fff4ea]/80 hover:text-[#fff4ea]"
            >
              Roster
            </Link>
          ) : null}
          {signedIn ? (
            <UserButton />
          ) : (
            <Link
              to="/login"
              className="inline-flex h-11 min-h-11 items-center rounded-md px-3 text-sm font-semibold text-[#fff4ea]/70 hover:text-[#fff4ea]"
            >
              Sign in
            </Link>
          )}
        </nav>
        <h1 className="mt-1 font-display text-5xl leading-none font-extrabold tracking-wide text-paper">
          Count the ball
        </h1>
        <p className="mt-3 max-w-sm text-lg leading-snug text-paper/80">
          Front camera, on this phone. The counter is free. Target drills and roster history come
          with HangTime Plus. The video is never uploaded.
        </p>
        <div className="my-6 flex flex-col items-center" aria-hidden>
          <div className="ball-bob relative size-36 overflow-hidden rounded-full bg-[radial-gradient(circle_at_32%_30%,#ffb067,#ff6a1a_58%,#c2410c)] shadow-[0_18px_30px_rgba(0,0,0,0.35)]">
            <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden="true">
              <g fill="none" stroke="#1a120e" strokeWidth="2.4">
                <circle cx="50" cy="50" r="48.8" />
                <path d="M50 1.2V98.8M1.2 50H98.8" />
                <circle cx="-3.7" cy="50" r="34.6" />
                <circle cx="103.7" cy="50" r="34.6" />
              </g>
            </svg>
          </div>
          <div className="h-3 w-24 -translate-y-1 rounded-full bg-black/40 blur-[1px]" />
        </div>
        <section className="mt-auto rounded-t-[2rem] bg-[#1c1612] px-5 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-[#fff4ea]">
          {plus && players.length > 1 && playerId != null ? (
            <label className="mb-4 block text-sm font-semibold">
              Who is practicing
              <select
                value={playerId}
                onChange={(event) => onSelectPlayer(Number(event.target.value))}
                className="mt-1 h-12 w-full rounded-2xl bg-[#110e0c] px-3 text-base text-[#fff4ea]"
                data-testid="dribble-player"
              >
                {players.map((player) => (
                  <option key={player.id} value={player.id}>
                    {player.name}
                    {player.group_name ? ` · ${player.group_name}` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {plus && players.length === 1 && playerName ? (
            <p className="mb-4 text-sm font-semibold text-[#fff4ea]/80">
              Practicing as <span className="text-hoop">{playerName}</span>
            </p>
          ) : null}
          {plus && players.length === 0 ? (
            <form onSubmit={(event) => void addPlayer(event)} className="mb-4 flex flex-col gap-2">
              <p className="text-sm font-semibold">Add a player to save rounds to the roster.</p>
              <input
                value={adding}
                onChange={(event) => setAdding(event.target.value)}
                placeholder="Player name"
                className="h-12 rounded-2xl bg-[#110e0c] px-3 text-base text-[#fff4ea]"
                data-testid="dribble-new-player"
              />
              <Button type="submit" size="sm" disabled={!adding.trim()}>
                Add player
              </Button>
            </form>
          ) : null}
          <h2 className="font-display text-2xl font-extrabold tracking-wide">Set it up</h2>
          <ol className="mt-4 space-y-3">
            {steps.map((step, index) => (
              <li key={step} className="flex items-start gap-3 text-base font-medium">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-hoop text-sm font-bold text-ink">
                  {index + 1}
                </span>
                <span className="pt-1 leading-snug">{step}</span>
              </li>
            ))}
          </ol>
          {recent.length > 0 ? (
            <ul className="mt-3 space-y-1 text-sm text-[#fff4ea]/80" data-testid="dribble-recent">
              {recent.slice(0, 4).map((row) => (
                <li key={row.id} className="flex justify-between gap-3">
                  <span>{drillLabel(row.drill)}</span>
                  <span className="tabular-nums">
                    {row.hits} {row.drill === "challenge" ? "bounces" : "hits"}
                    {row.fastestSplitMs != null ? ` · ${formatSplit(row.fastestSplitMs)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {error ? <p className="mt-3 text-sm font-semibold text-coral">{error}</p> : null}
          <div className="mt-4 flex flex-col gap-2">
            <Button size="lg" className="w-full" onClick={onCamera} data-testid="dribble-camera">
              <Camera aria-hidden />
              Turn on the camera
            </Button>
            <Button size="sm" variant="ghost" className="w-full bg-white/10" onClick={onHelp}>
              <CircleHelp aria-hidden />
              How to set the phone
            </Button>
          </div>
          {!plus ? (
            <div className="mt-4 rounded-2xl bg-white/10 px-3 py-3" data-testid="dribble-plus-info">
              <p className="text-xs font-semibold tracking-[0.16em] text-hoop uppercase">
                HangTime Plus
              </p>
              <p className="mt-1 text-sm leading-snug">
                Target drills with split times, saved to a player: Right-hand pound, Left-hand
                pound, Crossover, and Pound crossover.
              </p>
              <div className="mt-3 flex flex-col gap-2">
                {signedIn ? null : (
                  <a
                    href="/login?callbackURL=/dribble"
                    className="inline-flex h-11 items-center justify-center rounded-2xl bg-hoop text-sm font-semibold text-ink"
                  >
                    Sign in
                  </a>
                )}
                <Link
                  to="/plus"
                  className="inline-flex h-11 items-center justify-center rounded-2xl bg-white/10 text-sm font-semibold"
                >
                  Get HangTime Plus
                </Link>
              </div>
            </div>
          ) : best ? (
            <p className="mt-4 rounded-2xl bg-white/10 px-3 py-3 text-sm font-semibold">
              Best 30-second challenge: {best.score}
              {when ? ` · ${when}` : ""}
            </p>
          ) : null}
          <p className="mt-4 text-center text-xs font-medium text-[#fff4ea]/60">
            An orange ball works right away. Tap any bright ball to teach a new color.
          </p>
        </section>
      </div>
    </div>
  );
}

export { HomeScreen };
