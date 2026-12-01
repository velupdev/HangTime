/** Drill ids stored on a roster. `challenge` is the free 30-second bounce count. */
export const DRIBBLE_DRILLS = [
  "right-pound",
  "left-pound",
  "crossover",
  "pound-crossover",
  "challenge",
] as const;

export type DribbleDrill = (typeof DRIBBLE_DRILLS)[number];

export type DribbleSessionInput = {
  playerId: number;
  drill: DribbleDrill;
  hits: number;
  averageSplitMs: number | null;
  fastestSplitMs: number | null;
  durationMs: number;
};

export type DribbleSessionRow = {
  id: number;
  playerId: number;
  drill: DribbleDrill;
  hits: number;
  averageSplitMs: number | null;
  fastestSplitMs: number | null;
  durationMs: number;
  createdAt: string;
};

export type DribbleBest = {
  drill: DribbleDrill;
  hits: number;
  fastestSplitMs: number | null;
  at: string;
};

export type DribbleHistory = {
  sessions: DribbleSessionRow[];
  bests: DribbleBest[];
};

/**
 * A round is stored only after the 30-second clock finishes and the person
 * chooses Save. Stopping or leaving early discards it.
 */
export function shouldStoreRound(end: "completed" | "cancelled"): boolean {
  return end === "completed";
}

/** What a visitor can do. The counter is always free. Drills and roster saves need Plus. */
export function dribbleAccess(plus: boolean): {
  counter: true;
  challenge: true;
  drills: boolean;
  rosterSave: boolean;
} {
  return {
    counter: true,
    challenge: true,
    drills: plus,
    rosterSave: plus,
  };
}

export function isDribbleDrill(value: string): value is DribbleDrill {
  return (DRIBBLE_DRILLS as readonly string[]).includes(value);
}

export function drillLabel(drill: string): string {
  switch (drill) {
    case "right-pound":
      return "Right-hand pound";
    case "left-pound":
      return "Left-hand pound";
    case "crossover":
      return "Crossover";
    case "pound-crossover":
      return "Pound crossover";
    case "challenge":
      return "30-second challenge";
    default:
      return drill;
  }
}

function optionalMs(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < 0 || value > 30_000) return null;
  return value;
}

/** Reject a round that could not have come from a finished 30-second drill. */
export function parseDribbleSession(input: {
  playerId: number;
  drill: string;
  hits: number;
  averageSplitMs?: number | null;
  fastestSplitMs?: number | null;
  durationMs: number;
}): DribbleSessionInput {
  if (!Number.isInteger(input.playerId) || input.playerId <= 0) {
    throw new Error("Unknown player.");
  }
  if (!isDribbleDrill(input.drill)) throw new Error("Unknown drill.");
  if (!Number.isInteger(input.hits) || input.hits < 0 || input.hits > 400) {
    throw new Error("Hit count looks wrong.");
  }
  if (
    !Number.isInteger(input.durationMs) ||
    input.durationMs < 1_000 ||
    input.durationMs > 120_000
  ) {
    throw new Error("Duration looks wrong.");
  }
  const challenge = input.drill === "challenge";
  return {
    playerId: input.playerId,
    drill: input.drill,
    hits: input.hits,
    averageSplitMs: challenge ? null : optionalMs(input.averageSplitMs ?? null),
    fastestSplitMs: challenge ? null : optionalMs(input.fastestSplitMs ?? null),
    durationMs: input.durationMs,
  };
}

type BestSource = {
  drill: string;
  hits: number;
  fastestSplitMs: number | null;
  createdAt: string;
};

/**
 * Personal bests across saved rounds.
 * Hits: the highest count. Fastest split: the quickest target-to-target time,
 * which may come from a different round than the hit record.
 * Rounds with zero hits do not set a best.
 */
export function bestsFromSessions(rows: BestSource[]): DribbleBest[] {
  const map = new Map<DribbleDrill, DribbleBest>();
  for (const row of rows) {
    if (!isDribbleDrill(row.drill) || row.hits <= 0) continue;
    const current = map.get(row.drill);
    if (!current) {
      map.set(row.drill, {
        drill: row.drill,
        hits: row.hits,
        fastestSplitMs: row.fastestSplitMs,
        at: row.createdAt,
      });
      continue;
    }
    if (row.hits > current.hits) {
      current.hits = row.hits;
      current.at = row.createdAt;
    }
    if (
      row.fastestSplitMs != null &&
      (current.fastestSplitMs == null || row.fastestSplitMs < current.fastestSplitMs)
    ) {
      current.fastestSplitMs = row.fastestSplitMs;
    }
  }
  return DRIBBLE_DRILLS.flatMap((drill) => {
    const best = map.get(drill);
    return best ? [best] : [];
  });
}

export function challengeBest(bests: DribbleBest[]): { score: number; at: string } | null {
  const row = bests.find((best) => best.drill === "challenge");
  if (!row || row.hits <= 0) return null;
  return { score: row.hits, at: row.at };
}

export type StoredDrillBest = { hits: number; bestSplit: number | null; at: string };

export function drillRecordBests(
  bests: DribbleBest[],
): Partial<Record<Exclude<DribbleDrill, "challenge">, StoredDrillBest>> {
  const out: Partial<Record<Exclude<DribbleDrill, "challenge">, StoredDrillBest>> = {};
  for (const best of bests) {
    if (best.drill === "challenge") continue;
    out[best.drill] = {
      hits: best.hits,
      bestSplit: best.fastestSplitMs,
      at: best.at,
    };
  }
  return out;
}
