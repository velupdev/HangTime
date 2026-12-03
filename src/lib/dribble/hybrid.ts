/** A sports-ball box from the on-device detector, in the same pixels as the color tracker. */
export type AiBall = {
  cx: number;
  cy: number;
  radius: number;
  score: number;
};

export const AI_MIN_SCORE = 0.45;

export type FusionDecision = {
  /** Snap the fast tracker onto the detector when it has no lock, or the lock is on the wrong object. */
  snap: { x: number; y: number; radius: number } | null;
  /** Refresh the color target from the ball's interior so lighting can change. */
  adaptColor: boolean;
};

export function fuseBallTrack(input: {
  ai: AiBall | null;
  color: { x: number; y: number } | null;
  locked: boolean;
}): FusionDecision {
  const ai = input.ai;
  if (!ai || ai.score < AI_MIN_SCORE) return { snap: null, adaptColor: false };
  if (!input.locked || !input.color) {
    return { snap: { x: ai.cx, y: ai.cy, radius: ai.radius }, adaptColor: true };
  }
  const dist = Math.hypot(input.color.x - ai.cx, input.color.y - ai.cy);
  if (dist > Math.max(28, ai.radius * 2.2)) {
    return { snap: { x: ai.cx, y: ai.cy, radius: ai.radius }, adaptColor: true };
  }
  return { snap: null, adaptColor: true };
}

export type RawDetection = {
  boundingBox?: { originX: number; originY: number; width: number; height: number } | null;
  categories: Array<{ categoryName: string; score: number }>;
};

/** Keep the strongest sports-ball box. Other categories are ignored. */
export function sportsBallFromDetections(detections: RawDetection[]): AiBall | null {
  let best: AiBall | null = null;
  for (const detection of detections) {
    const box = detection.boundingBox;
    if (!box || box.width <= 0 || box.height <= 0) continue;
    const category = detection.categories.find((item) =>
      item.categoryName.toLowerCase().includes("ball"),
    );
    if (!category) continue;
    if (best && category.score <= best.score) continue;
    best = {
      cx: box.originX + box.width / 2,
      cy: box.originY + box.height / 2,
      radius: Math.max(box.width, box.height) / 2,
      score: category.score,
    };
  }
  return best;
}
