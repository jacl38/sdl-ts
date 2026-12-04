import { resource } from "./resources.ts";

export class GameClock {
  private readonly scales = new Map<symbol, number>();
  private factor = 1;
  private step = 0;
  private ticks = 0;
  private blend = 0;

  get dt() { return this.step * this.factor; }
  get realtimeDt() { return this.step; }
  get tick() { return this.ticks; }
  get alpha() { return this.blend; }

  addScale(factor: number) {
    if(!Number.isFinite(factor) || factor < 0 || factor > 1) {
      throw new RangeError("Time scale must be between 0 and 1");
    }
    const token = Symbol("time scale");
    this.scales.set(token, factor);
    this.factor *= factor;
    return token;
  }

  removeScale(token: symbol) {
    if(!this.scales.delete(token)) return;
    this.factor = 1;
    for(const factor of this.scales.values()) this.factor *= factor;
  }

  advance(dt: number) {
    this.ticks++;
    this.step = dt;
  }

  interpolate(alpha: number) {
    this.blend = alpha;
  }
}

export const Time = resource<GameClock>("Time");
