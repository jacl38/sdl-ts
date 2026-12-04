import type { Events, GameEvent } from "../game/events.ts";
import type { GameClock } from "../game/time.ts";

type Pending = { readonly ready: false };
type Ready<T> = { readonly ready: true, readonly value: T };
const pending: Pending = { ready: false };

export type Wait<T> = {
  readonly poll: (clock: GameClock, events: Events) => Pending | Ready<T>
};

export type FiberSequence<T = void> = Generator<Wait<unknown>, T, unknown>;

export function* perform<T>(wait: Wait<T>): FiberSequence<T> {
  return (yield wait) as T;
}

export function ready<T>(value: T): Ready<T> {
  return { ready: true, value };
}

export function duration(clock: GameClock, seconds: number, realtime: boolean): Wait<void> {
  if(!Number.isFinite(seconds) || seconds < 0) throw new RangeError("Wait duration must be finite and nonnegative");
  let previous = clock.tick;
  let remaining = seconds;
  return {
    poll(clock) {
      if(previous !== clock.tick) {
        remaining -= realtime ? clock.realtimeDt : clock.dt;
        previous = clock.tick;
      }
      return remaining <= 1e-12 ? ready(undefined) : pending;
    }
  };
}

export function nextFrame(clock: GameClock): Wait<number> {
  const started = clock.tick;
  return { poll: clock => clock.tick > started ? ready(clock.dt) : pending };
}

export function until<T>(event: GameEvent<T>, filter: (event: T) => boolean): Wait<T> {
  return {
    poll(_clock, events) {
      for(const value of events.read(event)) {
        if(filter(value)) return ready(value);
      }
      return pending;
    }
  };
}

type WaitResult<W> = W extends Wait<infer T> ? T : never;

type RaceResult<W extends Record<string, Wait<unknown>>> = {
  [K in keyof W]: { tag: K, value: WaitResult<W[K]> }
}[keyof W];

export function race<W extends Record<string, Wait<unknown>>>(waits: W): Wait<RaceResult<W>> {
  const entries = Object.entries(waits);
  if(!entries.length) throw new Error("Fiber race requires at least one wait");
  return {
    poll(clock, events) {
      for(const [tag, wait] of entries) {
        const result = wait.poll(clock, events);
        if(result.ready) return ready({ tag, value: result.value } as RaceResult<W>);
      }
      return pending;
    }
  };
}
