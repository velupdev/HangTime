export type Facing = "user" | "environment";

/** Video constraints. `fps` null is the fallback camera: 30fps, and no higher. */
export function cameraVideoConstraints(facing: Facing, fps: number | null): MediaTrackConstraints {
  const front = facing === "user";
  return {
    facingMode: { ideal: facing },
    width: { ideal: front ? 960 : 1280 },
    height: { ideal: 720 },
    frameRate: fps == null ? { ideal: 30, max: 30 } : { ideal: fps },
  };
}

export function trackFrameRate(stream: MediaStream | null): number | null {
  const rate = stream?.getVideoTracks()[0]?.getSettings().frameRate;
  if (rate == null || !Number.isFinite(rate) || rate <= 0) return null;
  return rate;
}

export async function openCamera(
  facing: Facing,
  fps?: number | null,
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
): Promise<{ stream: MediaStream; facing: Facing; fellBack: boolean }> {
  if (!window.isSecureContext) {
    throw new Error(
      "The camera needs a secure page (HTTPS). On a phone, open the Vercel link, or use the HTTPS command in the README.",
    );
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      "This browser can't open the camera. Try Safari on iPhone or Chrome on Android.",
    );
  }

  const request = getUserMedia ?? ((constraints) => navigator.mediaDevices.getUserMedia(constraints));
  return requestCamera(facing, fps ?? null, request);
}

/** Opens a camera. A refused frame rate falls back to the 30fps cap. */
export async function requestCamera(
  facing: Facing,
  fps: number | null,
  request: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
): Promise<{ stream: MediaStream; facing: Facing; fellBack: boolean }> {
  if (fps != null) {
    try {
      const stream = await request({ audio: false, video: cameraVideoConstraints(facing, fps) });
      return { stream, facing: reportedFacing(stream, facing), fellBack: false };
    } catch {
      // The phone or the browser refused that rate. Use the normal camera.
    }
  }

  try {
    const stream = await request({ audio: false, video: cameraVideoConstraints(facing, null) });
    return { stream, facing: reportedFacing(stream, facing), fellBack: false };
  } catch {
    const other: Facing = facing === "user" ? "environment" : "user";
    try {
      const stream = await request({ audio: false, video: cameraVideoConstraints(other, null) });
      return { stream, facing: reportedFacing(stream, other), fellBack: true };
    } catch (inner) {
      throw new Error(cameraErrorMessage(inner));
    }
  }
}

export function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

function reportedFacing(stream: MediaStream, fallback: Facing): Facing {
  const mode = stream.getVideoTracks()[0]?.getSettings().facingMode;
  if (mode === "user" || mode === "environment") return mode;
  return fallback;
}

export function cameraErrorMessage(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera permission is blocked. Allow the camera for this site in the browser settings, then try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera was found. You can still watch a practice bounce.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The camera is busy in another app. Close it there, then try again.";
  }
  if (name === "SecurityError") {
    return "The camera needs HTTPS. Open this app from a secure link.";
  }
  if (err instanceof Error && err.message) return err.message;
  return "The camera didn't start. You can still watch a practice bounce.";
}
