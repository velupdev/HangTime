import { useEffect, useRef, useState, type ComponentProps, type RefObject } from "react";
import {
  Camera,
  CircleHelp,
  Home,
  Palette,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Target,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import { DebugPanel } from "@/components/dribble/DebugPanel";
import {
  DrillLayer,
  DrillPicker,
  PlacementDock,
  SaveRoundCard,
  type DrillChrome,
} from "@/components/dribble/DrillLayer";
import { Button } from "@/components/dribble/ui/button";
import { cn } from "@/lib/utils";
import { bounceWord, resultDetail, resultTitle } from "@/lib/dribble/challenge";
import { calibrateDiameterFraction, CALIBRATE_CIRCLE } from "@/lib/dribble/calibrate";
import { cssColor, type ColorTarget } from "@/lib/dribble/color";
import type { CameraState, SessionMode, SessionPhase } from "@/lib/dribble/status";
import { statusLine } from "@/lib/dribble/status";
import type { HudSnapshot } from "@/lib/dribble/visionSession";

function DockButton({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      size="sm"
      variant="ghost"
      className={cn("h-11 bg-ink/80 px-1 text-xs", className)}
      {...props}
    />
  );
}

function formatFps(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toFixed(1);
}

function SessionChrome({
  mode,
  cameraState,
  cameraError,
  fellBack,
  wakeHeld,
  phase,
  secondsLeft,
  armText,
  armTitle,
  showCircle,
  showGo,
  best,
  finalScore,
  improved,
  previousBest,
  target,
  calibrated,
  armTap,
  tolerance,
  amplitude,
  cooldown,
  debug,
  sound,
  hud,
  fpsAsked,
  cameraFps,
  demoTruth,
  tapMessage,
  sourceReady,
  calibrating,
  calProgress,
  ballReady,
  maskRef,
  sparkRef,
  onHome,
  onPrimary,
  onChallenge,
  onReset,
  onFlip,
  onToggleColor,
  onToggleDebug,
  onToggleSound,
  onTolerance,
  onAmplitude,
  onCooldown,
  onRetapColor,
  onResetOrange,
  onRetryCamera,
  onStartDemo,
  onAgain,
  onDone,
  onHelp,
  drill,
  heroLabel,
  heroValue,
  saveNote,
  savedOn = "player",
}: {
  mode: SessionMode;
  cameraState: CameraState;
  cameraError: string | null;
  fellBack: boolean;
  wakeHeld: boolean;
  phase: SessionPhase;
  secondsLeft: number;
  armText: string;
  armTitle: string;
  showCircle: boolean;
  showGo: boolean;
  best: number | null;
  finalScore: number;
  improved: boolean;
  previousBest: number | null;
  target: ColorTarget;
  calibrated: boolean;
  armTap: boolean;
  tolerance: number;
  amplitude: number;
  cooldown: number;
  debug: boolean;
  sound: boolean;
  hud: HudSnapshot;
  fpsAsked: number | null;
  cameraFps: number | null;
  demoTruth: number | null;
  tapMessage: string | null;
  sourceReady: boolean;
  calibrating: boolean;
  calProgress: number;
  ballReady: boolean;
  maskRef: RefObject<HTMLCanvasElement | null>;
  sparkRef: RefObject<HTMLCanvasElement | null>;
  onHome: () => void;
  onPrimary: () => void;
  onChallenge: () => void;
  onReset: () => void;
  onFlip: () => void;
  onToggleColor: () => void;
  onToggleDebug: () => void;
  onToggleSound: () => void;
  onTolerance: (value: number) => void;
  onAmplitude: (value: number) => void;
  onCooldown: (value: number) => void;
  onRetapColor: () => void;
  onResetOrange: () => void;
  onRetryCamera: () => void;
  onStartDemo: () => void;
  onAgain: () => void;
  onDone: () => void;
  onHelp: () => void;
  drill: DrillChrome;
  heroLabel: string;
  heroValue: number;
  saveNote?: string | null;
  savedOn?: "player" | "phone";
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(true);
  const frameRef = useRef<HTMLDivElement>(null);
  const [circleWidth, setCircleWidth] = useState(12);
  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const measure = () => {
      const box = node.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) return;
      setCircleWidth(calibrateDiameterFraction(box.width, box.height) * 100);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const running = phase === "free" || phase === "challenge" || phase === "drill";
  const status = statusLine({
    mode,
    cameraState,
    found: hud.found,
    calibrated,
    armTap,
    phase,
    calibrating,
  });
  useEffect(() => {
    if (drill.placing) setAdjustOpen(true);
  }, [drill.placing]);
  const primary = phase === "arming" ? "Cancel" : running ? "Stop" : "Start counting";
  const safeX =
    "px-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]";

  return (
    <div ref={frameRef} className="pointer-events-none absolute inset-0">
      <div
        className={`absolute inset-x-0 top-0 pt-[max(0.5rem,env(safe-area-inset-top))] ${safeX}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="pointer-events-auto flex items-start gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="bg-ink/80"
              onClick={onHome}
              aria-label="Home"
            >
              <Home aria-hidden />
              Home
            </Button>
            <div className="rounded-2xl bg-ink/80 px-3 py-1.5">
              <p className="text-[0.65rem] font-semibold tracking-[0.16em] text-paper/70 uppercase">
                {heroLabel}
              </p>
              <p
                id="dribble-count"
                className="font-display text-5xl leading-none tabular-nums text-paper landscape:text-4xl"
                aria-live="polite"
              >
                {heroValue}
              </p>
              {phase === "drill" ? (
                <p className="mt-1 text-[0.7rem] font-semibold text-paper/80">
                  {drill.average} avg · {drill.last} last · {drill.best} best
                </p>
              ) : null}
            </div>
          </div>
          {phase === "challenge" || phase === "drill" ? (
            <div className="pointer-events-none rounded-2xl bg-sun px-3 py-1.5 text-ink">
              <p className="text-[0.65rem] font-semibold tracking-[0.16em] uppercase">Left</p>
              <p
                id="challenge-seconds"
                className="font-display text-5xl leading-none tabular-nums landscape:text-4xl"
              >
                {secondsLeft}
              </p>
            </div>
          ) : null}
        </div>
        {fpsAsked != null ? (
          <p className="mt-1 w-fit rounded-full bg-ink/75 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-paper/90">
            {formatFps(fpsAsked)} asked · {formatFps(cameraFps)} camera · {formatFps(hud.fps)} running
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {tapMessage || status ? (
          <p
            className="flex max-w-[18rem] items-center gap-2 rounded-full bg-ink/80 px-3 py-1.5 text-sm font-semibold text-paper"
            role="status"
          >
            {calibrated ? (
              <span
                className="size-4 shrink-0 rounded-full border border-paper"
                style={{ background: cssColor(target) }}
                aria-hidden
              />
            ) : null}
            {tapMessage ?? status}
          </p>
          ) : null}
          {mode === "demo" ? (
            <p className="rounded-full bg-mint px-3 py-1.5 text-sm font-bold text-ink">Practice</p>
          ) : null}
          {best != null ? (
            <p className="rounded-full bg-ink/80 px-3 py-1.5 text-sm font-semibold text-sun">
              Best {best}
            </p>
          ) : null}
          {fellBack && mode === "camera" ? (
            <p className="rounded-full bg-ink/80 px-3 py-1.5 text-sm font-semibold text-paper">
              Front camera
            </p>
          ) : null}
        </div>
        {calibrating || showCircle ? (
          <div className="pointer-events-auto mt-2 flex max-w-full flex-wrap gap-2">
            <Button size="sm" variant="ghost" className="bg-ink/80" onClick={onRetapColor}>
              Tap the ball instead
            </Button>
            <Button size="sm" variant="ghost" className="bg-ink/80" onClick={onResetOrange} data-testid="dribble-reset-orange">
              Reset to orange
            </Button>
          </div>
        ) : null}
        {drill.placing ? (
          <div className="pointer-events-auto mt-2">
            {adjustOpen ? (
              <PlacementDock drill={drill} onHide={() => setAdjustOpen(false)} />
            ) : (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="bg-ink/80"
                  onClick={() => setAdjustOpen(true)}
                  data-testid="dribble-adjust-boxes"
                >
                  Adjust boxes
                </Button>
                <Button size="sm" onClick={drill.onBegin} data-testid="dribble-placement-start">
                  Start
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </div>

      {phase === "arming" && armText !== "" ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 px-6">
          {armTitle ? (
            <p className="max-w-xs text-center text-lg font-bold text-paper drop-shadow-[0_2px_0_rgba(0,0,0,0.65)]">
              {armTitle}
            </p>
          ) : null}
          <p className="font-display text-[7rem] leading-none text-paper drop-shadow-[0_8px_0_rgba(0,0,0,0.45)]">
            {armText}
          </p>
        </div>
      ) : null}
      {ballReady ? (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-[#39e07a]">
          <p
            className="font-display text-7xl leading-none font-extrabold text-white sm:text-8xl"
            style={{ textShadow: "0 6px 0 #145c28" }}
          >
            LOCKED
          </p>
        </div>
      ) : null}
      {calibrating || showCircle ? (
        <div className="pointer-events-none absolute inset-0 z-20">
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${CALIBRATE_CIRCLE.cx * 100}%`,
              top: `${CALIBRATE_CIRCLE.cy * 100}%`,
              width: `${circleWidth}%`,
              aspectRatio: "1",
            }}
          >
            <svg viewBox="0 0 100 100" className="h-full w-full">
              <circle cx="50" cy="50" r="40" fill="none" stroke="#111" strokeWidth="18" />
              <circle cx="50" cy="50" r="40" fill="none" stroke="#fff" strokeWidth="10" />
              <circle
                cx="50"
                cy="50"
                r="40"
                fill="none"
                stroke="#39e07a"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={`${Math.max(0, Math.min(1, calProgress)) * 251} 251`}
                transform="rotate(-90 50 50)"
              />
            </svg>
          </div>
          {calibrating ? (
            <p
              className="absolute inset-x-4 top-[58%] text-center font-display text-3xl leading-tight font-extrabold tracking-wide text-white uppercase sm:text-4xl"
              style={{ textShadow: "0 3px 0 #111, 0 0 10px #111" }}
            >
              Hold the ball in the circle
            </p>
          ) : null}
        </div>
      ) : null}
      {showGo && (phase === "challenge" || phase === "drill") ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <p className="font-display text-[7rem] leading-none text-mint drop-shadow-[0_8px_0_rgba(0,0,0,0.45)]">
            GO
          </p>
        </div>
      ) : null}

      {mode === "camera" && cameraState === "error" ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-5">
          <div className="pointer-events-auto w-full max-w-sm rounded-[1.75rem] bg-paper p-5 text-ink">
            <h2 className="font-display text-3xl leading-none">Camera is off</h2>
            <p className="mt-2 text-sm leading-snug font-medium">{cameraError}</p>
            <div className="mt-4 flex flex-col gap-2">
              <Button size="lg" className="w-full" onClick={onRetryCamera}>
                <Camera aria-hidden />
                Try the camera again
              </Button>
              <Button size="lg" variant="sun" className="w-full" onClick={onStartDemo}>
                <Play aria-hidden />
                Watch a practice bounce
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <DrillLayer drill={drill} />
      {phase === "result" ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-ink/75 p-5">
          {drill.savePrompt ? (
            <SaveRoundCard
              eyebrow="30 seconds"
              score={finalScore}
              unit={bounceWord(finalScore)}
              detail={
                improved
                  ? "That's a new best if you save it. Nothing is stored until you do."
                  : "Save this round to the roster, or discard it."
              }
              prompt={drill.savePrompt}
            />
          ) : (
            <div className="pointer-events-auto w-full max-w-sm rounded-[1.75rem] bg-paper p-6 text-center text-ink">
              <p className="text-sm font-semibold tracking-[0.16em] uppercase">30 seconds</p>
              <p className="font-display text-8xl leading-none tabular-nums">{finalScore}</p>
              <p className="text-lg font-semibold">{bounceWord(finalScore)}</p>
              <h2 className="mt-2 font-display text-3xl leading-none">
                {resultTitle(finalScore, previousBest, improved)}
              </h2>
              <p className="mt-2 text-sm leading-snug font-medium text-ink/75">
                {resultDetail(finalScore, previousBest, improved, savedOn)}
                {saveNote ? ` ${saveNote}` : ""}
              </p>
              <div className="mt-5 flex flex-col gap-2">
                <Button size="lg" className="w-full" onClick={onAgain}>
                  Try again
                </Button>
                <Button size="lg" variant="outline" className="w-full" onClick={onDone}>
                  Keep practicing
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : null}

      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 pb-[max(0.5rem,env(safe-area-inset-bottom))] ${safeX}`}
      >
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/55 to-transparent" />
        <div className="relative flex flex-col gap-2">
          {debug ? (
            <div className="pointer-events-auto max-h-[min(16rem,38dvh)] overflow-y-auto rounded-2xl">
              <DebugPanel
                hud={hud}
                fpsAsked={fpsAsked}
                cameraFps={cameraFps}
                amplitude={amplitude}
                cooldown={cooldown}
                tolerance={tolerance}
                demoTruth={demoTruth}
                wakeHeld={wakeHeld}
                maskRef={maskRef}
                sparkRef={sparkRef}
                onAmplitude={onAmplitude}
                onCooldown={onCooldown}
                onTolerance={onTolerance}
              />
            </div>
          ) : null}
          <DrillPicker drill={drill} />
          {drill.placing ? null : (
          <>
          <div className="pointer-events-auto flex flex-col gap-2 landscape:flex-row landscape:items-center">
            <Button
              size="default"
              className="h-12 w-full landscape:w-44 landscape:shrink-0"
              variant={running || phase === "arming" ? "coral" : "primary"}
              onClick={onPrimary}
              disabled={!sourceReady && phase !== "arming" && !running}
            >
              {running || phase === "arming" ? <Square aria-hidden /> : <Play aria-hidden />}
              {primary}
            </Button>
            <div className="grid grid-cols-4 gap-2 landscape:flex landscape:min-w-0 landscape:flex-1">
              <DockButton
                onClick={drill.onOpen}
                disabled={!sourceReady || phase === "drill"}
                data-testid="dribble-drills"
              >
                <Target aria-hidden />
                Drills
              </DockButton>
              <DockButton
                onClick={onChallenge}
                disabled={
                  !sourceReady || phase === "arming" || phase === "challenge" || phase === "drill"
                }
              >
                <Timer aria-hidden />
                30s
              </DockButton>
              <DockButton onClick={onReset}>
                <RotateCcw aria-hidden />
                Reset
              </DockButton>
              <DockButton onClick={() => setMoreOpen((open) => !open)} aria-expanded={moreOpen}>
                {moreOpen ? "Less" : "More"}
              </DockButton>
            </div>
          </div>
          {moreOpen ? (
            <div className="pointer-events-auto grid grid-cols-3 gap-2">
              <DockButton
                onClick={mode === "demo" ? onRetryCamera : onFlip}
                disabled={mode === "camera" && cameraState !== "on"}
              >
                <Camera aria-hidden />
                {mode === "demo" ? "Camera" : "Flip"}
              </DockButton>
              <DockButton
                onClick={onToggleColor}
                disabled={!sourceReady}
                aria-pressed={calibrating}
                data-testid="dribble-calibrate"
              >
                <Palette aria-hidden />
                Calibrate ball
              </DockButton>
              <DockButton onClick={onToggleDebug} aria-pressed={debug}>
                <SlidersHorizontal aria-hidden />
                {debug ? "Hide" : "Tune"}
              </DockButton>
              <DockButton onClick={onToggleSound}>
                {sound ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />}
                {sound ? "Sound" : "Muted"}
              </DockButton>
              <DockButton onClick={onHelp}>
                <CircleHelp aria-hidden />
                Help
              </DockButton>
              <DockButton onClick={drill.onResetBoxes} data-testid="dribble-reset-boxes-menu">
                Reset boxes
              </DockButton>
            </div>
          ) : null}
          </>
          )}
        </div>
      </div>
    </div>
  );
}

export { SessionChrome };
