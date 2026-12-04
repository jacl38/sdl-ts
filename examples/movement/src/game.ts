import { createGame, system } from "@sdl-ts/core";
import { Graphics, Renderer2D, createSpriteSystem } from "@sdl-ts/core/2d";
import type { TextureHandle } from "@sdl-ts/core/2d";
import { KeyboardInput } from "@sdl-ts/core/input/keyboard";
import { BORDER, playerSystems, spawnPlayer } from "./player.ts";

const drawArena = system({ graphics: Graphics }, (_ctx, { graphics }) => {
  const { width, height } = graphics;
  graphics.clear(0x0d1726ff);
  graphics.rect(BORDER, BORDER, width - BORDER * 2, height - BORDER * 2, 0x15273aff);
  for(let x = BORDER; x <= width - BORDER; x += 32) {
    graphics.rect(x, BORDER, 1, height - BORDER * 2, 0x263c50ff);
  }
  for(let y = BORDER; y <= height - BORDER; y += 32) {
    graphics.rect(BORDER, y, width - BORDER * 2, 1, 0x263c50ff);
  }
  for(const x of [BORDER, width - BORDER - 18]) {
    for(const y of [BORDER, height - BORDER - 18]) {
      graphics.rect(x, y, 18, 2, 0x55c8b5ff);
      graphics.rect(x, y, 2, 18, 0x55c8b5ff);
    }
  }
});

function heroPixels() {
  const pattern = [
    "..XXXX..",
    ".X++++X.",
    "X+X++X+X",
    "X++++++X",
    "X+XXXX+X",
    ".X++++X.",
    "..XXXX..",
    "...XX..."
  ];
  const pixels = new Uint8Array(8 * 8 * 4);
  for(const [y, line] of pattern.entries()) {
    for(const [x, pixel] of [...line].entries()) {
      if(pixel !== ".") pixels.set(pixel === "X" ? [74, 230, 191, 255] : [202, 255, 240, 255], (y * 8 + x) * 4);
    }
  }
  return pixels;
}

const textures: TextureHandle[] = [];

export default createGame()
  .use(Renderer2D)
  .use(KeyboardInput)
  .onStart((world, resources) => {
    const graphics = resources.get(Graphics);
    const hero = graphics.createTexture(8, 8, heroPixels());
    textures.push(hero);
    const shadow = graphics.createTexture(2, 2, new Uint8Array(16).fill(255));
    textures.push(shadow);
    spawnPlayer(world, graphics.width / 2, graphics.height / 2, hero, shadow);
  })
  .onStop(resources => {
    for(const texture of textures) resources.get(Graphics).destroyTexture(texture);
  })
  .addSystem("fixedUpdate", ...playerSystems)
  .addSystem("render", drawArena, createSpriteSystem());
