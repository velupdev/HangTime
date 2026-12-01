export function wakeLockSupported(): boolean {
  return typeof navigator !== "undefined" && "wakeLock" in navigator;
}

export async function requestWakeLock(): Promise<WakeLockSentinel | null> {
  try {
    if (!wakeLockSupported()) return null;
    return await navigator.wakeLock.request("screen");
  } catch {
    return null;
  }
}

export async function releaseWakeLock(sentinel: WakeLockSentinel | null) {
  try {
    await sentinel?.release();
  } catch {
    // Already released when the tab hid.
  }
}
