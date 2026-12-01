import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * Just enough of Vitest's `expect` for the ported Dribble Lab tests,
 * so they run under the repo's `node:test` runner.
 */
export function expect(actual: unknown, message?: string) {
  const label = message ?? "";
  return {
    toBe(expected: unknown) {
      assert.equal(actual, expected, label);
    },
    toEqual(expected: unknown) {
      assert.deepEqual(actual, expected, label);
    },
    toBeCloseTo(expected: number, digits = 2) {
      const delta = 10 ** -digits / 2;
      assert.ok(
        typeof actual === "number" && Math.abs(actual - expected) < delta,
        label || `${String(actual)} not close to ${expected}`,
      );
    },
    toBeGreaterThan(n: number) {
      assert.ok(typeof actual === "number" && actual > n, label);
    },
    toBeGreaterThanOrEqual(n: number) {
      assert.ok(typeof actual === "number" && actual >= n, label);
    },
    toBeLessThan(n: number) {
      assert.ok(typeof actual === "number" && actual < n, label);
    },
    toBeLessThanOrEqual(n: number) {
      assert.ok(typeof actual === "number" && actual <= n, label);
    },
    toBeNull() {
      assert.equal(actual, null, label);
    },
    toBeTruthy() {
      assert.ok(actual, label);
    },
    not: {
      toBeNull() {
        assert.notEqual(actual, null, label);
      },
    },
  };
}

export { describe, it };
