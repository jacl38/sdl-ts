import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Component, Event, Platform, Time, createGame, fiber, platformCapability, platformEvent, resource, system
} from "../src/index.ts";
import type { Entity } from "../src/index.ts";
import { Input, KeyChanged, KeyboardInput, KeyboardReset } from "../src/input/keyboard.ts";

test("fixed systems consume short key taps once and cap catch-up", () => {
  const ticks: Array<[number, boolean, boolean]> = [];
  const platform = new Platform();
  const game = createGame({ fixedHz: 10, maxTicksPerFrame: 3 })
    .use(KeyboardInput)
    .addSystem("fixedUpdate", system({ time: Time, input: Input }, (_ctx, { time, input }) => {
      ticks.push([time.tick, input.pressed("A"), input.released("A")]);
    }));
  game.start(platform);
  platform.emit(KeyChanged, { name: "A", down: true });
  platform.emit(KeyChanged, { name: "A", down: false });
  game.frame(0.02);
  assert.deepEqual(ticks, []);
  game.frame(1);
  assert.deepEqual(ticks, [[1, true, true], [2, false, false], [3, false, false]]);
  platform.emit(KeyChanged, { name: "A", down: true });
  platform.emit(KeyboardReset, undefined);
  game.frame(0.1);
  assert.deepEqual(ticks[3], [4, false, false]);
  game.stop();
});

test("fibers finish a race, replace a slot, and unwind on despawn in reverse order", () => {
  const state: string[] = [];
  const Held = Component.Tag("Held");
  const Signal = Event<Entity>("Signal");
  const Output = resource<string[]>("Output");
  const Slot = fiber.slot({ onConflict: "replace" });
  let actor: Entity;

  const action = fiber(function* (ctx) {
    const log = yield* ctx.resource(Output);
    ctx.hold(Held);
    ctx.onExit(() => log.push("outer"));
    yield* ctx.scoped(function* (scope) {
      scope.onExit(() => log.push("inner"));
      scope.acquireRelease(() => log.push("begin"), () => log.push("release"));
      const result = yield* scope.race(wait => ({
        signal: wait.until(Signal, entity => entity === ctx.entity),
        timer: wait.waitRealtime(10)
      }));
      log.push(result.tag);
    });
  });

  const game = createGame({ fixedHz: 10 })
    .withResource(Output, state)
    .onStart(world => { actor = world.spawn(); })
    .addSystem("fixedUpdate", system({ time: Time }, ({ world, events, fibers }, { time }) => {
      switch(time.tick) {
        case 1:
        case 2:
        case 4:
          fibers.spawn(actor, action, { slot: Slot });
          break;
        case 3:
          events.emit(Signal, actor);
          break;
        case 5:
          world.despawn(actor);
          break;
      }
    }));

  game.start();
  game.frame(0.1);
  assert.ok(game.world.has(actor!, Held));
  game.frame(0.2);
  assert.equal(game.world.has(actor!, Held), false);
  game.frame(0.2);
  assert.equal(game.world.alive(actor!), false);
  assert.deepEqual(state, [
    "begin", "release", "inner", "outer",
    "begin", "signal", "release", "inner", "outer",
    "begin", "release", "inner", "outer"
  ]);
  game.stop();
});

test("a plugin can acquire a platform capability and unsubscribe on game stop", () => {
  const Value = resource<number>("ExampleValue");
  const Service = platformCapability<number>("test.service");
  const Changed = platformEvent<number>("test.changed");
  const platform = new Platform({ [Service.id]: 12 });
  const seen: number[] = [];

  const game = createGame().use({
    install(game) {
      game.withPlatformResource(Value, current => current.require(Service))
        .connectPlatform(current => current.on(Changed, value => seen.push(value)));
    }
  }).onStart((_world, resources) => seen.push(resources.get(Value)));

  platform.emit(Changed, 0);
  game.start(platform);
  platform.emit(Changed, 2);
  game.stop();
  platform.emit(Changed, 4);
  assert.deepEqual(seen, [12, 2]);
});

test("a failed platform connection tears down earlier connections", () => {
  const Value = resource<number>("ExampleValue");
  const Missing = platformCapability<number>("test.missing");
  const Changed = platformEvent<number>("test.changed");
  const platform = new Platform();
  const seen: number[] = [];
  const game = createGame()
    .connectPlatform(current => current.on(Changed, value => seen.push(value)))
    .withPlatformResource(Value, current => current.require(Missing));

  assert.throws(() => game.start(platform), /Missing platform capability test.missing/);
  platform.emit(Changed, 1);
  assert.deepEqual(seen, []);
});
