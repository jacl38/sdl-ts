import { Component, f32, u32 } from "../ecs/component.ts";
import type { Entity } from "../ecs/component.ts";
import { query } from "../ecs/query.ts";
import { system } from "../game/system.ts";
import { Graphics } from "./graphics.ts";
import type { TextureHandle } from "./graphics.ts";

export const Transform2D = Component.Struct("Transform2D", { x: f32(), y: f32() });

export const Sprite = Component.Struct("Sprite", {
  texture: u32<TextureHandle>(),
  width: f32(16),
  height: f32(16),
  tint: u32(0xffffffff),
  layer: u32()
});

const Sprites = query({ position: Transform2D, sprite: Sprite });

type Draw = {
  entity: Entity,
  x: number,
  y: number,
  width: number,
  height: number,
  layer: number,
  tint: number,
  texture: TextureHandle
};

export function createSpriteSystem() {
  const commands: Draw[] = [];
  const ordered: Draw[] = [];
  return system({ graphics: Graphics }, ({ world }, { graphics }) => {
    let count = 0;
    for(const [entity, { position, sprite }] of world.query(Sprites)) {
      if(!sprite.texture || sprite.width <= 0 || sprite.height <= 0) continue;
      const draw = commands[count] ?? {} as Draw;
      draw.entity = entity;
      draw.x = position.x - sprite.width / 2;
      draw.y = position.y - sprite.height / 2;
      draw.width = sprite.width;
      draw.height = sprite.height;
      draw.layer = sprite.layer;
      draw.tint = sprite.tint;
      draw.texture = sprite.texture;
      commands[count] = draw;
      ordered[count++] = draw;
    }
    ordered.length = count;
    ordered.sort((a, b) => a.layer - b.layer || a.entity - b.entity);
    for(const draw of ordered) {
      graphics.sprite(draw.texture, draw.x, draw.y, draw.width, draw.height, draw.tint);
    }
  });
}
