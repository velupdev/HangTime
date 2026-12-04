import { BOX_SCALE, DEFAULT_ZONES, FLOOR_CANVAS, HIP_CANVAS } from "./drills.ts";

export type BestRecord = { score: number; at: string };

export type Tuning = {
  tolerance: number;
  amplitude: number;
  cooldown: number;
};

const BEST_KEY = "dribble-lab.best.v1";
const TUNE_KEY = "dribble-lab.tune.v1";
const DRILL_KEY = "dribble-lab.drills.v1";
const BOX_KEY = "dribble-lab.boxes.v1";
const BALL_KEY = "dribble-lab.ball.v1";

export type BoxSettings = { floorY: number; hipY: number; scale: number };

type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
};

/** Color and size learned by holding the ball in the calibrate circle. */
export type BallProfile = {
  h: number;
  s: number;
  v: number;
  area: number;
  radius: number;
  hueSpread: number;
};

export function defaultBoxSettings(): BoxSettings {
  return {
    floorY: DEFAULT_ZONES.floorY,
    hipY: DEFAULT_ZONES.hipY,
    scale: DEFAULT_ZONES.scale ?? 1,
  };
}

export function clampBoxSettings(input: Partial<BoxSettings> | null | undefined): BoxSettings {
  const fallback = defaultBoxSettings();
  const floor = bounds(FLOOR_CANVAS);
  const hip = bounds(HIP_CANVAS);
  return {
    floorY: numberIn(input?.floorY, floor.min, floor.max, fallback.floorY),
    hipY: numberIn(input?.hipY, hip.min, hip.max, fallback.hipY),
    scale: numberIn(input?.scale, BOX_SCALE.small, BOX_SCALE.large, fallback.scale),
  };
}

export function loadBoxSettings(store?: KeyValueStore): BoxSettings {
  const box = activeStore(store);
  if (!box) return defaultBoxSettings();
  try {
    const raw = box.getItem(BOX_KEY);
    if (!raw) return defaultBoxSettings();
    const parsed = JSON.parse(raw) as Partial<BoxSettings>;
    return clampBoxSettings(parsed);
  } catch {
    return defaultBoxSettings();
  }
}

export function saveBoxSettings(settings: Partial<BoxSettings>, store?: KeyValueStore): BoxSettings {
  const next = clampBoxSettings(settings);
  const box = activeStore(store);
  try {
    box?.setItem(BOX_KEY, JSON.stringify(next));
  } catch {
    // Private mode can throw. The session still uses the values in memory.
  }
  return next;
}

export function resetBoxSettings(store?: KeyValueStore): BoxSettings {
  return saveBoxSettings(defaultBoxSettings(), store);
}

