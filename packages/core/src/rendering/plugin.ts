import type { GamePlugin } from "../game/game.ts";
import { platformCapability } from "../platform/platform.ts";
import type { Graphics2D } from "./graphics.ts";
import { Graphics } from "./graphics.ts";

export const Graphics2DCapability = platformCapability<() => Graphics2D>("sdl.graphics2d");

export const Renderer2D: GamePlugin = {
  install(game) {
    game.withPlatformResource(Graphics, platform => platform.require(Graphics2DCapability)());
  }
};
