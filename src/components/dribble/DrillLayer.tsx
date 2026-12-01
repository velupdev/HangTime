import { Link } from "@tanstack/react-router";
import { Button } from "@/components/dribble/ui/button";
import { Slider } from "@/components/dribble/ui/slider";
import { DRILL_INFO, type DrillId, type NormRect } from "@/lib/dribble/drills";
import type { DrillRecord } from "@/lib/dribble/storage";

export type DrillChrome = {
  open: boolean;
  showBox: boolean;
  box: NormRect | null;
  label: string;
  hits: number;
  average: string;
  best: string;
  last: string;
  flash: number;
  swap: boolean;
  floorY: number;
  hipY: number;
  bests: Partial<Record<DrillId, DrillRecord>>;
  result: {
    name: string;
    hits: number;
    average: string;
    bestSplit: string;
    improvedHits: boolean;
    improvedSplit: boolean;
    savedHits: number;
    note?: string | null;
  } | null;
  onOpen: () => void;
  onClose: () => void;
  onStart: (id: DrillId) => void;
  onSwap: () => void;
  onFloor: (value: number) => void;
  onHip: (value: number) => void;
  onAgain: () => void;
  onDone: () => void;
  locked: boolean;
  signedIn: boolean;
};

const ORDER: DrillId[] = ["right-pound", "left-pound", "crossover"];

function DrillPicker({ drill }: { drill: DrillChrome }) {
  if (!drill.open) return null;
  return (
    <section
      className="pointer-events-auto max-h-[min(18rem,40dvh)] overflow-y-auto rounded-2xl bg-ink/92 p-3 text-paper"
      data-testid="dribble-drill-picker"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-2xl leading-none">Drills</h2>
        <Button size="sm" variant="ghost" className="bg-white/10" onClick={drill.onClose}>
          Close
        </Button>
      </div>
      {drill.locked ? (
        <div className="mt-3" data-testid="dribble-plus-prompt">
          <p className="text-sm leading-snug text-paper/85">
            Target drills and saved player history come with HangTime Plus. The counter and
            30-second challenge stay free.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {drill.signedIn ? (
              <Link
                to="/plus"
                className="inline-flex h-12 items-center justify-center rounded-2xl bg-hoop text-base font-semibold text-ink"
              >
                Upgrade to Plus
              </Link>
            ) : (
              <a
                href="/login?callbackURL=/dribble"
                className="inline-flex h-12 items-center justify-center rounded-2xl bg-hoop text-base font-semibold text-ink"
                data-testid="dribble-plus-signin"
              >
                Sign in
              </a>
            )}
          </div>
          <ul className="mt-3 space-y-1 text-sm font-semibold text-paper/70">
            {ORDER.map((id) => (
              <li key={id}>
                {DRILL_INFO[id].name}
                <span className="ml-2 text-xs font-medium tracking-wide text-hoop uppercase">
                  Plus
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
      <p className="mt-2 text-sm leading-snug text-paper/80">
        Front camera, about waist height, so you can see the screen. Frame your hips and the floor.
        Your right hand is on the right side of the picture.
      </p>
      <div className="mt-3 flex flex-col gap-2">
        {ORDER.map((id) => {
          const info = DRILL_INFO[id];
          const best = drill.bests[id];
          return (
            <Button
              key={id}
              size="default"
              variant="sun"
              className="h-auto w-full flex-col items-start gap-0 px-3 py-2 text-left"
              onClick={() => drill.onStart(id)}
              data-testid={`dribble-start-${id}`}
            >
              <span className="text-base">{info.name}</span>
              <span className="text-xs font-medium text-ink/70">
                {info.blurb}
                {best ? ` · Best ${best.hits} hits` : ""}
              </span>
            </Button>
          );
        })}
      </div>
      <Button size="sm" variant="ghost" className="mt-3 w-full bg-white/10" onClick={drill.onSwap}>
        {drill.swap ? "Swap sides is on" : "Swap sides"}
      </Button>
      <label className="mt-3 block text-sm font-semibold">
        <span className="flex justify-between">
          <span>Floor boxes</span>
          <span className="text-mint">lower or higher</span>
        </span>
        <Slider
          aria-label="Floor box height"
          min={0.5}
          max={0.74}
          step={0.01}
          value={[drill.floorY]}
          onValueChange={(next) => drill.onFloor(next[0] ?? drill.floorY)}
        />
      </label>
      <label className="mt-2 block text-sm font-semibold">
        <span className="flex justify-between">
          <span>Hip boxes</span>
          <span className="text-mint">lower or higher</span>
        </span>
        <Slider
          aria-label="Hip box height"
          min={0.28}
          max={0.55}
          step={0.01}
          value={[drill.hipY]}
          onValueChange={(next) => drill.onHip(next[0] ?? drill.hipY)}
        />
      </label>
        </>
      )}
    </section>
  );
}

function DrillLayer({ drill }: { drill: DrillChrome }) {
  return (
    <>
      {drill.showBox && drill.box ? (
        <div
          key={drill.flash}
          className="target-pop pointer-events-none absolute flex items-center justify-center rounded-3xl border-4 border-sun bg-sun/40 text-center shadow-[0_0_0_6px_rgba(28,20,16,0.35)]"
          data-testid="dribble-target"
          style={{
            left: `${drill.box.x * 100}%`,
            top: `${drill.box.y * 100}%`,
            width: `${drill.box.w * 100}%`,
            height: `${drill.box.h * 100}%`,
          }}
        >
          <p className="px-2 font-display text-xl leading-none text-ink">{drill.label}</p>
        </div>
      ) : null}
      {drill.result ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-ink/75 p-5">
          <div className="pointer-events-auto w-full max-w-sm rounded-[1.75rem] bg-paper p-6 text-center text-ink">
            <p className="text-sm font-semibold tracking-[0.16em] uppercase">{drill.result.name}</p>
            <p className="font-display text-8xl leading-none tabular-nums">{drill.result.hits}</p>
            <p className="text-lg font-semibold">hits in 30 seconds</p>
            <p className="mt-3 text-sm font-semibold">
              Average {drill.result.average}
              <span className="mx-2 text-ink/30">·</span>
              Fastest {drill.result.bestSplit}
            </p>
            <p className="mt-2 text-sm leading-snug text-ink/75">
              {drill.result.improvedHits
                ? `New best round. The roster will remember ${drill.result.savedHits} hits.`
                : `The best round is still ${drill.result.savedHits} hits.`}
              {drill.result.improvedSplit ? " New fastest hit." : ""}
              {drill.result.note ? ` ${drill.result.note}` : ""}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <Button size="lg" className="w-full" onClick={drill.onAgain}>
                Try again
              </Button>
              <Button size="lg" variant="outline" className="w-full" onClick={drill.onDone}>
                Done
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export { DrillLayer, DrillPicker };
