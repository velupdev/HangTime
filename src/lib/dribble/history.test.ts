import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { before, describe, it } from "node:test";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "../db.ts";
import {
  deleteDribbleSession,
  hasPlus,
  readDribbleHistory,
  writeDribbleSession,
} from "./history.ts";
import { bestsFromSessions, parseDribbleSession, shouldStoreRound } from "./history-model.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));

describe("dribble history", () => {
  it("keeps the highest hit count and the fastest split, and ignores a zero", () => {
    const bests = bestsFromSessions([
      {
        drill: "right-pound",
        hits: 12,
        fastestSplitMs: 480,
        createdAt: "2026-03-01T00:00:00.000Z",
      },
      {
        drill: "right-pound",
        hits: 20,
        fastestSplitMs: 510,
        createdAt: "2026-04-01T00:00:00.000Z",
      },
      { drill: "right-pound", hits: 0, fastestSplitMs: 100, createdAt: "2026-05-01T00:00:00.000Z" },
      { drill: "challenge", hits: 40, fastestSplitMs: null, createdAt: "2026-04-02T00:00:00.000Z" },
    ]);
    const pound = bests.find((best) => best.drill === "right-pound");
    assert.equal(pound?.hits, 20);
    assert.equal(pound?.fastestSplitMs, 480);
    assert.equal(pound?.at, "2026-04-01T00:00:00.000Z");
    assert.equal(bests.find((best) => best.drill === "challenge")?.hits, 40);
  });

  it("stores a finished round only, and drops one that was stopped early", () => {
    assert.equal(shouldStoreRound("completed"), true);
    assert.equal(shouldStoreRound("cancelled"), false);
  });

  it("drops split times on the free challenge and rejects an unknown drill", () => {
    const parsed = parseDribbleSession({
      playerId: 1,
      drill: "challenge",
      hits: 15,
      averageSplitMs: 400,
      fastestSplitMs: 300,
      durationMs: 30_000,
    });
    assert.equal(parsed.averageSplitMs, null);
    assert.equal(parsed.fastestSplitMs, null);
    assert.throws(
      () =>
        parseDribbleSession({
          playerId: 1,
          drill: "behind-the-back",
          hits: 4,
          durationMs: 30_000,
        }),
      /Unknown drill/,
    );
  });
});

