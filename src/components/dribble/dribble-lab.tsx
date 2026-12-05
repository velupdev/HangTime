import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { HelpDialog } from "@/components/dribble/HelpDialog";
import { HomeScreen } from "@/components/dribble/HomeScreen";
import { SessionChrome } from "@/components/dribble/SessionChrome";
import { playBounce, playCountTick, playHit, playStall, primeAudio } from "@/lib/dribble/beep";
import { ARM_MS, CHALLENGE_MS, armLabel, challengeSecondsLeft } from "@/lib/dribble/challenge";
import { openCamera, stopStream, trackFrameRate, type Facing } from "@/lib/dribble/camera";
import { parseFpsQuery } from "@/lib/dribble/frameRate";
import { cssColor, ORANGE_BALL, sampleIsSkin, type ColorTarget } from "@/lib/dribble/color";
import {
  RETAP_PROMPT,
  acceptColorSample,
  retapBallColor,
  resetToOrange,
  tapSamplesColor,
} from "@/lib/dribble/color-pick";
import {
  AIR_STALL_ENABLED,
  BounceCoast,
  DrillRound,
  FLOOR_CANVAS,
  ballHitsTarget,
  canvasYFromHeight,
  circleHitsRect,
  clampHipToFloor,
  drillPreviewSteps,
  formatSplit,
  heightFromCanvasY,
  heightTier,
  hipSliderRange,
  liveLabel,
  DEFAULT_HOLD_MS,
  placeBox,
  previewLabel,
  scaleFromSize,
  sizeFromScale,
  type DrillId,
  type DrillTuning,
  type NormRect,
  type PoundCount,
  type ZoneLayout,
} from "@/lib/dribble/drills";
import { DemoWorld, drawDemoFrame } from "@/lib/dribble/demoWorld";
import {
  challengeBest,
  drillRecordBests,
  roundTitle,
  shouldStoreRound,
  type DribbleHistory,
} from "@/lib/dribble/history-model";
import { saveDribbleSession } from "@/lib/dribble/server";
import {
  isBetterScore,
  clearBallProfile,
  loadBallProfile,
  loadBest,
  loadBoxSettings,
  loadTuning,
  resetBoxSettings,
  resetCountKeepingBoxes,
  saveBallProfile,
  saveBest,
  saveBoxSettings,
  saveTuning,
  type BestRecord,
  type DrillRecord,
  type Tuning,
} from "@/lib/dribble/storage";
import type { PlayerRow } from "@/lib/plus/server";
import { CALIBRATE_DIRECTIONS, type CameraState, type SessionMode, type SessionPhase } from "@/lib/dribble/status";
import {
  EMPTY_HUD,
  VisionSession,
  type HudSnapshot,
  type VisionSettings,
} from "@/lib/dribble/visionSession";
import { releaseWakeLock, requestWakeLock } from "@/lib/dribble/wakeLock";
import { cn } from "@/lib/utils";

function ensureDemoCanvas(current: HTMLCanvasElement | null): HTMLCanvasElement {
  if (current) return current;
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  return canvas;
}

export type DribbleLabProps = {
  plus: boolean;
  signedIn: boolean;
  playerId: number | null;
  playerName: string | null;
  players: PlayerRow[];
  onSelectPlayer: (id: number) => void;
  onAddPlayer: (name: string) => Promise<void>;
  history: DribbleHistory;
  onSaved: () => void;
};

