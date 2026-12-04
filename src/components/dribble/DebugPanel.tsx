import type { RefObject } from "react";
import { Slider } from "@/components/dribble/ui/slider";
import type { HudSnapshot } from "@/lib/dribble/visionSession";

function TuneSlider({
  label,
  valueLabel,
  hint,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  valueLabel: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-3 text-sm font-semibold">
        <span>{label}</span>
        <span className="tabular-nums text-mint">{valueLabel}</span>
      </span>
      <Slider
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={(next) => onChange(next[0] ?? value)}
      />
      <span className="block text-xs leading-snug text-paper/70">{hint}</span>
    </label>
  );
}

function formatRate(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toFixed(1);
}

function DebugPanel({
  hud,
  fpsAsked,
  cameraFps,
  amplitude,
  cooldown,
  tolerance,
  demoTruth,
  wakeHeld,
  maskRef,
  sparkRef,
  onAmplitude,
  onCooldown,
  onTolerance,
}: {
  hud: HudSnapshot;
  fpsAsked: number | null;
  cameraFps: number | null;
  amplitude: number;
  cooldown: number;
  tolerance: number;
  demoTruth: number | null;
  wakeHeld: boolean;
  maskRef: RefObject<HTMLCanvasElement | null>;
  sparkRef: RefObject<HTMLCanvasElement | null>;
  onAmplitude: (value: number) => void;
  onCooldown: (value: number) => void;
  onTolerance: (value: number) => void;
}) {
  const axis = hud.axis === "y" ? "up and down" : "side to side";
  return (
    <section className="rounded-2xl bg-[#14201c] p-3 text-paper" aria-label="Tune the tracker">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wide text-paper/60 uppercase">
            Processing
          </p>
          <p className="font-display text-4xl leading-none tabular-nums">{formatRate(hud.fps)}</p>
        </div>
        <p className="text-right text-sm font-semibold">
          {hud.coasting ? "Coasting through a bounce" : hud.found ? "Ball in view" : "No ball"}
          <span className="mt-1 block text-xs font-medium text-paper/70">Watching {axis}</span>
        </p>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="text-paper/60">Asked</dt>
          <dd className="font-semibold tabular-nums">{fpsAsked == null ? "default" : formatRate(fpsAsked)}</dd>
        </div>
        <div>
          <dt className="text-paper/60">Camera</dt>
          <dd className="font-semibold tabular-nums">{formatRate(cameraFps)}</dd>
        </div>
        <div>
          <dt className="text-paper/60">Running</dt>
          <dd className="font-semibold tabular-nums">{formatRate(hud.fps)}</dd>
        </div>
      </dl>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        <div className="flex justify-between gap-2">
          <dt className="text-paper/60">x</dt>
          <dd className="tabular-nums">{hud.found ? hud.x.toFixed(0) : "—"}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-paper/60">y</dt>
          <dd className="tabular-nums">{hud.found ? hud.y.toFixed(0) : "—"}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-paper/60">radius</dt>
          <dd className="tabular-nums">{hud.found ? hud.radius.toFixed(0) : "—"}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-paper/60">phase</dt>
          <dd>{hud.phase}</dd>
        </div>
      </dl>
      {demoTruth != null ? (
        <p className="mt-2 text-xs font-semibold text-sun">
          Practice bounces since Start: {demoTruth}
        </p>
      ) : null}
      <p className="mt-3 text-xs font-semibold text-paper/70">
        Height of the ball. Yellow dots are counted bounces.
      </p>
      <canvas ref={sparkRef} width={280} height={88} className="mt-1 h-24 w-full rounded-xl" />
      <p className="mt-3 text-xs font-semibold text-paper/70">
        Green is the ball we kept. Orange is other matching color.
      </p>
      <canvas ref={maskRef} className="mt-1 h-24 w-full rounded-xl bg-court object-contain" />
      <div className="mt-3 space-y-3">
        <TuneSlider
          label="Color match"
          valueLabel={`${Math.round(tolerance * 100)}`}
          hint="Higher allows more shades. Lower ignores an orange floor."
          min={0}
          max={1}
          step={0.01}
          value={tolerance}
          onChange={onTolerance}
        />
        <TuneSlider
          label="Bounce size"
          valueLabel={`${Math.round(amplitude)} px`}
          hint="Lower this if real bounces are missed. Raise it if hand wiggles count."
          min={6}
          max={48}
          step={1}
          value={amplitude}
          onChange={onAmplitude}
        />
        <TuneSlider
          label="Bounce gap"
          valueLabel={`${Math.round(cooldown)} ms`}
          hint="How long before another bounce can count. Raise it if one bounce counts twice."
          min={120}
          max={450}
          step={10}
          value={cooldown}
          onChange={onCooldown}
        />
      </div>
      <p className="mt-3 text-xs text-paper/70">
        {wakeHeld ? "Screen stay-awake is on." : "This browser may still let the screen sleep."}
      </p>
    </section>
  );
}

export { DebugPanel };