describe("dribble history in postgres", { timeout: 60_000 }, () => {
  let sql: Sql;
  let alex = 0;
  let secret = 0;

  before(async () => {
    const pg = new PGlite();
    await pg.waitReady;
    const files = readdirSync(join(root, "migrations"))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    for (const name of files) {
      await pg.exec(readFileSync(join(root, "migrations", name), "utf8"));
    }
    sql = asSql(pg);

    await sql.query(`insert into plus_members (user_id, source) values ($1, 'paid')`, ["coach-a"]);
    await sql.query(`insert into plus_members (user_id, source) values ($1, 'paid')`, ["coach-b"]);
    await sql.query(`insert into plus_members (user_id, source) values ($1, 'comp')`, ["coach-c"]);
    const varsity = await team(sql, "coach-a");
    const hoops = await team(sql, "coach-b");
    await member(sql, varsity, "coach-a", "owner");
    await member(sql, hoops, "coach-b", "owner");
    await member(sql, varsity, "coach-c", "coach");
    alex = await player(sql, "coach-a", varsity, "Alex");
    secret = await player(sql, "coach-b", hoops, "Secret");
  });

  it("lets a paid member and a comp coach save, and keeps a non-member out", async () => {
    assert.equal(await hasPlus(sql, "coach-a"), true);
    assert.equal(await hasPlus(sql, "coach-c"), true);
    assert.equal(await hasPlus(sql, "stranger"), false);

    await assert.rejects(
      () =>
        writeDribbleSession(sql, "stranger", {
          playerId: alex,
          drill: "crossover",
          hits: 8,
          averageSplitMs: 500,
          fastestSplitMs: 420,
          durationMs: 30_000,
        }),
      /HangTime Plus only/,
    );

    const saved = await writeDribbleSession(sql, "coach-a", {
      playerId: alex,
      drill: "crossover",
      hits: 18,
      averageSplitMs: 450,
      fastestSplitMs: 390,
      durationMs: 30_000,
    });
    assert.equal(saved.sessions.length, 1);
    assert.equal(saved.sessions[0]?.hits, 18);
    assert.equal(saved.bests[0]?.drill, "crossover");

    const again = await writeDribbleSession(sql, "coach-c", {
      playerId: alex,
      drill: "crossover",
      hits: 22,
      averageSplitMs: 410,
      fastestSplitMs: 360,
      durationMs: 30_000,
    });
    assert.equal(again.bests.find((best) => best.drill === "crossover")?.hits, 22);
    assert.equal(again.bests.find((best) => best.drill === "crossover")?.fastestSplitMs, 360);

    const hidden = await readDribbleHistory(sql, "coach-b", alex);
    assert.deepEqual(hidden, { sessions: [], bests: [] });
    await assert.rejects(
      () =>
        writeDribbleSession(sql, "coach-a", {
          playerId: secret,
          drill: "left-pound",
          hits: 4,
          averageSplitMs: null,
          fastestSplitMs: null,
          durationMs: 30_000,
        }),
      /not on your roster/,
    );

    const jumps = await sql.query<{ n: number }>(`select count(*) as n from jumps`);
    assert.equal(Number(jumps[0]?.n), 0);
  });

  it("lets an owner delete one round and leaves another coach's roster alone", async () => {
    const saved = await writeDribbleSession(sql, "coach-a", {
      playerId: alex,
      drill: "right-pound",
      hits: 14,
      averageSplitMs: 500,
      fastestSplitMs: 400,
      durationMs: 30_000,
    });
    const keep = await writeDribbleSession(sql, "coach-a", {
      playerId: alex,
      drill: "right-pound",
      hits: 9,
      averageSplitMs: 600,
      fastestSplitMs: 450,
      durationMs: 30_000,
    });
    const dropId = saved.sessions.find((row) => row.hits === 14)?.id;
    const keepId = keep.sessions.find((row) => row.hits === 9)?.id;
    assert.ok(dropId);
    assert.ok(keepId);

    await assert.rejects(() => deleteDribbleSession(sql, "stranger", dropId), /HangTime Plus only/);
    assert.equal(await deleteDribbleSession(sql, "coach-b", dropId), false);

    assert.equal(await deleteDribbleSession(sql, "coach-c", dropId), true);
    const after = await readDribbleHistory(sql, "coach-a", alex);
    assert.equal(
      after.sessions.some((row) => row.id === dropId),
      false,
    );
    assert.equal(
      after.sessions.some((row) => row.id === keepId),
      true,
    );
    assert.equal(after.bests.find((best) => best.drill === "right-pound")?.hits, 9);
    assert.equal(after.bests.find((best) => best.drill === "crossover")?.hits, 22);

    const combo = await writeDribbleSession(sql, "coach-a", {
      playerId: alex,
      drill: "pound-crossover",
      hits: 11,
      averageSplitMs: 480,
      fastestSplitMs: 360,
      durationMs: 30_000,
    });
    assert.equal(combo.sessions.some((row) => row.drill === "pound-crossover" && row.hits === 11), true);
    assert.equal(combo.bests.find((best) => best.drill === "pound-crossover")?.hits, 11);
  });
});

function asSql(pg: PGlite): Sql {
  const query = async <T>(text: string, params: unknown[] = []): Promise<T[]> => {
    const result = await pg.query<T>(text, params);
    return result.rows;
  };
  const sql = (async <T>(strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0] ?? "";
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1] ?? ""}`;
    return query<T>(text, values);
  }) as Sql;
  sql.query = query;
  return sql;
}

async function team(sql: Sql, owner: string): Promise<number> {
  const rows = await sql.query<{ id: number }>(
    `insert into teams (owner_user_id, name) values ($1, 'Roster') returning id`,
    [owner],
  );
  return Number(rows[0]?.id);
}

async function member(sql: Sql, teamId: number, userId: string, role: string) {
  await sql.query(`insert into team_members (team_id, user_id, role) values ($1, $2, $3)`, [
    teamId,
    userId,
    role,
  ]);
}

async function player(sql: Sql, userId: string, teamId: number, name: string): Promise<number> {
  const rows = await sql.query<{ id: number }>(
    `insert into players (user_id, team_id, name) values ($1, $2, $3) returning id`,
    [userId, teamId, name],
  );
  return Number(rows[0]?.id);
}