export function loadBallProfile(store?: KeyValueStore): BallProfile | null {
  const box = activeStore(store);
  if (!box) return null;
  try {
    const raw = box.getItem(BALL_KEY);
    if (!raw) return null;
    return parseBallProfile(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveBallProfile(profile: BallProfile, store?: KeyValueStore): BallProfile {
  const next = {
    h: numberIn(profile.h, 0, 360, 22),
    s: numberIn(profile.s, 0, 1, 0.8),
    v: numberIn(profile.v, 0, 1, 0.9),
    area: numberIn(profile.area, 40, 20000, 400),
    radius: numberIn(profile.radius, 4, 80, 14),
    hueSpread: numberIn(profile.hueSpread, 0, 9, 4),
  };
  const box = activeStore(store);
  try {
    box?.setItem(BALL_KEY, JSON.stringify(next));
  } catch {
    // Private mode can throw. The session still uses the values in memory.
  }
  return next;
}

export function clearBallProfile(store?: KeyValueStore) {
  const box = activeStore(store);
  try {
    box?.removeItem?.(BALL_KEY);
  } catch {
    // Ignore a store that refuses deletes.
  }
}

function parseBallProfile(value: unknown): BallProfile | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<BallProfile>;
  if (typeof row.h !== "number" || typeof row.area !== "number") return null;
  return saveBallProfile(
    {
      h: row.h,
      s: typeof row.s === "number" ? row.s : 0.8,
      v: typeof row.v === "number" ? row.v : 0.9,
      area: row.area,
      radius: typeof row.radius === "number" ? row.radius : 14,
      hueSpread: typeof row.hueSpread === "number" ? row.hueSpread : 4,
    },
    { getItem: () => null, setItem: () => {} },
  );
}

/** The counter Reset clears the score. The saved box calibration stays. */
export function resetCountKeepingBoxes<T>(session: { count: number; boxes: T }): {
  count: number;
  boxes: T;
} {
  return { count: 0, boxes: session.boxes };
}

function bounds(range: { low: number; high: number }): { min: number; max: number } {
  return { min: Math.min(range.low, range.high), max: Math.max(range.low, range.high) };
}

function activeStore(store?: KeyValueStore): KeyValueStore | null {
  if (store) return store;
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

export const DEFAULT_TUNING: Tuning = {
  tolerance: 0.45,
  amplitude: 14,
  cooldown: 220,
};

export function isBetterScore(score: number, best: number | null): boolean {
  if (score <= 0) return false;
  if (best == null) return true;
  return score > best;
}

export function loadBest(): BestRecord | null {
  const parsed = readJson(BEST_KEY);
  if (!parsed || typeof parsed !== "object") return null;
  const score = (parsed as { score?: unknown }).score;
  const at = (parsed as { at?: unknown }).at;
  if (typeof score !== "number" || !Number.isFinite(score) || score <= 0) return null;
  return { score: Math.floor(score), at: typeof at === "string" ? at : "" };
}

export function saveBest(record: BestRecord) {
  writeJson(BEST_KEY, record);
}

export function loadTuning(): Tuning {
  const parsed = readJson(TUNE_KEY);
  if (!parsed || typeof parsed !== "object") return { ...DEFAULT_TUNING };
  const row = parsed as Partial<Tuning>;
  return {
    tolerance: numberIn(row.tolerance, 0, 1, DEFAULT_TUNING.tolerance),
    amplitude: numberIn(row.amplitude, 6, 48, DEFAULT_TUNING.amplitude),
    cooldown: numberIn(row.cooldown, 120, 450, DEFAULT_TUNING.cooldown),
  };
}

export function saveTuning(tuning: Tuning) {
  writeJson(TUNE_KEY, tuning);
}

export type DrillId =
  | "right-pound"
  | "left-pound"
  | "crossover"
  | "pound-crossover"
  | "air-stall";

export type DrillRecord = { hits: number; bestSplit: number | null; at: string };

export function loadDrillBests(): Partial<Record<DrillId, DrillRecord>> {
  const parsed = readJson(DRILL_KEY);
  if (!parsed || typeof parsed !== "object") return {};
  const out: Partial<Record<DrillId, DrillRecord>> = {};
  for (const id of [
    "right-pound",
    "left-pound",
    "crossover",
    "pound-crossover",
    "air-stall",
  ] as const) {
    const row = (parsed as Record<string, unknown>)[id];
    const record = readDrillRecord(row);
    if (record) out[id] = record;
  }
  return out;
}

export function saveDrillRecord(id: DrillId, next: DrillRecord) {
  const all = loadDrillBests();
  const prev = all[id];
  const hits = Math.max(prev?.hits ?? 0, next.hits);
  const bestSplit = faster(prev?.bestSplit ?? null, next.bestSplit);
  const improved = hits > (prev?.hits ?? 0) || bestSplit !== (prev?.bestSplit ?? null);
  all[id] = { hits, bestSplit, at: improved ? next.at : (prev?.at ?? next.at) };
  writeJson(DRILL_KEY, all);
  return all[id];
}

function faster(a: number | null, b: number | null): number | null {
  if (a == null) return b;
  if (b == null) return a;
  return Math.min(a, b);
}

function readDrillRecord(value: unknown): DrillRecord | null {
  if (!value || typeof value !== "object") return null;
  const hits = (value as { hits?: unknown }).hits;
  const bestSplit = (value as { bestSplit?: unknown }).bestSplit;
  const at = (value as { at?: unknown }).at;
  if (typeof hits !== "number" || !Number.isFinite(hits) || hits < 0) return null;
  return {
    hits: Math.floor(hits),
    bestSplit: typeof bestSplit === "number" && Number.isFinite(bestSplit) ? bestSplit : null,
    at: typeof at === "string" ? at : "",
  };
}

function numberIn(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function readJson(key: string): unknown {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode can throw. The session still works without a saved best.
  }
}
