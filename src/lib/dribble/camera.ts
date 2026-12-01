export type Facing = "user" | "environment";

export async function openCamera(
  facing: Facing,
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

  try {
    const stream = await requestFacing(facing);
    return { stream, facing: reportedFacing(stream, facing), fellBack: false };
  } catch {
    const other: Facing = facing === "user" ? "environment" : "user";
    try {
      const stream = await requestFacing(other);
      return { stream, facing: reportedFacing(stream, other), fellBack: true };
    } catch (inner) {
      throw new Error(cameraErrorMessage(inner));
    }
  }
}

export function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

function requestFacing(facing: Facing) {
  // Front cameras often drop frames if asked for a big picture. Ideal, not exact,
  // so a phone that only has 24fps or 720p still opens.
  const front = facing === "user";
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: facing },
      width: { ideal: front ? 960 : 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30, max: 30 },
    },
  });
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
