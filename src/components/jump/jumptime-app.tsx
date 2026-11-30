import { Link } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Smartphone,
  SwitchCamera,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AdSlot } from "@/components/ads/ad-slot";
import { Button } from "@/components/ui/button";
import { computeJump, formatHeight } from "@/lib/jump-math";
import { UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { prepareVideoFile } from "@/lib/prepare-video";
import { loadPlusOffer } from "@/lib/plus/offer-cache";
import { addJump, getPlusOffer, getPlusStatus, listPlayers, type PlayerRow } from "@/lib/plus/server";
import { type VideoMeta } from "@/lib/video-meta";
import { trackUsage } from "@/lib/usage";
import { cn } from "@/lib/utils";

type Units = "in" | "cm";

const FILE_ACCEPT = "video/*,.mov,.mp4,.m4v,.webm,.mkv,.3gp";

export function HangTimeApp() {
  const [hydrated, setHydrated] = useState(false);
  const [showHowTo, setShowHowTo] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const liveRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const discardRef = useRef(false);
  const recordedFps = useRef<number | null>(null);
  const facingRef = useRef<"user" | "environment">("environment");
  const flippingRef = useRef(false);
  const [facing, setFacing] = useState<"user" | "environment">("environment");
  const [previewTick, setPreviewTick] = useState(0);
  const measuredSent = useRef(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [ownsUrl, setOwnsUrl] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [captureFps, setCaptureFps] = useState(120);
  const [fileFps, setFileFps] = useState(120);
  const [units, setUnits] = useState<Units>("in");
  const [frame, setFrame] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [takeoff, setTakeoff] = useState<number | null>(null);
  const [landing, setLanding] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const { user, isPending: authPending } = useCurrentUserState();
  const [isPlus, setIsPlus] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [spotsLeft, setSpotsLeft] = useState<number | null>(null);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [savePlayerId, setSavePlayerId] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const [recording, setRecording] = useState(false);
  const [liveFps, setLiveFps] = useState<number | null>(null);

  const playbackFps = fileFps;
  const maxFrame = Math.max(0, Math.round(duration * playbackFps) - 1);
  const result =
    takeoff !== null && landing !== null
      ? computeJump(takeoff, landing, captureFps)
      : null;
  const implausible =
    result !== null && (result.seconds > 0.85 || result.meters * 39.3700787 > 36);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadPlusOffer(() => getPlusOffer())
      .then((offer) => {
        if (!cancelled) setSpotsLeft(offer.remaining);
      })
      .catch(() => {
        if (!cancelled) setSpotsLeft(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (authPending || !user) {
      setIsPlus(false);
      setIsAdmin(false);
      setPlayers([]);
      return;
    }
    void getPlusStatus()
      .then((s) => {
        setIsPlus(s.plus);
        setIsAdmin(s.admin);
        if (s.plus) {
          return listPlayers({ data: null }).then((rows) => {
            setPlayers(rows);
            setSavePlayerId((id) => id ?? rows[0]?.id ?? null);
          });
        }
      })
      .catch(() => {
        setIsPlus(false);
        setIsAdmin(false);
      });
  }, [authPending, user]);

  const seekFrame = useCallback(
    (next: number) => {
      const video = videoRef.current;
      if (!video) return;
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration;
      if (!dur) return;
      const last = Math.max(0, Math.round(dur * playbackFps) - 1);
      const clamped = Math.max(0, Math.min(next, last));
      video.pause();
      setPlaying(false);
      video.currentTime = Math.min(dur - 0.0001, (clamped + 0.05) / playbackFps);
      setFrame(clamped);
    },
    [duration, playbackFps],
  );

  const applyMeta = useCallback((meta: VideoMeta) => {
    const fps = Math.max(meta.playbackFps, meta.captureFps);
    setFileFps(meta.playbackFps);
    setCaptureFps(fps);
  }, []);

  const loadUrl = useCallback((url: string, name: string, revokeable: boolean) => {
    setVideoUrl((prev) => {
      if (prev && ownsUrl) URL.revokeObjectURL(prev);
      return url;
    });
    setOwnsUrl(revokeable);
    setFileName(name);
    setTakeoff(null);
    setLanding(null);
    measuredSent.current = false;
    setFrame(0);
    setPlaying(false);
    setError(null);
    setSaved(false);
  }, [ownsUrl]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy("Opening video…");
    setProgress(0.05);
    setError(null);
    try {
      const prepared = await prepareVideoFile(file, (ratio, message) => {
        setProgress(ratio);
        setBusy(message);
      });
      loadUrl(prepared.url, file.name, true);
      if (prepared.meta) applyMeta(prepared.meta);
      const cam = recordedFps.current;
      recordedFps.current = null;
      if (cam && cam >= 24) {
        setCaptureFps(cam);
        setFileFps(cam);
      }
      trackUsage("video_upload");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open that video.");
    } finally {
      setBusy(null);
      setProgress(0);
    }
  }

  function resetMarks() {
    setTakeoff(null);
    setLanding(null);
    seekFrame(0);
  }

  function stopTracks() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function clearClip() {
    discardRef.current = true;
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") rec.stop();
    else {
      stopTracks();
      discardRef.current = false;
    }
    setRecording(false);
    setLiveFps(null);
    setVideoUrl((prev) => {
      if (prev && ownsUrl) URL.revokeObjectURL(prev);
      return null;
    });
    setOwnsUrl(false);
    setFileName(null);
    setTakeoff(null);
    setLanding(null);
    setFrame(0);
    setDuration(0);
    setPlaying(false);
    setSaved(false);
    setError(null);
    measuredSent.current = false;
  }

  async function armRecorder(facingMode: "user" | "environment") {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser can't open the camera here. Upload a clip instead.");
      return;
    }
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 240 },
        },
      });
    } catch {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode },
        });
      } catch {
        setError("Camera didn't open. Allow camera access, or upload a clip.");
        return;
      }
    }
    streamRef.current = stream;
    setPreviewTick((n) => n + 1);
    const fps = Math.round(stream.getVideoTracks()[0]?.getSettings().frameRate || 0);
    setLiveFps(fps || null);
    recordedFps.current = fps || null;
    const mime = ["video/mp4", "video/webm;codecs=vp8", "video/webm"].find(
      (type) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type),
    );
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    } catch {
      stopTracks();
      setError("This browser can't record here. Upload a clip instead.");
      return;
    }
    recorderRef.current = rec;
    const chunks: Blob[] = [];
    rec.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    rec.onstop = () => {
      const discard = discardRef.current;
      discardRef.current = false;
      const type = rec.mimeType || mime || "video/mp4";
      stopTracks();
      if (discard) {
        if (!flippingRef.current) setRecording(false);
        return;
      }
      setRecording(false);
      const ext = type.includes("mp4") ? "mp4" : "webm";
      void onFile(new File(chunks, `hangtime-${Date.now()}.${ext}`, { type }));
    };
    rec.start(1000);
    setRecording(true);
  }

  function startRecording() {
    void armRecorder(facingRef.current);
  }

  async function flipCamera() {
    if (flippingRef.current) return;
    flippingRef.current = true;
    const next = facingRef.current === "environment" ? "user" : "environment";
    facingRef.current = next;
    setFacing(next);
    try {
      discardRef.current = true;
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") {
        await new Promise<void>((resolve) => {
          rec.addEventListener("stop", () => resolve(), { once: true });
          rec.stop();
        });
      } else {
        stopTracks();
        discardRef.current = false;
      }
      await armRecorder(next);
    } finally {
      flippingRef.current = false;
    }
  }

  function stopRecording() {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") rec.stop();
  }

  useEffect(() => {
    return () => {
      discardRef.current = true;
      recorderRef.current?.state !== "inactive" && recorderRef.current?.stop();
      stopTracks();
    };
  }, []);

  useEffect(() => {
    const video = liveRef.current;
    const stream = streamRef.current;
    if (!recording || !video || !stream) return;
    video.srcObject = stream;
    void video.play().catch(() => undefined);
  }, [recording, previewTick]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;
    const onMeta = () => {
      setDuration(video.duration || 0);
      seekFrame(0);
    };
    const onTime = () => {
      setFrame(Math.round(video.currentTime * playbackFps));
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    video.addEventListener("loadedmetadata", onMeta);
    video.addEventListener("timeupdate", onTime);
    video.addEventListener("seeked", onTime);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.load();
    return () => {
      video.removeEventListener("loadedmetadata", onMeta);
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("seeked", onTime);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
    };
  }, [videoUrl, playbackFps, seekFrame]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!videoUrl) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekFrame(frame - (e.shiftKey ? 10 : 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seekFrame(frame + (e.shiftKey ? 10 : 1));
      } else if (e.key === " ") {
        e.preventDefault();
        const video = videoRef.current;
        if (!video) return;
        if (video.paused) void video.play();
        else video.pause();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [videoUrl, frame, seekFrame]);

  const unitsSelect = (
    <label className="flex items-center gap-2 text-sm text-muted">
      Units
      <select
        value={units}
        onChange={(e) => setUnits(e.target.value as Units)}
        className="h-11 min-h-11 rounded-md bg-surface px-3 text-fg shadow-[var(--shadow-border)]"
      >
        <option value="in">inches</option>
        <option value="cm">centimeters</option>
      </select>
    </label>
  );

  useEffect(() => {
    if (!hydrated) return;
    trackUsage("page_view");
  }, [hydrated]);

  useEffect(() => {
    if (!result || measuredSent.current) return;
    measuredSent.current = true;
    trackUsage("jump_measured");
  }, [result]);

  if (!hydrated) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
        <header>
          <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
            HangTime Plus
          </p>
          <h1 className="font-display text-5xl font-extrabold tracking-wide text-fg sm:text-6xl">
            Jump Lab
          </h1>
        </header>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-[0.2em] text-primary uppercase">
            HangTime Plus
          </p>
          <h1 className="font-display text-5xl font-extrabold tracking-wide text-fg sm:text-6xl">
            Jump Lab
          </h1>
        </div>
        {unitsSelect}
        <nav className="flex flex-wrap items-center gap-2">
          {authPending ? (
            <div className="h-11 w-28 animate-pulse rounded-md bg-surface" />
          ) : (
            <>
              <Link
                to="/"
                className="inline-flex h-11 min-h-11 items-center rounded-md px-3 text-sm font-semibold text-muted hover:text-fg"
              >
                Home
              </Link>
              <Link
                to="/dribble"
                className="inline-flex h-11 min-h-11 items-center rounded-md bg-[#ff6a1a] px-4 text-sm font-semibold text-[#1a0d06]"
              >
                Dribble Lab
              </Link>
              <Link
                to="/plus"
                className="inline-flex h-11 min-h-11 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-fg"
              >
                {isPlus ? "Roster" : "HangTime Plus"}
              </Link>
              {isAdmin ? (
                <Link
                  to="/admin"
                  className="inline-flex h-11 min-h-11 items-center rounded-md px-3 text-sm font-semibold text-muted hover:text-fg"
                >
                  Users
                </Link>
              ) : null}
              {user ? (
                <UserButton />
              ) : (
                <Link
                  to="/login"
                  className="inline-flex h-11 min-h-11 items-center rounded-md px-3 text-sm font-semibold text-muted hover:text-fg"
                >
                  Sign in
                </Link>
              )}
            </>
          )}
        </nav>
      </header>

      <section className="overflow-hidden rounded-lg bg-surface shadow-[var(--shadow-border)]">
        {showHowTo ? (
          <div className="relative aspect-video w-full bg-bg">
            <iframe
              className="absolute inset-0 h-full w-full"
              src="https://www.youtube-nocookie.com/embed/iRG5s9Tn0Yo?rel=0&autoplay=1"
              title="HangTime Plus — How to use"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowHowTo(true)}
            className="flex w-full items-center gap-4 p-3 text-left sm:p-4"
          >
            <span className="relative block h-20 w-36 shrink-0 overflow-hidden rounded-md bg-bg sm:h-24 sm:w-44">
              <img
                src="https://i.ytimg.com/vi/iRG5s9Tn0Yo/hqdefault.jpg"
                alt=""
                className="h-full w-full object-cover"
              />
              <span className="absolute inset-0 flex items-center justify-center bg-bg/35">
                <span className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-fg">
                  <Play className="size-5" />
                </span>
              </span>
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-semibold tracking-[0.18em] text-primary uppercase">
                How to
              </span>
              <span className="mt-1 block font-display text-2xl font-extrabold tracking-wide text-fg">
                Watch it once
              </span>
              <span className="mt-1 block text-sm text-muted">
                Film, upload, mark takeoff and landing. Watch in full screen.
              </span>
            </span>
          </button>
        )}
        {showHowTo ? (
          <p className="border-t border-border px-4 py-3 text-sm text-muted">
            Watch in full screen.
          </p>
        ) : null}
      </section>

      <ol className="grid gap-2 sm:grid-cols-3">
        <Step
          n="1"
          title="Film on any phone"
          hint="Tap Record, or upload a 240 fps slo-mo."
        >
          <p>
            Tap Record to film without leaving this page. Use Flip if you need
            the front camera to frame yourself. The browser uses the fastest
            rate it can, usually 30 or 60 fps.
          </p>
          <p className="mt-3">
            For the best number, shoot slo-mo in the Camera app at 240 fps,
            then tap Upload a clip. 120 is great too. Prop the phone and keep
            the feet in the frame.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[28rem] text-left">
              <thead>
                <tr className="text-muted">
                  <th className="py-1 pr-3 font-medium">Phone</th>
                  <th className="py-1 pr-3 font-medium">Best</th>
                  <th className="py-1 font-medium">Still fine</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-border">
                  <td className="py-2 pr-3">iPhone 8 / SE 2+</td>
                  <td className="py-2 pr-3">Slo-mo 1080p 240 or 120</td>
                  <td className="py-2">Video 1080p 60 or 30</td>
                </tr>
                <tr className="border-t border-border">
                  <td className="py-2 pr-3">Galaxy S10+</td>
                  <td className="py-2 pr-3">Slow motion 240; Super slow-mo 960 if the burst covers the jump</td>
                  <td className="py-2">Video 1080p 60 or 30</td>
                </tr>
                <tr className="border-t border-border">
                  <td className="py-2 pr-3">Pixel 4+</td>
                  <td className="py-2 pr-3">Slow motion 120 or 240</td>
                  <td className="py-2">Video 1080p 60 or 30</td>
                </tr>
                <tr className="border-t border-border">
                  <td className="py-2 pr-3">Most other phones</td>
                  <td className="py-2 pr-3">Camera → More → Slow motion</td>
                  <td className="py-2">Any 1080p 30 fps clip</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3">
            Keep the original file (USB, AirDrop, Files, Google Photos). Chat
            apps often stretch slo-mo to 30 fps. If Gallery already plays it
            slow, export at 1x / original speed.
          </p>
        </Step>
        <Step
          n="2"
          title="Drop it here"
          hint="Or upload a clip you already filmed."
        >
          <p>
            Drop the clip on this page or tap the player to choose a file. mp4
            and mov from any recent phone work. If the browser needs a moment,
            we are converting it.
          </p>
        </Step>
        <Step
          n="3"
          title="Map your jump"
          hint="Last frame of contact, then the first frame they land."
        >
          <p>
            Scrub to the last frame a toe still touches the floor — that is
            takeoff. Scrub to the first frame a foot touches again — that is
            landing. HangTime does the rest.
          </p>
        </Step>
      </ol>

      <div
        className={cn(
          "flex flex-col gap-6",
          !isPlus ? "lg:grid lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start lg:gap-4" : "",
        )}
      >
        <div className="flex min-w-0 flex-col gap-6">
      <section
        className={cn(
          "overflow-hidden rounded-lg bg-surface shadow-[var(--shadow-border)]",
          dragging ? "ring-2 ring-primary" : "",
        )}
        onDragEnter={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
          setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file) void onFile(file);
        }}
      >
        <div className="relative min-h-56 bg-bg">
          {videoUrl ? (
            <video
              ref={videoRef}
              src={videoUrl}
              playsInline
              muted
              className="mx-auto max-h-80 w-full bg-bg object-contain sm:max-h-96"
            />
          ) : recording ? (
            <video
              ref={liveRef}
              playsInline
              muted
              autoPlay
              className={cn(
                "mx-auto max-h-80 w-full bg-bg object-contain sm:max-h-96",
                facing === "user" ? "-scale-x-100" : "",
              )}
            />
          ) : (
            <div className="flex min-h-56 flex-col items-center justify-center gap-4 px-6 py-12 text-center">
              <Button type="button" variant="primary" onClick={() => void startRecording()}>
                <Smartphone className="size-4" />
                Record
              </Button>
              <label className="cursor-pointer text-sm font-semibold text-primary">
                <Upload className="mr-1 inline size-4" />
                Upload a clip
                <input
                  type="file"
                  accept={FILE_ACCEPT}
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    void onFile(file);
                  }}
                />
              </label>
            </div>
          )}
          {recording ? (
            <button
              type="button"
              onClick={() => void flipCamera()}
              className="absolute top-3 right-3 z-10 inline-flex h-11 items-center gap-2 rounded-full bg-bg/80 px-4 text-sm font-semibold text-fg shadow-[var(--shadow-border)]"
            >
              <SwitchCamera className="size-4" />
              Flip
            </button>
          ) : null}
          {busy ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-bg/80 px-6 text-center">
              <Loader2 className="size-8 animate-spin text-primary" />
              <p className="text-sm font-medium">{busy}</p>
              <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-fg/10">
                <div
                  className="h-full bg-primary transition-all duration-200"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
            </div>
          ) : null}
        </div>

        {recording ? (
          <div className="border-t border-border p-4">
            <Button type="button" variant="primary" className="w-full" onClick={stopRecording}>
              Stop and measure
            </Button>
            <p className="mt-2 text-center text-sm text-muted">
              Recording{liveFps ? ` · camera ${liveFps} fps` : ""}
            </p>
          </div>
        ) : null}

        <div className={cn("flex flex-col gap-3 border-t border-border p-4", recording ? "hidden" : "")}>
          <div className="flex items-center justify-between gap-3 text-sm">
            <p className="truncate text-muted">
              {recording
                ? `Recording${liveFps ? ` · camera ${liveFps} fps` : ""}`
                : (fileName ?? "No video yet")}
              {!recording && videoUrl ? ` · ${fileFps} fps` : ""}
            </p>
            <p className="font-mono text-xs tabular-nums text-fg">
              Frame {Number.isFinite(frame) ? frame : 0}
              {duration ? ` / ${maxFrame}` : ""}
            </p>
          </div>

          <input
            type="range"
            min={0}
            max={Math.max(1, maxFrame)}
            value={Math.min(frame, maxFrame)}
            disabled={!videoUrl}
            onChange={(e) => seekFrame(Number(e.target.value))}
            className="w-full accent-primary"
          />

          <div className="grid grid-cols-5 gap-2">
            <Button
              type="button"
              size="icon"
              disabled={!videoUrl}
              onClick={() => seekFrame(frame - 10)}
              aria-label="Back 10 frames"
            >
              <ChevronLeft className="size-5" />
            </Button>
            <Button
              type="button"
              size="icon"
              disabled={!videoUrl}
              onClick={() => seekFrame(frame - 1)}
              aria-label="Back 1 frame"
            >
              <span className="text-xs font-bold">−1</span>
            </Button>
            <Button
              type="button"
              size="icon"
              variant="primary"
              disabled={!videoUrl}
              onClick={() => {
                const video = videoRef.current;
                if (!video) return;
                if (video.paused) void video.play();
                else video.pause();
              }}
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? (
                <Pause className="size-5" />
              ) : (
                <Play className="size-5 ml-0.5" />
              )}
            </Button>
            <Button
              type="button"
              size="icon"
              disabled={!videoUrl}
              onClick={() => seekFrame(frame + 1)}
              aria-label="Forward 1 frame"
            >
              <span className="text-xs font-bold">+1</span>
            </Button>
            <Button
              type="button"
              size="icon"
              disabled={!videoUrl}
              onClick={() => seekFrame(frame + 10)}
              aria-label="Forward 10 frames"
            >
              <ChevronRight className="size-5" />
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Button
              type="button"
              variant="mark"
              disabled={!videoUrl}
              onClick={() => {
                setTakeoff(frame);
                setSaved(false);
              }}
            >
              Set takeoff
            </Button>
            <Button
              type="button"
              variant="mark"
              disabled={!videoUrl}
              onClick={() => {
                setLanding(frame);
                setSaved(false);
              }}
            >
              Set landing
            </Button>
            <Button
              type="button"
              className="col-span-2 sm:col-span-1"
              disabled={!videoUrl}
              onClick={resetMarks}
            >
              <RotateCcw className="size-4" />
              Reset marks
            </Button>
          </div>
          {videoUrl ? (
            <Button type="button" onClick={clearClip}>
              <RotateCcw className="size-4" />
              New clip
            </Button>
          ) : null}

          <p className="text-sm text-muted">
            Takeoff:{" "}
            <span className="tabular-nums text-fg">
              {takeoff === null ? "—" : takeoff}
            </span>
            {" · "}
            Landing:{" "}
            <span className="tabular-nums text-fg">
              {landing === null ? "—" : landing}
            </span>
          </p>
          <p className="text-sm text-muted">
            Takeoff = last frame a toe still touches the floor. Landing = first
            frame a foot touches again.
          </p>
        </div>
      </section>

      {error ? (
        <p className="rounded-md bg-surface px-4 py-3 text-sm text-fg shadow-[var(--shadow-border)]">
          {error}
        </p>
      ) : null}

      <section
        className={cn(
          "rounded-lg bg-surface px-5 py-6 shadow-[var(--shadow-border)]",
          result ? "ring-1 ring-primary/40" : "",
        )}
      >
        <p className="text-xs font-semibold tracking-[0.18em] text-muted uppercase">
          Vertical
        </p>
        <p className="font-display mt-1 text-6xl font-extrabold tabular-nums tracking-wide text-primary">
          {result ? formatHeight(result.meters, units) : "—"}
        </p>
        {result ? (
          <>
            <p className="mt-2 text-sm text-muted">
              Flight {result.seconds.toFixed(3)} s · {result.frames} frames at{" "}
              {captureFps} fps · h = g t² / 8
            </p>
            {implausible ? (
              <div className="mt-3 space-y-2 text-sm text-muted">
                <p>
                  That hang is huge for a standing jump — the gallery may have
                  already slowed this clip. If it looked like slow-motion, tap
                  the camera rate.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={() => setCaptureFps(120)}>
                    120 fps
                  </Button>
                  <Button type="button" onClick={() => setCaptureFps(240)}>
                    240 fps
                  </Button>
                </div>
              </div>
            ) : null}
            {isPlus ? (
              <form
                className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!result || savePlayerId === null) return;
                  void addJump({
                    data: {
                      playerId: savePlayerId,
                      heightIn: result.meters * 39.3700787,
                      flightS: result.seconds,
                      fps: captureFps,
                    },
                  }).then(() => setSaved(true));
                }}
              >
                <select
                  value={savePlayerId ?? ""}
                  onChange={(e) => setSavePlayerId(Number(e.target.value))}
                  className="h-11 min-h-11 flex-1 rounded-md bg-bg px-3 text-sm text-fg shadow-[var(--shadow-border)]"
                >
                  {players.length === 0 ? (
                    <option value="">Add a player in the coach portal</option>
                  ) : (
                    players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.group_name ? ` · ${p.group_name}` : ""}
                      </option>
                    ))
                  )}
                </select>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={savePlayerId === null || saved}
                >
                  {saved ? "Saved to roster" : "Save to roster"}
                </Button>
              </form>
            ) : (
              <p className="mt-4 text-sm text-muted">
                <Link to="/plus" className="font-semibold text-primary hover:underline">
                  HangTime Plus
                </Link>{" "}
                — first 100 get $10 lifetime
                {spotsLeft !== null
                  ? ` · ${spotsLeft} spot${spotsLeft === 1 ? "" : "s"} left`
                  : ""}
                . Track this jump over time.
              </p>
            )}
          </>
        ) : (
          <p className="mt-2 text-sm text-muted">
            Mark takeoff and landing on the video. Same math as a jump mat.
          </p>
        )}
      </section>
        </div>
        {!isPlus ? (
          <div className="hidden lg:block">
            <AdSlot variant="rail" />
          </div>
        ) : null}
      </div>

      {!isPlus ? (
        <div className="lg:hidden">
          <AdSlot variant="banner" />
        </div>
      ) : null}

      {!isPlus ? (
        <p className="text-center text-sm text-muted">
          <Link to="/plus" className="font-semibold text-primary hover:underline">
            HangTime Plus
          </Link>
          {" — "}
          {spotsLeft === 0
            ? "Founding lifetime is full. "
            : `First 100: $10 lifetime${
                spotsLeft !== null
                  ? ` · ${spotsLeft} spot${spotsLeft === 1 ? "" : "s"} left`
                  : ""
              }. `}
          Track results over time.
          {" · "}
          <Link to="/privacy" className="hover:underline">
            Privacy
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function Step({
  n,
  title,
  hint,
  children,
}: {
  n: string;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <li>
      <details className="rounded-lg bg-surface shadow-[var(--shadow-border)]">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <span className="font-display text-2xl font-extrabold text-primary">{n}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-fg">{title}</span>
            <span className="mt-0.5 block text-xs font-normal text-muted">{hint}</span>
          </span>
          <span className="shrink-0 text-xs font-medium text-muted">More</span>
        </summary>
        <div className="border-t border-border px-4 py-3 text-sm text-muted">
          {children}
        </div>
      </details>
    </li>
  );
}
