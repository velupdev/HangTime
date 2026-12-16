import { useLayoutEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { Play } from "lucide-react";
import { Button } from "@/components/dribble/ui/button";
import { Slider } from "@/components/dribble/ui/slider";
import {
  DRILL_INFO,
  listedDrills,
  type DrillId,
  type NormRect,
  type PoundCount,
} from "@/lib/dribble/drills";
import type { DrillRecord } from "@/lib/dribble/storage";

export type PreviewBox = { key: string; label: string; box: NormRect };

export type SavePrompt = {
  players: { id: number; name: string }[];
  playerId: number | null;
  saving: boolean;
  note: string | null;
  onPlayer: (id: number) => void;
  onSave: () => void;
  onSaveAgain: () => void;
  onDiscard: () => void;
  onAgain: () => void;
};

export type DrillChrome = {
  open: boolean;
  placing: boolean;
  preview: PreviewBox[];
  showBox: boolean;
  box: NormRect | null;
  label: string;
  hits: number;
  average: string;
  best: string;
  last: string;
  flash: number;
  swap: boolean;
  floorHeight: number;
  hipHeight: number;
  boxSize: number;
  drillId: DrillId | null;
  pounds: PoundCount;
  holdMs: number;
  holdFraction: number;
  hitBurst: { id: number; box: NormRect; label: string } | null;
  bests: Partial<Record<DrillId, DrillRecord>>;
  result: {
    name: string;
    hits: number;
    average: string;
    bestSplit: string;
    improvedHits: boolean;
    improvedSplit: boolean;
  } | null;
  savePrompt: SavePrompt | null;
  onOpen: () => void;
  onClose: () => void;
  onStart: (id: DrillId) => void;
  onSwap: () => void;
  onFloorHeight: (value: number) => void;
  onHipHeight: (value: number) => void;
  onBoxSize: (value: number) => void;
  onPounds: (count: PoundCount) => void;
  onHoldMs: (ms: number) => void;
  onResetBoxes: () => void;
  onBegin: () => void;
  onCancelPlacement: () => void;
  locked: boolean;
  signedIn: boolean;
};

function DrillPicker({
  drill,
  onCount,
  countDisabled,
}: {
  drill: DrillChrome;
  onCount: () => void;
  countDisabled: boolean;
}) {
  if (!drill.open) return null;
  return (
    <section
      className="pointer-events-auto max-h-[min(28rem,62dvh)] overflow-y-auto rounded-2xl bg-ink/92 p-3 text-paper"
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
            Target drills need HangTime Plus. Saved roster history does too. The counter and the
            30-second challenge stay free.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {drill.signedIn ? (
              <Link
                to="/plus"
                className="inline-flex h-12 cursor-pointer items-center justify-center rounded-2xl bg-hoop text-base font-semibold text-ink"
                data-testid="dribble-plus-signin"
              >
                Sign up for HangTime Plus
              </Link>
            ) : (
              <a
                href="/login?callbackURL=/plus"
                className="inline-flex h-12 cursor-pointer items-center justify-center rounded-2xl bg-hoop text-base font-semibold text-ink"
                data-testid="dribble-plus-signin"
              >
                Sign up for HangTime Plus
              </a>
            )}
            <Button
              size="lg"
              variant="paper"
              className="w-full"
              onClick={onCount}
              disabled={countDisabled}
              data-testid="dribble-plus-start-counting"
            >
              <Play aria-hidden />
              Start counting
            </Button>
          </div>
          <ul className="mt-3 space-y-1 text-sm font-semibold text-paper/70">
            {listedDrills().map((id) => (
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
            Front camera, so you can see the screen. Hold the ball on your body — chest if you're
            shorter, hips if you're taller — and step until the circle fills up. That sets your
            distance. Use the same spot every time. Your right hand is on the right side of the
            picture.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {listedDrills().map((id) => {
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
          <Button
            size="sm"
            variant="ghost"
            className="mt-3 w-full bg-white/10"
            onClick={drill.onSwap}
          >
            {drill.swap ? "Swap sides is on" : "Swap sides"}
          </Button>
        </>
      )}
    </section>
  );
}

/** Largest font that keeps every line inside the box, with a thin inset. */
function fitBoxLabel(label: HTMLElement, box: HTMLElement) {
  const margin = 6;
  const maxW = Math.max(8, box.clientWidth - margin * 2);
  const maxH = Math.max(8, box.clientHeight - margin * 2);
  label.style.width = `${maxW}px`;
  label.style.maxHeight = `${maxH}px`;
  let lo = 8;
  let hi = Math.max(lo, Math.min(maxH * 0.82, maxW * 0.46));
  let best = lo;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    label.style.fontSize = `${mid}px`;
    const overflows = label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > maxH + 1;
    if (overflows) hi = mid;
    else {
      best = mid;
      lo = mid;
    }
  }
  label.style.fontSize = `${best}px`;
}

function BoxLabel({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const label = ref.current;
    const box = label?.parentElement;
    if (!label || !box) return;
    const fit = () => fitBoxLabel(label, box);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [text]);
  return (
    <p
      ref={ref}
      className="relative max-w-full overflow-hidden text-center font-display leading-tight font-extrabold tracking-normal text-white uppercase [text-shadow:0_2px_0_rgba(0,0,0,0.55)]"
    >
      {text}
    </p>
  );
}

function TargetBox({
  box,
  label,
  tone,
  holdFraction = 0,
}: {
  box: NormRect;
  label: string;
  tone: "active" | "dim" | "hit";
  holdFraction?: number;
}) {
  return (
    <div
      className={
        tone === "hit"
          ? "target-hit pointer-events-none absolute z-40 flex items-center justify-center overflow-hidden rounded-3xl text-center text-white"
          : tone === "active"
            ? "pointer-events-none absolute z-30 flex items-center justify-center overflow-hidden rounded-3xl bg-hoop text-center text-white"
            : "pointer-events-none absolute z-20 flex items-center justify-center overflow-hidden rounded-3xl border-2 border-white/55 bg-black/40 text-center text-white"
      }
      data-testid="dribble-target"
      data-tone={tone}
      style={{
        left: `${box.x * 100}%`,
        top: `${box.y * 100}%`,
        width: `${box.w * 100}%`,
        height: `${box.h * 100}%`,
      }}
    >
      {tone === "active" && holdFraction > 0 ? (
        <span
          className="absolute inset-x-0 bottom-0 h-full origin-bottom bg-sun"
          style={{ transform: `scaleY(${Math.max(0, Math.min(1, holdFraction))})` }}
          data-testid="dribble-hold-fill"
        />
      ) : null}
      <BoxLabel text={label} />
    </div>
  );
}

function PillRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="mt-2">
      <p className="text-xs font-semibold">{label}</p>
      <div className="mt-1 grid grid-cols-3 gap-1" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={option.id === value}
            onClick={() => onChange(option.id)}
            className={
              option.id === value
                ? "h-9 rounded-full bg-sun text-sm font-semibold text-ink"
                : "h-9 rounded-full bg-white/10 text-sm font-semibold text-paper"
            }
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function RangeControl({
  label,
  low,
  high,
  value,
  testId,
  onChange,
}: {
  label: string;
  low: string;
  high: string;
  value: number;
  testId: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="text-xs font-semibold">{label}</span>
      <span className="mt-0.5 flex items-center gap-1.5 text-[0.65rem] font-semibold tracking-wide text-paper/70 uppercase">
        <span>{low}</span>
        <Slider
          aria-label={label}
          data-testid={testId}
          className="py-1"
          min={0}
          max={1}
          step={0.01}
          value={[value]}
          onValueChange={(next) => onChange(next[0] ?? value)}
        />
        <span>{high}</span>
      </span>
    </label>
  );
}

function PlacementDock({ drill, onHide }: { drill: DrillChrome; onHide: () => void }) {
  if (!drill.placing) return null;
  return (
    <section
      className="pointer-events-auto relative z-50 max-h-[34vh] overflow-y-auto rounded-2xl bg-ink/45 px-3 py-2 text-paper shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-[2px]"
      data-testid="dribble-placement"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-paper/80">Watch the boxes move, then start.</p>
        <span className="flex items-center gap-3">
          <button
            type="button"
            className="text-xs font-semibold text-paper/70 underline-offset-2 hover:underline"
            onClick={onHide}
            data-testid="dribble-hide-boxes"
          >
            Hide
          </button>
          <button
            type="button"
            className="text-xs font-semibold text-paper/70 underline-offset-2 hover:underline"
            onClick={drill.onResetBoxes}
            data-testid="dribble-reset-boxes"
          >
            Reset boxes
          </button>
        </span>
      </div>
      <div className="mt-1 grid grid-cols-2 gap-x-3">
        <RangeControl
          label="Floor height"
          low="Low"
          high="High"
          value={drill.floorHeight}
          testId="dribble-floor-height"
          onChange={drill.onFloorHeight}
        />
        <RangeControl
          label="Hip height"
          low="Low"
          high="High"
          value={drill.hipHeight}
          testId="dribble-hip-height"
          onChange={drill.onHipHeight}
        />
      </div>
      <RangeControl
        label="Box size"
        low="Small"
        high="Large"
        value={drill.boxSize}
        testId="dribble-box-size"
        onChange={drill.onBoxSize}
      />
      {drill.drillId === "pound-crossover" ? (
        <PillRow
          label="Pounds before the cross"
          value={String(drill.pounds)}
          options={[
            { id: "1", label: "1" },
            { id: "2", label: "2" },
            { id: "3", label: "3" },
          ]}
          onChange={(id) => drill.onPounds(Number(id) as PoundCount)}
        />
      ) : null}
      {drill.drillId === "air-stall" ? (
        <PillRow
          label="Hold"
          value={String(drill.holdMs)}
          options={[
            { id: "300", label: "Quick" },
            { id: "600", label: "Medium" },
            { id: "1000", label: "Long" },
          ]}
          onChange={(id) => drill.onHoldMs(Number(id))}
        />
      ) : null}
      <div className="mt-1 grid grid-cols-2 gap-2">
        <Button size="sm" variant="ghost" className="bg-white/10" onClick={drill.onCancelPlacement}>
          Cancel
        </Button>
        <Button size="sm" onClick={drill.onBegin} data-testid="dribble-placement-start">
          Start
        </Button>
      </div>
    </section>
  );
}

function SaveRoundCard({
  eyebrow,
  score,
  unit,
  detail,
  prompt,
}: {
  eyebrow: string;
  score: number;
  unit: string;
  detail: string;
  prompt: SavePrompt;
}) {
  return (
    <div className="pointer-events-auto w-full max-w-sm rounded-[1.75rem] bg-paper p-6 text-center text-ink">
      <p className="text-sm font-semibold tracking-[0.16em] uppercase">{eyebrow}</p>
      <p className="font-display text-8xl leading-none tabular-nums">{score}</p>
      <p className="text-lg font-semibold">{unit}</p>
      <p className="mt-2 text-sm leading-snug text-ink/75">{detail}</p>
      <label className="mt-4 block text-left text-sm font-semibold">
        Player
        <select
          className="mt-1 h-12 w-full rounded-2xl bg-ink/5 px-3 text-base"
          value={prompt.playerId ?? ""}
          data-testid="dribble-save-player"
          onChange={(event) => prompt.onPlayer(Number(event.target.value))}
        >
          {prompt.players.length === 0 ? <option value="">Add a player first</option> : null}
          {prompt.players.map((player) => (
            <option key={player.id} value={player.id}>
              {player.name}
            </option>
          ))}
        </select>
      </label>
      {prompt.note ? <p className="mt-2 text-sm font-semibold text-coral">{prompt.note}</p> : null}
      <div className="mt-4 flex flex-col gap-2">
        <Button
          size="lg"
          className="w-full"
          onClick={prompt.onSave}
          disabled={prompt.saving || prompt.playerId == null}
          data-testid="dribble-save-round"
        >
          {prompt.saving ? "Saving…" : "Save to roster"}
        </Button>
        <Button
          size="lg"
          className="w-full"
          onClick={prompt.onSaveAgain}
          disabled={prompt.saving || prompt.playerId == null}
          data-testid="dribble-save-again"
        >
          Save & go again
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="w-full"
          onClick={prompt.onAgain}
          disabled={prompt.saving}
          data-testid="dribble-discard-again"
        >
          Discard & go again
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="w-full"
          onClick={prompt.onDiscard}
          disabled={prompt.saving}
          data-testid="dribble-discard-round"
        >
          Discard
        </Button>
      </div>
    </div>
  );
}

function sameBox(a: NormRect, b: NormRect): boolean {
  return Math.abs(a.x - b.x) < 0.03 && Math.abs(a.y - b.y) < 0.03;
}

function DrillLayer({ drill }: { drill: DrillChrome }) {
  const live = drill.showBox && drill.box ? drill.box : null;
  const showGuides = drill.placing || drill.showBox;
  return (
    <>
      {showGuides
        ? drill.preview.map((item, index) => {
            if (live && sameBox(item.box, live)) return null;
            return (
              <TargetBox
                key={item.key}
                box={item.box}
                label={item.label}
                tone={!live && drill.placing && index === 0 ? "active" : "dim"}
              />
            );
          })
        : null}
      {live ? (
        <TargetBox box={live} label={drill.label} tone="active" holdFraction={drill.holdFraction} />
      ) : null}
      {drill.hitBurst ? (
        <TargetBox
          key={drill.hitBurst.id}
          box={drill.hitBurst.box}
          label={drill.hitBurst.label}
          tone="hit"
        />
      ) : null}
      {drill.result && drill.savePrompt ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-ink/75 p-5">
          <SaveRoundCard
            eyebrow={drill.result.name}
            score={drill.result.hits}
            unit="hits in 30 seconds"
            detail={
              drill.result.improvedHits
                ? "That's a new best if you save it. Nothing is stored until you do."
                : `Average ${drill.result.average} · Fastest ${drill.result.bestSplit}. Save it, or discard it.`
            }
            prompt={drill.savePrompt}
          />
        </div>
      ) : null}
    </>
  );
}

export { DrillLayer, DrillPicker, PlacementDock, SaveRoundCard };