export default function DribbleLab({
  plus,
  signedIn,
  playerId,
  playerName,
  players,
  onSelectPlayer,
  onAddPlayer,
  history,
  onSaved,
}: DribbleLabProps) {
  const [screen, setScreen] = useState<"home" | "session">("home");
  const [mode, setMode] = useState<SessionMode>("camera");
  const [cameraState, setCameraState] = useState<CameraState>("off");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [fellBack, setFellBack] = useState(false);
  const [actualFacing, setActualFacing] = useState<Facing>("user");
  const [wakeHeld, setWakeHeld] = useState(false);
  const [count, setCount] = useState(0);
  const [counting, setCounting] = useState(false);
  const [phase, setPhase] = useState<SessionPhase>("idle");
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [armText, setArmText] = useState("3");
  const [showGo, setShowGo] = useState(false);
  const [best, setBest] = useState<BestRecord | null>(() =>
    plus ? challengeBest(history.bests) : loadBest(),
  );
  const [finalScore, setFinalScore] = useState(0);
  const [improved, setImproved] = useState(false);
  const [previousBest, setPreviousBest] = useState<number | null>(null);
  const [target, setTarget] = useState<ColorTarget>(() => {
    const saved = loadBallProfile();
    return saved ? { h: saved.h, s: saved.s, v: saved.v } : ORANGE_BALL;
  });
  const [calibrated, setCalibrated] = useState(() => loadBallProfile() != null);
  const [armTap, setArmTap] = useState(false);
  const [tune, setTune] = useState<Tuning>(loadTuning);
  const [debug, setDebug] = useState(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("debug") === "1";
  });
  const [requestedFps] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    return parseFpsQuery(window.location.search);
  });
  const [cameraFps, setCameraFps] = useState<number | null>(null);
  const [sound, setSound] = useState(true);
  const [hud, setHud] = useState<HudSnapshot>(EMPTY_HUD);
  const [demoTruth, setDemoTruth] = useState<number | null>(null);
  const [truthBase, setTruthBase] = useState(0);
  const [tapMessage, setTapMessage] = useState<string | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const [calProgress, setCalProgress] = useState(0);
  const [ballReady, setBallReady] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [drillOpen, setDrillOpen] = useState(false);
  const [swapSides, setSwapSides] = useState(false);
  const [pounds, setPounds] = useState<PoundCount>(1);
  const [holdMs, setHoldMs] = useState(DEFAULT_HOLD_MS);
  const [hitBurst, setHitBurst] = useState<{ id: number; box: NormRect; label: string } | null>(
    null,
  );
  const [zones, setZones] = useState<ZoneLayout>(loadBoxSettings);
  const [drillBests, setDrillBests] = useState(() => drillRecordBests(history.bests));
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [drillView, setDrillView] = useState<{
    box: NormRect;
    label: string;
    hits: number;
    averageMs: number | null;
    bestSplitMs: number | null;
    lastSplitMs: number | null;
    flash: number;
  } | null>(null);
  const [drillResult, setDrillResult] = useState<{
    id: DrillId;
    hits: number;
    averageMs: number | null;
    bestSplitMs: number | null;
    improvedHits: boolean;
    improvedSplit: boolean;
  } | null>(null);
  const [preview, setPreview] = useState<{ key: string; label: string; box: NormRect }[]>([]);
  const [pending, setPending] = useState<{
    drill: DrillId | "challenge";
    hits: number;
    averageSplitMs: number | null;
    fastestSplitMs: number | null;
    heightTier: "low" | "mid" | "high" | null;
    poundCount: PoundCount | null;
    holdMs: number | null;
  } | null>(null);
  const [savePlayerId, setSavePlayerId] = useState<number | null>(playerId);
  const [saving, setSaving] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const maskRef = useRef<HTMLCanvasElement>(null);
  const sparkRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const sessionRef = useRef<VisionSession | null>(null);
  const worldRef = useRef<DemoWorld | null>(null);
  const demoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraGen = useRef(0);
  const countRef = useRef(0);
  const bestRef = useRef(best);
  const phaseRef = useRef<SessionPhase>("idle");
  const modeRef = useRef<SessionMode>("camera");
  const screenRef = useRef<"home" | "session">("home");
  const armTapRef = useRef(false);
  const calibratingRef = useRef(false);
  const armStageRef = useRef<"position" | "acquire" | "countdown">("countdown");
  const presentedRef = useRef<number | undefined>(undefined);
  const [prep, setPrep] = useState<"off" | "position" | "acquire" | "countdown">("off");
  const [armTitle, setArmTitle] = useState("");
  const [showCircle, setShowCircle] = useState(false);
  const ballProfileRef = useRef(loadBallProfile());
  const readyTimer = useRef(0);
  const soundRef = useRef(true);
  const armStartRef = useRef(0);
  const armTextRef = useRef("3");
  const challengeStartRef = useRef(0);
  const challengeEndRef = useRef(0);
  const secondsRef = useRef(30);
  const showGoRef = useRef(false);
  const tapTimer = useRef(0);
  const settingsRef = useRef<VisionSettings>({
    target: ORANGE_BALL,
    toleranceLevel: tune.tolerance,
    minAmplitudePx: tune.amplitude,
    cooldownMs: tune.cooldown,
    counting: false,
    debug: false,
    mirrored: false,
    calibrating: false,
    learnSize: false,
    pace: requestedFps != null,
  });
  const readSourceRef = useRef<() => Parameters<VisionSession["tick"]>[1]>(() => null);
  const onFrameRef = useRef<(now: number) => void>(() => {});
  const onBounceRef = useRef<() => void>(() => {});
  const onHudRef = useRef<(hud: HudSnapshot) => void>(() => {});
  const onPrimaryRef = useRef<() => void>(() => {});
  const onBallRef = useRef<
    (
      ball: { x: number; y: number; r: number; coasting?: boolean } | null,
      stageW: number,
      stageH: number,
      now: number,
    ) => void
  >(() => {});
  const stopCameraRef = useRef<() => void>(() => {});
  const drillRef = useRef<DrillRound | null>(null);
  const drillIdRef = useRef<DrillId | null>(null);
  const roundKindRef = useRef<"challenge" | "drill">("challenge");
  const [roundKind, setRoundKindState] = useState<"challenge" | "drill">("challenge");
  const swapRef = useRef(false);
  const zonesRef = useRef<ZoneLayout>(zones);
  const tuningRef = useRef<DrillTuning>({ pounds: 1, holdMs: DEFAULT_HOLD_MS });
  const burstTimer = useRef(0);
  const coastRef = useRef(new BounceCoast());
  const drillBestsRef = useRef<Partial<Record<DrillId, DrillRecord>>>({});
  const playerIdRef = useRef<number | null>(playerId);
  const plusRef = useRef(plus);
  const onSavedRef = useRef(onSaved);
  const drillPaintRef = useRef(0);
  const flashRef = useRef(0);
  const wakeGen = useRef(0);
  const pendingRef = useRef(pending);
  const savePlayerIdRef = useRef<number | null>(playerId);

  function setRoundKind(kind: "challenge" | "drill") {
    roundKindRef.current = kind;
    setRoundKindState(kind);
  }

  function closeCalibrate() {
    calibratingRef.current = false;
    settingsRef.current.calibrating = false;
    setCalibrating(false);
  }

  function openCalibrate() {
    calibratingRef.current = true;
    settingsRef.current.calibrating = true;
    setCalibrating(true);
    setCalProgress(0);
    setBallReady(false);
    setArmTap(false);
    armTapRef.current = false;
  }

  function applyBall(
    sample: {
      h: number;
      s: number;
      v: number;
      area: number;
      radius: number;
      hueSpread: number;
      cx?: number;
      cy?: number;
    },
    announce = true,
  ) {
    const saved = saveBallProfile({
      h: sample.h,
      s: sample.s,
      v: sample.v,
      area: sample.area,
      radius: sample.radius,
      hueSpread: sample.hueSpread,
    });
    ballProfileRef.current = saved;
    setTarget({ h: saved.h, s: saved.s, v: saved.v });
    setCalibrated(true);
    sessionRef.current?.rememberBall(saved);
    if (sample.cx != null && sample.cy != null) sessionRef.current?.lockAt(sample.cx, sample.cy);
    closeCalibrate();
    setBallReady(true);
    window.clearTimeout(readyTimer.current);
    readyTimer.current = window.setTimeout(() => setBallReady(false), 900);
    if (announce && soundRef.current) playHit();
    if (announce) note("Ball set");
  }

  function note(message: string | null) {
    setTapMessage(message);
    window.clearTimeout(tapTimer.current);
    if (message) tapTimer.current = window.setTimeout(() => setTapMessage(null), 1600);
  }

  function ensureWorld() {
    if (!worldRef.current) worldRef.current = new DemoWorld();
    return worldRef.current;
  }

  function resetScore() {
    countRef.current = 0;
    setCount(0);
  }

  function setRunning(next: boolean) {
    settingsRef.current.counting = next;
    setCounting(next);
  }

  function stopCounting() {
    setRunning(false);
    showGoRef.current = false;
    setShowGo(false);
    phaseRef.current = "idle";
    setPhase("idle");
  }

  function publishDrill(flash: boolean) {
    const round = drillRef.current;
    if (!round) return;
    const step = round.step();
    const box = placeBox(
      step,
      settingsRef.current.mirrored,
      swapRef.current,
      zonesRef.current,
      null,
    );
    setDrillView({
      box,
      label: liveLabel(drillIdRef.current ?? "right-pound", round.index, tuningRef.current),
      hits: round.hits,
      averageMs: round.averageSplitMs(),
      bestSplitMs: round.bestSplitMs,
      lastSplitMs: round.lastSplitMs(),
      flash: flash ? Date.now() : (drillView?.flash ?? 0),
    });
  }

  function summaryName(id: DrillId): string {
    const title = roundTitle({
      drill: id,
      poundCount: id === "pound-crossover" ? (tuningRef.current.pounds ?? 1) : null,
      holdMs: id === "air-stall" ? (tuningRef.current.holdMs ?? DEFAULT_HOLD_MS) : null,
    });
    const tier = heightTier(zonesRef.current.floorY, zonesRef.current.hipY);
    const badge = tier === "low" ? "Low" : tier === "mid" ? "Mid" : "High";
    return `${title} · ${badge}`;
  }

  function rememberPending(
    round: {
      drill: DrillId | "challenge";
      hits: number;
      averageSplitMs: number | null;
      fastestSplitMs: number | null;
      heightTier: "low" | "mid" | "high" | null;
      poundCount: PoundCount | null;
      holdMs: number | null;
    } | null,
  ) {
    pendingRef.current = round;
    setPending(round);
  }

  function clearRound() {
    rememberPending(null);
    setSaving(false);
    setDrillResult(null);
    setPreview([]);
    drillRef.current = null;
    drillIdRef.current = null;
    setDrillView(null);
    setRoundKind("challenge");
    stopCounting();
  }

  function savePending(thenReplay = false) {
    const round = pendingRef.current;
    const id = savePlayerIdRef.current;
    if (!round || !shouldStoreRound("completed") || !plusRef.current) return;
    if (id == null) {
      setSaveNote("Add a player to save this round on the roster.");
      return;
    }
    setSaving(true);
    setSaveNote(null);
    void saveDribbleSession({
      data: {
        playerId: id,
        drill: round.drill,
        hits: round.hits,
        averageSplitMs: round.averageSplitMs,
        fastestSplitMs: round.fastestSplitMs,
        durationMs: CHALLENGE_MS,
        heightTier: round.heightTier,
        poundCount: round.poundCount,
        holdMs: round.holdMs,
      },
    })
      .then(() => {
        onSavedRef.current();
        if (thenReplay) replayDrill();
        else clearRound();
      })
      .catch((err: unknown) => {
        setSaveNote(err instanceof Error ? err.message : "Could not save this round.");
        setSaving(false);
      });
  }

  function discardPending() {
    clearRound();
  }

  function beginChallenge(now: number) {
    if (phaseRef.current !== "arming") return;
    if (roundKindRef.current === "drill") {
      beginDrill(now);
      return;
    }
    resetScore();
    challengeStartRef.current = now;
    challengeEndRef.current = now + CHALLENGE_MS;
    secondsRef.current = 30;
    setSecondsLeft(30);
    showGoRef.current = true;
    setShowGo(true);
    setRunning(true);
    settingsRef.current.learnSize = true;
    phaseRef.current = "challenge";
    setPhase("challenge");
    sessionRef.current?.resetLock();
    setTruthBase(worldRef.current?.truth ?? 0);
  }

  function finishChallenge() {
    if (phaseRef.current !== "challenge") return;
    setRunning(false);
    showGoRef.current = false;
    setShowGo(false);
    settingsRef.current.learnSize = false;
    phaseRef.current = "result";
    setPhase("result");
    const score = countRef.current;
    setFinalScore(score);
    const previous = bestRef.current?.score ?? null;
    setPreviousBest(previous);
    const better = isBetterScore(score, previous);
    setImproved(better);
    if (plusRef.current) {
      if (!shouldStoreRound("completed")) return;
      savePlayerIdRef.current = playerIdRef.current;
      setSavePlayerId(playerIdRef.current);
      rememberPending({
        drill: "challenge",
        hits: score,
        averageSplitMs: null,
        fastestSplitMs: null,
        heightTier: null,
        poundCount: null,
        holdMs: null,
      });
      setSaveNote(null);
      return;
    }
    if (better) {
      const record = { score, at: new Date().toISOString() };
      bestRef.current = record;
      setBest(record);
      saveBest(record);
    }
  }

  function beginDrill(now: number) {
    const id = drillIdRef.current;
    if (!id || phaseRef.current !== "arming") return;
    drillRef.current = new DrillRound(id, tuningRef.current);
    phaseRef.current = "drill";
    setPhase("drill");
    challengeStartRef.current = now;
    challengeEndRef.current = now + CHALLENGE_MS;
    secondsRef.current = 30;
    setSecondsLeft(30);
    showGoRef.current = true;
    setShowGo(true);
    setPrep("off");
    setArmTitle("");
    setShowCircle(false);
    settingsRef.current.learnSize = true;
    publishDrill(false);
  }

  function finishDrill() {
    if (phaseRef.current !== "drill") return;
    showGoRef.current = false;
    setShowGo(false);
    settingsRef.current.learnSize = false;
    phaseRef.current = "drill-result";
    setPhase("drill-result");
    const round = drillRef.current;
    const id = drillIdRef.current;
    if (!round || !id) return;
    if (!shouldStoreRound("completed")) {
      clearRound();
      return;
    }
    const previous = drillBestsRef.current[id];
    const improvedHits = round.hits > (previous?.hits ?? 0);
    const improvedSplit =
      round.bestSplitMs != null &&
      (previous?.bestSplit == null || round.bestSplitMs < previous.bestSplit);
    setDrillResult({
      id,
      hits: round.hits,
      averageMs: round.averageSplitMs(),
      bestSplitMs: round.bestSplitMs,
      improvedHits,
      improvedSplit,
    });
    savePlayerIdRef.current = playerIdRef.current;
    setSavePlayerId(playerIdRef.current);
    const tier = heightTier(zonesRef.current.floorY, zonesRef.current.hipY);
    rememberPending({
      drill: id,
      hits: round.hits,
      averageSplitMs: round.averageSplitMs(),
      fastestSplitMs: round.bestSplitMs,
      heightTier: tier,
      poundCount: id === "pound-crossover" ? (tuningRef.current.pounds ?? 1) : null,
      holdMs: id === "air-stall" ? (tuningRef.current.holdMs ?? DEFAULT_HOLD_MS) : null,
    });
    setSaveNote(null);
  }

  function enterPlacement(id: DrillId) {
    if (id === "air-stall" && !AIR_STALL_ENABLED) return;
    if (!plusRef.current) {
      setDrillOpen(true);
      return;
    }
    if (!sourceReady) return;
    if (
      phaseRef.current === "challenge" ||
      phaseRef.current === "drill" ||
      phaseRef.current === "arming" ||
      phaseRef.current === "placing"
    ) {
      return;
    }
    primeAudio();
    setRoundKind("drill");
    drillIdRef.current = id;
    drillRef.current = null;
    setDrillResult(null);
    rememberPending(null);
    setSaveNote(null);
    setDrillOpen(false);
    setRunning(false);
    closeCalibrate();
    phaseRef.current = "placing";
    setPhase("placing");
  }

  function startDrillCountdown() {
    closeCalibrate();
    setShowCircle(false);
    armStageRef.current = "countdown";
    setPrep("countdown");
    setArmTitle(roundKindRef.current === "drill" ? "Drill starting" : "");
    armStartRef.current = performance.now();
    armTextRef.current = "3";
    setArmText("3");
    showGoRef.current = false;
    setShowGo(false);
    if (soundRef.current) playCountTick("3");
    phaseRef.current = "arming";
    setPhase("arming");
  }

  function startDrillPrep() {
    const id = drillIdRef.current;
    if (!id) return;
    drillRef.current = new DrillRound(id, tuningRef.current);
    setRoundKind("drill");
    setRunning(false);
    setDrillResult(null);
    rememberPending(null);
    setSaveNote(null);
    armStartRef.current = performance.now();
    armTextRef.current = "3";
    setArmText("3");
    showGoRef.current = false;
    setShowGo(false);
    closeCalibrate();
    if (modeRef.current === "demo") {
      armStageRef.current = "countdown";
      setPrep("countdown");
      setArmTitle("Drill starting");
      setShowCircle(false);
    } else {
      armStageRef.current = "position";
      setPrep("position");
      setArmTitle(CALIBRATE_DIRECTIONS);
      setShowCircle(true);
    }
    if (soundRef.current) playCountTick("3");
    phaseRef.current = "arming";
    setPhase("arming");
    publishDrill(false);
  }

  function replayDrill() {
    if (!drillIdRef.current) return;
    setSaving(false);
    startDrillPrep();
  }

  function commitPlacement() {
    if (!drillIdRef.current || phaseRef.current !== "placing") return;
    startDrillPrep();
  }

  function stopDrillEarly() {
    if (shouldStoreRound("cancelled")) {
      finishDrill();
      return;
    }
    clearRound();
  }

  function startFree() {
    if (!sourceReady) return;
    primeAudio();
    closeCalibrate();
    sessionRef.current?.resetLock();
    setRunning(true);
    phaseRef.current = "free";
    setPhase("free");
    setTruthBase(worldRef.current?.truth ?? 0);
  }

  function startChallenge() {
    if (!sourceReady) return;
    if (
      phaseRef.current === "placing" ||
      phaseRef.current === "arming" ||
      phaseRef.current === "challenge" ||
      phaseRef.current === "drill"
    )
      return;
    primeAudio();
    setRoundKind("challenge");
    resetScore();
    setRunning(false);
    armStartRef.current = performance.now();
    armTextRef.current = "3";
    setArmText("3");
    showGoRef.current = false;
    setShowGo(false);
    closeCalibrate();
    if (modeRef.current === "demo") {
      armStageRef.current = "countdown";
      setPrep("countdown");
      setArmTitle("");
      setShowCircle(false);
    } else {
      armStageRef.current = "position";
      setPrep("position");
      setArmTitle(CALIBRATE_DIRECTIONS);
      setShowCircle(true);
    }
    if (soundRef.current) playCountTick("3");
    phaseRef.current = "arming";
    setPhase("arming");
    sessionRef.current?.resetLock();
  }

  function onPrimary() {
    const phaseNow = phaseRef.current;
    if (
      phaseNow === "placing" ||
      phaseNow === "drill" ||
      (phaseNow === "arming" && roundKindRef.current === "drill")
    ) {
      stopDrillEarly();
      return;
    }
    if (phaseNow === "result" || phaseNow === "drill-result") return;
    if (phaseNow === "arming" || phaseNow === "free" || phaseNow === "challenge") {
      stopCounting();
      return;
    }
    startFree();
  }

  function stopCamera() {
    cameraGen.current += 1;
    stopStream(streamRef.current);
    streamRef.current = null;
    setCameraFps(null);
    const video = videoRef.current;
    if (video) video.srcObject = null;
    setCameraState("off");
    setFellBack(false);
  }

  async function holdWake() {
    const gen = ++wakeGen.current;
    const lock = await requestWakeLock();
    if (gen !== wakeGen.current) {
      await releaseWakeLock(lock);
      return;
    }
    if (!lock) {
      setWakeHeld(false);
      return;
    }
    await releaseWakeLock(sentinelRef.current);
    if (gen !== wakeGen.current) {
      await releaseWakeLock(lock);
      return;
    }
    sentinelRef.current = lock;
    setWakeHeld(true);
  }

  async function startCamera(nextFacing: Facing) {
    const gen = ++cameraGen.current;
    setScreen("session");
    screenRef.current = "session";
    setMode("camera");
    modeRef.current = "camera";
    setCameraState("starting");
    setCameraError(null);
    primeAudio();
    void holdWake();
    try {
      stopStream(streamRef.current);
      const opened = await openCamera(nextFacing, requestedFps);
      if (gen !== cameraGen.current) {
        stopStream(opened.stream);
        return;
      }
      streamRef.current = opened.stream;
      const video = videoRef.current;
      if (!video) {
        stopStream(opened.stream);
        return;
      }
      video.muted = true;
      video.playsInline = true;
      video.srcObject = opened.stream;
      await video.play();
      if (gen !== cameraGen.current) {
        stopStream(opened.stream);
        return;
      }
      setActualFacing(opened.facing);
      setFellBack(opened.fellBack);
      setCameraFps(trackFrameRate(opened.stream));
      setCameraState("on");
      sessionRef.current?.resetMotion();
      if (ballProfileRef.current) sessionRef.current?.rememberBall(ballProfileRef.current);
      closeCalibrate();
      setShowCircle(false);
    } catch (err) {
      if (gen !== cameraGen.current) return;
      setCameraState("error");
      setCameraError(err instanceof Error ? err.message : "The camera didn't start.");
    }
  }

  function startDemo() {
    primeAudio();
    void holdWake();
    stopCamera();
    ensureWorld().reset();
    setDemoTruth(0);
    setTruthBase(0);
    setMode("demo");
    modeRef.current = "demo";
    setScreen("session");
    screenRef.current = "session";
    setCameraError(null);
    closeCalibrate();
    setArmTap(false);
    armTapRef.current = false;
    sessionRef.current?.resetMotion();
  }

  function goHome() {
    clearRound();
    stopCamera();
    void releaseWakeLock(sentinelRef.current);
    sentinelRef.current = null;
    setWakeHeld(false);
    wakeGen.current += 1;
    setScreen("home");
    screenRef.current = "home";
    const canvas = overlayRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function onStagePointer(event: ReactPointerEvent<HTMLDivElement>) {
    if (screenRef.current !== "session") return;
    if (!tapSamplesColor({
      armTap: armTapRef.current,
      phase: phaseRef.current,
      calibrating: calibratingRef.current,
    }))
      return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const sample = sessionRef.current?.sampleAt(x, y) ?? null;
    sessionRef.current?.markTap(x, y, sample ? cssColor(sample.color) : null);
    if (!sample) {
      note("Tap the ball on your screen, right on the orange");
      return;
    }
    if (sampleIsSkin(sample.color)) {
      note("That looks like skin, tap the ball.");
      return;
    }
    const picked = acceptColorSample(
      { target, calibrated, armTap: true, sheetOpen: false },
      sample.color,
    );
    setTarget(picked.target);
    setCalibrated(picked.calibrated);
    setArmTap(picked.armTap);
    armTapRef.current = picked.armTap;
    note("That's the ball's color");
    sessionRef.current?.lockAt(sample.x, sample.y);
  }

  const sourceReady = mode === "demo" || cameraState === "on";

  useEffect(() => {
    bestRef.current = best;
    soundRef.current = sound;
    screenRef.current = screen;
    armTapRef.current = armTap;
    modeRef.current = mode;
    phaseRef.current = phase;
    settingsRef.current = {
      target,
      toleranceLevel: tune.tolerance,
      minAmplitudePx: tune.amplitude,
      cooldownMs: tune.cooldown,
      counting,
      debug,
      mirrored: mode === "demo" || actualFacing === "user",
      calibrating: calibratingRef.current,
      learnSize: phase === "drill" || phase === "challenge",
      pace: requestedFps != null,
    };
    swapRef.current = swapSides;
    zonesRef.current = zones;
    drillBestsRef.current = drillBests;
    readSourceRef.current = () => {
      if (modeRef.current === "demo") {
        demoCanvasRef.current = ensureDemoCanvas(demoCanvasRef.current);
        const canvas = demoCanvasRef.current;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        const world = ensureWorld();
        world.step(performance.now());
        drawDemoFrame(ctx, world);
        return { image: canvas, width: canvas.width, height: canvas.height, rotation: 0 };
      }
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0) return null;
      return {
        image: video,
        width: video.videoWidth,
        height: video.videoHeight,
        rotation: "auto",
        presentedFrames: presentedRef.current,
      };
    };
    onPrimaryRef.current = onPrimary;
    stopCameraRef.current = stopCamera;
    onFrameRef.current = (now: number) => {
      if (phaseRef.current === "arming") {
        if (armStageRef.current === "acquire") return;
        const elapsed = now - armStartRef.current;
        const label = armLabel(elapsed);
        if (label !== armTextRef.current) {
          armTextRef.current = label;
          setArmText(label);
          if (soundRef.current && label !== "3") playCountTick(label);
        }
        if (elapsed >= ARM_MS) {
          if (armStageRef.current === "position") {
            armStageRef.current = "acquire";
            setPrep("acquire");
            setArmTitle("");
            armTextRef.current = "";
            setArmText("");
            setShowCircle(true);
            openCalibrate();
            return;
          }
          beginChallenge(now);
        }
        return;
      }
      if (phaseRef.current !== "challenge" && phaseRef.current !== "drill") return;
      const left = challengeSecondsLeft(now, challengeEndRef.current);
      if (left !== secondsRef.current) {
        secondsRef.current = left;
        setSecondsLeft(left);
      }
      const go = now - challengeStartRef.current < 450;
      if (go !== showGoRef.current) {
        showGoRef.current = go;
        setShowGo(go);
      }
      if (left === 0) {
        if (phaseRef.current === "drill") finishDrill();
        else finishChallenge();
      }
    };
    onBallRef.current = (ball, stageW, stageH, now) => {
      const round = drillRef.current;
      const phaseNow = phaseRef.current;
      const showing =
        round &&
        (phaseNow === "drill" || (phaseNow === "arming" && roundKindRef.current === "drill"));
      if (!showing || stageW < 2 || stageH < 2) return;
      let step = round.step();
      let box = placeBox(
        step,
        settingsRef.current.mirrored,
        swapRef.current,
        zonesRef.current,
        null,
      );
      let scored = false;
      if (phaseNow === "drill") {
        const rect = { x: box.x * stageW, y: box.y * stageH, w: box.w * stageW, h: box.h * stageH };
        const coast = coastRef.current.push(ball, now);
        const swept = ballHitsTarget(coast.from, coast.to, coast.radius, rect);
        const presentInside =
          coast.present && ball && !ball.coasting
            ? circleHitsRect(ball.x, ball.y, ball.r, rect)
            : false;
        const center = coast.to;
        const bottom = rect.y + rect.h;
        const floorEdge = bottom >= stageH * 0.96;
        const movingDown = !coast.from || !coast.to || coast.to.y + 1 >= coast.from.y;
        const touching = presentInside || (swept && movingDown);
        let exit: "none" | "below" | "side" | "above" = "none";
        if (center && !touching) {
          if (center.y > bottom) exit = "below";
          else if (center.y < rect.y) exit = "above";
          else if (center.x < rect.x || center.x > rect.x + rect.w) exit = "side";
        }
        const holding = round.holding();
        const hitBox = box;
        const hitLabel = liveLabel(
          drillIdRef.current ?? "right-pound",
          round.index,
          tuningRef.current,
        );
        scored = holding
          ? round.updateHold(presentInside, now)
          : round.update(touching, now, exit, floorEdge, movingDown);
        if (scored) {
          flashRef.current += 1;
          const burstId = flashRef.current;
          setHitBurst({ id: burstId, box: hitBox, label: hitLabel });
          window.clearTimeout(burstTimer.current);
          burstTimer.current = window.setTimeout(() => {
            setHitBurst((current) => (current?.id === burstId ? null : current));
          }, 220);
          step = round.step();
          box = placeBox(
            step,
            settingsRef.current.mirrored,
            swapRef.current,
            zonesRef.current,
            null,
          );
          if (soundRef.current) {
            if (holding) playStall();
            else playHit();
          }
          try {
            navigator.vibrate?.(18);
          } catch {
            // Vibration is optional.
          }
        }
      }
      if (!scored && !round.holding() && now - drillPaintRef.current < 200) return;
      drillPaintRef.current = now;
      setDrillView({
        box,
        label: liveLabel(drillIdRef.current ?? "right-pound", round.index, tuningRef.current),
        hits: round.hits,
        averageMs: round.averageSplitMs(),
        bestSplitMs: round.bestSplitMs,
        lastSplitMs: round.lastSplitMs(),
        flash: flashRef.current,
      });
    };
    onBounceRef.current = () => {
      if (!settingsRef.current.counting) return;
      if (phaseRef.current === "challenge" && performance.now() >= challengeEndRef.current) return;
      countRef.current += 1;
      setCount(countRef.current);
      if (soundRef.current) playBounce();
      try {
        navigator.vibrate?.(12);
      } catch {
        // Vibration is optional.
      }
    };
    onHudRef.current = (next) => {
      setHud(next);
      if (modeRef.current === "demo") setDemoTruth(worldRef.current?.truth ?? 0);
      else setDemoTruth(null);
    };
  });

  useEffect(() => {
    if (phase !== "placing") return;
    const id = drillIdRef.current;
    if (!id) return;
    const mirrored = mode === "demo" || actualFacing === "user";
    setPreview(
      drillPreviewSteps(id).map((step) => ({
        key: `${step.side}-${step.height}`,
        label: previewLabel(id, step),
        box: placeBox(step, mirrored, swapSides, zones, null),
      })),
    );
  }, [phase, zones, swapSides, mode, actualFacing]);

  useEffect(() => {
    tuningRef.current = { pounds, holdMs };
  }, [pounds, holdMs]);

  useEffect(() => {
    saveTuning(tune);
  }, [tune]);

  useEffect(() => {
    saveBoxSettings(zones);
  }, [zones]);

  useEffect(() => {
    playerIdRef.current = playerId;
    plusRef.current = plus;
    onSavedRef.current = onSaved;
  });

  useEffect(() => {
    if (!plus) {
      const local = loadBest();
      bestRef.current = local;
      drillBestsRef.current = {};
      setBest(local);
      setDrillBests({});
      return;
    }
    const nextBest = challengeBest(history.bests);
    const nextDrills = drillRecordBests(history.bests);
    bestRef.current = nextBest;
    drillBestsRef.current = nextDrills;
    setBest(nextBest);
    setDrillBests(nextDrills);
  }, [plus, playerId, history]);

  useEffect(() => {
    return () => stopCameraRef.current();
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "true");
    video.setAttribute("webkit-playsinline", "true");
  }, []);

  useEffect(() => {
    if (screen !== "session") return;
    let raf = 0;
    let vfc = 0;
    let frameId = 0;
    let stopped = false;
    const schedule = () => {
      if (stopped) return;
      const video = videoRef.current;
      const paced = requestedFps != null && modeRef.current === "camera";
      if (paced && video?.srcObject && typeof video.requestVideoFrameCallback === "function") {
        vfc = video.requestVideoFrameCallback((now) => {
          frameId += 1;
          loop(now, frameId);
        });
        return;
      }
      raf = requestAnimationFrame((now) => loop(now));
    };
    const loop = (now: number, presentedFrames?: number) => {
      if (stopped) return;
      presentedRef.current = presentedFrames;
      if (!sessionRef.current) {
        sessionRef.current = new VisionSession({
          getOverlay: () => overlayRef.current,
          getSettings: () => settingsRef.current,
          getDebug: () => ({ mask: maskRef.current, spark: sparkRef.current }),
          onBounce: () => onBounceRef.current(),
          onHud: (next) => onHudRef.current(next),
          onFrame: (nowFrame) => onFrameRef.current(nowFrame),
          onBall: (ball, stageW, stageH, nowFrame) =>
            onBallRef.current(ball, stageW, stageH, nowFrame),
          onCalibrate: (update) => {
            if (update.sample) {
              const sample = { ...update.sample.target, ...update.sample };
              const duringRun = armStageRef.current === "acquire";
              applyBall(sample, !duringRun);
              if (duringRun) startDrillCountdown();
              return;
            }
            setCalProgress(update.progress);
          },
        });
        if (ballProfileRef.current) sessionRef.current.rememberBall(ballProfileRef.current);
      }
      sessionRef.current.tick(now, readSourceRef.current());
      schedule();
    };
    schedule();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      videoRef.current?.cancelVideoFrameCallback?.(vfc);
    };
  }, [screen, requestedFps, mode]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "BUTTON" || tag === "INPUT" || tag === "TEXTAREA") return;
      event.preventDefault();
      onPrimaryRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onHide = () => stopCameraRef.current();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  useEffect(() => {
    if (screen !== "session") return;
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      void requestWakeLock().then((lock) => {
        if (!lock) return;
        sentinelRef.current = lock;
        setWakeHeld(true);
      });
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [screen]);

  useEffect(() => () => window.clearTimeout(tapTimer.current), []);

  return (
    <div className="relative h-dvh overflow-hidden bg-court text-paper">
      <div className="absolute inset-0 touch-none" onPointerDown={onStagePointer}>
        <video
          ref={videoRef}
          className={cn("pointer-events-none absolute inset-0 h-full w-full opacity-0")}
          playsInline
          muted
          autoPlay
          disablePictureInPicture
        />
        <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 h-full w-full" />
      </div>
      {screen === "home" ? (
        <HomeScreen
          best={best}
          error={cameraError}
          plus={plus}
          signedIn={signedIn}
          playerName={playerName}
          players={players}
          playerId={playerId}
          recent={history.sessions}
          onSelectPlayer={onSelectPlayer}
          onAddPlayer={onAddPlayer}
          onCamera={() => void startCamera("user")}
          onHelp={() => setHelpOpen(true)}
        />
      ) : (
        <SessionChrome
          mode={mode}
          cameraState={cameraState}
          cameraError={cameraError}
          fellBack={fellBack}
          wakeHeld={wakeHeld}
          phase={phase}
          secondsLeft={secondsLeft}
          armText={armText}
          armTitle={armTitle}
          showCircle={showCircle}
          showGo={showGo}
          best={best?.score ?? null}
          finalScore={finalScore}
          improved={improved}
          previousBest={previousBest}
          target={target}
          calibrated={calibrated}
          armTap={armTap}
          tolerance={tune.tolerance}
          amplitude={tune.amplitude}
          cooldown={tune.cooldown}
          debug={debug}
          sound={sound}
          hud={hud}
          fpsAsked={requestedFps}
          cameraFps={cameraFps}
          demoTruth={
            mode === "demo" && demoTruth != null && (counting || count > 0)
              ? Math.max(0, demoTruth - truthBase)
              : null
          }
          tapMessage={tapMessage}
          sourceReady={sourceReady}
          calibrating={calibrating}
          calProgress={calProgress}
          ballReady={ballReady}
          maskRef={maskRef}
          sparkRef={sparkRef}
          onHome={goHome}
          onPrimary={onPrimary}
          onChallenge={startChallenge}
          onReset={() => {
            const kept = resetCountKeepingBoxes({
              count: countRef.current,
              boxes: zonesRef.current,
            });
            zonesRef.current = kept.boxes;
            if (
              phaseRef.current === "placing" ||
              phaseRef.current === "drill" ||
              phaseRef.current === "drill-result" ||
              phaseRef.current === "result" ||
              (phaseRef.current === "arming" && roundKindRef.current === "drill")
            ) {
              if (!shouldStoreRound("cancelled")) clearRound();
            }
            resetScore();
            stopCounting();
            sessionRef.current?.resetLock();
            if (modeRef.current === "demo") {
              ensureWorld().reset();
              setDemoTruth(0);
              setTruthBase(0);
            }
          }}
          onFlip={() =>
            void startCamera(actualFacing === "environment" ? "user" : "environment")
          }
          onToggleColor={() => {
            setDebug(false);
            openCalibrate();
          }}
          onToggleDebug={() => {
            setDebug((open) => !open);
          }}
          onToggleSound={() => {
            setSound((value) => !value);
            primeAudio();
          }}
          onTolerance={(value) => {
            setTune((current) => ({ ...current, tolerance: value }));
            sessionRef.current?.resetLock();
          }}
          onAmplitude={(value) => setTune((current) => ({ ...current, amplitude: value }))}
          onCooldown={(value) => setTune((current) => ({ ...current, cooldown: value }))}
          onRetapColor={() => {
            const next = retapBallColor({
              target,
              calibrated,
              armTap,
              sheetOpen: false,
            });
            setArmTap(next.armTap);
            armTapRef.current = next.armTap;
            closeCalibrate();
            sessionRef.current?.resetLock();
            note(RETAP_PROMPT);
          }}
          onResetOrange={() => {
            const next = resetToOrange({
              target,
              calibrated,
              armTap,
              sheetOpen: false,
            });
            clearBallProfile();
            ballProfileRef.current = null;
            setTarget(next.target);
            setCalibrated(next.calibrated);
            setArmTap(next.armTap);
            armTapRef.current = next.armTap;
            closeCalibrate();
            sessionRef.current?.resetLock();
            sessionRef.current?.forgetBall();
            note("Back to the usual orange ball");
          }}
          onRetryCamera={() => void startCamera("user")}
          onStartDemo={startDemo}
          onAgain={startChallenge}
          onDone={stopCounting}
          onHelp={() => setHelpOpen(true)}
          saveNote={saveNote}
          savedOn={plus ? "player" : "phone"}
          heroLabel={
            roundKind === "drill" &&
            (phase === "arming" || phase === "drill" || phase === "drill-result")
              ? "Hits"
              : "Dribbles"
          }
          heroValue={
            roundKind === "drill" &&
            (phase === "arming" || phase === "drill" || phase === "drill-result")
              ? (drillView?.hits ?? 0)
              : count
          }
          drill={{
            open: drillOpen,
            placing: phase === "placing",
            preview,
            showBox:
              roundKind === "drill" &&
              (phase === "drill" || (phase === "arming" && prep === "countdown")) &&
              drillView != null,
            box: drillView?.box ?? null,
            label: drillView?.label ?? "",
            hits: drillView?.hits ?? 0,
            average: formatSplit(drillView?.averageMs ?? null),
            best: formatSplit(drillView?.bestSplitMs ?? null),
            last: formatSplit(drillView?.lastSplitMs ?? null),
            flash: drillView?.flash ?? 0,
            swap: swapSides,
            floorHeight: heightFromCanvasY(zones.floorY, FLOOR_CANVAS),
            hipHeight: heightFromCanvasY(zones.hipY, hipSliderRange(zones.floorY)),
            boxSize: sizeFromScale(zones.scale ?? 1),
            drillId: drillIdRef.current,
            pounds,
            holdMs,
            holdFraction: drillView && phase === "drill" ? (drillRef.current?.holdFraction ?? 0) : 0,
            hitBurst,
            bests: drillBests,
            result:
              phase === "drill-result" && drillResult
                ? {
                    name: summaryName(drillResult.id),
                    hits: drillResult.hits,
                    average: formatSplit(drillResult.averageMs),
                    bestSplit: formatSplit(drillResult.bestSplitMs),
                    improvedHits: drillResult.improvedHits,
                    improvedSplit: drillResult.improvedSplit,
                  }
                : null,
            savePrompt:
              pending == null
                ? null
                : {
                    players: players.map((row) => ({ id: row.id, name: row.name })),
                    playerId: savePlayerId,
                    saving,
                    note: saveNote,
                    onPlayer: (id) => {
                      savePlayerIdRef.current = id;
                      setSavePlayerId(id);
                    },
                    onSave: () => savePending(false),
                    onSaveAgain: () => savePending(true),
                    onDiscard: discardPending,
                    onAgain: replayDrill,
                  },
            onOpen: () => {
              setDrillOpen((open) => !open);
              closeCalibrate();
              setDebug(false);
            },
            onClose: () => setDrillOpen(false),
            onStart: enterPlacement,
            onSwap: () => {
              setSwapSides((value) => {
                swapRef.current = !value;
                return !value;
              });
            },
            onFloorHeight: (height) => {
              setZones((current) => {
                const floorY = canvasYFromHeight(height, FLOOR_CANVAS);
                const next = { ...current, floorY, hipY: clampHipToFloor(floorY, current.hipY) };
                zonesRef.current = next;
                return next;
              });
            },
            onHipHeight: (height) => {
              setZones((current) => {
                const next = {
                  ...current,
                  hipY: canvasYFromHeight(height, hipSliderRange(current.floorY)),
                };
                zonesRef.current = next;
                return next;
              });
            },
            onBoxSize: (size) => {
              setZones((current) => {
                const next = { ...current, scale: scaleFromSize(size) };
                zonesRef.current = next;
                return next;
              });
            },
            onPounds: (count) => {
              tuningRef.current = { ...tuningRef.current, pounds: count };
              setPounds(count);
            },
            onHoldMs: (ms) => {
              tuningRef.current = { ...tuningRef.current, holdMs: ms };
              setHoldMs(ms);
            },
            onResetBoxes: () => {
              const next = resetBoxSettings();
              zonesRef.current = next;
              setZones(next);
            },
            onBegin: commitPlacement,
            onCancelPlacement: stopDrillEarly,
            locked: !plus,
            signedIn,
          }}
        />
      )}
      <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </div>
  );
}
