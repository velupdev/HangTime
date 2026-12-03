import type { Sql } from "../db.ts";
import {
  bestsFromSessions,
  isDribbleDrill,
  type DribbleHistory,
  type DribbleSessionInput,
  type DribbleSessionRow,
  type HeightTier,
  type PoundCount,
} from "./history-model.ts";

export type { DribbleHistory };

type SessionSqlRow = {
  id: number;
  player_id: number;
  drill: string;
  hits: number;
  average_split_ms: number | null;
  fastest_split_ms: number | null;
  duration_ms: number;
  height_tier: string | null;
  pound_count: number | null;
  hold_ms: number | null;
  created_at: unknown;
};

function asIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number" && Number.isFinite(value)) return new Date(value).toISOString();
  if (typeof value === "string" && value.length > 0) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
  }
  return new Date().toISOString();
}

function mapRow(row: SessionSqlRow): DribbleSessionRow | null {
  if (!isDribbleDrill(row.drill)) return null;
  return {
    id: Number(row.id),
    playerId: Number(row.player_id),
    drill: row.drill,
    hits: Number(row.hits),
    averageSplitMs: row.average_split_ms == null ? null : Number(row.average_split_ms),
    fastestSplitMs: row.fastest_split_ms == null ? null : Number(row.fastest_split_ms),
    durationMs: Number(row.duration_ms),
    heightTier: tierOf(row.height_tier),
    poundCount: poundsOf(row.pound_count),
    holdMs: row.hold_ms == null ? null : Number(row.hold_ms),
    createdAt: asIso(row.created_at),
  };
}

function tierOf(value: string | null): HeightTier | null {
  if (value === "low" || value === "mid" || value === "high") return value;
  return null;
}

function poundsOf(value: number | null): PoundCount | null {
  if (value === 1 || value === 2 || value === 3) return value;
  return null;
}

export async function hasPlus(sql: Sql, userId: string): Promise<boolean> {
  const rows = await sql<{ user_id: string }>`
    select user_id from plus_members where user_id = ${userId} limit 1
  `;
  return rows.length > 0;
}

async function playerVisible(sql: Sql, userId: string, playerId: number): Promise<boolean> {
  const rows = await sql<{ id: number }>`
    select p.id from players p
    where p.id = ${playerId}
      and (
        exists (
          select 1 from team_members m
          where m.team_id = p.team_id and m.user_id = ${userId}
        )
        or p.user_id = ${userId}
      )
    limit 1
  `;
  return rows.length > 0;
}

async function loadRows(sql: Sql, playerId: number): Promise<DribbleSessionRow[]> {
  const rows = await sql<SessionSqlRow>`
    select id, player_id, drill, hits, average_split_ms, fastest_split_ms, duration_ms,
      height_tier, pound_count, hold_ms, created_at
    from dribble_sessions
    where player_id = ${playerId}
    order by created_at desc
    limit 200
  `;
  return rows.flatMap((row) => {
    const mapped = mapRow(row);
    return mapped ? [mapped] : [];
  });
}

export async function readDribbleHistory(
  sql: Sql,
  userId: string,
  playerId: number,
): Promise<DribbleHistory> {
  if (!(await hasPlus(sql, userId))) return { sessions: [], bests: [] };
  if (!(await playerVisible(sql, userId, playerId))) return { sessions: [], bests: [] };
  const sessions = await loadRows(sql, playerId);
  return {
    sessions: sessions.slice(0, 20),
    bests: bestsFromSessions(sessions),
  };
}

export async function writeDribbleSession(
  sql: Sql,
  userId: string,
  input: DribbleSessionInput,
): Promise<DribbleHistory> {
  if (!(await hasPlus(sql, userId))) throw new Error("HangTime Plus only.");
  if (!(await playerVisible(sql, userId, input.playerId))) {
    throw new Error("That player is not on your roster.");
  }
  await sql`
    insert into dribble_sessions (
      user_id, player_id, drill, hits, average_split_ms, fastest_split_ms, duration_ms,
      height_tier, pound_count, hold_ms
    )
    values (
      ${userId},
      ${input.playerId},
      ${input.drill},
      ${input.hits},
      ${input.averageSplitMs},
      ${input.fastestSplitMs},
      ${input.durationMs},
      ${input.heightTier ?? null},
      ${input.poundCount ?? null},
      ${input.holdMs ?? null}
    )
  `;
  const sessions = await loadRows(sql, input.playerId);
  return {
    sessions: sessions.slice(0, 20),
    bests: bestsFromSessions(sessions),
  };
}

/** Deletes one round when this Plus member can see that player. Returns false if the row is not theirs. */
export async function deleteDribbleSession(
  sql: Sql,
  userId: string,
  sessionId: number,
): Promise<boolean> {
  if (!(await hasPlus(sql, userId))) throw new Error("HangTime Plus only.");
  const rows = await sql<{ id: number }>`
    delete from dribble_sessions s
    using players p
    where s.id = ${sessionId}
      and s.player_id = p.id
      and (
        exists (
          select 1 from team_members m
          where m.team_id = p.team_id and m.user_id = ${userId}
        )
        or p.user_id = ${userId}
      )
    returning s.id
  `;
  return rows.length > 0;
}
