import { Link } from "@tanstack/react-router";
import { UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export function SuiteHub() {
  const { user, isPending } = useCurrentUserState();

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-8 px-4 py-6 sm:px-6 sm:py-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
            Basketball training
          </p>
          <h1 className="font-display text-5xl font-extrabold tracking-wide text-fg sm:text-6xl">
            HangTime Plus
          </h1>
        </div>
        <nav className="flex flex-wrap items-center gap-2">
          <Link
            to="/plus"
            className="inline-flex h-11 min-h-11 items-center rounded-md px-3 text-sm font-semibold text-fg hover:bg-fg/8"
          >
            Roster
          </Link>
          {isPending ? (
            <div className="h-11 w-24 animate-pulse rounded-md bg-surface" />
          ) : user ? (
            <UserButton />
          ) : (
            <Link
              to="/login"
              className="inline-flex h-11 min-h-11 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-fg"
            >
              Sign in
            </Link>
          )}
        </nav>
      </header>

      <p className="max-w-xl text-base text-muted">
        Two ways to train. Measure a vertical, or count dribbles with the front camera. The video
        stays on your phone.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          to="/jump"
          data-testid="hub-jump"
          className="flex min-h-56 flex-col justify-between rounded-lg bg-surface p-6 shadow-[var(--shadow-border)] ring-1 ring-primary/40"
        >
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">Jump Lab</p>
            <h2 className="font-display mt-2 text-4xl font-extrabold tracking-wide text-fg">
              Measure your vertical
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Film a jump, mark takeoff and landing, and get a height. Free, no account.
            </p>
          </div>
          <p className="mt-6 text-sm font-semibold text-primary">Open Jump Lab</p>
        </Link>

        <Link
          to="/dribble"
          data-testid="hub-dribble"
          className="flex min-h-56 flex-col justify-between rounded-lg bg-[#1c1612] p-6 shadow-[var(--shadow-border)] ring-1 ring-[#ff6a1a]/50"
        >
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-[#ff6a1a] uppercase">
              Dribble Lab
            </p>
            <h2 className="font-display mt-2 text-4xl font-extrabold tracking-wide text-[#fff4ea]">
              Track the ball
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#c4a898]">
              Front camera counts bounces. The 30-second challenge is free. Target drills and
              saved player history come with Plus.
            </p>
          </div>
          <p className="mt-6 text-sm font-semibold text-[#ff6a1a]">Open Dribble Lab</p>
        </Link>
      </div>
    </div>
  );
}
