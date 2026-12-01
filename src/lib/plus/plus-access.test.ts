import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dribbleAccess, rowGrantsPlus } from "./plus-access.ts";

describe("Plus entitlement", () => {
  it("treats paid and comp memberships as Plus", () => {
    assert.equal(rowGrantsPlus("paid", true), true);
    assert.equal(rowGrantsPlus("comp", true), true);
    assert.equal(rowGrantsPlus(null, true), true);
    assert.equal(rowGrantsPlus("paid", false), false);
    assert.equal(rowGrantsPlus("comp", false), false);
  });

  it("does not lock drills while a signed-in Plus check is still running", () => {
    assert.equal(
      dribbleAccess({
        authReady: false,
        userId: null,
        checkReady: false,
        isPlus: false,
        checkFailed: false,
      }),
      "loading",
    );
    assert.equal(
      dribbleAccess({
        authReady: true,
        userId: "user-1",
        checkReady: false,
        isPlus: false,
        checkFailed: false,
      }),
      "loading",
    );
  });

  it("unlocks drills for a confirmed paid or comp member", () => {
    for (const source of ["paid", "comp"] as const) {
      assert.equal(rowGrantsPlus(source, true), true);
      assert.equal(
        dribbleAccess({
          authReady: true,
          userId: "user-1",
          checkReady: true,
          isPlus: rowGrantsPlus(source, true),
          checkFailed: false,
        }),
        "member",
      );
    }
  });

  it("keeps drills free for a signed-out visitor and a confirmed non-member", () => {
    assert.equal(
      dribbleAccess({
        authReady: true,
        userId: null,
        checkReady: true,
        isPlus: false,
        checkFailed: false,
      }),
      "free",
    );
    assert.equal(
      dribbleAccess({
        authReady: true,
        userId: "user-1",
        checkReady: true,
        isPlus: false,
        checkFailed: false,
      }),
      "free",
    );
  });

  it("does not turn a failed Plus check into an upgrade wall", () => {
    assert.equal(
      dribbleAccess({
        authReady: true,
        userId: "user-1",
        checkReady: true,
        isPlus: false,
        checkFailed: true,
      }),
      "error",
    );
  });
});
