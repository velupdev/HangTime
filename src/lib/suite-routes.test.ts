import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dribbleAccess } from "./dribble/history-model.ts";

describe("HangTime Plus doors", () => {
  it("keeps the home hub off the jump recorder and the dribble tracker", () => {
    const hub = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
    assert.match(hub, /SuiteHub/);
    assert.doesNotMatch(hub, /jumptime-app|dribble-lab|visionSession|ffmpeg/);
    const jumpEntry = readFileSync(new URL("../routes/jump.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(jumpEntry, /jumptime-app/);
    const jumpLazy = readFileSync(new URL("../routes/jump.lazy.tsx", import.meta.url), "utf8");
    assert.match(jumpLazy, /jumptime-app/);
  });

  it("leaves the bounce counter free and gates target drills plus roster saves", () => {
    assert.deepEqual(dribbleAccess(false), {
      counter: true,
      challenge: true,
      drills: false,
      rosterSave: false,
    });
    assert.deepEqual(dribbleAccess(true), {
      counter: true,
      challenge: true,
      drills: true,
      rosterSave: true,
    });
  });
});
