import { World } from "../ecs/world.ts";
import { FiberScheduler } from "../fibers/scheduler.ts";
import { Platform } from "../platform/platform.ts";
import { Events } from "./events.ts";
import { Resources } from "./resources.ts";
import type { Resource } from "./resources.ts";
import type { System, SystemContext } from "./system.ts";
import { GameClock, Time } from "./time.ts";

export type GamePlugin = { install(game: Game): void };
type Phase = "fixedUpdate" | "afterFixedUpdate" | "render";
type Lifecycle = "configured" | "starting" | "running" | "stopped";
type Start = (world: World, resources: Resources) => void;
type Stop = (resources: Resources) => void;
type Connect = (platform: Platform) => (() => void) | void;

export function createGame(options?: { fixedHz?: number, maxTicksPerFrame?: number }) {
  return new Game(options?.fixedHz ?? 60, options?.maxTicksPerFrame ?? 8);
}

export class Game {
  readonly world = new World();
  private readonly resources = new Resources();
  private readonly clock = new GameClock();
  private readonly systems: Record<Phase, System[]> = { fixedUpdate: [], afterFixedUpdate: [], render: [] };
  private readonly connections: Connect[] = [];
  private readonly disconnectors: Array<() => void> = [];
  private readonly starters: Start[] = [];
  private readonly stoppers: Stop[] = [];
  private readonly context: SystemContext;
  private readonly step: number;
  private readonly maxTicksPerFrame: number;
  private state: Lifecycle = "configured";
  private accumulated = 0;

  constructor(fixedHz: number, maxTicksPerFrame: number) {
    this.maxTicksPerFrame = maxTicksPerFrame;
    this.step = 1 / fixedHz;
    if(!Number.isFinite(fixedHz) || fixedHz <= 0 || !Number.isFinite(this.step)) {
      throw new RangeError("fixedHz must have a positive, finite duration");
    }
    if(!Number.isSafeInteger(maxTicksPerFrame) || maxTicksPerFrame < 1) {
      throw new RangeError("maxTicksPerFrame must be a positive integer");
    }
    const events = new Events();
    const fibers = new FiberScheduler(this.world, this.resources, events, this.clock);
    this.context = { world: this.world, events, fibers };
    this.resources.set(Time, this.clock);
  }

  use(plugin: GamePlugin) {
    this.assertConfigurable();
    plugin.install(this);
    return this;
  }

  withResource<T>(type: Resource<T>, value: NoInfer<T>) {
    this.assertConfigurable();
    this.resources.set(type, value);
    return this;
  }

  withPlatformResource<T>(type: Resource<T>, create: (platform: Platform) => NoInfer<T>) {
    return this.connectPlatform(platform => { this.resources.set(type, create(platform)); });
  }

  connectPlatform(connect: Connect) {
    this.assertConfigurable();
    this.connections.push(connect);
    return this;
  }

  onStart(start: Start) {
    this.assertConfigurable();
    this.starters.push(start);
    return this;
  }

  onStop(stop: Stop) {
    this.assertConfigurable();
    this.stoppers.push(stop);
    return this;
  }

  addSystem(phase: Phase, ...systems: System[]) {
    this.assertConfigurable();
    this.systems[phase].push(...systems);
    return this;
  }

  start(platform = new Platform()) {
    this.assertConfigurable();
    this.state = "starting";
    try {
      for(const connect of this.connections) {
        const disconnect = connect(platform);
        if(disconnect) this.disconnectors.push(disconnect);
      }
      for(const start of this.starters) {
        start(this.world, this.resources);
        this.world.flush();
      }
      this.state = "running";
    } catch (error) {
      try { this.stop(); } catch (cleanup) {
        throw new AggregateError([error, cleanup], "Game start and cleanup failed");
      }
      throw error;
    }
  }

  stop() {
    if(this.state === "configured" || this.state === "stopped") return;
    this.state = "stopped";
    const errors: unknown[] = [];
    try { this.context.fibers.dispose(); } catch (error) { errors.push(error); }
    for(const stop of [...this.stoppers].reverse()) {
      try { stop(this.resources); } catch (error) { errors.push(error); }
    }
    for(const disconnect of this.disconnectors.reverse()) {
      try { disconnect(); } catch (error) { errors.push(error); }
    }
    this.disconnectors.length = 0;
    if(errors.length) throw new AggregateError(errors, "Game shutdown failed");
  }

  frame(elapsed: number) {
    if(this.state !== "running") throw new Error("Game must be running to process a frame");
    if(!Number.isFinite(elapsed) || elapsed < 0) throw new RangeError("Invalid frame duration");
    this.accumulated = Math.min(this.accumulated + elapsed, this.step * this.maxTicksPerFrame);
    for(let tick = 0; tick < this.maxTicksPerFrame && this.accumulated + this.step * 1e-9 >= this.step; tick++) {
      this.accumulated = Math.max(0, this.accumulated - this.step);
      this.clock.advance(this.step);
      this.world.beginTick();
      this.context.events.clear();
      this.run("fixedUpdate");
      this.context.fibers.step();
      this.world.flush();
      this.run("afterFixedUpdate");
    }
    this.clock.interpolate(this.accumulated / this.step);
    this.run("render");
  }

  private run(phase: Phase) {
    for(const system of this.systems[phase]) {
      system(this.context, this.resources);
      this.world.flush();
    }
  }

  private assertConfigurable() {
    if(this.state !== "configured") throw new Error("Game is already configured and cannot be restarted");
  }
}
