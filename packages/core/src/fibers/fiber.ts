import type { ComponentType, Entity, Tag } from "../ecs/component.ts";
import type { GameEvent } from "../game/events.ts";
import type { Resource, Resources } from "../game/resources.ts";
import type { GameClock } from "../game/time.ts";
import type { World } from "../ecs/world.ts";
import { Scope } from "./scope.ts";
import { duration, nextFrame, perform, race, ready, until } from "./wait.ts";
import type { FiberSequence, Wait } from "./wait.ts";

export type Fiber = {
  readonly run: (context: FiberContext) => FiberSequence
};

export type SlotPolicy = "ignore" | "replace";
export type FiberSlot = { readonly key: symbol, readonly onConflict: SlotPolicy };

function defineFiber(run: Fiber["run"]): Fiber {
  return { run };
}

export function fiberSlot(options?: { onConflict?: SlotPolicy }): FiberSlot {
  return { key: Symbol("fiber slot"), onConflict: options?.onConflict ?? "ignore" };
}

export const fiber = Object.assign(defineFiber, { slot: fiberSlot });

type FiberServices = {
  readonly world: World,
  readonly resources: Resources,
  readonly clock: GameClock,
  readonly acquireTag: (tag: Tag) => () => void,
  readonly startChild: (child: Fiber) => () => void
};

export class FiberContext {
  readonly entity: Entity;
  private readonly scope: Scope;
  private readonly services: FiberServices;

  constructor(entity: Entity, scope: Scope, services: FiberServices) {
    this.entity = entity;
    this.scope = scope;
    this.services = services;
  }

  get alive() {
    return this.services.world.alive(this.entity);
  }

  component<C extends ComponentType>(type: C) {
    const value = this.services.world.get(this.entity, type);
    if(value === undefined) throw new Error(`Fiber entity ${this.entity} lacks ${type.name}`);
    return perform({ poll: () => ready(value) });
  }

  resource<T extends Array<Resource<unknown>>>(...types: T) {
    type Value<R> = R extends Resource<infer U> ? U : never;
    type Values = { [K in keyof T]: Value<T[K]> };
    type Result = T extends [infer Only] ? Value<Only> : Values;
    const values = types.map(type => this.services.resources.get(type));
    return perform({ poll: () => ready((types.length === 1 ? values[0] : values) as Result) });
  }

  wait(seconds: number) {
    return perform(duration(this.services.clock, seconds, false));
  }

  waitRealtime(seconds: number) {
    return perform(duration(this.services.clock, seconds, true));
  }

  nextFrame() {
    return perform(nextFrame(this.services.clock));
  }

  until<T>(event: GameEvent<T>, filter: (event: T) => boolean = () => true) {
    return perform(until(event, filter));
  }

  race<W extends Record<string, Wait<unknown>>>(waits: (wait: RaceWaits) => W) {
    return perform(race(waits({
      wait: seconds => duration(this.services.clock, seconds, false),
      waitRealtime: seconds => duration(this.services.clock, seconds, true),
      until
    })));
  }

  hold(tag: Tag) {
    this.scope.register(this.services.acquireTag(tag));
  }

  acquireRelease<T>(acquire: () => T, release: (value: T) => void) {
    const value = acquire();
    this.scope.register(() => release(value));
    return value;
  }

  onExit(cleanup: () => void) {
    this.scope.register(cleanup);
  }

  fork(child: Fiber) {
    this.scope.register(this.services.startChild(child));
  }

  * scoped<T>(run: (context: FiberContext) => FiberSequence<T>): FiberSequence<T> {
    const scope = new Scope();
    const unregister = this.scope.register(() => scope.close());
    const context = new FiberContext(this.entity, scope, this.services);
    try {
      return yield* run(context);
    } finally {
      unregister();
      scope.close();
    }
  }
}

type RaceWaits = {
  readonly wait: (seconds: number) => Wait<void>,
  readonly waitRealtime: (seconds: number) => Wait<void>,
  readonly until: <T>(event: GameEvent<T>, filter: (event: T) => boolean) => Wait<T>
};
