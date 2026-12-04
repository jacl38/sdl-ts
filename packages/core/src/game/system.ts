import type { World } from "../ecs/world.ts";
import type { FiberScheduler } from "../fibers/scheduler.ts";
import type { Events } from "./events.ts";
import type { Resolved, Resource, Resources } from "./resources.ts";

export type SystemContext = {
  readonly world: World,
  readonly events: Events,
  readonly fibers: FiberScheduler
};

export type System = (context: SystemContext, resources: Resources) => void;

export function system(run: (context: SystemContext) => void): System;
export function system<R extends Record<string, Resource<unknown>>>(
  dependencies: R,
  run: (context: SystemContext, resources: Resolved<R>) => void
): System;
export function system<R extends Record<string, Resource<unknown>>>(
  dependencies: R | ((context: SystemContext) => void),
  run?: (context: SystemContext, resources: Resolved<R>) => void
): System {
  if(typeof dependencies === "function") return dependencies;
  return (context, resources) => run!(context, resources.resolve(dependencies));
}
