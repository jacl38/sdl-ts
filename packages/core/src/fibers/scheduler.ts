import type { Entity, Tag } from "../ecs/component.ts";
import type { World } from "../ecs/world.ts";
import type { Events } from "../game/events.ts";
import type { Resources } from "../game/resources.ts";
import type { GameClock } from "../game/time.ts";
import { FiberContext } from "./fiber.ts";
import type { Fiber, FiberSlot, SlotPolicy } from "./fiber.ts";
import { Scope } from "./scope.ts";
import type { FiberSequence, Wait } from "./wait.ts";

type Task = {
  readonly entity: Entity,
  readonly slot?: FiberSlot,
  readonly scope: Scope,
  readonly iterator: FiberSequence,
  waiting?: Wait<unknown>,
  running: boolean,
  cancelled: boolean
};

type HeldTag = { count: number, readonly owned: boolean };

export class FiberScheduler {
  private readonly tasks = new Set<Task>();
  private readonly byEntity = new Map<Entity, Set<Task>>();
  private readonly tags = new Map<Entity, Map<Tag, HeldTag>>();
  private readonly unsubscribe: () => void;
  private disposed = false;

  private readonly world: World;
  private readonly resources: Resources;
  private readonly events: Events;
  private readonly clock: GameClock;

  constructor(world: World, resources: Resources, events: Events, clock: GameClock) {
    this.world = world;
    this.resources = resources;
    this.events = events;
    this.clock = clock;
    this.unsubscribe = world.onDespawn(entity => this.cancel(entity));
  }

  spawn(entity: Entity, fiber: Fiber, options?: { slot?: FiberSlot, onConflict?: SlotPolicy }) {
    if(this.disposed) throw new Error("Fiber scheduler is closed");
    if(!this.world.alive(entity)) throw new Error(`Unknown fiber entity ${entity}`);
    const slot = options?.slot;
    if(slot) {
      const previous = this.find(entity, slot);
      if(previous) {
        if((options?.onConflict ?? slot.onConflict) === "ignore") return false;
        this.finish(previous, true);
        if(this.find(entity, slot) || !this.world.alive(entity)) return false;
      }
    }
    this.create(entity, fiber, slot);
    return true;
  }

  cancel(entity: Entity, slot?: FiberSlot) {
    const tasks = this.byEntity.get(entity);
    if(!tasks) return;
    this.cancelTasks([...tasks].filter(task => !slot || task.slot?.key === slot.key));
  }

  isActive(entity: Entity, slot?: FiberSlot) {
    return slot ? this.find(entity, slot) !== undefined : this.byEntity.has(entity);
  }

  step() {
    const scheduled = Array.from(this.tasks);
    for(const task of scheduled) {
      if(this.tasks.has(task)) this.advance(task);
    }
  }

  dispose() {
    if(this.disposed) return;
    this.disposed = true;
    this.unsubscribe();
    this.cancelTasks([...this.tasks]);
  }

  private find(entity: Entity, slot: FiberSlot) {
    for(const task of this.byEntity.get(entity) ?? []) {
      if(task.slot?.key === slot.key) return task;
    }
    return undefined;
  }

  private create(entity: Entity, fiber: Fiber, slot?: FiberSlot) {
    const scope = new Scope();
    const context = new FiberContext(entity, scope, {
      world: this.world,
      resources: this.resources,
      clock: this.clock,
      acquireTag: tag => this.hold(entity, tag),
      startChild: child => {
        const task = this.create(entity, child);
        return () => this.finish(task, true);
      }
    });
    const task: Task = { entity, scope, slot, iterator: fiber.run(context), running: false, cancelled: false };
    let group = this.byEntity.get(entity);
    if(!group) {
      group = new Set();
      this.byEntity.set(entity, group);
    }
    group.add(task);
    this.tasks.add(task);
    return task;
  }

  private advance(task: Task) {
    let done = false;
    task.running = true;
    try {
      for(let operations = 0; operations < 1024 && !task.cancelled; operations++) {
        const resumed = task.waiting?.poll(this.clock, this.events);
        if(resumed && !resumed.ready) return;
        const result = task.iterator.next(resumed?.value);
        if(result.done) {
          done = true;
          return;
        }
        task.waiting = result.value;
      }
      if(!task.cancelled) throw new Error("Fiber exceeded 1024 operations in one tick");
    } catch (error) {
      task.cancelled = true;
      throw error;
    } finally {
      task.running = false;
      if(done || task.cancelled) this.finish(task, !done);
    }
  }

  private finish(task: Task, interrupt: boolean) {
    if(!this.tasks.has(task)) return;
    if(task.running) {
      task.cancelled = true;
      return;
    }
    this.tasks.delete(task);
    const group = this.byEntity.get(task.entity)!;
    group.delete(task);
    if(group.size === 0) this.byEntity.delete(task.entity);
    try {
      if(interrupt && !task.iterator.return().done) throw new Error("Fiber cleanup must complete synchronously");
    } finally {
      task.scope.close();
    }
  }

  private cancelTasks(tasks: Task[]) {
    const errors: unknown[] = [];
    for(const task of tasks) {
      try { this.finish(task, true); } catch (error) { errors.push(error); }
    }
    if(errors.length) throw new AggregateError(errors, "Fiber interruption failed");
  }

  private hold(entity: Entity, tag: Tag) {
    let tags = this.tags.get(entity);
    if(!tags) {
      tags = new Map();
      this.tags.set(entity, tags);
    }
    let held = tags.get(tag);
    if(!held) {
      const owned = !this.world.has(entity, tag);
      if(owned) this.world.add(entity, tag);
      held = { count: 0, owned };
      tags.set(tag, held);
    }
    held.count++;
    return () => {
      if(--held.count !== 0) return;
      this.world.mutateWhenSafe(world => {
        if(held.count !== 0 || tags.get(tag) !== held) return;
        tags.delete(tag);
        if(tags.size === 0) this.tags.delete(entity);
        if(held.owned && world.has(entity, tag)) world.remove(entity, tag);
      });
    };
  }
}
