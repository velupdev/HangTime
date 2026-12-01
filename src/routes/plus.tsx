import { createFileRoute, Link } from "@tanstack/react-router";
import { CoachPortal } from "@/components/plus/coach-portal";
import { PlusPaywall } from "@/components/plus/paywall";
import { RedirectToSignIn, SignInGate, UserButton } from "@/lib/auth/gates";
import { usePlusMembership } from "@/lib/plus/use-plus-membership";

export const Route = createFileRoute("/plus")({ component: PlusPage });

function PlusPage() {
  const { user, ready, isPlus, isAdmin, failed, markMember } = usePlusMembership();

  if (!ready) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10">
        <div className="h-11 w-48 animate-pulse rounded-md bg-surface" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
            Track over time
          </p>
          <h1 className="font-display text-4xl font-extrabold tracking-wide sm:text-5xl">
            HangTime Plus
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/dribble"
            className="inline-flex h-11 min-h-11 items-center rounded-md bg-[#ff6a1a] px-4 text-sm font-semibold text-[#1a0d06]"
          >
            Dribble Lab
          </Link>
          <Link
            to="/jump"
            className="inline-flex h-11 min-h-11 items-center rounded-md px-3 text-sm font-semibold text-muted hover:text-fg"
          >
            Jump Lab
          </Link>
          <Link
            to="/"
            className="inline-flex h-11 min-h-11 items-center rounded-md px-3 text-sm font-semibold text-muted hover:text-fg"
          >
            Home
          </Link>
          {isAdmin ? (
            <Link
              to="/admin"
              className="inline-flex h-11 min-h-11 items-center rounded-md px-3 text-sm font-semibold text-muted hover:text-fg"
            >
              Users
            </Link>
          ) : null}
          {user ? <UserButton /> : null}
        </div>
      </header>

      <SignInGate fallback={<RedirectToSignIn />}>
        {failed ? (
          <p className="text-sm text-muted">Couldn't confirm HangTime Plus. Refresh and try again.</p>
        ) : isPlus ? (
          <CoachPortal />
        ) : (
          <PlusPaywall onUnlocked={markMember} />
        )}
      </SignInGate>
    </div>
  );
}
