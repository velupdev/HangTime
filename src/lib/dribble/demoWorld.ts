import { hsvToRgb, ORANGE_BALL } from "./color.ts";

/** A fake ball the tests and the practice screen both bounce. */
export class DemoWorld {
  readonly width = 640;
  readonly height = 360;
  readonly radius = 36;
  /** High enough that a portrait phone still shows the floor above the buttons. */
  readonly floorY = 210;
  x = 320;
  y = 78;
  vx = 70;
  vy = 0;
  truth = 0;
  private lastMs: number | null = null;
  private sinceBounce = 1;
  private readonly gravity = 4200;
  /** Upward speed after each bounce, so the dribble doesn't die out. */
  private readonly launch = 900;

  reset() {
    this.x = 320;
    this.y = 78;
    this.vx = 70;
    this.vy = 0;
    this.truth = 0;
    this.lastMs = null;
    this.sinceBounce = 1;
  }

  /** Advance using a wall-clock timestamp (the live practice screen). */
  step(nowMs: number) {
    const dt =
      this.lastMs == null ? 1 / 60 : Math.min(0.05, Math.max(0, (nowMs - this.lastMs) / 1000));
    this.lastMs = nowMs;
    this.advance(dt);
  }

  /** Advance by a fixed slice of a second (tests). */
  advance(dt: number) {
    this.vy += this.gravity * dt;
    this.y += this.vy * dt;
    this.x += this.vx * dt;
    this.sinceBounce += dt;

    // Stay near the middle. A portrait screen crops the sides of this wide frame.
    const mid = this.width / 2;
    const span = 24;
    if (this.x < mid - span) {
      this.x = mid - span;
      this.vx = Math.abs(this.vx);
    } else if (this.x > mid + span) {
      this.x = mid + span;
      this.vx = -Math.abs(this.vx);
    }

    const contact = this.floorY - this.radius;
    if (this.y >= contact && this.vy > 0) {
      this.y = contact;
      this.vy = -this.launch;
      // One contact can span two frames. Only the first one is a bounce.
      if (this.sinceBounce > 0.2) {
        this.truth += 1;
        this.sinceBounce = 0;
      }
    }

    if (this.y < this.radius) {
      this.y = this.radius;
      if (this.vy < 0) this.vy = 0;
    }
  }
}

export const COURT_WALL = { r: 36, g: 48, b: 56 };
export const COURT_FLOOR = { r: 18, g: 74, b: 62 };

/** Paint one frame into a pixel buffer. Used by tests and easy to reason about. */
export function paintDemo(
  world: DemoWorld,
  data: Uint8ClampedArray,
  width: number,
  height: number,
  frameIndex = 0,
) {
  const jx = frameIndex % 3 === 0 ? 1.5 : frameIndex % 3 === 1 ? -1.5 : 0;
  const jy = frameIndex % 5 === 0 ? 1.2 : 0;
  const cx = (world.x / world.width) * width + jx;
  const cy = (world.y / world.height) * height + jy;
  const radius = (world.radius / world.height) * height;
  const r2 = radius * radius;
  const floorY = (world.floorY / world.height) * height;
  const ball = hsvToRgb(ORANGE_BALL.h, ORANGE_BALL.s, ORANGE_BALL.v);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      let r = COURT_WALL.r;
      let g = COURT_WALL.g;
      let b = COURT_WALL.b;
      if (y >= floorY) {
        r = COURT_FLOOR.r;
        g = COURT_FLOOR.g;
        b = COURT_FLOOR.b;
      }
      if (dx * dx + dy * dy <= r2) {
        // Thin dark seams, like a real ball, so the tracker has to bridge them.
        const seam = Math.abs(dx) < 0.8 || Math.abs(dy) < 0.8;
        if (seam) {
          r = 22;
          g = 16;
          b = 14;
        } else {
          r = ball.r;
          g = ball.g;
          b = ball.b;
        }
      }
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
  }
}

/** Pretty version of the same pose, drawn on the practice screen. */
export function drawDemoFrame(ctx: CanvasRenderingContext2D, world: DemoWorld) {
  const { width: w, height: h } = world;
  ctx.fillStyle = "#243038";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#14503f";
  ctx.fillRect(0, world.floorY, w, h - world.floorY);
  ctx.strokeStyle = "rgba(255, 246, 234, 0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, world.floorY);
  ctx.lineTo(w, world.floorY);
  ctx.stroke();

  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.beginPath();
  ctx.ellipse(world.x, world.floorY + 10, world.radius * 0.72, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  const gradient = ctx.createRadialGradient(
    world.x - 12,
    world.y - 14,
    4,
    world.x,
    world.y,
    world.radius,
  );
  gradient.addColorStop(0, "#ffb067");
  gradient.addColorStop(0.62, "#ff6a1a");
  gradient.addColorStop(1, "#d24500");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(world.x, world.y, world.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#1a120c";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(world.x, world.y - world.radius + 2);
  ctx.lineTo(world.x, world.y + world.radius - 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(world.x, world.y, world.radius * 0.78, -0.9, 0.9);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(world.x, world.y, world.radius * 0.78, Math.PI - 0.9, Math.PI + 0.9);
  ctx.stroke();
}
