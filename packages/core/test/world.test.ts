import assert from "node:assert/strict";
import { test } from "node:test";
import { Component, World, changed, f32, managed, not, optional, or, query } from "../src/index.ts";

const Transform = Component.Struct("Transform", { x: f32(), y: f32(2) });
const Labels = Component.Struct("Labels", { values: managed<string[]>(() => []) });
const Player = Component.Tag("Player");
const ChildOf = Component.Relation("ChildOf");
const Target = Component.Relation("Target", { onTargetDespawn: "remove" });

test("packed columns grow, move rows and preserve entity-bound references", () => {
  const world = new World();
  const players = query({ pos: Transform, labels: optional(Labels) }).where(Player);
  assert.equal(world.count(players), 0);
  const entities = Array.from({ length: 40 }, (_, x) => world.spawn(Transform({ x }), Player));
  const pos = world.get(entities[0], Transform)!;
  world.add(entities[0], Labels());
  const last = world.get(entities[39], Transform)!;
  world.add(entities[1], Labels());
  world.get(entities[0], Labels)!.values.push("leader");
  assert.deepEqual(world.get(entities[1], Labels)!.values, []);
  pos.x = 10.25;
  assert.equal(world.get(entities[0], Transform)!.x, 10.25);
  assert.equal(last.x, 39);
  assert.equal(world.count(players), 40);
  assert.throws(() => world.single(players), /multiple/);
  assert.equal([...world.pairs(players)].length, 40 * 39 / 2);

  world.add(entities[0], Transform({ x: 88 }));
  assert.equal(pos.x, 88);
  assert.equal(pos.y, 2);
  world.remove(entities[0], Player);
  assert.equal(world.count(players), 39);
  assert.equal(pos.x, 88);
});

test("changed queries and raw numeric chunks address individual rows", () => {
  const world = new World();
  const a = world.spawn(Transform({ x: 1 }));
  const b = world.spawn(Transform({ x: 2 }));
  const c = world.spawn(Transform({ x: 3 }));
  const moving = query({ pos: Transform });
  const dirty = moving.where(changed(Transform));
  world.beginTick();
  assert.equal(world.count(dirty), 0);
  world.get(a, Transform)!.x = 4;

  for(const chunk of world.chunks(moving)) {
    assert.ok(chunk.pos.x instanceof Float32Array);
    chunk.pos.x[2] = 5;
    chunk.markChanged(Transform, 2);
  }
  assert.deepEqual([...world.entities(dirty)], [a, c]);
  assert.deepEqual([...world.entities(moving.where(or(not(changed(Transform)), Player)))], [b]);
  assert.equal(world.single(moving.where(not(changed(Transform))))[0], b);
  world.beginTick();
  assert.equal(world.exists(dirty), false);
});

test("hierarchy reparenting, cascades, detached references and deferred mutations", () => {
  const world = new World();
  const parent = world.spawn();
  const child = world.spawn(ChildOf(parent), Transform());
  const leaf = world.spawn(ChildOf(child));
  const alternate = world.spawn();
  const observer = world.spawn(Target(leaf));
  assert.throws(() => world.add(parent, ChildOf(leaf)), /cycle/);
  world.add(child, ChildOf(alternate));
  world.despawn(parent);
  assert.equal(world.alive(leaf), true);
  for(const [entity] of world.query(Transform)) {
    assert.throws(() => world.despawn(alternate), /world.defer/);
    world.defer(current => { current.despawn(alternate); });
    assert.equal(entity, child);
  }
  world.flush();
  assert.equal(world.alive(leaf), false);
  assert.equal(world.alive(child), false);
  assert.equal(world.alive(observer), true);
  assert.equal(world.get(observer, Target), undefined);
});

test("a throwing managed default leaves the original entity and packed rows intact", () => {
  const world = new World();
  const Reentrant = Component.Struct("Reentrant", { value: managed(() => world.spawn()) });
  const position = world.spawn(Transform({ x: 7 }));
  assert.throws(() => world.add(position, Reentrant()), /default factory/);
  assert.equal(world.count(query()), 1);
  assert.equal(world.get(position, Transform)!.x, 7);
  assert.equal(world.has(position, Reentrant), false);
  world.spawn(Transform({ x: 9 }));
  assert.equal(world.count(query({ position: Transform })), 2);
});
