/**
 * Map between camera pixels and the on-screen box.
 * iOS Safari often letterboxes a video element no matter what object-fit says,
 * so the app draws the picture itself and uses this math for both the picture
 * and the taps. Front-camera preview is mirrored to match what you tap.
 */

export type FitMode = "cover" | "contain";

export type CoverTransform = {
  scale: number;
  offsetX: number;
  offsetY: number;
};

export function fitTransform(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  mode: FitMode,
): CoverTransform {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) {
    return { scale: 1, offsetX: 0, offsetY: 0 };
  }
  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;
  const cover = mode === "cover";
  const fitWidth = cover ? dstAspect > srcAspect : dstAspect < srcAspect;
  if (fitWidth) {
    const scale = dstW / srcW;
    return { scale, offsetX: 0, offsetY: (dstH - srcH * scale) / 2 };
  }
  const scale = dstH / srcH;
  return { scale, offsetX: (dstW - srcW * scale) / 2, offsetY: 0 };
}

export function coverTransform(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): CoverTransform {
  return fitTransform(srcW, srcH, dstW, dstH, "cover");
}

export type BufferRotation = 0 | 90 | 270;

/**
 * iPhone cameras often deliver a landscape buffer while the phone is portrait
 * (or the other way around). Rotate so the frame matches the screen.
 * Rear camera uses 90° clockwise. The mirrored front camera uses the other way.
 */
export function rotationToUpright(
  bufferW: number,
  bufferH: number,
  screenPortrait: boolean,
  mirrored: boolean,
): BufferRotation {
  if (bufferW <= 0 || bufferH <= 0) return 0;
  const bufferPortrait = bufferH > bufferW;
  if (bufferPortrait === screenPortrait) return 0;
  return mirrored ? 270 : 90;
}

export function orientedSize(
  bufferW: number,
  bufferH: number,
  rotation: BufferRotation,
): { width: number; height: number } {
  if (rotation === 90 || rotation === 270) return { width: bufferH, height: bufferW };
  return { width: bufferW, height: bufferH };
}

/** A point in the raw camera buffer, after the same rotation used when we draw it. */
export function rotatePoint(
  x: number,
  y: number,
  bufferW: number,
  bufferH: number,
  rotation: BufferRotation,
): { x: number; y: number } {
  if (rotation === 90) return { x: bufferH - y, y: x };
  if (rotation === 270) return { x: y, y: bufferW - x };
  return { x, y };
}

export function sourceToDisplay(
  x: number,
  y: number,
  transform: CoverTransform,
  mirrored: boolean,
  dstW: number,
): { x: number; y: number } {
  let dx = x * transform.scale + transform.offsetX;
  const dy = y * transform.scale + transform.offsetY;
  if (mirrored) dx = dstW - dx;
  return { x: dx, y: dy };
}

/**
 * A point in the upright camera image (0–1 across that image) mapped into the
 * stage (0–1), using the same cover crop as the picture on screen.
 * Cropped-away edges land outside 0–1. The visible picture always fills the stage.
 */
export function imageNormToStage(
  nx: number,
  ny: number,
  imageW: number,
  imageH: number,
  stageW: number,
  stageH: number,
  mirrored = false,
): { x: number; y: number } {
  const transform = coverTransform(imageW, imageH, stageW, stageH);
  const display = sourceToDisplay(nx * imageW, ny * imageH, transform, mirrored, stageW);
  return { x: display.x / stageW, y: display.y / stageH };
}

export function displayToSource(
  x: number,
  y: number,
  transform: CoverTransform,
  mirrored: boolean,
  dstW: number,
): { x: number; y: number } {
  let dx = x;
  if (mirrored) dx = dstW - dx;
  return {
    x: (dx - transform.offsetX) / transform.scale,
    y: (y - transform.offsetY) / transform.scale,
  };
}
