export type BestRecord = { score: number; at: string };

export type Tuning = {
  tolerance: number;
  amplitude: number;
  cooldown: number;
};

const BEST_KEY = "dribble-lab.best.v1";
const TUNE_KEY = "dribble-lab.tune.v1";
const DRILL_KEY = "dribble-lab.drills.v1";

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

export type DrillId = "right-pound" | "left-pound" | "crossover" | "pound-crossover";

export type DrillRecord = { hits: number; bestSplit: number | null; at: string };

export function loadDrillBests(): Partial<Record<DrillId, DrillRecord>> {
  const parsed = readJson(DRILL_KEY);
  if (!parsed || typeof parsed !== "object") return {};
  const out: Partial<Record<DrillId, DrillRecord>> = {};
  for (const id of ["right-pound", "left-pound", "crossover", "pound-crossover"] as const) {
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
