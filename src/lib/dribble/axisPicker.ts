/**
 * A dribble is vertical in the room. On a phone lying on its side, that
 * motion is horizontal on the screen. We follow whichever axis is actually
 * oscillating and ignore slow walking.
 */

export type MotionAxis = "x" | "y";

export class AxisPicker {
  axis: MotionAxis = "y";
  private slowX = 0;
  private slowY = 0;
  private varX = 0;
  private varY = 0;
  private ready = false;

  reset() {
    this.axis = "y";
    this.slowX = 0;
    this.slowY = 0;
    this.varX = 0;
    this.varY = 0;
    this.ready = false;
  }

  push(x: number, y: number, scale = 1): MotionAxis {
    if (!this.ready) {
      this.slowX = x;
      this.slowY = y;
      this.ready = true;
      return this.axis;
    }
    const baseline = scale === 1 ? 0.08 : 1 - Math.pow(1 - 0.08, scale);
    this.slowX += baseline * (x - this.slowX);
    this.slowY += baseline * (y - this.slowY);
    const fx = x - this.slowX;
    const fy = y - this.slowY;
    const blend = scale === 1 ? 0.06 : 1 - Math.pow(1 - 0.06, scale);
    this.varX = (1 - blend) * this.varX + blend * fx * fx;
    this.varY = (1 - blend) * this.varY + blend * fy * fy;
    // Don't flip because of a tiny shiver. 1.6× keeps the choice steady.
    if (this.axis === "y" && this.varX > this.varY * 1.6 && this.varX > 36) {
      this.axis = "x";
    } else if (this.axis === "x" && this.varY > this.varX * 1.6 && this.varY > 36) {
      this.axis = "y";
    }
    return this.axis;
  }
}
