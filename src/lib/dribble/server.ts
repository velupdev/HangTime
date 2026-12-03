import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { parseDribbleSession, type DribbleHistory } from "@/lib/dribble/history-model";
import {
  deleteDribbleSession as removeDribbleSession,
  readDribbleHistory,
  writeDribbleSession,
} from "@/lib/dribble/history";

export type { DribbleBest, DribbleHistory, DribbleSessionRow } from "@/lib/dribble/history-model";

export const listDribbleHistory = createServerFn({ method: "POST" })
  .validator((playerId: number) => {
    if (!Number.isInteger(playerId) || playerId <= 0) throw new Error("Unknown player.");
    return playerId;
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data: playerId }): Promise<DribbleHistory> => {
    const sql = await getSql();
    return readDribbleHistory(sql, context.userId, playerId);
  });

export const saveDribbleSession = createServerFn({ method: "POST" })
  .validator(
    (input: {
      playerId: number;
      drill: string;
      hits: number;
      averageSplitMs?: number | null;
      fastestSplitMs?: number | null;
      durationMs: number;
      heightTier?: string | null;
      poundCount?: number | null;
      holdMs?: number | null;
    }) => parseDribbleSession(input),
  )
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    return writeDribbleSession(sql, context.userId, data);
  });

export const deleteDribbleSession = createServerFn({ method: "POST" })
  .validator((id: number) => {
    if (!Number.isInteger(id) || id <= 0) throw new Error("Unknown round.");
    return id;
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data: id }) => {
    const sql = await getSql();
    const removed = await removeDribbleSession(sql, context.userId, id);
    if (!removed) throw new Error("That round is not on your roster.");
    return { ok: true as const };
  });
