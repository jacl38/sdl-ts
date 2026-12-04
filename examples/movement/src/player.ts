import { Component, Event, Time, f32, fiber, not, query, system } from "@sdl-ts/core";
import type { Entity, World } from "@sdl-ts/core";
import { Graphics, Sprite, Transform2D } from "@sdl-ts/core/2d";
import type { TextureHandle } from "@sdl-ts/core/2d";
import { Input } from "@sdl-ts/core/input/keyboard";

const Player = Component.Tag("Player");
const Dashing = Component.Tag("Dashing");
const ChildOf = Component.Relation("ChildOf");
const Velocity = Component.Struct("Velocity", { x: f32(), y: f32() });
const Facing = Component.Struct("Facing", { x: f32(1), y: f32() });
const OnHitWall = Event<{ entity: Entity }>("OnHitWall");
const Players = query({ pos: Transform2D, vel: Velocity, facing: Facing }).where(Player);
const Walking = Players.where(not(Dashing));
const Shadows = query({ pos: Transform2D, parent: ChildOf });
const ActionSlot = fiber.slot({ onConflict: "ignore" });

const Move = {
  up: ["Up", "W"], down: ["Down", "S"], left: ["Left", "A"], right: ["Right", "D"]
};

export const BORDER = 32;

function kinematicBody(x: number, y: number) {
  return [Transform2D({ x, y }), Velocity(), Facing()] as const;
}

export function spawnPlayer(world: World, x: number, y: number, texture: TextureHandle, shadow: TextureHandle) {
  const player = world.spawn(Player, ...kinematicBody(x, y), Sprite({ texture, width: 24, height: 24, layer: 2 }));
  world.spawn(
    ChildOf(player),
    Transform2D({ x, y: y + 12 }),
    Sprite({ texture: shadow, width: 26, height: 10, tint: 0x070e1ba0 })
  );
  return player;
}

const dash = fiber(function* (ctx) {
  ctx.hold(Dashing);
  const velocity = yield* ctx.component(Velocity);
  const direction = yield* ctx.component(Facing);
  const sprite = yield* ctx.component(Sprite);
  const tint = sprite.tint;
  ctx.onExit(() => {
    if(!ctx.alive) return;
    velocity.x = 0;
    velocity.y = 0;
    sprite.tint = tint;
  });
  velocity.x = direction.x * 560;
  velocity.y = direction.y * 560;
  sprite.tint = 0xffce6aff;
  yield* ctx.race(wait => ({
    wall: wait.until(OnHitWall, event => event.entity === ctx.entity),
    finished: wait.wait(0.18)
  }));
});

const applyMovement = system({ input: Input }, ({ world }, { input }) => {
  const move = input.axis(Move);
  for(const [, { vel, facing }] of world.query(Walking)) {
    if(move.x || move.y) {
      facing.x = move.x;
      facing.y = move.y;
    }
    vel.x = move.x * 190;
    vel.y = move.y * 190;
  }
});

const triggerDash = system({ input: Input }, ({ world, fibers }, { input }) => {
  if(!input.pressed("Space")) return;
  for(const player of world.entities(Players)) fibers.spawn(player, dash, { slot: ActionSlot });
});

const integratePlayer = system({ time: Time, graphics: Graphics }, ({ world, events }, { time, graphics }) => {
  const margin = BORDER + 12;
  for(const [entity, { pos, vel }] of world.query(Players)) {
    const x = pos.x + vel.x * time.dt;
    const y = pos.y + vel.y * time.dt;
    pos.x = Math.max(margin, Math.min(x, graphics.width - margin));
    pos.y = Math.max(margin, Math.min(y, graphics.height - margin));
    if(x < margin || x > graphics.width - margin || y < margin || y > graphics.height - margin) {
      events.emit(OnHitWall, { entity });
    }
  }
  for(const [, { pos, parent }] of world.query(Shadows)) {
    const owner = world.get(parent, Transform2D);
    if(!owner) continue;
    pos.x = owner.x;
    pos.y = owner.y + 12;
  }
});

export const playerSystems = [applyMovement, triggerDash, integratePlayer];
